# 截取一个真实桌面窗口（例如 VS Code、浏览器），窗口标题用 -TitleLike 模糊匹配。
# 用法：
#   powershell -File scripts/report/shot-window.ps1 -Out 素材\vscode.png -TitleLike "Visual Studio Code"
#   powershell -File scripts/report/shot-window.ps1 -Out 素材\vscode.png -TitleLike "Visual Studio Code" -Launch "code --new-window D:\work\软件应用开发\ai-env-demo"
param(
  [Parameter(Mandatory = $true)][string]$Out,
  [Parameter(Mandatory = $true)][string]$TitleLike,
  [int]$Width = 1240,
  [int]$Height = 780,
  [int]$X = 40,
  [int]$Y = 30,
  [int]$WaitMs = 2500,
  [string]$Launch = "",
  [int]$LaunchWaitMs = 20000,
  [string]$Keys = ""
)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class Win32Win {
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr p);
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("shcore.dll")] public static extern int SetProcessDpiAwareness(int v);
  public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
try { [Win32Win]::SetProcessDpiAwareness(2) | Out-Null } catch {}

if ($Launch) {
  Start-Process -FilePath "cmd.exe" -ArgumentList "/c", $Launch -WindowStyle Hidden | Out-Null
}

function Find-Window([string]$like) {
  $script:match = [IntPtr]::Zero
  $script:want = $like
  $cb = [Win32Win+EnumProc]{
    param($h, $l)
    if (-not [Win32Win]::IsWindowVisible($h)) { return $true }
    $sb = New-Object System.Text.StringBuilder 512
    [Win32Win]::GetWindowText($h, $sb, 512) | Out-Null
    if ($sb.ToString() -like "*$($script:want)*") { $script:match = $h; return $false }
    return $true
  }
  [Win32Win]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
  return $script:match
}

$hwnd = [IntPtr]::Zero
$deadline = [DateTime]::Now.AddMilliseconds($LaunchWaitMs)
do {
  $hwnd = Find-Window $TitleLike
  if ($hwnd -ne [IntPtr]::Zero) { break }
  Start-Sleep -Milliseconds 500
} while ([DateTime]::Now -lt $deadline)
if ($hwnd -eq [IntPtr]::Zero) { throw "未找到标题包含 $TitleLike 的窗口" }

[Win32Win]::ShowWindow($hwnd, 9) | Out-Null
[Win32Win]::SetWindowPos($hwnd, [IntPtr](-1), $X, $Y, $Width, $Height, 0x0040) | Out-Null
[Win32Win]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Milliseconds 400
if ($Keys) {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.SendKeys]::SendWait($Keys)
}
Start-Sleep -Milliseconds $WaitMs

$rect = New-Object Win32Win+RECT
[Win32Win]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
$w = $rect.Right - $rect.Left
$h = $rect.Bottom - $rect.Top
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($rect.Left, $rect.Top, 0, 0, (New-Object System.Drawing.Size $w, $h))
$full = [System.IO.Path]::GetFullPath($Out)
New-Item -ItemType Directory -Force (Split-Path $full) | Out-Null
$bmp.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
[Win32Win]::SetWindowPos($hwnd, [IntPtr](-2), $X, $Y, $Width, $Height, 0x0040) | Out-Null
Write-Output "$full  ${w}x${h}"