import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const run=promisify(execFile)
const labels={reference:'参考图',first:'首帧',last:'尾帧',audio:'音频'}
const win='C:\\Windows'

// 仅向系统对话框提供固定的用途标签，不传来源路径或模型文本。
const windows=`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms
$picker=New-Object System.Windows.Forms.OpenFileDialog
try{
  $picker.Title=$env:ACHOO_PROMPT
  $picker.Filter='Achoo Engine|*.png;*.jpg;*.jpeg;*.webp;*.wav'
  $picker.Multiselect=$true
  $picker.DereferenceLinks=$false
  $picker.RestoreDirectory=$true
  $picker.CheckFileExists=$true
  if($picker.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK){
    [Console]::Write((ConvertTo-Json -InputObject ([string[]]$picker.FileNames) -Compress))
  }else{[Console]::Write('[]')}
}finally{$picker.Dispose()}
`
const mac=`
// 由 JXA 加载 macOS 系统框架。
var framework='AppKit'
ObjC.import(framework)
function run(argv){
  $.NSApplication.sharedApplication.activateIgnoringOtherApps(true)
  var panel=$.NSOpenPanel.openPanel
  panel.message=argv[0]
  panel.canChooseFiles=true
  panel.canChooseDirectories=false
  panel.resolvesAliases=false
  panel.allowsMultipleSelection=true
  panel.allowedFileTypes=$(['png','jpg','jpeg','webp','wav'])
  if(panel.runModal!==$.NSModalResponseOK)return '[]'
  var urls=panel.URLs, paths=[]
  for(var i=0;i<urls.count;i++)paths.push(ObjC.unwrap(urls.objectAtIndex(i).path))
  return JSON.stringify(paths)
}
`

export async function chooseFiles(roles,home){
  const prompt='Achoo Engine · 选取 '+roles.length+' 件素材上传至 Engine，图片和 WAV 自动分组 · '+roles.map(r=>labels[r]).join('、')
  const options={windowsHide:true,shell:false,timeout:120000,maxBuffer:65536,encoding:'utf8'}
  let output
  if(process.platform==='win32'){
    const exe=win+'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
    const env={SystemRoot:win,WINDIR:win,USERPROFILE:home,PATH:win+'\\System32;'+win,ACHOO_PROMPT:prompt}
    output=await run(exe,['-NoProfile','-NoLogo','-NonInteractive','-STA','-Command',windows],{...options,cwd:win,env})
  }else if(process.platform==='darwin'){
    const env={HOME:home,PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8'}
    output=await run('/usr/bin/osascript',['-l','JavaScript','-e',mac,prompt],{...options,cwd:'/',env})
  }else throw Error('PICKER_UNAVAILABLE')
  return JSON.parse(output.stdout)
}
