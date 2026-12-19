import {execFileSync,execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {lstatSync,mkdirSync,realpathSync} from 'node:fs'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'

const win='C:\\Windows'
const powershell=win+'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
const ps=command=>['-NoLogo','-NonInteractive','-NoProfile','-Command',"$ErrorActionPreference='Stop';"+command]
const options={windowsHide:true,shell:false,timeout:15000,maxBuffer:16384,encoding:'utf8',
  env:{WINDIR:win,SystemRoot:win,PATH:win+'\\System32;'+win},cwd:win}

// Windows 通过匿名管道传递 URL，避免把授权请求拼接到命令中。
export async function openSystemBrowser(url){
  const windows=process.platform==='win32'
  const exe=windows?powershell:process.platform==='darwin'?'/usr/bin/open':'/usr/bin/xdg-open'
  const args=windows?ps('$u=[Console]::In.ReadToEnd();Start-Process -FilePath $u'):[url]
  const env={PATH:'/usr/bin:/bin:/usr/sbin:/sbin'}
  for(const k of ['HOME','DISPLAY','LANG','XDG_RUNTIME_DIR','XDG_CURRENT_DESKTOP','WAYLAND_DISPLAY','XAUTHORITY','DBUS_SESSION_BUS_ADDRESS'])
    if(process.env[k])env[k]=process.env[k]
  await new Promise((resolve,reject)=>{
    const p=execFile(exe,args,windows?options:{...options,cwd:'/',env},err=>err?reject(Error('BROWSER')):resolve())
    p.stdin.on('error',()=>{})
    p.stdin.end(windows?url:'')
  })
}

// 只有用户明确指定 --profile 时才落盘。数据库只含 DPAPI 密文。
// 同一配置只允许一个活动连接，进程退出释放锁，避免两端同时用掉轮换中的刷新凭据。
export function windowsProfile(profile,url,scope,cache){
  if(process.platform!=='win32'||typeof profile!=='string'||!/^[A-Za-z0-9_-]{1,48}$/.test(profile))throw Error('PROFILE')
  const root=process.env.LOCALAPPDATA
  if(!root||!/^[A-Za-z]:\\/.test(root)||realpathSync.native(root)!==root)throw Error('PROFILE')
  const id=createHash('sha256').update(JSON.stringify([url,scope,profile])).digest('hex')
  function protect(action,bytes){
    const cmd='Add-Type -AssemblyName System.Security;'+
      '$d=[Convert]::FromBase64String([Console]::In.ReadToEnd());'+
      "$e=[Text.Encoding]::UTF8.GetBytes('achoo/bridge/"+id+"');"+
      '$o=[Security.Cryptography.ProtectedData]::'+action+'($d,$e,[Security.Cryptography.DataProtectionScope]::CurrentUser);'+
      '[Console]::Out.Write([Convert]::ToBase64String($o))'
    const out=execFileSync(powershell,ps(cmd),{...options,stdio:'pipe',input:Buffer.from(bytes).toString('base64')})
    const value=Buffer.from(out,'base64')
    if(!value.length||value.toString('base64')!==out)throw Error('PROFILE')
    return value
  }
  return sealedProfile(root,id,cache,protect)
}

const profileBusy=()=>Object.assign(Error('PROFILE'),{code:'PROFILE_BUSY'})

// 共用同一个用户私有的 SQLite 锁和密文容器，密钥由具体平台保护。
export function sealedProfile(root,id,cache,protect){
  if(!/^[0-9a-f]{64}$/.test(id))throw Error('PROFILE')
  const dir=path.join(root,'Achoo-Bridge')
  mkdirSync(dir,{recursive:true,mode:0o700})
  const info=lstatSync(dir)
  if(realpathSync.native(dir)!==dir||!info.isDirectory()||info.isSymbolicLink()||
    process.getuid&&(info.uid!==process.getuid()||info.mode&0o077))throw Error('PROFILE')
  const file=path.join(dir,id+'.sqlite')
  for(const suffix of ['','-journal','-wal','-shm']){
    const p=file+suffix,s=lstatSync(p,{throwIfNoEntry:false})
    if(!s)continue
    if(!s.isFile()||s.nlink!==1)throw Error('PROFILE')
    try{
      if(realpathSync.native(p)===p)continue
    }catch(e){
      if(suffix!=='-journal'||!(e.code==='ENOENT'||process.platform==='win32'&&['EBADF','EPERM'].includes(e.code)))throw e
    }
    // 另一进程释放独占锁时日志会消失，Windows 还可能解析到删除暂存路径。
    // 仅在复查确定原日志已消失时，交回限时锁循环，从根目录开始重新检查。
    if(suffix==='-journal'&&!lstatSync(p,{throwIfNoEntry:false}))throw profileBusy()
    throw Error('PROFILE')
  }
  const db=new DatabaseSync(file)
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; '+
      'CREATE TABLE IF NOT EXISTS session (id INTEGER PRIMARY KEY, sealed BLOB NOT NULL) STRICT; COMMIT')
    return {
      read(){
        const result=db.prepare('SELECT sealed FROM session WHERE id=1').get()
        if(!result)return null
        if(result.sealed.length>12288)throw Error('PROFILE')
        if(cache?.sealed?.equals(result.sealed))return cache.value
        const value=JSON.parse(protect('Unprotect',result.sealed).toString('utf8'))
        if(cache)Object.assign(cache,{sealed:Buffer.from(result.sealed),value})
        return value
      },
      write(value){
        if(!value){
          db.exec('DELETE FROM session')
          if(cache)Object.assign(cache,{sealed:null,value:null})
          return
        }
        const sealed=protect('Protect',Buffer.from(JSON.stringify(value),'utf8'))
        db.prepare('INSERT OR REPLACE INTO session VALUES(1,?)').run(sealed)
        if(cache)Object.assign(cache,{sealed,value})
      },
      close(){db.close()}
    }
  }catch(e){
    db.close()
    if([5,6].includes(e.errcode))throw profileBusy()
    throw Error('PROFILE')
  }
}
