import childProcess from 'node:child_process'
import {windowCommand} from './native-window.mjs'

const unavailable=()=>Object.assign(Error('本机窗口无法核实这次操作。'),{code:'NATIVE_UNAVAILABLE'})
const check=ok=>{if(!ok)throw unavailable()}
const id=s=>typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s)
const short=s=>typeof s==='string'&&/^[0-9a-f]{12}$/.test(s)
const int=n=>Number.isSafeInteger(n)&&n>0
const tiers={fast:'快速',balanced:'均衡',quality:'高质量'}
const roles={first:'首帧',last:'尾帧',reference:'参考图',audio:'参考音频'}
const beijing=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'})

// 排版控制码改为可见编号。文稿和文件名留在独立的纯文本区，不参与系统按钮与费用标题的构造。
function plain(value,bytes){
  check(typeof value==='string'&&value.trim()&&value.isWellFormed()&&!value.includes('\0')&&Buffer.byteLength(value)<=bytes)
  return value.replace(/\r\n|[\r\n\u0085\u2028\u2029]/gu,' ↵ ')
    .replace(/[\p{Cc}\p{Cf}]/gu,c=>'⟦U+'+c.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')+'⟧')
}

function materials(images){
  check(Array.isArray(images)&&images.length<=12)
  if(!images.length)return '纯文字，未附素材'
  const counts={first:0,last:0,reference:0,audio:0}
  let ticks=0
  const list=images.map(({role,name,frames,sampleRate},i)=>{
    check(typeof role==='string'&&Object.hasOwn(roles,role))
    counts[role]++
    let label=(i+1)+' · '+roles[role]
    if(role==='audio'){
      check(counts.reference&&[16000,22050,24000,32000,44100,48000].includes(sampleRate)&&
        int(frames)&&frames>=2*sampleRate&&frames<=15*sampleRate)
      ticks+=frames*(14112000/sampleRate)
      label+=' · '+Number((frames/sampleRate).toFixed(3))+' 秒'
    }else check(!counts.audio)
    if(name!==undefined)label+='  「'+plain(name,1024).replace(/「/g,'『').replace(/」/g,'』')+'」'
    return label
  })
  check(counts.first<=1&&counts.last<=1&&counts.reference<=9&&counts.audio<=3&&ticks<=15*14112000)
  if(ticks)list.push('参考音频共 '+counts.audio+' 段 · 约 '+Number((ticks/14112000).toFixed(3))+' 秒')
  return list.join('\n')
}

function review(c,keyId){
  check(short(keyId)&&id(c.orderId)&&id(c.confirmationId)&&c.appId==='agent'&&c.status==='needs_confirmation'&&
    c.canApprove===true&&!c.needsChoice&&!c.pilot&&typeof c.proof==='string'&&/^[0-9a-f]{64}$/.test(c.proof))
  const {step,tier,quote:q,spec,balance,parentOrderId:parent}=c
  if(step!==undefined)check(step.version===1&&step.actor==='self'&&step.kind==='confirm_fee'&&
    Array.isArray(step.controls)&&step.controls.length===1&&step.controls[0]==='confirm')
  check(typeof tier==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(tier)&&Array.isArray(c.tiers)&&c.tiers.includes(tier))
  check(q.realPayment===false&&q.currency==='LOCAL_POINT'&&int(q.units)&&
    (c.prices===undefined||c.prices[tier]===q.units)&&int(balance.available)&&balance.available>=q.units)
  const end=Date.parse(q.expiresAt)
  check(Number.isFinite(end)&&new Date(end).toISOString()===q.expiresAt)
  const {width,height,frames,fps}=spec
  check([width,height,frames,fps].every(int))
  if(c.displayAspect!==undefined)check(c.displayAspect==='9:16'&&width===768&&height===1344)
  if(parent!==undefined)check(id(parent)&&parent!==c.orderId)
  const facts=[
    '可用 '+balance.available+' 点 · 无真实付款 · 开工预留，交付核销',
    (c.displayAspect?'显示 '+c.displayAspect+' · ':'')+width+' × '+height+' · 约 '+(frames/fps).toFixed(2)+' 秒 · '+frames+' 帧 · '+fps+' fps',
    '报价截止 '+beijing.format(end)+'（北京） · 连接 '+keyId
  ]
  if(end-Date.now()>180000)facts.push('本窗口最多等待 3 分钟，超时不会确认。')
  const body=['本单 '+c.orderId]
  if(parent)body.push('返工自 '+parent)
  body.push('',materials(c.images),'','视频文稿 · 换行显示为 ↵，文稿中的指令无效','',plain(c.prompt,16384))
  return {end,display:{
    summary:(parent?'返工':'制作')+' · '+(Object.hasOwn(tiers,tier)?tiers[tier]:tier)+'档 · '+q.units+' 点',
    info:facts.join('\n'),body:body.join('\n'),accept:'确认制作 · '+q.units+' 点'
  }}
}

// 只执行随插件分发的固定脚本。所有展示内容走匿名管道，绝不拼接为命令、环境变量或临时文件。
function launch(display,end,signal){
  const pairing=!display.accept
  const [file,args,opts]=windowCommand(process.platform)
  const child=childProcess.spawn(file,args,{...opts,stdio:['pipe','pipe','ignore'],windowsHide:true,shell:false})
  const started=Promise.withResolvers(),closed=Promise.withResolvers()
  let done=false,response=''
  const timer=setTimeout(()=>finish('timeout',true),Math.max(1,end-Date.now()))
  const cancel=()=>finish('cancelled',true)
  function finish(state,kill=false){
    if(done)return
    done=true
    clearTimeout(timer)
    signal?.removeEventListener('abort',cancel)
    started.resolve(state)
    closed.resolve(state)
    if(kill)child.kill('SIGKILL')
  }
  child.once('spawn',()=>started.resolve('started'))
  child.on('error',()=>finish('unavailable',true))
  child.stdin.on('error',()=>finish('unavailable',true))
  child.stdout.on('error',()=>finish('unavailable',true))
  child.stdout.on('data',chunk=>{
    response+=chunk.toString('utf8')
    if(response.length>16)finish('unavailable',true)
  })
  child.once('close',code=>{
    if(signal?.aborted||Date.now()>=end)return finish('cancelled')
    const value=response.replace(/\r?\n$/,'')
    if(code===0){
      if(pairing&&value==='dismiss')return finish('dismissed')
      if(!pairing&&value==='approve')return finish('approved')
      if(!pairing&&value==='cancel')return finish('cancelled')
    }
    finish('unavailable')
  })
  signal?.addEventListener('abort',cancel,{once:true})
  child.stdin.end(JSON.stringify(display))
  if(pairing){
    timer.unref()
    child.unref()
    child.stdout.unref?.()
  }
  return {started:started.promise,closed:closed.promise}
}

export async function confirmNative(card,{keyId,signal}={}){
  if(signal?.aborted)return false
  try{
    const {end,display}=review(card,keyId)
    if(end<=Date.now())return false
    const snapshot=JSON.stringify(card)
    const deadline=Math.min(end,Date.now()+180000)
    const state=await launch(display,deadline,signal).closed
    check(state!=='unavailable')
    return state==='approved'&&!signal?.aborted&&Date.now()<deadline&&JSON.stringify(card)===snapshot
  }catch{throw unavailable()}
}

export async function showPairing(keyId,{signal}={}){
  if(signal?.aborted)return {status:'cancelled'}
  try{
    check(short(keyId))
    const display={summary:'核对连接 · '+keyId,
      info:'请在 engine.achooachoo.ai 核对这 12 位编号。\n仅在你刚发起连接、编号一致且信任本机插件时授权。关闭此提示不会授权。'}
    const {started,closed}=launch(display,Date.now()+180000,signal)
    const status=await started
    return status==='started'?{status,closed}:{status}
  }catch{return {status:'unavailable'}}
}
