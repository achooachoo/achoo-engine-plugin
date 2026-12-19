import {randomUUID} from 'node:crypto'
import {digest,interactionGuide} from './runtime-tools.mjs'

const modes={manual:'手动确认',auto:'仅新作自动',skip:'新作及合规返工自动'}
const amount=cap=>cap==='all'?'当日全部可用点数（含新增点数）':cap+' 测试点'
const rules='首单仍需明确确认。自动额度仅限本连接，最晚到北京时间次日零点。改额度后旧单首次返工须重新确认。'
const guide=interactionGuide+'先展示本人当前设置。选择手动可直接关闭。自动须先选仅新作或含合规返工，再选 10 点、自定点数或当日全部（含新增点数）。复述范围、额度和时效，等本人明确启用。'+rules
const back=['back','重新选择'],refresh=['refresh','刷新设置'],dismiss=['dismiss','关闭卡片']
const count=n=>Number.isSafeInteger(n)&&n>=0
const future=time=>Number.isSafeInteger(time)&&time>Date.now()
function snapshot(r){
  const {settingsId,validUntil,available,preference}=r
  const {firstDone,mode,cap,spent,until}=preference
  if(!digest(settingsId)||!future(validUntil)||!count(available)||typeof firstDone!=='boolean'||!count(spent)||
    !(mode==='manual'?cap===0&&spent===0&&until===null:
      ['auto','skip'].includes(mode)&&(cap==='all'||count(cap)&&cap>spent&&cap<=1000000)&&
      typeof until==='string'&&Date.parse(until)>=validUntil))throw Error('APPROVAL_MISMATCH')
  return {settingsId,validUntil,available,preference:{firstDone,mode,cap,spent,until}}
}

function page(data,saved=false){
  const {preference:r,available}=data
  const title=saved?'设置已更新':'今日自动额度'
  const active=r.mode!=='manual'
  const text='当前为'+modes[r.mode]+'，可用 '+available+' 测试点。'+
    (active?'\n额度为'+amount(r.cap)+'，已用 '+r.spent+' 点。到期时间为北京时间 '+
      new Date(Date.parse(r.until)+28800000).toISOString().slice(0,16).replace('T',' ')+'。':'')+'\n'+rules
  const buttons=active?[['manual','恢复手动确认']]:[]
  if(available>0)buttons.push(['auto',modes.auto],['skip',modes.skip])
  buttons.push(refresh,dismiss)
  const chatCard={text,options:buttons.map(([_,label])=>label)}
  return {kind:'settings',title,text,buttons,record:{data},until:data.validUntil,
    value:{...data,...(saved&&{saved}),chatCard,nextStep:guide}}
}

function step({action,amount:input,record:{data,mode,cap}}){
  const {available,validUntil}=data
  const panel=(title,text,buttons,selection)=>({kind:'settings',title,text,buttons:[...buttons,back,refresh,dismiss],
    record:{data,...selection},until:validUntil,value:{nextStep:'请本人在卡片中继续选择，尚未更改设置。'}})
  if(action==='back')return page(data)
  if(action==='auto'||action==='skip'){
    const buttons=[]
    if(available>=10)buttons.push(['ten','10 点'])
    buttons.push(['custom','使用自定点数'],['all','当日全部（含新增）'])
    return panel('选择今日额度',modes[action]+'。可用 '+available+' 点，请填写 1 至 '+Math.min(available,1000000)+
      ' 的整数或选择下方额度。',buttons,{mode:action})
  }
  if(['all','ten','custom'].includes(action)){
    const limit=action==='all'?'all':action==='ten'?10:Number(input)
    if(limit!=='all'&&limit>available)return panel('额度超过可用余额','当前可用 '+available+' 点，请重新选择。',[])
    return panel('确认启用自动额度',modes[mode]+' · '+amount(limit)+'。不会更改档位。'+
      (limit==='all'?'今天后续新增的点数也可自动使用。':'')+'\n'+rules,[['save','确认启用']],{mode,cap:limit})
  }
  if(action!=='save'&&action!=='manual')throw Error('INVALID_INPUT')
  return {save:{settingsId:data.settingsId,validUntil,requestId:randomUUID(),
    ...(action==='manual'?{mode:'manual',cap:0}:{mode,cap})}}
}

// 交互卡和文字共用同一快照及签名通道。页面只应本人要求打开。
export async function preferences(c,state,enabled,p,click,origin,signal){
  if(p.action==='open'||click?.action==='preferences'){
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
