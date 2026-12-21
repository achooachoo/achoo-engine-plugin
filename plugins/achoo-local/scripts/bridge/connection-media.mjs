import {check,object,readJson} from './oauth.mjs'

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
  return post('media',body,options)
}
