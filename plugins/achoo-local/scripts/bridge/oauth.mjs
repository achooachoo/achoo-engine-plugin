import {createHash,randomBytes} from 'node:crypto'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {openSystemBrowser,windowsProfile} from './system.mjs'

const messages={
  CONFIG:'请核对 Engine 完整地址和启动选项。',
  PROFILE:'系统加密配置不可用。请检查当前用户、钥匙串及配置占用情况。',
  NATIVE_UNAVAILABLE:'无法展示本机确认窗口，请本人在 Engine 核实。',
  CLOSED:'连接已关闭。',
  BROWSER:'无法打开系统浏览器。请在有浏览器的本机完成连接。',
  ACCESS_DENIED:'本人未授权，已停止连接。',
  AUTH_REQUIRED:'授权无效或已过期。请在 Engine 核实授权后重新连接。',
  TIMEOUT:'等待本人授权已超时。请重新连接。',
  PERMISSION:'当前授权未覆盖该操作，请在 Engine 核对权限。',
  MEDIA_UNAVAILABLE:'该用途或素材组合不可用。请核实当前能力、权限与指定方式，不自动改道。',
  APPROVAL_MISMATCH:'当前报价或授权不符。请核实原单，不重交。',
  VERSION_CHANGED:'原单或报价已变化，请重查原单并重新核对报价，不要重交。',
  QUOTE_EXPIRED:'报价已过期，请重查原单，勿重复提交。',
  INSUFFICIENT_BALANCE:'本次报价超出可用点数，请核对余额和原单。',
  REVOKE:'未能确认撤权，请在 Engine 成员页核实并撤销本连接。',
  METADATA:'无法验证 Engine 的授权服务和目标资源。',
  NETWORK:'连接或响应异常。请按原请求号核对结果，勿重复提交。',
  METHOD:'不支持该方法。',
  INVALID:'请求不符合通用接口约定。'
}
class BridgeError extends Error{
  constructor(code){super(messages[code]);this.code=code}
}
export function check(condition,code='INVALID'){
  if(!condition)throw new BridgeError(code)
}
export function safeError(e,code='NETWORK'){
  return e instanceof BridgeError?e:new BridgeError(code)
}
export const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const random=()=>randomBytes(32).toString('base64url')
const opaque=x=>typeof x==='string'&&/^[A-Za-z0-9._~-]{16,2048}$/.test(x)

export function endpoint(url){
  check(typeof url==='string'&&(url==='https://engine.achooachoo.ai/agents/mcp'||
    /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/agents\/mcp$/.test(url)),'CONFIG')
  try{const u=new URL(url);if(u.href===url)return u.origin}catch{}
  throw new BridgeError('CONFIG')
}
export async function request(url,options,signal,timeout=20000){
  try{
    return await fetch(url,{...options,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
      signal:AbortSignal.any([signal,AbortSignal.timeout(timeout)])})
  }catch{throw new BridgeError('NETWORK')}
}
export async function readJson(res,max=65536){
  const type=(res.headers.get('content-type')??'').split(';')[0].trim()
  if(type!=='application/json'||Number(res.headers.get('content-length'))>max){
    await res.body?.cancel()
    throw new BridgeError('NETWORK')
  }
  const parts=[]
  let count=0
  for await(const chunk of res.body){
    count+=chunk.length
    check(count<=max,'NETWORK')
    parts.push(chunk)
  }
  return JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(parts)))
}

// 本地只接收一次与 state、签发方和回环地址完全匹配的回跳。
// 浏览器仅得到固定状态文本，错误或重复参数不能提前消费有效回跳。
async function withCallback(origin,signal,authorize){
  const state=random(),server=createServer({requestTimeout:10000,headersTimeout:5000,maxHeaderSize:8192})
  server.maxConnections=8
  server.timeout=10000
  server.listen({host:'127.0.0.1',port:0,exclusive:true})
  try{
    await once(server,'listening',{signal})
    const host='127.0.0.1:'+server.address().port
    const redirect='http://'+host+'/callback'
    const timeout=AbortSignal.timeout(180000)
    const pending=AbortSignal.any([signal,timeout])
    const code=await new Promise((resolve,reject)=>{
      let done=false
      const abort=()=>reject(new BridgeError(signal.aborted?'CLOSED':'TIMEOUT'))
      if(pending.aborted)return abort()
      pending.addEventListener('abort',abort,{once:true})
      server.on('request',(req,res)=>{
        const end=(status,text)=>res.writeHead(status,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store',
          'referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; frame-ancestors 'none'",'connection':'close'}).end(text)
        if(done||req.method!=='GET'||req.headers.host!==host||!req.url.startsWith('/callback?')||req.url.length>4096)
          return end(400,'回跳无效。')
        const p=new URLSearchParams(req.url.slice('/callback?'.length))
        if([...p.keys()].some(k=>p.getAll(k).length!==1)||p.get('iss')!==origin||p.get('state')!==state||
          p.has('code')===p.has('error')||(p.has('code')&&!opaque(p.get('code'))))return end(400,'回跳无效。')
        done=true
        const denied=p.has('error')
        end(200,denied?'本次授权未完成，可以关闭页面。':'回跳已收到。请返回原客户端查看结果。')
        if(denied)reject(new BridgeError(p.get('error')==='access_denied'?'ACCESS_DENIED':'AUTH_REQUIRED'))
        else resolve(p.get('code'))
      })
      authorize({redirect,state,signal:pending}).catch(reject)
    })
    return {code,redirect}
  }finally{
    server.close()
    server.closeIdleConnections()
  }
}

export const localScope='achoo.read achoo.create achoo.delivery achoo.local'

export function openAuth({url,readOnly=false,openBrowser=openSystemBrowser,profile},signal,{localKey,localStore}={}){
  const origin=endpoint(url)
  const local=localKey!==undefined
  check(typeof readOnly==='boolean'&&typeof openBrowser==='function'&&!(local&&readOnly),'CONFIG')
  const scope=local?localScope:readOnly?'achoo.read':'achoo.read achoo.create achoo.delivery'
  const base=origin+'/agents/oauth/'
  let store,session,pending,stopped=false
  function valid(s){
    return object(s)&&opaque(s.access)&&opaque(s.refresh)&&Number.isSafeInteger(s.expires)&&
      typeof s.client==='string'&&/^[A-Za-z0-9._~-]{1,256}$/.test(s.client)
  }
  if(profile!==undefined||local){
    try{
      store=local?localStore:windowsProfile(profile,url,scope)
      session=store.read()
      check(!session||valid(session),'PROFILE')
    }catch{store?.close();throw new BridgeError('PROFILE')}
  }
  function save(value){
    check(!signal.aborted,'CLOSED')
    try{store?.write(value)}
    catch{stopped=true;throw new BridgeError('PROFILE')}
    session=value
  }
  async function metadata(){
    const document=async path=>{
      const res=await request(origin+'/.well-known/'+path,{},signal)
      if(res.status!==200){await res.body?.cancel();throw new BridgeError('METADATA')}
      return readJson(res)
    }
    const m=await document('oauth-protected-resource/agents/mcp')
    check(m.resource===url&&Array.isArray(m.authorization_servers)&&m.authorization_servers.includes(origin),'METADATA')
    const a=await document('oauth-authorization-server')
    check(a.issuer===origin&&a.authorization_endpoint===base+'authorize'&&a.registration_endpoint===base+'register'&&
      a.token_endpoint===base+'token'&&a.revocation_endpoint===base+'revoke'&&
      Array.isArray(a.code_challenge_methods_supported)&&a.code_challenge_methods_supported.includes('S256')&&
      Array.isArray(a.token_endpoint_auth_methods_supported)&&a.token_endpoint_auth_methods_supported.includes('none'),'METADATA')
  }
  async function token(client,fields){
    // 先消耗旧刷新凭据。回包丢失或进程中断时不能再次使用同一凭据。
    if(fields.grant_type==='refresh_token')save(null)
    const start=Date.now()
    const res=await request(base+'token',{method:'POST',body:new URLSearchParams({client_id:client,resource:url,...fields})},signal)
    if(res.status!==200){
      await res.body?.cancel()
      if(res.status===400||res.status===401){save(null);stopped=true;throw new BridgeError('AUTH_REQUIRED')}
      throw new BridgeError('NETWORK')
    }
    const data=await readJson(res)
    const next={client,access:data.access_token,refresh:data.refresh_token,expires:start+data.expires_in*1000}
    check(data.token_type?.toLowerCase()==='bearer'&&valid(next)&&Number.isInteger(data.expires_in)&&
      data.expires_in>0&&data.expires_in<=900&&next.refresh!==fields.refresh_token&&
      ((!local&&!data.scope)||typeof data.scope==='string'&&data.scope.split(' ').sort().join(' ')===scope.split(' ').sort().join(' ')),'AUTH_REQUIRED')
    save(next)
    return next
  }
  async function login(){
    await metadata()
    const verifier=random(),challenge=createHash('sha256').update(verifier).digest('base64url')
    let client
    const {code,redirect}=await withCallback(origin,signal,async({redirect,state,signal:waiting})=>{
      const name=local?'Achoo Engine':'Achoo Bridge'
      const registration={client_name:profile?name+' · '+profile:name,scope,redirect_uris:[redirect],token_endpoint_auth_method:'none',
        response_types:['code'],grant_types:['authorization_code','refresh_token']}
      if(local)registration.achoo_confirmation_key=localKey
      const res=await request(base+'register',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify(registration)},waiting)
      if(res.status!==201){await res.body?.cancel();throw new BridgeError('AUTH_REQUIRED')}
      const data=await readJson(res)
      client=data.client_id
      check(typeof client==='string'&&/^[A-Za-z0-9._~-]{1,256}$/.test(client)&&data.client_secret===undefined,'AUTH_REQUIRED')
      const params=new URLSearchParams({client_id:client,response_type:'code',redirect_uri:redirect,state,scope,resource:url,
        code_challenge_method:'S256',code_challenge:challenge})
      try{await openBrowser(base+'authorize?'+params)}catch{throw new BridgeError('BROWSER')}
    })
    return token(client,{grant_type:'authorization_code',redirect_uri:redirect,code,code_verifier:verifier})
  }
  function acquire(interactive){
    check(!signal.aborted,'CLOSED')
    check(!stopped,'AUTH_REQUIRED')
    if(pending)return pending
    if(session&&session.expires>Date.now()+30000)return Promise.resolve(session)
    check(session||interactive,'AUTH_REQUIRED')
    const rotating=!!session
    const next=rotating?token(session.client,{grant_type:'refresh_token',refresh_token:session.refresh}):login()
    pending=next.catch(e=>{
      if(rotating||e.code==='ACCESS_DENIED')stopped=true
      throw safeError(e,rotating?'AUTH_REQUIRED':'NETWORK')
    }).finally(()=>{pending=null})
    return pending
  }
  async function revoke(){
    check(!signal.aborted,'CLOSED')
    stopped=true
    try{
      if(pending)await pending
      check(session,'AUTH_REQUIRED')
      const body=new URLSearchParams({client_id:session.client,token:session.refresh})
      const res=await request(base+'revoke',{method:'POST',body},signal)
      await res.body?.cancel()
      check(res.status===200,'REVOKE')
      save(null)
    }catch(e){throw new BridgeError(e.code==='AUTH_REQUIRED'?'AUTH_REQUIRED':'REVOKE')}
  }
  return {acquire,revoke,expire(s){if(session===s)save({...s,expires:0})},close(){session=null;store?.close()}}
}
