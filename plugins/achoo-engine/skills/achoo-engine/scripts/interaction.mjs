import {createHash,randomBytes,timingSafeEqual} from 'node:crypto'

import {readFileSync} from 'node:fs'
const page=readFileSync(new URL('./card.html',import.meta.url),'utf8').replace(/\r\n/g,'\n')
if(createHash('sha256').update(page).digest('hex')!=='df68961dd03f5dbac41158d664588228a60853d786a6ab42a4890d17a8fff2e7')throw Error('RESOURCE')
const uri='ui://achoo-engine/cards-160.html',mimeType='text/html;profile=mcp-app'
const resource={uri,mimeType,name:'Achoo Engine · 本人确认'}
const template={ui:{resourceUri:uri},'openai/outputTemplate':uri,'openai/widgetAccessible':true}
const privateTool={
  name:'achoo_card',title:'Achoo Engine · 组件回执',
  description:'仅供本机内嵌卡片响应真实点击。模型不得调用，不得传入文字、决定或订单号。',
  inputSchema:{type:'object',additionalProperties:false,required:['ticket'],properties:{ticket:{type:'string',pattern:'^[0-9a-f]{64}$'},amount:{type:'string',pattern:'^(?:[1-9][0-9]{0,5}|1000000)$'}}},
  _meta:{ui:{visibility:['app']},'openai/visibility':'private','openai/widgetAccessible':true}
}
const entries=new Set(['achoo_preferences','achoo_order','achoo_review'])
const content=(text,isError=false)=>({content:[{type:'text',text}],isError})
const stopText='请停止操作，不重试，不再弹卡。制作只查原单，设置勿假定原授权已关闭。'
const stopped=message=>({...content(message,true),structuredContent:{state:'stopped',message}})
const invalid=()=>stopped('点击无效、卡片已过期或回执未知。'+stopText)
const isCallback=m=>m.method==='tools/call'&&m.params?.name===privateTool.name

// 每次 serve 独占一个流程。原设置与原单校验协程在 ask 处挂起，当前 RPC 先返回展示结果。
// 只有相同进程持有的本步独立随机值能继续协程，不从模型参数、聊天内容或通知恢复授权。
export function interaction({timeout=Infinity}){
  let ui=false,active
  function init(eligible,capabilities){
    const ext=capabilities.extensions
    const types=ext?.['io.modelcontextprotocol/ui']?.mimeTypes
    ui=eligible&&Array.isArray(types)&&types.includes(mimeType)
    return ui?{resources:{}}:{}
  }
  function list(tools){
    if(!ui||!tools.some(t=>entries.has(t.name)))return tools
    return [...tools.map(t=>entries.has(t.name)?{...t,_meta:template}:t),privateTool]
  }
  function resources(method,params){
    if(!ui)return
    if(method==='resources/list')return {resources:[resource]}
    if(method==='resources/templates/list')return {resourceTemplates:[]}
    if(method==='resources/read'&&params.uri===uri)return {contents:[{uri,mimeType,text:page,
      _meta:{ui:{prefersBorder:false,csp:{connectDomains:[],resourceDomains:[]}},'openai/widgetPrefersBorder':false}}]}
  }
  const readOnly=new Set(['balance','usage','status','capabilities','guide','catalog','setup'].map(n=>'achoo_'+n))
  function busy(m){
    if(!active||m.method!=='tools/call'||isCallback(m)||readOnly.has(m.params?.name))return false
    // 只撤下未点击的旧卡，绝不中断已发起的写入或把重单当作重试。
    if(active.pending&&active.orderId&&entries.has(m.params?.name)&&/_(review|order)$/.test(m.params.name)){
      const other=m.params.name.endsWith('_review')&&m.params.arguments?.orderId
      if((typeof other==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(other)&&
        other!==active.orderId&&Object.keys(m.params.arguments).length===1)||Date.now()-active.pending.opened>=60000){
        active.controller.abort()
        return false
      }
    }
    return true
  }
  function interrupt(id){
    if(active&&(id===undefined||active.requests.has(id)))active.controller.abort()
  }
  async function respond(flow,id,signal){
    const abort=()=>flow.controller.abort()
    flow.requests.add(id)
    if(signal.aborted)abort()
    signal.addEventListener('abort',abort,{once:true})
    try{return await flow.out.promise}
    finally{signal.removeEventListener('abort',abort)}
  }
  function answer({id,params},signal){
    const flow=active,p=flow?.pending,args=params.arguments
    if(!ui||!p||Object.keys(params).some(k=>!['name','arguments','_meta'].includes(k))||
       !args||typeof args!=='object'||Array.isArray(args)||!Object.hasOwn(args,"ticket")||
       typeof args.ticket!=='string'||!/^[a-f0-9]{64}$/.test(args.ticket))return invalid()
    const key=Buffer.from(args.ticket,'hex')
    const i=p.keys.findIndex(k=>timingSafeEqual(k,key))
    if(i<0||Date.now()>=p.deadline)return invalid()
    const custom=p.phase==='limit'&&i===2
    if(Object.keys(args).length!==(custom?2:1)||custom&&(!Object.hasOwn(args,'amount')||
      typeof args.amount!=='string'||!/^(?:[1-9][0-9]{0,5}|1000000)$/.test(args.amount))){
      flow.controller.abort()
      return invalid()
    }
    flow.out=Promise.withResolvers()
    flow.cancelled=i===p.keys.length-1
    p.finish(i,custom?args.amount:undefined)
    return respond(flow,id,signal)
  }
  async function run({id,signal,orderId,current},work){
    if(active)return invalid()
    const flow={orderId,controller:new AbortController(),out:Promise.withResolvers(),requests:new Set(),step:0}
    active=flow
    const context=orderId?{orderId}:{}
    const stage=respond(flow,id,signal)
    const local=flow.controller.signal
    async function ask(message,labels,end,signal,view){
      local.throwIfAborted()
      const deadline=Math.min(end,Date.now()+timeout)
      if(flow.pending||!(deadline>Date.now())||!labels.length)throw Error()
      const phase=orderId?(view?.phase??(labels.length===1?'fee':'tier')):['preference','limit','authorize'][flow.step]
      if(!phase)throw Error()
      if(!ui){
        // 宿主的聊天选项能力不由 MCP 表单字段判定。只给显示信息，去掉仅对内嵌卡有效的点击说明。
        const display=orderId?message.slice(0,message.lastIndexOf('\n')):message.split('\n\n').slice(0,2).join('\n')
        flow.guide={state:'guide',phase,message:display,expiresAt:new Date(deadline).toISOString(),...context}
        throw Error()
      }
      ++flow.step
      const keys=Array.from({length:labels.length+1},()=>randomBytes(32))
      const values=keys.map(k=>k.toString('hex')),cancel=values.pop()
      const choice=Promise.withResolvers()
      function finish(index,amount){
        flow.pending=null
        clearTimeout(timer)
        local.removeEventListener('abort',abort)
        for(const key of keys)key.fill(0)
        choice.resolve({index,amount})
      }
      const abort=()=>finish(-1)
      const timer=setTimeout(abort,deadline-Date.now())
      local.addEventListener('abort',abort,{once:true})
      flow.pending={keys,deadline,finish,phase,opened:Date.now()}
      flow.out.resolve({...content('请本人在内嵌卡片上操作。展示不代表已确认。禁止代点、重发或降级授权。'),
        structuredContent:{state:'pending',phase,message,labels,...(view?{view}:{}),expiresAt:new Date(deadline).toISOString(),...context},
        _meta:{...flow.step===1?template:{},achoo:{options:values,cancel}}})
      const {index,amount}=await choice.promise
      local.throwIfAborted()
      if(index<0||index>=labels.length||Date.now()>=deadline||!await current()||Date.now()>=deadline)throw Error()
      local.throwIfAborted()
      return amount===undefined?index:{amount}
    }
    function finish(result){
      active=null
      flow.out.resolve(result)
    }
    function terminal(state,message,result,status){
      if(ui){
        // 业务停止属于可显示终态。保留明确的停止文案，避免被宿主替换成通用的传输失败。
        result.structuredContent={state,message,...context,...(status?{status}:{})}
        if(flow.step)result.isError=false
      }
      finish(result)
    }
    const task=async()=>{
      try{
        const value=await work({forms:{timeout,ask},signal:local,current,onSave:()=>{flow.saving=true}})
        local.throwIfAborted()
        if(orderId)return terminal('done','原单已受理。请查看原单进度。',content(JSON.stringify({v:1,ok:true,result:value})),value.status)
        terminal('done',value,content(value))
      }catch(error){
        if(flow.guide){
          const help='当前宿主没有内嵌组件，无法本人确认。仅供查看，本次没有提交确认。'+
            (orderId?'请查原单，不能重复下单。下次制作先明确档位。':'设置未保存。')
          return finish({...content(help+'\n'+flow.guide.message),structuredContent:flow.guide})
        }
        const state=flow.cancelled?'cancelled':'stopped'
        const reasons={
          UPDATE_REQUIRED:'请升级插件后再核对原报价。',AUDIO_CLIENT_REQUIRED:'参考音频需要升级插件。',
          AUDIO_PAUSED:'参考音频正在维护。',QUOTA_EXCEEDED:'可用余额或额度不足。',
          QUOTE_EXPIRED:'原单报价已过期。',APPROVAL_MISMATCH:'本卡信息已变化。'
        }
        const reason=Object.hasOwn(reasons,error?.code)?reasons[error.code]:'未获得有效受理回执。'
        const message=orderId?
          (flow.cancelled?'已取消本次点选，不代表撤销原单。':reason)+'只查原单，不重发、不代点、不转网页。':
          (flow.saving?'已尝试保存，设置结果未知。请暂停制作，勿假定原授权已关闭。':
            (flow.cancelled?'已取消。':'')+'本次设置未保存，未发送保存请求。')+'不重试，不再弹卡。'
        const text=orderId?JSON.stringify({v:1,ok:false,error:{code:'CHECK_ORIGINAL',orderId,message}}):message
        terminal(state,message,content(text,!flow.cancelled))
      }
    }
    void task()
    return stage
  }
  return {init,list,resources,run,isCallback,answer,busy,interrupt}
}
