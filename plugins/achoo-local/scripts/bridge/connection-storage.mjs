import {createHash,randomUUID} from 'node:crypto'
import https from 'node:https'
import fs from 'node:fs'
import path from 'node:path'

const MiB=1024**2,partSize=8*MiB,singleLimit=16*MiB
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v)
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v)
const version=v=>typeof v==='string'&&/^[a-zA-Z0-9_+-][a-zA-Z0-9_.+~=/\-]{0,511}$/.test(v)&&!/^(null|latest|current)$/i.test(v)
const media=v=>typeof v==='string'&&/^(image\/(png|jpeg|webp)|video\/(mp4|quicktime)|audio\/(wav|mpeg|mp4|flac|ogg))$/.test(v)
const hash=(b,name='sha256',format='hex')=>createHash(name).update(b).digest(format)
const checking=()=>({state:'checking'})

class TransferError extends Error{
  constructor(code){
    super(code)
    this.code=code
    this.stack='Error: '+code
  }
}
function check(ok,code='TRANSFER_INVALID'){
  if(!ok)throw new TransferError(code)
}
// 不向宿主透传控制端、网络、文件系统的异常、头或正文。
const protect=fn=>async input=>{
  try{return await fn(input)}
  catch(error){throw error instanceof TransferError?error:new TransferError('TRANSFER_FAILED')}
}
function fields(input,allowed){
  check(input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).every(k=>allowed.includes(k)))
}

function request({url,method,headers,body}){
  const {hostname,pathname,search}=new URL(url)
  return new Promise((resolve,reject)=>{
    const req=https.request({hostname,path:pathname+search,method,headers,agent:false,rejectUnauthorized:true,
      signal:AbortSignal.timeout(120000)},res=>{
      // 返回原始流。重定向、压缩和错误页均不解析。
      resolve({statusCode:res.statusCode,headers:res.headersDistinct??res.headers,body:res})
    })
    req.on('error',reject)
    req.end(body)
  })
}
function headerMap(headers,response=false){
  check(headers&&typeof headers==='object'&&!Array.isArray(headers))
  const result=Object.create(null)
  for(const [name,value] of Object.entries(headers)){
    const k=name.toLowerCase()
    if(response&&!['x-oss-version-id','etag','content-md5','content-length','content-type','content-encoding','content-range'].includes(k))continue
    const v=response&&Array.isArray(value)&&value.length===1?value[0]:value
    check(!Object.hasOwn(result,k)&&typeof v==='string'&&/^[\x20-\x7e]{1,1024}$/.test(v))
    result[k]=v
  }
  return result
}

const parameters=new Set(['x-oss-signature','x-oss-credential','x-oss-security-token','x-oss-signature-version',
  'x-oss-additional-headers','x-oss-date','x-oss-expires','OSSAccessKeyId','Expires','Signature','security-token',
  'partNumber','uploadId','versionId'])
async function validateTicket(ticket,base,method,now){
  const time=now()
  let begin=time
  const {url,expiresAt}=ticket
  check(ticket.method===method&&Number.isSafeInteger(time)&&Number.isSafeInteger(expiresAt)&&
    expiresAt>time)
  // 先比对原字符串，URL 解析会抹掉默认端口、空用户名、点段等信息。
  check(typeof url==='string'&&url.length<=16384&&url.startsWith(base+'?')&&/^[\x21-\x7e]+$/.test(url)&&
    !/[#\\]/.test(url)&&new URL(url).href===url)
  const query=new URLSearchParams(url.slice(base.length+1)),seen=new Set()
  for(const [key,value] of query){
    check(parameters.has(key)&&!seen.has(key)&&value&&!/[\x00-\x1f\x7f]/.test(value))
    seen.add(key)
  }
  check(query.has('x-oss-signature')!==query.has('Signature'))
  if(query.has('x-oss-expires')||query.has('x-oss-date')){
    const seconds=query.get('x-oss-expires'),date=query.get('x-oss-date')
    check(/^[1-9]\d{0,2}$/.test(seconds)&&Number(seconds)<=120&&/^\d{8}T\d{6}Z$/.test(date))
    const start=Date.parse(date.replace(/^(....)(..)(..)T(..)(..)(..)Z$/,'$1-$2-$3T$4:$5:$6Z'))
    check(expiresAt<=start+Number(seconds)*1000)
    // 短票刚签出，签发时刻晚于本机只说明本机钟慢，家用电脑一天能慢四五秒。
    // 慢不到一张票的有效期就照常用，时效由存储端按准确时间把关。
    check(start-time<=120000)
    begin=Math.max(time,start)
  }
  if(query.has('Expires')){
    const end=Number(query.get('Expires'))*1000
    check(Number.isSafeInteger(end)&&end>time&&end-time<=120000)
  }
  check(Number.isSafeInteger(time)&&expiresAt>time&&expiresAt-begin<=120000)
  return {url,method,query,headers:headerMap(ticket.headers)}
}

function forPut(req,{partNumber,multi,mime,body,md5,sha256,upload}){
  const {headers,query}=req
  check(!query.has('versionId'))
  if(multi){
    const token=query.get('uploadId')
    check(version(token)&&query.get('partNumber')===String(partNumber)&&(!upload||token===upload))
  }else check(!query.has('uploadId')&&!query.has('partNumber'))
  fields(headers,['content-length','content-md5','content-type','x-oss-forbid-overwrite','x-oss-meta-ae-sha256'])
  // 单传签入整件摘要，分片的同一摘要已由控制端在初始化时写入。
  check(headers['x-oss-meta-ae-sha256']===(multi?undefined:sha256))
  if(headers['content-type'])check([mime,'application/octet-stream'].includes(headers['content-type']))
  if(headers['x-oss-forbid-overwrite'])check(headers['x-oss-forbid-overwrite']==='true')
  if(headers['content-md5'])check(headers['content-md5']===md5)
  if(headers['content-length'])check(headers['content-length']===String(body.length))
  return {method:req.method,url:req.url,headers:{...headers,'content-length':String(body.length),'content-md5':md5},body}
}

function forGet(req,{versionId,bytes},offset){
  const {headers,query}=req
  check(query.get('versionId')===versionId&&!query.has('uploadId')&&!query.has('partNumber'))
  fields(headers,['range'])
  if(offset&&!headers.range)headers.range='bytes='+offset+'-'
  let end=bytes-1
  if(headers.range){
    const match=/^bytes=(\d+)-(\d*)$/.exec(headers.range)
    check(match&&match[1]===String(offset))
    if(match[2])end=Number(match[2])
    check(Number.isSafeInteger(end)&&end>=offset&&end<bytes)
  }
  return {options:{method:req.method,url:req.url,headers:{...headers}},end}
}

function cleanTag(value){
  check(typeof value==='string'&&/^(?:"[a-zA-Z0-9._-]{1,128}"|[a-zA-Z0-9._-]{1,128})$/.test(value))
  return value.replaceAll('"','')
}
function receipt(res,multi,md5){
  try{
    check((res.statusCode??res.status)===200)
    const h=headerMap(res.headers,true),etag=cleanTag(h.etag),versionId=h['x-oss-version-id']
    if(h['content-md5'])check(h['content-md5']===md5)
    if(multi){
      check(!versionId&&etag.toLowerCase()===Buffer.from(md5,'base64').toString('hex'))
      return {etag}
    }
    check(version(versionId))
    return {etag,versionId}
  }finally{res.body?.destroy?.()}
}

// 普通选材及克隆素材沿用原上限。其他受信端用途由控制端再按工单限额核准。
const limits={image:8,frame:8,reference:8,first:8,last:8,image_reference:8,clone_person:20,clone_held:20,
  clone_product:20,clone_voice:50,clone_source:200,image_output:8,clone_output:200,video_output:2048}
function source(input){
  fields(input,['requestId','role','mime','data','uploadId'])
  const {requestId,role,mime,data,uploadId}=input
  check(id(requestId)&&typeof role==='string'&&/^[a-z][a-z0-9_]{0,47}$/.test(role)&&media(mime)&&
    (uploadId===undefined||id(uploadId))&&Buffer.isBuffer(data)&&data.length>0)
  const limit=role==='audio'?44+48000*4*15:(Object.hasOwn(limits,role)?limits[role]:200)*MiB
  check(data.length<=limit)
  if(role==='audio')check(mime==='audio/wav')
  if(Object.hasOwn(limits,role))check(mime.startsWith(role==='clone_voice'?'audio/':['clone_source','clone_output','video_output'].includes(role)?'video/':'image/'))
  // await 期间调用方仍持有输入。意图、分片和内容摘要必须指向同一份字节。
  const copy=Buffer.from(data),multi=copy.length>singleLimit,blocks=[]
  for(let start=0;start<copy.length;start+=multi?partSize:singleLimit)
    blocks.push(copy.subarray(start,start+(multi?partSize:singleLimit)))
  return {multi,blocks,begin:{action:'begin',requestId,role,mime,bytes:copy.length,sha256:hash(copy),
    ...(uploadId!==undefined&&{uploadId})}}
}

async function uploadFile(input,call,send,validate){
  const {begin,multi,blocks}=source(input)
  const {mime,sha256}=begin
  const initial=await call(begin)
  const {intentId,objectId}=initial
  check(uuid(intentId)&&digest(objectId))
  const recorded=new Map()
  function inspect(reply){
    check(reply.intentId===intentId&&reply.objectId===objectId&&Array.isArray(reply.parts)&&
      reply.parts.length<=blocks.length&&['open','checking','isolated','ready'].includes(reply.state))
    if(reply.state==='ready'){
      check(uuid(reply.assetId)&&reply.role===begin.role)
      return {assetId:reply.assetId,role:begin.role}
    }
    if(reply.state!=='open')return {state:reply.state}
    let last=0
    const confirmed=new Map()
    for(const {partNumber:n,bytes,etag} of reply.parts){
      check(Number.isInteger(n)&&n>last&&n<=blocks.length&&bytes===blocks[n-1].length)
      const tag=cleanTag(etag)
      if(multi)check(tag.toLowerCase()===hash(blocks[n-1],'md5'))
      confirmed.set(n,tag)
      last=n
    }
    for(const [n,tag] of recorded)check(confirmed.get(n)===tag)
    for(const [n,tag] of confirmed)recorded.set(n,tag)
  }
  async function probe(){
    try{return inspect(await call({action:'probe',intentId}))}
    catch{return checking()}
  }
  let result=inspect(initial)
  // 上次收件后没核完的，原申请再来时补核一次，不重传。
  if(result?.state==='checking'){
    result=await probe()
    if(!multi)return result??checking()
  }
  if(result)return result
  let upload
  for(let n=1;n<=blocks.length;n++){
    if(recorded.has(n))continue
    const body=blocks[n-1],md5=hash(body,'md5','base64')
    for(let attempt=0;attempt<2;attempt++){
      const issued=await call({action:'put',intentId,partNumber:n,md5})
      const req=await validate(issued.ticket??issued,objectId,'PUT')
      const options=forPut(req,{partNumber:n,multi,mime,body,md5,sha256,upload})
      upload=req.query.get('uploadId')
      let res
      try{
        res=await send(options)
        const ack=receipt(res,multi,md5)
        const reply=await call({action:'ack',intentId,partNumber:n,...ack})
        check(reply.received===true)
        recorded.set(n,ack.etag)
        break
      }catch{
        const result=await probe()
        if(result)return result
        // 仅分片在断线后由原意图的完整清单证明缺片时补一次。单传绝不重写。
        if(!multi)return checking()
        if(recorded.has(n))break
        if(res||attempt)return checking()
      }
    }
  }
  try{return inspect(await call({action:'complete',intentId}))??checking()}
  catch{return await probe()??checking()}
}

function responseRange(res,info,offset,end,ranged){
  const h=headerMap(res.headers,true)
  check((res.statusCode??res.status)===(ranged?206:200)&&h['x-oss-version-id']===info.versionId&&
    h['content-length']===String(end-offset+1)&&(!h['content-encoding']||h['content-encoding']==='identity'))
  if(h['content-type'])check([info.mime,'application/octet-stream'].includes(h['content-type']))
  check(h['content-range']===(ranged?'bytes '+offset+'-'+end+'/'+info.bytes:undefined))
}
async function* chunks(body){
  if(Buffer.isBuffer(body)){yield body;return}
  check(typeof body?.[Symbol.asyncIterator]==='function')
  // 只有流本身的中断才可按已写偏移续取，落盘失败和协议错误直接终止。
  try{yield* body}catch{return}
}
async function receive(orderId,call,send,validate,write,receipts){
  check(id(orderId))
  let info,offset=0,interruptions=0
  do{
    const {ticket,objectId,versionId,bytes,mime,sha256,downloadId}=await call({action:'ticket',orderId,offset})
    if(downloadId!==undefined){
      check(id(downloadId)&&!receipts.has(downloadId))
      receipts.add(downloadId)
    }
    if(!info){
      check(digest(objectId)&&version(versionId)&&digest(sha256)&&media(mime)&&
        Number.isSafeInteger(bytes)&&bytes>0&&bytes<=2**31)
      info={objectId,versionId,bytes,mime,sha256}
    }else check(objectId===info.objectId&&versionId===info.versionId&&bytes===info.bytes&&
      mime===info.mime&&sha256===info.sha256)
    const {options,end}=forGet(await validate(ticket,objectId,'GET'),info,offset)
    let res
    try{res=await send(options)}
    catch{
      check(offset>0&&++interruptions<=3,'TRANSFER_INCOMPLETE')
      continue
    }
    try{
      responseRange(res,info,offset,end,!!options.headers.range)
      for await(const chunk of chunks(res.body)){
        check(Buffer.isBuffer(chunk)&&offset+chunk.length<=end+1)
        write(chunk,offset,info.bytes)
        offset+=chunk.length
      }
    }finally{res.body?.destroy?.()}
    if(offset<=end)check(offset>0&&++interruptions<=3,'TRANSFER_INCOMPLETE')
  }while(offset<info.bytes)
  return {bytes:info.bytes,mime:info.mime,sha256:info.sha256}
}

// 调用方选定本机绝对路径。目录必须已存在，逐级拒绝链接、设备、路径折叠及备用数据流。
function directory(target){
  check(typeof target==='string'&&path.isAbsolute(target)&&path.resolve(target)===target)
  const root=path.parse(target).root
  if(process.platform==='win32')check(/^[A-Za-z]:\\$/.test(root))
  const names=target.slice(root.length).split(path.sep)
  let current=root
  for(const name of names){
    check(name&&!/[\\/:*?"<>|\x00-\x1f]|[ .]$/.test(name)&&
      !/^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(name))
    current=path.join(current,name)
    if(current!==target)check(fs.lstatSync(current).isDirectory())
  }
  check(!fs.lstatSync(target,{throwIfNoEntry:false}),'TARGET_EXISTS')
  return path.dirname(target)
}
const sameFile=(a,b)=>a&&b&&a.isFile()&&b.isFile()&&a.dev===b.dev&&a.ino===b.ino
// 校验将要发布的文件本身，不能仅凭收到的网络流及文件长度判定。
function verifyFile(fd,{bytes,sha256}){
  const sha=createHash('sha256'),block=Buffer.allocUnsafe(Math.min(bytes,MiB))
  for(let pos=0;pos<bytes;){
    const n=fs.readSync(fd,block,0,Math.min(bytes-pos,block.length),pos)
    check(n>0,'TRANSFER_INCOMPLETE')
    sha.update(block.subarray(0,n))
    pos+=n
  }
  check(sha.digest('hex')===sha256,'DIGEST_MISMATCH')
}
async function save(target,transfer){
  const dir=directory(target),temp=path.join(dir,'.'+randomUUID()+'.part')
  const fd=fs.openSync(temp,'wx+',0o600)
  const original=fs.fstatSync(fd,{bigint:true})
  const owned=()=>sameFile(original,fs.lstatSync(temp,{bigint:true,throwIfNoEntry:false}))
  try{
    const result=await transfer(chunk=>fs.writeFileSync(fd,chunk))
    fs.fsyncSync(fd)
    verifyFile(fd,result)
    directory(target)
    const st=fs.fstatSync(fd,{bigint:true})
    check(owned()&&st.nlink===1n&&st.size===BigInt(result.bytes))
    // 同卷原子发布。即使目标在最后一次检查后被抢建，link 也不会覆盖。
    try{fs.linkSync(temp,target)}
    catch(e){if(e.code==='EEXIST')throw new TransferError('TARGET_EXISTS');throw e}
    return result
  }finally{
    try{fs.closeSync(fd)}finally{if(owned())fs.unlinkSync(temp)}
  }
}

export function openDirectTransfer({host,prefix,call,send=request,now=Date.now}={}){
  check(typeof host==='string'&&/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]\.oss-cn-hangzhou\.aliyuncs\.com$/.test(host)&&
    typeof prefix==='string'&&/^achoo-engine\/sg28\/(test|live)\/$/.test(prefix)&&
    [call,send,now].every(fn=>typeof fn==='function'))
  const base='https://'+host+'/'+prefix
  const validate=(ticket,objectId,method)=>validateTicket(ticket,base+objectId,method,now)
  const active=new Set()
  const upload=protect(async input=>{
    const key=input?.requestId
    check(!active.has(key),'UPLOAD_IN_PROGRESS')
    active.add(key)
    try{return await uploadFile(input,call,send,validate)}
    finally{active.delete(key)}
  })
  async function confirm(receipts,orderId,sha256){
    for(const downloadId of receipts){
      // 文件已完整核验，回执丢失时服务端保留活动记录；不因此重下或重发。
      try{await call({action:'receipt',orderId,downloadId,sha256})}catch{return}
    }
  }
  const download=protect(async input=>{
    fields(input,['orderId','target'])
    const {orderId,target}=input
    check(id(orderId))
    const receipts=new Set()
    const result=await save(target,write=>receive(orderId,call,send,validate,write,receipts))
    await confirm(receipts,orderId,result.sha256)
    return result
  })
  const read=protect(async input=>{
    fields(input,['orderId'])
    const receipts=new Set()
    let buffer
    const {sha256}=await receive(input.orderId,call,send,validate,(chunk,offset,bytes)=>{
      buffer??=Buffer.allocUnsafe(bytes)
      chunk.copy(buffer,offset)
    },receipts)
    check(hash(buffer)===sha256,'DIGEST_MISMATCH')
    await confirm(receipts,input.orderId,sha256)
    return buffer
  })
  return {upload,download,read}
}
