import {createHash,randomUUID} from 'node:crypto'
import {retention,accepts,credits,digest,isObject,mediaCatalog,reporting,research,roles,terms,uuid} from './runtime-tools.mjs'

const block=786432,second=1000
const prices={'1:1':[1328,1328],'3:4':[1104,1472],'4:3':[1472,1104],'9:16':[928,1664],'16:9':[1664,928]}
const titles={image_reference:'生图参考图',clone_source:'克隆原片、画面与原声',clone_person:'替换人物肖像'}
const info=k=>research[k]+(k==='clone'?'\n'+terms:'')+'\n'+reporting
const stages={intake_incomplete:'受理未完成',needs_confirmation:'旧版待确认记录',queued:'已排队',waiting_for_card:'等待显卡',running:'制作中',
  cancelling:'撤单处理中',cancelled:'已撤单',completed:'已交付',failed:'失败',delivery_pending:'交付中',
  needs_reconciliation:'待核实',rejected:'未受理'}
const int=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max
const fresh=x=>typeof x==='string'&&Date.parse(x)>Date.now()
function need(ok,code='UNAVAILABLE'){if(!ok)throw Error(code)}
const active=(f,k)=>k==='image'?f.imageText||f.imageEdit:f.clonePerson
// 与服务端媒体内测的用途检查一致，校验不改写提交的原稿。
function conflicting(prompt,clone=false){
  const text=prompt.normalize('NFKC').toLowerCase().replace(/[\s\u200b-\u200d\ufeff-]/gu,'')
    .replace(/(?:非|不用于|禁止|不作)(?:商用|商业用途)|noncommercial/g,'')
  return /带货|商用|商业(?:用途|投放|广告|推广|使用|素材)|广告投放|付费(?:客户|交付)|客户(?:交付|宣传)|交付给?客户|commercial|paidcampaign|clientdelivery|deliveryto(?:a|the)?client/.test(text)||
    (!clone&&/克隆|videoclon(?:e|ing)/.test(text))
}
function capabilities(x){
  need(isObject(x)&&digest(x.version)&&isObject(x.features)&&x.maxChunk===block,'MEDIA_UNAVAILABLE')
  const f={}
  for(const k of ['imageText','imageEdit','clonePerson'])if(x.features[k]===true)f[k]=true
  return {version:x.version,continuous:x.continuous===true,...(x.cloneLookup===true&&{cloneLookup:true}),features:x.continuous===true?f:{},maxChunk:block}
}

function quote(x,key,history=false){
  need(isObject(x)&&uuid(x.batchId)&&Array.isArray(x.orders)&&int(x.orders.length,1,4)&&
    ['image.text','image.edit','video.clone'].includes(x.workflowId)&&isObject(x.spec))
  const {batchId,workflowId,summary,totalUnits,expiresAt}=x,clone=workflowId==='video.clone'
  const orders=[],lines=[]
  let spec,price=1,description,expected,legacy=false
  if(clone){
    const {durationMs,width,height,shotCount,voice,product}=x.spec
    need(x.orders.length===1&&int(durationMs,1,60000)&&int(width,540)&&int(height,540)&&
      int(shotCount,1)&&voice===false&&product===false,'MEDIA_QUOTE')
    spec={durationMs,width,height,shotCount,voice,product}
    price=Math.ceil(durationMs/10000)
    // 与服务端 cloneSummary 和 usage 逐字核对。仅按本地已核规格显示，不信任自由文字。
    const prefix='单主角换人 · 保留原声 · '+durationMs/second+' 秒 · '+width+' × '+height+' · '+shotCount+' 镜'+
      (shotCount>5?'，预计耗时较长':'')+' · '
    const local='自有工厂逐镜制作并核图，不外发'
    const codex='本单使用单独授权的 Codex 逐镜关键帧，不再外发'
    const previous=prefix+'Powered by Viggle Remake · MiniMax H3 · 本次仅用单独核准的逐镜关键帧，自有工厂制作，不再外发'
    legacy=history&&summary===previous
    const current=prefix+credits+' · '
    expected=legacy?previous:current+(history&&summary===current+codex?codex:local)
    description='按原片每 10 秒 1 点，不足按一段计。保留产品和原声，请核对遮挡、字幕和音画。'+
      '仅供非商用内部研究评估，禁止带货和客户交付。由自有工厂合成。核图未通过或与指定方式不符请停止，不改道。\n'+terms
  }else{
    const {width,height,aspect,count,referenceCount,approximate}=x.spec
    need(typeof aspect==='string'&&Object.hasOwn(prices,aspect)&&prices[aspect][0]===width&&prices[aspect][1]===height&&
      int(referenceCount,0,4)&&(referenceCount===0)===(workflowId==='image.text')&&x.orders.length===count&&
      approximate===['9:16','16:9'].includes(aspect))
    spec={width,height,aspect,count,referenceCount,approximate}
    expected=(referenceCount?'参考图生图 · '+referenceCount+' 张参考图':'文生图')+' · '+
      (approximate?'约 ':'')+aspect+' · '+width+' × '+height+' · '+count+' 张'+
      ' · Qwen-Image-2.1 · 仅限内部研究评估，禁止商用、带货、客户交付及用于克隆 · 自有工厂处理，不外发'
    description='每张合格 PNG 计 1 点。'+(approximate?'非严格比例，不拉伸或裁切。':'')
  }
  need(summary===expected,'MEDIA_QUOTE')
  let waiting=0
  for(const item of x.orders){
    const {orderId,units,delivery}=item
    const status=clone&&item.status==='needs_confirmation'?'intake_incomplete':item.status
    need(uuid(orderId)&&!orders.some(o=>o.orderId===orderId)&&typeof status==='string'&&Object.hasOwn(stages,status)&&units===price,'MEDIA_QUOTE')
    const row={orderId,status,units}
    if(status==='intake_incomplete')need(clone&&!delivery,'MEDIA_QUOTE')
    if(status==='needs_confirmation'){
      waiting+=units
    }
    if(delivery&&status==='completed'){
      need(delivery.mime===(clone?'video/mp4':'image/png')&&int(delivery.bytes,1,2**31)&&digest(delivery.sha256),'DELIVERY_INVALID')
      row.delivery={mime:delivery.mime,bytes:delivery.bytes,sha256:delivery.sha256}
      if(delivery.storage!==undefined||item.storage!==undefined)row.retention=retention(delivery.storage??item.storage)
    }
    orders.push(row)
    lines.push('第 '+orders.length+' 笔 · '+orderId.slice(-8)+' · '+stages[status]+' · '+units+' 点')
    if(row.retention)lines.push(row.retention.text)
  }
  need(totalUnits===orders.length*price&&(!key.batchId||key.batchId===batchId)&&
    (!key.orderId||orders.some(o=>o.orderId===key.orderId)))
  if(expiresAt!==undefined)need(typeof expiresAt==='string'&&Number.isFinite(Date.parse(expiresAt))&&new Date(expiresAt).toISOString()===expiresAt,'MEDIA_QUOTE')
  const value={batchId,workflowId,summary,spec,totalUnits,expiresAt,orders}
  const heading=legacy?'旧版原单 · '+expected.replace('Powered by Viggle Remake · MiniMax H3',credits):expected
  const text=[heading,description,...lines,'总计 '+totalUnits+' 测试点。',reporting].join('\n')
  if(clone&&orders[0].status==='intake_incomplete')return {...value,text,nextStep:'受理未完成。只查原单，不要重交。'}
  return {...value,text,nextStep:legacy||waiting?'旧版报价只查原单，原按钮已失效。':'按原单跟进，不要重发。'}
}
function checkJob(p,q,clone){
  const spec=q.spec
  if(clone)need(q.workflowId==='video.clone','ORDER_UNKNOWN')
  else need(q.workflowId!=='video.clone'&&spec.count===(p.count??1)&&spec.aspect===(p.aspect??'1:1')&&
    spec.referenceCount===(p.references?.length??0),'ORDER_UNKNOWN')
}
async function* pieces(send,orderId,{bytes,sha256,mime}){
  for(let offset=0;offset<bytes;){
    const part=await send({action:'read',orderId,offset})
    need(part.offset===offset&&part.bytes===bytes&&part.mime===mime&&part.sha256===sha256&&
      typeof part.base64==='string'&&part.base64.length<=block*4/3,'DELIVERY_INVALID')
    const chunk=Buffer.from(part.base64,'base64')
    need(chunk.toString('base64')===part.base64&&chunk.length>0&&chunk.length<=Math.min(block,bytes-offset),'DELIVERY_INVALID')
    offset+=chunk.length
    yield chunk
  }
}

export function createMediaFlow(budget){
  let discovered
  const reset=()=>{discovered=undefined}
  function sync(connectionId){if(discovered&&discovered.connectionId!==connectionId)reset()}
  // Some hosts cache the first tools/list for the whole session. Capabilities are checked on each call.
  function tools(){return mediaCatalog({imageText:true,imageEdit:true,clonePerson:true})}
  async function run({c,state,loadJournal,chat,media,origin,cards,signal,interactive,name,p,click}){
    const {connectionId,chat:grant}=state,expires=Date.parse(state.expiresAt)
    sync(connectionId)
    if(name==='achoo_capabilities'){
      need(accepts(name,p)&&p.media===true,'INVALID_INPUT')
      name='achoo_media_capabilities'
      p={}
    }
    if(!click)need(accepts(name,p),'INVALID_INPUT')
    const send=async(body,until)=>{
      need(!signal?.aborted,'CLOSED')
      need(typeof c.media==='function','MEDIA_UNAVAILABLE')
      const r=await c.media(body,{connectionId,chat:grant,until},{signal})
      need(!signal?.aborted,'CLOSED')
      need(isObject(r)&&r.ok!==false)
      return r
    }
    const readCaps=async()=>{
      discovered=undefined
      let cap
      try{cap=capabilities(await send({action:'capabilities'}))}
      catch(e){
        if(e.code==='NETWORK')throw Error('MEDIA_UNAVAILABLE')
        throw e
      }
      discovered={connectionId,...cap}
      return cap
    }
    const output=(value,text)=>interactive?cards.issue({kind:'notice',title:'素材授权',text,value},state):value
    if(name==='achoo_media_capabilities'){
      const cap=await readCaps()
      const sections=[]
      if(active(cap.features,'image'))sections.push(research.image+'每张合格图 1 测试点。')
      if(active(cap.features,'clone'))sections.push(research.clone+'按原片每 10 秒 1 测试点，不足按一段。',terms)
      const result={...cap,tools:mediaCatalog(cap.features).map(t=>t.name)}
      if(!cap.continuous)return {...result,notice:'旧服务仅可查询原单。请更新完整插件并重载，核对服务版本。'}
      if(!sections.length)return {...result,notice:'当前未开放新制作。\n'+reporting,nextStep:'可核对原单，不得改用其他方案。'}
      return {...result,notice:['面向全体有效成员，无需另行申请。请以当前连接的权限和可用能力为准。',...sections,reporting].join('\n'),
        nextStep:'先核本次协议、用途和限制。克隆须提供完整许可及署名，已核有效的许可不重复询问。仅用本人指定文件或原素材号。明确委托后直接受理，拒绝不改道。'}
    }
    if(name==='achoo_media_asset'){
      const {role,requestId}=p
      const caps=await readCaps()
      need(caps.continuous,'UPDATE_REQUIRED')
      need(caps.features[roles[role]],'MEDIA_UNAVAILABLE')
      const done=x=>{
        need(x.role===role&&uuid(x.assetId))
        return {requestId,assetId:x.assetId,role}
      }
      const clone=role!=='image_reference'
      if(clone&&!p.file){
        if(caps.cloneLookup&&!p.action){
          const old=await send({action:'asset',requestId,role})
          if(old.assetId)return done(old)
          need(old.role===role&&old.status==='needs_input'&&!old.uploadUrl&&!old.uploadId)
        }
        return {requestId,role,status:'needs_input',
          nextStep:'请指定 Inbox 中的'+titles[role]+'文件名，或使用本连接已登记的素材号。未上传。'}
      }
      const checked=clone?(await media()).inspect(p.file,role):undefined
      const a=await send({action:'asset',requestId,role,...(clone&&{direct:true})})
      if(a.assetId)return done(a)
      need(a.role===role&&typeof a.uploadId==='string'&&/^[A-Za-z0-9_-]{43}$/.test(a.uploadId)&&fresh(a.expiresAt),'UPLOAD_EXPIRED')
      if(!clone){
        const uploadUrl=origin+'/portal/#media-upload='+a.uploadId
        need(a.uploadUrl===uploadUrl)
        if(!p.file)return {requestId,role,uploadUrl,expiresAt:a.expiresAt,
          nextStep:titles[role]+'，请本人网页选材。完成后沿用原申请号读取。\n'+info('image')}
      }
      const source=checked??(await media()).inspect(p.file,role)
      const uploadId=a.uploadId,end=Math.min(expires,Date.parse(a.expiresAt),Date.now()+300000)
      const details=await send({action:'info',uploadId},end)
      if(details.assetId)return done(details)
      need(details.role===role&&fresh(details.expiresAt)&&int(details.maxBytes,source.bytes),'UPLOAD_EXPIRED')
      if(state.storage!==undefined||details.storage!==undefined){
        need(details.storage?.mode==='direct'&&typeof details.upload==='function','MEDIA_UNAVAILABLE')
        const until=Math.min(end,Date.parse(details.expiresAt))
        const data=Buffer.alloc(source.bytes)
        for(let offset=0;offset<source.bytes;offset+=block){
          need(!signal?.aborted,'CLOSED')
          need(Date.now()<until,'UPLOAD_EXPIRED')
          source.part(offset,Math.min(block,source.bytes-offset)).copy(data,offset)
        }
        need(createHash('sha256').update(data).digest('hex')===source.sha256,'MEDIA_FORMAT')
        return done(await details.upload(source.mime,data))
      }
      const hash=createHash('sha256')
      for(let offset=0;offset<source.bytes;){
        need(Date.now()<end,'UPLOAD_EXPIRED')
        const bytes=source.part(offset,Math.min(block,source.bytes-offset))
        hash.update(bytes)
        const body={action:'chunk',uploadId,offset,base64:bytes.toString('base64')}
        let part
        try{part=await send(body,end)}
        catch(e){
          // 仅断线的当前分片可按同一偏移原样续传一次。登记不重发。
          if(e.code!=='NETWORK'||signal?.aborted||Date.now()>=end)throw e
          part=await send(body,end)
        }
        offset+=bytes.length
        need(part.received===offset,'MEDIA_UPLOAD_UNKNOWN')
      }
      need(hash.digest('hex')===source.sha256,'MEDIA_FORMAT')
      need(Date.now()<end,'UPLOAD_EXPIRED')
      try{
        return done(await send({action:'commit',uploadId,bytes:source.bytes,mime:source.mime,sha256:source.sha256,requestId:randomUUID()},end))
      }catch(e){
        if(['AGREEMENT_REQUIRED','PERMISSION','FORBIDDEN','AUTH_REQUIRED','CLOSED'].includes(e.code))throw e
        throw Error('MEDIA_UPLOAD_UNKNOWN')
      }
    }
    const record=click?.record
    const canRevoke=chat||uuid(state.generation?.revision)
    if(click)need(record?.step==='revoke'&&canRevoke,'APPROVAL_MISMATCH')
    if(name==='achoo_media_revoke'||record?.step==='revoke'){
      if(click?.action==='dismiss')return output({dismissed:true},'未更改授权。')
      if(record){
        need(click.action==='confirm','APPROVAL_MISMATCH')
        const r=await send({action:'revoke',assetId:record.assetId,requestId:record.requestId},click.until)
        need(r.revoked===true)
        return output({revoked:true,assetId:record.assetId},'已撤销指定素材的授权。')
      }
      const fallback='请本人在原连接的网页撤权。'
      if(!canRevoke||!interactive)return output({nextStep:fallback},fallback)
      const orderId='media:revoke:'+p.assetId
      return cards.issue({kind:'settings',title:'请本人确认撤权',text:'撤销素材 '+p.assetId+' 的授权。停止新增使用，无法收回已下载的副本。',
        buttons:[['confirm','撤销此素材授权'],['dismiss','保留授权']],record:{orderId,media:true,step:'revoke',...p},
        value:{assetId:p.assetId,nextStep:'等待本人操作，不代点。'}},state)
    }
    if(name==='achoo_media_delivery'){
      const {orderId}=p
      const raw=await send({action:'status',orderId},expires)
      const q=quote(raw,p,true)
      const row=q.orders.find(o=>o.orderId===orderId)
      need(row.status==='completed'&&row.delivery,'NOT_DELIVERED')
      if(row.retention?.available===false)return {orderId,units:row.units,status:row.status,nextStep:row.retention.text}
      const delivery=raw.orders.find(o=>o.orderId===orderId).delivery
      let body
      if(delivery.storage!==undefined){
        need(delivery.storage?.mode==='direct'&&typeof delivery.read==='function','DELIVERY_INVALID')
        body=[await delivery.read()]
        need(!signal?.aborted,'CLOSED')
      }else body=pieces(send,orderId,row.delivery)
      const receipt=await (await media()).saveDelivery(orderId,row.delivery,body)
      return {orderId,mime:row.delivery.mime,...receipt,notice:info(q.workflowId==='video.clone'?'clone':'image')}
    }
    if(name==='achoo_media_status'||name==='achoo_media_cancel'){
      const action=name==='achoo_media_cancel'?'cancel':'status'
      return quote(await send({action,...p}),p,true)
    }
    need(name==='achoo_image'||name==='achoo_clone','INVALID_INPUT')
    const cap=await readCaps(),clone=name==='achoo_clone'
    need(cap.continuous,'UPDATE_REQUIRED')
    need(p.capabilityVersion===cap.version,'VERSION_CHANGED')
    need(clone?cap.features.clonePerson:p.references?.length?cap.features.imageEdit:cap.features.imageText,'MEDIA_UNAVAILABLE')
    need(!conflicting(clone?p.description??'':p.prompt,clone),'MEDIA_PURPOSE')
    const journal=await loadJournal(true)
    if(!clone&&!journal.known(connectionId,p.requestId,p)){
      const short=await budget(c,state.generation,p.count??1,p.requestId)
      if(short)return short
      need(!signal?.aborted,'CLOSED')
    }
    if(!journal.claim(connectionId,p.requestId,p)){
      const value=quote(await send({action:'status',requestId:p.requestId}),{},true)
      return {...value,requestId:p.requestId,recovered:true}
    }
    let raw
    try{raw=await send({action:clone?'clone':'image',...p})}
    catch(e){
      if(['QUOTA_EXCEEDED','DAILY_LIMIT','AGREEMENT_REQUIRED','UPDATE_REQUIRED','VERSION_CHANGED','INSUFFICIENT_BALANCE'].includes(e.code))
        journal.rejected(connectionId,[p.requestId])
      if(['NETWORK','TIMEOUT'].includes(e.code??e.message))throw Error('ORDER_UNKNOWN')
      throw e
    }
    const value=quote(raw,{})
    checkJob(p,value,clone)
    return {...value,requestId:p.requestId}
  }
  return {tools,run,reset,sync}
}
