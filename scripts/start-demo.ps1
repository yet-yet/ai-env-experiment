# 一键启动演示环境：配好模型参数、复核凭据，启动服务并打开浏览器
param(
  [int]$Port = 4173,
  [string]$ReviewToken = "112233",
  [switch]$NoBrowser,
  [switch]$Clean
)

$ErrorActionPreference = "Stop"
$root = "D:\work\软件应用开发"
$proj = Join-Path $root "qingdun-core"

# ---- 1. 模型配置：优先用环境变量，其次读 agent/.env.local（其中是 DeepSeek 官方密钥）----
$envFile = Join-Path $root "agent\.env.local"
$fileEnv = @{}
if (Test-Path $envFile) {
  foreach ($line in Get-Content $envFile -Encoding UTF8) {
    if ($line -match '^\s*([A-Z_]+)\s*=\s*(.+)$') { $fileEnv[$Matches[1]] = $Matches[2].Trim() }
  }
}

if (-not $env:LLM_API_KEY) {
  if ($fileEnv['LLM_API_KEY']) {
    $env:LLM_API_KEY = $fileEnv['LLM_API_KEY']
    $env:LLM_BASE_URL = if ($fileEnv['LLM_BASE_URL']) { $fileEnv['LLM_BASE_URL'] } else { "https://api.deepseek.com" }
    $env:LLM_MODEL = if ($fileEnv['LLM_MODEL']) { $fileEnv['LLM_MODEL'] } else { "deepseek-chat" }
  } else {
    Write-Output "没找到模型密钥：请先设置环境变量 LLM_API_KEY、LLM_BASE_URL、LLM_MODEL"
    exit 1
  }
}

# ---- 2. 最终版本的行为开关 ----
$env:AI_GROUNDING_V2 = "1"
$env:AI_CATEGORY_GUARD = "1"
$env:REVIEW_TOKEN = $ReviewToken
$env:PORT = "$Port"

# ---- 3. 停掉旧进程、清空演示数据 ----
Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -like '*src/server.mjs*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 500

$dataDir = Join-Path $proj "data"
if ($Clean) {
  Remove-Item (Join-Path $dataDir "ai-tasks.json") -Force -ErrorAction SilentlyContinue
  Remove-Item (Join-Path $dataDir "db.json") -Force -ErrorAction SilentlyContinue
  Write-Output "已清空演示数据"
}

# ---- 4. 启动 ----
$p = Start-Process -FilePath "node" -ArgumentList "src/server.mjs" `
  -WorkingDirectory $proj -PassThru -WindowStyle Hidden

$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Milliseconds 400
  try {
    $code = curl.exe -sS -o NUL -w "%{http_code}" "http://127.0.0.1:$Port/api/state"
    if ($code -eq "200") { $ok = $true; break }
  } catch { }
}

if (-not $ok) {
  Write-Output "服务没起来，检查是否端口被占用：node src/server.mjs 手动跑一次看报错"
  exit 1
}

$masked = if ($env:LLM_API_KEY.Length -gt 12) { $env:LLM_API_KEY.Substring(0,6) + "…" + $env:LLM_API_KEY.Substring($env:LLM_API_KEY.Length-4) } else { "***" }
Write-Output "服务已启动 pid=$($p.Id) 端口=$Port"
Write-Output "模型：$($env:LLM_MODEL) @ $($env:LLM_BASE_URL)　密钥：$masked"
Write-Output "复核凭据：$ReviewToken（页面左侧「家长复核凭据」填这个）"
Write-Output "基础功能：http://127.0.0.1:$Port/"
Write-Output "内容判定：http://127.0.0.1:$Port/ai.html"

if (-not $NoBrowser) {
  Start-Process "http://127.0.0.1:$Port/"
  Start-Sleep -Milliseconds 800
  Start-Process "http://127.0.0.1:$Port/ai.html"
}
Write-Output "关闭服务：Get-Process node | Where-Object { `$_.Id -eq $($p.Id) } | Stop-Process -Force"