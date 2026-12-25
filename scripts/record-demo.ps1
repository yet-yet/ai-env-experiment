# 录制演示视频（全屏 + 麦克风），录完按 q 停止
# 用法：powershell -File scripts\record-demo.ps1            （交互：按回车开始，按 q 结束）
#       powershell -File scripts\record-demo.ps1 -Duration 3 -Out test.mp4   （测试：录 3 秒自动停）
param(
  [string]$Mic = "",
  [int]$Duration = 0,
  [string]$Out = "",
  [switch]$NoWait
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$ff = "D:\大肥鱼\ffmpeg\ffmpeg-master-latest-win64-gpl\bin\ffmpeg.exe"
if (-not (Test-Path $ff)) { throw "找不到 ffmpeg：$ff" }

if (-not $Out) { $Out = Join-Path $root "软工2班-24111302097-蔡春阳-演示视频.mp4" }
if (-not [System.IO.Path]::IsPathRooted($Out)) { $Out = Join-Path $root $Out }

# 自动挑麦克风：优先耳机麦，没有就用内置阵列麦
if (-not $Mic) {
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $devs = & $ff -hide_banner -list_devices true -f dshow -i dummy 2>&1 | Out-String
  $ErrorActionPreference = $prev
  if ($devs -match '麦克风 \(iKF-V11 Pro') { $Mic = "麦克风 (iKF-V11 Pro(7.1))" }
  elseif ($devs -match '麦克风阵列 \(Realtek') { $Mic = "麦克风阵列 (Realtek(R) Audio)" }
  else { throw "没找到可用麦克风，请手动指定 -Mic 参数" }
}

Write-Output "=============================================="
Write-Output "  青盾 · 演示视频录制"
Write-Output "=============================================="
Write-Output "麦克风：$Mic"
Write-Output "输出到：$Out"

if ($Duration -gt 0) {
  $args = @("-y","-hide_banner","-loglevel","error",
    "-f","gdigrab","-framerate","30","-i","desktop",
    "-f","dshow","-i","audio=$Mic",
    "-t",$Duration,
    "-vf","scale=1280:-2",
    "-c:v","libx264","-preset","veryfast","-crf","23","-maxrate","900k","-bufsize","1800k","-pix_fmt","yuv420p",
    "-c:a","aac","-b:a","96k","-shortest", $Out)
  & $ff @args
} else {
  Write-Output ""
  Write-Output "【准备】"
  Write-Output "  1. 先把 PowerPoint 放映和浏览器两个页面都准备好"
  Write-Output "  2. 关掉微信、QQ 和通知"
  Write-Output ""
  if (-not $NoWait) { Read-Host "准备好后按回车开始录制" | Out-Null }
  Write-Output "开始录制……（录完回到这个窗口按 q 停止）"
  & $ff -y -hide_banner -loglevel warning -stats `
    -f gdigrab -framerate 30 -i desktop `
    -f dshow -i "audio=$Mic" `
    -vf "scale=1280:-2" `
    -c:v libx264 -preset veryfast -crf 23 -maxrate 900k -bufsize 1800k -pix_fmt yuv420p `
    -c:a aac -b:a 96k -shortest $Out
}

if (Test-Path $Out) {
  $mb = [math]::Round((Get-Item $Out).Length / 1MB, 2)
  Write-Output ""
  Write-Output "录制完成：$Out（$mb MB）"
  $prev = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $dur = & $ff -hide_banner -i $Out 2>&1 | Select-String -Pattern 'Duration' | Select-Object -First 1
  $ErrorActionPreference = $prev
  if ($dur) { Write-Output $dur.Line.Trim() }
} else {
  Write-Output "没有生成文件，请检查上面的报错"
}
if ($Duration -le 0) { Read-Host "按回车关闭本窗口" | Out-Null }