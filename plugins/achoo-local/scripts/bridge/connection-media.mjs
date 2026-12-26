import {check,object,readJson} from './oauth.mjs'
import {createHash} from 'node:crypto'
import {openDirectTransfer} from './connection-storage.mjs'

// 只识别已知冲突，不把服务端原文或未知代码带回宿主。
export async function mediaConflict(res){
  let result
  try{result=await readJson(res,4096)}catch{check(false,'NETWORK')}
  const code=result?.ok===false&&result.error?.code
  check(false,['MEDIA_UNAVAILABLE','APPROVAL_MISMATCH','VERSION_CHANGED','QUOTE_EXPIRED','INSUFFICIENT_BALANCE','QUOTA_EXCEEDED','FRAME_REQUIRED'].includes(code)?code:'NETWORK')
}
const sealed={
  commit:['uploadId','bytes','mime','sha256','consent','requestId'],
  approve:['batchId','orderId','proof','maxUnits','chatRevision','requestId'],
  preference:['capability','mode','cap','revision','chatRevision','requestId'],
  revoke:['assetId','requestId']
}
const plain=new Set(['capabilities','settings','asset','info','chunk','image','clone','status','cancel','read'])
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v)
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)

// 只有传输器能构造这六类原文。控制端和杭州端分别使用设备授权与单件短票。
function direct(storage,{grant,session,active,post,until},crop,delivery){
  const site=grant.storage
  check(site&&storage?.mode==='direct'&&site.host===storage.host&&site.prefix===storage.prefix&&
    (site.mode==='direct'||delivery&&site.mode==='paused'),'PERMISSION')
  let denied
  const now=()=>{
    if(denied)check(false,denied)
    check(!active.aborted,'CLOSED')
    const time=Date.now()
    check(time<Date.parse(grant.expiresAt),'AUTH_REQUIRED')
    check(Number.isSafeInteger(until)&&time<until,'PERMISSION')
    for(const s of [site,storage]){
      check([undefined,'ready','available','open','held'].includes(s.state),'MEDIA_UNAVAILABLE')
      if(s.expiresAt!==undefined){
        const end=typeof s.expiresAt==='string'?Date.parse(s.expiresAt):s.expiresAt
        check(Number.isSafeInteger(end)&&time<end,'PERMISSION')
      }
    }
    return time
  }
  now()
  async function call({action:op,...p}){
    now()
    check(delivery?['ticket','receipt'].includes(op):['begin','put','ack','complete','probe'].includes(op))
    if(op==='begin'&&crop)p.crop=crop
    const action='hz-'+op
    const message=['achoo.storage.v1',grant.connectionId,action,Object.keys(p).sort().map(k=>[k,p[k]])]
    const signature=session.sign(Buffer.from(JSON.stringify(message)))
    let result
    try{result=await post('media',{...p,action,signature},{session,active})}
    catch(e){
      // 传输器会在回执丢失时补查。已明确失权则不再签发任何动作。
      if(['AUTH_REQUIRED','PERMISSION','CLOSED'].includes(e.code))denied=e.code
      throw e
    }
    now()
    check(object(result)&&result.ok!==false,'NETWORK')
    if(op==='receipt')check(result.received===true,'NETWORK')
    else if(delivery)check(result.mime===delivery.mime&&(delivery.bytes===undefined||
      result.bytes===delivery.bytes&&result.sha256===delivery.sha256),'DELIVERY_INVALID')
    return result
  }
  const client=openDirectTransfer({host:site.host,prefix:site.prefix,call,now})
  return {client,now}
}

// 与网页按同一选材申请派生相同的写入编号。批内序号、文件名和重试次数都不另开意图。
export async function uploadDirect({uploadId,role,mime,data,crop},info,context){
  const {grant}=context
  check(grant.generation?.signed===true&&grant.generation.version==='V1.1','AGREEMENT_REQUIRED')
  check(typeof uploadId==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(uploadId)&&info.role===role&&
    (info.uploadId===undefined||info.uploadId===uploadId)&&(info.id===undefined||info.id===uploadId)&&
    (info.maxBytes===undefined||Number.isSafeInteger(info.maxBytes)&&info.maxBytes>=data.length),'PERMISSION')
  const until=info.expiresAt===undefined?context.until:Math.min(context.until,Date.parse(info.expiresAt))
  const {client,now}=direct(info.storage,{...context,until},crop)
  const key=createHash('sha256').update('achoo-hz-upload/'+uploadId).digest('hex')
  const requestId=[key.slice(0,8),key.slice(8,12),'4'+key.slice(13,16),'8'+key.slice(17,20),key.slice(20,32)].join('-')
  const purpose=role==='reference'?'image':['first','last'].includes(role)?'frame':role
  let result
  try{result=await client.upload({requestId,uploadId,role:purpose,mime,data})}
  catch{now();check(false,'MEDIA_UPLOAD_UNKNOWN')}
  now()
  check(result.state!=='isolated','MEDIA_UNAVAILABLE')
  check(uuid(result.assetId)&&result.role===purpose,'MEDIA_UPLOAD_UNKNOWN')
  return {assetId:result.assetId,role}
}

// 已声明新协议的连接要有明确的原单回执。只有空对象表示旧件。
export async function orderStorage(orderId,{session,active,post,until}){
  check(uuid(orderId)&&Number.isSafeInteger(until)&&Date.now()<until,'PERMISSION')
  const result=await post('media',{action:'hz-status',orderId},{session,active})
  check(!active.aborted,'CLOSED')
  check(Date.now()<until,'PERMISSION')
  check(object(result),'DELIVERY_INVALID')
  if(!Object.keys(result).length)return
  check(Object.keys(result).length===1&&object(result.storage),'DELIVERY_INVALID')
  return result.storage
}

export async function readDirect(orderId,delivery,context){
  check(uuid(orderId)&&['image/png','video/mp4'].includes(delivery.mime))
  const {client,now}=direct(delivery.storage,context,undefined,delivery)
  let data
  try{data=await client.read({orderId})}
  catch{now();check(false,'DELIVERY_INVALID')}
  now()
  return data
}

function validate(b,generation){
  check(uuid(b.requestId))
  switch(b.action){
    case 'commit':
      check(/^[A-Za-z0-9_-]{43}$/.test(b.uploadId)&&digest(b.sha256)&&(generation||b.consent==='own-and-authorized')&&
        Number.isSafeInteger(b.bytes)&&b.bytes>0&&b.bytes<=209715200&&
        /^(?:image\/(?:png|jpeg|webp)|video\/(?:mp4|quicktime)|audio\/(?:wav|mpeg|mp4|flac|ogg))$/.test(b.mime))
      break
    case 'approve':
      check(uuid(b.batchId)&&(b.orderId===''||uuid(b.orderId))&&digest(b.proof)&&
        Number.isSafeInteger(b.maxUnits)&&b.maxUnits>0&&b.maxUnits<=6)
      break
    case 'preference':
      check(['clone','image'].includes(b.capability)&&['manual','today','auto'].includes(b.mode)&&
        (b.revision===null||uuid(b.revision))&&(b.mode==='auto'?Number.isSafeInteger(b.cap)&&b.cap>0&&b.cap<=1000000:b.cap===0))
      break
    case 'revoke':check(uuid(b.assetId))
  }
}

// 只有经运行时核对过的四种固定原文可抵达设备签名。密钥和票据都不进入工具参数。
export async function mediaRequest(input,binding,{session,active,state,post}){
  check(object(input)&&!Object.hasOwn(input,'signature')&&!Object.hasOwn(input,'chatRevision'))
  const body=structuredClone(input),{action}=body,write=Object.hasOwn(sealed,action)
  check(typeof action==='string'&&(write||plain.has(action))&&digest(binding?.connectionId))
  check(!active.aborted,'CLOSED')
  const options={session,active}
  const grant=await state(options)
  check(grant.connectionId===binding.connectionId,'AUTH_REQUIRED')
  const generation=grant.generation
  if(grant.storage!==undefined)check(action!=='chunk'&&action!=='commit','PERMISSION')
  if(generation){
    check(!['approve','settings','preference'].includes(action),'PERMISSION')
    if(['asset','chunk','commit','image','clone'].includes(action))check(generation.signed,'AGREEMENT_REQUIRED')
    if(['info','chunk','commit','revoke'].includes(action))check(Number.isSafeInteger(binding.until)&&Date.now()<binding.until,'PERMISSION')
  }else if(write||action==='info'||action==='chunk'){
    const revision=binding.chat?.revision
    check(binding.chat?.available===true&&binding.chat.enabled===true&&uuid(revision)&&
      grant.chat?.available===true&&grant.chat.enabled===true&&grant.chat.revision===revision&&
      Number.isSafeInteger(binding.until)&&Date.now()<binding.until,'PERMISSION')
  }
  if(write){
    const fields=generation&&action==='commit'?sealed.commit.filter(k=>k!=='consent'):sealed[action]
    if(fields.includes('chatRevision'))body.chatRevision=binding.chat.revision
    check(Object.keys(body).length===1+fields.length&&fields.every(k=>Object.hasOwn(body,k)))
    validate(body,generation)
    check(!active.aborted,'CLOSED')
    const data=['achoo.media.v1',grant.connectionId,action,...fields.map(k=>body[k])]
    body.signature=session.sign(Buffer.from(JSON.stringify(data),'utf8'))
  }
  const result=await post('media',body,options)
  // 续办函数只绑定这一次真实查询，不能从工具参数传入地址、票据、原文或设备签名。
  const context={...options,post,grant,until:binding.until}
  if(action==='info'&&!result.assetId&&(grant.storage!==undefined||result.storage!==undefined)){
    const {uploadId}=body,info=structuredClone(result),{role}=info
    check(['image_reference','clone_person','clone_source'].includes(role)&&result.storage?.mode==='direct','MEDIA_UNAVAILABLE')
    Object.defineProperty(result,'upload',{value:(mime,data)=>uploadDirect({uploadId,role,mime,data},info,context)})
  }
  if(action==='status'&&binding.until!==undefined&&uuid(body.orderId)&&Array.isArray(result.orders)){
    const {orderId}=body
    const row=result.orders.find(o=>o.orderId===orderId)
    if(row?.status==='completed'&&object(row.delivery)){
      if(grant.storage&&row.delivery.storage===undefined)row.delivery.storage=await orderStorage(orderId,context)
      if(row.delivery.storage!==undefined){
        const delivery=structuredClone(row.delivery)
        Object.defineProperty(row.delivery,'read',{value:()=>readDirect(orderId,delivery,context)})
      }
    }
  }
  return result
}
