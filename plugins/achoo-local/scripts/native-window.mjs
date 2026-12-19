// 固定脚本与展示数据分开。原稿只写入只读纯文本控件，费用和核准按钮独立显示。
const windows=String.raw`
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
if(![Environment]::UserInteractive){throw 'No desktop'}
$reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.UTF8Encoding]::new($false,$true))
$p=$reader.ReadToEnd() | ConvertFrom-Json
$reader.Dispose()
Add-Type -AssemblyName PresentationFramework
$dialog=[Windows.Markup.XamlReader]::Parse(@"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        Title="Achoo Engine" WindowStartupLocation="CenterScreen" Width="610" Height="590"
        MinWidth="365" MinHeight="410" FontSize="15" UseLayoutRounding="True">
  <Grid Margin="22">
    <Grid.RowDefinitions>
      <RowDefinition Height="Auto"/><RowDefinition Height="Auto"/>
      <RowDefinition Height="*"/><RowDefinition Height="Auto"/>
    </Grid.RowDefinitions>
    <TextBlock Name="Summary" TextWrapping="Wrap" FontSize="22" FontWeight="SemiBold"/>
    <TextBlock Name="Info" Grid.Row="1" TextWrapping="Wrap" Margin="0,12,0,16" LineHeight="23"/>
    <TextBox Name="Draft" Grid.Row="2" IsReadOnly="True" IsUndoEnabled="False" AllowDrop="False"
             TextWrapping="Wrap" VerticalScrollBarVisibility="Auto" HorizontalScrollBarVisibility="Disabled"
             VerticalContentAlignment="Top" Padding="12" AcceptsReturn="True"/>
    <StackPanel Grid.Row="3" Orientation="Horizontal" HorizontalAlignment="Right" Margin="0,16,0,0">
      <Button Name="Cancel" Padding="18,8" IsCancel="True" Content="取消"/>
      <Button Name="Accept" Margin="12,0,0,0" Padding="18,8" IsDefault="False"/>
    </StackPanel>
  </Grid>
</Window>
"@)
$dialog.FindName('Summary').Text=$p.summary
$dialog.FindName('Info').Text=$p.info
$accept=$dialog.FindName('Accept')
$cancel=$dialog.FindName('Cancel')
$body=$dialog.FindName('Draft')
$area=[Windows.SystemParameters]::WorkArea
if($p.accept){
  $dialog.Title='Achoo Engine · 本人确认'
  $dialog.Height=[Math]::Min(590,$area.Height)
  $dialog.Width=[Math]::Min(610,$area.Width)
  $body.Text=$p.body
  $accept.Content=$p.accept
  $accept.Add_Click({$dialog.DialogResult=$true})
  $dialog.Add_ContentRendered({[void]$cancel.Focus()})
}else{
  $body.Visibility='Collapsed'
  $accept.Visibility='Collapsed'
  $cancel.Content='关闭提示'
  $dialog.WindowStartupLocation='Manual'
  $dialog.Topmost=$true
  $dialog.ShowActivated=$false
  $dialog.ResizeMode='NoResize'
  $dialog.MinHeight=0
  $dialog.Width=390
  $dialog.Height=260
  $dialog.Left=$area.Right-$dialog.Width-16
  $dialog.Top=$area.Bottom-$dialog.Height-16
}
$result=$dialog.ShowDialog()
if(!$p.accept){[Console]::Write('dismiss')}
elseif($result -eq $true){[Console]::Write('approve')}
else{[Console]::Write('cancel')}
`

const mac=String.raw`
// 由 JXA 加载 macOS 系统框架。
var framework='AppKit'
ObjC.import(framework)
function run(){
  var input=$.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile
  var p=JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(input,$.NSUTF8StringEncoding)))
  var app=$.NSApplication.sharedApplication
  var alert=$.NSAlert.alloc.init
  alert.messageText='Achoo Engine  ·  '+p.summary
  alert.informativeText=p.info
  var cancel=alert.addButtonWithTitle(p.accept?'取消':'关闭提示')
  cancel.keyEquivalent='\u001b'
  if(p.accept){
    var scroll=$.NSScrollView.alloc.initWithFrame($.NSMakeRect(0,0,460,224))
    scroll.hasVerticalScroller=true
    scroll.hasHorizontalScroller=false
    var size=scroll.contentSize
    var text=$.NSTextView.alloc.initWithFrame($.NSMakeRect(0,0,size.width,size.height))
    text.minSize=$.NSMakeSize(0,size.height)
    text.maxSize=$.NSMakeSize(10000000,10000000)
    text.verticallyResizable=true
    text.horizontallyResizable=false
    text.autoresizingMask=$.NSViewWidthSizable
    text.textContainer.containerSize=$.NSMakeSize(size.width,10000000)
    text.textContainer.widthTracksTextView=true
    text.richText=false
    text.editable=false
    text.automaticLinkDetectionEnabled=false
    text.font=$.NSFont.systemFontOfSize(14)
    text.string=p.body
    scroll.documentView=text
    alert.accessoryView=scroll
    var approve=alert.addButtonWithTitle(p.accept)
    approve.keyEquivalent=''
    alert.window.defaultButtonCell=null
    app.activateIgnoringOtherApps(true)
  }else{
    alert.window.level=$.NSFloatingWindowLevel
  }
  var action=alert.runModal
  if(!p.accept)return 'dismiss'
  return typeof action==='number'&&action===$.NSAlertSecondButtonReturn?'approve':'cancel'
}
`

export function windowCommand(platform){
  if(platform==='win32'){
    const win='C:\\Windows'
    return [win+'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile','-NoLogo','-NonInteractive','-STA','-EncodedCommand',Buffer.from(windows,'utf16le').toString('base64')],
      {cwd:win,env:{SystemRoot:win,WINDIR:win,PATH:win+'\\System32;'+win}}]
  }
  if(platform==='darwin')return ['/usr/bin/osascript',['-l','JavaScript','-e',mac],{
    cwd:'/',env:{PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8'}}]
  throw Error('No desktop')
}
