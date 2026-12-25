# 打开一个真实的 PowerShell 控制台窗口，执行命令，然后把窗口内容截成 PNG。
# 用法：
#   powershell -File scripts/report/shot-console.ps1 -Out 素材\xxx.png -Command "node --version"
param(
  [Parameter(Mandatory = $true)][string]$Out,
  [Parameter(Mandatory = $true)][string]$Command,
  [int]$Width = 1180,
  [int]$Height = 700,
  [int]$X = 40,
  [int]$Y = 30,
  [int]$WaitMs = 1500,
  [string]$WindowTitle = "Windows PowerShell",
  [string]$TextOut = "",
  [string]$WorkDir = "D:\work\软件应用开发"
)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class Win32Shot2 {
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr p);
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool SetWindowText(IntPtr h, string s);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("shcore.dll")] public static extern int SetProcessDpiAwareness(int v);
  public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
try { [Win32Shot2]::SetProcessDpiAwareness(2) | Out-Null } catch {}

$token = "SHOTTOKEN" + [guid]::NewGuid().ToString("N").Substring(0, 8)
$inner = @"
`$Host.UI.RawUI.WindowTitle = '$token'
Set-Location '$WorkDir'
$Command
"@
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))
$p = Start-Process -FilePath "powershell.exe" `
  -ArgumentList "-NoLogo", "-NoProfile", "-NoExit", "-EncodedCommand", $encoded `
  -PassThru

$hwnd = [IntPtr]::Zero
for ($i = 0; $i -lt 80; $i++) {
  Start-Sleep -Milliseconds 250
  $script:foundHwnd = [IntPtr]::Zero
  $cb = [Win32Shot2+EnumProc]{
    param($h, $l)
    $sb = New-Object System.Text.StringBuilder 512
    [Win32Shot2]::GetWindowText($h, $sb, 512) | Out-Null
    if ($sb.ToString() -eq $token) { $script:foundHwnd = $h; return $false }
    return $true
  }
  [Win32Shot2]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
  if ($script:foundHwnd -ne [IntPtr]::Zero) { $hwnd = $script:foundHwnd; break }
}
if ($hwnd -eq [IntPtr]::Zero) {
  Get-Process -Id $p.Id -ErrorAction SilentlyContinue | Stop-Process -Force
  throw "未找到控制台窗口"
}

[Win32Shot2]::ShowWindow($hwnd, 9) | Out-Null
[Win32Shot2]::SetWindowText($hwnd, $WindowTitle) | Out-Null
[Win32Shot2]::SetWindowPos($hwnd, [IntPtr](-1), $X, $Y, $Width, $Height, 0x0040) | Out-Null
[Win32Shot2]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Milliseconds $WaitMs

$rect = New-Object Win32Shot2+RECT
[Win32Shot2]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
$w = $rect.Right - $rect.Left
$h = $rect.Bottom - $rect.Top
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($rect.Left, $rect.Top, 0, 0, (New-Object System.Drawing.Size $w, $h))
$full = [System.IO.Path]::GetFullPath($Out)
New-Item -ItemType Directory -Force (Split-Path $full) | Out-Null
$bmp.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

[Win32Shot2]::SetWindowPos($hwnd, [IntPtr](-2), $X, $Y, $Width, $Height, 0x0040) | Out-Null
if ($TextOut) {
  $dump = [System.IO.Path]::GetFullPath($TextOut)
  New-Item -ItemType Directory -Force (Split-Path $dump) | Out-Null
  & "$PSScriptRoot\read-console.ps1" -TargetPid $p.Id -Out $dump | Out-Null
}
Start-Sleep -Milliseconds 200
Get-Process -Id $p.Id -ErrorAction SilentlyContinue | Stop-Process -Force
Write-Output "$full  ${w}x${h}"