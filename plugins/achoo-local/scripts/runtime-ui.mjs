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
    facts.push('可换档 · '+alternatives.map(a=>a.label+' '+a.units+' 测试点').join('、'))
    options.push('换档，重新报价')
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
