import {createHash} from 'node:crypto'

const mimeType='text/html;profile=mcp-app'
const uri='ui://achoo-local/receipt-v1.html'
export const resource={uri,mimeType,name:'Achoo Engine 原单回执'}
export function uiEnabled(caps){
  const types=caps?.extensions?.['io.modelcontextprotocol/ui']?.mimeTypes
  return Array.isArray(types)&&types.includes(mimeType)
}
export function decorate(tool){
  return tool.name==='achoo_order'?{...tool,_meta:{ui:{resourceUri:uri,visibility:['model']}}}:tool
}

// 只接收宿主传来的业务摘要，卡内不接入工具或其他网络资源。
function receipt(){
  const label=document.getElementById('state')
  const detail=document.getElementById('detail')
  const number=document.getElementById('number')
  const open=document.getElementById('open')
  const send=message=>window.parent.postMessage({jsonrpc:'2.0',...message},'*')
  const states={queued:'等待制作',waiting_for_card:'排队中',needs_confirmation:'待本人确认',running:'正在制作',
    delivery_pending:'正在交付',completed:'已交付',failed:'制作失败',cancelled:'已撤销',cancelling:'正在撤销',clarify:'还需补充信息'}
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
    number.textContent='原单 '+r.orderId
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
    appInfo:{name:'achoo-local',version:'2.0.0'},appCapabilities:{availableDisplayModes:['inline']}}})
}

export function receiptPage(){
  const script=('('+receipt.toString()+')()').replaceAll('\r\n','\n')
  const hash=createHash('sha256').update(script).digest('base64')
  const text='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'; style-src \'unsafe-inline\'; script-src \'sha256-'+hash+'\'">'+
    '<title>Achoo Engine 原单回执</title><style>html{color-scheme:light dark}body{margin:0;font:14px/1.55 system-ui,sans-serif}'+
    'main{padding:16px 18px;border:1px solid #728a8a55;border-radius:14px;background:#16806b0a}'+
    'small{opacity:.76;overflow-wrap:anywhere}strong{font-size:19px;display:block;margin:3px 0}'+
    'button{border:0;background:#006c59;color:white;padding:8px 12px;border-radius:8px;font:inherit;margin-top:8px;cursor:pointer}'+
    'small:last-of-type{display:block;margin-top:6px}</style><main aria-live="polite"><small>Achoo Engine</small>'+
    '<strong id="state">等待原单回执</strong><div id="detail"></div><small id="number"></small>'+
    '<button id="open" hidden>前往 Engine 核对原单</button></main><script>'+script+'</script></html>'
  return {uri,mimeType,text,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}}
}
