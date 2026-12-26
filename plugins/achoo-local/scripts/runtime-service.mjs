import fs from 'node:fs'
import {createMediaFlow} from './runtime-media.mjs'
import {openJournal} from './runtime-orders.mjs'
import {createHash} from 'node:crypto'
import {retention,accepts,catalog,digest,isObject,mediaNames,outline,runtimeVersion,uuid} from './runtime-tools.mjs'
import {createCards} from './runtime-cards.mjs'
import {preferences,generation} from './runtime-preferences.mjs'

const scopes=['achoo.read','achoo.create','achoo.delivery','achoo.local']
const hints={
  AGREEMENT_REQUIRED:'请本人回成员后台阅读并签署《Achoo Engine 用户服务及素材授权协议》。签署后请明确继续，不会自动重投。',
  UPDATE_REQUIRED:'当前版本不支持连续生成。请更新完整插件并重载，核对服务版本。旧单仅可查询。',
  QUOTA_EXCEEDED:'当前可用额度不足，整组未受理。请核对剩余额度，调整后明确继续。',
  DAILY_LIMIT:'连接日限额不足，整组未受理。保留输入，不拆批、不降档或自动重发。',
  DAILY_LIMIT_EXCEEDED:'连接日限额不足。请本人核对今日用量，不拆批、不自动重发。',
  FRAME_REQUIRED:'首尾帧取景与目标画幅不符。请核对图片及输出比例，本组未开始制作。',
  FRAME_PAUSED:'本条取景暂停。保留原图与原请求，其他就绪条目可继续。',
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
  MEDIA_QUOTE:'无法核对原单的规格、用途或点数。请只查原单，不重复提交。',
  MEDIA_UPLOAD_UNKNOWN:'没拿到通过核验的结果。请隔两分钟用原申请号再登记一次，只补核、不重传。仍不行再用新的申请号登记。克隆素材先核对：原片 1 至 60 秒、只有一位主角且脸部清楚，肖像为单人且脸部清楚。',
  MEDIA_FORMAT:'请核对素材格式、尺寸、声道和时长。',MEDIA_TOO_LARGE:'素材过大，请按当前规格选材。',
  UPLOAD_EXPIRED:'未上传的选材请求已过期。请核对已登记项目，不要重复上传。',
  DELIVERY_INVALID:'未能校验成片，未提供本地链接。',DELIVERY_CONFLICT:'本机已有不同内容的同名文件，未覆盖。',
  SELECTION_CHANGED:'制作条件已变化，请核对最新能力并重新确定方案。',
  TRACKING:'无法核实本机跟单记录，暂停交稿。请核对专用目录和权限。',
  ORDER_UNKNOWN:'提交结果不明。只用原请求号查单，不重发、不新建其他单。',
  SETTINGS_UNAVAILABLE:'暂时无法核对当前设置。请稍后只查询设置，或由本人明确选择去官网查看。',
  APPROVAL_MISMATCH:'设置、授权或原单已变化。请重新核对，不沿用旧操作。',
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
  const {version,actions,video:v,continuous}=await invoke(c,'achoo_capabilities')
  check(digest(version)&&Array.isArray(actions)&&isObject(v?.prices)&&Array.isArray(v.combinations))
  const tiers=Object.entries(v.prices)
  check(tiers.every(([key,price])=>/^[\w.-]+$/.test(key)&&!['constructor','__proto__','prototype'].includes(key)&&
    Number.isSafeInteger(price)&&price>=0))
  const video={prices:Object.fromEntries(tiers),spec:pick(v.spec,['fps','minFrames','maxFrames','frameStep','defaultFrames',
    'defaultWidth','defaultHeight','maxPixels']),combinations:v.combinations.map(x=>pick(x,['input','tiers','optional','minReferences',
    'maxReferences','minAudio','maxAudio','minSeconds','maxSeconds','maxTotalSeconds','maxAssets']))}
  const guide=guideOf(v.guide)
  if(guide)video.guide=guide
  return {version,continuous:continuous===true,actions:actions.filter(name=>catalog.some(t=>t.name===name)&&
    (continuous===true||!['achoo_asset','achoo_order','achoo_batch'].includes(name))),video,...(!guide&&{outline})}
}
// 仅使用本次核过的能力生成说明。未连接时只展示写稿示例。
function introduction(current){
  if(current&&!current.continuous)return hints.UPDATE_REQUIRED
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
  lines.push('制作前由本人在后台签署服务及素材授权协议。自有工厂处理，不外发。介绍和写稿不制作、不扣点。',
    (current?'':'连接后')+'可说“打开个人设置”，也可查用量、跟进原单和取件。成员站「插件与连接 → 使用说明」可随时重看。')
  return lines.join('\n')
}
async function balance(c){
  const b=pick(await invoke(c,'achoo_balance'),['limit','reserved','used','available','currency','realPayment'])
  check(Number.isSafeInteger(b.available)&&b.available>=0&&b.realPayment===false)
  return b
}
async function budget(c,g,units,requestId){
  const funds=await balance(c)
  const available=Math.min(g.remaining??Infinity,funds.available)
  if(units>available){
    const code=g.remaining!==null&&g.remaining<=funds.available?'DAILY_LIMIT':'INSUFFICIENT_BALANCE'
    return {...failure(Error(code)),requestId,totalUnits:units,available,shortfall:units-available,
      nextStep:'就绪组需要 '+units+' 点，可用 '+available+' 点，还差 '+(units-available)+' 点。整组未提交，请保留输入，调整后明确继续。'}
  }
}
async function usage(c,p){
  const {items,next}=await invoke(c,'achoo_usage',p)
  check(Array.isArray(items)&&items.length<=100&&items.every(i=>uuid(i.orderId))&&
    (next===null||Number.isSafeInteger(next)&&next>=0))
  return {items:items.map(i=>pick(i,['orderId','status','units','at'])),next}
}

async function assets(c,p,media,origin,signal,prepareFrame,loadJournal,state){
  const {connectionId}=state
  const until=Date.parse(state.expiresAt)
  const {requestId,items=[{role:p.role,...(p.file!==undefined&&{file:p.file})}]}=p
  const prefix=origin+'/portal/#asset='
  const batch=items.map((item,i)=>({
    item,frame:{role:item.role,file:item.file,targetAspect:item.targetAspect??p.targetAspect,
      mode:item.mode??p.mode??(item.nonInteractive||p.nonInteractive?'pause':'interactive')},
    receipt:{role:item.role,requestId:items.length===1?requestId:
      'item.'+createHash('sha256').update(requestId+':'+i).digest('hex')}
  }))
  function paused(reason){
    return {status:'paused',reason,requestId,items:batch.map(row=>row.receipt),nextStep:hints.FRAME_PAUSED}
  }
  async function query(row){
    const {receipt,frame}=row
    const {role,requestId}=receipt
    const r=await invoke(c,'achoo_asset',{role,requestId})
    check(r.role===role&&r.requestId===requestId)
    if(r.assetId!==undefined){
      check(uuid(r.assetId))
      receipt.assetId=r.assetId
      if(['first','last'].includes(role)){
        const crop=(await loadJournal())?.frame(connectionId,requestId,frame)
        if(crop)Object.assign(receipt,{crop,aspect:crop.aspect})
      }
      return
    }
    check(typeof r.uploadUrl==='string'&&r.uploadUrl.startsWith(prefix)&&/^[a-zA-Z0-9_-]{43}$/.test(r.uploadUrl.slice(prefix.length)))
    row.until=r.expiresAt===undefined?until:Math.min(until,Date.parse(r.expiresAt))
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
      if(missing.some(({item})=>!item.file&&(item.nonInteractive||p.nonInteractive)))return paused('MEDIA_REQUIRED')
      const ready=await (await media()).prepare(missing.map(({item:{role,file}})=>({role,...(file&&{file})})))
      check(ready.length===missing.length&&ready.every((x,i)=>x.role===missing[i].item.role),'MEDIA_COUNT')
      // 首尾合用一个取景窗口。整条取景就绪才上传，始终按原槽位替换，参考图和音频不进裁剪器。
      const slots=[]
      for(const [i,{item,frame}] of missing.entries()){
        if(!['first','last'].includes(item.role))continue
        const {base64,mime,role}=ready[i]
        slots.push({i,frame:{role,mime,bytes:Buffer.from(base64,'base64')},
          targetAspect:frame.targetAspect,mode:frame.mode})
      }
      if(slots.length){
        check(!signal?.aborted,'CLOSED')
        const {mode}=slots[0]
        const existing=batch.find(x=>x.receipt.aspect)?.receipt.aspect
        const targetAspect=slots[0].targetAspect??existing
        if(existing&&existing!==targetAspect||slots.some(s=>(s.targetAspect??existing)!==targetAspect||s.mode!==mode))return paused('FRAME_ASPECT')
        let result
        if(slots.length===1){
          const prepare=prepareFrame??(await import('./framing.mjs')).prepareFrame
          const frame=await prepare({...slots[0].frame,targetAspect,mode,signal})
          result={...frame,frames:[frame]}
        }else{
          const {prepareFrames}=await import('./framing.mjs')
          result=await prepareFrames({frames:slots.map(s=>s.frame),targetAspect,mode,signal})
        }
        if(result.status!=='ready')return paused(result.reason)
        if(existing&&existing!==result.aspect)return paused('FRAME_ASPECT')
        check(result.frames.length===slots.length,'FRAME_PAUSED')
        for(const [j,{i,frame}] of slots.entries()){
          const {mime,bytes,crop,aspect}=result.frames[j]
          check(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=8388608&&
            ['image/png','image/jpeg','image/webp'].includes(mime)&&aspect===result.aspect,'FRAME_PAUSED')
          const name='image.'+(mime==='image/jpeg'?'jpg':mime.slice(6))
          ready[i]={role:frame.role,name,mime,base64:bytes.toString('base64')}
          Object.assign(missing[i].receipt,{aspect,crop})
        }
      }
      for(const [i,row] of missing.entries()){
        check(!signal?.aborted,'CLOSED')
        const {name,mime,base64}=ready[i]
        if(row.receipt.crop)(await loadJournal(true)).recordFrame(connectionId,row.receipt.requestId,row.frame,row.receipt.crop)
        try{
          check(Date.now()<row.until,'UPLOAD_EXPIRED')
          const uploaded=await c.upload({id:row.id,name,mime,base64,...(row.receipt.crop&&{crop:row.receipt.crop})},
            {role:row.item.role,connectionId,until:row.until},{signal})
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


function orderView(r,expected){
  check(uuid(r?.orderId)&&(!expected||expected===r.orderId)&&typeof r.status==='string')
  const out=pick(r,['orderId','status','tier','summary','displayAspect','question','dispatching','position'])
  if(r.spec)out.spec=pick(r.spec,['width','height','fps','frames'])
  if(r.quote){
    check(r.quote.realPayment===false&&Number.isSafeInteger(r.quote.units)&&r.quote.units>=0)
    out.quote=pick(r.quote,['units','currency','realPayment','expiresAt'])
  }
  if(r.issue)out.issue=pick(r.issue,['code','field','options'])
  if(r.eta)out.eta=pick(r.eta,['min','max'])
  if(out.status==='completed'&&r.storage!==undefined)out.retention=retention(r.storage)
  if(out.status==='needs_confirmation')out.nextStep='旧版待确认记录仅供查询，原按钮已失效。请勿重交。'
  else if(out.status==='clarify')out.nextStep='请本人补充缺失条件，另行定稿，不能自行重交。'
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
function orders(c,origin,connectionId,journal,signal,media,saved,version,state){
  function active(){check(!signal?.aborted,'CLOSED')}

  async function download(orderId,force=false){
    active()
    const id=connectionId+'.'+orderId
    const previous=saved.get(id)
    if(!force&&state.storage===undefined&&previous?.stamp&&previous.stamp===fileStamp(previous.receipt.file))return previous.receipt
    saved.delete(id)
    const writer=await media()
    active()
    const res=await c.download(orderId,{connectionId,until:Date.parse(state.expiresAt)},{signal})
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
    if(view.retention?.available===false)return {...view,nextStep:view.retention.text}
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
    const view=orderView(raw,expected)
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
  async function submit(p,batch=false){
    const rows=batch?p.items:[p]
    const ids=rows.map(row=>row.requestId)
    const pending=new Set(journal.pending(connectionId).map(row=>row.requestId))
    async function recover(){
      const originals=[]
      for(const requestId of ids){
        try{originals.push(await status({requestId}))}
        catch(e){
          if(stopped(e.code))throw e
          originals.push({requestId,...failure(Error('ORDER_UNKNOWN'))})
        }
      }
      const result=batch?{requestId:p.requestId,orders:originals}:originals[0]
      return {...result,recovered:true,nextStep:'仅查询原请求。未提交新内容，结果不明时保留原号核对。'}
    }
    if(journal.known(connectionId,p.requestId,p))return recover()
    if(ids.some(id=>pending.has(id))){
      check(!batch,'IDEMPOTENCY_CONFLICT')
      return recover()
    }
    const g=generation(state,true)
    const cap=await capabilities(c)
    check(cap.continuous,'UPDATE_REQUIRED')
    if(batch)check(cap.actions.includes('achoo_batch'),'UPDATE_REQUIRED')
    const {prices,combinations}=cap.video
    let units=0
    const items=[]
    for(const row of rows){
      active()
      const quoted=row.capabilityVersion??version
      check(!quoted||cap.version===quoted,'VERSION_CHANGED')
      const {inputKind,intent,...order}=row
      const input=order.images?.length?inputKind:'text'
      let tier=order.tier??(batch?p.tier:undefined)??g.tier
      if(order.parentOrderId){
        const parent=await status({orderId:order.parentOrderId})
        check(parent.status==='completed'&&parent.tier&&(!order.tier||order.tier===parent.tier),'APPROVAL_MISMATCH')
        tier=order.tier=parent.tier
      }
      check(Object.hasOwn(prices,tier)&&combinations.some(x=>(input?x.input===input:x.input!=='text')&&
        Array.isArray(x.tiers)&&x.tiers.includes(tier)),'TIER_UNAVAILABLE')
      units+=prices[tier]
      check(Number.isSafeInteger(units),'INVALID_INPUT')
      items.push({...order,capabilityVersion:cap.version})
    }
    active()
    const short=await budget(c,g,units,p.requestId)
    if(short)return short
    active()
    // 一个事务认领整组请求。途中退出或回执不明时，只用原请求号查询每条进展。
    if(!journal.claim(connectionId,p.requestId,p,ids))return recover()
    let raw
    try{
      raw=batch?await invoke(c,'achoo_batch',{...p,items}):await invoke(c,'achoo_order',items[0])
    }catch(e){
      if(['VERSION_CHANGED','INVALID_INPUT','UNAVAILABLE_NO_ORDER','NOT_FOUND','FRAME_REQUIRED','SELECTION_CHANGED','TIER_UNAVAILABLE',
        'AGREEMENT_REQUIRED','QUOTA_EXCEEDED','DAILY_LIMIT','DAILY_LIMIT_EXCEEDED','INSUFFICIENT_BALANCE','UPDATE_REQUIRED'].includes(e.code)){
        journal.rejected(connectionId,[p.requestId,...ids])
        throw e
      }
      if(stopped(e.code)||e.code==='IDEMPOTENCY_CONFLICT')throw e
      return recover()
    }
    if(!batch)return observe(raw,null,p.requestId)
    check(Array.isArray(raw.orders)&&raw.orders.length===items.length&&
      new Set(raw.orders.map(r=>r?.orderId)).size===items.length&&Number.isSafeInteger(raw.totalUnits)&&raw.totalUnits>=0&&
      raw.orders.every((r,i)=>r&&(!r.requestId||r.requestId===ids[i])),'ORDER_UNKNOWN')
    const results=raw.orders.map((row,i)=>observe(row,null,ids[i]))
    return {requestId:p.requestId,totalUnits:raw.totalUnits,orders:results}
  }
  return async(name,p)=>{
    try{
      if(name==='achoo_delivery'){
        const result=await status(p)
        check(result.status==='completed','NOT_DELIVERED')
        return await finished(result,true)
      }
      if(name==='achoo_order')return await finished(await submit(p))
      if(name==='achoo_status')return await finished(await status(p))
      if(name==='achoo_batch')return await submit(p,true)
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
  const saved=new Map(), auto=new AbortController(), cards=createCards(),flow=createMediaFlow(budget)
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
    if(!['achoo_card','auto','follow'].includes(name))check(accepts(name,p),'INVALID_INPUT')
    if(['achoo_order','achoo_image','achoo_clone'].includes(name)&&(p.intent==='uncertain'||p.uncertain)||
      name==='achoo_batch'&&p.items.some(i=>i.intent==='uncertain')){
      if(name==='achoo_clone'){
        const value={status:'clarify',nextStep:p.intent==='uncertain'?'尚无明确克隆委托，未提交。':'请补充缺少的克隆要求。未提交。'}
        return interactive?{value}:value
      }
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
      return {...setup,connected:true,scopes,expiresAt,pending,chat,nextStep:'介绍功能时先用空参数 achoo_capabilities({}) 查实，按本次 introduction 和 media.notice 说明。只介绍不查账、不制作。明确制作前查余额。'}
    }
    if(['achoo_media_asset','achoo_asset'].includes(name)&&state.storage!==undefined){
      check(state.generation?.signed===true&&state.generation.version==='V1.1','AGREEMENT_REQUIRED')
      check(state.storage?.mode==='direct','MEDIA_UNAVAILABLE')
    }else if(['achoo_image','achoo_clone','achoo_media_asset','achoo_asset'].includes(name))generation(state,true)
    if(mediaNames.includes(name)||name==='achoo_capabilities'&&p.media||click?.record?.media)
      return flow.run({c,state,loadJournal,chat:chat.enabled,media,origin,cards,signal,interactive,name,p,click})
    if(name==='achoo_preferences'||click?.key==='settings'){
      const page=click?.action==='dismiss'?
        {kind:'notice',title:'已关闭设置卡',text:'没有更改设置。',value:{dismissed:true}}:
        await preferences(c,state,p,click,origin)
      if(!interactive)return page.value
      return cards.issue(page,state)
    }
    if(name==='achoo_capabilities'){
      const value=await capabilities(c)
      if(p.forProduction){
        check(value.continuous,'UPDATE_REQUIRED')
        const data=generation(state,true)
        value.selection={...data,nextStep:'单条指定优先，其次批次，未指定则省略 tier，按当前连接默认质量受理。'}
      }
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
    if(name==='achoo_asset'){
      const cap=await capabilities(c)
      check(cap.continuous,'UPDATE_REQUIRED')
      return assets(c,p,media,origin,signal,options.prepareFrame,loadJournal,state)
    }
    await loadJournal(name==='achoo_order'||name==='achoo_batch')
    const execute=orders(c,origin,connectionId,journal,signal,media,saved,last?.connectionId===connectionId?last.version:undefined,state)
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
    return execute(name,p)
  }
  function call(name,p,signal,app,interactive){
    const result=queue.then(()=>run(name,p,signal,app,interactive)).catch(e=>{
      if(stopped(e.code)){cards.reset();flow.reset()}
      const value={...failure(e),...(p.requestId&&{requestId:p.requestId})}
      return interactive?{value}:value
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
