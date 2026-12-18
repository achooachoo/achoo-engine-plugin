import {createPrivateKey,generateKeyPairSync,randomUUID,sign} from 'node:crypto'
const check=x=>{if(!x)throw Error('CARD_STOPPED')}
const uuid=x=>typeof x==='string'&&/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(x)
const exact=(o,names)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k))
const fresh=s=>typeof s==='string'&&Date.parse(s)>Date.now()&&new Date(s).toISOString()===s
const modes=['manual','auto','skip'],titles=['手动','自动','跳过确认']
const labels=['逐单点卡','限额内自动制作，返工逐单确认','限额内自动制作和返工']
const settingsKeys='op mode cap minutes revision requestId deviceId timestamp'.split(' ')
const orderKeys='op orderId confirmationId proof requestId tier maxUnits deviceId timestamp'.split(' ')
const autoKeys=[...orderKeys,'revision','parentOrderId']
const keys=op=>op==='settings'||op==='save'?settingsKeys:op==='auto'?autoKeys:orderKeys


export const cardMode='mcp-app'
export const pluginVersion='1.4.0'
const runtime='codex-plugin',clientName='codex-mcp-client'
const host=JSON.stringify([runtime,clientName])
// 保留旧票原有绑定，不接受任意附加的宿主字段。
const legacyHost=JSON.stringify([runtime,clientName,'0.179.0-alpha.5.1','2025-06-18'])
const profile={clientName,cardMode,pluginVersion}
const validVersion=v=>typeof v==='string'&&v.length<=64&&/^\d{1,6}\.\d{1,6}\.\d{1,6}(?:[-+][0-9A-Za-z.-]{1,48})?$/.test(v)
const supported=v=>v==='2025-06-18'
export function knownClient({clientInfo,protocolVersion}={}){
  return clientInfo?.name===clientName&&validVersion(clientInfo.version)&&supported(protocolVersion)
}
export function eligible(selected,params){
  const types=params?.capabilities?.extensions?.['io.modelcontextprotocol/ui']?.mimeTypes
  return selected===runtime&&knownClient(params)&&Array.isArray(types)&&types.includes('text/html;profile=mcp-app')
}
export function pairing(params){
  check(eligible(runtime,params))
  const clientVersion=params.clientInfo.version,protocolVersion=params.protocolVersion
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  return {
    start:{...profile,clientVersion,protocolVersion,publicKey:publicKey.export({type:'spki',format:'der'}).toString('base64url')},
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
  if(g.runtime!==runtime||g.appId!=='codex'||![host,legacyHost].includes(g.cardHost)||g.cardMode!==cardMode)return false
  key(g.cardKey)
  return true
}
export function validStart(body){
  return exact(body,['runtime',...Object.keys(profile),'clientVersion','protocolVersion','publicKey'])&&body.runtime===runtime&&
    validVersion(body.clientVersion)&&supported(body.protocolVersion)&&
    Object.entries(profile).every(([k,v])=>body[k]===v)&&typeof body.publicKey==='string'&&
    /^[\w-]{59}$/.test(body.publicKey)&&Buffer.from(body.publicKey,'base64url').toString('base64url')===body.publicKey&&
    body.publicKey.startsWith('MCowBQYDK2VwAyEA')
}

export function logoutRequest(grant){
  const body={appId:grant.appId,deviceId:grant.deviceId,requestId:randomUUID(),timestamp:String(Date.now())}
  const bytes=Buffer.from(JSON.stringify(['achoo-plugin-logout-v1',...Object.values(body)]))
  return {...body,signature:grant.cardKey?sign(null,bytes,key(grant.cardKey)).toString('base64url'):''}
}

export function validBody(b){
  if(!b||!exact(b,[...keys(b.op),'signature'])||!Object.values(b).every(x=>typeof x==='string')||
      !uuid(b.deviceId)||!uuid(b.requestId)||!/^[1-9]\d{12}$/.test(b.timestamp)||Math.abs(Date.now()-Number(b.timestamp))>60000||
      !/^[\w-]{86}$/.test(b.signature)||Buffer.from(b.signature,'base64url').toString('base64url')!==b.signature)return false
  if(b.op==='settings')return b.mode+b.cap+b.minutes+b.revision===''
  if(b.op==='save')return uuid(b.revision)&&modes.includes(b.mode)&&(b.mode==='manual'?
    b.cap+b.minutes==='':validLimit(b))
  if(!uuid(b.orderId))return false
  if(b.op==='review')return b.confirmationId+b.proof+b.tier+b.maxUnits===''
  if(!uuid(b.confirmationId)||!/^[a-f0-9]{64}$/.test(b.proof)||!['fast','balanced','quality'].includes(b.tier))return false
  if(b.op==='choose')return b.maxUnits===''
  return ['1','2','3'].includes(b.maxUnits)&&(b.op==='approve'||b.op==='auto'&&uuid(b.revision)&&
    (b.parentOrderId===''||uuid(b.parentOrderId)&&b.parentOrderId!==b.orderId))
}
export async function postCard(ctx,fields){
  const {current,grant,platform,signal}=ctx
  check(grant.pluginVersion==='1.4.0'&&await current()&&fresh(grant.expiresAt)&&bound(grant))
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
  if(r.status===401)await ctx.revoked?.()
  if([409,503].includes(r.status)&&r.body?.ok===false&&
    ['VIDEO_DEVICE_OFFLINE','VIDEO_DEVICE_BUSY','UPDATE_REQUIRED','AUDIO_CLIENT_REQUIRED','QUOTA_EXCEEDED',
      'AUDIO_PAUSED','QUOTE_EXPIRED','APPROVAL_MISMATCH'].includes(r.body.error?.code))
    throw Object.assign(Error('CARD_STOPPED'),{code:r.body.error.code})
  check(r.status===200&&exact(r.body,['ok','result'])&&r.body.ok===true&&await current()&&fresh(grant.expiresAt))
  signal.throwIfAborted()
  return r.body.result
}
// 装入原有签名模块。只接受组件的单步选择，额度只在最后一步启用后发往服务端。
function bindDaily({postCard,check,exact,uuid,fresh,modes,titles,labels,brand}){
  const limits=['今天都跳过确认','10 点','自定义点数']
  const number=s=>typeof s==='string'&&/^(?:[1-9]\d{0,5}|1000000)$/.test(s)
  const local=t=>new Date(t+28800000).toISOString()
  const day=t=>local(t).slice(0,10)
  const cutoff=(t,expires)=>Math.min((Math.floor((t+28800000)/86400000)+1)*86400000-28800000,Date.parse(expires))
  const show=t=>local(t).slice(0,19).replace('T',' ')+' 北京时间'
  const validLimit=b=>(b.cap==='all'||number(b.cap))&&b.minutes===day(Date.now())&&b.minutes===day(Number(b.timestamp))

  function checkPreference(p,expiresAt){
    check(exact(p,['mode','cap','spent','until','revision','manualRequired'])&&uuid(p.revision)&&
      typeof p.manualRequired==='boolean'&&modes.includes(p.mode)&&Number.isSafeInteger(p.spent)&&p.spent>=0&&p.spent<=1000000)
    if(p.mode==='manual')check(p.cap===0&&p.spent===0&&p.until===null)
    else check((p.cap==='all'||Number.isSafeInteger(p.cap)&&p.cap<=1000000&&p.spent<p.cap)&&
      fresh(p.until)&&Date.parse(p.until)===cutoff(Date.now(),expiresAt))
    return p
  }
  function summary(p){
    const mode=titles[modes.indexOf(p.mode)]
    if(p.mode==='manual')return mode+' · 逐单确认'
    return mode+' · 已用 '+p.spent+(p.cap==='all'?' 点 · 今日无额外上限':' / '+p.cap+' 点')+' · 至 '+show(Date.parse(p.until))
  }

  async function settings(ctx){
    const {grant,forms,signal}=ctx
    const start=Date.now(),today=day(start)
    const until=cutoff(start,grant.expiresAt),end=Math.min(until,start+180000)
    async function exchange(fields){
      const result=await postCard(ctx,fields)
      check(exact(result,['preference']))
      return checkPreference(result.preference,grant.expiresAt)
    }
    const p=await exchange({op:'settings',mode:'',cap:'',minutes:'',revision:''})
    async function ask(message,buttons){
      check(Date.now()<end&&day(Date.now())===today)
      const i=await forms.ask(brand+' · 本设备个人设置\n\n'+message,buttons,end,signal)
      signal.throwIfAborted()
      check(Date.now()<end&&day(Date.now())===today)
      if(buttons===limits&&exact(i,['amount'])&&number(i.amount))return i.amount
      check(Number.isInteger(i)&&i>=0&&i<buttons.length)
      if(buttons!==limits)return i
      check(i===0||i===1)
      return i===0?'all':'10'
    }
    const i=await ask('当前　'+summary(p)+'\n'+titles.map((title,j)=>title+'　'+labels[j]).join('\n')+
      '\n\n点「手动」立即关闭本设备自动授权。设置不扣点，不取消已受理订单。'+
      '\n其他模式须选择当日额度并单独启用。首单仍由本人确认。',titles)
    const mode=modes[i]
    let cap='',minutes=''
    if(mode!=='manual'){
      const deadline='截止　'+show(until)+'。次日零点自动恢复手动，设备先到期则提前结束。'
      const scope='仅当前登录账号和本设备。'+(mode==='auto'?'仅新作免确认，返工仍逐单确认。':'新作和合规返工均可免确认。')
      cap=await ask('选择「'+titles[i]+'」的当日额度。'+scope+'\n'+deadline+
        '\n“今天都跳过确认”不另限额，至少有 1 个可用点才可启用，后续加点也能使用。定额不能超过当前可用点数。',limits)
      minutes=today
      const terms=[
        '当前　'+summary(p),'选择　'+titles[i]+' · '+scope,
        cap==='all'?'上限　今天都跳过确认，不设额外点数上限。后续加点也能使用，可能用完所有可用点数。':'上限　本次累计 '+cap+' 点。按报价占用。取消或失败核实释放后返还名额，结果不明仍占用。',
        '费用　仅视频制作，以本单点数报价为准，无真实付款。仍核对余额、预留和排队名额，不能透支。开工预留，交付核销。',
        mode==='skip'?'返工　限已验片未达要求的同稿、图、规格和档位，每链最多 3 次，共用当日授权。':'返工　仍须本人逐单确认。',
        '例外　首单必须本人点卡。多档待选、资料不全或需本人声明时暂停。',
        deadline,'撤回　启用替换原授权。切回手动或撤销设备立即停止授权，不取消已受理订单。不自动续期。'
      ]
      await ask(terms.join('\n'),['启用'+titles[i]+(cap==='all'?' · 今日不限额':' · 最多 '+cap+' 点')])
    }
    check(Date.now()<end&&day(Date.now())===today)
    const saved=await exchange({op:'save',mode,cap,minutes,revision:p.revision})
    check(saved.revision!==p.revision&&saved.mode===mode&&saved.cap===(cap==='all'?'all':Number(cap)))
    return '本设备设置已保存。'+summary(saved)
  }
  return {settings,checkPreference,validLimit}
}
export const {settings,checkPreference,validLimit}=bindDaily({postCard,check,exact,uuid,fresh,modes,titles,labels,brand:'Achoo Engine'})
export function automatic({order,original,card,parent,expiresAt}){
  const p=checkPreference(card.preference,expiresAt)
  if(!order||original.manualRequired||p.manualRequired||p.mode==='manual'||parent&&p.mode!=='skip')return false
  if(card.manualRequired===true||p.cap!=='all'&&p.spent+card.quote.units>p.cap)return false
  check(!card.needsChoice&&card.canApprove&&original.revision===p.revision&&original.mode===p.mode)
  return true
}
