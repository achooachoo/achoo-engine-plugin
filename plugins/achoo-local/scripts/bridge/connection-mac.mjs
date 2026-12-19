import {execFileSync} from 'node:child_process'
import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {realpathSync} from 'node:fs'
import {homedir} from 'node:os'
import path from 'node:path'
import {sealedProfile} from './system.mjs'

const service='ai.achooachoo.engine.local'
const options={stdio:'pipe',shell:false,cwd:'/',timeout:15000,maxBuffer:4096,encoding:'utf8',
  env:{PATH:'/usr/bin:/bin'}}

// 只向系统钥匙串传递独立的随机保护密钥。账户标识是本机配置摘要。
// 创建时走 security 的标准输入，密钥不出现在参数、环境、终端或磁盘脚本中。
function keychain(id,create){
  const read=()=>execFileSync('/usr/bin/security',
    ['find-generic-password','-a',id,'-s',service,'-w'],options).trim()
  let text
  try{text=read()}catch(e){
    // errSecItemNotFound（-25300）的进程退出码为 44。拒绝访问时不得覆盖或退到明文。
    if(!create||e.status!==44)throw Error('PROFILE')
    const key=randomBytes(32).toString('base64')
    const input='add-generic-password -a '+id+' -s '+service+' -w '+key+'\n'
    execFileSync('/usr/bin/security',['-i','-q'],{...options,input})
    text=read()
    if(text!==key)throw Error('PROFILE')
  }
  const bytes=Buffer.from(text,'base64')
  if(bytes.length!==32||bytes.toString('base64')!==text)throw Error('PROFILE')
  return bytes
}

export function macProfile(profile,url,scope,cache){
  const root=path.join(homedir(),'Library','Application Support')
  if(process.platform!=='darwin'||!path.isAbsolute(root)||realpathSync.native(root)!==root)throw Error('PROFILE')
  const id=createHash('sha256').update(JSON.stringify([url,scope,profile])).digest('hex')
  const aad=Buffer.from('achoo/bridge/'+id)
  function protect(action,bytes){
    const data=Buffer.from(bytes),write=action==='Protect'
    if(!write&&data.length<=28)throw Error('PROFILE')
    const key=keychain(id,write)
    try{
      if(write){
        const iv=randomBytes(12)
        const cipher=createCipheriv('aes-256-gcm',key,iv)
        cipher.setAAD(aad)
        const sealed=Buffer.concat([cipher.update(data),cipher.final()])
        return Buffer.concat([iv,cipher.getAuthTag(),sealed])
      }
      const decipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
      decipher.setAAD(aad)
      decipher.setAuthTag(data.subarray(12,28))
      return Buffer.concat([decipher.update(data.subarray(28)),decipher.final()])
    }finally{key.fill(0)}
  }
  return sealedProfile(root,id,cache,protect)
}
