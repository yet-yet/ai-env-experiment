# 用指定配置启动 qingdun-core 服务，供评测使用
param(
  [string]$Version = "baseline",
  [string]$BaseUrl = "https://api.deepseek.com",
  [string]$Model = "deepseek-chat",
  [string]$KeyFile = "D:\work\软件应用开发\agent\.env.local"
)

$envFile = $KeyFile
$key = ((Get-Content $envFile -Encoding UTF8) | Where-Object { $_ -match '^LLM_API_KEY=' }) -replace '^LLM_API_KEY=', ''

$env:LLM_BASE_URL = $BaseUrl
$env:LLM_MODEL = $Model
$env:LLM_API_KEY = $key
$env:GUARD_VERSION = "v2"
$env:PORT = "4173"

# 各版本的开关
switch ($Version) {
  "baseline" { $env:AI_GROUNDING_V2 = "0"; $env:AI_CATEGORY_GUARD = "0" }
  "r1"       { $env:AI_GROUNDING_V2 = "1"; $env:AI_CATEGORY_GUARD = "0" }
  "r2"       { $env:AI_GROUNDING_V2 = "1"; $env:AI_CATEGORY_GUARD = "1" }
}

# 停掉旧服务
Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -like '*src/server.mjs*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 800

$p = Start-Process -FilePath "node" -ArgumentList "src/server.mjs" `
  -WorkingDirectory "D:\work\软件应用开发\qingdun-core" -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 3

$health = curl.exe -sS -o NUL -w "%{http_code}" http://127.0.0.1:4173/api/ai/tasks
"已启动 pid=$($p.Id) 版本=$Version 模型=$Model 接口=$health"