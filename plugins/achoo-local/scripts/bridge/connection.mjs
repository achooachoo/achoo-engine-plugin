import {bindClient} from './client.mjs'
import {check,endpoint,localScope,object,openAuth,readJson,request,safeError} from './oauth.mjs'
import {openSystemBrowser,windowsProfile} from './system.mjs'
import {createHash,createPrivateKey,createPublicKey,generateKeyPairSync,randomUUID,sign} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
const uploadId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value)
const formats={'image/jpeg':/\.jpe?g$/i,'image/png':/\.png$/i,'image/webp':/\.webp$/i,'audio/wav':/\.wav$/i}
const permissions=localScope.split(' ')
const knownStatus=s=>['needs_confirmation','queued','waiting_for_card','running','cancelling','cancelled',
  'completed','failed','delivery_pending','needs_reconciliation'].includes(s)
const quoteFields=c=>JSON.stringify([c.orderId,c.appId,c.status,c.canApprove,c.confirmationId,c.proof,c.tier,
  c.prompt,c.images,c.spec,c.quote,c.parentOrderId])

async function pair(keyId,onKeyId,login){
  const {signal}=login
  try{
    if(onKeyId){
      if(await onKeyId(keyId)===false)login.abort('ACCESS_DENIED')
      return
    }
    const native=await import('../native.mjs')
    const notice=await native.showPairing(keyId,{signal})
    if(notice?.status!=='started'){
      login.abort(notice?.status==='cancelled'?'ACCESS_DENIED':'NATIVE_UNAVAILABLE')
      return
    }
    notice.closed.then(status=>{
      if(status!=='dismissed')login.abort(status==='unavailable'?'NATIVE_UNAVAILABLE':'ACCESS_DENIED')
    },()=>login.abort('NATIVE_UNAVAILABLE'))
  }catch{login.abort('NATIVE_UNAVAILABLE')}
}

// 只在取票、轮换、撤权时占用配置。刷新前提交旧凭据的删除，丢回执不能重试。
// 每次重新读取本机密文，其他进程重新绑定后，旧实例须显式 connect 才可换身份。
function localAuth({profile,url,openBrowser},signal){
  check(profile===undefined||typeof profile==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(profile),'CONFIG')
  const cache={}
  let memory=null,binding,identity,sequence=Promise.resolve()
  async function lock(){
    if(profile===undefined)return {read:()=>memory,write:value=>{memory=value},close(){}}
    const profileStore=process.platform==='darwin'?(await import('./connection-mac.mjs')).macProfile:windowsProfile
    const until=Date.now()+25000
    for(;;){
      check(!signal.aborted,'CLOSED')
      try{return profileStore(profile,url,localScope,cache)}
      catch(e){
        check(e?.code==='PROFILE_BUSY'&&Date.now()<until,'PROFILE')
        await delay(80,undefined,{signal}).catch(()=>check(false,'CLOSED'))
      }
    }
  }
  async function lease(action,arg){
    check(!signal.aborted,'CLOSED')
    const store=await lock()
    const pairing=new AbortController()
    try{
      const entry=store.read(),previous=entry?.session
      const login=action==='connect'
      if(action==='expire'){
        if(previous?.access===arg.access)store.write({...entry,session:{...previous,expires:0}})
        return
      }
      check(login||previous&&(!binding||binding===previous.client),'AUTH_REQUIRED')
      const privateKey=entry?createPrivateKey({key:Buffer.from(entry.device,'base64url'),type:'pkcs8',format:'der'}):
        generateKeyPairSync('ed25519').privateKey
      check(privateKey.asymmetricKeyType==='ed25519','PROFILE')
      const der=createPublicKey(privateKey).export({type:'spki',format:'der'})
      const keyId=createHash('sha256').update(der).digest('hex').slice(0,12)
      const active=AbortSignal.any([signal,pairing.signal])
      if(!entry)await pair(keyId,arg,pairing)
      check(!active.aborted,'CLOSED')
      const localStore={
        read:()=>previous,
        write:session=>store.write(session?{session,device:privateKey.export({type:'pkcs8',format:'der'}).toString('base64url')}:null),
        close(){}
      }
      const oauth=openAuth({profile,url,openBrowser},active,{localKey:der.toString('base64url'),localStore})
      if(action==='revoke')return await oauth.revoke()
      const session=await oauth.acquire(login)
      if(binding!==session.client)identity=undefined
      binding=session.client
      return {...session,keyId,sign:body=>sign(null,body,privateKey).toString('base64url')}
    }catch(e){
      if(pairing.signal.aborted)check(false,pairing.signal.reason)
      throw safeError(e,'PROFILE')
    }finally{pairing.abort();store.close()}
  }
  function serial(action,arg){
    const pending=sequence.then(()=>lease(action,arg))
    sequence=pending.catch(()=>{})
    return pending
  }
  return {
    acquire:(login,onKeyId)=>serial(login?'connect':'get',onKeyId),
    identify(session,id){
      check(binding===session.client&&(!identity||identity===id),'AUTH_REQUIRED')
      identity=id
    },
    revoke:()=>serial('revoke'),expire:s=>serial('expire',s),
    close(){memory=null;cache.sealed=null;cache.value=null}
  }
}

export function createConnection({profile,url='https://engine.achooachoo.ai/agents/mcp',openBrowser=openSystemBrowser}={}){
  const origin=endpoint(url),controller=new AbortController(),{signal}=controller
  check(typeof openBrowser==='function','CONFIG')
  const auth=localAuth({profile,url,openBrowser},signal)
  const bridge=bindClient(url,auth,controller)

  // 操作名和目标站点只能来自本模块。失败时不重发，任何错误都不回传服务端正文。
  async function post(action,body,{session,active=signal}={}){
    try{
      session??=await auth.acquire(false)
      check(!active.aborted,'CLOSED')
      const media=action==='delivery'
      const headers={'content-type':'application/json',accept:media?'video/mp4':'application/json',
        authorization:'Bearer '+session.access}
      const res=await request(origin+'/agents/local/'+action,{method:'POST',headers,body:JSON.stringify(body)},
        active,media||action==='upload'?300000:20000)
      if(res.status!==200){
        await res.body?.cancel()
        if(res.status===401)await auth.expire(session)
        check(res.status!==401,'AUTH_REQUIRED')
        check(res.status!==403,'PERMISSION')
        check(false,'NETWORK')
      }
      if(media){
        const bytes=Number(res.headers.get('content-length'))
        if(res.headers.get('content-type')!=='video/mp4'||!Number.isSafeInteger(bytes)||bytes<=0||
          !/^[0-9a-f]{64}$/.test(res.headers.get('x-achoo-sha256')??'')){
          await res.body?.cancel()
          check(false,'NETWORK')
        }
        return res
      }
      const result=await readJson(res,action==='review'?262144:65536)
      const raw=JSON.stringify(result)
      check(object(result)&&!raw.includes(session.access)&&!raw.includes(session.refresh),'NETWORK')
      return result
    }catch(e){throw safeError(e)}
  }

  async function connect({onKeyId}={}){
    check(onKeyId===undefined||typeof onKeyId==='function','CONFIG')
    return state({session:await auth.acquire(true,onKeyId)})
  }
  async function state(options){
    const session=options?.session??await auth.acquire(false)
    const {connectionId,scopes,expiresAt,preferencesUrl}=await post('state',{},{...options,session})
    check(Array.isArray(scopes)&&scopes.length===permissions.length&&permissions.every(x=>scopes.includes(x)),'PERMISSION')
    check(typeof connectionId==='string'&&/^[0-9a-f]{64}$/.test(connectionId)&&typeof expiresAt==='string'&&
      Number.isFinite(Date.parse(expiresAt))&&new Date(expiresAt).toISOString()===expiresAt,'NETWORK')
    check(Date.parse(expiresAt)>Date.now(),'AUTH_REQUIRED')
    check(preferencesUrl===undefined||preferencesUrl===origin+'/portal/#local='+connectionId,'NETWORK')
    auth.identify(session,connectionId)
    return {connectionId,expiresAt,scopes,...(preferencesUrl?{preferencesUrl}:{})}
  }

  async function upload({id,name,mime,base64}={}){
    check(uploadId(id)&&typeof name==='string'&&name.length<=180&&!/[<>:"/\\|?*\x00-\x1f]/.test(name)&&
      typeof mime==='string'&&Object.hasOwn(formats,mime)&&formats[mime].test(name))
    const max=mime==='audio/wav'?44+48000*4*15:8*1024*1024
    check(typeof base64==='string'&&base64.length>0&&base64.length<=4*Math.ceil(max/3)&&
      base64.length%4===0&&Buffer.byteLength(base64,'base64')<=max&&Buffer.from(base64,'base64').toString('base64')===base64)
    const {assetId,role}=await post('upload',{id,name,mime,base64})
    check(uuid(assetId)&&(mime==='audio/wav'?role==='audio':['reference','first','last'].includes(role)),'NETWORK')
    return {assetId,role}
  }
  async function download(orderId){
    check(uuid(orderId))
    return post('delivery',{orderId})
  }
  async function openPage(page){
    const prefix=origin+'/portal/#'
    check(typeof page==='string'&&page.startsWith(prefix))
    const target=page.slice(prefix.length)
    if(target.startsWith('local=')){
      check(/^local=[0-9a-f]{64}$/.test(target))
      check(page===(await state()).preferencesUrl,'PERMISSION')
    }else{
      check(target.startsWith('review=')&&uuid(target.slice(7))||target.startsWith('asset=')&&uploadId(target.slice(6)))
      await state()
    }
    check(!signal.aborted,'CLOSED')
    try{await openBrowser(page)}catch{check(false,'BROWSER')}
  }
  // 费用确认仅接受本机可信窗口的严格 true。报价、授权和密钥在窗口返回后重新核验。
  const confirming=new Set()
  async function confirm(orderId,{signal:cancel}={}){
    check(uuid(orderId)&&!confirming.has(orderId))
    const active=cancel?AbortSignal.any([cancel,signal]):signal
    check(!active.aborted,'CLOSED')
    confirming.add(orderId)
    try{
      const first=await auth.acquire(false)
      const start={session:first,active}
      const {connectionId}=await state(start)
      const {card}=await post('review',{orderId},start)
      check(card?.orderId===orderId&&card.appId==='agent'&&knownStatus(card.status),'NETWORK')
      const declined={orderId,status:card.status,confirmed:false}
      if(card.status!=='needs_confirmation'||card.canApprove!==true)return declined
      const {confirmationId,proof,tier,quote}=card
      const maxUnits=quote?.units
      check(uuid(confirmationId)&&typeof proof==='string'&&/^[a-f0-9]{64}$/.test(proof)&&
        typeof tier==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(tier)&&
        Number.isSafeInteger(maxUnits)&&maxUnits>0&&quote.currency==='LOCAL_POINT'&&quote.realPayment===false&&
        Date.parse(quote.expiresAt)>Date.now(),'PERMISSION')
      const before=quoteFields(card)
      let approved
      try{
        const native=await import('../native.mjs')
        approved=await native.confirmNative(card,{keyId:first.keyId,signal:active})
      }catch{check(false,active.aborted?'CLOSED':'NATIVE_UNAVAILABLE')}
      check(!active.aborted,'CLOSED')
      if(approved!==true)return declined
      const session=await auth.acquire(false),current={session,active}
      check(session.client===first.client&&session.keyId===first.keyId&&
        (await state(current)).connectionId===connectionId,'AUTH_REQUIRED')
      const fresh=await post('review',{orderId},current)
      check(fresh.card&&before===quoteFields(fresh.card)&&Date.parse(fresh.card.quote.expiresAt)>Date.now(),'PERMISSION')
      check(!active.aborted,'CLOSED')
      const requestId=randomUUID()
      const data=['achoo-local-approve-v1',connectionId,orderId,confirmationId,proof,tier,maxUnits,requestId]
      const signature=session.sign(Buffer.from(JSON.stringify(data)))
      const result=await post('approve',{orderId,confirmationId,proof,tier,maxUnits,requestId,signature},current)
      check(result.orderId===orderId&&knownStatus(result.status)&&result.status!=='needs_confirmation','NETWORK')
      return {orderId,status:result.status,confirmed:true}
    }finally{confirming.delete(orderId)}
  }
  return {connect,state:()=>state(),confirm,functions:bridge.functions,call:bridge.call,
    upload,download,openPage,revoke:bridge.revoke,close:bridge.close}
}
