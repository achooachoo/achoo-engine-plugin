import {once} from 'node:events'
import {PassThrough} from 'node:stream'
import {fileURLToPath} from 'node:url'
import {appFor,createAccess,runtimes} from './access.mjs'

const aliases=new Map([['Codex','codex'],['Codex CLI','codex-cli'],['Claude Desktop','claude-desktop'],
  ['Claude Code','claude-code'],['Cursor','cursor'],['OpenClaw','openclaw'],['Hermes','hermes'],
  ['CodeBuddy','codebuddy'],['WorkBuddy','workbuddy'],['Gemini CLI','gemini-cli'],['OpenCode','opencode']])
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
const card='仅在 needs_confirmation 时将原单 orderId 与返回的 approvalUrl 逐字核对，仅接受 https://engine.achooachoo.ai/portal/#review=<UUID>，UUID 必须是当前订单号。核对通过才向本人展示 [核对并确认制作](approvalUrl)，目标用原始返回值。由本人在网页确认卡上主动点击，文字同意无效。勿代点、不调用 achoo_confirm。缺失、错单或断连只查原单，不补发。'
const instructions='用户明确要求连接时才调用 achoo_connect。登录与核号由本人完成，勿代操作或索取凭据。连接后刷新工具。展示方案、用图、规格、点数与期限。'+card+'已确认后持续查看原单，分配显卡时不报排队位置。完成后再取件。'
const states={
  unknown:'无法确认此宿主。请核对启动参数。未登记宿主可以显式选择 generic。',
  unreleased:'本地模板未发行，无法连接或生成视频。',
  unbound:'还没有连接此应用。请明确要求连接后调用 achoo_connect。',
  expired:'授权已过期，请重新连接。',
  denied:'用户拒绝了这次连接。没有安装或下单。',
  unauthorized:'设备授权已失效或已撤销，请重新连接。',
  repair:'本机缺少当前版本的已验组件，请用 achoo_connect 重新核验安装。',
  ready:'授权和组件已就绪，请刷新工具列表。若工具未更新，请重载此服务。',
  busy:'此应用正在进行授权操作。请先完成该操作。',
  rate_limited:'请求过于频繁，请稍后再试。',
  failed:'接入未完成，请检查网络、系统凭据保管和组件完整性，运行 doctor 查看本机状态。'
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
function prompt(runtime,{userCode,url,expiresAt}){
  return '正在连接 '+runtime+'。请本人在浏览器登录并核对账号、应用和短码 '+userCode+'，一致才允许。确认页 '+url+
    ' 有效至 '+expiresAt+'。请保持客户端开启，授权后会自动安装并刷新工具。不需要在聊天中输入凭据。'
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
        let message
        if(size<=line.length)try{message=JSON.parse(decoder.decode(line.subarray(0,size)))}catch{}
        yield message
      }
      pos=end+1
      size=0
    }
  }
  if(size)yield undefined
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
  const {token,appId,expiresAt,entry}=grant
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
  return {grant,request,close,revoked:()=>revoked}
}

async function serve(selected,{access,platform,input,output}){
  let version,runtime,session,pending,notice
  const controller=new AbortController()
  const changed=()=>send(output,{jsonrpc:'2.0',method:'notifications/tools/list_changed'})
  const tools=()=>runtime&&platform?[setup,connect]:[setup]
  async function disconnect(){
    const old=session
    session=null
    if(!old)return
    await old.close()
    if(old.revoked())await access.invalidate(runtime,old.grant)
    notice='unauthorized'
    await changed()
  }
  function begin(){
    if(pending)return pending.first
    const first=Promise.withResolvers()
    const announce=info=>first.resolve(prompt(runtime,info))
    notice=null
    const done=access.connect(runtime,{announce,signal:controller.signal}).then(
      result=>result.state,failure).then(async state=>{
        notice=state
        pending=null
        first.resolve(states[state])
        if(!controller.signal.aborted)await changed()
      }).catch(()=>{})
    pending={first:first.promise,done}
    return first.promise
  }
  async function dispatch(m){
    const {id,method,params={}}=m
    if(id===undefined)return
    if(method==='ping')return reply(id,{})
    if(method==='initialize'){
      if(version)return error(id,-32600,'Already initialized')
      if(typeof params.protocolVersion!=='string'||!params.protocolVersion||!object(params.capabilities)||
        typeof params.clientInfo?.name!=='string'||!params.clientInfo.name||typeof params.clientInfo.version!=='string')
        return error(id,-32602,'Invalid params')
      runtime=select(selected,params.clientInfo.name)
      version=versions.includes(params.protocolVersion)?params.protocolVersion:versions[0]
      return reply(id,{protocolVersion:version,capabilities:{tools:{listChanged:true}},
        serverInfo:{name:'achoo-engine',version:'1.1.0'},instructions})
    }
    if(!version)return error(id,-32002,'Not initialized')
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
      if(local)return content(id,states.ready)
      if(!session){
        if(!listing)return error(id,-32602,'Refresh tools first')
        const grant=await access.open(runtime)
        session=await privateSession(grant,platform.folders(),version)
      }
      const answer=session.revoked()?null:await session.request(id,method,params)
      if(listing&&Array.isArray(answer?.result?.tools)){
        for(const tool of answer.result.tools){
          if(tool.name==='achoo_order')tool.description='先查能力与点数，按定稿原文提交一次。宽高均省略时编码 768×1344，显示 9:16。默认 124 帧、24 fps。显式尺寸成对传。未指定档位时留空，多档含均衡就推荐均衡，让本人选档核价。'+card
          if(tool.name==='achoo_confirm')tool.description='旧版兼容入口，仅可取回确认链接，不能批准费用。'+card
        }
      }
      if(!session.revoked())return answer
      await disconnect()
      return listing?reply(id,{tools:tools()}):content(id,states.unauthorized,true)
    }
    if(listing)return reply(id,{tools:tools()})
    if(!local)return error(id,-32602,'Invalid params')
    if(params.name===connect.name&&runtime&&platform)return content(id,await begin())
    if(params.name!==setup.name)return error(id,-32602,'Invalid params')
    return content(id,pending?await pending.first:states[notice&&notice!=='ready'?notice:state])
  }
  try{
    for await(const m of frames(input)){
      let answer
      if(m===undefined)answer=error(null,-32700,'Parse error')
      else if(!object(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string'||!m.method||
          ('id' in m&&typeof m.id!=='string'&&!Number.isSafeInteger(m.id))||
          ('params' in m&&!object(m.params))||'result' in m||'error' in m)answer=error(null,-32600,'Invalid Request')
      else try{answer=await dispatch(m)}
      catch{
        await disconnect().catch(()=>{})
        answer=error(m.id,-32001,states.failed)
      }
      if(answer)await send(output,answer)
    }
  }finally{
    controller.abort()
    await pending?.done
    await session?.close()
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
    if(action==='serve')return await serve(runtime,{access,platform,input,output})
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
