import {createHash} from 'node:crypto'
import {runtimeVersion} from './runtime-tools.mjs'

const mimeType='text/html;profile=mcp-app'
const uri='ui://achoo-local/receipt-v1.html'
export const resource={uri,mimeType,name:'Achoo Engine 原单回执'}
export function uiEnabled(caps){
  const types=caps?.extensions?.['io.modelcontextprotocol/ui']?.mimeTypes
  return Array.isArray(types)&&types.includes(mimeType)
}
// 只接收宿主传来的业务摘要，卡内不接入工具或其他网络资源。
function receipt(version){
  const label=document.getElementById('state')
  const detail=document.getElementById('detail')
  const number=document.getElementById('number')
  const send=message=>window.parent.postMessage({jsonrpc:'2.0',...message},'*')
  const states={queued:'等待制作',waiting_for_card:'排队中',needs_confirmation:'旧版记录，仅供查询',running:'正在制作',
    delivery_pending:'正在交付',completed:'已交付',failed:'制作失败',cancelled:'已撤销',cancelling:'正在撤销',clarify:'还需补充信息',
    needs_reconciliation:'结果待核实',rejected:'未受理'}
  const tiers={fast:'快速',balanced:'均衡',quality:'高质量'}
  let ready=false,seq=1
  window.addEventListener('message',e=>{
    if(e.source!==window.parent||e.data?.jsonrpc!=='2.0')return
    const {id,method,params,result}=e.data
    if(!ready){
      if(id!==1||!result?.hostCapabilities)return
      ready=true
      send({method:'ui/notifications/initialized'})
      return
    }
    if(method==='ui/resource-teardown'&&id!==undefined){send({id,result:{}});return}
    if(method!=='ui/notifications/tool-result')return
    label.textContent='请在对话中核对原单'
    number.textContent=detail.textContent=''
    let r=params?.structuredContent
    if(!r){try{r=JSON.parse(params.content[0].text)}catch{return}}
    if(!r||!Object.hasOwn(states,r.status)||typeof r.orderId!=='string'||
       !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.orderId))return
    label.textContent=states[r.status]
    const facts=[]
    if(Object.hasOwn(tiers,r.tier))facts.push(tiers[r.tier])
    if(r.spec?.fps>0&&Number.isSafeInteger(r.spec.frames)&&Number.isSafeInteger(r.spec.fps))
      facts.push((r.spec.frames/r.spec.fps).toFixed(2)+' 秒')
    if(Number.isSafeInteger(r.quote?.units)&&r.quote.realPayment===false)facts.push('报价 '+r.quote.units+' 测试点')
    detail.textContent=facts.join(' · ')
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
    '</main><script>'+script+'</script></html>'
  return {uri,mimeType,text,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}}
}

export const mediaResource={uri:'ui://achoo-local/cards-210.html',mimeType,name:'生图与克隆交互卡'}
export const cardResource={uri:'ui://achoo-local/cards-204.html',mimeType,name:'Achoo Engine 交互卡'}

// 按宿主握手选择卡内回调或只读聊天卡。票据留在按钮闭包内，只发给握手来源。
function cardView(version){
  const get=id=>document.getElementById(id)
  const title=get('title'),detail=get('detail'),actions=get('actions'),hint=get('hint'),clock=get('clock')
  const names=['preferences','refresh','dismiss','confirm']
  const states={queued:'排队中',waiting_for_card:'等待显卡',needs_confirmation:'旧版记录，仅供查询',running:'正在制作',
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
  function click(button,ticket,deadline){
    if(phase!=='ready'||button.disabled||!buttons.includes(button))return
    if(Date.now()>=deadline)return expired()
    phase='sending'
    clearTimeout(timer)
    for(const b of buttons)b.disabled=true
    clock.textContent=''
    hint.textContent='正在核对回执…'
    resize()
    pending=++seq
    timer=setTimeout(()=>stop(),120000)
    send({id:pending,method:'tools/call',params:{name:'achoo_card',arguments:{ticket}}})
  }
  function render(result,changed){
    reset()
    if(!result||result.isError)return stop()
    const card=result._meta?.achoo
    let data=result.structuredContent
    if(!data&&result.content?.[0]?.type==='text')try{data=JSON.parse(result.content[0].text)}catch{}
    const uncertain=data?.confirmation||data?.recovered||data?.ok===false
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
    if(!['settings','notice'].includes(card.kind)||typeof card.title!=='string'||!card.title.trim()||
      typeof card.text!=='string'||!Array.isArray(list)||list.some(a=>!names.includes(a?.action)||
        typeof a.label!=='string'||!a.label.trim()||typeof a.ticket!=='string'||!/^[a-f0-9]{64}$/.test(a.ticket))||
      new Set(list.map(a=>a.ticket)).size!==list.length||
      list.some(a=>a.action==='confirm'&&card.privateOnly!==true)||
      [card.title,card.text,...list.map(a=>a.label)].some(s=>/[0-9a-f]{64}/i.test(s)))return stop()
    title.textContent=card.title
    detail.className=card.kind
    detail.textContent=card.text
    if(!list.length)return receipt()
    if(uncertain||data?.status)return stop()
    const deadline=typeof card.expiresAt==='string'&&Date.parse(card.expiresAt)
    if(!deadline||deadline<=Date.now())return expired()
    if(!object(caps.serverTools)){
      hint.textContent=card.privateOnly?'请本人到原素材网页撤权。':'请本人到后台修改，聊天中只能查看设置。'
      return receipt()
    }
    phase='ready'
    // 防止双击穿透到刷新后的按钮。
    const unlock=changed?Date.now()+500:0
    for(const {action,label,ticket} of list){
      const b=document.createElement('button')
      b.type='button'
      b.className=action
      b.textContent=label
      actions.append(b)
      b.onclick=e=>{if(e.isTrusted)click(b,ticket,deadline)}
      buttons.push(b)
    }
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
#actions:not(:empty){margin-top:15px}
#hint:not(:empty){margin-top:8px;white-space:pre-line;font-size:13px}
button{font:inherit;font-weight:550;padding:7px 12px;min-height:38px;max-width:100%;flex:1 1 auto;cursor:pointer;border-radius:10px;border:1px solid var(--line);background:transparent;color:inherit;overflow-wrap:anywhere}
button.confirm,button.preferences{background:var(--accent);color:#1a1520;border-color:transparent;font-weight:650}
button{text-wrap:balance;word-break:keep-all}
section:has(.settings)+#actions button:is(.back,.refresh,.dismiss){flex:1 1 0;padding-inline:3px;font-size:13px}
button:enabled:hover{box-shadow:inset 0 0 0 1px currentColor}
button:enabled:active{transform:translateY(1px)}
button:disabled{cursor:default;opacity:.52}
button:focus-visible,input:focus-visible{outline:3px solid light-dark(#1966ca,#89c3ff);outline-offset:2px}
section:has(.settings)+#actions button.refresh+button.dismiss{flex-basis:44%}
p.settings{line-height:1.75;max-height:none}
p.settings::first-line{font-weight:650}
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
