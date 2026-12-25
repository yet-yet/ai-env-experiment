# 往一个已有控制台进程的输入缓冲区写入一行文字，或按一次回车（不影响窗口焦点）。
# 用法：powershell -File inject-console.ps1 -TargetPid 1234 -Text "node --version"
#       powershell -File inject-console.ps1 -TargetPid 1234 -Enter
param(
  [Parameter(Mandatory = $true)][int]$TargetPid,
  [string]$Text = "",
  [switch]$Enter
)
Add-Type -Path (Join-Path $PSScriptRoot "ConInject.cs")
if ($Text) { [ConInject]::Send([uint32]$TargetPid, $Text, $false) }
if ($Enter) { [ConInject]::PressEnter([uint32]$TargetPid) }