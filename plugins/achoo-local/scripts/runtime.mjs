import {uiEnabled,resource,receiptPage,cardResource,mediaResource,cardPage} from './runtime-ui.mjs'
import {acceptsTicket,attach,appTools,cardEntry,cardTools} from './runtime-cards.mjs'
import {createService} from './runtime-service.mjs'
import {accepts,catalog,instructions,isObject,runtimeVersion} from './runtime-tools.mjs'

const serverInfo={name:'achoo-local',version:runtimeVersion}
const modern='2026-07-28',legacy=['2025-11-25','2025-06-18','2025-03-26']
const versions=[modern,...legacy],prefix='io.modelcontextprotocol/'
const initial=caps=>({capabilities:{tools:{listChanged:true},...(uiEnabled(caps)&&{resources:{}})},instructions})
const limit=256*1024
const badInput={ok:false,error:{code:'INVALID_INPUT',message:'请按工具或命令说明提供完整参数，不传凭据、路径或签名。'}}
const error=(id,code,message,data)=>({jsonrpc:'2.0',id,error:{code,message,data}})
const invalid=id=>error(id,-32602,'Invalid params')
const validId=id=>Number.isSafeInteger(id)||typeof id==='string'&&id.length<=512&&!/[\x00-\x1f\x7f]|^Bearer |file:\/\/|[a-z]:[\\/]/i.test(id)
function keys(x,depth=0){
  if(depth>24||typeof x==='number'&&!Number.isFinite(x))throw Error()
  if(!x||typeof x!=='object')return 0
  let n=0
  for(const [k,v] of Object.entries(x)){
    if(['__proto__','constructor','prototype'].includes(k))throw Error()
    if(!Array.isArray(x))n++
    n+=keys(v,depth+1)
  }
  return n
}
function parse(b){
  const text=new TextDecoder('utf-8',{fatal:true}).decode(b)
  const obj=JSON.parse(text)
  // 重名 JSON 键会被 JSON.parse 覆盖。交稿案文和授权相关输入均须无二义。
  if(keys(obj)!==text.replace(/"(?:[^"\\]|\\.)*"/g,'').split(':').length-1)throw Error()
  return obj
}

async function serve(input,write,tools){
  const active=new Map()
  let handshake,listed=''
  function dispatch(raw){
    let m
    try{m=parse(raw)}catch{return write(error(null,-32700,'Parse error'))}
    if(!isObject(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string'||'result' in m||'error' in m)
      return write(error(null,-32600,'Invalid request'))
    const {id,method,params:p={}}=m
    if(id===undefined){
      if(method==='notifications/cancelled')active.get(p?.requestId)?.abort()
      return
    }
    if(!validId(id)||active.has(id))return write(error(null,-32600,'Invalid request'))
    if(!isObject(p)||p._meta!==undefined&&!isObject(p._meta))return write(invalid(id))
    const meta=p._meta??{}
    const revision=meta[prefix+'protocolVersion']
    const caps=meta[prefix+'clientCapabilities']
    const current=revision!==undefined||caps!==undefined||method==='server/discover'
    if(current){
      if(typeof revision!=='string'||!isObject(caps))return write(invalid(id))
      if(revision!==modern)return write(error(id,-32022,'Unsupported protocol version',{supported:versions,requested:revision}))
    }
    const reply=result=>{
      if(current){
        result={...result,resultType:'complete',_meta:{...result._meta,[prefix+'serverInfo']:serverInfo}}
        if(['tools/list','server/discover','resources/list'].includes(method))Object.assign(result,{ttlMs:0,cacheScope:'private'})
      }
      write({jsonrpc:'2.0',id,result})
    }
    if(method==='initialize'&&!current){
      if(typeof p.protocolVersion!=='string'||!isObject(p.capabilities)||
        typeof p.clientInfo?.name!=='string'||typeof p.clientInfo?.version!=='string')return write(invalid(id))
      const protocolVersion=legacy.includes(p.protocolVersion)?p.protocolVersion:legacy[0]
      for(const ctrl of active.values())if(ctrl.interactive)ctrl.abort()
      tools.resetCards()
      listed=''
      handshake={protocolVersion,capabilities:p.capabilities}
      tools.watch()
      return reply({protocolVersion,serverInfo,...initial(p.capabilities)})
    }
    if(method==='server/discover'){
      tools.watch()
      return reply({supportedVersions:versions,...initial(caps)})
    }
    if(method==='ping')return reply({})
    if(!current&&!handshake)return write(error(id,-32002,'Initialize first'))
    const app=uiEnabled(current?caps:handshake.capabilities)
    if(app&&method==='resources/list')return p.cursor===undefined?reply({resources:tools.mediaTools().length?[cardResource,mediaResource]:[cardResource]}):write(invalid(id))
    if(app&&method==='resources/templates/list')return reply({resourceTemplates:[]})
    if(app&&method==='resources/read'){
      if(p.uri===mediaResource.uri)return reply({contents:[{...cardPage(),uri:p.uri}]})
      if(p.uri===cardResource.uri)return reply({contents:[cardPage()]})
      // 缓存的旧工具描述仍可取新卡。新发现的地址另列，避免旧页面拒绝新增的选档动作。
      if(p.uri==='ui://achoo-local/cards-202.html')return reply({contents:[{...cardPage(),uri:p.uri}]})
      // 兼容宿主已缓存的 2.0.1 只读回执，不再主动推荐。
      return p.uri===resource.uri?reply({contents:[receiptPage()]}):write(invalid(id))
    }
    if(method==='tools/list'){
      tools.watch()
      if(p.cursor!==undefined)return write(invalid(id))
      const media=tools.mediaTools()
      listed=JSON.stringify(media)
      return reply({tools:app?[...cardTools,...appTools(media)]:[...catalog,...media]})
    }
    if(method!=='tools/call')return write(error(id,-32601,'Method not found'))
    const {name,arguments:args={}}=p
    const callback=name==='achoo_card'
    const interactive=app&&(callback||cardEntry(name))&&
      !(['achoo_media_review','achoo_media_preferences'].includes(name)&&(args?.action==='chat'||args?.snapshotId))&&
      !(name==='achoo_media_asset'&&args?.action==='website')&&
      !(name==='achoo_preferences'&&(args?.action==='chat'||args?.settingsId!==undefined))
    if(!(callback?app&&acceptsTicket(args):accepts(name,args))||
      Object.keys(p).some(k=>!['name','arguments','_meta'].includes(k)))return write(invalid(id))
    if(active.size>=32)return write(error(id,-32000,'Too many pending requests'))
    tools.watch()
    const ctrl=new AbortController()
    ctrl.interactive=callback||cardEntry(name)||['achoo_media_cancel','achoo_media_delivery'].includes(name)||['achoo_connect','achoo_preferences','achoo_asset','achoo_order','achoo_review','achoo_cancel'].includes(name)
    active.set(id,ctrl)
    ctrl.done=tools.call(name,args,ctrl.signal,app,interactive).then(result=>{
      if(ctrl.signal.aborted)return
      const value=interactive?result.value:result
      const out={isError:value.ok===false,content:[{type:'text',text:JSON.stringify(value)}]}
      if(interactive)attach(out,name,result.card)
      if(current||handshake.protocolVersion!=='2025-03-26')out.structuredContent=value
      reply(out)
      const latest=JSON.stringify(tools.mediaTools())
      if(!current&&listed&&listed!==latest){
        listed=latest
        write({jsonrpc:'2.0',method:'notifications/tools/list_changed'})
      }
    },()=>{if(!ctrl.signal.aborted)write(error(id,-32603,'Engine 未返回可核实的结果，请查原单。'))})
    .finally(()=>active.delete(id))
  }
  let line=[],bytes=0
  for await(const chunk of input){
    const b=Buffer.from(chunk)
    for(let pos=0;pos<b.length;){
      const eol=b.indexOf(10,pos)
      const part=b.subarray(pos,eol<0?b.length:eol)
      bytes+=part.length
      if(bytes<=limit)line.push(part)
      if(eol<0)break
      if(bytes>limit)write(error(null,-32600,'Message too long'))
      else if(bytes)dispatch(Buffer.concat(line))
      line=[]
      bytes=0
      pos=eol+1
    }
  }
  if(bytes>limit)write(error(null,-32600,'Message too long'))
  else if(bytes)dispatch(Buffer.concat(line))
  // 输入关闭即宿主退出。停止待签名或调用中的交互，不再为该会话起新动作。
  if([...active.values()].some(c=>c.interactive)){
    for(const ctrl of active.values())ctrl.abort()
    return
  }
  await Promise.all([...active.values()].map(c=>c.done))
}

export async function main(argv,options={}){
  const {input=process.stdin,output=process.stdout}=options
  const write=o=>{output.write(JSON.stringify(o)+'\n')}
  const [mode,...rest]=argv
  const tool=mode==='call'?rest.shift():mode==='follow'?'follow':undefined
  const [flag,profile]=rest
  if(!['list','call','serve','follow'].includes(mode)||rest.length!==2||flag!=='--profile'||
    typeof profile!=='string'||!/^[A-Za-z0-9_-]{1,48}$/.test(profile))return write(badInput)
  if(mode==='list')return write({tools:catalog})
  const tools=createService(profile,options)
  try{
    if(mode==='serve')return await serve(input,write,tools)
    return await single(tool,input,write,tools,mode==='follow')
  }finally{await tools.close()}
}

async function single(tool,input,write,tools,follow){
  const parts=[]
  let size=0,args
  try{
    for await(const piece of input){
      const b=Buffer.from(piece)
      if((size+=b.length)>limit)return write(badInput)
      parts.push(b)
    }
    args=parse(Buffer.concat(parts))
  }catch{return write(badInput)}
  if(follow?!isObject(args)||Object.keys(args).length&&!accepts('achoo_status',args):!accepts(tool,args))return write(badInput)
  write(await tools.call(tool,args))
}
