import {randomBytes} from 'node:crypto'
import {cardResource,mediaResource} from './runtime-ui.mjs'
import {catalog,digest,isObject,mediaNames} from './runtime-tools.mjs'

export const cardEntry=name=>['achoo_preferences','achoo_media_revoke'].includes(name)
function template(name){
  const resourceUri=mediaNames.includes(name)?mediaResource.uri:cardResource.uri
  return {ui:{resourceUri,visibility:['model']},'openai/outputTemplate':resourceUri,'openai/widgetAccessible':true}
}
const tool={
  name:'achoo_card',description:'只能由内嵌卡片响应本人点击，模型不得调用。',
  inputSchema:{type:'object',required:['ticket'],additionalProperties:false,properties:{
    ticket:{type:'string',pattern:'^[0-9a-f]{64}$'}}},
  _meta:{ui:{visibility:['app']},'openai/visibility':'private','openai/widgetAccessible':true}
}
export const appTools=list=>list.map(t=>cardEntry(t.name)?{...t,_meta:template(t.name)}:t)
export const cardTools=[...appTools(catalog),tool]
export function acceptsTicket(args){
  return isObject(args)&&digest(args.ticket)&&Object.keys(args).length===1
}

const mismatch=()=>{throw Error('APPROVAL_MISMATCH')}
const settings='settings'
const binding=s=>[s.connectionId,s.generation?.revision,s.chat?.revision,s.chat?.available,s.chat?.enabled,s.expiresAt].join('/')

// 仅在这一条 stdio 会话内保存按钮含义。一次点击消费同一步全部兄弟票据。
// 先在串行队列内认领，再读取当前授权。票据不进入模型、存盘记录或远程请求。
export function createCards(){
  const pending=new Map()
  function begin(name,p){
    if(name==='achoo_connect')pending.clear()
    if(name==='achoo_preferences')pending.delete(settings)
    if(name!=='achoo_card')return
    for(const [key,item] of pending){
      const button=item.tickets.get(p.ticket)
      if(!button)continue
      pending.delete(key)
      if(item.until<=Date.now())mismatch()
      return {key,...button,record:item.record,binding:item.binding,until:item.until}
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
    const actions=buttons.map(([action,label])=>{
      const ticket=randomBytes(32).toString('hex')
      tickets.set(ticket,{action})
      return {action,label,ticket}
    })
    if(tickets.size){
      if(pending.size>=32)pending.delete(pending.keys().next().value)
      pending.set(key,{record,tickets,binding:binding(state),until:end})
    }
    const privateOnly=record?.step==='revoke'
    return {value,card:{kind,title,text,actions,...(privateOnly&&{privateOnly:true}),expiresAt:new Date(end).toISOString()}}
  }
  return {begin,recheck,issue,forget:orderId=>pending.delete(orderId),reset:()=>pending.clear()}
}

export function attach(out,name,card){
  out._meta={...(cardEntry(name)&&template(name)),...(card&&{achoo:card})}
}
