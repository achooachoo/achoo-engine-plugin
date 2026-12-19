import {openAuth,check,safeError,object,request,readJson} from './oauth.mjs'

const modern='2026-07-28',prefix='io.modelcontextprotocol/'
const methods=new Set(['initialize','notifications/initialized','server/discover','ping','tools/list','tools/call'])
const meta={[prefix+'protocolVersion']:modern,[prefix+'clientInfo']:{name:'achoo-bridge',version:'1.0.0'},
  [prefix+'clientCapabilities']:{}}
const maxBytes=1024*1024
const validName=name=>typeof name==='string'&&/^[a-zA-Z0-9_.-]{1,128}$/.test(name)
export const validId=id=>Number.isSafeInteger(id)||(typeof id==='string'&&id.length<=256)

// 只读取本次请求的最终响应，不把进度通知或独立服务端请求当成工具结果。
async function readEvent(res){
  const decode=new TextDecoder('utf8',{fatal:true})
  let pending='',bytes=0
  for await(const chunk of res.body){
    bytes+=chunk.length
    check(bytes<=maxBytes,'NETWORK')
    pending+=decode.decode(chunk,{stream:true})
    for(;;){
      const match=/\r?\n\r?\n/.exec(pending)
      if(!match)break
      const data=pending.slice(0,match.index).split(/\r?\n/).filter(line=>line.startsWith('data:'))
        .map(line=>line.slice(5).trimStart()).join('\n')
      pending=pending.slice(match.index+match[0].length)
      if(!data)continue
      const value=JSON.parse(data)
      if(value?.method?.startsWith('notifications/')&&!('id'in value))continue
      return value
    }
  }
  check(false,'NETWORK')
}

// 只接受规范允许的静态、原始值路径。绝不允许工具声明改写已有的 HTTP 头。
function headerFields(schema){
  const fields=new Map()
  function visit(obj,path){
    if(!obj||typeof obj!=='object')return
    if(Object.hasOwn(obj,'x-mcp-header')){
      const key=obj['x-mcp-header']
      check(path?.length&&['string','integer','boolean'].includes(obj.type)&&typeof key==='string'&&
        /^[!#$%&'*+.^_\x60|~A-Za-z0-9-]+$/.test(key)&&!fields.has(key.toLowerCase()))
      fields.set(key.toLowerCase(),{path,type:obj.type})
    }
    for(const [k,x] of Object.entries(obj)){
      if(k==='properties'&&object(x)&&path){
        for(const [name,prop] of Object.entries(x))visit(prop,[...path,name])
      }else visit(x,null)
    }
  }
  visit(schema,[])
  return fields
}
function addHeaders(headers,fields,args){
  for(const [k,{path,type}] of fields??[]){
    let v=args
    for(const key of path)v=object(v)&&Object.hasOwn(v,key)?v[key]:undefined
    if(v===undefined)continue
    check(type==='integer'?Number.isSafeInteger(v):typeof v===type)
    const text=String(v)
    headers['mcp-param-'+k]=/^[\x20-\x7e]+$/.test(text)&&text.trim()===text&&!text.startsWith('=?base64?')?
      text:'=?base64?'+Buffer.from(text).toString('base64')+'?='
  }
}

export function createClient(options={}){
  const controller=new AbortController(),url=options.url
  const auth=openAuth(options,controller.signal)
  return bindClient(url,auth,controller,true)
}

// 本地插件复用同一 RPC 传输，但探测工具、初始化都不触发浏览器授权。
export function bindClient(url,auth,controller,interactive=false){
  let legacy,serial=0
  const headersByTool=new Map()
  async function rpc(message,{signal}={}){
    try{
      check(object(message)&&message.jsonrpc==='2.0')
      check(methods.has(message.method),'METHOD')
      const {method,id,params={}}=message
      const notification=method==='notifications/initialized'
      check(object(params)&&(notification?id===undefined:validId(id)))
      const version=params._meta?.[prefix+'protocolVersion']
      const headers={'content-type':'application/json',accept:'application/json, text/event-stream'}
      if(version!==undefined){
        check(typeof version==='string'&&/^\d{4}-\d\d-\d\d$/.test(version)&&method!=='initialize')
        headers['mcp-protocol-version']=version
        headers['mcp-method']=method
      }else if(method!=='initialize'&&legacy)headers['mcp-protocol-version']=legacy
      if(method==='tools/call'){
        check(validName(params.name)&&object(params.arguments??{}))
        if(version){
          headers['mcp-name']=params.name
          addHeaders(headers,headersByTool.get(params.name),params.arguments)
        }
      }
      const body=JSON.stringify(message)
      check(Buffer.byteLength(body)<=maxBytes)
      const active=signal?AbortSignal.any([signal,controller.signal]):controller.signal
      active.throwIfAborted()
      const session=await auth.acquire(interactive&&['initialize','server/discover','tools/list'].includes(method))
      active.throwIfAborted()
      headers.authorization='Bearer '+session.access
      // 包括 HTTP 401 在内，任何 RPC 都不会在这里二次发送。
      const res=await request(url,{method:'POST',headers,body},active)
      if(res.status===401)await auth.expire(session)
      if(res.status===401||res.status===403||notification){
        await res.body?.cancel()
        check(res.status!==401,'AUTH_REQUIRED')
        check(res.status!==403,'PERMISSION')
        check(res.status===202,'NETWORK')
        return
      }
      const event=(res.headers.get('content-type')??'').split(';')[0].trim()==='text/event-stream'
      const data=event?await readEvent(res):await readJson(res,maxBytes)
      check(object(data)&&data.jsonrpc==='2.0'&&data.id===id&&object(data.result)!==object(data.error)&&
        !('method'in data)&&(res.ok||object(data.error)),'NETWORK')
      const raw=JSON.stringify(data)
      check(!raw.includes(session.access)&&!raw.includes(session.refresh)&&
        !/"(?:access_token|refresh_token|client_secret|code_verifier|authorization)"\s*:/i.test(raw),'NETWORK')
      if(session.keyId){
        const secret=/"(?:proof|signature|private_?key|device_?code)"\s*:/i
        check(!secret.test(raw)&&!data.result?.content?.some(p=>typeof p?.text==='string'&&secret.test(p.text)),'NETWORK')
      }
      if(method==='initialize'&&data.result){
        const v=data.result.protocolVersion
        check(['2025-03-26','2025-06-18','2025-11-25'].includes(v),'NETWORK')
        legacy=v
      }
      if(method==='tools/list'&&data.result){
        check(Array.isArray(data.result.tools),'NETWORK')
        if(!params.cursor)headersByTool.clear()
        data.result.tools=data.result.tools.filter(tool=>{
          if(!validName(tool?.name)||tool.inputSchema?.type!=='object')return false
          try{headersByTool.set(tool.name,headerFields(tool.inputSchema));return true}catch{return false}
        })
      }
      return data
    }catch(e){throw safeError(e)}
  }
  async function invoke(method,params){
    const reply=await rpc({jsonrpc:'2.0',id:++serial,method,params:{...params,_meta:meta}})
    check(!reply.error,reply.error?.code===-32602?'INVALID':'NETWORK')
    return reply.result
  }
  // 嵌入函数调用框架时每次重新取清单。调用方保留原 arguments，不代改业务字段。
  async function functions(){
    const list=[],names=new Set(),pages=new Set()
    let cursor
    do{
      const page=await invoke('tools/list',cursor?{cursor}:{})
      for(const tool of page.tools){
        check(!names.has(tool.name),'NETWORK')
        names.add(tool.name)
        list.push({name:tool.name,description:tool.description??'',parameters:tool.inputSchema})
      }
      cursor=page.nextCursor
      check(cursor===undefined||(typeof cursor==='string'&&cursor.length&&pages.size<128&&!pages.has(cursor)),'NETWORK')
      pages.add(cursor)
    }while(cursor)
    return list
  }
  return {
    async connect(){await auth.acquire(true)},
    functions,call:(name,args={})=>invoke('tools/call',{name,arguments:args}),rpc,
    revoke:auth.revoke,
    close(){if(!controller.signal.aborted){controller.abort();auth.close()}}
  }
}
