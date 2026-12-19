import {crc32} from 'node:zlib'

// 本机只检查静态图容器、尺寸和音频样本。云端接收后仍做独立解码核验。
function valid(ok){if(!ok)throw Error('MEDIA_FORMAT')}
function dimensions(w,h){
  valid(w>0&&h>0&&Math.max(w,h)<=8192&&w*h<=16777216)
}
const type=(b,i)=>b.toString('latin1',i,i+4)

function png(b){
  valid(b.subarray(0,8).toString('hex')==='89504e470d0a1a0a')
  let data=false
  for(let i=8;i+12<=b.length;){
    const n=b.readUInt32BE(i),kind=type(b,i+4),end=i+8+n
    valid(end+4<=b.length&&crc32(b.subarray(i+4,end))===b.readUInt32BE(end))
    if(i===8){
      valid(kind==='IHDR'&&n===13)
      dimensions(b.readUInt32BE(i+8),b.readUInt32BE(i+12))
    }else if(kind==='IDAT')data||=n>0
    else if(kind==='IEND')return valid(!n&&data&&end+4===b.length)
    else valid(!['IHDR','acTL','fcTL','fdAT'].includes(kind))
    i=end+4
  }
  valid(false)
}

function jpeg(b){
  valid(b.readUIntBE(0,3)===0xffd8ff)
  let frame=false,scan=false
  for(let i=2;i<b.length;){
    if(scan)i=b.indexOf(0xff,i)
    valid(i>=0&&b[i]===0xff)
    while(b[i]===0xff)i++
    const marker=b[i++]
    if(marker===0xd9)return valid(scan&&i===b.length)
    if(scan&&(marker===0||marker>=0xd0&&marker<=0xd7))continue
    valid(marker>0&&marker!==0xd8)
    const n=b.readUInt16BE(i)
    valid(n>=2&&i+n<=b.length)
    if(marker===0xc0||marker===0xc1||marker===0xc2){
      valid(!frame&&n>=11&&n===8+3*b[i+7])
      dimensions(b.readUInt16BE(i+5),b.readUInt16BE(i+3))
      frame=true
    }
    if(marker===0xda){
      valid(frame&&n>=8&&n===6+2*b[i+2]&&i+n<b.length-2)
      scan=true
    }
    i+=n
  }
  valid(false)
}

function webp(b){
  valid(type(b,0)==='RIFF'&&b.readUInt32LE(4)===b.length-8&&type(b,8)==='WEBP')
  let frame=false
  for(let i=12;i<b.length;){
    const kind=type(b,i),n=b.readUInt32LE(i+4),p=i+8
    i=p+n+(n&1)
    valid(i<=b.length&&kind!=='ANIM'&&kind!=='ANMF')
    if(kind==='VP8X'){
      valid(p===20&&n===10&&!(b[p]&2))
      dimensions(1+b.readUIntLE(p+4,3),1+b.readUIntLE(p+7,3))
    }else if(kind==='VP8 '){
      valid(!frame&&n>10&&!(b[p]&1)&&b.readUIntBE(p+3,3)===0x9d012a)
      dimensions(b.readUInt16LE(p+6)&0x3fff,b.readUInt16LE(p+8)&0x3fff)
      frame=true
    }else if(kind==='VP8L'){
      valid(!frame&&n>5&&b[p]===0x2f&&!(b[p+4]&0xe0))
      const bits=b.readUInt32LE(p+1)
      dimensions(1+(bits&0x3fff),1+((bits>>>14)&0x3fff))
      frame=true
    }
  }
  valid(frame)
}

// 与现有设备入口对齐。只发送标准 PCM16 WAV，不发送 LIST / JUNK 附带信息。
function wave(b){
  valid(b.length>=44&&type(b,0)==='RIFF'&&type(b,8)==='WAVE'&&b.readUInt32LE(4)===b.length-8)
  let fmt,data,chunks=0
  for(let i=12;i<b.length;){
    valid(++chunks<=128&&i+8<=b.length)
    const kind=type(b,i),n=b.readUInt32LE(i+4),p=i+8,end=p+n
    i=end+(n&1)
    valid(i<=b.length&&(i===end||b[end]===0))
    if(kind==='fmt '){
      valid(!fmt&&n===16)
      fmt=b.subarray(p,end)
    }else if(kind==='data'){
      valid(fmt&&!data&&n)
      data=b.subarray(p,end)
    }else if(kind==='LIST'){
      valid(n>=4&&type(b,p)==='INFO')
      for(let j=p+4;j<end;){
        valid(++chunks<=128&&j+8<=end&&/^I[A-Z0-9]{3}$/.test(type(b,j))&&type(b,j)!=='INFO')
        const size=b.readUInt32LE(j+4)
        j+=8+size+(size&1)
        valid(j<=end&&(!(size&1)||b[j-1]===0))
      }
    }else valid(kind==='JUNK')
  }
  valid(fmt&&data&&fmt.readUInt16LE(0)===1&&fmt.readUInt16LE(14)===16)
  const channels=fmt.readUInt16LE(2),rate=fmt.readUInt32LE(4),align=channels*2
  valid([1,2].includes(channels)&&[16000,22050,24000,32000,44100,48000].includes(rate))
  valid(fmt.readUInt16LE(12)===align&&fmt.readUInt32LE(8)===rate*align&&data.length%align===0)
  valid(data.length>=2*rate*align&&data.length<=15*rate*align)
  const out=Buffer.alloc(44+data.length)
  out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8)
  out.writeUInt32LE(16,16);fmt.copy(out,20);out.write('data',36);out.writeUInt32LE(data.length,40)
  data.copy(out,44)
  return out
}

export function normalize(ext,role,bytes){
  if(role==='audio'){
    valid(ext==='.wav')
    return {name:'audio.wav',mime:'audio/wav',bytes:wave(bytes)}
  }
  if(ext==='.png')png(bytes)
  else if(ext==='.jpg'||ext==='.jpeg')jpeg(bytes)
  else if(ext==='.webp')webp(bytes)
  else valid(false)
  return {name:'image'+ext,mime:'image/'+(ext==='.jpg'?'jpeg':ext.slice(1)),bytes}
}
