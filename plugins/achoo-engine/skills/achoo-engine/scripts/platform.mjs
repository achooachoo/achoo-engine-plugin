import {appVersion} from './client.mjs'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import net from 'node:net'
import https from 'node:https'
import {rootCertificates} from 'node:tls'
import {createHash,randomUUID} from 'node:crypto'
import child from 'node:child_process'
import {appFor,runtimes} from './access.mjs'
import {createCache,validRelease} from './core.mjs'

const base='https://engine.achooachoo.ai/portal/'
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s)
const ticket=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s)
const exact=(o,...keys)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
function fail(code='PLATFORM'){throw Object.assign(Error(code),{code})}
function need(ok){if(!ok)fail()}
const guard=fn=>async(...args)=>{try{return await fn(...args)}catch(e){fail(e?.code==='EADDRINUSE'?'BUSY':'PLATFORM')}}

import {bound,validRequest,validStart,pluginVersion} from './cards.mjs'
// 设备端仅可访问固定 POST 目的地。URL、头和正文都由已核字段重新构造。
async function post({bytes:maximum,sha256:coreSha256},{url,method,headers,body,redirect,credentials,signal}){
  need(method==='POST'&&redirect==='error'&&credentials==='omit'&&headers?.['content-type']==='application/json')
  const prefix=base+'api/plugin-',core=url===prefix+'core',card=url===prefix+'card'
  const h={'content-type':'application/json',connection:'close'}
  let payload
  if(card){
    need(exact(headers,'content-type','authorization')&&typeof headers.authorization==='string'&&
      /^Bearer [A-Za-z0-9_-]{43}$/.test(headers.authorization))
    need(validRequest(body))
    h['x-achoo-audio']='sg17'
    h.authorization=headers.authorization
    payload={...body}
  }else if(url===prefix+'client'||url===prefix+'logout'){
    need(exact(headers,'content-type','authorization')&&typeof headers.authorization==='string'&&
      /^Bearer [A-Za-z0-9_-]{43}$/.test(headers.authorization)&&runtimes.some(r=>appFor(r)===body.appId))
    h.authorization=headers.authorization
    if(url===prefix+'client'){
      need(exact(body,'appId','pluginVersion','uiKit','skillDigest')&&body.pluginVersion===appVersion&&
        ['mcp-app','none'].includes(body.uiKit)&&typeof body.skillDigest==='string'&&/^[a-f0-9]{64}$/.test(body.skillDigest))
    }else{
      need(exact(body,'appId','deviceId','requestId','timestamp','signature')&&uuid(body.deviceId)&&uuid(body.requestId)&&
        typeof body.timestamp==='string'&&/^[1-9]\d{12}$/.test(body.timestamp)&&Math.abs(Date.now()-Number(body.timestamp))<=60000&&
        typeof body.signature==='string'&&(body.signature===''||/^[\w-]{86}$/.test(body.signature)))
    }
    payload={...body}
  }else if(core){
    need(exact(headers,'content-type','authorization')&&typeof headers.authorization==='string'&&
      /^Bearer [A-Za-z0-9_-]{43}$/.test(headers.authorization))
    need(exact(body,'appId')&&runtimes.some(r=>appFor(r)===body.appId))
    h.authorization=headers.authorization
    payload={appId:body.appId,coreSha256}
  }else{
    need(exact(headers,'content-type'))
    if(url===prefix+'start'&&validStart(body)){
      payload={...body}
    }else if(url===prefix+'start'){
      need(exact(body,'runtime','pluginVersion')&&body.pluginVersion===pluginVersion&&appFor(body.runtime))
      payload={runtime:body.runtime,pluginVersion}
    }else{
      need(url===prefix+'poll'&&exact(body,'id','deviceCode')&&uuid(body.id)&&ticket(body.deviceCode))
      payload={id:body.id,deviceCode:body.deviceCode}
    }
  }
  const data=Buffer.from(JSON.stringify(payload))
  need(data.length<=16384)
  h['content-length']=data.length
  const timeout=AbortSignal.timeout(30000)
  const res=await new Promise((resolve,reject)=>{
    const req=https.request({hostname:'engine.achooachoo.ai',port:443,path:new URL(url).pathname,method,
      agent:false,ca:rootCertificates,rejectUnauthorized:true,minVersion:'TLSv1.2',headers:h,
      signal:signal?AbortSignal.any([signal,timeout]):timeout},resolve)
    req.on('error',reject)
    req.end(data)
  })
  try{
    const {statusCode:status,headersDistinct:all}=res
    const failure=card&&[409,503].includes(status)
    if(!failure&&status>=400&&status<=599)return {status,headers:{},body:null}
    need((status===200||failure)&&!all.location&&!all['set-cookie']&&!all['content-range']&&!all['content-encoding']&&
      all['content-type']?.length===1&&(!all['content-length']||all['content-length'].length===1))
    const type=res.headers['content-type'],length=res.headers['content-length'],limit=core?maximum:card?65536:16384
    need(core?type==='application/octet-stream':/^application\/json(?:;\s*charset=utf-8)?$/i.test(type))
    need(!length||Number(length)<=limit)
    let size=0
    const chunks=[]
    for await(const chunk of res){size+=chunk.length;need(size<=limit);chunks.push(chunk)}
    need(size>0&&(!length||length===String(size))&&(!core||size===maximum))
    const b=Buffer.concat(chunks)
    return {status,headers:{'content-type':type,'content-length':String(size)},
      body:core?b:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b))}
  }finally{res.destroy()}
}

// 取系统账户目录，不从 MCP、启动参数或 HOME 指定根。查询路径不负责建目录。
function folder(parts=[],create=false){
  const home=os.userInfo().homedir
  need(path.isAbsolute(home)&&path.normalize(home)===home&&home!==path.dirname(home))
  if(process.platform==='win32')need(/^[a-z]:\\/i.test(home))
  let dir=fs.realpathSync.native(home)
  need(path.relative(home,dir)==='')
  for(let p=home;p!==path.dirname(p);p=path.dirname(p))need(fs.lstatSync(p).isDirectory())
  if(process.platform!=='win32'){
    const s=fs.lstatSync(dir)
    need(s.uid===process.getuid()&&!(s.mode&0o022))
  }
  for(const name of parts){
    dir=path.join(dir,name)
    if(create){
      try{fs.mkdirSync(dir,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
    }
    const s=fs.lstatSync(dir,{throwIfNoEntry:false})
    if(!s&&!create)return null
    need(s.isDirectory()&&fs.realpathSync.native(dir)===dir)
    if(process.platform!=='win32')need(s.uid===process.getuid()&&(s.mode&0o777)===0o700)
  }
  return dir
}
const store=create=>folder(['.achoo-engine','1'],create)

async function lock(runtime){
  need(appFor(runtime))
  const root=store(true)
  const tag=createHash('sha256').update(root+'\0'+runtime).digest('hex').slice(0,32)
  const name=process.platform==='win32'?'\\\\.\\pipe\\achoo-'+tag:
    process.platform==='linux'?'\0achoo-'+tag:path.join(root,runtime+'.sock')
  if(process.platform==='darwin')need(Buffer.byteLength(name)<104)
  const server=net.createServer(socket=>socket.destroy())
  await new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen({path:name,exclusive:true},resolve)
  })
  let close
  return ()=>close??=new Promise(resolve=>server.close(resolve))
}

// 操作系统工具只用绝对路径和参数数组。凭据经匿名管道，原生输出与错误不向外传播。
const win='C:\\Windows'
const powershell=win+'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
const ps=cmd=>['-NoLogo','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';"+cmd]
function invoke(exe,args,input=''){
  const home=folder()
  const windows=os.platform()==='win32'
  const env=windows?{SystemRoot:win,WINDIR:win,USERPROFILE:home,PATH:win+'\\System32;'+win}:
    {HOME:home,PATH:'/usr/bin:/bin:/usr/sbin:/sbin'}
  if(!windows){
    for(const key of ['LANG','DISPLAY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR','XDG_CURRENT_DESKTOP','XAUTHORITY'])
      if(process.env[key])env[key]=process.env[key]
    const bus=process.env.DBUS_SESSION_BUS_ADDRESS
    if(bus?.startsWith('unix:')&&!bus.includes(';'))env.DBUS_SESSION_BUS_ADDRESS=bus
  }
  return new Promise((resolve,reject)=>{
    const proc=child.execFile(exe,args,{env,cwd:windows?win:'/','windowsHide':true,shell:false,
      encoding:'buffer',maxBuffer:16384,timeout:30000},(err,out,stderr)=>{
      if(err&&!Number.isInteger(err.code))return reject(Error('PLATFORM'))
      resolve({code:err?.code??0,text:out.toString('utf8').trimEnd(),quiet:!stderr.length})
    })
    proc.stdin.on('error',()=>{})
    proc.stdin.end(input)
  })
}
async function openBrowser(url){
  try{
    const target=base+'#plugin='
    need(typeof url==='string'&&url.startsWith(target)&&uuid(url.slice(target.length)))
    const kind=os.platform()
    const result=kind==='win32'?await invoke(powershell,ps("Start-Process -FilePath '"+url+"'")):
      await invoke(kind==='darwin'?'/usr/bin/open':'/usr/bin/xdg-open',[url])
    return result.code===0
  }catch{return false}
}

function blob(file){
  const s=fs.lstatSync(file,{throwIfNoEntry:false})
  if(!s)return false
  need(s.isFile()&&s.nlink===1&&s.size>0&&s.size<=8192&&fs.realpathSync.native(file)===file)
  return true
}
async function windowsSlot(runtime,action,data){
  const dir=store(action==='put')
  if(!dir)return null
  const file=path.join(dir,runtime+'.dpapi')
  if(!blob(file)&&action!=='put')return null
  if(action==='remove'){fs.unlinkSync(file);return}
  const put=action==='put'
  const cmd='Add-Type -AssemblyName System.Security;'+
    '$d=[Convert]::FromBase64String([Console]::In.ReadToEnd());'+
    "$e=[Text.Encoding]::UTF8.GetBytes('achoo-engine-v1/"+runtime+"');"+
    '$b=[Security.Cryptography.ProtectedData]::'+(put?'Protect':'Unprotect')+
    '($d,$e,[Security.Cryptography.DataProtectionScope]::CurrentUser);'+
    '[Console]::Out.Write([Convert]::ToBase64String($b))'
  const r=await invoke(powershell,ps(cmd),put?data:fs.readFileSync(file,'ascii'))
  need(!r.code&&r.quiet&&r.text.length>0&&r.text.length<=8192&&Buffer.from(r.text,'base64').toString('base64')===r.text)
  if(!put)return r.text
  const temp=path.join(dir,randomUUID()+'.part')
  fs.writeFileSync(temp,r.text,{flag:'wx',mode:0o600})
  try{
    need(store(false)===dir&&blob(temp))
    blob(file)
    fs.renameSync(temp,file)
  }finally{if(store(false)===dir&&blob(temp))fs.unlinkSync(temp)}
}
const service='ai.achooachoo.engine.plugin.v1'
async function systemSlot(runtime,action,data){
  need(appFor(runtime))
  const kind=os.platform()
  if(kind==='win32')return windowsSlot(runtime,action,data)
  let r
  if(kind==='darwin'){
    const cli='/usr/bin/security'
    if(action==='put'){
      // 交互命令只经 stdin；runtime 为枚举，data 为规范 base64，绝不作为进程参数。
      r=await invoke(cli,['-i'],'add-generic-password -U -a '+runtime+' -s '+service+' -w "'+data+'"\n')
    }else{
      const args=['-a',runtime,'-s',service]
      r=await invoke(cli,action==='get'?['find-generic-password',...args,'-w']:['delete-generic-password',...args])
      if(r.code===44)return null
    }
  }else{
    need(kind==='linux')
    const op=action==='put'?['store','--label=Achoo Engine']:action==='get'?['lookup']:['clear']
    r=await invoke('/usr/bin/secret-tool',[...op,'service',service,'runtime',runtime],data)
    if(action!=='put'&&r.code===1&&r.quiet&&!r.text)return null
  }
  need(!r.code)
  if(action==='get')return r.text
}
function validate(runtime,row){
  const fields=['runtime','appId','deviceId','expiresAt','token']
  if(row?.pluginVersion===pluginVersion)fields.push('pluginVersion')
  need(appFor(runtime)&&(exact(row,...fields)||
    exact(row,...fields,'cardMode','cardHost','cardKey')&&bound(row))&&row.runtime===runtime&&
    row.appId===appFor(runtime)&&uuid(row.deviceId)&&ticket(row.token)&&typeof row.expiresAt==='string'&&
    new Date(row.expiresAt).toISOString()===row.expiresAt)
  return row
}
async function get(runtime){
  const data=await systemSlot(runtime,'get')
  if(data===null)return null
  const b=Buffer.from(data,'base64')
  need(data.length<=2048&&b.toString('base64')===data)
  return validate(runtime,JSON.parse(b))
}
async function put(runtime,row){
  const copy=validate(runtime,{...row})
  const data=Buffer.from(JSON.stringify(copy)).toString('base64')
  await systemSlot(runtime,'put',data)
  const saved=await get(runtime)
  need(saved&&Object.keys(copy).every(k=>copy[k]===saved[k]))
}

export function createPlatform({release}){
  need(validRelease(release))
  const pin=Object.freeze({...release})
  const cache=create=>{
    const root=store(create)
    return root&&createCache({root,release:pin})
  }
  return {
    request:guard(req=>post(pin,req)),openBrowser,lock:guard(lock),
    vault:{get:guard(get),put:guard(put),remove:guard(r=>systemSlot(r,'remove'))},
    cache:{
      install:guard(b=>cache(true).install(b)),inspect:guard(()=>cache(false)?.inspect()??false),
      open:guard(()=>cache(false).open())
    },
    folders(){
      try{
        return {inbox:folder(['Achoo Engine','Inbox'],true),outbox:folder(['Achoo Engine','Outbox'],true)}
      }catch{fail()}
    }
  }
}
