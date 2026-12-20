import {randomBytes,randomUUID} from 'node:crypto'
import {cardResource,mediaResource} from './runtime-ui.mjs'
import {catalog,digest,isObject,mediaNames} from './runtime-tools.mjs'

export const cardEntry=name=>['achoo_order','achoo_review','achoo_preferences','achoo_image','achoo_clone',
  'achoo_media_review','achoo_media_asset','achoo_media_revoke','achoo_media_preferences'].includes(name)
function template(name){
  const resourceUri=mediaNames.includes(name)?mediaResource.uri:cardResource.uri
  return {ui:{resourceUri,visibility:['model']},'openai/outputTemplate':resourceUri,'openai/widgetAccessible':true}
}
const tool={
  name:'achoo_card',description:'只能由内嵌卡片响应本人点击，模型不得调用。',
  inputSchema:{type:'object',required:['ticket'],additionalProperties:false,properties:{
    ticket:{type:'string',pattern:'^[0-9a-f]{64}$'},amount:{type:'string',pattern:'^(?:[1-9][0-9]{0,5}|1000000)$'}}},
  _meta:{ui:{visibility:['app']},'openai/visibility':'private','openai/widgetAccessible':true}
}
export const appTools=list=>list.map(t=>cardEntry(t.name)?{...t,_meta:template(t.name)}:t)
export const cardTools=[...appTools(catalog),tool]
export function acceptsTicket(args){
  return isObject(args)&&digest(args.ticket)&&Object.keys(args).every(k=>k==='ticket'||k==='amount')&&
    (args.amount===undefined||typeof args.amount==='string'&&/^(?:[1-9][0-9]{0,5}|1000000)$/.test(args.amount))
}

const mismatch=()=>{throw Error('APPROVAL_MISMATCH')}
const settings='settings'
const binding=s=>[s.connectionId,s.chat?.revision,s.chat?.available,s.chat?.enabled,s.expiresAt].join('/')
const notice=(title,text,value={nextStep:text})=>({kind:'notice',title,text,value})

// 仅在这一条 stdio 会话内保存按钮含义。一次点击消费同一步全部兄弟票据。
// 先在串行队列内认领，再读取当前授权。票据不进入模型、存盘记录或远程请求。
export function createCards(){
  const pending=new Map()
  function begin(name,p){
    if(name==='achoo_connect')pending.clear()
    if(name==='achoo_preferences')pending.delete(settings)
    if(name==='achoo_review'||name==='achoo_cancel')pending.delete(p.orderId)
    if(name!=='achoo_card')return
    for(const [key,item] of pending){
      const button=item.tickets.get(p.ticket)
      if(!button)continue
      pending.delete(key)
      if(item.until<=Date.now()||(button.action==='custom')!==(p.amount!==undefined))mismatch()
      return {key,...button,record:item.record,amount:p.amount,binding:item.binding,until:item.until}
    }
    mismatch()
  }
  function recheck(click,state){
    const current=binding(state)
    for(const [key,item] of pending)if(item.binding!==current||item.until<=Date.now())pending.delete(key)
    if(click&&(click.binding!==current||click.until<=Date.now()))mismatch()
  }
  function issue({value,kind,title,text,buttons=[],record,until},state){
    const key=record?.orderId??value.orderId??settings
    if(key!==settings||kind==='settings')pending.delete(key)
    const end=Math.min(until??Date.now()+300000,Date.parse(state.expiresAt))
    if(!(end>Date.now()))mismatch()
    const tickets=new Map()
    const actions=buttons.map(([action,label,tier])=>{
      const ticket=randomBytes(32).toString('hex')
      tickets.set(ticket,{action,tier})
      return {action,label,ticket}
    })
    if(tickets.size){
      if(pending.size>=32)pending.delete(pending.keys().next().value)
      pending.set(key,{record,tickets,binding:binding(state),until:end})
    }
    const privateOnly=['upload','revoke'].includes(record?.step)
    return {value,card:{kind,title,text,actions,...(privateOnly&&{privateOnly:true}),expiresAt:new Date(end).toISOString()}}
  }
  return {begin,recheck,issue,forget:orderId=>pending.delete(orderId),reset:()=>pending.clear()}
}

export function attach(out,name,card){
  out._meta={...(cardEntry(name)&&template(name)),...(card&&{achoo:card})}
}

const titles={queued:'已排队',waiting_for_card:'等待显卡',running:'正在制作',delivery_pending:'正在交付',
  completed:'已交付',failed:'制作失败',cancelled:'已撤单',cancelling:'正在撤单',rejected:'未受理',clarify:'需要补充',
  needs_reconciliation:'等待核实'}
function quote(value,enabled){
  const {status,orderId,chatCard,quoteId,quote,confirmation}=value
  if(status!=='needs_confirmation'||value.ok===false||value.recovered||confirmation)
    return notice(titles[status]??'请核对原单',value.nextStep??'请在聊天中查看原单，勿重复提交。',value)
  const until=Date.parse(quote.expiresAt)
  if(!enabled)return {value,kind:'quote',title:'等待本人核价',text:'报价 '+quote.units+' 测试点。当前无法聊天转达。可用原生窗口核对本单。',
    until,record:{orderId},buttons:[['native','打开原生核价窗口'],['edit','改稿，暂停确认']]}
  if(!chatCard||!digest(quoteId))return notice('请核对原单','尚未核实当前报价，请在聊天中查原单。',value)
  const {text,options,alternatives}=chatCard
  if(options.length!==alternatives.length+3)mismatch()
  const buttons=[['confirm',options[0]],...alternatives.map(({tier},i)=>['choose',options[i+1],tier]),
    ['edit',options.at(-2)],['cancel',options.at(-1)]]
  return {kind:'quote',title:'请核对本次报价',text,buttons,record:{orderId,quoteId,text},until,value}
}

export async function orderCard(name,p,click,enabled,execute){
  if(!click)return quote(await execute(name,p,true),enabled)
  const {action,record,until,tier}=click
  const {orderId,quoteId}=record
  if(action==='edit')return notice('已暂停这张卡','未提交制作或撤单请求。请在聊天里修改稿件。')
  if(action==='native'&&!enabled)return quote(await execute('achoo_review',{orderId}),false)
  if(!enabled||!digest(quoteId))mismatch()
  if(action==='cancel')return {kind:'quote',title:'确定撤销这笔订单？',text:record.text,until,record,
    buttons:[['cancelConfirm','确认撤单'],['back','返回报价']],value:{orderId,nextStep:'尚未撤单。等本人确认。'}}
  if(action==='cancelConfirm'||action==='back'){
    const latest=await execute('achoo_review',{orderId},true)
    if(latest.status!=='needs_confirmation'||action==='back')return quote(latest,enabled)
    if(latest.quoteId!==quoteId||until<=Date.now())mismatch()
    const result=await execute('achoo_cancel',{orderId,requestId:randomUUID()})
    return notice(titles[result.status]??'撤单结果待核实','请按原单核对状态与点数，勿重复撤单。',result)
  }
  // 原连接桥会在签名前重读当前报价、连接和许可版本。换档返回新报价，不能连带批准。
  if(action!=='confirm'&&action!=='choose')mismatch()
  return quote(await execute('achoo_review',{orderId,quoteId,action,...(action==='choose'&&{tier})}),enabled)
}
