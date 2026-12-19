import {readFileSync} from 'node:fs'
import {join} from 'node:path'

export const name='achoo-local'
export const inject=['mcpManager','skills']

const root=join(import.meta.dirname,'..','plugins',name)
const directory=join(root,'skills',name)

function localSkill(){
  const path=join(directory,'SKILL.md')
  const text=readFileSync(path,'utf8').replace(/\r\n/g,'\n')
  const end=text.indexOf('\n---\n')
  const meta=text.slice(0,end)
  const description=meta.match(/^description:[ \t]+(.+)$/m)?.[1].trim()
  const content=text.slice(end+5).trim()
  // 仓库内的统一 SKILL.md 约定首部包含单行名称和简介。
  if(!text.startsWith('---\n')||end<4||meta.match(/^name:[ \t]+(.+)$/m)?.[1].trim()!==name||!description||!content)
    throw new Error('请核对 achoo-local 的 SKILL.md 和插件版本')
  return {name,path,description,content,source:'bundled',resourceBase:{kind:'directory',path:directory}}
}

// 两项注册均由 DSH 当前插件的生命周期托管，停用或卸载时由宿主撤回。
export function apply(ctx){
  if(ctx.mcpManager.list().some(s=>s.name===name&&s.configured)){
    ctx.logger.warn('已存在 achoo-local 连接。已保留原连接，未重复加载 Achoo Engine 及其技能。')
    return
  }
  const skill=localSkill()
  ctx.mcpManager.register(name,{
    transport:'stdio',
    command:process.execPath,
    args:[join(root,'scripts','main.mjs'),'serve','--profile','deepseek-harness'],
    env:process.versions.electron?{ELECTRON_RUN_AS_NODE:'1'}:{},
    toolCallTimeoutMs:360000
  })
  ctx.skills.register(skill)
}
