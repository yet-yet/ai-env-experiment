param([string]$Title = "UIA_TEST")
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class Win32Uia {
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr p);
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool SetWindowText(IntPtr h, string s);
}
"@
$token = "UIATOKEN" + [guid]::NewGuid().ToString("N").Substring(0,6)
$enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("`$Host.UI.RawUI.WindowTitle='$token'; Write-Host 'ALPHA-LINE-ONE'; Write-Host 'BETA-LINE-TWO'; Write-Host 'GAMMA 3.14'"))
$p = Start-Process powershell.exe -ArgumentList "-NoLogo","-NoProfile","-NoExit","-EncodedCommand",$enc -PassThru
Start-Sleep -Seconds 4
$hwnd = [IntPtr]::Zero
$script:h2 = [IntPtr]::Zero
$cb = [Win32Uia+EnumProc]{
  param($h,$l)
  $sb = New-Object System.Text.StringBuilder 512
  [Win32Uia]::GetWindowText($h,$sb,512) | Out-Null
  if ($sb.ToString() -eq $token) { $script:h2 = $h; return $false }
  return $true
}
[Win32Uia]::EnumWindows($cb,[IntPtr]::Zero) | Out-Null
$hwnd = $script:h2
Write-Output "hwnd=$hwnd"
if ($hwnd -ne [IntPtr]::Zero) {
  $el = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
  Write-Output ("name=" + $el.Current.Name)
  $tp = $el.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern)
  $txt = $tp.DocumentRange.GetText(-1)
  Write-Output "----TEXT----"
  Write-Output $txt
  Write-Output "----END----"
}
Get-Process -Id $p.Id -ErrorAction SilentlyContinue | Stop-Process -Force