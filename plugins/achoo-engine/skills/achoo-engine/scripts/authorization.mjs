import {createPrivateKey,generateKeyPairSync,randomUUID,sign} from 'node:crypto'
const check=x=>{if(!x)throw Error('CARD_STOPPED')}
const uuid=x=>typeof x==='string'&&/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(x)
const exact=(o,names)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k))
const fresh=s=>typeof s==='string'&&Date.parse(s)>Date.now()&&new Date(s).toISOString()===s
const modes=['manual','auto','skip'],titles=['手动','自动','跳过确认'],limits=[1,3,10]
const labels=['逐单点卡','限额内自动制作，返工逐单确认','限额内自动制作和返工']
const settingsKeys='op mode cap minutes revision requestId deviceId timestamp'.split(' ')
const orderKeys='op orderId confirmationId proof requestId tier maxUnits deviceId timestamp'.split(' ')
const autoKeys=[...orderKeys,'revision','parentOrderId']
const keys=op=>op==='settings'||op==='save'?settingsKeys:op==='auto'?autoKeys:orderKeys


export const cardMode='mcp-app'
export const pluginVersion='1.3.0'
const runtime='codex-plugin',clientName='codex-mcp-client',clientVersion='0.179.0-alpha.5.1',protocolVersion='2025-06-18'
const host=JSON.stringify([runtime,clientName,clientVersion,protocolVersion])
const profile={clientName,clientVersion,protocolVersion,cardMode,pluginVersion}
const object=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype
export function eligible(selected,{clientInfo,capabilities,protocolVersion:version}){
  return selected===runtime&&clientInfo.name===clientName&&clientInfo.version===clientVersion&&version===protocolVersion&&
    object(capabilities.extensions?.['openai/elicitation']?.form)&&object(capabilities.elicitation?.form)
}
export function pairing(){
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  return {
    start:{...profile,publicKey:publicKey.export({type:'spki',format:'der'}).toString('base64url')},
    local:{cardHost:host,cardKey:privateKey.export({type:'pkcs8',format:'der'}).toString('base64url')}
  }
}
function key(value){
  check(typeof value==='string'&&/^[A-Za-z0-9_-]{64}$/.test(value))
  const result=createPrivateKey({key:Buffer.from(value,'base64url'),type:'pkcs8',format:'der'})
  check(result.asymmetricKeyType==='ed25519'&&result.export({type:'pkcs8',format:'der'}).toString('base64url')===value)
  return result
}
export function bound(g){
  if(g.runtime!==runtime||g.appId!=='codex'||g.cardHost!==host||g.cardMode!==cardMode)return false
  key(g.cardKey)
  return true
}
export function validStart(body){
  return exact(body,['runtime',...Object.keys(profile),'publicKey'])&&body.runtime===runtime&&
    Object.entries(profile).every(([k,v])=>body[k]===v)&&typeof body.publicKey==='string'&&
    /^[\w-]{59}$/.test(body.publicKey)&&Buffer.from(body.publicKey,'base64url').toString('base64url')===body.publicKey&&
    body.publicKey.startsWith('MCowBQYDK2VwAyEA')
}

export function validBody(b){
  if(!b||!exact(b,[...keys(b.op),'signature'])||!Object.values(b).every(x=>typeof x==='string')||
      !uuid(b.deviceId)||!uuid(b.requestId)||!/^[1-9]\d{12}$/.test(b.timestamp)||Math.abs(Date.now()-Number(b.timestamp))>60000||
      !/^[\w-]{86}$/.test(b.signature)||Buffer.from(b.signature,'base64url').toString('base64url')!==b.signature)return false
  if(b.op==='settings')return b.mode+b.cap+b.minutes+b.revision===''
  if(b.op==='save')return uuid(b.revision)&&modes.includes(b.mode)&&(b.mode==='manual'?
    b.cap+b.minutes==='':limits.some(n=>b.cap===String(n))&&b.minutes==='60')
  if(!uuid(b.orderId))return false
  if(b.op==='review')return b.confirmationId+b.proof+b.tier+b.maxUnits===''
  if(!uuid(b.confirmationId)||!/^[a-f0-9]{64}$/.test(b.proof)||!['fast','balanced','quality'].includes(b.tier))return false
  if(b.op==='choose')return b.maxUnits===''
  return b.maxUnits==='1'&&(b.op==='approve'||b.op==='auto'&&uuid(b.revision)&&
    (b.parentOrderId===''||uuid(b.parentOrderId)&&b.parentOrderId!==b.orderId))
}
export async function postCard(ctx,fields){
  const {current,grant,platform,signal}=ctx
  check(await current()&&fresh(grant.expiresAt)&&bound(grant))
  signal.throwIfAborted()
  const f={...fields,deviceId:grant.deviceId,timestamp:String(Date.now()),requestId:randomUUID()}
  const names=keys(f.op)
  check(exact(f,names))
  const body=Object.fromEntries(names.map(k=>[k,f[k]]))
  const domain=names===settingsKeys?'achoo-settings-v1':names===autoKeys?'achoo-card-auto-v1':'achoo-chat-card-v1'
  const bytes=Buffer.from(JSON.stringify([domain,...Object.values(body)]))
  body.signature=sign(null,bytes,key(grant.cardKey)).toString('base64url')
  check(validBody(body))
  if(f.op==='save')ctx.onSave?.()
  const r=await platform.request({method:'POST',url:'https://engine.achooachoo.ai/portal/api/plugin-card',body,
    headers:{'content-type':'application/json',authorization:'Bearer '+grant.token},redirect:'error',credentials:'omit',signal})
  signal.throwIfAborted()
  check(r.status===200&&exact(r.body,['ok','result'])&&r.body.ok===true&&await current()&&fresh(grant.expiresAt))
  signal.throwIfAborted()
  return r.body.result
}
export function checkPreference(p,expiresAt){
  check(exact(p,['mode','cap','spent','until','revision','manualRequired'])&&uuid(p.revision)&&
    typeof p.manualRequired==='boolean'&&modes.includes(p.mode)&&Number.isSafeInteger(p.spent)&&p.spent>=0)
  if(p.mode==='manual')check(p.cap===0&&p.spent===0&&p.until===null)
  else check(limits.includes(p.cap)&&p.spent<p.cap&&fresh(p.until)&&Date.parse(p.until)<=
    Math.min(Date.parse(expiresAt),Date.now()+3720000))
  return p
}
const beijing=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'}).format(new Date(t))+' 北京时间'
function summary(p){
  return titles[modes.indexOf(p.mode)]+(p.cap?' · 已用 '+p.spent+' / '+p.cap+' 点 · 至 '+beijing(p.until):' · 逐单确认')
}
export async function settings(ctx){
  const {grant,forms,signal}=ctx
  async function exchange(fields){
    const result=await postCard(ctx,fields)
    check(exact(result,['preference']))
    return checkPreference(result.preference,grant.expiresAt)
  }
  const p=await exchange({op:'settings',mode:'',cap:'',minutes:'',revision:''})
  const end=Math.min(Date.parse(grant.expiresAt),Date.now()+180000)
  async function ask(message,buttons){
    const index=await forms.ask('Achoo Engine · 本设备个人设置\n\n'+message,buttons,end,signal)
    signal.throwIfAborted()
    check(Number.isInteger(index)&&index>=0&&index<buttons.length&&Date.now()<end)
    return index
  }
  const i=await ask('当前　'+summary(p)+'\n'+titles.map((title,j)=>title+'　'+labels[j]).join('\n')+
    '\n\n点「手动」即生效，关闭本设备自动额度。设置不扣点，不取消已受理的订单。'+
    '\n自动和跳过确认须先选上限，再由本人点启用。仅限视频制作，每单 1 测试点，无真实付款。',titles)
  const mode=modes[i]
  let cap='',minutes=''
  if(mode!=='manual'){
    const n=await ask('选择「'+titles[i]+'」本次累计上限。仅当前账号和设备，最长 60 分钟，设备到期或撤销即停止。每单 1 点，返工同价。',limits.map(x=>x+' 测试点'))
    cap=String(limits[n])
    minutes='60'
    const terms=[
      '用途　仅正式视频制作，每单 1 测试点，无真实付款。',
      '上限　本次累计 '+cap+' 测试点。受理即占名额，取消、失败均不返还名额。开工预留，交付核销。',
      mode==='skip'?'返工　仅同稿、图、规格和档位的已交付单，每链最多 3 次，共用上限。':'返工　仍须本人逐单确认。',
      '例外　首单必须本人点卡。多档待选、资料不全或需本人声明时暂停。',
      '期限　保存后 60 分钟内，最迟至设备票 '+beijing(grant.expiresAt)+' 到期，不自动续期。',
      '范围　仅本账号、本设备，替换现授权。授权用完、过期回到手动，撤销设备即停止。'
    ]
    await ask(['当前　'+summary(p),'选择　'+titles[i]+' · '+labels[i],...terms,'本次点击不能复用。不取消已受理的订单。'].join('\n'),
      ['启用'+titles[i]+' · 最多 '+cap+' 点'])
  }
  check(Date.now()<end)
  const saved=await exchange({op:'save',mode,cap,minutes,revision:p.revision})
  check(saved.revision!==p.revision&&saved.mode===mode&&saved.cap===Number(cap))
  return '本设备设置已保存。'+summary(saved)
}
export function automatic({order,original,card,parent,expiresAt}){
  const p=checkPreference(card.preference,expiresAt)
  if(!order||original.manualRequired||p.manualRequired||p.mode==='manual'||parent&&p.mode!=='skip')return false
  check(!card.needsChoice&&card.canApprove&&original.revision===p.revision&&original.mode===p.mode)
  return true
}
