# 打包最终提交 ZIP：源码 + 最终 PDF + PPT + 演示视频（若已录制）
param(
  [string]$Root = "D:\work\软件应用开发",
  [string]$Name = "软工2班-24111302097-蔡春阳-最终个人软件",
  [switch]$AllowMissingVideo
)

$ErrorActionPreference = "Stop"
$stage = Join-Path $env:TEMP ("pack-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
New-Item -ItemType Directory -Force $stage | Out-Null

function Copy-Tree($src, $dst, [string[]]$excludeDirs, [string[]]$excludeFiles) {
  if (-not (Test-Path $src)) { return }
  $items = Get-ChildItem $src -Recurse -File -Force
  foreach ($f in $items) {
    $rel = $f.FullName.Substring($src.Length).TrimStart('\')
    $skip = $false
    foreach ($d in $excludeDirs) {
      if ($rel -match "(^|\\)$([regex]::Escape($d))(\\)") { $skip = $true; break }
    }
    foreach ($pat in $excludeFiles) {
      if ($f.Name -like $pat) { $skip = $true; break }
    }
    if ($skip) { continue }
    $target = Join-Path $dst $rel
    New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
    Copy-Item $f.FullName $target -Force
  }
}

# ---- 源代码 ----
foreach ($proj in "qingdun-core", "guard", "rag", "prototype", "tests") {
  $src = Join-Path $Root $proj
  if (Test-Path $src) {
    Copy-Tree $src (Join-Path $stage $proj) `
      -excludeDirs @("node_modules", ".git") `
      -excludeFiles @(".env.local", ".env", "*.tmp", "db.json", "ai-tasks.json")
    Write-Output "已放入源码：$proj"
  }
}

# 运行时数据目录保留空壳，避免首次启动报错
foreach ($proj in "qingdun-core") {
  New-Item -ItemType Directory -Force (Join-Path $stage "$proj\data") | Out-Null
}

# ---- 文档与演示 ----
$docs = @(
  "软工2班-24111302097-蔡春阳-最终个人软件设计与实现.pdf",
  "软工2班-24111302097-蔡春阳-答辩PPT.pptx",
  "软工2班-24111302097-蔡春阳-演示视频.mp4"
)
$missing = @()
foreach ($d in $docs) {
  $p = Join-Path $Root $d
  if (Test-Path $p) { Copy-Item $p (Join-Path $stage $d) -Force; Write-Output "已放入：$d" }
  else { $missing += $d }
}

if ($missing.Count -gt 0) {
  Write-Output "缺少：$($missing -join '、')"
  if (-not $AllowMissingVideo) { throw "有必需文件缺失，打包中止（加 -AllowMissingVideo 可跳过视频）" }
}

# ---- 启动说明 ----
$readme = @"
青盾 · 最终个人软件
软工2班 24111302097 蔡春阳

一、环境
  Node.js 20 以上，无需安装第三方依赖，无需数据库。

二、配置
  把 guard\.env.example 复制为 guard\.env.local，填入
    LLM_BASE_URL=模型服务地址（OpenAI 兼容，需带 /v1）
    LLM_MODEL=模型名
    LLM_API_KEY=密钥
  复核功能需要另设环境变量 REVIEW_TOKEN（页面左侧要填同一个值）。

三、启动
  cd qingdun-core
  `$env:REVIEW_TOKEN="自定值"
  node src/server.mjs
  浏览器打开 http://127.0.0.1:4173       基础功能
              http://127.0.0.1:4173/ai.html  内容判定

四、自测
  cd qingdun-core; node --test                     单元测试（8 个）
  在解压目录执行 node tests/check.mjs base        安全测试（14 项，录制回放，不消耗额度）
  cd qingdun-core; node eval/run.mjs --version check   评测（16 条，需要可用模型）

五、目录
  qingdun-core/  基础功能 + AI 集成（src、public、test、eval）
  guard/         AI 判定原型（Prompt、schema、检索、评测样例）
  prototype/     界面原型（HTML，可直接双击打开）
  tests/         安全测试与录制回放数据
  最终个人软件设计与实现.pdf / 答辩PPT.pptx / 演示视频.mp4

六、仓库
  https://github.com/yet-yet/ai-env-experiment
  最终提交 3f105c6
"@
$readme | Out-File -FilePath (Join-Path $stage "启动说明.txt") -Encoding UTF8

# ---- 压缩 ----
$out = Join-Path $Root "$Name.zip"
if (Test-Path $out) { Remove-Item $out -Force }
Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $out -CompressionLevel Optimal
$mb = [math]::Round((Get-Item $out).Length / 1MB, 2)
Write-Output ("压缩包：{0}（{1} MB）" -f $out, $mb)
if ($mb -gt 50) { Write-Output "⚠ 超过 50 MB 上限，需要压缩视频或精简源码" }
Remove-Item $stage -Recurse -Force
Write-Output "完成。"