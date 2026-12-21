import fs from 'node:fs'
import path from 'node:path'
import {isBuiltin,registerHooks} from 'node:module'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {checked,directory,maxPackage,need,patch,pin,read} from './update-package.mjs'
import {download} from './update-source.mjs'
export {verifyRuntime} from './update-package.mjs'
export {releaseEndpoint} from './update-source.mjs'

const stat=file=>fs.lstatSync(file,{throwIfNoEntry:false})

function inspect(dir,trust,version){
  directory(dir,true)
  const bridge=path.join(dir,'bridge')
  directory(bridge,true)
  const pkg=checked(read(path.join(dir,'release.json'),maxPackage,true),trust)
  need(pkg.version===version)
  const names=[...fs.readdirSync(dir),...fs.readdirSync(bridge).map(n=>'bridge/'+n)]
  need(names.length===pkg.files.length+2)
  for(const file of pkg.files){
    need(names.includes(file.path)&&file.bytes.equals(read(path.join(dir,file.path),undefined,true)))
  }
  return pkg.files
}

// 这里只挂接本次进程专属的签名模块。延迟加载的确认和连接脚本也只使用已验字节。
async function openSigned(files){
  const base='achoo-runtime://'+randomUUID()+'/'
  const sources=new Map(files.map(f=>[base+f.path,f.bytes]))
  const hooks=registerHooks({
    resolve(name,context,next){
      if(!sources.has(context.parentURL)||isBuiltin(name))return next(name,context)
      need(name.startsWith('./')||name.startsWith('../'))
      const url=new URL(name,context.parentURL).href
      need(sources.has(url))
      return {url,shortCircuit:true}
    },
    load(url,context,next){
      if(!sources.has(url))return next(url,context)
      return {format:'module',source:sources.get(url),shortCircuit:true}
    }
  })
  try{
    const {main}=await import(base+'runtime.mjs')
    need(typeof main==='function')
    return main
  }catch(e){hooks.deregister();throw e}
}

function install(root,trust,pkg,bytes){
  directory(root,true)
  const target=path.join(root,trust.prefix+patch(pkg.version))
  need(!stat(target))
  const stage=fs.mkdtempSync(path.join(root,'.updating-'))
  try{
    directory(stage,true)
    fs.mkdirSync(path.join(stage,'bridge'),{mode:0o700})
    for(const file of [...pkg.files,{path:'release.json',bytes}])
      fs.writeFileSync(path.join(stage,file.path),file.bytes,{flag:'wx',mode:0o600})
    inspect(stage,trust,pkg.version)
    fs.renameSync(stage,target)
  }catch(e){
    directory(stage,true)
    if(path.dirname(stage)===root)fs.rmSync(stage,{recursive:true,force:true})
    throw e
  }
}

// 一次探测后六小时内不重试，成功和失败共用节流。标记不参与版本和签名判断。
function due(file){
  const s=stat(file)
  if(!s){
    fs.writeFileSync(file,'',{flag:'wx',mode:0o600})
    return true
  }
  need(s.isFile()&&s.nlink===1&&s.size===0&&fs.realpathSync.native(file)===file)
  const now=new Date()
  if(now-s.mtime<21600000&&now>=s.mtime)return false
  const fd=fs.openSync(file,fs.constants.O_RDWR|(fs.constants.O_NOFOLLOW??0))
  try{
    const current=fs.fstatSync(fd)
    need(current.ino===s.ino&&current.dev===s.dev&&current.nlink===1)
    fs.futimesSync(fd,now,now)
  }finally{fs.closeSync(fd)}
  return true
}

async function check(root,trust,endpoint,latest){
  if(!endpoint)return 'offline'
  try{
    if(!due(path.join(root,trust.prefix+'check')))return 'throttled'
    const bytes=await download(endpoint,trust.channel)
    const pkg=checked(bytes,trust)
    need(pkg.version.startsWith(trust.line))
    if(patch(pkg.version)<=latest)return 'unchanged'
    install(root,trust,pkg,bytes)
    return 'staged'
  }catch{return 'rejected'}
}

async function select({version='2.2.0',root,trust:config}={},load){
  const bundled={entry:new URL('./runtime.mjs',import.meta.url),version,source:'bundled',status:'disabled'}
  let selected=bundled
  try{
    const trust=pin(config)
    const floor=patch(version)
    trust.line=version.slice(0,4)
    if(trust.line!=='2.0.')trust.prefix+=trust.line.slice(0,-1)+'-'
    directory(root,true)
    // 先固定已安装版本，稍后新下载的完整目录留给下次启动。
    const versions=fs.readdirSync(root).filter(x=>x.startsWith(trust.prefix))
      .map(x=>x.slice(trust.prefix.length)).filter(x=>/^[1-9]\d{0,4}$/.test(x))
      .map(Number).filter(n=>n>floor).sort((a,b)=>b-a)
    for(const n of versions){
      const dir=path.join(root,trust.prefix+n)
      const current=trust.line+n
      try{
        if(stat(dir+'.failed'))continue
        const files=inspect(dir,trust,current)
        const entry=pathToFileURL(path.join(dir,'runtime.mjs'))
        const candidate={entry,version:current,source:'cache'}
        if(load){
          try{
            candidate.main=await openSigned(files)
          }catch{
            // 只隔离导入失败的版本，不因用户调用失败重跑业务，也不降低已见版本上界。
            directory(root,true)
            fs.writeFileSync(dir+'.failed','',{flag:'wx',mode:0o600})
            continue
          }
        }
        selected=candidate
        break
      }catch{ /* 缓存无效，检查上一份完整签名包 */ }
    }
    selected.status=await check(root,trust,config.endpoint,versions[0]??floor)
  }catch{ /* 缺少受信配置或私有缓存时随包启动 */ }
  if(load&&selected===bundled){
    const {main}=await import(bundled.entry)
    need(typeof main==='function')
    selected.main=main
  }
  return selected
}
export function selectRuntime(options){return select(options,false)}
export function loadRuntime(options){return select(options,true)}
