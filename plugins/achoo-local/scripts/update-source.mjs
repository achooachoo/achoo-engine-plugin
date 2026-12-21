import {maxPackage,need} from './update-package.mjs'

export const releaseEndpoint='https://raw.githubusercontent.com/achooachoo/achoo-engine-plugin/main/updates/achoo-local-runtime-2.2.json'

export async function download(endpoint,channel){
  // 地址只由固定启动器提供。回环仅供合成测试，不接受其它地址或跳转。
  need(typeof endpoint==='string'&&((endpoint===releaseEndpoint&&channel==='stable')||
    /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/runtime\.json$/.test(endpoint)))
  const r=await fetch(endpoint,{redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
    signal:AbortSignal.timeout(1800)})
  if(r.status!==200||Number(r.headers.get('content-length'))>maxPackage){
    await r.body?.cancel()
    need(false)
  }
  const chunks=[]
  let length=0
  for await(const chunk of r.body){
    length+=chunk.length
    need(length<=maxPackage)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks,length)
}
