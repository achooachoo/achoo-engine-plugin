import fs from 'node:fs'
import {createMediaFlow} from './runtime-media.mjs'
import {openJournal} from './runtime-orders.mjs'
import {createHash} from 'node:crypto'
import {cardGuide,catalog,digest,isObject,mediaNames,outline,runtimeVersion,uuid} from './runtime-tools.mjs'
import {chatCard} from './runtime-ui.mjs'
import {createCards,orderCard} from './runtime-cards.mjs'
import {preferences,preferredTier,snapshot} from './runtime-preferences.mjs'

const scopes=['achoo.read','achoo.create','achoo.delivery','achoo.local']
const hints={
  AUTH_REQUIRED:'授权失效或尚未连接。请本人明确要求后使用 achoo_connect。',
  PROFILE:'连接配置暂时不可用，请核对系统用户或稍后重试。',
  ACCESS_DENIED:'未完成连接授权，已停止。',PERMISSION:'请本人核对本机授权范围，不能改用其他连接。',
  FORBIDDEN:'当前操作未获得授权，请核对原连接。',BROWSER:'无法打开浏览器，请本人核对本机环境。',
  INVALID_INPUT:'请核对参数和素材用途。',VERSION_CHANGED:'档位或报价已有变化。请刷新能力，由本人核对后再决定。',
  NOT_FOUND:'当前连接查不到记录，请核对原请求号和订单号。',NOT_DELIVERED:'尚未交付，请查原单。',
  IDEMPOTENCY_CONFLICT:'该请求号已用于其他内容。保留原请求号核对，不要重交。',
  MEDIA_CANCELLED:'本人已取消选材。',PICKER_UNAVAILABLE:'系统选材不可用。可由本人将文件放入 Inbox，再指定文件名。',
  MEDIA_COUNT:'选择的文件数量与用途数量不同。',MEDIA_PATH:'请核对专用目录、文件名和本机文件权限。',
  MEDIA_UNAVAILABLE:'当前连接、用途或素材组合不可用。请核对权限、许可、当前能力与指定方式，不改换素材、模式或服务。已提交只查原单。',
  MEDIA_PURPOSE:'生图和视频克隆仅限非商用研究评估，禁止带货或客户交付。Qwen-Image-2.1 出图不得用于克隆。未提交，请先核实用途，不改写绕过。',
  MEDIA_QUOTE:'无法核对原单的规格、用途或点数。请只查原单，不重复提交或确认。',
  MEDIA_UPLOAD_UNKNOWN:'传输回执不明。请用原申请号核对登记结果，不要重新提交或自动重传。',
  MEDIA_FORMAT:'请核对素材格式、尺寸、声道和时长。',MEDIA_TOO_LARGE:'素材过大，请按当前规格选材。',
  UPLOAD_EXPIRED:'未上传的选材请求已过期。请核对已登记项目，不要重复上传。',
  DELIVERY_INVALID:'未能校验成片，未提供本地链接。',DELIVERY_CONFLICT:'本机已有不同内容的同名文件，未覆盖。',
  SELECTION_CHANGED:'制作条件已变化，请核对最新能力并重新确定方案。',
  TRACKING:'无法核实本机跟单记录，暂停交稿。请核对专用目录和权限。',
  ORDER_UNKNOWN:'提交结果不明。只用原请求号查单，不重发、不新建其他单。',
  REVIEW_UNKNOWN:'核价结果不明。只查原单，不重复转达、换档或交稿。',
  SETTINGS_UNKNOWN:'设置结果不明。只用空参数查当前设置，不能假定已启用或关闭，不要重发。',
  SETTINGS_UNAVAILABLE:'暂时无法核对当前设置。请稍后只查询设置，或由本人明确选择去官网查看。',
  APPROVAL_MISMATCH:'报价或确认状态已变化。重新核对原单，不沿用上次答复。',
  TIER_UNAVAILABLE:'该档位当前不可用，请本人重新选择。',INSUFFICIENT_BALANCE:'余额不足。请本人核对余额和档位。',
  QUOTE_EXPIRED:'报价已过期，请本人核对原单。',UNAVAILABLE_NO_ORDER:'本次未建单，请核对输入。',
  NATIVE_UNAVAILABLE:'本机交互暂不可用，请核对客户端环境。',
  CLOSED:'已停止跟进，请查原单核实结果。',TIMEOUT:'等待已超时，请核对原操作，勿重复提交。',
  UNAVAILABLE:'未得到可核实的结果，请按原请求号查单，不要重发。'
}
function failure(e){
  const key=e?.code??e?.message
  const code=typeof key==='string'&&Object.hasOwn(hints,key)?key:'UNAVAILABLE'
  return {ok:false,error:{code,message:hints[code]}}
}
function check(ok,code='UNAVAILABLE'){
  if(!ok)throw Object.assign(Error(code),{code})
}
function pick(obj,names){
  check(isObject(obj))
  const out={}
  for(const k of names){
    if(!Object.hasOwn(obj,k))continue
    const v=obj[k]
    check(typeof v==='boolean'||Number.isFinite(v)||typeof v==='string'||
      ['tiers','optional','options'].includes(k)&&Array.isArray(v)&&v.every(x=>typeof x==='string'))
    out[k]=v
  }
  return out
}

// 只传业务工具允许的公开字段。保留旧协议的单段 JSON 文本回执。
async function invoke(c,name,p={}){
  const result=await c.call(name,p)
  let data=result?.structuredContent
  if(data===undefined&&result?.content?.length===1&&result.content[0].type==='text'){
    try{data=JSON.parse(result.content[0].text)}catch{check(false)}
  }
  check(isObject(data))
  check(!result.isError&&data.ok!==false,data.error?.code)
  return data
}
function guideOf({text,version,digest:hash}={}){
  if(typeof version==='string'&&/^[a-z0-9][a-z0-9_.-]{0,63}$/i.test(version)&&
    typeof text==='string'&&text.trim()&&Buffer.byteLength(text)<=32768&&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]|https?:\/\/|file:|javascript:|<script|Bearer /i.test(text)&&
    hash===createHash('sha256').update(text).digest('hex'))return {version,digest:hash,text}
}
async function capabilities(c){
  const {version,actions,video:v}=await invoke(c,'achoo_capabilities')
  check(digest(version)&&Array.isArray(actions)&&isObject(v?.prices)&&Array.isArray(v.combinations))
  const tiers=Object.entries(v.prices)
  check(tiers.every(([key,price])=>/^[\w.-]+$/.test(key)&&!['constructor','__proto__','prototype'].includes(key)&&
    Number.isSafeInteger(price)&&price>=0))
  const video={prices:Object.fromEntries(tiers),spec:pick(v.spec,['fps','minFrames','maxFrames','frameStep','defaultFrames',
    'defaultWidth','defaultHeight','maxPixels']),combinations:v.combinations.map(x=>pick(x,['input','tiers','optional','minReferences',
    'maxReferences','minAudio','maxAudio','minSeconds','maxSeconds','maxTotalSeconds','maxAssets']))}
  const guide=guideOf(v.guide)
  if(guide)video.guide=guide
  return {version,actions:actions.filter(name=>catalog.some(t=>t.name===name)),video,...(!guide&&{outline})}
}
// 仅使用本次核过的能力生成说明。未连接时只展示写稿示例。
function introduction(current){
  const f=current?.media?.features
  const inputs={text:'纯文字',first_or_last:'首尾帧',reference:'参考图',reference_audio:'参考图配音频'}
  const video=Object.keys(inputs).filter(kind=>!current||current.actions.includes('achoo_order')&&
    current.video.combinations.some(row=>row.input===kind&&Array.isArray(row.tiers)&&
      row.tiers.some(t=>Object.hasOwn(current.video.prices,t))))
  const image=!current||f?.imageText||f?.imageEdit,clone=!current||f?.clonePerson
  const lines=[]
  if(video.length)lines.push('视频创作（'+video.map(k=>inputs[k]).join('、')+'） · “只写一段雨后街道的视频分镜，镜头从水洼移到路灯，不制作。”')
  if(image){
    const modes=[(!current||f.imageText)&&'文生图',(!current||f.imageEdit)&&'参考图生图'].filter(Boolean)
    lines.push(modes.join('、')+' · “只写一条生图提示词，画窗边的白瓷杯和斜落的树影，不制作。”')
  }
  if(clone)lines.push('视频克隆 · “只写一份单主角换人的视频克隆方案，保留原声，不上传、不制作。”')
  if(!lines.length)lines.push('未核实到可用的制作方式，仍可讨论和写稿。')
  if(image||clone)lines.push((image&&clone?'生图和克隆':image?'生图':'克隆')+'仅限非商用内部研究评估，禁止带货或客户交付。')
  if(image)lines.push('评估图不得转作换人关键帧。')
  if(clone)lines.push('换人须有原片、肖像和原声权利，先核许可与适用地区。整片不外发。')
  lines.unshift(current?'当前连接的能力与写稿示例':'尚未连接。可先了解功能、写稿，连接后再核实可用能力。')
  lines.push('每次使用素材须本人授权，外发须逐单另行同意。介绍和写稿不制作、不扣点。',
    (current?'':'连接后')+'可说“打开个人设置”，也可查用量、跟进原单和取件。成员站「插件与连接 → 使用说明」可随时重看。')
  return lines.join('\n')
}
async function selection(c,chat,signal){
  const settings=chat.enabled&&typeof c.preferences==='function'?snapshot(await c.preferences({signal})):null
  const mode=settings?.preference.mode,priority=preferredTier(mode)
  if(priority)return {policy:'today',priority,nextStep:'本人指定优先，否则由 Agent 决定制作细节和选档，免逐单确认。'}
  if(mode==='auto_first')return {policy:'auto',nextStep:'未指定时推荐并代选，有把握时传 recommendation。拿不准先问，返工或超限等本人确认。'}
  return {policy:'manual',nextStep:'未指定时先推荐并等本人选档。旧设置的扣点规则保持不变。'}
}
async function balance(c){
  const b=pick(await invoke(c,'achoo_balance'),['limit','reserved','used','available','currency','realPayment'])
  check(Number.isSafeInteger(b.available)&&b.available>=0&&b.realPayment===false)
  return b
}
async function usage(c,p){
  const {items,next}=await invoke(c,'achoo_usage',p)
  check(Array.isArray(items)&&items.length<=100&&items.every(i=>uuid(i.orderId))&&
    (next===null||Number.isSafeInteger(next)&&next>=0))
  return {items:items.map(i=>pick(i,['orderId','status','units','at'])),next}
}

async function assets(c,p,media,origin,signal){
  const {requestId,items=[{role:p.role,...(p.file!==undefined&&{file:p.file})}]}=p
  const prefix=origin+'/portal/#asset='
  const batch=items.map((item,i)=>({
    item,receipt:{role:item.role,requestId:items.length===1?requestId:
      'item.'+createHash('sha256').update(requestId+':'+i).digest('hex')}
  }))
  async function query({receipt}){
    const {role,requestId}=receipt
    const r=await invoke(c,'achoo_asset',{role,requestId})
    check(r.role===role&&r.requestId===requestId)
    if(r.assetId!==undefined){
      check(uuid(r.assetId))
      receipt.assetId=r.assetId
      return
    }
    check(typeof r.uploadUrl==='string'&&r.uploadUrl.startsWith(prefix)&&/^[a-zA-Z0-9_-]{43}$/.test(r.uploadUrl.slice(prefix.length)))
    return r.uploadUrl.slice(prefix.length)
  }
  try{
    // 先恢复同号回执。只为未上传的项打开一次系统选择窗口。
    const missing=[]
    for(const row of batch){
      check(!signal?.aborted,'CLOSED')
      row.id=await query(row)
      if(row.id)missing.push(row)
    }
    if(missing.length){
      check(!signal?.aborted,'CLOSED')
      const ready=await (await media()).prepare(missing.map(row=>row.item))
      check(ready.length===missing.length&&ready.every((x,i)=>x.role===missing[i].item.role),'MEDIA_COUNT')
      for(const [i,row] of missing.entries()){
        check(!signal?.aborted,'CLOSED')
        const {name,mime,base64}=ready[i]
        try{
          const uploaded=await c.upload({id:row.id,name,mime,base64})
          check(uploaded.role===row.item.role&&uuid(uploaded.assetId))
          row.receipt.assetId=uploaded.assetId
        }catch(e){
          if(signal?.aborted||['AUTH_REQUIRED','PERMISSION','FORBIDDEN'].includes(e.code))throw e
          await query(row)
          if(!row.receipt.assetId)throw e
        }
      }
    }
  }catch(e){
    return {...failure(e),requestId,items:batch.map(x=>x.receipt),
      nextStep:'暂不交稿。核对已登记项，恢复时沿用整批原请求号和原用途，勿重传已登记项。'}
  }
  const results=batch.map(row=>row.receipt)
  return {requestId,items:results,images:results.map(({assetId})=>({assetId})),...(items.length===1&&results[0])}
}


function orderView(r,expected,origin){
  check(uuid(r?.orderId)&&(!expected||expected===r.orderId)&&typeof r.status==='string')
  const out=pick(r,['orderId','status','tier','summary','displayAspect','question','dispatching','position'])
  if(r.spec)out.spec=pick(r.spec,['width','height','fps','frames'])
  if(r.quote){
    check(r.quote.realPayment===false&&Number.isSafeInteger(r.quote.units)&&r.quote.units>=0)
    out.quote=pick(r.quote,['units','currency','realPayment','expiresAt'])
  }
  if(r.issue)out.issue=pick(r.issue,['code','field','options'])
  if(r.eta)out.eta=pick(r.eta,['min','max'])
  if(out.status==='needs_confirmation'){
    check(r.approvalUrl===origin+'/portal/#review='+out.orderId)
    check(Date.parse(out.quote?.expiresAt)>Date.now(),'QUOTE_EXPIRED')
    out.nextStep='原单待确认。本人要求重看时才用 achoo_review，不重交或沿用先前答复。'
  }else if(out.status==='clarify')out.nextStep='请本人补充缺失条件，另行定稿，不能自行重交。'
  else if(['cancelled','failed','rejected'].includes(out.status))out.nextStep='本单已终止。请查本连接用量核对点数。'
  else if(out.status!=='completed')out.nextStep='稍后查原单，只报告实际阶段、位置与估时。'
  return out
}
const stopped=code=>['AUTH_REQUIRED','PERMISSION','FORBIDDEN','CLOSED'].includes(code)
const terminal=new Set(['cancelled','failed','rejected','clarify'])
function fileStamp(file){
  try{
    const s=fs.lstatSync(file,{bigint:true})
    if(s.isFile()&&s.nlink===1n&&fs.realpathSync.native(file)===file)
      return [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join('.')
  }catch{}
}
function orders(c,origin,connectionId,journal,signal,media,saved,version,chat){
  function active(){check(!signal?.aborted,'CLOSED')}

  async function download(orderId,force=false){
    active()
    const id=connectionId+'.'+orderId
    const previous=saved.get(id)
    if(!force&&previous?.stamp&&previous.stamp===fileStamp(previous.receipt.file))return previous.receipt
    saved.delete(id)
    const writer=await media()
    active()
    const res=await c.download(orderId)
    if(signal?.aborted){
      await res.body?.cancel()
      active()
    }
    const {file,bytes,sha256}=await writer.save(orderId,res)
    check(typeof file==='string'&&Number.isSafeInteger(bytes)&&bytes>0&&digest(sha256),'DELIVERY_INVALID')
    const receipt={file,bytes,sha256}
    if(saved.size>=64)saved.delete(saved.keys().next().value)
    saved.set(id,{receipt,stamp:fileStamp(file)})
    return receipt
  }
  async function finished(view,force=false){
    if(view.status!=='completed')return view
    const {orderId}=view
    try{
      const delivery=await download(orderId,force)
      journal?.forget(connectionId,orderId,view.requestId)
      return force?{...view,...delivery}:{...view,delivery}
    }catch(e){
      if(stopped(e.code))throw e
      if(['MEDIA_PATH','DELIVERY_INVALID','DELIVERY_CONFLICT'].includes(e.code))journal?.forget(connectionId,orderId,view.requestId)
      const page=await invoke(c,'achoo_delivery',{orderId})
      check(page.orderId===orderId&&page.status==='completed'&&page.deliveryUrl===origin+'/portal/#delivery='+orderId)
      return {...view,deliveryUrl:page.deliveryUrl,deliveryError:failure(e).error,
        nextStep:'原单已交付，本机文件未核实。请本人登录取片或再用原单号取回，勿重做。'}
    }
  }
  function observe(raw,expected,requestId){
    const view=orderView(raw,expected,origin)
    if(view.status==='needs_confirmation'&&!chat.enabled){
      view.nextStep='原单待本人核价。当前连接暂不支持聊天转达。'+
        '本人明确要求原核价窗口时才用 achoo_review，只传原单号。不要重交。'
    }
    if(requestId){
      view.requestId=requestId
      journal?.bind(connectionId,requestId,view.orderId)
    }
    if(terminal.has(view.status))journal?.forget(connectionId,view.orderId,requestId)
    return view
  }
  async function status(key){
    active()
    return observe(await invoke(c,'achoo_status',key),key.orderId,key.requestId)
  }
  async function nativeReview(view){
    const {orderId,requestId}=view
    active()
    try{
      const answer=await c.confirm(orderId,{signal})
      check(answer?.orderId===orderId&&typeof answer.confirmed==='boolean'&&typeof answer.status==='string')
      if(!answer.confirmed&&answer.status==='needs_confirmation')
        return {...view,confirmation:'cancelled',nextStep:'本人未确认。保留原单，不再弹窗或重交。'}
      // 返回动作回执的真实状态，不把“已点击”当作已经开工。
      return observe({...view,status:answer.status},orderId,requestId)
    }catch(e){
      if(e.code==='NATIVE_UNAVAILABLE')return {...view,confirmation:'unavailable',
        approvalUrl:origin+'/portal/#review='+orderId,nextStep:'本机确认界面不可用，请本人在原单的 Engine 页面核对。'}
      if(stopped(e.code))throw e
      const fresh=await status({orderId})
      return {...fresh,...(requestId&&{requestId}),confirmation:'unknown'}
    }
  }
  async function show(view,previous){
    if(view.status!=='needs_confirmation'||!chat.enabled)return view
    const {orderId,requestId}=view
    active()
    try{
      const result=await c.chatReview(orderId,{signal})
      active()
      check(result.orderId===orderId&&typeof result.status==='string')
      if(result.status!=='needs_confirmation')return observe({...view,status:result.status},orderId,requestId)
      const {quoteId,card}=result
      check(digest(quoteId)&&card?.orderId===orderId&&card.appId==='agent'&&card.status===view.status&&card.canApprove===true)
      check(card.tier===view.tier&&card.quote?.currency==='LOCAL_POINT'&&card.quote.realPayment===false&&
        ['units','currency','realPayment','expiresAt'].every(k=>card.quote[k]===view.quote[k])&&
        ['width','height','fps','frames'].every(k=>card.spec[k]===view.spec[k])&&
        (!previous||previous.quoteId!==quoteId&&previous.tier===card.tier),'APPROVAL_MISMATCH')
      check(Date.parse(card.quote.expiresAt)>Date.now(),'QUOTE_EXPIRED')
      return {...view,quoteId,chatCard:chatCard(card),nextStep:cardGuide}
    }catch(e){
      return {...view,...failure(e),nextStep:'本次未能核对报价。只查原单，不沿用旧回复、不重交或自动弹窗。'}
    }
  }
  async function review(p,preview){
    const {orderId,action}=p
    const view=await status({orderId})
    if(view.status!=='needs_confirmation')return view
    if(!action)return chat.enabled?show(view):preview?view:nativeReview(view)
    if(!chat.enabled)return {...view,...failure(Error('PERMISSION'))}
    active()
    // 连接桥重新绑定当前授权与报价，只转达一次。回执不明时严禁换号重试。
    let answer,problem
    try{
      answer=await c.chatAct(p,{signal})
      check(answer?.orderId===orderId&&typeof answer.status==='string')
    }catch(e){
      if(stopped(e.code))throw e
      problem=failure(e)
      if(problem.error.code==='VERSION_CHANGED')problem.error.message=hints.APPROVAL_MISMATCH
    }
    active()
    let fresh
    try{fresh=await status({orderId})}catch(e){
      if(stopped(e.code))throw e
      throw Error('REVIEW_UNKNOWN')
    }
    if(fresh.status!=='needs_confirmation')return fresh
    if(!problem&&action==='choose'&&answer.status===fresh.status)return show(fresh,p)
    return {...fresh,...(problem??failure(Error('REVIEW_UNKNOWN'))),confirmation:'unknown',
      nextStep:'只查原单，不重发。仍需确认时重新展示当前报价并另等明确答复，不能沿用旧回复。'}
  }
  async function submit(p){
    const {requestId}=p
    async function recover(){
      const original=await status({requestId})
      return {...original,recovered:true,nextStep:'沿用原单。此次只查原请求，没有提交新内容。'+(original.nextStep??'')}
    }
    if(journal.pending(connectionId).some(row=>row.requestId===requestId))return recover()
    const cap=await capabilities(c)
    const quoted=p.capabilityVersion??version
    check(!quoted||cap.version===quoted,'VERSION_CHANGED')
    active()
    // 代选只在本机完成。服务端仍收到明确档位，按原规则复查报价、返工、可用点数和授权。
    const {recommendation,inputKind,...order}=p
    let funds
    const {prices,combinations}=cap.video
    const input=p.images?.length?inputKind:'text'
    const supported=tier=>Object.hasOwn(prices,tier)&&combinations.some(x=>
      (input?x.input===input:x.input!=='text')&&Array.isArray(x.tiers)&&x.tiers.includes(tier))
    if(!order.tier&&p.parentOrderId){
      const parent=await status({orderId:p.parentOrderId})
      check(parent.status==='completed'&&parent.tier,'APPROVAL_MISMATCH')
      order.tier=parent.tier
    }
    if(!order.tier){
      const {policy,priority}=await selection(c,chat,signal)
      if(!input)return {status:'clarify',nextStep:'请按已登记素材的实际用途补齐 inputKind，尚未交稿。'}
      if(priority){
        const options=[priority,'balanced','fast','quality'].filter(supported)
        check(options.length,'TIER_UNAVAILABLE')
        funds=await balance(c)
        order.tier=options.find(key=>prices[key]<=funds.available)
        check(order.tier,'INSUFFICIENT_BALANCE')
      }else if(policy==='auto'&&recommendation&&supported(recommendation))order.tier=recommendation
      else return {status:'clarify',...(recommendation&&supported(recommendation)&&{recommendation}),
        nextStep:'请推荐合适的档位，并等本人选择。尚未提交制作。'}
    }
    check(supported(order.tier),'TIER_UNAVAILABLE')
    check((funds??await balance(c)).available>=prices[order.tier],'INSUFFICIENT_BALANCE')
    active()
    // 各进程原子占用请求号。中途退出只允许查原单，不会自动再交或再请本人批准。
    if(!journal.claim(connectionId,requestId))return recover()
    let raw
    try{
      raw=await invoke(c,'achoo_order',{...order,capabilityVersion:cap.version})
    }catch(e){
      if(['VERSION_CHANGED','INVALID_INPUT','UNAVAILABLE_NO_ORDER','NOT_FOUND','SELECTION_CHANGED','TIER_UNAVAILABLE'].includes(e.code)){
        journal.forget(connectionId,null,requestId)
        throw e
      }
      if(['AUTH_REQUIRED','PERMISSION','FORBIDDEN','IDEMPOTENCY_CONFLICT'].includes(e.code))throw e
      try{return await status({requestId})}catch{throw Error('ORDER_UNKNOWN')}
    }
    return show(observe(raw,null,requestId))
  }
  return async(name,p,preview=false)=>{
    try{
      if(name==='achoo_delivery'){
        const result=await status(p)
        check(result.status==='completed','NOT_DELIVERED')
        return await finished(result,true)
      }
      if(name==='achoo_order')return await finished(await submit(p))
      if(name==='achoo_status')return await finished(await status(p))
      if(name==='achoo_review')return await finished(await review(p,preview))
      if(name==='achoo_cancel'){
        active()
        try{await invoke(c,name,p)}catch(e){
          if(['AUTH_REQUIRED','PERMISSION','FORBIDDEN','IDEMPOTENCY_CONFLICT'].includes(e.code))throw e
        }
        return await finished(await status({orderId:p.orderId}))
      }
      check(false,'INVALID_INPUT')
    }catch(e){
      return {...failure(e),...(p.requestId&&{requestId:p.requestId}),...(p.orderId&&{orderId:p.orderId})}
    }
  }
}

export function createService(profile,options){
  const origin=options.url?new URL(options.url).origin:'https://engine.achooachoo.ai'
  const saved=new Map(), auto=new AbortController(), cards=createCards(),flow=createMediaFlow()
  let connection,files,journal,timer,last,closed=false,queue=Promise.resolve()
  async function media(){
    if(!files){
      const create=options.createMedia??(await import('./media.mjs')).createMedia
      files=await create({home:options.home})
    }
    return files
  }
  async function current(){
    check(!closed,'CLOSED')
    if(!connection){
      const create=options.createConnection??(await import('./bridge/connection.mjs')).createConnection
      connection=await create({profile,...(options.url&&{url:options.url})})
    }
    return connection
  }
  async function loadJournal(create=false){
    journal??=await openJournal({home:options.home,origin,profile},create)
    return journal
  }
  async function run(name,p,signal,app,interactive){
    check(!closed&&!signal?.aborted,'CLOSED')
    if(name==='achoo_card')check(interactive,'INVALID_INPUT')
    if(['achoo_order','achoo_image','achoo_clone'].includes(name)&&p.intent==='uncertain'){
      const text='请先确认是否要制作。尚未提交制作。'
      const value={status:'clarify',nextStep:text}
      return interactive?{value,card:{kind:'notice',title:'需要确认',text,actions:[]}}:value
    }
    if(name==='achoo_connect')flow.reset()
    const click=cards.begin(name,p)
    if(name==='auto'&&!(await loadJournal())?.has())return {items:[]}
    const setup={version:runtimeVersion,outline,ui:app?'mcp-app':'text',connected:false}
    const c=await current()
    let state
    try{state=name==='achoo_connect'?await c.connect():await c.state()}
    catch(e){
      if(name==='achoo_setup'&&e.code==='AUTH_REQUIRED'){
        flow.reset()
        return {...setup,introduction:introduction(),nextStep:hints.AUTH_REQUIRED}
      }
      throw e
    }
    const {connectionId,expiresAt}=state
    check(digest(connectionId)&&Date.parse(expiresAt)>Date.now(),'AUTH_REQUIRED')
    check(Array.isArray(state.scopes)&&scopes.every(s=>state.scopes.includes(s)),'PERMISSION')
    check(!signal?.aborted&&!closed,'CLOSED')
    const available=state.chat?.available===true
    const chat={available,enabled:available&&state.chat.enabled===true&&uuid(state.chat.revision)}
    flow.sync(connectionId)
    cards.recheck(click,state)
    if(name==='achoo_setup'||name==='achoo_connect'){
      const pending=(await loadJournal())?.pending(connectionId)??[]
      return {...setup,connected:true,scopes,expiresAt,pending,chat,nextStep:'介绍功能时先用空参数 achoo_capabilities({}) 查实，按本次 introduction 和 media.notice 说明，刷新工具。只介绍不查账、不制作。明确制作前查余额。'}
    }
    if(mediaNames.includes(name)||name==='achoo_capabilities'&&p.media||click?.record?.media)
      return flow.run({c,state,chat:chat.enabled,media,origin,cards,signal,interactive,name,p,click})
    if(name==='achoo_preferences'||click?.key==='settings'){
      const page=click?.action==='dismiss'?
        {kind:'notice',title:'已关闭设置卡',text:'没有更改设置。',value:{dismissed:true}}:
        await preferences(c,state,chat.enabled,p,click,origin,signal)
      if(!interactive)return page.value
      // 主模型只接收状态与等待指令。按钮、文本和降级选项留在组件中，避免宿主再画一张菜单。
      const response=cards.issue(page,state)
      if(response.value.chatCard){
        const {chatCard,settingsId,validUntil,...view}=response.value
        response.value={...view,nextStep:'个人设置已交给 MCP Apps。等待本人操作，不要复述选项或另发聊天卡。若本人反馈无卡或无法点击，只重查 action=chat，绝不重放保存。'}
      }
      return response
    }
    if(name==='achoo_capabilities'){
      const value=await capabilities(c)
      if(p.forProduction)value.selection=await selection(c,chat,signal)
      else{
        // 普通询问也刷新媒体目录。媒体与原视频分开核版本，旧服务无此入口时保留视频结果。
        try{
          value.media=await flow.run({c,state,signal,name:'achoo_media_capabilities',p:{}})
        }catch(e){
          if(!['MEDIA_UNAVAILABLE','PERMISSION','NOT_FOUND'].includes(e?.code??e?.message))throw e
        }
        value.introduction=introduction(value)
      }
      last={connectionId,version:value.version}
      return value
    }
    if(name==='achoo_balance')return balance(c)
    if(name==='achoo_usage')return usage(c,p)
    if(name==='achoo_asset')return assets(c,p,media,origin,signal)
    await loadJournal(name==='achoo_order')
    const execute=orders(c,origin,connectionId,journal,signal,media,saved,last?.connectionId===connectionId?last.version:undefined,chat)
    if(interactive)return cards.issue(await orderCard(name,p,click,chat.enabled,execute),state)
    if(name==='follow'||name==='auto'){
      if(Object.keys(p).length)return execute('achoo_status',p)
      const items=[]
      for(const row of journal?.pending(connectionId)??[]){
        if(signal?.aborted||closed)break
        const result=await execute('achoo_status',row.orderId?{orderId:row.orderId}:{requestId:row.requestId})
        items.push({...result,requestId:row.requestId})
        if(stopped(result.error?.code)){
          if(name==='auto')return result
          break
        }
      }
      return {items}
    }
    const result=await execute(name,p)
    if(name==='achoo_order'&&result.orderId)cards.forget(result.orderId)
    return result
  }
  function call(name,p,signal,app,interactive){
    const result=queue.then(()=>run(name,p,signal,app,interactive)).catch(e=>{
      if(stopped(e.code)){cards.reset();flow.reset()}
      return interactive?{value:failure(e)}:failure(e)
    })
    queue=result.then(()=>{})
    return result
  }
  // 定时器不延长宿主生命周期。上一轮完全结束后再调度，避免慢请求堆叠。
  function watch(){
    if(timer||closed)return
    timer=setTimeout(async()=>{
      const r=await call('auto',{},auto.signal)
      timer=undefined
      if(!stopped(r.error?.code))watch()
    },options.pollMs??15000)
    timer.unref()
  }
  return {call,watch,mediaTools:flow.tools,resetCards:()=>{cards.reset();flow.reset()},async close(){
    closed=true
    cards.reset()
    clearTimeout(timer)
    auto.abort()
    connection?.close()
    await queue
    journal?.close()
  }}
}
