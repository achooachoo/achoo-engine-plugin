#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {Readable} from 'node:stream'
import {loadRuntime,releaseEndpoint} from './update.mjs'
import {directory} from './update-package.mjs'

// 只有发行构建能固化验签公钥。匿名探测和离线构建不请求外部更新。
const publicKey='MCowBQYDK2VwAyEAO5VdmCAddP7PxwX16gJQgdmP2ZauBHRwwYXhVoSKHQY='
function updates(mode){
  if(!publicKey||process.env.ACHOO_LOCAL_NO_UPDATE==='1')return {}
  try{
    const parent=process.platform==='win32'?process.env.LOCALAPPDATA:
      process.platform==='darwin'?path.join(os.homedir(),'Library','Application Support'):null
    if(!parent)return {}
    directory(parent)
    const root=path.join(parent,'Achoo-Local-Updates')
    if(!fs.existsSync(root))fs.mkdirSync(root,{mode:0o700})
    directory(root,true)
    const trust={channel:'stable',publicKey}
    if(mode!=='list'&&mode!=='status')trust.endpoint=releaseEndpoint
    return {root,trust}
  }catch{return {}}
}

async function launch(argv){
  const [mode]=argv
  const shortcut=mode==='status'||mode==='auth'
  if(shortcut){
    if(argv.length!==1)throw Error()
    argv=['call',mode==='auth'?'achoo_connect':'achoo_setup','--profile','doubao-work']
  }
  const {main}=await loadRuntime(updates(mode))
  if(mode==='serve')return main(argv)
  let data=''
  const input=shortcut?Readable.from(['{}']):process.stdin
  await main(argv,{input,output:{write(chunk){data+=chunk}}})
  const result=JSON.parse(data)
  process.stdout.write(JSON.stringify(result)+'\n')
  if(result.ok===false){
    process.stderr.write('Achoo Engine 未完成操作，请核对返回的错误及原单状态。\n')
    process.exitCode=1
  }
}

launch(process.argv.slice(2)).catch(()=>{
  process.stderr.write('Achoo Engine 无法核实本次操作。请检查安装并查原单，不要重复提交。\n')
  process.exitCode=1
})
