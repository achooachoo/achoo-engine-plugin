import fs from 'node:fs'
import path from 'node:path'
import {createHash,createPublicKey,verify} from 'node:crypto'

// 两平台通用清单，包括按需加载的本机确认、macOS 凭据和取片依赖。
const required=[
  'runtime.mjs','runtime-tools.mjs','runtime-service.mjs','runtime-orders.mjs','runtime-ui.mjs',
  'native.mjs','native-window.mjs','media.mjs','media-format.mjs','media-picker.mjs','media-order.mjs',
  'bridge/client.mjs','bridge/oauth.mjs','bridge/system.mjs','bridge/connection.mjs','bridge/connection-mac.mjs'
]
const extras=/^(?:runtime|native|media|bridge\/connection)-[a-z0-9][a-z0-9-]{0,47}\.mjs$/
const maxFile=262144,maxTotal=1048576
export const maxPackage=1572864
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
export function need(ok){if(!ok)throw Error('UPDATE_INVALID')}
export function patch(version){
  need(typeof version==='string'&&/^2\.[0123]\.(0|[1-9]\d{0,4})$/.test(version))
  return Number(version.slice(4))
}
export function directory(dir,priv=false){
  need(path.isAbsolute(dir)&&dir!==path.dirname(dir)&&path.normalize(dir)===dir)
  if(process.platform==='win32')need(/^[a-z]:\\/i.test(dir))
  need(fs.realpathSync.native(dir)===dir)
  for(let p=dir;p!==path.dirname(p);p=path.dirname(p))need(fs.lstatSync(p).isDirectory())
  if(priv&&process.platform!=='win32'){
    const s=fs.lstatSync(dir)
    need(s.uid===process.getuid()&&(s.mode&0o077)===0)
  }
}
export function read(file,limit=maxFile,priv=false){
  const before=fs.lstatSync(file,{bigint:true})
  need(before.isFile()&&before.nlink===1n&&before.size>0n&&before.size<=BigInt(limit))
  need(fs.realpathSync.native(file)===file)
  if(priv&&process.platform!=='win32')need(before.uid===BigInt(process.getuid())&&(before.mode&0o077n)===0n)
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0))
  const same=s=>s.dev===before.dev&&s.ino===before.ino&&s.nlink===1n&&s.size===before.size&&s.mtimeNs===before.mtimeNs
  try{
    need(same(fs.fstatSync(fd,{bigint:true})))
    const bytes=Buffer.alloc(Number(before.size))
    need(fs.readSync(fd,bytes,0,bytes.length,0)===bytes.length)
    need(same(fs.lstatSync(file,{bigint:true})))
    return bytes
  }finally{fs.closeSync(fd)}
}

export const allowed=name=>required.includes(name)||name==='framing.mjs'||extras.test(name)

// 规范顺序绑定版本、权限契约、频道、文件名、长度边界和文件内容。
function manifest(version,channel,names,bytesFor){
  const revision=patch(version)
  // 2.0.2 至 2.0.4 锁定 18 件，旧包仍可复核，后续补丁仍走兼容扩展规则。
  if(version.startsWith('2.0.')&&revision>=2&&revision<=4)need(names.length===required.length+2&&names.includes('runtime-cards.mjs')&&names.includes('runtime-preferences.mjs'))
  const direct=version.startsWith('2.3.'),continuous=direct||version.startsWith('2.2.')
  need(names.includes('bridge/connection-storage.mjs')===direct)
  need(names.includes('framing.mjs')===continuous)
  if(continuous||version.startsWith('2.1.')){
    const media=['runtime-cards.mjs','runtime-preferences.mjs','runtime-media.mjs','bridge/connection-media.mjs']
    need(media.every(name=>names.includes(name)))
    if(revision===0)need(names.length===required.length+media.length+Number(continuous)+Number(direct))
  }
  need(['stable','preview'].includes(channel)&&names.length<=32)
  need(required.every(n=>names.includes(n)))
  let total=0
  const files=names.map((name,i)=>{
    need(typeof name==='string'&&allowed(name)&&(i===0||names[i-1]<name))
    const bytes=bytesFor(name,i)
    total+=bytes.length
    need(bytes.length>0&&bytes.length<=maxFile&&total<=maxTotal)
    return {path:name,sha256:sha(bytes),base64:bytes.toString('base64')}
  })
  return {format:'achoo-local/runtime-1',channel,version,files}
}

function decode(value){
  need(typeof value==='string')
  const bytes=Buffer.from(value,'base64')
  need(bytes.toString('base64')===value)
  return bytes
}
export function pin({publicKey,channel}){
  need(['stable','preview'].includes(channel)&&typeof publicKey==='string'&&publicKey.length===60)
  const der=decode(publicKey)
  const key=createPublicKey({key:der,format:'der',type:'spki'})
  need(key.asymmetricKeyType==='ed25519'&&key.export({format:'der',type:'spki'}).equals(der))
  return {channel,key,prefix:'achoo-'+channel+'-'+sha(der).slice(0,32)+'-'}
}
export function checked(bytes,{key,channel}){
  need(bytes.length>0&&bytes.length<=maxPackage)
  const {signature,...pkg}=JSON.parse(bytes)
  need(pkg.channel===channel&&Array.isArray(pkg.files)&&pkg.files.length<=32)
  const sig=decode(signature)
  need(sig.length===64&&verify(null,Buffer.from(JSON.stringify(pkg)),key,sig))
  const data=pkg.files.map(f=>decode(f.base64))
  const expected=manifest(pkg.version,channel,pkg.files.map(f=>f.path),(_,i)=>data[i])
  need(bytes.equals(Buffer.from(JSON.stringify({...expected,signature}))))
  return {version:pkg.version,files:expected.files.map((f,i)=>({path:f.path,bytes:data[i]}))}
}

export function assemble(dir,version,channel){
  directory(dir)
  const bridge=path.join(dir,'bridge')
  directory(bridge)
  const paths=[...fs.readdirSync(dir),...fs.readdirSync(bridge).map(n=>'bridge/'+n)]
  return manifest(version,channel,paths.filter(n=>allowed(n)&&
    (n!=='framing.mjs'||/^2\.[23]\./.test(version))&&
    (n!=='bridge/connection-storage.mjs'||version.startsWith('2.3.'))).sort(),name=>read(path.join(dir,name)))
}

// 外部固定的公钥和频道是信任来源，签名包自身不提供任何凭据。
export function verifyRuntime(bytes,options){
  need(Buffer.isBuffer(bytes))
  const pkg=checked(bytes,pin(options))
  if(options.version!==undefined)need(pkg.version===options.version)
  const files=pkg.files.map(f=>({path:f.path,bytes:f.bytes.length,sha256:sha(f.bytes)}))
  if(options.directory!==undefined){
    const actual=assemble(options.directory,pkg.version,options.channel)
    need(actual.files.length===files.length&&actual.files.every((f,i)=>
      f.path===files[i].path&&f.sha256===files[i].sha256))
  }
  return {version:pkg.version,channel:options.channel,files}
}
