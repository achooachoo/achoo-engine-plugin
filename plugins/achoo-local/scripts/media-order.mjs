import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const run=promisify(execFile)

// 只收用途、类型和叶文件名的 JSON。控件使用纯文本，回执只含位置编号。
const windows=`
$ErrorActionPreference='Stop'
$reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.UTF8Encoding]::new($false,$true))
$rows=ConvertFrom-Json -InputObject $reader.ReadToEnd()
$reader.Dispose()
Add-Type -AssemblyName System.Windows.Forms
$form=[Windows.Forms.Form]::new()
$tip=[Windows.Forms.ToolTip]::new()
try{
  $form.Text='Achoo Engine · 核对素材顺序'
  $form.StartPosition='CenterScreen'
  $form.FormBorderStyle='FixedDialog'
  $form.MaximizeBox=$false
  $form.MinimizeBox=$false
  $form.Font=[Drawing.SystemFonts]::MessageBoxFont
  $h=[Math]::Max(32,$form.Font.Height+14)
  $height=[Math]::Min(116+$h*$rows.Count,[Windows.Forms.Screen]::PrimaryScreen.WorkingArea.Height-60)
  $form.ClientSize=[Drawing.Size]::new(610,$height)
  $info=[Windows.Forms.Label]::new()
  $info.SetBounds(16,14,578,40)
  $info.Text='序号按本次待上传的素材计算。用下拉列表调整，每个文件只能使用一次。'
  $form.Controls.Add($info)
  $panel=[Windows.Forms.Panel]::new()
  $panel.SetBounds(16,54,578,$height-112)
  $panel.AutoScroll=$true
  $form.Controls.Add($panel)
  $menus=@()
  for($i=0;$i -lt $rows.Count;$i++){
    $label=[Windows.Forms.Label]::new()
    $label.SetBounds(0,$h*$i+4,95,$h-4)
    $label.Text=$rows[$i].label
    $panel.Controls.Add($label)
    $menu=[Windows.Forms.ComboBox]::new()
    $menu.SetBounds(96,$h*$i,452,$h-2)
    $menu.DropDownStyle='DropDownList'
    $menu.AccessibleName=$rows[$i].label
    $indices=@()
    $menu.Add_SelectedIndexChanged({$tip.SetToolTip($this,[string]$this.SelectedItem)})
    for($j=0;$j -lt $rows.Count;$j++){
      if($rows[$i].group -ne $rows[$j].group){continue}
      $indices+=$j
      $added=$menu.Items.Add([string]$rows[$j].name)
      if($i -eq $j){$menu.SelectedIndex=$added}
    }
    $menu.Tag=$indices
    $panel.Controls.Add($menu)
    $menus+=$menu
  }
  $cancel=[Windows.Forms.Button]::new()
  $cancel.Text='取消'
  $cancel.SetBounds(354,$height-45,100,32)
  $cancel.DialogResult='Cancel'
  $form.CancelButton=$cancel
  $form.Controls.Add($cancel)
  $ok=[Windows.Forms.Button]::new()
  $ok.Text='按此顺序上传'
  $ok.SetBounds(466,$height-45,128,32)
  $ok.Add_Click({
    $order=@()
    foreach($m in $menus){
      if($m.SelectedIndex -lt 0){return}
      $id=$m.Tag[$m.SelectedIndex]
      if($order -contains $id){
        $info.Text='有文件被重复选择。请将每项分配到不同文件，或取消后重新选择。'
        return
      }
      $order+=$id
    }
    $form.Tag=$order
    $form.DialogResult='OK'
  })
  $form.Controls.Add($ok)
  $form.Add_Shown({[void]$cancel.Focus()})
  if($form.ShowDialog() -eq [Windows.Forms.DialogResult]::OK){
    [Console]::Write((ConvertTo-Json -InputObject $form.Tag -Compress))
  }else{[Console]::Write('[]')}
}finally{$tip.Dispose();$form.Dispose()}
`

const mac=String.raw`
// 由 JXA 加载 macOS 系统框架。
var framework='AppKit'
ObjC.import(framework)
function run(){
  var input=$.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile
  var rows=JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(input,$.NSUTF8StringEncoding)))
  var alert=$.NSAlert.alloc.init
  alert.messageText='Achoo Engine · 核对素材顺序'
  alert.informativeText='序号按本次待上传的素材计算。用下拉列表调整，每个文件只能使用一次。'
  var height=rows.length*32,menus=[],indices=[]
  var view=$.NSView.alloc.initWithFrame($.NSMakeRect(0,0,470,height))
  for(var i=0;i<rows.length;i++){
    var y=height-32*(i+1)
    var label=$.NSTextField.labelWithString(rows[i].label)
    label.frame=$.NSMakeRect(0,y+5,90,19)
    view.addSubview(label)
    var menu=$.NSPopUpButton.alloc.initWithFramePullsDown($.NSMakeRect(90,y,380,28),false)
    var ids=[]
    for(var j=0;j<rows.length;j++){
      if(rows[i].group!==rows[j].group)continue
      menu.addItemWithTitle(rows[j].name)
      menu.itemAtIndex(ids.length).toolTip=rows[j].name
      if(i===j)menu.selectItemAtIndex(ids.length)
      ids.push(j)
    }
    view.addSubview(menu)
    menus.push(menu)
    indices.push(ids)
  }
  alert.accessoryView=view
  alert.addButtonWithTitle('取消').keyEquivalent='\u001b'
  alert.addButtonWithTitle('按此顺序上传').keyEquivalent=''
  alert.window.defaultButtonCell=null
  $.NSApplication.sharedApplication.activateIgnoringOtherApps(true)
  while(alert.runModal===$.NSAlertSecondButtonReturn){
    var order=[]
    for(var k=0;k<menus.length;k++){
      var index=indices[k][menus[k].indexOfSelectedItem]
      if(typeof index!=='number'||order.indexOf(index)!==-1)break
      order.push(index)
    }
    if(order.length===rows.length)return JSON.stringify(order)
    alert.informativeText='有文件被重复选择。请将每项分配到不同文件，或取消后重新选择。'
  }
  return '[]'
}
`

export async function arrangeFiles(rows){
  let task
  const options={windowsHide:true,shell:false,timeout:120000,maxBuffer:4096,encoding:'utf8'}
  if(process.platform==='win32'){
    const win='C:\\Windows',exe=win+'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
    const env={SystemRoot:win,WINDIR:win,PATH:win+'\\System32;'+win}
    task=run(exe,['-NoProfile','-NoLogo','-NonInteractive','-STA','-Command',windows],{...options,cwd:win,env})
  }else if(process.platform==='darwin'){
    const env={PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8'}
    task=run('/usr/bin/osascript',['-l','JavaScript','-e',mac],{...options,cwd:'/',env})
  }else throw Error('PICKER_UNAVAILABLE')
  task.child.stdin.on('error',()=>{})
  task.child.stdin.end(JSON.stringify(rows))
  return JSON.parse((await task).stdout)
}
