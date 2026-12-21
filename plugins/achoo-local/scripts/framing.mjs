import {execFile} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {promisify} from 'node:util'
import {crc32,deflate} from 'node:zlib'
import {normalize} from './media-format.mjs'

const run=promisify(execFile),compress=promisify(deflate)
const limit=8*1024*1024
const sha=b=>createHash('sha256').update(b).digest('hex')
const paused=reason=>({status:'paused',reason})
function need(ok,reason='MEDIA_FORMAT'){if(!ok)throw new FrameError(reason)}
class FrameError extends Error {}

// 固定系统解码器。输入为经容器核对的单张静态图，输出仅宽高和像素，不传文件名、不落盘。
const windows=String.raw`
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Add-Type -AssemblyName PresentationCore
$stream=[IO.MemoryStream]::new()
[Console]::OpenStandardInput().CopyTo($stream)
$stream.Position=0
$decoder=[Windows.Media.Imaging.BitmapDecoder]::Create($stream,'IgnoreColorProfile','OnLoad')
if($decoder.Frames.Count -ne 1){throw 'format'}
$img=$decoder.Frames[0]
$w=$img.PixelWidth
$h=$img.PixelHeight
if($w -gt 8192 -or $h -gt 8192 -or $w*$h -gt 16777216){throw 'size'}
$format=[Windows.Media.PixelFormats]::Bgra32
$bitmap=[Windows.Media.Imaging.FormatConvertedBitmap]::new($img,$format,$null,0)
$data=[byte[]]::new($w*$h*4)
$bitmap.CopyPixels($data,$w*4,0)
$out=[IO.BinaryWriter]::new([Console]::OpenStandardOutput())
$out.Write([Text.Encoding]::ASCII.GetBytes(('{0:D4}{1:D4}' -f $w,$h)))
$out.Write($data)
$out.Flush()
`

const mac=String.raw`
;['Foundation','CoreGraphics','ImageIO'].forEach(function(framework){ObjC.import(framework)})
function run(){
  var input=$.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile
  var src=$.CGImageSourceCreateWithData(input,null)
  if($.CGImageSourceGetCount(src)!==1)throw Error('format')
  var img=$.CGImageSourceCreateImageAtIndex(src,0,null)
  var w=$.CGImageGetWidth(img),h=$.CGImageGetHeight(img)
  if(!w||!h||w>8192||h>8192||w*h>16777216)throw Error('size')
  var data=$.NSMutableData.dataWithLength(w*h*4)
  var ctx=$.CGBitmapContextCreate(data.mutableBytes,w,h,8,w*4,$.CGColorSpaceCreateDeviceRGB(),
    $.kCGImageAlphaPremultipliedLast|$.kCGBitmapByteOrder32Big)
  $.CGContextDrawImage(ctx,$.CGRectMake(0,0,w,h),img)
  var out=$.NSFileHandle.fileHandleWithStandardOutput
  out.writeData($(('000'+w).slice(-4)+('000'+h).slice(-4)).dataUsingEncoding($.NSASCIIStringEncoding))
  out.writeData(data)
}
`

async function decode(bytes,signal){
  const win=process.platform==='win32'
  need(win||process.platform==='darwin','FRAME_UNAVAILABLE')
  const root='C:\\Windows'
  const task=run(win?root+'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe':'/usr/bin/osascript',
    win?['-NoLogo','-NoProfile','-NonInteractive','-STA','-EncodedCommand',Buffer.from(windows,'utf16le').toString('base64')]:
      ['-l','JavaScript','-e',mac],{
      signal,timeout:20000,windowsHide:true,shell:false,encoding:'buffer',maxBuffer:4*16777216+8,
      cwd:win?root:'/',env:win?{SystemRoot:root,WINDIR:root,PATH:root+'\\System32;'+root}:
        {PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8'}
    })
  task.child.stdin.on('error',()=>{})
  task.child.stdin.end(bytes)
  const {stdout:b}=await task
  const w=Number(b.toString('ascii',0,4)),h=Number(b.toString('ascii',4,8))
  const data=b.subarray(8)
  need([w,h].every(n=>Number.isInteger(n)&&n>=1&&n<=8192)&&data.length===w*h*4)
  return {w,h,data,win}
}

// 只读 IFD0 的 Orientation。按原容器边界查找，不在压缩像素中搜索 EXIF。
function orientation(bytes,mime){
  let value
  function read(t){
    if(t.toString('latin1',0,6)==='Exif\0\0')t=t.subarray(6)
    const le=t.readUInt16BE()===0x4949
    need(le||t.readUInt16BE()===0x4d4d)
    const u16=i=>le?t.readUInt16LE(i):t.readUInt16BE(i)
    const u32=i=>le?t.readUInt32LE(i):t.readUInt32BE(i)
    need(u16(2)===42)
    const start=u32(4),n=u16(start)
    need(start>=8&&start+2+12*n<=t.length)
    for(let j=0;j<n;j++){
      const p=start+2+12*j
      if(u16(p)!==0x112)continue
      need(value===undefined&&u16(p+2)===3&&u32(p+4)===1)
      value=u16(p+8)
      need(value>=1&&value<=8)
    }
  }
  if(mime==='image/jpeg'){
    for(let i=2;i<bytes.length;){
      while(bytes[i]===255)i++
      const marker=bytes[i++]
      if(marker===0xda||marker===0xd9)break
      const n=bytes.readUInt16BE(i)
      if(marker===0xe1&&bytes.toString('latin1',i+2,i+8)==='Exif\0\0')read(bytes.subarray(i+2,i+n))
      i+=n
    }
  }else if(mime==='image/png'){
    for(let i=8;i<bytes.length;){
      const n=bytes.readUInt32BE(i)
      if(bytes.toString('latin1',i+4,i+8)==='eXIf')read(bytes.subarray(i+8,i+8+n))
      i+=12+n
    }
  }else{
    for(let i=12;i<bytes.length;){
      const n=bytes.readUInt32LE(i+4)
      if(bytes.toString('latin1',i,i+4)==='EXIF')read(bytes.subarray(i+8,i+8+n))
      i+=8+n+(n&1)
    }
  }
  return value??1
}

// WIC 返回 BGRA，Core Graphics 返回预乘 RGBA。两端都只在此处转正一次。
function upright({data,w,h,win},o){
  const width=o>=5?h:w,height=o>=5?w:h
  const rgba=Buffer.allocUnsafe(data.length)
  const flipX=[2,3,7,8].includes(o),flipY=[3,4,6,7].includes(o)
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
    const u=flipX?w-1-x:x,v=flipY?h-1-y:y
    const p=4*(o>=5?u*h+v:v*w+u)
    const a=data[i+3]
    if(win){
      rgba[p]=data[i+2];rgba[p+1]=data[i+1];rgba[p+2]=data[i]
    }else{
      const scale=a?255/a:0
      for(let c=0;c<3;c++)rgba[p+c]=Math.min(255,Math.round(data[i+c]*scale))
    }
    rgba[p+3]=a
  }
  return {width,height,rgba}
}

function chunk(tag,data){
  const b=Buffer.alloc(12+data.length)
  b.writeUInt32BE(data.length);b.write(tag,4);data.copy(b,8)
  b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4)
  return b
}
async function cut({rgba,width:stride},{x,y,width,height}){
  const header=Buffer.alloc(13)
  header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6
  // PNG Sub 滤波。逐行取相同像素，绝不按编码画布拉伸。
  const row=width*4+1,scan=Buffer.allocUnsafe(row*height)
  for(let j=0;j<height;j++){
    const start=((y+j)*stride+x)*4,p=j*row
    scan[p]=1
    for(let k=0;k<width*4;k++)scan[p+1+k]=rgba[start+k]-(k<4?0:rgba[start+k-4])
  }
  const bytes=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',await compress(scan)),chunk('IEND',Buffer.alloc(0))])
  need(bytes.length<=limit,'MEDIA_TOO_LARGE')
  return bytes
}

const standards=['9:16','16:9','4:3','1:1']
function matches({width,height},aspect){
  const [a,b]=aspect.split(':').map(Number)
  return width*b===height*a
}
function center({width,height},aspect){
  const [a,b]=aspect.split(':').map(Number)
  const scale=Math.floor(Math.min(width/a,height/b))
  need(scale>0,'FRAME_TOO_SMALL')
  const w=a*scale,h=b*scale
  return {x:Math.floor((width-w)/2),y:Math.floor((height-h)/2),width:w,height:h}
}
function checkedRect(frame,aspect,rect){
  const {x,y,width,height}=rect??{}
  need([x,y,width,height].every(Number.isInteger)&&x>=0&&y>=0&&width>0&&height>0&&
    x+width<=frame.width&&y+height<=frame.height&&matches(rect,aspect),'FRAME_INVALID')
  return {x,y,width,height}
}

function source({role,bytes,mime}){
  need(Buffer.isBuffer(bytes)&&bytes.length>0)
  need(bytes.length<=limit,'MEDIA_TOO_LARGE')
  need(['image/png','image/jpeg','image/webp'].includes(mime))
  const copy=Buffer.from(bytes)
  try{
    normalize('.'+mime.slice(6),role,copy)
    return {role,bytes:copy,mime,sha256:sha(copy),orientation:orientation(copy,mime)}
  }catch{throw new FrameError('MEDIA_FORMAT')}
}

export async function prepareFrames({frames,targetAspect,mode='pause',signal,aspects},openBrowser){
  try{
    need(!signal?.aborted,'CANCELLED')
    need(Array.isArray(frames)&&frames.length>=1&&frames.length<=2&&
      frames.every(f=>['first','last'].includes(f.role))&&new Set(frames.map(f=>f.role)).size===frames.length)
    const allowed=aspects??(targetAspect==='3:4'?[...standards,'3:4']:standards)
    need(Array.isArray(allowed)&&allowed.length>0&&allowed.length<=5&&
      allowed.every(x=>standards.includes(x)||x==='3:4')&&new Set(allowed).size===allowed.length&&
      (targetAspect===undefined||allowed.includes(targetAspect)),'FRAME_ASPECT')
    const ratios=[...allowed],items=frames.map(source)
    for(const f of items){
      const decoded=await decode(f.bytes,signal)
      Object.assign(f,upright(decoded,f.orientation))
    }
    const aspect=targetAspect??ratios.find(a=>items.every(f=>matches(f,a)))??
      (mode==='interactive'?(ratios.includes('9:16')?'9:16':ratios[0]):undefined)
    need(aspect,'FRAME_ASPECT')
    let plan={aspect,rects:items.map(f=>center(f,aspect))}
    if(items.some(f=>!matches(f,aspect))){
      need(mode==='interactive'||mode==='center','FRAME_REQUIRED')
      if(mode==='interactive'){
        plan=await dialog(items,aspect,ratios,signal,openBrowser)
        need(plan,'CANCELLED')
      }
    }
    const results=[]
    for(const [i,f] of items.entries()){
      const {role,width,height,sha256,orientation:o}=f
      const rect=plan.rects[i],full=width===rect.width&&height===rect.height
      const crop={role,sha256,width,height,orientation:o,rotation:[0,0,0,180,180,270,90,90,270][o],
        mirrored:[2,4,5,7].includes(o),aspect:plan.aspect,rect}
      const bytes=full?f.bytes:await cut(f,rect)
      results.push({status:'ready',bytes,mime:full?f.mime:'image/png',aspect:plan.aspect,crop})
    }
    need(!signal?.aborted,'CANCELLED')
    need(items.every((f,i)=>frames[i]?.role===f.role&&frames[i]?.mime===f.mime&&
      Buffer.isBuffer(frames[i].bytes)&&sha(frames[i].bytes)===f.sha256),'FRAME_CHANGED')
    return {status:'ready',aspect:plan.aspect,frames:results}
  }catch(e){
    return paused(signal?.aborted?'CANCELLED':e instanceof FrameError?e.message:'FRAME_UNAVAILABLE')
  }
}

export async function prepareFrame({bytes,mime,role,targetAspect,mode,signal,aspects},openBrowser){
  if(role==='reference'){
    if(signal?.aborted)return paused('CANCELLED')
    try{return {status:'ready',bytes:source({bytes,mime,role}).bytes,mime,aspect:targetAspect,crop:null}}
    catch{return paused('MEDIA_FORMAT')}
  }
  const result=await prepareFrames({frames:[{bytes,mime,role}],targetAspect,mode,signal,aspects},openBrowser)
  return result.status==='ready'?result.frames[0]:result
}

// 复用插件的系统浏览器。短期取景页只在本机回环，片段里的随机值不进入请求行。
// 每次提交、关闭、中断或超时都销毁窗口对应的服务，不持有下一条任务的素材。
async function dialog(items,aspect,ratios,signal,openBrowser){
  if(!openBrowser)openBrowser=(await import('./bridge/system.mjs')).openSystemBrowser
  const token=randomBytes(32).toString('base64url')
  const abort=AbortSignal.any([AbortSignal.timeout(300000),...(signal?[signal]:[])])
  const server=createServer({requestTimeout:10000,headersTimeout:5000,maxHeaderSize:8192})
  server.maxConnections=8
  server.timeout=15000
  const answer=Promise.withResolvers()
  const cancel=()=>answer.resolve(null)
  try{
    abort.throwIfAborted()
    server.listen({host:'127.0.0.1',port:0,exclusive:true})
    await once(server,'listening',{signal:abort})
    const host='127.0.0.1:'+server.address().port,origin='http://'+host
    const meta=JSON.stringify({aspect,ratios,frames:items.map(({role,width,height})=>({role,width,height}))})
    let done=false
    server.on('error',cancel)
    server.on('request',async(req,res)=>{
      const end=(code,data='',type='text/plain')=>res.writeHead(code,{'Content-Type':type,
        'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
        'Cross-Origin-Resource-Policy':'same-origin','Connection':'close',
        'Content-Security-Policy':policy
      }).end(data)
      if(done||req.headers.host!==host)return end(403)
      if(req.method==='GET'&&req.url==='/')return end(200,html,'text/html; charset=utf-8')
      if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-achoo-frame']!==token)return end(403)
      if(req.url==='/meta')return end(200,meta,'application/json')
      if(req.url==='/0'||req.url==='/1'){
        const frame=items[Number(req.url[1])]
        return frame?end(200,frame.rgba,'application/octet-stream'):end(404)
      }
      if(req.url!=='/finish')return end(404)
      done=true
      try{
        let body=''
        for await(const part of req){
          need(body.length+part.length<=1024,'FRAME_INVALID')
          body+=part.toString('latin1')
        }
        const plan=JSON.parse(body)
        if(plan!==null){
          need(ratios.includes(plan?.aspect)&&Array.isArray(plan.rects)&&plan.rects.length===items.length,'FRAME_INVALID')
          plan.rects=items.map((f,i)=>checkedRect(f,plan.aspect,plan.rects[i]))
        }
        end(200,'ok')
        answer.resolve(plan)
      }catch{end(400);answer.reject(new FrameError('FRAME_INVALID'))}
    })
    abort.throwIfAborted()
    abort.addEventListener('abort',cancel,{once:true})
    Promise.resolve(openBrowser(origin+'/#'+token)).catch(answer.reject)
    return await answer.promise
  }finally{
    abort.removeEventListener('abort',cancel)
    server.close()
    if(abort.aborted)server.closeAllConnections()
    else server.closeIdleConnections()
  }
}

// 只有静态界面随插件分发。像素另取，画布与回执共用正向原图坐标。
async function editor(){
  const el=id=>document.getElementById(id)
  const token=location.hash.slice(1)
  history.replaceState(null,'','/')
  const dialog=el('dialog'),stage=el('stage'),photo=el('photo'),box=el('box'),preview=el('preview')
  const zoom=el('zoom'),ratio=el('ratio'),tabs=el('tabs')
  const post=async(path,body)=>{
    const response=await fetch(path,{method:'POST',headers:{'x-achoo-frame':token},body,keepalive:path==='/finish'})
    if(!response.ok)throw Error()
    return response
  }
  let done=false,frames=[],index=0,drag
  function clear(text){
    photo.width=preview.width=0
    frames=[]
    dialog.close()
    el('notice').textContent=text
  }
  async function finish(ok){
    if(done)return
    done=true
    const plan=ok?{aspect:ratio.value,rects:frames.map(f=>f.rect)}:null
    try{
      await post('/finish',JSON.stringify(plan))
      clear(ok?'已送回取景区域，请返回客户端。':'已取消取景，本条暂停。')
    }catch{clear('取景已失效，请返回客户端。')}
  }
  window.addEventListener('pagehide',()=>{finish(false);clear('本次取景已关闭。')})
  try{
    const meta=await (await post('/meta')).json()
    frames=meta.frames
    for(const [i,f] of frames.entries()){
      const data=await (await post('/'+i)).arrayBuffer()
      f.image=new ImageData(new Uint8ClampedArray(data),f.width,f.height)
      const button=document.createElement('button')
      button.textContent=f.role==='first'?'首帧':'尾帧'
      button.onclick=()=>show(i)
      tabs.append(button)
    }
    if(done)return
    for(const a of meta.ratios){
      const [w,h]=a.split(':').map(Number)
      if(frames.every(f=>f.width>=w&&f.height>=h))ratio.add(new Option(a,a))
    }
    ratio.value=meta.aspect
    function reset(f){
      const [a,b]=ratio.value.split(':').map(Number)
      const n=Math.floor(Math.min(f.width/a,f.height/b))
      f.max=n
      f.rect={x:Math.floor((f.width-a*n)/2),y:Math.floor((f.height-b*n)/2),width:a*n,height:b*n}
    }
    function move(x,y){
      const f=frames[index],r=f.rect
      r.x=Math.max(0,Math.min(f.width-r.width,Math.round(x)))
      r.y=Math.max(0,Math.min(f.height-r.height,Math.round(y)))
      Object.assign(box.style,{left:100*r.x/f.width+'%',top:100*r.y/f.height+'%',
        width:100*r.width/f.width+'%',height:100*r.height/f.height+'%'})
      if(preview.width!==r.width)preview.width=r.width
      if(preview.height!==r.height)preview.height=r.height
      preview.getContext('2d').putImageData(f.image,-r.x,-r.y,r.x,r.y,r.width,r.height)
      el('size').textContent=r.width+' × '+r.height+' px'
    }
    function fit(){
      const f=frames[index]
      if(!f)return
      const k=Math.min(stage.clientWidth/f.width,stage.clientHeight/f.height)
      el('plane').style.width=f.width*k+'px'
      el('plane').style.height=f.height*k+'px'
    }
    function show(i){
      index=i;drag=null
      const f=frames[i],r=f.rect
      for(const [j,b] of Array.from(tabs.children).entries())b.setAttribute('aria-pressed',j===i)
      photo.width=f.width;photo.height=f.height
      photo.getContext('2d').putImageData(f.image,0,0)
      zoom.max=f.max;zoom.disabled=f.max===1
      zoom.value=1+f.max-r.width/Number(ratio.value.split(':')[0])
      fit();move(r.x,r.y)
    }
    ratio.onchange=()=>{frames.forEach(reset);show(index)}
    el('reset').onclick=()=>{reset(frames[index]);show(index)}
    zoom.oninput=()=>{
      const f=frames[index],r=f.rect,[a,b]=ratio.value.split(':').map(Number)
      const n=f.max+1-Number(zoom.value),cx=r.x+r.width/2,cy=r.y+r.height/2
      r.width=a*n;r.height=b*n
      move(cx-r.width/2,cy-r.height/2)
    }
    box.onpointerdown=e=>{
      if(e.button!==0)return
      const f=frames[index]
      box.setPointerCapture(e.pointerId)
      drag={x:e.clientX,y:e.clientY,left:f.rect.x,top:f.rect.y,scale:f.width/photo.getBoundingClientRect().width}
    }
    box.onpointermove=e=>{
      if(drag&&box.hasPointerCapture(e.pointerId))
        move(drag.left+(e.clientX-drag.x)*drag.scale,drag.top+(e.clientY-drag.y)*drag.scale)
    }
    box.onlostpointercapture=()=>{drag=null}
    box.onkeydown=e=>{
      const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
      if(!dir)return
      e.preventDefault()
      const {x,y}=frames[index].rect,step=e.shiftKey?10:1
      move(x+dir[0]*step,y+dir[1]*step)
    }
    window.addEventListener('resize',fit)
    dialog.oncancel=e=>{e.preventDefault();finish(false)}
    el('cancel').onclick=()=>finish(false)
    el('accept').onclick=()=>finish(true)
    dialog.showModal()
    el('notice').textContent=''
    ratio.onchange()
    box.focus()
  }catch{finish(false);clear('无法显示取景，请返回客户端。')}
}

const script='('+editor.toString().replaceAll('\r\n','\n')+')()'
const policy="default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; "+
  "connect-src 'self'; style-src 'unsafe-inline'; script-src 'sha256-"+createHash('sha256').update(script).digest('base64')+"'"
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>调整取景 · Achoo Engine</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#1a1520;background:#f2eee6;font:15px/1.5 system-ui,sans-serif}
#notice{margin:44vh auto;text-align:center}dialog{width:min(1040px,96vw);max-width:none;max-height:96dvh;color:inherit;border:0;border-radius:18px;padding:22px;box-shadow:0 18px 68px #1a152023}
dialog::backdrop{background:#1a152049}h1,h2,p{margin:0}h1{font-size:22px}h2{font-size:16px}
header,footer,#tabs,label,.row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}header,footer,.row{justify-content:space-between}
button,select{font:inherit;border:1px solid #ddd;background:white;color:inherit;border-radius:9px;min-height:40px;padding:7px 15px;cursor:pointer}
button:hover{filter:brightness(.95)}[aria-pressed=true]{background:#1a1520;color:white;border-color:transparent}
main{display:grid;grid-template-columns:minmax(0,1fr) 255px;gap:22px;margin:18px 0}
#stage,.result{background:#1a1520;display:grid;place-items:center;border-radius:12px;overflow:hidden}
#stage{height:clamp(310px,59dvh,610px)}#plane{position:relative;overflow:hidden}#photo{display:block;width:100%;height:100%}
#box{position:absolute;box-shadow:0 0 0 200vmax #100a198f,inset 0 0 0 2px #ffc72c;cursor:move;touch-action:none;outline-offset:-4px;user-select:none}
#box:before,#box:after{content:"";position:absolute;inset:33.3333% 0;border-block:1px solid #ffffff77}
#box:after{inset:0 33.3333%;border:0;border-inline:1px solid #ffffff77}
aside{display:flex;flex-direction:column;gap:12px}.result{flex:auto;min-height:120px;position:relative;background:#f2eee6}
#preview{position:absolute;width:100%;height:100%;object-fit:contain}#size,p{font-size:14px;color:#645e67}
#zoom{width:100%;margin:0;accent-color:#1a1520}footer{border-top:1px solid #e8e8e8;padding-top:16px}footer p{margin-right:auto}
#accept{background:#ffc72c;border-color:#ffc72c;font-weight:650}
@media(max-width:760px){main{grid-template-columns:1fr;gap:12px}dialog{padding:14px}#stage{height:40dvh}aside{display:grid;grid-template-columns:45% 1fr;align-items:center}.result{grid-row:1/4}footer p{width:100%}.row{gap:4px}#tabs{order:1}}
</style></head><body>
<p id="notice" role="status">正在读取本机图像…</p>
<dialog id="dialog" aria-labelledby="title">
<header><h1 id="title">调整取景</h1><div id="tabs"></div><label>显示比例<select id="ratio"></select></label></header>
<main><div id="stage"><div id="plane"><canvas id="photo"></canvas><div id="box" tabindex="0" role="group" aria-label="拖动或按方向键移动取景框"></div></div></div>
<aside><div class="row"><h2>取景预览</h2><span id="size"></span></div><div class="result"><canvas id="preview"></canvas></div>
<div class="row"><label for="zoom">缩放</label><button id="reset">重置</button></div>
<input type="range" id="zoom" min="1" step="1"></aside></main>
<footer><p>拖动黄框或按方向键移动。只调整构图，保留原图。</p><button id="cancel">取消</button><button id="accept">确认取景</button></footer>
</dialog><script>${script}</script></body></html>`
