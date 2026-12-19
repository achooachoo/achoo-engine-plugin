import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {normalize} from './media-format.mjs'
import {chooseFiles} from './media-picker.mjs'
import {arrangeFiles} from './media-order.mjs'

class MediaError extends Error {
  constructor(code){super(code);this.code=code}
}
function requireThat(ok,code='MEDIA_PATH'){if(!ok)throw new MediaError(code)}
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino
const unchanged=(a,b)=>same(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&b.nlink===1n
const stat=file=>fs.lstatSync(file,{bigint:true})
const noFollow=fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0)
const hash=()=>createHash('sha256')

function nameOnly(name,role){
  requireThat(typeof name==='string'&&name.length>0&&name.isWellFormed()&&!/[<>:"/\\|?*\x00-\x1f\x7f]/.test(name)&&
    !/[. ]$/.test(name)&&!/^(?:CON|AUX|NUL|PRN|CONIN\$|CONOUT\$|COM[0-9¹²³]|LPT[0-9¹²³])\s*(?:\.|$)/i.test(name))
  const ext=path.extname(name).toLowerCase()
  requireThat(role==='audio'?ext==='.wav':['.png','.jpg','.jpeg','.webp'].includes(ext),'MEDIA_FORMAT')
}
function absolute(p){
  requireThat(typeof p==='string'&&path.isAbsolute(p)&&path.normalize(p)===p&&
    (process.platform!=='win32'||/^[a-zA-Z]:\\/.test(p)&&!p.slice(2).includes(':')))
}
function canonical(p){
  const real=fs.realpathSync.native(p)
  requireThat(real===p||process.platform==='darwin'&&real.normalize('NFC')===p.normalize('NFC'))
}
function directory(dir){
  absolute(dir)
  const root=path.parse(dir).root
  let current=root,info
  for(const part of dir.slice(root.length).split(path.sep)){
    if(!part)continue
    current=path.join(current,part)
    info=stat(current)
    requireThat(info.isDirectory())
  }
  canonical(dir)
  return info??stat(root)
}
function checkHome(home){
  absolute(home)
  requireThat(home!==path.parse(home).root)
  directory(home)
}
function output(home){
  checkHome(home)
  let dir=home
  for(const part of ['Achoo Engine','Outbox']){
    dir=path.join(dir,part)
    try{fs.mkdirSync(dir,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
    directory(dir)
  }
  return dir
}
function regular(file){
  directory(path.dirname(file))
  const s=stat(file)
  requireThat(s.isFile()&&s.nlink===1n)
  canonical(file)
  return s
}

// 只读已核实句柄的原长度。读前后都核对路径和同一普通文件，不跟随已替换的目录或文件链接。
function read(file,s,consume){
  requireThat(unchanged(s,regular(file)))
  const fd=fs.openSync(file,noFollow)
  try{
    requireThat(unchanged(s,fs.fstatSync(fd,{bigint:true})))
    const value=consume(fd)
    requireThat(unchanged(s,fs.fstatSync(fd,{bigint:true}))&&unchanged(s,regular(file)))
    return value
  }finally{fs.closeSync(fd)}
}

// 不以系统返回顺序猜测用途。按类型预排，只有同类缺项超过一件才请本人核对。
async function selectFiles(slots,choose,home){
  const pending=slots.filter(s=>!s.file)
  if(!pending.length)return []
  let selected
  try{selected=await choose(pending.map(s=>s.role),home)}catch{throw new MediaError('PICKER_UNAVAILABLE')}
  requireThat(selected!=null&&selected.length!==0,'MEDIA_CANCELLED')
  requireThat(Array.isArray(selected)&&selected.length===pending.length,'MEDIA_COUNT')
  const byType={audio:[],image:[]},names=new Set()
  for(const file of selected){
    absolute(file)
    const name=path.basename(file),key=name.normalize('NFC').toLowerCase()
    const audio=path.extname(name).toLowerCase()==='.wav'
    nameOnly(name,audio?'audio':'reference')
    requireThat(!names.has(key)&&!/[\u0080-\u009f\u2028-\u202e\u2066-\u2069]/.test(name))
    names.add(key)
    byType[audio?'audio':'image'].push(file)
  }
  const review=byType.audio.length>1||byType.image.length>1
  for(const slot of pending){
    slot.group=slot.role==='audio'?'audio':'image'
    slot.file=byType[slot.group].shift()
    requireThat(slot.file,'MEDIA_COUNT')
  }
  return review?pending:[]
}

async function reviewFiles(pending,arrange){
  if(!pending.length)return
  const rows=pending.map(({label,group,file})=>({label,group,name:path.basename(file)}))
  let order
  try{order=await arrange(rows)}catch{throw new MediaError('PICKER_UNAVAILABLE')}
  requireThat(order!=null&&order.length!==0,'MEDIA_CANCELLED')
  requireThat(Array.isArray(order)&&order.length===pending.length&&new Set(order).size===pending.length,'MEDIA_COUNT')
  // 回执只可重排本次选中的同类项，并随文件移动其选中时的身份。后续读取会再次核对。
  const originals=pending.map(({file,stat})=>({file,stat}))
  for(const [i,j] of order.entries()){
    requireThat(Number.isSafeInteger(j)&&pending[j]?.group===pending[i].group,'MEDIA_COUNT')
    Object.assign(pending[i],originals[j])
  }
}

async function prepareFiles(home,choose,arrange,items){
  requireThat(Array.isArray(items)&&items.length>=1&&items.length<=12,'INVALID_INPUT')
  checkHome(home)
  const slots=[]
  let refs=0,audios=0
  for(const item of items){
    requireThat(item&&Object.getPrototypeOf(item)===Object.prototype&&Object.hasOwn(item,'role')&&
      ['first','last','reference','audio'].includes(item.role)&&Object.keys(item).every(k=>k==='role'||k==='file'),'INVALID_INPUT')
    const role=item.role
    const label=role==='reference'?'参考图 '+(++refs):role==='audio'?'音频 '+(++audios):role==='first'?'首帧':'尾帧'
    const slot={role,label}
    if(Object.hasOwn(item,'file')){
      requireThat(typeof item.file==='string','INVALID_INPUT')
      nameOnly(item.file,item.role)
      slot.file=path.join(home,'Achoo Engine','Inbox',item.file)
    }
    slots.push(slot)
  }
  const pending=await selectFiles(slots,choose,home)
  let total=0n
  for(const slot of slots){
    absolute(slot.file)
    nameOnly(path.basename(slot.file),slot.role)
    slot.stat=regular(slot.file)
    requireThat(slot.stat.size>0n,'MEDIA_FORMAT')
    total+=slot.stat.size
    requireThat(slot.stat.size<=8388608n&&total<=88n*1024n*1024n,'MEDIA_TOO_LARGE')
  }
  await reviewFiles(pending,arrange)
  return slots.map(({role,file,stat:s})=>{
    const raw=read(file,s,fd=>{
      const b=Buffer.alloc(Number(s.size))
      requireThat(fs.readSync(fd,b,0,b.length,0)===b.length)
      return b
    })
    let normalized
    try{normalized=normalize(path.extname(file).toLowerCase(),role,raw)}catch{throw new MediaError('MEDIA_FORMAT')}
    const {name,mime,bytes}=normalized
    return {role,name,mime,base64:bytes.toString('base64'),sha256:hash().update(bytes).digest('hex')}
  })
}

function verify(file,bytes,sha256,code){
  const s=regular(file)
  requireThat(s.size===BigInt(bytes),code)
  read(file,s,fd=>{
    const buf=Buffer.alloc(Math.min(bytes,1024*1024)),digest=hash()
    for(let pos=0;pos<bytes;){
      const n=fs.readSync(fd,buf,0,Math.min(buf.length,bytes-pos),pos)
      requireThat(n>0,code)
      digest.update(buf.subarray(0,n))
      pos+=n
    }
    requireThat(digest.digest('hex')===sha256,code)
  })
  return s
}

async function saveFile(home,orderId,response){
  requireThat(typeof orderId==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(orderId),'INVALID_INPUT')
  const valid=ok=>requireThat(ok,'DELIVERY_INVALID')
  valid(response?.status===200&&!response.redirected&&response.body&&!response.bodyUsed)
  const h=response.headers,length=h.get('content-length'),sha256=h.get('x-achoo-sha256')
  valid(h.get('content-type')?.toLowerCase()==='video/mp4'&&[null,'identity'].includes(h.get('content-encoding'))&&
    !h.has('content-range')&&/^[1-9]\d{0,9}$/.test(length)&&Number(length)<=2**31&&/^[a-f0-9]{64}$/.test(sha256))
  const bytes=Number(length),dir=output(home),parent=directory(dir)
  const file=path.join(dir,orderId+'.mp4'),part=path.join(dir,'.'+randomUUID()+'.part')
  const digest=hash()
  let fd,start,count=0
  try{
    fd=fs.openSync(part,'wx',0o600)
    start=fs.fstatSync(fd,{bigint:true})
    requireThat(same(parent,directory(dir))&&same(start,regular(part)))
    for await(const chunk of response.body){
      valid(chunk instanceof Uint8Array&&count+chunk.byteLength<=bytes)
      requireThat(fs.fstatSync(fd,{bigint:true}).nlink===1n)
      fs.writeFileSync(fd,chunk)
      digest.update(chunk)
      count+=chunk.byteLength
    }
    valid(count===bytes&&digest.digest('hex')===sha256)
    fs.fsyncSync(fd)
    const written=fs.fstatSync(fd,{bigint:true})
    fs.closeSync(fd)
    fd=undefined
    requireThat(same(parent,directory(dir))&&unchanged(written,regular(part)))
    // 再核对落盘字节，使用同目录硬链接原子公布，不通过 rename 覆盖同名文件。
    requireThat(unchanged(written,verify(part,bytes,sha256,'DELIVERY_INVALID')))
    try{fs.linkSync(part,file)}
    catch(e){
      if(e.code!=='EEXIST')throw e
      verify(file,bytes,sha256,'DELIVERY_CONFLICT')
    }
    return {file,bytes,sha256}
  }finally{
    if(fd!==undefined)fs.closeSync(fd)
    if(start&&same(parent,directory(dir))){
      const tail=fs.lstatSync(part,{bigint:true,throwIfNoEntry:false})
      if(tail?.isFile()&&same(start,tail))fs.unlinkSync(part)
    }
  }
}

export function createMedia({home=os.homedir(),choose=chooseFiles,arrange=arrangeFiles}={}){
  return {
    async prepare(items){
      try{return await prepareFiles(home,choose,arrange,items)}
      catch(e){throw e instanceof MediaError?e:new MediaError('MEDIA_PATH')}
    },
    async save(orderId,response){
      try{return await saveFile(home,orderId,response)}
      catch(e){
        try{if(response?.body&&!response.body.locked)await response.body.cancel()}catch{}
        throw e instanceof MediaError?e:new MediaError(e?.syscall?'MEDIA_PATH':'DELIVERY_INVALID')
      }
    }
  }
}
