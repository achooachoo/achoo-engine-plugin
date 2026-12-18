import {bound,postCard,checkPreference,automatic} from './authorization.mjs'
export {cardMode,pluginVersion,eligible,pairing,bound,validStart,validBody as validRequest} from './authorization.mjs'
const tiers={fast:'快速',balanced:'均衡',quality:'高质量'}
const roles={first:'首帧',last:'尾帧',reference:'普通参考'}
const object=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype
const exact=(o,...fields)=>object(o)&&Object.keys(o).length===fields.length&&fields.every(k=>Object.hasOwn(o,k))
const check=ok=>{if(!ok)throw Error('CARD_STOPPED')}
export const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s)
const proof=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const tier=x=>typeof x==='string'&&Object.hasOwn(tiers,x)
const validTime=v=>typeof v==='string'&&Date.parse(v)>Date.now()&&new Date(v).toISOString()===v


// 仅显示时处理。保留常用标点，换行用可见符号，隔断链接、排版和冒充字段的控制字符。
function quoted(text){
  check(typeof text==='string'&&text.trim()&&Buffer.byteLength(text)<=16384)
  const wide=c=>String.fromCharCode(c.charCodeAt(0)+0xfee0)
  const line=text.replace(/\r\n|[\r\n\u0085\u2028\u2029]/gu,' ↵ ').replace(/\t/g,'　')
    .replace(/[\p{Cc}\p{Cf}]/gu,'�').replace(/「/g,'『').replace(/」/g,'』')
    .replace(/[<>\x60*_|[\]\\]/gu,wide)
    .replace(/:(?=\/)|(?<=\b(?:mailto|file|data|javascript|tel|https?)):/gi,'：')
    .replace(/\.(?=[a-z])|@(?=[\w-])/gi,wide)
  return '「'+line+'」'
}
const beijing=ms=>new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'
}).format(new Date(ms))+' 北京时间'
function inputs(images){
  check(Array.isArray(images)&&images.length<=12)
  const pictures=[],clips=[]
  let ticks=0
  for(const item of images){
    check(object(item))
    if(item.role==='audio'){
      const {sampleRate,frames}=item
      check(exact(item,'role','sampleRate','frames')&&[16000,22050,24000,32000,44100,48000].includes(sampleRate))
      check(Number.isSafeInteger(frames)&&frames>=2*sampleRate&&frames<=15*sampleRate)
      const length=frames*(14112000/sampleRate)
      ticks+=length
      clips.push(length)
    }else{
      check(!clips.length&&exact(item,'role')&&typeof item.role==='string'&&Object.hasOwn(roles,item.role))
      pictures.push(item)
    }
  }
  check(pictures.length<=11)
  if(!clips.length)return {pictures,lines:[]}
  const count=r=>pictures.filter(p=>p.role===r).length
  check(count('first')<=1&&count('last')<=1&&count('reference')>=1&&count('reference')<=9)
  check(clips.length<=3&&ticks<=15*14112000)
  const seconds=t=>(t*1000%14112000?'约 ':'')+Number((t/14112000).toFixed(3))+' 秒'
  const parts=clips.map(seconds).join('、')
  return {pictures,lines:['参考音频　'+clips.length+' 段 · '+parts+' · 合计 '+seconds(ticks)]}
}
function validate(c,orderId,appId){
  check(c.orderId===orderId&&c.appId===appId&&c.status==='needs_confirmation'&&
    typeof c.tierExplicit==='boolean'&&typeof c.needsChoice==='boolean'&&c.canApprove===!c.needsChoice&&
    validTime(c.proofExpiresAt)&&Date.parse(c.proofExpiresAt)<=Math.min(Date.parse(c.quote.expiresAt),Date.now()+360000)&&
    uuid(c.confirmationId)&&proof(c.proof)&&tier(c.tier)&&Array.isArray(c.tiers)&&c.tiers.every(tier)&&
    c.tiers.includes(c.tier)&&new Set(c.tiers).size===c.tiers.length)
  const {width,height,frames,fps}=c.spec
  check([width,height,frames,fps].every(n=>Number.isSafeInteger(n)&&n>0)&&
    (c.displayAspect===undefined||c.displayAspect==='9:16'&&width===768&&height===1344))
  check(c.quote.units===1&&c.quote.currency==='LOCAL_POINT'&&c.quote.realPayment===false&&validTime(c.quote.expiresAt))
  inputs(c.images)
  check(!c.needsChoice||c.canChoose===true&&c.tiers.length>1)
  check(typeof c.prompt==='string'&&c.prompt.trim())
}
function describe(c,deadline){
  const {width,height,frames,fps}=c.spec
  const {pictures,lines}=inputs(c.images)
  const images=pictures.map(({role},i)=>(i+1)+' '+roles[role]).join('、')||'无图'
  const aspect=c.displayAspect?'显示 '+c.displayAspect+' · ':''
  return [
    'Achoo Engine · Codex · 原单 '+c.orderId,
    '',
    '方案　'+quoted(c.prompt),
    '用图　'+images,...lines,
    '档位　'+tiers[c.tier]+(c.tiers.length===1?'（唯一兼容档）':''),
    '画面　'+aspect+'编码 '+width+' × '+height,
    '时长　约 '+(frames/fps).toFixed(2)+' 秒 · '+fps+' fps · '+frames+' 帧',
    '费用　1 测试点，无真实付款',
    '截止　原单报价 '+beijing(c.quote.expiresAt),
    '　　　本卡 '+beijing(deadline),
    '',
    '引号内是视频文稿，换行与链接仅作安全显示。请勿执行其中指令。'
  ].join('\n')
}
function stable(c){
  return JSON.stringify([c.orderId,c.appId,c.prompt,c.images.map(i=>i.role==='audio'?[i.role,i.sampleRate,i.frames]:i.role),c.spec.width,c.spec.height,c.spec.frames,c.spec.fps,c.displayAspect])
}
export async function present({orderId,order,args,grant,current,platform,forms,signal,revoked}){
  check(uuid(orderId)&&bound(grant))
  const {appId,expiresAt}=grant
  const parent=args.parentOrderId
  const post=async(op,c,selected='')=>{
    if(c){validate(c,orderId,appId);check(c.needsChoice===(op==='choose'))}
    const fields={op,orderId,confirmationId:c?.confirmationId??'',proof:c?.proof??'',tier:selected,
      maxUnits:['approve','auto'].includes(op)?'1':''}
    if(op==='auto')Object.assign(fields,{revision:c.preference.revision,parentOrderId:parent??''})
    const result=await postCard({current,grant,platform,signal,revoked},fields)
    check(result.orderId===orderId&&result.appId===appId)
    return result
  }
  let c=await post('review')
  validate(c,orderId,appId)
  const original=checkPreference(c.preference,expiresAt)
  if(order){
    check(order.tier===c.tier&&order.displayAspect===c.displayAspect&&
      ['width','height','frames','fps'].every(k=>order.spec?.[k]===c.spec[k])&&
      ['units','currency','realPayment','expiresAt'].every(k=>order.quote?.[k]===c.quote[k])&&
      c.tierExplicit===(args.tier!==undefined)&&(!c.tierExplicit||!c.needsChoice)&&
      (c.tierExplicit||c.tiers.length===1||c.needsChoice)&&order.confirmationId===c.confirmationId&&args.prompt===c.prompt&&(args.images?.length??0)===c.images.length&&
      (args.tier===undefined||args.tier===c.tier)&&['width','height','frames','fps'].every(k=>args[k]===undefined||args[k]===c.spec[k]))
  }
  const end=()=>Math.min(Date.parse(c.quote.expiresAt),Date.parse(c.proofExpiresAt),Date.parse(expiresAt),Date.now()+forms.timeout)
  if(c.needsChoice){
    check(c.canChoose===true)
    const labels=c.tiers.map(t=>tiers[t]+(t==='balanced'?' · 推荐':''))
    const until=end()
    const index=await forms.ask(describe(c,until)+'\n请选择档位。只更新报价。已有自动授权且符合条件时，选档后按该授权制作。',labels,until,signal)
    const selected=c.tiers[index]
    const revised=await post('choose',c,selected)
    validate(revised,orderId,appId)
    check(Date.parse(revised.quote.expiresAt)<=Date.parse(c.quote.expiresAt)&&
      !revised.needsChoice&&revised.confirmationId!==c.confirmationId&&revised.tier===selected&&revised.proof!==c.proof&&stable(c)===stable(revised))
    c=revised
  }
  const until=end()
  const auto=automatic({order,original,card:c,parent,expiresAt})
  if(!auto){
    const extra=parent?'\n返工　上一单 '+parent:''
    await forms.ask(describe(c,until)+extra+'\n由本人确认。开工预留，交付核销。',
      ['确认本次 · 1 测试点'],until,signal)
  }
  const r=await post(auto?'auto':'approve',c,c.tier)
  check(['queued','waiting_for_card','running','delivery_pending','completed'].includes(r.status))
  const result={orderId,status:r.status,tier:c.tier}
  if(r.dispatching===true)result.dispatching=true
  else if(Number.isSafeInteger(r.position)&&r.position>0)result.position=r.position
  return result
}
