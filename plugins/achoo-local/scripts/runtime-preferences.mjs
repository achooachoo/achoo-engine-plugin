import {randomUUID} from 'node:crypto'
import {digest,interactionGuide} from './runtime-tools.mjs'

const modes={manual:'手动',auto_first:'自动',today_first:'今日跳过 · 均衡优先',today_fast:'今日跳过 · 快速优先',today_quality:'今日跳过 · 高质量优先',
  auto:'旧版 · 新作自动',today:'旧版 · 今日跳过',skip:'旧版 · 新作和部分返工自动'}
const rules='仅此连接，最晚到北京时间次日零点，随时可恢复手动。'
const automatic='Agent 推荐并选档，首单起自动做限额内的新作。返工、超限或拿不准时先问你。'
const today='Agent 全权决定。首单和返工（含旧单）都免确认。不限点数，可能用完余额和今日新增点数。'
const priorities={balanced:'today_first',fast:'today_fast',quality:'today_quality'}
export const preferredTier=mode=>Object.keys(priorities).find(k=>priorities[k]===mode)
const guide=interactionGuide+'只显示一张卡。保存成功只报告新模式、偏好、范围和时效，不再弹出选项。手动立即生效。自动和今日跳过从首单起生效。自动只接受本人指定的正整数上限。今日跳过不设上限。选今日跳过再展示 chatCard.today 的内容和选项，改档只预览，明确启用才保存。默认均衡优先 today_first，也可选快速 today_fast 或高质量 today_quality。先说清适用范围、点数和时效，等本人明确启用。'+rules
const back=['back','重新选择'],refresh=['refresh','刷新设置'],dismiss=['dismiss','关闭卡片']
const count=n=>Number.isSafeInteger(n)&&n>=0
const future=time=>Number.isSafeInteger(time)&&time>Date.now()
export function snapshot(r){
  const {settingsId,validUntil,available,preference}=r
  const {firstDone,mode,cap,spent,until}=preference
  if(!digest(settingsId)||!future(validUntil)||!count(available)||typeof firstDone!=='boolean'||!count(spent)||
    !(mode==='manual'?cap===0&&spent===0&&until===null:
      (mode==='today'||preferredTier(mode)?cap==='all':
       ['auto','skip','auto_first'].includes(mode)&&(cap==='all'?mode!=='auto_first':count(cap)&&cap>spent&&cap<=1000000))&&
      typeof until==='string'&&Date.parse(until)>=validUntil))throw Error('APPROVAL_MISMATCH')
  return {settingsId,validUntil,available,preference:{firstDone,mode,cap,spent,until}}
}

function page(data,saved=false){
  const {preference:r,available}=data
  const title=saved?'设置已更新':'个人设置'
  const legacy=['auto','skip','today'].includes(r.mode)
  const current=legacy&&r.mode==='auto'&&r.cap==='all'?'旧版 · 新作自动（全额）':modes[r.mode]
  const detail=r.mode==='manual'?'':
    '已自动使用 '+r.spent+' 点'+(r.cap==='all'?'（含今日新增可用点数）':' / 上限 '+r.cap+' 点')+
    '，到北京时间 '+new Date(Date.parse(r.until)+28800000).toISOString().slice(5,16).replace('T',' ')+'。'
  const text='当前为'+current+' · 可用 '+available+' 点'+(detail?'\n'+detail:'')+
    (legacy?'\n沿用旧设置。要从首单起免确认，请重新选择并启用。':'')+
    (available?'\n手动 · 每笔确认，Agent 推荐，你选档\n自动 · '+automatic+'\n今日跳过 · '+(preferredTier(r.mode)?current.split(' · ')[1]:'默认均衡优先')+'，可改。'+today:'\n可用点数不足，暂不能启用免确认。')+'\n'+rules
  const buttons=[['manual','手动']]
  if(available>0)buttons.push(['auto','自动'],['skip','今日跳过'])
  buttons.push(refresh,dismiss)
  const panel=todayPanel(preferredTier(r.mode))
  const chatCard={text,options:buttons.map(([_,label])=>label),...(available>0&&{
    today:{text:panel.text,options:[...panel.buttons,back,refresh,dismiss].map(([_,label])=>label)}
  })}
  return {kind:'settings',title,text,buttons,record:{data},until:data.validUntil,
    value:{...data,...(saved&&{saved}),chatCard,nextStep:guide}}
}

function todayPanel(tier='balanced'){
  const mode=priorities[tier]
  const buttons=Object.entries(priorities).map(([key,value])=>
    [key,(key===tier?'✓ ':'')+modes[value].split(' · ')[1]])
  buttons.push(['save','确认今日跳过'])
  return {mode,buttons,text:modes[mode]+'。你指定档位时按你说的做。'+today+'\n'+rules}
}

function step({action,amount:input,record:{data,mode,cap}}){
  const {available,validUntil}=data
  const panel=(title,text,buttons,selection)=>({kind:'settings',title,text,buttons:[...buttons,back,refresh,dismiss],
    record:{data,...selection},until:validUntil,value:{nextStep:'请本人在卡片中继续选择，尚未更改设置。'}})
  if(action==='back')return page(data)
  if(action==='skip'||Object.hasOwn(priorities,action)){
    const pick=todayPanel(action==='skip'?preferredTier(data.preference.mode):action)
    return panel('今日跳过 · 选择偏好',pick.text,pick.buttons,{mode:pick.mode,cap:'all'})
  }
  if(action==='auto'){
    const buttons=[]
    if(available>=10)buttons.push(['ten','10 点'])
    buttons.push(['custom','使用自定点数'])
    return panel('自动用多少点？',automatic+'可用 '+available+' 点，请填写 1 至 '+Math.min(available,1000000)+
      ' 的整数或选择下方额度。',buttons,{mode:'auto_first'})
  }
  if(['ten','custom'].includes(action)){
    const limit=action==='ten'?10:Number(input)
    if(mode!=='auto_first'||!Number.isSafeInteger(limit)||limit<1||limit>Math.min(available,1000000))return panel('请核对点数','当前可用 '+available+' 点，请重新选择。',[])
    return panel('开启自动？','本次设置累计最多自动用 '+limit+' 点。'+automatic+'\n'+rules,[['save','确认启用自动']],{mode,cap:limit})
  }
  if(action!=='save'&&action!=='manual')throw Error('INVALID_INPUT')
  return {save:{settingsId:data.settingsId,validUntil,requestId:randomUUID(),
    ...(action==='manual'?{mode:'manual',cap:0}:{mode,cap})}}
}

// 交互卡和文字共用同一快照及签名通道。页面只应本人要求打开。
export async function preferences(c,state,enabled,p,click,origin,signal){
  if(p.action==='website'||click?.action==='preferences'){
    const url=state.preferencesUrl
    if(url!==origin+'/portal/#local='+state.connectionId)throw Error('PERMISSION')
    await c.openPage(url)
    const text='已打开当前连接的设置页。请本人核对，查看页面不会更改设置。'
    return {kind:'notice',title:'官网设置',text,value:{opened:true,nextStep:text}}
  }
  if(!enabled||typeof c.preferences!=='function'){
    if(p.settingsId||click&&click.action!=='refresh')throw Error('PERMISSION')
    const text='本连接暂不支持聊天设置。可刷新，或由本人选择在官网恢复手动确认。'
    const buttons=[refresh,...(state.preferencesUrl===origin+'/portal/#local='+state.connectionId?[['preferences','去官网设置']]:[]),dismiss]
    const chatCard={text,options:buttons.map(([_,label])=>label)}
    return {kind:'settings',title:'聊天设置暂不可用',text,value:{availableInChat:false,chatCard,nextStep:interactionGuide},buttons}
  }
  if(click&&click.action!=='refresh'){
    const next=step(click)
    if(!next.save)return next
    if(next.save.mode==='manual'&&click.record.data.preference.mode==='manual')return page(click.record.data)
    p=next.save
  }
  if(!p.settingsId){
    try{return page(snapshot(await c.preferences({signal})))}
    catch(e){
      if(['AUTH_REQUIRED','PERMISSION','FORBIDDEN','CLOSED'].includes(e.code))throw e
      throw Error('SETTINGS_UNAVAILABLE')
    }
  }
  if(!future(p.validUntil))throw Error('APPROVAL_MISMATCH')
  try{
    const data=snapshot(await c.savePreferences(p,{signal}))
    if(data.preference.mode!==p.mode||data.preference.cap!==p.cap)throw Error()
    return page(data,true)
  }catch{
    throw Error('SETTINGS_UNKNOWN')
  }
}
