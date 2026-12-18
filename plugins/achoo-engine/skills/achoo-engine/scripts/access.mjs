import {logoutRequest} from './authorization.mjs'
import {setTimeout as delay} from 'node:timers/promises'
import {bound,cardMode,pairing,pluginVersion} from './cards.mjs'
import {validRelease,verifyCore} from './core.mjs'

export const runtimes=Object.freeze(['codex','codex-cli','codex-plugin','claude-desktop','claude-code','cursor',
  'openclaw','hermes','codebuddy','workbuddy','gemini-cli','opencode','deepseek-harness','generic'])
export function appFor(runtime){
  if(!runtimes.includes(runtime))return null
  return runtime.startsWith('codex')?'codex':runtime==='claude-desktop'?'claude':runtime
}

const portal='https://engine.achooachoo.ai/portal/'
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s)
const ticket=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s)
const keys=(obj,fields)=>obj&&Object.getPrototypeOf(obj)===Object.prototype&&
  Object.keys(obj).length===fields.length&&fields.every(k=>Object.hasOwn(obj,k))
const grantKeys=['appId','token','deviceId','expiresAt']
const local=['cardMode','cardHost','cardKey']
const same=(row,grant)=>row&&[...grantKeys,...local,'pluginVersion'].every(k=>row[k]===grant[k])
class Refusal extends Error {
  constructor(code){super(code);this.code=code}
}
function check(ok,code='INVALID_RESPONSE'){if(!ok)throw new Refusal(code)}
async function guard(action){
  try{return await action()}
  catch(e){throw e instanceof Refusal?e:new Refusal(e?.code==='BUSY'?'BUSY':'ACCESS_FAILED')}
}

function until(s,max){
  // 只容忍服务端签发时钟快两分钟，不改变 expiresAt 或到期判定。
  const time=Date.parse(s)
  check(typeof s==='string'&&Number.isFinite(time)&&new Date(time).toISOString()===s&&time<=Date.now()+max+120000)
  return time
}
function fresh(row,appId){
  check(row.appId===appId&&uuid(row.deviceId)&&ticket(row.token),'INVALID_GRANT')
  return until(row.expiresAt,row.pluginVersion===pluginVersion?604800000:86400000)>Date.now()
}
function response(r,binary){
  if(r?.status===401||r?.status===403)throw new Refusal('UNAUTHORIZED')
  check(r?.status!==429,'RATE_LIMITED')
  const type=r?.headers?.['content-type']
  check(r?.status===200&&typeof type==='string'&&!Object.keys(r.headers).some(k=>
    /^(location|set-cookie|content-encoding|content-range)$/i.test(k)))
  if(binary){
    check(/^application\/octet-stream$/i.test(type)&&Buffer.isBuffer(r.body)&&
      (r.headers['content-length']===undefined||r.headers['content-length']===String(r.body.length)))
    return r.body
  }
  check(/^application\/json(?:;\s*charset=utf-8)?$/i.test(type)&&keys(r.body,['ok','result'])&&r.body.ok===true)
  return r.body.result
}

export function createAccess({release,platform}){
  const published=release!=null
  const checked=runtime=>{
    const appId=appFor(runtime)
    check(appId,'UNKNOWN')
    check(published,'UNRELEASED')
    check(validRelease(release)&&platform,'NOT_CONFIGURED')
    return appId
  }
  async function locked(runtime,action){
    const appId=checked(runtime)
    const unlock=await platform.lock(runtime)
    check(typeof unlock==='function','BUSY')
    try{return await action(appId)}
    finally{await unlock()}
  }
  async function load(runtime){
    const appId=checked(runtime)
    const row=await platform.vault.get(runtime)
    if(row==null)return {state:'unbound',appId}
    const fields=['runtime',...grantKeys]
    if(row.pluginVersion===pluginVersion)fields.push('pluginVersion')
    check(row.runtime===runtime&&(keys(row,fields)||keys(row,[...fields,...local])&&bound(row)),'INVALID_GRANT')
    return {state:fresh(row,appId)?'ready':'expired',appId,expiresAt:row.expiresAt,row:{...row}}
  }
  async function post(path,body,signal,token){
    signal?.throwIfAborted()
    const headers={'content-type':'application/json'}
    if(token)headers.authorization='Bearer '+token
    const r=await platform.request({method:'POST',url:portal+'api/plugin-'+path,headers,body,
      redirect:'error',credentials:'omit',signal})
    signal?.throwIfAborted()
    return response(r,path==='core')
  }
  async function approval(runtime,signal,announce,claim,handshake){
    const pair=claim?pairing(handshake):null
    const start=await post('start',pair?{runtime,...pair.start}:{runtime,pluginVersion},signal)
    check(keys(start,['id','deviceCode','userCode','expiresAt','interval'])&&uuid(start.id)&&
      ticket(start.deviceCode)&&typeof start.userCode==='string'&&/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(start.userCode)&&start.interval===5)
    const {id,deviceCode,userCode,expiresAt}=start
    const end=until(expiresAt,600000)
    check(end>Date.now(),'EXPIRED')
    const url=portal+'#plugin='+id
    await announce({url,userCode,expiresAt})
    // 浏览器不可用时仍能手动打开同一公开确认页。
    void guard(()=>platform.openBrowser(url)).catch(()=>{})
    for(let n=0;n<120&&Date.now()<end;n++){
      signal?.throwIfAborted()
      if(platform.sleep)await platform.sleep(5000,signal)
      else await delay(5000,undefined,{signal})
      check(Date.now()<end,'EXPIRED')
      const result=await post('poll',{id,deviceCode},signal)
      if(result?.state==='approved'){
        const grant=result.grant
        check(keys(result,['state','grant'])&&grant&&grant.token!==deviceCode)
        if(keys(grant,grantKeys))return grant
        check(pair&&keys(grant,[...grantKeys,'cardMode'])&&grant.cardMode===cardMode)
        return {...grant,...pair.local}
      }
      check(keys(result,['state']))
      check(result.state!=='denied','DENIED')
      check(result.state!=='expired','EXPIRED')
      check(result.state==='pending')
    }
    throw new Refusal('EXPIRED')
  }
  async function install(row,signal){
    const b=await post('core',{appId:row.appId},signal,row.token)
    check(b.length===release.bytes,'CORE_FAILED')
    const bytes=Buffer.from(b)
    try{check(verifyCore({release,bytes})===true)}
    catch{throw new Refusal('CORE_FAILED')}
    check(fresh(row,appFor(row.runtime)),'EXPIRED')
    check(await platform.cache.install(bytes)===true&&await platform.cache.inspect()===true,'CORE_FAILED')
  }
  async function connect(runtime,{signal,announce=()=>{},claim=false,handshake}={}){
    return locked(runtime,async appId=>{
      check(!claim||runtime==='codex-plugin')
      const current=await load(runtime)
      const retain=current.state==='ready'
      const existing=retain&&(current.row.pluginVersion===pluginVersion&&(!claim||bound(current.row))||!await platform.cache.inspect())
      const row=existing?current.row:{...await approval(runtime,signal,announce,claim,handshake),runtime,pluginVersion}
      if(retain&&!existing&&(claim||bound(current.row))&&!bound(row))return {state:'basic',appId}
      check(fresh(row,appId),'EXPIRED')
      if(!existing||!await platform.cache.inspect()){
        await install(row,signal)
      }
      signal?.throwIfAborted()
      check(fresh(row,appId),'EXPIRED')
      try{
        if(!existing)await platform.vault.put(runtime,row)
        const {row:saved,...info}=await load(runtime)
        signal?.throwIfAborted()
        check(info.state==='ready'&&same(saved,row),'VAULT_FAILED')
        return claim&&(saved.pluginVersion!==pluginVersion||!bound(saved))?{state:'basic',appId}:info
      }catch(e){
        if(!existing){
          if(current.row)await platform.vault.put(runtime,current.row)
          else await platform.vault.remove(runtime)
        }
        throw e
      }
    })
  }
  return {
    inspect:runtime=>guard(async()=>{
      if(!published&&appFor(runtime))return {state:'unreleased',appId:appFor(runtime)}
      const {row,...info}=await load(runtime)
      if(info.state==='ready'&&!await platform.cache.inspect())info.state='repair'
      return info
    }),
    connect:(r,options)=>guard(()=>connect(r,options)),
    logout:r=>guard(()=>locked(r,async appId=>{
      let revoked=false
      try{
        const {row,state}=await load(r)
        if(state==='ready'){
          const ack=await post('logout',logoutRequest(row),undefined,row.token)
          revoked=keys(ack,['revoked','deviceId'])&&ack.revoked===true&&ack.deviceId===row.deviceId
        }
      }catch{/* 网络或签名失败时仍清除本机票，不能宣称远端已撤销。 */}
      await platform.vault.remove(r)
      check(await platform.vault.get(r)==null,'VAULT_FAILED')
      return {state:'unbound',appId,revoked}
    })),
    open:r=>guard(async()=>{
      const {row,state}=await load(r)
      check(state==='ready',state.toUpperCase())
      const entry=await platform.cache.open()
      check(typeof entry?.run==='function','CORE_FAILED')
      const current=await load(r)
      check(current.state==='ready'&&same(current.row,row),'INVALID_GRANT')
      return {entry,...row}
    }),
    current:(r,grant)=>guard(async()=>{
      const {row,state}=await load(r)
      return state==='ready'&&same(row,grant)
    }),
    invalidate:(r,grant)=>guard(()=>locked(r,async()=>{
      if(same((await load(r)).row,grant))await platform.vault.remove(r)
    }))
  }
}
