import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

export const appVersion='1.6.0'
const sha=b=>createHash('sha256').update(b).digest('hex')
const valid=v=>typeof v==='string'&&/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/.test(v)
function compare(left,right){
  const a=left.split('.'),b=right.split('.')
  return a[0]-b[0]||a[1]-b[1]||a[2]-b[2]
}

export function clientInfo(appId,ui){
  return {appId,pluginVersion:appVersion,uiKit:ui?'mcp-app':'none',
    skillDigest:sha(readFileSync(new URL('../SKILL.md',import.meta.url)))}
}
// 仅收窄已有权限。版本协商与 SG17 兼容核心、卡片批准独立。
export async function negotiate(grant,ui,platform,signal){
  try{
    const r=await platform.request({method:'POST',url:'https://engine.achooachoo.ai/portal/api/plugin-client',
      headers:{'content-type':'application/json',authorization:'Bearer '+grant.token},body:clientInfo(grant.appId,ui),
      redirect:'error',credentials:'omit',signal})
    if(r.status===401)return {blocked:true,message:'设备授权已失效，请本人重新连接。',revoked:true}
    if(r.status!==200||r.body?.ok!==true)throw Error()
    const {minVersion,latest,upgrade}=r.body.result.notice
    if(!valid(minVersion)||!valid(latest)||typeof upgrade!=='boolean'||compare(latest,minVersion)<0)throw Error()
    const blocked=compare(appVersion,minVersion)<0
    const message=blocked?'当前插件 '+appVersion+' 低于最低支持版本 '+minVersion+'，请升级至 '+latest+'。暂停制作，仍可查询、撤单和取件。':
      upgrade&&compare(appVersion,latest)<0?'插件有新版本 '+latest+'，可升级。':''
    return {blocked,message,notice:{minVersion,latest,upgrade:!!message}}
  }catch{
    return {blocked:true,message:'未能核验插件版本。暂停制作，仍可查询、撤单和取件。请稍后刷新工具。'}
  }
}
export function guidePayload(guide){
  const {version,digest,text}=guide??{}
  if(typeof version!=='string'||!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,63}$/.test(version)||
    typeof text!=='string'||!text.trim()||Buffer.byteLength(text)>32768||digest!==sha(text)||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]|https?:\/\/|file:|javascript:|<script/i.test(text))return
  return {version,digest,text}
}
