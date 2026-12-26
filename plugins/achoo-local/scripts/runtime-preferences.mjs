import {isObject,uuid} from './runtime-tools.mjs'

const tiers={balanced:'均衡',fast:'快速',quality:'高质量'}
const count=n=>Number.isSafeInteger(n)&&n>=0
export function generation(state,produce=false){
  const x=state.generation
  const storage=state.storage
  if(!isObject(x)||!(x.version==='V1.0'||x.version==='V1.1'&&isObject(storage))||
    typeof x.signed!=='boolean'||storage!==undefined&&!['direct','paused'].includes(storage?.mode))throw Error('UPDATE_REQUIRED')
  if(produce&&(!x.signed||storage&&x.version!=='V1.1'))throw Error('AGREEMENT_REQUIRED')
  if(produce&&storage?.mode==='paused')throw Error('MEDIA_UNAVAILABLE')
  const {signed,version,tier,limit,spent,remaining,revision}=x
  if(!uuid(revision)||!Object.hasOwn(tiers,tier)||!count(spent)||
    !(limit===null?remaining===null:count(limit)&&count(remaining)&&remaining<=Math.max(0,limit-spent)))
    throw Error('SETTINGS_UNAVAILABLE')
  const data={signed,version,tier,limit,spent,remaining}
  for(const key of ['used','reserved','pending'])if(count(x[key]))data[key]=x[key]
  return data
}

// 客户端只读当前连接。保存和签署始终由本人在原站点操作。
export async function preferences(c,state,p,click,origin){
  const url=state.preferencesUrl
  const linked=url===origin+'/portal/#local='+state.connectionId
  if(p.action==='website'||click?.action==='preferences'){
    if(!linked)throw Error('PERMISSION')
    await c.openPage(url)
    const text='已打开当前连接的设置页，请本人核对。打开页面不会更改设置。'
    return {kind:'notice',title:'官网设置',text,value:{opened:true,nextStep:text}}
  }
  const data=generation(state)
  const {limit,spent,remaining,tier,signed,version}=data
  const text=[
    '每日上限 '+(limit===null?'不限额':limit+' 测试点')+' · 默认质量 '+tiers[tier],
    '今日已计入 '+spent+' 点 · 剩余 '+(remaining===null?'不限额':remaining+' 点'),
    ...[['used','已用'],['reserved','预留'],['pending','待开工']].filter(([k])=>k in data).map(([k,label])=>label+' '+data[k]+' 点'),
    '按北京时间每日零点更新。本连接跨会话、能力和空间合计，仍受余额和各项预算限制。',
    '服务及素材授权协议 '+version+(signed?' 已签署。':' 未签署，请本人回后台阅读签署，签署后须明确继续。'),
    '仅本人可在后台修改上限和质量。0 停止新增消耗，不影响原单。'
  ].join('\n')
  const buttons=[...(linked?[['preferences','去官网设置']]:[]),['refresh','刷新设置'],['dismiss','关闭']]
  return {kind:'settings',title:'个人设置',text,buttons,
    value:{generation:data,text,nextStep:'只读展示当前连接。仅本人明确要求官网时才用 action=website。'}}
}
