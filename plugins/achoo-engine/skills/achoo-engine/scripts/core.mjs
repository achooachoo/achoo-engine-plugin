import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash,createPublicKey,verify} from 'node:crypto'

const version='1.0.0',maximum=262144
const names=['本机.mjs','协议.mjs','媒体.mjs','链路.mjs']
const invalid=()=>{throw Error('CORE_INVALID')}
const need=ok=>{if(!ok)invalid()}
function decode(s,size){
  need(typeof s==='string'&&s.length>0&&s.length<=maximum)
  const b=Buffer.from(s,'base64')
  need((!size||b.length===size)&&b.toString('base64')===s)
  return b
}

// 发布锁由可信启动器独立提供，交付响应只允许给出包字节。
export function validRelease(r){
  try{
    need(Object.getPrototypeOf(r)===Object.prototype&&Object.keys(r).sort().join(',')==='bytes,publicKey,sha256,signature,version')
    need(r.version===version&&Number.isSafeInteger(r.bytes)&&r.bytes>0&&r.bytes<=maximum&&
      typeof r.sha256==='string'&&/^[a-f0-9]{64}$/.test(r.sha256))
    need(decode(r.publicKey,44).subarray(0,12).toString('hex')==='302a300506032b6570032100')
    decode(r.signature,64)
    return true
  }catch{return false}
}
function checked(r,bytes){
  try{
    need(validRelease(r)&&Buffer.isBuffer(bytes)&&bytes.length===r.bytes)
    const b=Buffer.from(bytes)
    need(createHash('sha256').update(b).digest('hex')===r.sha256)
    const key=createPublicKey({format:'der',type:'spki',key:decode(r.publicKey,44)})
    need(verify(null,b,key,decode(r.signature,64)))
    const pkg=JSON.parse(b)
    const files=names.map((name,i)=>({name,base64:pkg.files[i].base64}))
    need(b.equals(Buffer.from(JSON.stringify({version,files}))))
    return files.map(f=>decode(f.base64))
  }catch{invalid()}
}
export function verifyCore(bundle){
  checked(bundle?.release,bundle?.bytes)
  return true
}

function directory(dir){
  if(process.platform==='win32')need(/^[a-z]:\\/i.test(dir))
  need(path.isAbsolute(dir)&&path.normalize(dir)===dir&&fs.realpathSync.native(dir)===dir)
  for(let p=dir;p!==path.dirname(p);p=path.dirname(p))need(fs.lstatSync(p).isDirectory())
  const s=fs.lstatSync(dir)
  need(dir!==path.dirname(dir)&&s.isDirectory())
  if(process.platform!=='win32')need(s.uid===process.getuid()&&(s.mode&0o777)===0o700)
}
function read(file){
  const s=fs.lstatSync(file,{bigint:true})
  need(s.isFile()&&s.nlink===1n&&s.size>0n&&s.size<=BigInt(maximum)&&fs.realpathSync.native(file)===file)
  if(process.platform!=='win32')need(s.uid===BigInt(process.getuid())&&(s.mode&0o077n)===0n)
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0))
  try{
    const f=fs.fstatSync(fd,{bigint:true})
    need(s.dev===f.dev&&s.ino===f.ino&&f.nlink===1n&&s.size===f.size)
    const b=Buffer.alloc(Number(s.size))
    need(fs.readSync(fd,b,0,b.length,0)===b.length)
    const end=fs.lstatSync(file,{bigint:true})
    need(s.dev===end.dev&&s.ino===end.ino&&end.nlink===1n&&s.mtimeNs===end.mtimeNs&&end.size===s.size)
    return b.toString('base64')
  }finally{fs.closeSync(fd)}
}

export function createCache({root,release}){
  need(typeof root==='string'&&validRelease(release))
  const lock=Object.freeze({...release})
  const dir=path.join(root,version+'-'+lock.sha256)
  function inspect(at=dir){
    try{
      directory(root)
      directory(at)
      const entries=fs.readdirSync(at)
      need(entries.length===names.length&&names.every(n=>entries.includes(n)))
      const files=names.map(name=>({name,base64:read(path.join(at,name))}))
      checked(lock,Buffer.from(JSON.stringify({version,files})))
      return true
    }catch{return false}
  }
  return Object.freeze({
    async inspect(){return inspect()},
    async install(bytes){
      const data=checked(lock,bytes)
      let temp
      try{
        directory(root)
        if(!fs.lstatSync(dir,{throwIfNoEntry:false})){
          temp=fs.mkdtempSync(path.join(root,'.stage-'))
          names.forEach((n,i)=>fs.writeFileSync(path.join(temp,n),data[i],{flag:'wx',mode:0o600}))
          need(inspect(temp))
          try{fs.renameSync(temp,dir);temp=undefined}
          catch{need(inspect())} // 另一宿主已同时装好时，只接受验签相同的版本。
        }
        need(inspect())
        return true
      }catch{invalid()}
      finally{
        if(temp)try{
          directory(root)
          directory(temp)
          for(const n of names)if(fs.lstatSync(path.join(temp,n),{throwIfNoEntry:false})?.isFile())fs.unlinkSync(path.join(temp,n))
          fs.rmdirSync(temp)
        }catch{/* 异常暂存目录不再使用 */}
      }
    },
    async open(){
      need(inspect())
      try{
        const {run}=await import(pathToFileURL(path.join(dir,'链路.mjs')).href)
        need(typeof run==='function'&&inspect())
        return Object.freeze({run})
      }catch{invalid()}
    }
  })
}
