import {createHash,randomUUID} from 'node:crypto'
import {accepts,credits,digest,isObject,mediaCatalog,reporting,research,roles,terms,uuid} from './runtime-tools.mjs'

const block=786432,second=1000,day=86400000
const prices={'1:1':[1328,1328],'3:4':[1104,1472],'4:3':[1472,1104],'9:16':[928,1664],'16:9':[1664,928]}
const titles={image_reference:'生图参考图',clone_source:'克隆原片、画面与原声',clone_person:'替换人物肖像'}
const info=k=>research[k]+(k==='clone'?'\n'+terms:'')+'\n'+reporting
const labels={image:'生图',clone:'视频克隆'}
const stages={needs_confirmation:'待本人确认',queued:'已排队',waiting_for_card:'等待显卡',running:'制作中',
  cancelling:'撤单处理中',cancelled:'已撤单',completed:'已交付',failed:'失败',delivery_pending:'交付中',
  needs_reconciliation:'待核实',rejected:'未受理'}
const modes={manual:'手动',auto:'自动',today:'今日跳过'}
const int=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max
const fresh=x=>typeof x==='string'&&Date.parse(x)>Date.now()
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const midnight=()=> (Math.floor((Date.now()+28800000)/day)+1)*day-28800000
const time=x=>new Date(x+28800000).toISOString().replace('T',' ').slice(0,19)+'（北京时间）'
function need(ok,code='UNAVAILABLE'){if(!ok)throw Error(code)}
const notice=(value,text='请查看原单，以实际回执为准。',title='Achoo Engine')=>({kind:'notice',title,text,value})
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
  return {version:x.version,features:f,maxChunk:block}
}

function settings(x,k,expires){
  need(isObject(x)&&x.capability===k&&Object.hasOwn(modes,x.mode),'SETTINGS_UNAVAILABLE')
  const {capability,mode,cap,spent,until,revision}=x
  need(int(spent)&&(uuid(revision)||revision===null)&&(mode==='auto'?int(cap,1,1000000)&&spent<=cap:cap===0)&&
    (mode==='manual'?until===null&&spent===0:uuid(revision)&&fresh(until)&&Date.parse(until)<=Math.min(midnight(),expires)),'SETTINGS_UNAVAILABLE')
  return {capability,mode,cap,spent,until,revision}
}

function quote(x,key,origin,web=false,history=false){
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
    // 与服务端 cloneSummary 和 usage 逐字核对。仅按本地已核规格拼卡，不信任自由文字。
    const prefix='单主角换人 · 保留原声 · '+durationMs/second+' 秒 · '+width+' × '+height+' · '+shotCount+' 镜'+
      (shotCount>5?'，预计耗时较长':'')+' · '
    const local='自有工厂逐镜制作并核图，不外发'
    const codex='本单使用单独授权的 Codex 逐镜关键帧，不再外发'
    const previous=prefix+'Powered by Viggle Remake · MiniMax H3 · 本次仅用单独核准的逐镜关键帧，自有工厂制作，不再外发'
    legacy=history&&summary===previous
    const current=prefix+credits+' · '
    expected=legacy?previous:current+(summary===current+codex?codex:local)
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
    const {orderId,status,units,delivery}=item
    need(uuid(orderId)&&!orders.some(o=>o.orderId===orderId)&&typeof status==='string'&&Object.hasOwn(stages,status)&&units===price,'MEDIA_QUOTE')
    const row={orderId,status,units}
    if(status==='needs_confirmation'){
      waiting+=units
      if(!legacy&&web&&fresh(expiresAt)&&item.approvalUrl===origin+'/portal/#media-order='+orderId)row.approvalUrl=item.approvalUrl
    }
    if(delivery&&status==='completed'){
      need(delivery.mime===(clone?'video/mp4':'image/png')&&int(delivery.bytes,1,2**31)&&digest(delivery.sha256),'DELIVERY_INVALID')
      row.delivery={mime:delivery.mime,bytes:delivery.bytes,sha256:delivery.sha256}
    }
    orders.push(row)
    lines.push('第 '+orders.length+' 笔 · '+orderId.slice(-8)+' · '+stages[status]+' · '+units+' 点')
  }
  need(totalUnits===orders.length*price&&(!key.batchId||key.batchId===batchId)&&
    (!key.orderId||orders.some(o=>o.orderId===key.orderId)))
  need(typeof expiresAt==='string'&&Number.isFinite(Date.parse(expiresAt))&&new Date(expiresAt).toISOString()===expiresAt,'MEDIA_QUOTE')
  if(!legacy&&waiting)need(waiting===x.maxUnits&&digest(x.proof),'APPROVAL_MISMATCH')
  const value={batchId,workflowId,summary,spec,totalUnits,expiresAt,orders}
  const heading=legacy?'旧版原单 · '+expected.replace('Powered by Viggle Remake · MiniMax H3',credits):expected
  const text=[heading,description,'确认只覆盖本次报价，不代替素材、外发或用途授权。',
    ...lines,'总计 '+totalUnits+' 测试点，待确认上限 '+waiting+' 点。'+(waiting&&fresh(expiresAt)?'有效至 '+time(Date.parse(expiresAt)):''),reporting].join('\n')
  return {value,text,waiting,legacy,proof:x.proof,maxUnits:x.maxUnits}
}
function checkJob(p,q,clone){
  const spec=q.spec
  if(clone)need(q.workflowId==='video.clone','ORDER_UNKNOWN')
  else need(q.workflowId!=='video.clone'&&spec.count===(p.count??1)&&spec.aspect===(p.aspect??'1:1')&&
    spec.referenceCount===(p.references?.length??0),'ORDER_UNKNOWN')
}
function checkFeature(f,v){
  if(v.workflowId==='video.clone')return f.clonePerson
  return v.workflowId==='image.edit'?f.imageEdit:f.imageText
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

export function createMediaFlow(){
  let discovered
  const used=new Set()
  const reset=()=>{discovered=undefined;used.clear()}
  function sync(connectionId){if(discovered&&discovered.connectionId!==connectionId)reset()}
  function tools(){return mediaCatalog(discovered?.features)}
  async function run({c,state,chat,media,origin,cards,signal,interactive,name,p,click}){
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
    const page=data=>interactive?cards.issue(data,state):data.value
    const output=(v,msg,heading)=>page(notice(v,msg,heading))
    const until=(...limits)=>Math.min(expires,Date.now()+300000,...limits)
    const fallback='请本人在原连接的网页操作。模型不能代为同意。'
    if(click?.action==='dismiss')return output({dismissed:true},'未更改授权或提交制作。')
    if(name==='achoo_media_capabilities'){
      const cap=await readCaps()
      const sections=[]
      if(active(cap.features,'image'))sections.push(research.image+'每张合格图 1 测试点。')
      if(active(cap.features,'clone'))sections.push(research.clone+'按原片每 10 秒 1 测试点，不足按一段。',terms)
      const result={...cap,tools:tools().map(t=>t.name)}
      if(!sections.length)return {...result,notice:'当前未开放新制作。\n'+reporting,nextStep:'可核对原单，不得改用其他方案。'}
      return {...result,notice:['面向全体有效成员，无需另行申请。请以当前连接的权限和可用能力为准。',...sections,reporting].join('\n'),
        nextStep:'按返回的工具与版本核对。先说明限制、举报方式和本单处理方式。'+
          (cap.features.clonePerson?'克隆须先提供完整许可和署名文件，核实本人已接受条款。普通素材由自有工厂处理。':'')+
          '用途不明或不能满足指定方式时停止。自动和今日跳过不授权外发。'}
    }
    const record=click?.record
    if(click)need(record?.media&&chat,'APPROVAL_MISMATCH')
    // 消费文字卡只允许使用此前的同一快照。跨 CLI 进程再由服务端核验原版本与请求号。
    function seal(until,fields){
      return sha(['achoo.media.view.v1',connectionId,grant?.revision,expires,until,...fields])
    }
    function claim(view,expected,deadline){
      need(chat&&digest(view)&&view===expected&&int(deadline,Date.now()+1,until())&&!used.has(view),'APPROVAL_MISMATCH')
      if(used.size>=128)used.delete(used.values().next().value)
      used.add(view)
    }
    function prompt(key,value,title,text,buttons,stored,end,kind='quote'){
      cards.forget(key)
      if(!interactive)return {...value,chatCard:{text,options:buttons.map(row=>row[1])},
        snapshotId:stored.snapshotId,validUntil:end}
      const visible={...value,nextStep:'已提交 MCP 交互卡。等待本人点击，不代点、不另造卡。无法交互时只重查聊天卡。'}
      return page({kind,title,text,buttons,record:{orderId:key,media:true,...stored},until:end,value:visible})
    }
    if(name==='achoo_media_asset'||record?.step==='upload'){
      const {role,requestId}=record??p
      const caps=await readCaps()
      need(caps.features[roles[role]],'MEDIA_UNAVAILABLE')
      const done=x=>{
        need(x.role===role&&uuid(x.assetId))
        return output({assetId:x.assetId,role},titles[role]+'已登记。请通过原申请号读取该素材编号。','素材登记完成')
      }
      if(record){
        const {source,uploadId,version}=record,end=click.until
        need(click.action==='confirm'&&version===caps.version,'VERSION_CHANGED')
        const info=await send({action:'info',uploadId},end)
        if(info.assetId)return done(info)
        need(info.role===role&&fresh(info.expiresAt)&&Date.parse(info.expiresAt)>=end&&int(info.maxBytes,source.bytes),'UPLOAD_EXPIRED')
        const hash=createHash('sha256')
        for(let offset=0;offset<source.bytes;){
          need(Date.now()<end,'UPLOAD_EXPIRED')
          const bytes=source.part(offset,Math.min(block,source.bytes-offset))
          hash.update(bytes)
          const body={action:'chunk',uploadId,offset,base64:bytes.toString('base64')}
          let part
          try{part=await send(body,end)}
          catch(e){
            // 服务按上传号和偏移校对已落盘字节。仅断线的当前分片可原样续传一次，登记和签批绝不重发。
            if(e.code!=='NETWORK'||signal?.aborted||Date.now()>=end)throw e
            part=await send(body,end)
          }
          offset+=bytes.length
          need(part.received===offset,'MEDIA_UPLOAD_UNKNOWN')
        }
        need(hash.digest('hex')===source.sha256,'MEDIA_FORMAT')
        need(Date.now()<end,'UPLOAD_EXPIRED')
        const receipt=await send({action:'commit',uploadId,bytes:source.bytes,mime:source.mime,sha256:source.sha256,
          consent:'own-and-authorized',requestId:randomUUID()},end)
        return done(receipt)
      }
      const guidance=info(role==='image_reference'?'image':'clone')
      const key='media:upload:'+requestId
      cards.forget(key)
      const a=await send({action:'asset',requestId,role})
      if(a.assetId)return done(a)
      need(a.role===role&&typeof a.uploadId==='string'&&/^[A-Za-z0-9_-]{43}$/.test(a.uploadId)&&fresh(a.expiresAt),'UPLOAD_EXPIRED')
      const uploadUrl=origin+'/portal/#media-upload='+a.uploadId
      need(a.uploadUrl===uploadUrl)
      if(!interactive||!chat||!p.file){
        const text=titles[role]+' · '+fallback+' 选材前先核对用途和权利。登记不授权外发。完成后沿用原申请号读取。\n'+guidance
        return output({requestId,role,uploadUrl,expiresAt:a.expiresAt,nextStep:text},text,'本人网页选材')
      }
      const source=(await media()).inspect(p.file,role)
      const text=[titles[role]+' · '+source.name+' · '+source.bytes+' 字节','文件指纹前 12 位 '+source.sha256.slice(0,12),
        guidance,'本人拥有或已取得原件及本次用途所需的全部权利，含涉及的人像、声音、商品、商标与原片。',
        '本次仅授权自有工厂处理，不授权外发。登记不等于确认制作。无法点卡请改用本人网页选材。'].join('\n')
      return prompt(key,{requestId,role},'请本人核实素材权利',text,[['confirm','本人有权并同意登记'],['dismiss','取消']],
        {step:'upload',requestId,role,uploadId:a.uploadId,version:caps.version,source},until(Date.parse(a.expiresAt)))
    }
    if(name==='achoo_media_revoke'||record?.step==='revoke'){
      if(record){
        need(click.action==='confirm','APPROVAL_MISMATCH')
        const r=await send({action:'revoke',assetId:record.assetId,requestId:record.requestId},click.until)
        need(r.revoked===true)
        return output({revoked:true,assetId:record.assetId},'已撤销指定素材的授权。')
      }
      if(!chat||!interactive)return output({nextStep:fallback},fallback)
      return prompt('media:revoke:'+p.assetId,{assetId:p.assetId},'请本人确认撤权',
        '撤销素材 '+p.assetId+' 的授权。停止新增使用，不替代撤单，也无法收回已下载的副本。',
        [['confirm','撤销此素材授权'],['dismiss','保留授权']],{step:'revoke',...p},until())
    }
    if(name==='achoo_media_delivery'){
      const {orderId}=p
      const q=quote(await send({action:'status',orderId}),p,origin)
      const row=q.value.orders.find(o=>o.orderId===orderId)
      need(row.status==='completed'&&row.delivery,'NOT_DELIVERED')
      const receipt=await (await media()).saveDelivery(orderId,row.delivery,pieces(send,orderId,row.delivery))
      return {orderId,mime:row.delivery.mime,...receipt,notice:info(q.value.workflowId==='video.clone'?'clone':'image')}
    }
    if(name==='achoo_media_preferences'||record?.step==='preferences'){
      const capability=record?.capability??p.capability,key='media:settings:'+capability
      cards.forget(key)
      const cap=await readCaps()
      need(active(cap.features,capability),'MEDIA_UNAVAILABLE')
      const x=settings(await send({action:'settings',capability}),capability,expires)
      const {revision,...view}=x
      const text=[labels[capability]+' · '+modes[x.mode]+' · 已用 '+x.spent+' 点'+(x.mode==='auto'?' / 限额 '+x.cap+' 点':''),
        info(capability),'仅当前连接的'+labels[capability]+'。手动逐笔确认。自动从首笔起在限额内受理明确新作，返工、超限或拿不准仍问。',
        '今日跳过含首单及返工，不另设自动上限，仍受余额和权限限制。自动和今日跳过最迟至 '+time(Math.min(expires,midnight()))+'。两种模式都不替代用途、素材和外发授权。',
        ...(x.until?['当前有效至 '+time(Date.parse(x.until))]:[])].join('\n')
      if(!chat){
        need(!p.mode,'PERMISSION')
        return output({...view,notice:info(capability),nextStep:fallback,...(state.preferencesUrl===origin+'/portal/#local='+connectionId&&{preferencesUrl:state.preferencesUrl})},text+'\n'+fallback)
      }
      const deadline=click?.until??p.validUntil??until(midnight(),x.until?Date.parse(x.until):expires)
      const snapshotId=seal(deadline,[cap.version,x])
      if(record||p.mode){
        const mode=record?({manual:'manual',custom:'auto',skip:'today'})[click.action]:p.mode
        const cap=record?(mode==='auto'?Number(click.amount):0):p.cap
        need(Object.hasOwn(modes,mode)&&deadline<=midnight()&&(mode==='auto'?int(cap,1,1000000):cap===0),'APPROVAL_MISMATCH')
        claim(record?.snapshotId??p.snapshotId,snapshotId,deadline)
        const r=await send({action:'preference',capability,mode,cap,revision,requestId:p.requestId??randomUUID()},deadline)
        const after=settings(r,capability,expires)
        need(after.mode===mode&&after.cap===cap&&uuid(after.revision)&&after.revision!==revision,'SETTINGS_UNKNOWN')
        const {revision:updated,...next}=after
        return output(next,labels[capability]+'已设为'+modes[mode]+(cap?' · '+cap+' 点':'')+(after.until?'，有效至 '+time(Date.parse(after.until)):''),'设置已保存')
      }
      return prompt(key,view,labels[capability]+'确认设置',text,[['manual','手动'],['custom','自动，设定上限并启用'],['skip','今日跳过'],['dismiss','保留原设置']],
        {step:'preferences',capability,snapshotId},deadline,'settings')
    }
    if(name==='achoo_media_status'||name==='achoo_media_cancel'){
      const cancel=name==='achoo_media_cancel'
      const q=quote(await send({action:cancel?'cancel':'status',...p}),p,origin,!chat,true)
      if(cancel)cards.forget('media:review:'+q.value.batchId)
      if(q.legacy)return {...q.value,text:q.text,nextStep:'旧版报价只查原单，不沿用旧报价签批或重新提交。'}
      return {...q.value,text:q.text,...(q.waiting&&{nextStep:chat?'用本批次号查当前报价，等待本人确认。':fallback})}
    }
    const cap=await readCaps(),job=name==='achoo_image'||name==='achoo_clone'
    let q
    if(job){
      const clone=name==='achoo_clone'
      need(p.capabilityVersion===cap.version,'VERSION_CHANGED')
      const f=cap.features
      need(clone?f.clonePerson:
        p.references?.length?f.imageEdit:f.imageText,'MEDIA_UNAVAILABLE')
      need(!conflicting(clone?p.description??'':p.prompt,clone),'MEDIA_PURPOSE')
      const raw=await send({action:clone?'clone':'image',...p})
      q=quote(raw,{},origin,!chat)
      checkJob(p,q.value,clone)
    }else{
      need(name==='achoo_media_review'||record?.step==='approve','INVALID_INPUT')
      const batchId=record?.batchId??p.batchId
      q=quote(await send({action:'status',batchId}),{batchId},origin,!chat)
    }
    const {value,text,waiting,proof,maxUnits}=q,{batchId,expiresAt}=value
    const key='media:review:'+batchId
    cards.forget(key)
    const approving=!!record||p.action==='approve'
    if(!waiting||!chat||!fresh(expiresAt)||!checkFeature(cap.features,value)){
      need(!approving,'APPROVAL_MISMATCH')
      const message=!waiting?'请按原单跟进。':!chat?fallback:'请重新核实原单和当前能力，勿重复提交。'
      return output({...value,text,nextStep:message},text+'\n'+message,'核对原单')
    }
    const deadline=click?.until??p.validUntil??until(Date.parse(expiresAt))
    const snapshotId=seal(deadline,[cap.version,value,proof,maxUnits])
    if(approving){
      need((!record||click.action==='confirm')&&deadline<=Date.parse(expiresAt),'APPROVAL_MISMATCH')
      claim(record?.snapshotId??p.snapshotId,snapshotId,deadline)
      const raw=await send({action:'approve',batchId,orderId:'',proof,maxUnits,requestId:p.requestId??randomUUID()},deadline)
      const result=quote(raw,{batchId},origin)
      need(result.value.workflowId===value.workflowId&&result.value.summary===value.summary&&result.value.totalUnits===value.totalUnits&&
        JSON.stringify(value.spec)===JSON.stringify(result.value.spec)&&
        value.orders.every((o,i)=>o.orderId===result.value.orders[i]?.orderId),'REVIEW_UNKNOWN')
      return output({...result.value,text:result.text},result.text,'原单回执')
    }
    return prompt(key,value,value.workflowId==='video.clone'?'核对换人与关键帧方式':'核对本批待确认订单',text,
      [['confirm','本人确认以上待批订单，最多 '+maxUnits+' 点'],['dismiss','暂不确认']],
      {step:'approve',batchId,snapshotId},deadline)
  }
  return {tools,run,reset,sync}
}
