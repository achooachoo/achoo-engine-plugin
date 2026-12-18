import {interaction} from './interaction.mjs'
import {settings} from './authorization.mjs'
import {bound,eligible,pluginVersion,present,uuid} from './cards.mjs'
import {once} from 'node:events'
import {PassThrough} from 'node:stream'
import {fileURLToPath} from 'node:url'
import {appFor,createAccess,runtimes} from './access.mjs'

const aliases=new Map([['Codex','codex'],['Codex CLI','codex-cli'],['Claude Desktop','claude-desktop'],
  ['Claude Code','claude-code'],['Cursor','cursor'],['OpenClaw','openclaw'],['Hermes','hermes'],
  ['CodeBuddy','codebuddy'],['WorkBuddy','workbuddy'],['Gemini CLI','gemini-cli'],['OpenCode','opencode']])
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
const card='仅用 achoo 服务。普通授权只供查询、撤单和取片。勿转其他服务或网页批准。首单和手动模式由本人点内嵌卡。仅在本人已开通的当日授权内、档位已明确时自动制作，返工仅跳过确认模式可自动。无组件时仍核原授权。禁止代点、文字授权和重发。'
const instructions='Achoo Engine。用文字或图片生成视频，支持的档位可配参考音频。用户明确要求才调用 achoo_connect 或无参 achoo_preferences。登录、核号和额度由本人确认，勿索取凭据。先查余额和能力，仅按本人指定用途登记图片和参考音频，定稿只交一次。'+card+'内嵌组件优先，私有回调仅供组件。聊天选项和文字只作引导。只查原单进度，完成后取回成片。'
const states={
  basic:'本次只允许登录，未开通聊天卡。已有有效授权保持不变。',
  unknown:'当前客户端不支持 Achoo Engine。请核对宿主标签与插件接入状态。',
  unreleased:'本地模板未发行，无法连接或生成视频。',
  unbound:'还没有连接此应用。请明确要求连接后调用 achoo_connect。',
  expired:'授权已过期，请重新连接。',
  denied:'用户拒绝了这次连接。没有安装或下单。',
  unauthorized:'设备授权已失效或已撤销，请重新连接。',
  repair:'本机缺少当前版本的已验组件，请用 achoo_connect 重新核验安装。',
  ready:'Achoo Engine 已连接。可在本聊天查看余额和制作能力。无需重新登录。',
  busy:'此应用正在进行授权操作。请先完成该操作。',
  rate_limited:'请求过于频繁，请稍后再试。',
  failed:'接入未完成，请检查网络、系统凭据保管和组件完整性。'
}
function failure(e){
  const state=typeof e?.code==='string'?e.code.toLowerCase():'failed'
  return Object.hasOwn(states,state)?state:'failed'
}
function select(selected,name){
  if(name==='claude-ai'||name==='local-agent-mode-achoo')return selected==='claude-desktop'?selected:null
  if(name==='codex-mcp-client'){
    if(selected==='auto')return 'codex-plugin'
    return appFor(selected)==='codex'?selected:null
  }
  const known=runtimes.includes(name)?name:aliases.get(name)
  if(selected==='auto')return known==='generic'?null:known
  if(!known&&selected==='generic')return selected
  return selected===known?selected:null
}
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const reply=(id,result)=>({jsonrpc:'2.0',id,result})
const error=(id,code,message)=>({jsonrpc:'2.0',id,error:{code,message}})
const content=(id,text,isError=false)=>reply(id,{content:[{type:'text',text}],isError})
const localTool=(name,description,readOnlyHint)=>({name,description,
  inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint}})
const setup=localTool('achoo_setup','查看当前应用的接入状态与登录说明。无需参数。',true)
const connect=localTool('achoo_connect','仅在用户明确要求连接时发起登录。向用户展示链接和核对码，等待本人确认。不会创建工单。',false)
function prompt(runtime,{userCode,url,expiresAt},claim=false){
  return '正在连接 '+runtime+'。请本人在浏览器登录并核对账号、应用和短码 '+userCode+'，一致才允许。'+(claim?'需要制作时，由本人另勾选本设备聊天卡授权。首单须本人点费用卡，自动额度另行开通。':'本次连接仅供查询、撤单和取片，暂停新制作。')+'确认页 '+url+
    ' 有效至 '+expiresAt+'。请保持客户端开启，授权后会自动安装，接入状态就绪后再继续。不需要在聊天中输入凭据。'
}
async function send(output,message){
  if(output.write(JSON.stringify(message)+'\n')===false)await once(output,'drain')
}

// 固定一行上限，越界后丢弃到下一行。通知和工具参数都不能成为进程启动参数。
async function* frames(input){
  const line=Buffer.alloc(1024*1024),decoder=new TextDecoder('utf-8',{fatal:true})
  let size=0
  for await(const chunk of input){
    const b=Buffer.from(chunk)
    for(let pos=0;pos<b.length;){
      const end=b.indexOf(10,pos)
      const part=b.subarray(pos,end<0?b.length:end)
      if(size+part.length<=line.length)part.copy(line,size)
      size+=part.length
      if(end<0)break
      if(size){
        let message,keyCount
        if(size<=line.length)try{
          const source=decoder.decode(line.subarray(0,size))
          message=JSON.parse(source)
          if(!message?.method||message.method==="tools/call"){
            const count=s=>s.match(/"(?:[^"\\]|\\.)*"\s*:/g)?.length
            keyCount=count(source)
            if(message?.method&&keyCount!==count(JSON.stringify(message)))message=undefined
          }
        }catch{message=undefined}
        yield {message,keyCount}
      }
      pos=end+1
      size=0
    }
  }
  if(size)yield {}
}

// 私有 stdio 驱动仍是一问一答。只在本机串行转接，设备票不进入消息流。
async function privateSession(grant,folders,version){
  const input=new PassThrough()
  let pending,ended=false,revoked=false
  const output={write(line){
    if(!pending||line.includes(grant.token))throw Error('PROTOCOL')
    const message=JSON.parse(line)
    if(message.id!==pending.id)throw Error('PROTOCOL')
    pending.resolve(message)
    pending=null
    return true
  }}
  // 仅缩短本地核心的运行窗口。在线验票始终用原票，绝不延长设备截止时间。
  const {token,appId,entry}=grant
  const real=Date.parse(grant.expiresAt),end=Math.min(real,Date.now()+86400000)
  const expiresAt=new Date(end).toISOString()
  const rotate=()=>end<real&&Date.now()>=end-600000
  const invalid=()=>revoked&&(end===real||Date.now()<end)
  const stop=()=>{ended=true;pending?.reject(Error('CLOSED'))}
  const done=Promise.resolve(entry.run({token,appId,expiresAt,input,output,inbox:folders.inbox,outbox:folders.outbox,
    onUnauthorized:async()=>{revoked=true}})).then(stop,stop)
  function request(id,method,params){
    if(pending||ended||revoked)throw Error('CLOSED')
    const p=Promise.withResolvers()
    pending={...p,id}
    input.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
    return p.promise
  }
  async function close(){input.end();await done}
  const hello=await request(0,'initialize',{protocolVersion:version,capabilities:{},clientInfo:{name:'achoo-engine',version:'1.0.0'}})
  if(hello.result?.protocolVersion===version)input.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
  else if(!revoked){await close();throw Error('INITIALIZE')}
  return {grant,request,close,rotate,invalid,revoked:()=>revoked}
}


const preferenceTool=localTool('achoo_preferences','仅在用户明确要求时打开个人设置。无参数。本人点手动即关闭自动额度，自动与跳过确认须本人选择当日额度并单独启用，北京时间次日零点恢复手动。设置不扣点。',false)
const reviewTool={name:'achoo_review',description:'用户明确要求重新核对原报价时，只提交原 orderId 展示个人聊天卡。不提交决定。'+card,
  inputSchema:{type:'object',additionalProperties:false,properties:{orderId:{type:'string'}},required:['orderId']}}
const queries=['achoo_capabilities','achoo_balance','achoo_usage','achoo_status','achoo_delivery','achoo_cancel']
const creation=['achoo_asset','achoo_order']
const paused='当前设备没有可用的聊天确认卡。暂停制作，不转网页。可查余额、原单或取回已交付成片。'
function catalog(items,enabled,host){
  const list=items.filter(t=>queries.includes(t.name)||enabled&&creation.includes(t.name))
  for(const tool of list){
    for(const property of Object.values(tool.inputSchema.properties))
      if(/approvalUrl|#review=/.test(property.description??''))delete property.description
  }
  const order=list.find(t=>t.name==='achoo_order')
  if(order){
    order.description='定稿原文只交一次。宽高均省略编码 768×1344，显示 9:16。默认 124 帧、24 fps。未指定档省略 tier。有声参考需 1–9 张普通图，图片 ID 在前，1–3 段参考音频 ID 在后，最多 12 件，只用当前 reference_audio 档位。'+card
    const prompt=order.inputSchema.properties.prompt
    if(prompt)prompt.description='本人定稿原文。'
    delete order.inputSchema.properties.mode
    delete order.inputSchema.properties.maxUnits
    order.inputSchema.properties.parentOrderId={type:'string',description:'仅已实际验片且不达标的返工。填直接上一张已交付原单号，沿用同一文稿、图像和音频顺序、规格与档位。'}
    list.push(reviewTool,preferenceTool)
  }
  const status=list.find(t=>t.name==='achoo_status')
  if(status)status.description='查原单。分配时不报队位，真忙排队免预留。未批准的原单不可重下。'
  if(!enabled)list.push(setup,...(host?[connect]:[]))
  return list
}
function clean(raw,enabled){
  const parsed=JSON.parse(raw, (k,v)=>{
    if(/^(approvalUrl|approvalHint|proof|proofExpiresAt|signature|cardKey|cardHost|privateKey|cardMode|preference|revision)$/i.test(k))return undefined
    if(k==='actions'&&Array.isArray(v))return v.filter(a=>a!=='dispatch.confirm'&&(enabled||queries.includes('achoo_'+a.split('.')[1])))
    return v
  })
  if(parsed.v!==1||typeof parsed.ok!=='boolean')throw Error('PROTOCOL')
  return parsed
}
async function serve(selected,{access,platform,input,output,formTimeout}){
  let version,runtime,session,pending,notice,host=false,claim=false,visible=new Set()
  const controller=new AbortController()
  const app=interaction({timeout:formTimeout})
  const changed=()=>send(output,{jsonrpc:'2.0',method:'notifications/tools/list_changed'})
  // 这份清单只提供格式。未完成设备绑定和在线授权核对，任何业务工具均不可执行。
  const offered=new Set()
  function tools(){
    if(!runtime||!platform)return [setup]
    const pre=catalog([{"name":"achoo_capabilities","description":"先查当前可用的动作、输入用途和制作档位。","inputSchema":{"type":"object","additionalProperties":false,"properties":{},"required":[]}},{"name":"achoo_asset","description":"用户指定图片时，source=hosted，file 限 主目录下的 Achoo Engine/Inbox 下直接存放的 PNG、JPEG、WebP，单张最多 8 MiB。role 指定 first、last 或 reference。仅在当前能力包含 reference_audio 且用户明确指定时，参考音频用同目录 WAV，role=audio。","inputSchema":{"type":"object","additionalProperties":false,"properties":{"requestId":{"type":"string"},"source":{"type":"string","enum":["hosted"]},"role":{"type":"string","enum":["first","last","reference","audio"]},"file":{"type":"string","description":"素材文件名或该目录内的完整路径。"}},"required":["requestId","source","role","file"]}},{"name":"achoo_order","description":"","inputSchema":{"type":"object","additionalProperties":false,"properties":{"requestId":{"type":"string"},"prompt":{"type":"string","description":""},"images":{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"assetId":{"type":"string"}},"required":["assetId"]},"maxItems":12},"tier":{"type":"string","enum":["fast","balanced","quality"]},"width":{"type":"integer"},"height":{"type":"integer"},"fps":{"type":"integer"},"frames":{"type":"integer"},"mode":{"type":"string","enum":["manual"]},"maxUnits":{"type":"integer","enum":[1]},"destination":{"type":"string","enum":["hosted"]}},"required":["requestId","prompt"]}},{"name":"achoo_status","description":"","inputSchema":{"type":"object","additionalProperties":false,"properties":{"orderId":{"type":"string"}},"required":["orderId"]}},{"name":"achoo_cancel","description":"提出取消申请，再查原单确认实际结果。","inputSchema":{"type":"object","additionalProperties":false,"properties":{"requestId":{"type":"string"},"orderId":{"type":"string"}},"required":["requestId","orderId"]}},{"name":"achoo_delivery","description":"原订单 completed 后在此设备取回已校验的 MP4，只传 orderId。返回路径、长度和校验值。","inputSchema":{"type":"object","additionalProperties":false,"properties":{"orderId":{"type":"string"}},"required":["orderId"]}},{"name":"achoo_balance","description":"查询当前客户的测试点数和可用额度。","inputSchema":{"type":"object","additionalProperties":false,"properties":{},"required":[]}},{"name":"achoo_usage","description":"按页查询当前授权空间的用量。","inputSchema":{"type":"object","additionalProperties":false,"properties":{"offset":{"type":"integer"},"limit":{"type":"integer"}},"required":[]}}],true,true).filter(t=>claim||queries.includes(t.name))
    for(const t of pre)offered.add(t.name)
    return [setup,connect,...pre.map(t=>({...t,description:'需已连接并取得相应授权。'+t.description}))]
  }
  async function disconnect(){
    app.interrupt()
    const old=session
    session=null
    visible.clear()
    if(!old)return
    await old.close()
    if(old.invalid())await access.invalidate(runtime,old.grant)
    notice='unauthorized'
    await changed()
  }
  function begin(){
    if(pending)return pending.first
    const first=Promise.withResolvers()
    const announce=info=>first.resolve(prompt(runtime,info,claim))
    notice=null
    const done=access.connect(runtime,{announce,signal:controller.signal,claim}).then(
      result=>!claim&&result.state==='ready'?'basic':result.state,failure).then(async state=>{
        notice=state
        pending=null
        first.resolve(states[state])
        if(!controller.signal.aborted)await changed()
      }).catch(()=>{})
    pending={first:first.promise,done}
    return first.promise
  }
  async function processTool(m,signal){
    const {method,id,params={}}=m
    const listing=method==='tools/list'
    const {grant}=session
    const enabled=host&&grant.pluginVersion===pluginVersion&&bound(grant)
    const args=params.arguments??{}
    const name=params.name
    if(!listing&&(!visible.has(name)||!object(args)||Object.keys(params).some(k=>!['name','arguments','_meta'].includes(k))))
      return error(id,-32602,'Invalid params')
    if(!listing&&name===preferenceTool.name){
      if(!enabled||Object.keys(args).length||params.arguments===null)return error(id,-32602,"Invalid params")
      return reply(id,await app.run({id,signal,current:()=>access.current(runtime,grant)},
        ctx=>settings({grant,platform,revoked:()=>access.invalidate(runtime,grant),...ctx})))
    }
    const review=!listing&&name===reviewTool.name
    const order=!listing&&name==='achoo_order'
    if((review||order)&&(!enabled||signal.aborted||
      (review&&(Object.keys(args).length!==1||!uuid(args.orderId)))||
      (order&&Object.keys(args).some(k=>!['prompt','tier','requestId','images','width','height','frames','fps','destination','parentOrderId'].includes(k)))))
      return error(id,-32602,'Invalid params')
    if(order&&Object.hasOwn(args,'parentOrderId')&&!uuid(args.parentOrderId))return error(id,-32602,'Invalid params')
    const forwarded=order?{name,arguments:{...args}}:params
    if(order)delete forwarded.arguments.parentOrderId
    const answer=review||session.revoked()?null:await session.request(id,method,forwarded)
    if(session.revoked()){
      await disconnect()
      return listing?reply(id,{tools:tools()}):content(id,states.unauthorized,true)
    }
    if(listing){
      const list=catalog(answer.result.tools,enabled,claim)
      if(!grant.pluginVersion&&!bound(grant)&&!list.some(t=>t.name===connect.name))list.push(connect)
      visible=new Set(list.map(t=>t.name))
      if(!enabled&&claim&&!notice)return reply(id,{tools:tools()})
      return reply(id,{tools:list})
    }
    let response
    if(!review){
      if(!answer?.result?.content)return answer
      response=clean(answer.result.content[0].text,enabled)
      if(!order||!response.ok||response.result?.status!=='needs_confirmation')
        return content(id,JSON.stringify(response),!response.ok)
    }
    const orderId=review?args.orderId:response.result.orderId
    if(!uuid(orderId))return content(id,'原单号无法核实。停止操作，切勿重发。',true)
    return reply(id,await app.run({id,orderId,signal,current:()=>access.current(runtime,grant)},
      ctx=>present({orderId,order:response?.result,args,grant,platform,revoked:()=>access.invalidate(runtime,grant),...ctx})))
  }
  async function dispatch(m,signal){
    const {id,method,params={}}=m
    if(id===undefined)return
    if(method==='ping')return reply(id,{})
    if(method==='initialize'){
      if(version)return error(id,-32600,'Already initialized')
      if(typeof params.protocolVersion!=='string'||!params.protocolVersion||!object(params.capabilities)||
        typeof params.clientInfo?.name!=='string'||!params.clientInfo.name||typeof params.clientInfo.version!=='string')
        return error(id,-32602,'Invalid params')
      runtime=select(selected,params.clientInfo.name)
      host=eligible(runtime,params)
      const extension=app.init(host,params.capabilities)
      claim=!!extension.resources
      version=versions.includes(params.protocolVersion)?params.protocolVersion:versions[0]
      return reply(id,{protocolVersion:version,capabilities:{tools:{listChanged:true},...extension},
        serverInfo:{name:'achoo-engine',version:pluginVersion},instructions})
    }
    if(!version)return error(id,-32002,'Not initialized')
    const resource=app.resources(method,params)
    if(resource)return reply(id,resource)
    if(app.busy(m))return error(id,-32000,'Busy')
    if(!['tools/list','tools/call'].includes(method))return error(id,-32601,'Method not found')
    const listing=method==='tools/list'
    const local=!listing&&(params.name===setup.name||params.name===connect.name)
    if(local){
      const args=params.arguments===undefined?{}:params.arguments
      if(!object(args)||Object.keys(args).length||Object.keys(params).some(k=>!['name','arguments','_meta'].includes(k)))
        return error(id,-32602,'Invalid params')
    }
    if(session&&!await access.current(runtime,session.grant)){
      await disconnect()
      if(!listing)return content(id,states.unauthorized,true)
    }
    let state='unknown'
    if(runtime&&!pending&&!session){
      try{state=(await access.inspect(runtime)).state}
      catch{
        if(listing)return reply(id,{tools:[setup]})
        if(params.name===setup.name)return content(id,states.failed,true)
        return error(id,-32602,'Invalid params')
      }
    }
    if(session||state==='ready'){
      if(local){
        const row=session?.grant??await access.open(runtime)
        const legacy=row.pluginVersion!==pluginVersion
        const can=host&&!legacy&&bound(row)
        if(can)return content(id,states.ready)
        if(params.name===connect.name&&(claim||legacy&&!bound(row))){
          if(session){await session.close();session=null;visible.clear()}
          return content(id,await begin())
        }
        const hint=legacy?'旧版连接仅保留原到期前的查询、撤单及取片。使用新版七天登录和当日授权，请本人在支持的客户端主动重新连接，不自动续期。':paused
        return content(id,(notice&&notice!=='ready'?states[notice]+' ':'')+hint)
      }
      if(!session||session.rotate()){
        if(!listing&&!(session?visible:offered).has(params.name))return error(id,-32602,'Refresh tools first')
        const old=session
        if(old){session=null;await old.close()}
        const grant=old?.grant??await access.open(runtime)
        if(signal.aborted||!await access.current(runtime,grant))return content(id,states.unauthorized,true)
        session=await privateSession(grant,platform.folders(),version)
        if(!listing){
          await processTool({id:0,method:'tools/list'},signal)
          if(!session||signal.aborted||!visible.has(params.name))return error(id,-32602,'Invalid params')
        }
      }
      return processTool(m,signal)
    }
    if(listing)return reply(id,{tools:tools()})
    if(!local&&offered.has(params.name))return content(id,'设备尚未就绪。请先核对绑定状态，本次没有执行业务。',true)
    if(!local)return error(id,-32602,'Invalid params')
    if(params.name===connect.name&&runtime&&platform)return content(id,await begin())
    if(params.name!==setup.name)return error(id,-32602,'Invalid params')
    return content(id,pending?await pending.first:states[notice&&notice!=='ready'?notice:state])
  }
  // 唯一 reader 持续收表单响应和取消。核心业务仍然串行，禁止通过并行请求换单或抢答。
  let tail=Promise.resolve()
  const running=new Map()
  const stop=()=>{
    controller.abort()
    app.interrupt()
    for(const scope of running.values())scope.abort()
  }
  input.once?.('end',stop)
  output.once?.('error',stop)
  output.once?.('close',stop)
  try{
    for await(const {message:m,keyCount} of frames(input)){
      if(object(m)&&('result' in m||'error' in m)){
        continue
      }
      if(!object(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string'||!m.method||
        ('id' in m&&typeof m.id!=='string'&&!Number.isSafeInteger(m.id))||('params' in m&&!object(m.params))){
        app.interrupt()
        await send(output,error(null,m===undefined?-32700:-32600,'Invalid Request'))
        continue
      }
      if(m.id===undefined){
        if(m.method==='notifications/cancelled'&&m.params?.requestId!==undefined){
          running.get(m.params.requestId)?.abort()
          app.interrupt(m.params.requestId)
        }
        continue
      }
      if(m.method==='ping'){await send(output,reply(m.id,{}));continue}
      if(app.busy(m)||running.size>=16||running.has(m.id)){
        await send(output,error(m.id,-32000,'Busy'))
        continue
      }
      const scope=new AbortController()
      running.set(m.id,scope)
      tail=tail.then(async()=>{
        let result
        try{
          if(app.isCallback(m))result=reply(m.id,await app.answer(m,scope.signal))
          else{
            result=await dispatch(m,scope.signal)
            if(m.method==='tools/list'&&result?.result?.tools)result.result.tools=app.list(result.result.tools)
          }
        }
        catch{
          await disconnect().catch(()=>{})
          result=error(m.id,-32001,states.failed)
        }
        running.delete(m.id)
        if(result&&!output.destroyed)await send(output,result)
      }).catch(stop)
    }
  }finally{
    stop()
    await tail
    await pending?.done
    await session?.close()
    input.off?.('end',stop)
    output.off?.('error',stop)
    output.off?.('close',stop)
  }
  return 0
}

export async function main(args,options={}){
  const {input=process.stdin,output=process.stdout}=options
  const [action,runtime]=args
  if(args.length!==2||!['plan','doctor','connect','logout','serve'].includes(action)||
      !(appFor(runtime)||action==='serve'&&runtime==='auto')){
    await send(output,{ok:false,code:'USAGE',message:'请选择一个动作和一个宿主。仅 serve 支持 auto。',runtimes})
    return 2
  }
  const base={action,runtime,appId:appFor(runtime)}
  if(action==='plan'){
    await send(output,{...base,ok:true,registered:true,stdio:{command:'node',args:[fileURLToPath(import.meta.url),'serve',runtime]}})
    return 0
  }
  try{
    const release=Object.hasOwn(options,'release')?options.release:(await import('./release.mjs')).release
    const platform=release?(options.platform??(await import('./platform.mjs')).createPlatform({release})):null
    const access=createAccess({release,platform})
    if(action==='serve')return await serve(runtime,{access,platform,input,output,formTimeout:options.formTimeout})
    const announce=info=>send(output,{...base,state:'pending',...info,message:prompt(runtime,info)})
    const result=action==='doctor'?await access.inspect(runtime):action==='connect'?await access.connect(runtime,{announce}):await access.logout(runtime)
    const message=action==='logout'?'本机已移除该应用的授权。请到成员网页撤销对应设备。':states[result.state]
    await send(output,{...base,ok:true,...result,message})
    return 0
  }catch(e){
    if(action!=='serve'){
      const state=failure(e)
      await send(output,{...base,ok:false,state,code:state.toUpperCase(),message:states[state]})
    }
    return 1
  }
}

if(import.meta.main??(process.argv[1]===fileURLToPath(import.meta.url))){
  process.stdout.on('error',()=>{process.exitCode=1})
  try{process.exitCode=await main(process.argv.slice(2))}
  catch{process.exitCode=1}
}
