import {randomBytes,timingSafeEqual} from 'node:crypto'

const page="<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<meta name=\"referrer\" content=\"no-referrer\">\n<title>Achoo Engine</title>\n<style>\n:root{color-scheme:light dark;--ink:light-dark(#14332e,#edf7f4);--sub:light-dark(#516a64,#b9ccc7);--line:light-dark(#dce6e1,#42534f);--bg:light-dark(#fff,#1b2624);--soft:light-dark(#f4f8f6,#263431);--accent:light-dark(#06765b,#7be1bf);--tint:light-dark(#dcf6eb,#23473d);--yellow:#ffc72c}\n*{box-sizing:border-box}\nbody{margin:0;padding:1px;color:var(--ink);font:14px/1.6 \"Segoe UI\",\"Microsoft YaHei UI\",system-ui,sans-serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}\narticle{max-width:760px;margin:auto;background:var(--bg);padding:18px 20px;border:1px solid var(--line);border-radius:19px;display:grid;gap:14px}\nheader,footer,.line,.actions,.brand{display:flex;align-items:center;gap:9px;flex-wrap:wrap}\nheader,footer,.line{justify-content:space-between}\n.brand{font-size:15px;font-weight:650}\nsvg{width:27px;height:27px;flex:none}\nh1,p,dl,dd{margin:0}\nh1{font-size:19px;font-weight:650;line-height:1.45}\nsection{display:grid;gap:11px;min-width:0}\nsmall,dt,#clock,#notice{color:var(--sub);font-size:12px}\n#clock{font-variant-numeric:tabular-nums}\n#badge{padding:3px 9px;border-radius:8px;background:var(--tint);color:var(--accent);font-size:12px}\n#clock:empty,#notice:empty,footer:empty{display:none}\n#notice{line-height:1.65}\n.caption{font-size:13px;color:var(--sub);white-space:pre-line}\n.brief{font-size:15px;white-space:pre-wrap;line-height:1.7}\n.script{max-height:12em;overflow:auto;overscroll-behavior:contain}\ndl{display:grid;grid-template-columns:1fr 1fr;gap:7px 18px;border-block:1px solid var(--line);padding-block:12px}\ndl div{display:flex;gap:12px;align-items:baseline;min-width:0}\ndt{white-space:nowrap;flex:none}\ndd{font-size:13px}\n.row{grid-column:1/-1}\n.terms{background:var(--soft);border-radius:12px;padding:10px 13px;white-space:pre-wrap;font-size:13px}\nbutton{font:inherit;border:1px solid var(--line);border-radius:22px;padding:9px 16px;min-height:42px;background:var(--bg);color:var(--ink);cursor:pointer;font-weight:550}\nbutton:hover{background:var(--soft)}\nbutton:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:2px}\n.primary{background:var(--yellow);color:#1a1520;border-color:transparent}\n.primary:hover{background:#ffda67}\nbutton:disabled{opacity:.58;cursor:default}\n.actions{margin-left:auto;justify-content:flex-end}\n.choice{display:grid;grid-template-columns:1fr;gap:8px}\n.choice button{border-radius:12px;text-align:left;display:flex;gap:7px 12px;align-items:center;justify-content:space-between;padding:11px 14px}\n.choice button span{display:grid;gap:1px;min-width:0}\n.choice button small{font-weight:400}\n.choice button::after{content:\"›\";color:var(--accent);font-size:19px}\n.limits{display:flex;gap:8px;flex-wrap:wrap}\n.limits button{flex:1 0 auto}\n.custom{display:grid;gap:7px;margin:0;padding:12px 14px;background:var(--soft);border-radius:12px}\n.custom label{font-weight:550}\n.custom input{background:var(--bg);border:1px solid var(--line);border-radius:10px;min-width:0;min-height:42px;padding:0 12px;font:inherit;color:var(--ink);width:100%}\n.custom small{white-space:normal}\n.custom button{justify-self:end}\n.limits button[aria-expanded=true]{border-color:var(--accent);background:var(--tint)}\nstrong{font-weight:650}\n.price{font-size:17px}\n.range{background:var(--soft);border-radius:12px;padding:13px 17px;display:grid;gap:6px}\ninput[type=range]{width:100%;margin:0;accent-color:var(--accent);min-height:24px;cursor:pointer;display:block}\n.range .line{display:flex;gap:4px;flex-wrap:nowrap}\n.range span{font-size:13px;color:var(--sub)}\n.range .picked{color:var(--accent);font-weight:650}\n@media(max-width:560px){article{padding:15px;gap:12px}dl{grid-template-columns:1fr;gap:6px}button{min-height:44px}.price{font-size:15px}.actions{gap:6px}.brand{font-size:14px}}\n@media(max-width:365px){article{padding:12px}.actions button{padding:8px 11px;font-size:13px}.range{padding:10px}.brand{gap:6px}.limits button{flex-basis:100%;padding:7px}}\n@media(pointer:coarse){button,input[type=range]{min-height:44px}}\n</style>\n</head>\n<body>\n<article>\n<header><span class=\"brand\"><svg viewBox=\"113 -12.75 93.5 93.5\" aria-hidden=\"true\">\n<rect x=\"113\" y=\"-12.75\" width=\"93.5\" height=\"93.5\" rx=\"21\" fill=\"#FFC72C\"/>\n<g transform=\"translate(139 34)\"><circle r=\"18\" fill=\"#1A1520\"/><circle r=\"11.5\" fill=\"#FFFFFF\"/><circle cx=\"3.6\" cy=\"-2.7\" r=\"6.55\" fill=\"#1A1520\"/><circle cx=\"1.3\" cy=\"-5.34\" r=\"1.96\" fill=\"#FFFFFF\"/></g><g transform=\"translate(180.5 34)\"><circle r=\"18\" fill=\"#1A1520\"/><circle r=\"11.5\" fill=\"#FFFFFF\"/><circle cx=\"3.6\" cy=\"-2.7\" r=\"6.55\" fill=\"#1A1520\"/><circle cx=\"1.3\" cy=\"-5.34\" r=\"1.96\" fill=\"#FFFFFF\"/></g>\n</svg>Achoo Engine</span><span id=\"badge\">仅本设备</span></header>\n<section aria-live=\"polite\" id=\"content\"><p>正在连接本机插件…</p></section>\n<footer id=\"footer\"></footer>\n<div id=\"notice\" role=\"status\"></div>\n</article>\n<script>\n(()=>{\n 'use strict'\n const get=id=>document.getElementById(id)\n const pane=get('content'),footer=get('footer'),notice=get('notice')\n const titles={preference:'个人设置',limit:'选择当日额度',authorize:'确认当日授权',tier:'选择制作档位',fee:'确认本次制作'}\n const statuses={queued:'排队中',waiting_for_card:'等待显卡',running:'制作中',delivery_pending:'待交付',completed:'已交付'}\n const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s)\n const node=(kind,label='',style='')=>{\n   const n=document.createElement(kind)\n   if(style)n.className=style\n   if(label)n.textContent=label\n   return n\n }\n const button=(label,run,css)=>{\n   const b=node('button',label,css)\n   b.type='button'\n   b.onclick=e=>{if(e.isTrusted&&!b.disabled)run()}\n   return b\n }\n let state='loading',api,orderId,wait,arm,expires=0,seq=10,activeId,infoId,initial=false,lockedUntil=0\n let expected=['preference','tier','fee','done']\n const send=(method,params,id)=>window.parent.postMessage({jsonrpc:'2.0',method,params,...(id?{id}:{})},'*')\n const resize=()=>{if(api)send('ui/notifications/size-changed',{height:Math.ceil(document.body.getBoundingClientRect().height)})}\n const clear=()=>{\n   clearTimeout(wait);clearInterval(arm)\n   pane.replaceChildren();footer.replaceChildren();notice.textContent=''\n }\n function end(kind,text,title){\n   clear();state='ended'\n   get('badge').textContent=title||(kind==='done'?'已保存':kind==='cancelled'?'已取消':'已停止')\n   pane.append(node('p',text,'brief'))\n   if(orderId)pane.append(node('small','原单 '+orderId))\n   resize()\n }\n function stop(){\n   end('stopped',orderId?'未取得有效回执。请只查原单状态，勿重复提交。':'未取得有效回执。请核对本机设置，勿重复提交。')\n }\n function finish(data,changed){\n   if(!['done','cancelled','stopped'].includes(data?.state)||typeof data.message!=='string'||!data.message)return stop()\n   end(data.state,data.message,data.state==='done'&&orderId?statuses[data.status]:null)\n   if(!changed||data.state!=='done')return\n   const prompt=orderId?'Achoo Engine · 原单 '+orderId+' 已有回执。请仅查这张原单，不重新提交。':\n     'Achoo Engine · 个人设置已保存。此消息只同步结果，不授权新操作。'\n   const fallback=()=>{notice.textContent=orderId?'原单回执已显示。若需继续，请在聊天中查这张原单。':'设置已保存。聊天未返回同步回执，无需重复设置。'}\n   if(api?.message){\n     infoId=++seq\n     send('ui/message',{role:'user',content:[{type:'text',text:prompt}]},infoId)\n     wait=setTimeout(fallback,12000)\n   }else fallback()\n }\n function choose(ticket,cancel=false,amount){\n   if(state!=='ready'||Date.now()<lockedUntil)return\n   if(Date.now()>=expires)return expire()\n   state='sending'\n   clearInterval(arm)\n   for(const b of document.querySelectorAll('button,input'))b.disabled=true\n   notice.textContent=cancel?'正在取消本次操作…':'正在核对本次选择…'\n   activeId=++seq\n   send('tools/call',{name:'achoo_card',arguments:amount===undefined?{ticket}:{ticket,amount}},activeId)\n   wait=setTimeout(stop,35000)\n }\n function expire(){\n   end('stopped',orderId?'本卡已过期，未继续提交。请先查原单。':'本次设置已过期，未继续提交。')\n }\n function costs(lines,expectedTier){\n   const grid=node('dl'),notes=[]\n   for(const line of lines){\n     if(!line||line.startsWith('Achoo Engine · Codex · 原单 '))continue\n     const split=line.indexOf('　'),k=line.slice(0,split),v=line.slice(split+1)\n     if(k==='档位'&&expectedTier)continue\n     if(k==='方案'){\n       const story=node('p',v,'brief script')\n       pane.append(story)\n       if(story.scrollHeight>story.clientHeight){\n         story.tabIndex=0\n         pane.append(node('small','文稿较长，可在上方滚动查看全文。'))\n       }\n     }\n     else if(['用图','参考音频','档位','画面','时长','费用','返工'].includes(k)){\n       const item=node('div')\n       if(k==='参考音频'||k==='费用'||k==='返工'||(k==='用图'&&v.length>18))item.className='row'\n       item.append(node('dt',k),node('dd',v))\n       grid.append(item)\n     }else notes.push(line.trim())\n   }\n   if(grid.childElementCount)pane.append(grid)\n   if(notes.length)pane.append(node('p',notes.join('\\n'),'caption'))\n   if(orderId)pane.append(node('small','原单 '+orderId))\n }\n function show(d,t){\n   const {labels,phase,message}=d\n   if(!Object.hasOwn(titles,phase)||!Array.isArray(labels)||!labels.length||labels.length>3||\n     !labels.every(x=>typeof x==='string'&&x.length>0&&x.length<96)||\n     typeof message!=='string'||!message.trim()||typeof d.expiresAt!=='string'||\n     !Array.isArray(t?.options)||t.options.length!==labels.length)return stop()\n   const all=[...t.options,t.cancel]\n   if(!all.every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v))||new Set(all).size!==all.length)return stop()\n   expires=Date.parse(d.expiresAt)\n   if(!Number.isFinite(expires)||expires<=Date.now())return expire()\n   const business=phase==='tier'||phase==='fee'\n   if(business!==Boolean(orderId)||phase==='tier'&&labels.length<2||['authorize','fee'].includes(phase)&&labels.length!==1)return stop()\n   clear();state='ready'\n   get('badge').textContent=business?'视频制作':'仅本设备'\n   const top=node('div','','line')\n   const clock=node('small');clock.id='clock'\n   top.append(node('h1',titles[phase]),clock);pane.append(top)\n   const tick=()=>{\n     const s=Math.ceil((expires-Date.now())/1000)\n     if(s<=0)return expire()\n     clock.textContent='剩余 '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0')\n   }\n   arm=setInterval(tick,1000);tick()\n   if(state!=='ready')return\n   const lines=message.split('\\n').filter(x=>!x.startsWith('Achoo Engine · 本设备个人设置'))\n   const go=(n,amount)=>{\n     expected=phase==='preference'&&n!==0?['limit']:phase==='limit'?['authorize']:phase==='tier'?['fee','done']:['done']\n     choose(t.options[n],false,amount)\n   }\n   const buttons=node('div','','actions')\n   buttons.append(button('取消',()=>{expected=[];choose(t.cancel,true)}))\n   if(business)costs(lines,phase==='tier')\n   if(phase==='preference'){\n     const choices=node('div','','choice')\n     const notes=lines.filter(x=>x&&!labels.some(label=>x.startsWith(label+'　')))\n     if(notes[0]?.startsWith('当前'))pane.append(node('p',notes.shift()))\n     labels.forEach((label,i)=>{\n       const option=button('',()=>go(i)),inner=node('span')\n       inner.append(node('strong',label))\n       const detail=lines.find(x=>x.startsWith(label+'　'))\n       if(detail)inner.append(node('small',detail.slice(label.length+1)))\n       option.append(inner);choices.append(option)\n     })\n     pane.append(choices,node('p',notes.join('\\n'),'caption'))\n   }else if(phase==='limit'){\n     if(labels.join('|')!=='今天都跳过确认|10 点|自定义点数')return stop()\n     pane.append(node('p',lines.join('\\n').trim(),'caption'))\n     const group=node('div','','limits')\n     let field\n     const custom=button(labels[2],()=>{\n       if(state!=='ready'||Date.now()<lockedUntil)return\n       if(field){field.focus();return}\n       const box=node('div','','custom'),title=node('label','当日累计上限（点）')\n       field=node('input')\n       field.type='text';field.inputMode='numeric';field.id='amount';field.autocomplete='off'\n       title.htmlFor=field.id\n       const message=node('small','输入 1 至 1000000 的整数，不能超过当前可用点数。')\n       message.id='amount-hint';message.setAttribute('role','status')\n       field.setAttribute('aria-describedby',message.id)\n       const valid=()=>/^(?:[1-9]\\d{0,5}|1000000)$/.test(field.value)\n       const next=button('核对授权',()=>{if(valid())go(2,field.value)},'primary')\n       next.disabled=true\n       field.oninput=()=>{\n         const ok=valid()\n         field.setAttribute('aria-invalid',String(!ok))\n         next.disabled=!ok||state!=='ready'\n         message.textContent=ok?'下一步核对 '+field.value+' 点授权，尚未启用。':'请用半角数字输入 1 至 1000000 的整数，首位不能是 0。'\n       }\n       custom.setAttribute('aria-expanded','true')\n       box.append(title,field,message,next);pane.append(box);field.focus();resize()\n     })\n     custom.setAttribute('aria-expanded','false')\n     group.append(button(labels[0],()=>go(0)),button(labels[1],()=>go(1)),custom)\n     pane.append(group,node('small','选好额度后还需单独点击启用。'))\n   }else if(phase==='tier'){\n     const field=node('div','','range'),row=node('div','','line'),range=node('input')\n     range.type='range';range.min=0;range.max=labels.length-1;range.step=1\n     range.value=String(Math.max(0,labels.findIndex(s=>s.includes('推荐'))))\n     range.setAttribute('aria-label','制作档位')\n     const options=labels.map(s=>node('span',s))\n     const select=button('',()=>go(Number(range.value)),'primary')\n     range.oninput=()=>{\n       const i=Number(range.value)\n       options.forEach((n,j)=>n.classList.toggle('picked',i===j))\n       range.setAttribute('aria-valuetext',labels[i])\n       select.textContent='选用'+labels[i].split(' · ')[0]\n     }\n     row.append(...options);range.oninput();field.append(range,row)\n     pane.append(field);buttons.append(select)\n   }else{\n     if(phase==='authorize')pane.append(node('p',lines.join('\\n').trim(),'terms'))\n     buttons.append(button(labels[0],()=>go(0),'primary'))\n   }\n   if(api?.message)footer.append(node('small',business?'受理后将原单号同步到本聊天':'保存后仅同步完成状态到本聊天'))\n   footer.append(buttons)\n   if(lockedUntil>Date.now()){\n     const targets=document.querySelectorAll('button')\n     for(const b of targets)b.disabled=true\n     setTimeout(()=>{if(state==='ready')for(const b of targets)b.disabled=false},lockedUntil-Date.now()+1)\n   }\n   resize()\n }\n function render(result,changed){\n   const data=result?.structuredContent\n   if(result?.isError&&!data)return stop()\n   if(!data){\n     const text=result?.content?.[0]?.text\n     if(!changed&&typeof text==='string'&&text.trim()){\n       if(!text.trim().startsWith('{'))return end('stopped',text)\n       try{\n         const response=JSON.parse(text),o=response.result\n         if(response.v===1&&response.ok===true&&uuid(o?.orderId)){\n           orderId=o.orderId\n           if(o.status==='clarify')return end('stopped','请在聊天中核对需要补充的内容。本次没有费用确认。','待补充')\n           if(Object.hasOwn(statuses,o.status))return end('done','已找到原单。请只查看原单进度，不要重复提交。',statuses[o.status])\n         }\n       }catch{}\n     }\n     return stop()\n   }\n   if(result.isError&&data.state!=='stopped')return stop()\n   if(data.state!=='stopped'&&!expected.includes(data.state==='pending'?data.phase:data.state)&&\n       !(data.state==='cancelled'&&expected.length===0))return stop()\n   if(changed&&data.orderId!==orderId&&data.state!=='stopped')return stop()\n   if(data.orderId!==undefined){\n     if(!uuid(data.orderId)||orderId&&orderId!==data.orderId)return stop()\n     orderId=data.orderId\n   }\n   if(data.state==='done'&&orderId&&!Object.hasOwn(statuses,data.status))return stop()\n   if(data.state!=='pending')return finish(data,changed)\n   if(!api?.serverTools)return stop()\n   show(data,result._meta?.achoo)\n }\n window.addEventListener('message',e=>{\n   const m=e.data\n   if(e.source!==window.parent||window.parent===window||m?.jsonrpc!=='2.0')return\n   if(m.id===1&&!api&&state==='loading'&&m.result?.hostCapabilities){\n     api=m.result.hostCapabilities\n     const theme=m.result.hostContext?.theme\n     if(theme==='light'||theme==='dark')document.documentElement.style.colorScheme=theme\n     send('ui/notifications/initialized',{});resize()\n   }else if(api&&!initial&&state==='loading'&&m.method==='ui/notifications/tool-result'){\n     initial=true;clearTimeout(wait);render(m.params,false)\n   }else if(state==='sending'&&activeId!==undefined&&m.id===activeId){\n     activeId=undefined;clearTimeout(wait)\n     lockedUntil=Date.now()+400\n     if(m.error)stop()\n     else render(m.result,true)\n   }else if(infoId!==undefined&&m.id===infoId){\n     infoId=undefined;clearTimeout(wait)\n     if(m.error||m.result?.isError)notice.textContent=orderId?'未同步聊天，请只查原单。':'设置已保存，未同步到聊天。'\n   }\n })\n if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(document.body)\n wait=setTimeout(stop,40000)\n if(window.parent!==window)send('ui/initialize',{appInfo:{name:'achoo-engine',version:'1.4.0'},appCapabilities:{},protocolVersion:'2026-01-26'},1)\n})()\n</script>\n</body>\n</html>\n"
const uri='ui://achoo-engine/cards-150.html',mimeType='text/html;profile=mcp-app'
const resource={uri,mimeType,name:'Achoo Engine · 本人确认'}
const template={ui:{resourceUri:uri},'openai/outputTemplate':uri,'openai/widgetAccessible':true}
const privateTool={
  name:'achoo_card',title:'Achoo Engine · 组件回执',
  description:'仅供本机内嵌卡片响应真实点击。模型不得调用，不得传入文字、决定或订单号。',
  inputSchema:{type:'object',additionalProperties:false,required:['ticket'],properties:{ticket:{type:'string',pattern:'^[0-9a-f]{64}$'},amount:{type:'string',pattern:'^(?:[1-9][0-9]{0,5}|1000000)$'}}},
  _meta:{ui:{visibility:['app']},'openai/visibility':'private','openai/widgetAccessible':true}
}
const entries=new Set(['achoo_preferences','achoo_order','achoo_review'])
const content=(text,isError=false)=>({content:[{type:'text',text}],isError})
const stopText='请停止操作，不重试，不再弹卡。制作只查原单，设置勿假定原授权已关闭。'
const stopped=message=>({...content(message,true),structuredContent:{state:'stopped',message}})
const invalid=()=>stopped('点击无效、卡片已过期或回执未知。'+stopText)
const isCallback=m=>m.method==='tools/call'&&m.params?.name===privateTool.name

// 每次 serve 独占一个流程。原设置与原单校验协程在 ask 处挂起，当前 RPC 先返回展示结果。
// 只有相同进程持有的本步独立随机值能继续协程，不从模型参数、聊天内容或通知恢复授权。
export function interaction({timeout=Infinity}){
  let ui=false,active
  function init(eligible,capabilities){
    const ext=capabilities.extensions
    const types=ext?.['io.modelcontextprotocol/ui']?.mimeTypes
    ui=eligible&&Array.isArray(types)&&types.includes(mimeType)
    return ui?{resources:{}}:{}
  }
  function list(tools){
    if(!ui||!tools.some(t=>entries.has(t.name)))return tools
    return [...tools.map(t=>entries.has(t.name)?{...t,_meta:template}:t),privateTool]
  }
  function resources(method,params){
    if(!ui)return
    if(method==='resources/list')return {resources:[resource]}
    if(method==='resources/templates/list')return {resourceTemplates:[]}
    if(method==='resources/read'&&params.uri===uri)return {contents:[{uri,mimeType,text:page,
      _meta:{ui:{prefersBorder:false,csp:{connectDomains:[],resourceDomains:[]}},'openai/widgetPrefersBorder':false}}]}
  }
  const busy=m=>!!active&&m.method==='tools/call'&&!isCallback(m)
  function interrupt(id){
    if(active&&(id===undefined||active.requests.has(id)))active.controller.abort()
  }
  async function respond(flow,id,signal){
    const abort=()=>flow.controller.abort()
    flow.requests.add(id)
    if(signal.aborted)abort()
    signal.addEventListener('abort',abort,{once:true})
    try{return await flow.out.promise}
    finally{signal.removeEventListener('abort',abort)}
  }
  function answer({id,params},signal){
    const flow=active,p=flow?.pending,args=params.arguments
    if(!ui||!p||Object.keys(params).some(k=>!['name','arguments','_meta'].includes(k))||
       !args||typeof args!=='object'||Array.isArray(args)||!Object.hasOwn(args,"ticket")||
       typeof args.ticket!=='string'||!/^[a-f0-9]{64}$/.test(args.ticket))return invalid()
    const key=Buffer.from(args.ticket,'hex')
    const i=p.keys.findIndex(k=>timingSafeEqual(k,key))
    if(i<0||Date.now()>=p.deadline)return invalid()
    const custom=p.phase==='limit'&&i===2
    if(Object.keys(args).length!==(custom?2:1)||custom&&(!Object.hasOwn(args,'amount')||
      typeof args.amount!=='string'||!/^(?:[1-9][0-9]{0,5}|1000000)$/.test(args.amount))){
      flow.controller.abort()
      return invalid()
    }
    flow.out=Promise.withResolvers()
    flow.cancelled=i===p.keys.length-1
    p.finish(i,custom?args.amount:undefined)
    return respond(flow,id,signal)
  }
  async function run({id,signal,orderId,current},work){
    if(active)return invalid()
    const flow={controller:new AbortController(),out:Promise.withResolvers(),requests:new Set(),step:0}
    active=flow
    const context=orderId?{orderId}:{}
    const stage=respond(flow,id,signal)
    const local=flow.controller.signal
    async function ask(message,labels,end){
      local.throwIfAborted()
      const deadline=Math.min(end,Date.now()+timeout)
      if(flow.pending||!(deadline>Date.now())||!labels.length)throw Error()
      const phase=orderId?(labels.length===1?'fee':'tier'):['preference','limit','authorize'][flow.step]
      if(!phase)throw Error()
      if(!ui){
        // 宿主的聊天选项能力不由 MCP 表单字段判定。只给显示信息，去掉仅对内嵌卡有效的点击说明。
        const display=orderId?message.slice(0,message.lastIndexOf('\n')):message.split('\n\n').slice(0,2).join('\n')
        const choices=phase==='fee'?[]:labels.map(label=>'预选'+label)
        if(orderId)choices.push('查看原单')
        choices.push('取消本次引导')
        flow.guide={state:'guide',phase,message:display,labels:choices,expiresAt:new Date(deadline).toISOString(),...context}
        throw Error()
      }
      ++flow.step
      const keys=Array.from({length:labels.length+1},()=>randomBytes(32))
      const values=keys.map(k=>k.toString('hex')),cancel=values.pop()
      const choice=Promise.withResolvers()
      function finish(index,amount){
        flow.pending=null
        clearTimeout(timer)
        local.removeEventListener('abort',abort)
        for(const key of keys)key.fill(0)
        choice.resolve({index,amount})
      }
      const abort=()=>finish(-1)
      const timer=setTimeout(abort,deadline-Date.now())
      local.addEventListener('abort',abort,{once:true})
      flow.pending={keys,deadline,finish,phase}
      flow.out.resolve({...content('请本人在内嵌卡片上操作。展示不代表已确认。禁止代点、重发或降级授权。'),
        structuredContent:{state:'pending',phase,message,labels,expiresAt:new Date(deadline).toISOString(),...context},
        _meta:{...flow.step===1?template:{},achoo:{options:values,cancel}}})
      const {index,amount}=await choice.promise
      local.throwIfAborted()
      if(index<0||index>=labels.length||Date.now()>=deadline||!await current()||Date.now()>=deadline)throw Error()
      local.throwIfAborted()
      return amount===undefined?index:{amount}
    }
    function finish(result){
      active=null
      flow.out.resolve(result)
    }
    function terminal(state,message,result,status){
      if(ui){
        // 业务停止属于可显示终态。保留明确的停止文案，避免被宿主替换成通用的传输失败。
        result.structuredContent={state,message,...context,...(status?{status}:{})}
        if(flow.step)result.isError=false
      }
      finish(result)
    }
    const task=async()=>{
      try{
        const value=await work({forms:{timeout,ask},signal:local,current,onSave:()=>{flow.saving=true}})
        local.throwIfAborted()
        if(orderId)return terminal('done','原单已受理。请查看原单进度。',content(JSON.stringify({v:1,ok:true,result:value})),value.status)
        terminal('done',value,content(value))
      }catch{
        if(flow.guide){
          const help='当前没有内嵌组件。请优先用宿主聊天选项卡展示下列内容和选项，不能使用选项卡才用文字。'+
            '预选只保留在聊天，不生效、不改档、不扣点。取消仅结束引导。勿代点、重发或切其他入口。'+
            (orderId?'查看原单只用 achoo_status。':'设置未保存。')
          return finish({...content(help+'\n'+flow.guide.message+'\n'+flow.guide.labels.join('、')),structuredContent:flow.guide})
        }
        const state=flow.cancelled?'cancelled':'stopped'
        const message=orderId?
          (flow.cancelled?'已取消本次点选，不代表撤销原单。':'未获得有效受理回执。')+'只查原单，不重发、不代点、不转网页。':
          (flow.saving?'已尝试保存，设置结果未知。请暂停制作，勿假定原授权已关闭。':
            (flow.cancelled?'已取消。':'')+'本次设置未保存，未发送保存请求。')+'不重试，不再弹卡。'
        const text=orderId?JSON.stringify({v:1,ok:false,error:{code:'CHECK_ORIGINAL',orderId,message}}):message
        terminal(state,message,content(text,!flow.cancelled))
      }
    }
    void task()
    return stage
  }
  return {init,list,resources,run,isCallback,answer,busy,interrupt}
}
