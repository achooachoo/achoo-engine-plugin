import {mediaConflict,mediaRequest,orderStorage,readDirect,uploadDirect} from './connection-media.mjs'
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
const digest=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)
const positive=x=>Number.isSafeInteger(x)&&x>0
const validTier=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(x)
const displayText=x=>typeof x==='string'&&x.isWellFormed()&&
  !/(?:\0|:\/\/|blob:|data:[^,\s]{0,128},|Bearer\s+\S|[a-z]:[\\/]|\\\\|\/(?:Users|home|private|Volumes|tmp)\/)/i.test(x)

// 逐层重建聊天展示字段。证明和确认号只在连接内部核对，不交给工具。
function displayCard(c){
  const {orderId,appId,status,tier,tiers,recommendedTier,canChoose,canApprove,summary,prompt,
    prices,step,displayAspect,parentOrderId}=c
  const {units,currency,realPayment,expiresAt}=c.quote??{}
  const {width,height,frames,fps}=c.spec??{}
  check(canApprove===true&&!c.needsChoice&&!c.pilot&&uuid(c.confirmationId)&&digest(c.proof),'PERMISSION')
  check(step===undefined||step?.version===1&&step.actor==='self'&&step.kind==='confirm_fee'&&
    Array.isArray(step.controls)&&step.controls.length===1&&step.controls[0]==='confirm','NETWORK')
  check(positive(units)&&currency==='LOCAL_POINT'&&realPayment===false&&typeof expiresAt==='string'&&
    Number.isFinite(Date.parse(expiresAt))&&new Date(expiresAt).toISOString()===expiresAt,'NETWORK')
  check(Date.parse(expiresAt)>Date.now(),'QUOTE_EXPIRED')
  check(Array.isArray(tiers)&&tiers.includes(tier)&&tiers.every(validTier)&&new Set(tiers).size===tiers.length&&
    typeof canChoose==='boolean'&&(!canChoose||tiers.length>1)&&
    (recommendedTier===undefined||tiers.includes(recommendedTier)),'NETWORK')
  check(object(prices)&&prices[tier]===units&&Object.keys(prices).length===tiers.length&&
    tiers.every(k=>Object.hasOwn(prices,k)&&positive(prices[k])),'NETWORK')
  check([width,height,frames,fps].every(positive)&&
    (displayAspect===undefined||displayAspect==='9:16'&&width===768&&height===1344)&&
    (parentOrderId===undefined||uuid(parentOrderId)&&parentOrderId!==orderId&&!canChoose),'NETWORK')
  check(displayText(prompt)&&prompt.trim()&&(summary===undefined||displayText(summary)),'NETWORK')
  check(Array.isArray(c.images)&&c.images.length<=12,'NETWORK')
  const images=c.images.map(item=>{
    const {role,sampleRate,frames}=item??{}
    check(['reference','first','last','audio'].includes(role),'NETWORK')
    if(role!=='audio')return {role}
    check([16000,22050,24000,32000,44100,48000].includes(sampleRate)&&positive(frames)&&
      frames>=2*sampleRate&&frames<=15*sampleRate,'NETWORK')
    return {role,sampleRate,frames}
  })
  const card={orderId,appId,status,tier,tiers,canChoose,canApprove,prompt,images,spec:{width,height,frames,fps},
    quote:{units,currency,realPayment,expiresAt},prices:Object.fromEntries(tiers.map(k=>[k,prices[k]]))}
  if(recommendedTier!==undefined)card.recommendedTier=recommendedTier
  if(summary!==undefined)card.summary=summary
  if(displayAspect!==undefined)card.displayAspect=displayAspect
  if(parentOrderId!==undefined)card.parentOrderId=parentOrderId
  return card
}

const exact=(value,keys)=>object(value)&&Reflect.ownKeys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k))
const delegated=mode=>['today_first','today_fast','today_quality'].includes(mode)
const selection=(mode,cap)=>mode==='manual'?cap===0:mode==='today'||delegated(mode)?cap==='all':
  mode==='auto_first'?positive(cap)&&cap<=1000000:
  ['auto','skip'].includes(mode)&&(cap==='all'||positive(cap)&&cap<=1000000)

// 只投影可展示的字段。保存时按原来的截止时间核对，重读不得给旧卡续期。
function settingsView(data,grant,date,deadline){
  const {connectionId,expiresAt}=grant
  const {chat,preference:p,available,validUntil}=data
  check(exact(data,['preference','available','chat','validUntil'])&&exact(chat,['available','enabled','revision'])&&
    exact(p,['revision','firstDone','mode','cap','spent','until']),'NETWORK')
  check(chat.available===true&&chat.enabled===true&&chat.revision===grant.chat.revision,'PERMISSION')
  const {revision,mode,cap,firstDone,spent,until}=p
  const now=Date.now(),midnight=(Math.floor((now+28800000)/86400000)+1)*86400000-28800000
  const limit=Math.min(midnight,Date.parse(expiresAt))
  check(positive(validUntil)&&now<validUntil&&validUntil<=limit,'NETWORK')
  // 只用本次响应的规范 HTTP Date 佐证小幅时差。Date 向下取整到秒，不能据此延长卡片或签名。
  const sent=Date.parse(date),skew=5000,ttl=300000
  const recent=Math.abs(sent-now)<=skew&&new Date(sent).toUTCString()===date
  if(validUntil>now+ttl)check(recent&&validUntil<=sent+ttl+999&&validUntil<=now+ttl+skew,'NETWORK')
  check(uuid(revision)&&typeof firstDone==='boolean'&&Number.isSafeInteger(available)&&available>=0&&selection(mode,cap)&&
    Number.isSafeInteger(spent)&&spent>=0&&(mode==='today'||delegated(mode)||spent<=1000000)&&
    (firstDone||spent===0||mode==='auto_first'||delegated(mode)),'NETWORK')
  if(mode==='manual')check(spent===0&&until===null,'NETWORK')
  else check((cap==='all'||spent<cap)&&typeof until==='string'&&Date.parse(until)<=limit&&
    Date.parse(until)>=validUntil&&new Date(until).toISOString()===until,'NETWORK')
  const end=Math.min(validUntil,now+ttl)
  deadline??=end
  check(now<deadline&&deadline<=end&&(!recent||sent<deadline),'VERSION_CHANGED')
  const preference={firstDone,mode,cap,spent,until}
  const binding=['achoo-settings-view-v1',connectionId,chat.revision,revision,preference,available,deadline]
  const settingsId=createHash('sha256').update(JSON.stringify(binding)).digest('hex')
  return {settingsId,validUntil:deadline,preference,available}
}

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
  let lastGrant

  // 操作名和目标站点只能来自本模块。失败时不重发，任何错误都不回传服务端正文。
  async function post(action,body,{session,active=signal,withDate=false}={}){
    try{
      session??=await auth.acquire(false)
      check(!active.aborted,'CLOSED')
      const media=action==='delivery'
      const headers={'content-type':'application/json','x-achoo-generation':'1',accept:media?'video/mp4':'application/json',
        authorization:'Bearer '+session.access}
      const res=await request(origin+'/agents/local/'+action,{method:'POST',headers,body:JSON.stringify(body)},
        active,media||action==='upload'?300000:20000)
      if(res.status!==200){
        if(action==='media'&&res.status===409)await mediaConflict(res)
        await res.body?.cancel()
        if(res.status===401)await auth.expire(session)
        check(res.status!==401,'AUTH_REQUIRED')
        check(res.status!==403,'PERMISSION')
        if(action==='media'&&body.action==='chunk'&&res.status<500)check(false,'INVALID')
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
      const result=await readJson(res,action==='review'?262144:action==='media'&&body.action==='read'?1050624:65536)
      const raw=JSON.stringify(result)
      check(object(result)&&!raw.includes(session.access)&&!raw.includes(session.refresh),'NETWORK')
      return withDate?{data:result,date:res.headers.get('date')}:result
    }catch(e){throw safeError(e)}
  }

  async function connect({onKeyId}={}){
    check(onKeyId===undefined||typeof onKeyId==='function','CONFIG')
    return state({session:await auth.acquire(true,onKeyId)})
  }
  async function state(options){
    const session=options?.session??await auth.acquire(false)
    const {connectionId,scopes,expiresAt,preferencesUrl,chat,generation,storage}=await post('state',{},{...options,session})
    check(Array.isArray(scopes)&&scopes.length===permissions.length&&permissions.every(x=>scopes.includes(x)),'PERMISSION')
    check(typeof connectionId==='string'&&/^[0-9a-f]{64}$/.test(connectionId)&&typeof expiresAt==='string'&&
      Number.isFinite(Date.parse(expiresAt))&&new Date(expiresAt).toISOString()===expiresAt,'NETWORK')
    check(Date.parse(expiresAt)>Date.now(),'AUTH_REQUIRED')
    check(preferencesUrl===undefined||preferencesUrl===origin+'/portal/#local='+connectionId,'NETWORK')
    if(chat!==undefined)check(object(chat)&&Object.keys(chat).length===3&&chat.available===true&&
      typeof chat.enabled==='boolean'&&(uuid(chat.revision)||!chat.enabled&&chat.revision===null),'NETWORK')
    if(generation!==undefined){
      const {signed,version,tier,limit,spent,remaining,revision,used,reserved,pending}=generation
      const amount=n=>Number.isSafeInteger(n)&&n>=0
      check(object(generation)&&Object.keys(generation).length===10&&[used,reserved,pending].every(amount)&&
        used+reserved+pending===spent&&typeof signed==='boolean'&&
        (version==='V1.0'||version==='V1.1'&&storage!==undefined)&&['balanced','fast','quality'].includes(tier)&&uuid(revision)&&amount(spent)&&
        (limit===null?remaining===null:amount(limit)&&remaining===Math.max(0,limit-spent)),'NETWORK')
    }
    // 同一连接一旦声明新协议，缺失的状态不能解释为旧服务。
    if(lastGrant?.connectionId===connectionId&&lastGrant.storage)check(storage!==undefined,'NETWORK')
    if(storage!==undefined)check(object(storage)&&['direct','paused'].includes(storage.mode),'NETWORK')
    auth.identify(session,connectionId)
    const grant={connectionId,expiresAt,scopes,...(preferencesUrl?{preferencesUrl}:{}),...(chat?{chat}:{}),...(generation&&{generation})}
    if(storage){
      const {mode,host,prefix,state,expiresAt}=storage
      grant.storage={mode,host,prefix,state,expiresAt}
    }
    lastGrant={connectionId,expiresAt,storage:!!storage,keyId:session.keyId}
    return grant
  }

  async function transferContext(binding,options){
    const active=chatSignal(options)
    check(!active.aborted,'CLOSED')
    const session=await auth.acquire(false)
    // 旧版桥接调用沿用刚核过的旧连接。官方插件传入本次调用的原身份和截止时间。
    const grant=!binding&&lastGrant&&!lastGrant.storage&&lastGrant.keyId===session.keyId&&
      Date.parse(lastGrant.expiresAt)>Date.now()?{...lastGrant,storage:undefined}:await state({session,active})
    let until=Date.parse(grant.expiresAt)
    if(binding!==undefined){
      check(binding?.connectionId===grant.connectionId,'AUTH_REQUIRED')
      check(Number.isSafeInteger(binding.until),'PERMISSION')
      until=Math.min(binding.until,until)
    }
    check(Date.now()<until,'PERMISSION')
    return {grant,session,active,until,post}
  }
  async function upload({id,name,mime,base64,crop}={},binding,options){
    check(uploadId(id)&&typeof name==='string'&&name.length<=180&&!/[<>:"/\\|?*\x00-\x1f]/.test(name)&&
      typeof mime==='string'&&Object.hasOwn(formats,mime)&&formats[mime].test(name))
    const max=mime==='audio/wav'?44+48000*4*15:8*1024*1024
    check(typeof base64==='string'&&base64.length>0&&base64.length<=4*Math.ceil(max/3)&&
      base64.length%4===0&&Buffer.byteLength(base64,'base64')<=max&&Buffer.from(base64,'base64').toString('base64')===base64)
    const context=await transferContext(binding,options)
    if(context.grant.storage){
      check(context.grant.storage.mode==='direct','MEDIA_UNAVAILABLE')
      check(context.grant.generation?.signed&&context.grant.generation.version==='V1.1','AGREEMENT_REQUIRED')
      const info=await post('media',{action:'hz-info',uploadId:id},context)
      const {role}=info
      check(info.ok!==false&&role===binding?.role&&(mime==='audio/wav'?role==='audio':['reference','first','last'].includes(role)),'PERMISSION')
      if(crop)check(['first','last'].includes(role)&&crop.role===role&&digest(crop.sha256)&&
        exact(crop,['role','sha256','width','height','orientation','rotation','mirrored','aspect','rect'])&&
        exact(crop.rect,['x','y','width','height'])&&typeof crop.mirrored==='boolean'&&
        ['9:16','16:9','4:3','1:1','3:4'].includes(crop.aspect)&&
        [crop.width,crop.height,crop.orientation,crop.rotation,...Object.values(crop.rect)].every(Number.isSafeInteger))
      return uploadDirect({uploadId:id,role,mime,data:Buffer.from(base64,'base64'),crop:crop&&JSON.stringify(crop)},info,context)
    }
    const {assetId,role}=await post('upload',{id,name,mime,base64,...(crop&&{crop:JSON.stringify(crop)})},context)
    check(uuid(assetId)&&(mime==='audio/wav'?role==='audio':['reference','first','last'].includes(role)),'NETWORK')
    return {assetId,role}
  }
  async function download(orderId,binding,options){
    check(uuid(orderId))
    const context=await transferContext(binding,options)
    if(context.grant.storage){
      const storage=await orderStorage(orderId,context)
      if(storage){
        const data=await readDirect(orderId,{storage,mime:'video/mp4'},context)
        return new Response(new ReadableStream({start(controller){controller.enqueue(data);controller.close()}}),
          {headers:{'content-type':'video/mp4','content-length':String(data.length),
            'x-achoo-sha256':createHash('sha256').update(data).digest('hex')}})
      }
    }
    return post('delivery',{orderId},context)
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
  function chatSignal(options={}){
    check(object(options)&&Reflect.ownKeys(options).every(k=>k==='signal'))
    const cancel=options.signal
    check(cancel===undefined||cancel instanceof AbortSignal)
    return cancel?AbortSignal.any([signal,cancel]):signal
  }
  async function readSettings(active,deadline){
    check(!active.aborted,'CLOSED')
    const session=await auth.acquire(false),current={session,active}
    const grant=await state(current)
    check(grant.chat?.enabled===true,'PERMISSION')
    const {data,date}=await post('state',{action:'preferences'},{...current,withDate:true})
    check(!active.aborted,'CLOSED')
    const view=settingsView(data,grant,date,deadline)
    return {view,grant,revision:data.preference.revision,session}
  }
  async function preferences(options){
    return (await readSettings(chatSignal(options))).view
  }

  let saving=false
  async function savePreferences(input,options){
    check(!saving&&exact(input,['settingsId','mode','cap','validUntil','requestId']))
    const {settingsId,mode,cap,validUntil,requestId}=input
    check(digest(settingsId)&&selection(mode,cap)&&positive(validUntil)&&uuid(requestId))
    check(validUntil>Date.now(),'VERSION_CHANGED')
    const active=chatSignal(options)
    saving=true
    try{
      const {view,grant,revision,session:first}=await readSettings(active,validUntil)
      check(view.settingsId===settingsId,'VERSION_CHANGED')
      check(view.available>=(cap==='all'?1:cap),'INSUFFICIENT_BALANCE')
      const {connectionId,chat:{revision:chatRevision}}=grant
      const session=await auth.acquire(false),current={session,active}
      check(session.client===first.client&&session.keyId===first.keyId,'AUTH_REQUIRED')
      const latest=await state(current)
      check(latest.connectionId===connectionId&&latest.expiresAt===grant.expiresAt,'AUTH_REQUIRED')
      check(latest.chat?.enabled===true&&latest.chat.revision===chatRevision,'PERMISSION')
      check(!active.aborted,'CLOSED')
      check(validUntil>Date.now(),'VERSION_CHANGED')
      const data=['achoo-chat-settings-v1',connectionId,chatRevision,revision,mode,cap,validUntil,requestId]
      const signature=session.sign(Buffer.from(JSON.stringify(data)))
      const {data:result,date}=await post('approve',{action:'chat-settings',chatRevision,revision,mode,cap,validUntil,requestId,signature},
        {...current,withDate:true})
      check(!active.aborted,'CLOSED')
      const saved=settingsView(result,latest,date)
      const p=saved.preference
      check(result.preference.revision!==revision&&p.mode===mode&&p.cap===cap&&p.spent===0&&
        p.firstDone===view.preference.firstDone,'NETWORK')
      return saved
    }finally{saving=false}
  }

  async function readChat(orderId,active){
    check(uuid(orderId))
    check(!active.aborted,'CLOSED')
    const session=await auth.acquire(false),current={session,active}
    const {connectionId,chat,expiresAt}=await state(current)
    check(chat?.enabled===true&&chat.available===true&&uuid(chat.revision),'PERMISSION')
    const result=await post('review',{orderId},current)
    check(Object.keys(result).length===1,'NETWORK')
    const raw=result.card
    check(!active.aborted,'CLOSED')
    check(Date.parse(expiresAt)>Date.now(),'AUTH_REQUIRED')
    check(raw?.orderId===orderId&&raw.appId==='agent'&&knownStatus(raw.status),'NETWORK')
    const view={orderId,status:raw.status}
    if(raw.status!=='needs_confirmation')return {view}
    const card=displayCard(raw),{confirmationId,proof}=raw
    // 余额和排队人数可独立变化，不属于原报价。展示标识不具备签名或授权效力。
    const binding=['achoo-chat-quote-v1',connectionId,chat.revision,orderId,confirmationId,proof,card]
    const quoteId=createHash('sha256').update(JSON.stringify(binding)).digest('hex')
    if(raw.balance!==undefined){
      const available=raw.balance?.available
      check(Number.isSafeInteger(available)&&available>=0,'NETWORK')
      card.balance={available}
    }
    if(raw.queue!==undefined){
      const ahead=raw.queue?.ahead
      check(Number.isSafeInteger(ahead)&&ahead>=0,'NETWORK')
      card.queue={ahead}
    }
    const display=JSON.stringify(card)
    check(![confirmationId,proof,connectionId,chat.revision].some(v=>display.includes(v)),'NETWORK')
    return {view:{...view,card,quoteId},connectionId,chatRevision:chat.revision,confirmationId,proof,session}
  }
  async function chatReview(orderId,options){
    return (await readChat(orderId,chatSignal(options))).view
  }

  // 两种入口共用原单互斥。聊天转达只签署刚刚重新核实且与展示标识一致的报价。
  const confirming=new Set()
  async function chatAct(input,options){
    check(object(input))
    const {orderId,quoteId,action:decision,tier:choice}=input
    const choose=decision==='choose'
    const keys=choose?['orderId','quoteId','action','tier']:['orderId','quoteId','action']
    check(Reflect.ownKeys(input).length===keys.length&&keys.every(k=>Object.hasOwn(input,k))&&
      uuid(orderId)&&digest(quoteId)&&(choose?validTier(choice):decision==='confirm')&&!confirming.has(orderId))
    const active=chatSignal(options)
    confirming.add(orderId)
    try{
      const {view,connectionId,chatRevision,confirmationId,proof,session:first}=await readChat(orderId,active)
      if(!view.card)return view
      check(view.quoteId===quoteId,'VERSION_CHANGED')
      const {card}=view
      if(choose)check(card.canChoose&&choice!==card.tier&&card.tiers.includes(choice))
      else check(!card.balance||card.balance.available>=card.quote.units,'INSUFFICIENT_BALANCE')
      const session=await auth.acquire(false),current={session,active}
      check(session.client===first.client&&session.keyId===first.keyId,'AUTH_REQUIRED')
      const latest=await state(current)
      check(latest.connectionId===connectionId,'AUTH_REQUIRED')
      check(latest.chat?.enabled===true&&latest.chat.revision===chatRevision,'PERMISSION')
      check(!active.aborted,'CLOSED')
      check(Date.parse(card.quote.expiresAt)>Date.now(),'QUOTE_EXPIRED')
      const action=choose?'chat-choose':'chat-approve',tier=choose?choice:card.tier
      const maxUnits=choose?0:card.quote.units,requestId=randomUUID()
      const data=['achoo-chat-v1',action,connectionId,chatRevision,orderId,confirmationId,proof,tier,maxUnits,requestId]
      const signature=session.sign(Buffer.from(JSON.stringify(data)))
      const result=await post('approve',{action,chatRevision,orderId,confirmationId,proof,tier,maxUnits,requestId,signature},current)
      check(Object.keys(result).length===2&&result.orderId===orderId&&knownStatus(result.status)&&
        (result.status==='needs_confirmation')===choose,'NETWORK')
      return {orderId,status:result.status}
    }finally{confirming.delete(orderId)}
  }

  // 原生费用确认仅接受本机可信窗口的严格 true。报价、授权和密钥在窗口返回后重新核验。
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
  async function media(body,binding,options){
    const active=chatSignal(options)
    check(!active.aborted,'CLOSED')
    const session=await auth.acquire(false)
    return mediaRequest(body,binding,{active,session,state,post})
  }
  return {connect,media,state:()=>state(),confirm,chatReview,chatAct,preferences,savePreferences,functions:bridge.functions,call:bridge.call,
    upload,download,openPage,revoke:bridge.revoke,close:bridge.close}
}
