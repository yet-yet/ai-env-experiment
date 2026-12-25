# 打开真实控制台窗口，把命令逐条输入进去，再截图。
# 这样截图里会同时出现提示符、命令和输出，和真实操作一致。
# 用法：
#   powershell -File shot-typed.ps1 -Out 素材\a.png -ScriptFile .build\cmds.txt
#   （cmds.txt 每行一条命令，空行表示只按一次回车）
param(
  [Parameter(Mandatory = $true)][string]$Out,
  [Parameter(Mandatory = $true)][string]$ScriptFile,
  [int]$Width = 1100,
  [int]$Height = 620,
  [int]$X = 40,
  [int]$Y = 30,
  [int]$StepWaitMs = 1200,
  [string]$TextOut = "",
  [string]$WindowTitle = "Windows PowerShell",
  [string]$WorkDir = "D:\work\软件应用开发"
)
$Commands = @(Get-Content -Path $ScriptFile -Encoding UTF8)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class Win32Typed {
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr p);
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool SetWindowText(IntPtr h, string s);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("shcore.dll")] public static extern int SetProcessDpiAwareness(int v);
  public struct RECT { public int Left, Top, Right, Bottom; }
  public static void TypeChar(IntPtr h, char c) {
    PostMessage(h, 0x0102, (IntPtr)(int)c, (IntPtr)1);
  }
  public static void PressEnter(IntPtr h) {
    PostMessage(h, 0x0100, (IntPtr)0x0D, (IntPtr)1);
    PostMessage(h, 0x0102, (IntPtr)0x0D, (IntPtr)1);
    PostMessage(h, 0x0101, (IntPtr)0x0D, (IntPtr)1);
  }
}
"@
try { [Win32Typed]::SetProcessDpiAwareness(2) | Out-Null } catch {}

$token = "TYPETOKEN" + [guid]::NewGuid().ToString("N").Substring(0, 8)
$inner = "`$Host.UI.RawUI.WindowTitle='$token'; Set-Location '$WorkDir'; Clear-Host"
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))
$p = Start-Process -FilePath "powershell.exe" `
  -ArgumentList "-NoLogo", "-NoProfile", "-NoExit", "-EncodedCommand", $encoded -PassThru

$hwnd = [IntPtr]::Zero
for ($i = 0; $i -lt 80; $i++) {
  Start-Sleep -Milliseconds 250
  $script:foundHwnd = [IntPtr]::Zero
  $cb = [Win32Typed+EnumProc]{
    param($h, $l)
    $sb = New-Object System.Text.StringBuilder 512
    [Win32Typed]::GetWindowText($h, $sb, 512) | Out-Null
    if ($sb.ToString() -eq $token) { $script:foundHwnd = $h; return $false }
    return $true
  }
  [Win32Typed]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
  if ($script:foundHwnd -ne [IntPtr]::Zero) { $hwnd = $script:foundHwnd; break }
}
if ($hwnd -eq [IntPtr]::Zero) {
  Get-Process -Id $p.Id -ErrorAction SilentlyContinue | Stop-Process -Force
  throw "未找到控制台窗口"
}

[Win32Typed]::ShowWindow($hwnd, 9) | Out-Null
[Win32Typed]::SetWindowText($hwnd, $WindowTitle) | Out-Null
[Win32Typed]::SetWindowPos($hwnd, [IntPtr](-1), $X, $Y, $Width, $Height, 0x0040) | Out-Null
[Win32Typed]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Milliseconds 1200

foreach ($cmd in $Commands) {
  & "$PSScriptRoot\inject-console.ps1" -TargetPid $p.Id -Text $cmd | Out-Null
  Start-Sleep -Milliseconds 300
  & "$PSScriptRoot\inject-console.ps1" -TargetPid $p.Id -Enter | Out-Null
  Start-Sleep -Milliseconds $StepWaitMs
}
Start-Sleep -Milliseconds 1200

$rect = New-Object Win32Typed+RECT
[Win32Typed]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
$w = $rect.Right - $rect.Left
$h = $rect.Bottom - $rect.Top
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($rect.Left, $rect.Top, 0, 0, (New-Object System.Drawing.Size $w, $h))
$full = [System.IO.Path]::GetFullPath($Out)
New-Item -ItemType Directory -Force (Split-Path $full) | Out-Null
$bmp.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

if ($TextOut) {
  $dump = [System.IO.Path]::GetFullPath($TextOut)
  New-Item -ItemType Directory -Force (Split-Path $dump) | Out-Null
  & "$PSScriptRoot\read-console.ps1" -TargetPid $p.Id -Out $dump | Out-Null
}

[Win32Typed]::SetWindowPos($hwnd, [IntPtr](-2), $X, $Y, $Width, $Height, 0x0040) | Out-Null
Start-Sleep -Milliseconds 200
Get-Process -Id $p.Id -ErrorAction SilentlyContinue | Stop-Process -Force
Write-Output "$full  ${w}x${h}"