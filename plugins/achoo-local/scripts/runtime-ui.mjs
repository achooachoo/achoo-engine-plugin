import {createHash} from 'node:crypto'
import {privateText,runtimeVersion} from './runtime-tools.mjs'

const mimeType='text/html;profile=mcp-app'
const uri='ui://achoo-local/receipt-v1.html'
export const resource={uri,mimeType,name:'Achoo Engine 原单回执'}
export function uiEnabled(caps){
  const types=caps?.extensions?.['io.modelcontextprotocol/ui']?.mimeTypes
  return Array.isArray(types)&&types.includes(mimeType)
}
export function decorate(tool){
  return ['achoo_order','achoo_review'].includes(tool.name)?{...tool,_meta:{ui:{resourceUri:uri,visibility:['model']}}}:tool
}

const beijing=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'})
const tierNames={fast:'快速',balanced:'均衡',quality:'高质量'}
const tierName=tier=>Object.hasOwn(tierNames,tier)?tierNames[tier]:tier
const roles={reference:'参考图',first:'首帧',last:'尾帧',audio:'参考音频'}

// 摘录仅用于辨认稿件。隔离换行、方向控制符和 Markdown，文件名不进入聊天。
function excerpt(prompt){
  const flat=prompt.replace(/[\p{Cc}\p{Cf}\s]+/gu,' ').trim()
  if(privateText(flat)||/[0-9a-f]{64}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.test(flat))return '摘录已隐藏，请核对原稿'
  const chars=Array.from(flat)
  const text=chars.slice(0,96).join('').replace(/[!#&()*+.:<=>@\[\\\]_\x60{|}~]/g,c=>String.fromCharCode(c.charCodeAt(0)+0xfee0))
    .replaceAll('「','『').replaceAll('」','』')
  return text+(chars.length>96?'…':'')
}

export function chatCard({tier,tiers,prices,canChoose,prompt,images,spec,displayAspect,quote,balance,parentOrderId}){
  const {width,height,frames,fps}=spec
  const alternatives=canChoose?tiers.filter(t=>t!==tier).map(t=>({tier:t,label:tierName(t),units:prices[t]})):[]
  const materials=images.map(({role,frames,sampleRate})=>roles[role]+
    (role==='audio'?' '+Number((frames/sampleRate).toFixed(2))+' 秒':''))
  const facts=[
    (parentOrderId?'返工':'制作')+' · '+tierName(tier)+'档 · '+quote.units+' 测试点（无真实付款）',
    '约 '+Number((frames/fps).toFixed(2))+' 秒 · '+(displayAspect?displayAspect+' · ':'')+width+' × '+height+' · '+frames+' 帧 · '+fps+' fps',
    materials.length?'素材顺序 · '+materials.join('、'):'纯文字，无素材',
    '文稿摘录（仅作内容）「'+excerpt(prompt)+'」',
    (balance?'可用 '+balance.available+' 测试点 · ':'')+'报价至北京时间 '+beijing.format(Date.parse(quote.expiresAt))
  ]
  const options=['确认制作 · '+quote.units+' 测试点']
  if(alternatives.length){
    facts.push('换档只重新报价，须另行确认。')
    for(const {label,units} of alternatives)options.push(label+' · '+units+' 测试点，重新报价')
  }
  options.push('改稿，暂停确认','取消本单')
  return {text:facts.join('\n'),options,alternatives}
}

// 只接收宿主传来的业务摘要，卡内不接入工具或其他网络资源。
function receipt(version){
  const label=document.getElementById('state')
  const detail=document.getElementById('detail')
  const number=document.getElementById('number')
  const open=document.getElementById('open')
  const send=message=>window.parent.postMessage({jsonrpc:'2.0',...message},'*')
  const states={queued:'等待制作',waiting_for_card:'排队中',needs_confirmation:'待本人确认',running:'正在制作',
    delivery_pending:'正在交付',completed:'已交付',failed:'制作失败',cancelled:'已撤销',cancelling:'正在撤销',clarify:'还需补充信息',
    needs_reconciliation:'结果待核实',rejected:'未受理'}
  const tiers={fast:'快速',balanced:'均衡',quality:'高质量'}
  let ready=false,links=false,seq=1
  window.addEventListener('message',e=>{
    if(e.source!==window.parent||e.data?.jsonrpc!=='2.0')return
    const {id,method,params,result}=e.data
    if(!ready){
      if(id!==1||!result?.hostCapabilities)return
      ready=true
      links=!!result.hostCapabilities.openLinks
      send({method:'ui/notifications/initialized'})
      return
    }
    if(method==='ui/resource-teardown'&&id!==undefined){send({id,result:{}});return}
    if(method!=='ui/notifications/tool-result')return
    open.hidden=true
    open.onclick=null
    label.textContent='请在对话中核对原单'
    number.textContent=detail.textContent=''
    let r=params?.structuredContent
    if(!r){try{r=JSON.parse(params.content[0].text)}catch{return}}
    if(!r||!Object.hasOwn(states,r.status)||typeof r.orderId!=='string'||
       !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.orderId))return
    label.textContent=r.confirmation==='cancelled'?'本人未确认':states[r.status]
    if(r.status==='needs_confirmation'&&r.chatCard){
      const {text,options}=r.chatCard
      if(typeof text!=='string'||!Array.isArray(options)||!options.every(x=>typeof x==='string'))return
      detail.textContent=text
      number.textContent='请在聊天中选择或回复编号\n'+options.map((x,i)=>(i+1)+'. '+x).join('\n')
      return
    }
    const facts=[]
    if(Object.hasOwn(tiers,r.tier))facts.push(tiers[r.tier])
    if(r.spec?.fps>0&&Number.isSafeInteger(r.spec.frames)&&Number.isSafeInteger(r.spec.fps))
      facts.push((r.spec.frames/r.spec.fps).toFixed(2)+' 秒')
    if(Number.isSafeInteger(r.quote?.units)&&r.quote.realPayment===false)facts.push('报价 '+r.quote.units+' 测试点')
    detail.textContent=facts.join(' · ')
    const url='https://engine.achooachoo.ai/portal/#review='+r.orderId
    if(links&&r.status==='needs_confirmation'&&r.confirmation==='unavailable'&&r.approvalUrl===url){
      open.hidden=false
      open.onclick=()=>send({id:++seq,method:'ui/open-link',params:{url}})
    }
  })
  send({id:seq,method:'ui/initialize',params:{protocolVersion:'2026-01-26',
    appInfo:{name:'achoo-local',version},appCapabilities:{availableDisplayModes:['inline']}}})
}

export function receiptPage(){
  const script=('('+receipt.toString()+')('+JSON.stringify(runtimeVersion)+')').replaceAll('\r\n','\n')
  const hash=createHash('sha256').update(script).digest('base64')
  const text='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'; style-src \'unsafe-inline\'; script-src \'sha256-'+hash+'\'">'+
    '<title>Achoo Engine 原单回执</title><style>html{color-scheme:light dark}body{margin:0;font:14px/1.55 system-ui,sans-serif}'+
    'main{padding:16px 18px;border:1px solid #728a8a55;border-radius:14px;background:#16806b0a}'+
    'small{opacity:.76;overflow-wrap:anywhere}strong{font-size:19px;display:block;margin:3px 0}'+
    'button{border:0;background:#006c59;color:white;padding:8px 12px;border-radius:8px;font:inherit;margin-top:8px;cursor:pointer}'+
    '#detail,#number{white-space:pre-line;overflow-wrap:anywhere}#number:not(:empty){display:block;margin-top:8px;font-size:14px;opacity:1}</style><main aria-live="polite"><small>Achoo Engine</small>'+
    '<strong id="state">等待原单回执</strong><div id="detail"></div><small id="number"></small>'+
    '<button id="open" hidden>前往 Engine 核对原单</button></main><script>'+script+'</script></html>'
  return {uri,mimeType,text,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}}
}

export const mediaResource={uri:'ui://achoo-local/cards-210.html',mimeType,name:'生图与克隆交互卡'}
export const cardResource={uri:'ui://achoo-local/cards-204.html',mimeType,name:'Achoo Engine 交互卡'}

// 按宿主握手选择卡内回调或只读聊天卡。票据留在按钮闭包内，只发给握手来源。
function cardView(version){
  const get=id=>document.getElementById(id)
  const title=get('title'),detail=get('detail'),actions=get('actions'),hint=get('hint'),clock=get('clock')
  const names=['confirm','choose','edit','cancel','cancelConfirm','back','preferences','refresh','native','dismiss','status',
    'auto','skip','manual','ten','custom','all','save','balanced','fast','quality']
  const states={queued:'排队中',waiting_for_card:'等待显卡',needs_confirmation:'待本人确认',running:'正在制作',
    delivery_pending:'正在交付',completed:'已交付',failed:'制作失败',cancelled:'已撤单',cancelling:'正在撤单',
    clarify:'还需补充信息',needs_reconciliation:'结果待核实',rejected:'未受理'}
  let peer,caps,phase='init',seq=1,pending,timer,buttons=[]
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
  const send=m=>{
    const target=peer&&peer!=='null'?peer:'*'
    if(target==='*'&&m.method!=='ui/initialize'&&!m.method?.startsWith('ui/notifications/'))return
    window.parent.postMessage({jsonrpc:'2.0',...m},target)
  }
  const resize=()=>{
    if(peer&&phase!=='closed')send({method:'ui/notifications/size-changed',
      params:{height:Math.ceil(document.body.getBoundingClientRect().height)}})
  }
  const theme=context=>{
    if(['dark','light'].includes(context?.theme))document.documentElement.style.colorScheme=context.theme
  }
  const reset=()=>{
    clearTimeout(timer)
    for(const b of buttons){b.disabled=true;b.onclick=null;b.oninput=null}
    buttons=[]
    actions.replaceChildren()
    hint.textContent=clock.textContent=''
    phase='done'
  }
  const stop=(text='未收到可核实的回执。请在聊天中核对原单或设置，不要重复点击。')=>{
    reset()
    title.textContent='需要核对'
    detail.textContent=text
    resize()
  }
  const expired=()=>stop('这张卡已过期。请重新核对原单或设置。')
  function chat(heading,text,options,deadline){
    if(!Number.isFinite(deadline)||deadline<=Date.now())return expired()
    if(!Array.isArray(options)||!options.length||
      [heading,text,...options].some(s=>typeof s!=='string'||!s.trim()||/[a-f0-9]{64}/i.test(s)))return stop()
    title.textContent=heading
    detail.textContent=text
    hint.textContent='请在聊天中选择或回复编号\n'+options.map((label,i)=>(i+1)+'. '+label).join('\n')
    timer=setTimeout(expired,deadline-Date.now())
    resize()
  }
  function click(button,ticket,deadline,input){
    if(phase!=='ready'||button.disabled||!buttons.includes(button))return
    if(Date.now()>=deadline)return expired()
    if(input&&!/^(?:[1-9][0-9]{0,5}|1000000)$/.test(input.value)){
      hint.textContent='请输入 1 到 1000000 之间的整数。'
      input.setAttribute('aria-invalid','true')
      input.focus()
      return resize()
    }
    phase='sending'
    clearTimeout(timer)
    for(const b of buttons)b.disabled=true
    clock.textContent=''
    hint.textContent='正在核对回执…'
    resize()
    pending=++seq
    timer=setTimeout(()=>stop(),button.dataset?.upload==='yes'?300000:120000)
    send({id:pending,method:'tools/call',params:{name:'achoo_card',arguments:input?{ticket,amount:input.value}:{ticket}}})
  }
  function render(result,changed){
    reset()
    if(!result||result.isError)return stop()
    const card=result._meta?.achoo
    let data=result.structuredContent
    if(!data&&result.content?.[0]?.type==='text')try{data=JSON.parse(result.content[0].text)}catch{}
    const uncertain=data?.confirmation||data?.recovered||data?.ok===false
    const typed=!changed&&!uncertain&&data?.chatCard
    if(!card&&typed){
      if(data.status==='needs_confirmation')return chat(states.needs_confirmation,typed.text,typed.options,
        Date.parse(data.quote?.expiresAt))
      if(data.preference)return chat('个人设置',typed.text,typed.options,data.validUntil)
    }
    const status=typeof data?.status==='string'&&Object.hasOwn(states,data.status)&&states[data.status]
    if(!card&&!status)return stop()
    const receipt=()=>{
      if(changed&&object(caps.updateModelContext)&&status&&data.status!=='needs_confirmation')
        send({id:++seq,method:'ui/update-model-context',params:{content:[
          {type:'text',text:'Achoo Engine 原单状态为「'+status+'」。仅同步状态。'}]}})
      resize()
    }
    if(!card){
      const tiers={fast:'快速',balanced:'均衡',quality:'高质量'}
      const {tier,spec,quote}=data,facts=[]
      if(typeof tier==='string'&&Object.hasOwn(tiers,tier))facts.push(tiers[tier]+'档')
      if([spec?.frames,spec?.fps].every(n=>Number.isSafeInteger(n)&&n>0))
        facts.push('约 '+Number((spec.frames/spec.fps).toFixed(2))+' 秒')
      if(quote?.realPayment===false&&Number.isSafeInteger(quote.units)&&quote.units>=0)
        facts.push(quote.units+' 测试点')
      title.textContent=status
      detail.textContent=facts.join(' · ')||'请在聊天中查看原单。'
      return receipt()
    }
    const list=card.actions
    if(!['quote','settings','notice'].includes(card.kind)||typeof card.title!=='string'||!card.title.trim()||
      typeof card.text!=='string'||!Array.isArray(list)||list.some(a=>!names.includes(a?.action)||
        typeof a.label!=='string'||!a.label.trim()||typeof a.ticket!=='string'||!/^[a-f0-9]{64}$/.test(a.ticket))||
      new Set(list.map(a=>a.ticket)).size!==list.length||
      list.filter(a=>a.action==='custom').length>(card.kind==='settings'?1:0)||
      [card.title,card.text,...list.map(a=>a.label)].some(s=>/[0-9a-f]{64}/i.test(s)))return stop()
    title.textContent=card.title
    detail.className=card.kind
    detail.textContent=card.text
    if(!list.length)return receipt()
    if(uncertain||data?.status&&data.status!=='needs_confirmation')return stop()
    const deadline=typeof card.expiresAt==='string'&&Date.parse(card.expiresAt)
    if(!deadline||deadline<=Date.now())return expired()
    if(!object(caps.serverTools)){
      if(changed)return stop()
      if(card.privateOnly===true){
        hint.textContent='当前宿主无法回传点击。请本人在原素材网页核实权利或撤权，不能在聊天中代签。'
        return receipt()
      }
      return chat(card.title,typed?typed.text:card.text,typed?typed.options:list.map(a=>a.label),deadline)
    }
    phase='ready'
    // 防止双击第一步穿透到刚返回的换档报价或撤单确认。
    const unlock=changed?Date.now()+500:0
    let amount
    for(const {action,label,ticket} of list){
      const b=document.createElement('button')
      b.type='button'
      if(card.privateOnly===true&&b.dataset)b.dataset.upload='yes'
      b.className=action
      b.textContent=label
      if(action==='custom'){
        const row=document.createElement('div')
        row.className='amount'
        amount=document.createElement('input')
        amount.type='text'
        amount.inputMode='numeric'
        amount.autocomplete='off'
        amount.placeholder='输入自定点数'
        amount.setAttribute('aria-label','自定当日额度，单位为点')
        amount.setAttribute('aria-describedby','hint')
        amount.oninput=()=>{
          amount.setAttribute('aria-invalid','false')
          hint.textContent=''
        }
        row.append(amount,b)
        actions.append(row)
      }else actions.append(b)
      b.onclick=e=>{if(e.isTrusted)click(b,ticket,deadline,action==='custom'?amount:null)}
      buttons.push(b)
    }
    if(amount)buttons.push(amount)
    function tick(){
      const now=Date.now(),left=deadline-now
      if(left<=0)return expired()
      for(const b of buttons)b.disabled=now<unlock
      const sec=Math.ceil(left/1000)
      clock.textContent='卡片剩余 '+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')
      timer=setTimeout(tick,Math.min(left,now<unlock?unlock-now:1000))
    }
    tick()
    resize()
  }
  window.addEventListener('message',event=>{
    const m=event.data
    if(window.parent===window||event.source!==window.parent||m?.jsonrpc!=='2.0'||phase==='closed'||
      peer&&event.origin!==peer)return
    if(phase==='init'){
      if(m.id!==1||m.method||m.error||!object(m.result?.hostCapabilities))return
      if(event.origin!=='null'&&!/^[a-z][a-z0-9+.-]*:\/\/[^\s/?#@]+$/i.test(event.origin))
        return stop('无法核对宿主，请在聊天里继续。')
      peer=event.origin
      caps=peer==='null'?{}:m.result.hostCapabilities
      theme(m.result.hostContext)
      phase='loading'
      send({method:'ui/notifications/initialized',params:{}})
      resize()
    }else if(peer&&m.method==='ui/resource-teardown'&&m.id!==undefined){
      reset()
      phase='closed'
      send({id:m.id,result:{}})
    }else if(peer&&m.method==='ui/notifications/tool-cancelled'){
      stop('宿主已中止本次交互。请先核对原单或设置。')
    }else if(peer&&m.method==='ui/notifications/host-context-changed'){
      theme(m.params)
    }else if(phase==='loading'&&m.method==='ui/notifications/tool-result'){
      render(m.params,false)
    }else if(phase==='sending'&&m.id===pending&&!m.method){
      if(m.error)return stop()
      render(m.result,true)
    }
  })
  if(window.parent===window)return stop('请在聊天中查看这张卡。')
  if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(document.body)
  timer=setTimeout(()=>stop('卡片加载超时。请在聊天中核对状态。'),40000)
  send({id:seq,method:'ui/initialize',params:{protocolVersion:'2026-01-26',
    appInfo:{name:'achoo-local',version},appCapabilities:{availableDisplayModes:['inline']}}})
}

export function cardPage(){
  const script=('('+cardView.toString()+')('+JSON.stringify(runtimeVersion)+')').replaceAll('\r\n','\n')
  const hash=createHash('sha256').update(script).digest('base64')
  const text=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; script-src 'sha256-${hash}'">
<title>Achoo Engine</title>
<style>
:root{color-scheme:light dark;--ink:light-dark(#211e28,#f5f3fa);--sub:light-dark(#63606d,#c6c1ce);--line:light-dark(#e2dfe6,#484451);--pad:light-dark(#f6f5f8,#312d38);--red:light-dark(#a8242c,#ff989a);--accent:#ffc72c}
*{box-sizing:border-box}
body{margin:0;padding:1px;font:14px/1.6 "Segoe UI","Microsoft YaHei UI",system-ui,sans-serif;color:var(--ink);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
main{max-width:760px;margin:auto;padding:16px 18px;background:light-dark(#fff,#221f29);border:1px solid var(--line);border-radius:18px}
header,header span,#actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header{justify-content:space-between}
header span{font-size:15px;font-weight:650}
#clock,#hint{color:var(--sub);font-size:12px}
h1{font-size:19px;font-weight:650;line-height:1.45;margin:12px 0 6px}
p{margin:0;white-space:pre-wrap;max-height:19em;overflow:auto;unicode-bidi:plaintext;text-wrap:pretty}
p.quote::first-line{font-weight:600}
#actions:not(:empty){margin-top:15px}
#hint:not(:empty){margin-top:8px;white-space:pre-line;font-size:13px}
button{font:inherit;font-weight:550;padding:7px 12px;min-height:38px;max-width:100%;flex:1 1 auto;cursor:pointer;border-radius:10px;border:1px solid var(--line);background:transparent;color:inherit;overflow-wrap:anywhere}
button.choose,button.auto,button.skip,button.refresh,button.back,button.custom{background:var(--pad);border-color:transparent}
button.confirm,button.preferences,button.save{background:var(--accent);color:#1a1520;border-color:transparent;font-weight:650}
button{text-wrap:balance;word-break:keep-all}
button.confirm,button.ten,button.all,button.save{flex-basis:100%}
button.choose{flex-basis:46%;align-self:stretch}
section:has(.settings)+#actions button:is(.back,.refresh,.dismiss){flex:1 1 0;padding-inline:3px;font-size:13px}
.amount{display:flex;flex-basis:100%;gap:8px;flex-wrap:wrap;min-width:0}
.amount input{flex:3 1 120px;min-width:0;max-width:100%;border:1px solid var(--sub);border-radius:10px;background:transparent;color:inherit;font:inherit;padding:7px 10px}
.amount input[aria-invalid=true]{border-color:var(--red)}
button.cancel{color:var(--red)}
button.cancelConfirm{background:#b12733;border-color:transparent;color:#fff}
button:enabled:hover{box-shadow:inset 0 0 0 1px currentColor}
button:enabled:active{transform:translateY(1px)}
button:disabled{cursor:default;opacity:.52}
button:focus-visible,input:focus-visible{outline:3px solid light-dark(#1966ca,#89c3ff);outline-offset:2px}
section:has(.settings)+#actions button:is(.manual,.auto,.skip){flex:1 1 27%;min-height:44px;border-color:var(--line)}
section:has(.settings)+#actions button:is(.manual,.auto,.skip)+button.refresh{flex-basis:48%}
section:has(.settings)+#actions button.refresh+button.dismiss{flex-basis:44%}
p.settings{line-height:1.75;max-height:none}
section:has(.settings)+#actions button:is(.manual,.auto,.skip){background:var(--pad)}
p.settings::first-line{font-weight:650}
section:has(.settings)+#actions button.auto,section:has(.settings)+#actions button.skip{border-color:var(--line)}
@media(max-width:340px){section:has(.settings)+#actions button:is(.manual,.auto,.skip){flex-basis:100%}}
@media(max-width:430px){main{padding:13px}#actions{gap:6px}button{padding:8px 6px;font-size:13px}}
@media(pointer:coarse){button{min-height:44px}}
</style></head>
<body><main><header><span><svg aria-hidden="true" width="26" height="26" viewBox="0 0 40 40">
<rect width="40" height="40" rx="10" fill="#ffc72c"/>
<g stroke="#1a1520" stroke-width="2.8" fill="white"><circle cx="11" cy="20" r="6.5"/><circle cx="29" cy="20" r="6.5"/></g>
<g fill="#1a1520"><circle cx="12.5" cy="19" r="3"/><circle cx="30.5" cy="19" r="3"/></g>
</svg>Achoo Engine</span><small id="clock" aria-live="off"></small></header>
<section aria-live="polite"><h1 id="title">正在核对…</h1><p id="detail"></p></section>
<div id="actions"></div><div id="hint" role="status"></div></main>
<script>${script}</script></body></html>`
  return {uri:cardResource.uri,mimeType,text,_meta:{ui:{prefersBorder:false,csp:{connectDomains:[],resourceDomains:[]}},
    'openai/widgetPrefersBorder':false}}
}
