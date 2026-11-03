// 实验6 图表：SVG → Chrome 无头截图 → PNG；数据读自 agent/runs/ 的真实运行记录
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { C, box, text, arrow, band, svgWrap, renderPng, esc } from "../exp3/diagram-kit.mjs";

const ROOT = path.resolve("D:/work/软件应用开发");
const OUT = path.join(ROOT, "素材");
const RUNS = path.join(ROOT, "agent", "runs");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));

function latestRunFile() {
  // 与图6 的终端截图保持一致：取 runs/demo.log 里记录的那次运行
  const demoLog = path.join(RUNS, "demo.log");
  if (fs.existsSync(demoLog)) {
    const m = fs.readFileSync(demoLog, "utf8").match(/任务编号：(t-[0-9a-z-]+)/);
    if (m) {
      const candidate = path.join(RUNS, `${m[1]}.json`);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  const files = fs
    .readdirSync(RUNS)
    .filter((f) => f.endsWith(".json") && f.startsWith("t-"))
    .map((f) => ({ f, full: path.join(RUNS, f), t: fs.statSync(path.join(RUNS, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const item of files) {
    try {
      const run = readJson(item.full);
      // 优先取正式任务（写 weekly-report.md）的那次运行
      if (run.status === "success" && run.reportPath === "reports/weekly-report.md") return item.full;
    } catch {
      /* 跳过损坏或不完整的记录 */
    }
  }
  for (const item of files) {
    try {
      const run = readJson(item.full);
      if (run.status === "success" && run.steps >= 4 && run.usage?.calls >= 4) return item.full;
    } catch {
      /* 跳过损坏或不完整的记录 */
    }
  }
  throw new Error("runs/ 下没有找到“多步且成功”的运行记录，请先运行 npm run demo");
}

function latestCasesFile() {
  const dirs = fs
    .readdirSync(RUNS)
    .filter((d) => d.startsWith("cases-"))
    .map((d) => ({ d, t: fs.statSync(path.join(RUNS, d)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  if (!dirs.length) throw new Error("runs/ 下没有用例记录，请先运行 npm run cases");
  return path.join(RUNS, dirs[0].d, "cases.json");
}

function readJsonl(file) {
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

function renderHtmlPng({ name, html, w, h, scale = 2 }) {
  const tmp = path.join(ROOT, ".figtmp");
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  const htmlPath = path.join(tmp, `${name}.html`);
  const pngPath = path.join(OUT, `${name}.png`);
  fs.writeFileSync(htmlPath, html, "utf8");
  execFileSync(
    CHROME,
    [
      "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run", "--hide-scrollbars",
      `--user-data-dir=${path.join(tmp, "chrome-profile-e6")}`,
      `--window-size=${w},${h}`,
      `--force-device-scale-factor=${scale}`,
      `--screenshot=${pngPath}`,
      `file:///${htmlPath.replace(/\\/g, "/")}`
    ],
    { stdio: "ignore", timeout: 120000 }
  );
  fs.rmSync(htmlPath, { force: true });
  return pngPath;
}

// ============ 图1：Agent 循环与三个检查点 ============
function fig1() {
  const w = 1000, h = 720;
  const b = [];
  b.push(band({ x: 20, y: 52, w: 700, h: 560, title: "Agent 循环（一步 = 一次模型响应，含它提出的全部工具调用）", fill: "#f8fbfd" }));
  b.push(band({ x: 740, y: 52, w: 240, h: 560, title: "程序侧硬限制", fill: "#fffdf8" }));

  const steps = [
    ["① 接收目标", "目标 + 数据集 + 成功标准（由程序给定）", C.blue, C.blueEdge],
    ["② 组织上下文", "system + 目标 + 历史 tool 结果（不重放全表）", C.blue, C.blueEdge],
    ["③ 模型提出调用请求", "tool_calls：工具名 + JSON 参数", C.green, C.greenEdge],
    ["④ 校验并执行", "白名单 → 参数 Schema → 权限 → 超时执行", C.amber, C.amberEdge],
    ["⑤ 结果回填", "role=tool，含 tool_call_id 与结构化结果/错误", C.blue, C.blueEdge],
    ["⑥ 继续 or 结束", "还有 tool_calls 就回到 ③；否则给最终回答", C.purple, C.purpleEdge]
  ];
  const boxW = 620, boxH = 64, gap = 22;
  steps.forEach((s, i) => {
    const y = 84 + i * (boxH + gap);
    b.push(box({ x: 56, y, w: boxW, h: boxH, text: s[0], sub: [s[1]], fs: 14.5, subFs: 11.5, fill: s[2], edge: s[3], align: "left", pad: 16 }));
    if (i < steps.length - 1) b.push(arrow({ from: [56 + boxW / 2, y + boxH], to: [56 + boxW / 2, y + boxH + gap - 2] }));
  });

  // 回到③的回路
  const lastY = 84 + 5 * (boxH + gap);
  b.push(arrow({ from: [56, lastY + boxH / 2], to: [30, 84 + 2 * (boxH + gap) + boxH / 2], curve: -40, label: "下一轮", labelDx: -6 }));
  b.push(arrow({ from: [56 + boxW, lastY + boxH / 2], to: [740, lastY + boxH / 2], dash: true, label: "结束" }));
  b.push(box({ x: 764, y: lastY + 10, w: 192, h: 44, text: ["结果检查 → 状态"], fs: 12.5, sub: ["success / verify_failed"], fill: C.green, edge: C.greenEdge }));

  // 三个检查点标注
  b.push(text({ x: 764, y: 92, s: "步数 ≤ 12", fs: 13, fill: C.ink, bold: true }));
  b.push(text({ x: 764, y: 112, s: "每步开始前检查总时限", fs: 11.5, fill: C.sub }));
  b.push(text({ x: 764, y: 150, s: "人工确认门", fs: 13, fill: C.ink, bold: true }));
  b.push(text({ x: 764, y: 170, s: "write_report 执行前", fs: 11.5, fill: C.sub }));
  b.push(text({ x: 764, y: 186, s: "拒绝/超时 → 不执行", fs: 11.5, fill: C.sub }));
  b.push(text({ x: 764, y: 224, s: "参数与环境检查", fs: 13, fill: C.ink, bold: true }));
  b.push(text({ x: 764, y: 244, s: "工具名白名单", fs: 11.5, fill: C.sub }));
  b.push(text({ x: 764, y: 260, s: "JSON Schema 校验", fs: 11.5, fill: C.sub }));
  b.push(text({ x: 764, y: 276, s: "路径白名单（data/reports）", fs: 11.5, fill: C.sub }));
  b.push(text({ x: 764, y: 314, s: "超时与重试", fs: 13, fill: C.ink, bold: true }));
  b.push(text({ x: 764, y: 334, s: "模型 60 s／工具 5 s", fs: 11.5, fill: C.sub }));
  b.push(text({ x: 764, y: 350, s: "重试 2 次（仅网络类）", fs: 11.5, fill: C.sub }));
  b.push(text({ x: 764, y: 388, s: "审计日志", fs: 13, fill: C.ink, bold: true }));
  b.push(text({ x: 764, y: 408, s: "每步写 runs/<taskId>.jsonl", fs: 11.5, fill: C.sub }));
  b.push(text({ x: 764, y: 424, s: "密钥遮挡后落盘", fs: 11.5, fill: C.sub }));

  b.push(band({ x: 20, y: 624, w: 960, h: 66, title: "分工", fill: "#f7faf8" }));
  b.push(box({ x: 40, y: 654, w: 450, h: 30, text: ["模型决定：调哪个工具、参数、顺序、何时收尾、报告正文"], fs: 11.5, fill: C.green, edge: C.greenEdge }));
  b.push(box({ x: 510, y: 654, w: 450, h: 30, text: ["程序决定：能调什么、参数合法与否、能否执行、何时停、是否算完成"], fs: 11.5, fill: C.amber, edge: C.amberEdge }));
  return renderPng({ name: "E6-图1-Agent循环与检查点", w, h, svg: svgWrap({ w, h, body: b.join("\n"), title: "图1  Agent 循环与三个检查点（参数校验 / 人工确认 / 停止检查）" }) });
}

// ============ 图2：Harness 模块与职责 ============
function fig2() {
  const w = 1000, h = 560;
  const b = [];
  b.push(band({ x: 20, y: 56, w: 460, h: 300, title: "入口与上下文", fill: "#f8fbfd" }));
  b.push(band({ x: 520, y: 56, w: 460, h: 300, title: "执行与限制", fill: "#fffdf8" }));
  b.push(band({ x: 20, y: 376, w: 960, h: 130, title: "检查与记录", fill: "#f7faf8" }));

  const left = [
    ["cli.mjs", "命令行入口：run / demo / cases / verify", C.blue, C.blueEdge],
    ["harness.mjs", "任务输入 → 上下文 → 循环 → 结束", C.blue, C.blueEdge],
    ["prompt（harness 内）", "system 规则 + 目标 + 必含数字的格式要求", C.grey, C.greyEdge]
  ];
  left.forEach((m, i) => {
    const y = 92 + i * 88;
    b.push(box({ x: 44, y, w: 412, h: 68, text: m[0], sub: [m[1]], fs: 14, subFs: 11.5, fill: m[2], edge: m[3], align: "left", pad: 14 }));
  });

  const right = [
    ["tools/registry.mjs", "白名单分发 + 参数校验 + 工具超时", C.amber, C.amberEdge],
    ["policy.mjs", "自动/需确认/禁止；路径白名单", C.amber, C.amberEdge],
    ["llm.mjs", "模型调用、错误分类、重试与超时", C.amber, C.amberEdge]
  ];
  right.forEach((m, i) => {
    const y = 92 + i * 88;
    b.push(box({ x: 544, y, w: 412, h: 68, text: m[0], sub: [m[1]], fs: 14, subFs: 11.5, fill: m[2], edge: m[3], align: "left", pad: 14 }));
  });
  b.push(arrow({ from: [456, 126], to: [542, 126], label: "调用" }));
  b.push(arrow({ from: [456, 214], to: [542, 214], label: "校验" }));

  const bottom = [
    ["verify.mjs", "独立重算标准答案 → 逐项核对报告", C.green, C.greenEdge],
    ["logger.mjs", "任务编号 + JSONL 审计 + 密钥遮挡", C.green, C.greenEdge],
    ["config.mjs", "限制参数（步数/超时/重试）集中定义", C.grey, C.greyEdge]
  ];
  bottom.forEach((m, i) => {
    const x = 44 + i * 312;
    b.push(box({ x, y: 410, w: 288, h: 76, text: m[0], sub: [m[1]], fs: 13.5, subFs: 11, fill: m[2], edge: m[3], align: "left", pad: 14 }));
  });
  b.push(text({ x: 40, y: 528, s: "关键限制全部落在上排与下排的模块里，提示词只负责“告诉模型怎么做”，不承担强制约束。", fs: 12, fill: C.sub }));
  return renderPng({ name: "E6-图2-Harness模块与职责", w, h, svg: svgWrap({ w, h, body: b.join("\n"), title: "图2  运行时 Harness 的模块划分与职责" }) });
}

// ============ 图3：工具注册表与权限边界 ============
function fig3() {
  const w = 1000, h = 520;
  const b = [];
  const cols = [24, 210, 400, 700, 880];
  b.push(text({ x: cols[0], y: 86, s: "工具", fs: 12.5, fill: C.label, bold: true }));
  b.push(text({ x: cols[1], y: 86, s: "权限", fs: 12.5, fill: C.label, bold: true }));
  b.push(text({ x: cols[2], y: 86, s: "参数约束（Schema 摘要）", fs: 12.5, fill: C.label, bold: true }));
  b.push(text({ x: cols[3], y: 86, s: "访问范围", fs: 12.5, fill: C.label, bold: true }));
  b.push(text({ x: cols[4], y: 86, s: "最长等待", fs: 12.5, fill: C.label, bold: true }));

  const rows = [
    ["list_datasets", "自动", "无参数", "读 data/ 目录清单", "5 s", C.green, C.greenEdge],
    ["query_events", "自动", "dataset 必填；limit 1—50；枚举 app/category", "只读 data/*.csv", "5 s", C.green, C.greenEdge],
    ["aggregate_usage", "自动", "metric{minutes|alarm_count}；groupBy 7 选 1", "只读，纯计算", "5 s", C.green, C.greenEdge],
    ["write_report", "需确认", "filename≤49 且 ^[a-z0-9-]+\\.md$；content≤8000", "只写 reports/*.md", "5 s", C.amber, C.amberEdge]
  ];
  rows.forEach((r, i) => {
    const y = 100 + i * 66;
    b.push(box({ x: 24, y, w: 956, h: 54, text: "", fill: i % 2 ? "#fbfcfd" : C.white, edge: C.thin }));
    b.push(text({ x: cols[0], y: y + 24, s: r[0], fs: 12.5, fill: C.ink, bold: true }));
    b.push(text({ x: cols[0], y: y + 42, s: r[3], fs: 10.5, fill: C.sub }));
    b.push(box({ x: cols[1], y: y + 14, w: 74, h: 26, text: r[1], fs: 11.5, fill: r[5], edge: r[6], bold: true }));
    wrapText(r[2], 44).forEach((line, k) => {
      b.push(text({ x: cols[2], y: y + 22 + k * 15, s: line, fs: 11, fill: C.sub }));
    });
    b.push(text({ x: cols[3], y: y + 24, s: r[4], fs: 11, fill: C.sub }));
    b.push(text({ x: cols[4], y: y + 30, s: r[5] === C.amber ? "5 s（+确认）" : "5 s", fs: 11, fill: C.sub }));
  });

  b.push(band({ x: 24, y: 388, w: 956, h: 110, title: "明确禁止（不提供对应工具，模型无法通过工具名绕过）", fill: "#fdf6f6" }));
  const forb = [
    "执行任意 shell 命令或任意函数名",
    "读写 data/ 与 reports/ 之外的路径（含 ../ 与绝对路径）",
    "写 .md 以外的文件、删除或改名现有文件",
    "访问网络、读取环境变量或密钥"
  ];
  forb.forEach((f, i) => {
    b.push(text({ x: 44 + (i % 2) * 470, y: 424 + Math.floor(i / 2) * 40, s: `× ${f}`, fs: 11.5, fill: "#7a3b3b" }));
  });
  return renderPng({ name: "E6-图3-工具与权限边界", w, h, svg: svgWrap({ w, h, body: b.join("\n"), title: "图3  工具注册表、参数约束与权限边界" }) });
}

function wrapText(s, maxChars) {
  const out = [];
  let cur = "";
  for (const ch of String(s)) {
    cur += ch;
    if (cur.length >= maxChars) {
      out.push(cur);
      cur = "";
    }
  }
  if (cur) out.push(cur);
  return out;
}

// ============ 图4：一次正常运行的步骤时序（真实日志） ============
function fig4() {
  const runFile = latestRunFile();
  const run = readJson(runFile);
  const logFile = path.join(RUNS, `${run.taskId}.jsonl`);
  const events = readJsonl(logFile);
  const modelEvents = events.filter((e) => e.type === "model_response");
  const toolEvents = events.filter((e) => e.type === "tool_result");

  const w = 1000;
  const rowH = 44;
  const h = 150 + modelEvents.length * rowH + 70;
  const b = [];
  const maxLat = Math.max(...modelEvents.map((e) => e.latencyMs), 1);

  b.push(text({ x: 28, y: 92, s: `任务 ${run.taskId}｜${run.status}｜${run.steps} 步｜${(run.elapsedMs / 1000).toFixed(1)} s｜Token ${run.usage.total}（入 ${run.usage.prompt} / 出 ${run.usage.completion}）`, fs: 12, fill: C.sub }));

  modelEvents.forEach((e, i) => {
    const y = 112 + i * rowH;
    const names = (e.toolCalls ?? []).map((c) => c.name);
    b.push(box({ x: 28, y, w: 46, h: 30, text: String(e.step), fs: 12, fill: C.blue, edge: C.blueEdge }));
    b.push(text({ x: 88, y: y + 20, s: names.length ? names.join("、") : "（最终回答）", fs: 11.5, fill: C.ink, bold: names.length > 0 }));
    // 耗时条
    const barW = Math.max(4, Math.round((e.latencyMs / maxLat) * 300));
    b.push(`<rect x="470" y="${y + 6}" width="${barW}" height="16" rx="3" fill="${names.length ? "#5b8db8" : "#7a63b8"}"/>`);
    b.push(text({ x: 780, y: y + 19, s: `${e.latencyMs} ms`, fs: 10.5, fill: C.sub }));
    b.push(text({ x: 860, y: y + 19, s: `${e.usage?.total ?? 0} tok`, fs: 10.5, fill: C.sub }));
    // 工具结果状态
    const results = toolEvents.filter((t) => t.step === e.step);
    if (results.length) {
      const codes = [...new Set(results.map((r) => r.code))].join("/");
      b.push(text({ x: 470, y: y + 38, s: `结果：${codes}`, fs: 10, fill: codes === "OK" ? "#2f6b46" : "#a33" }));
    }
  });

  const corr = events.filter((e) => e.type === "correction_request").length;
  const verifyEvent = events.filter((e) => e.type === "verify").at(-1);
  const footY = 112 + modelEvents.length * rowH + 22;
  b.push(text({ x: 28, y: footY, s: `结果检查：${verifyEvent ? `${verifyEvent.checks.filter((c) => c.pass).length}/${verifyEvent.checks.length} 项通过` : "未执行"}｜纠正轮次 ${corr}｜最终 ${run.status}`, fs: 12, fill: C.ink, bold: true }));
  b.push(text({ x: 28, y: footY + 22, s: `模型调用 ${run.usage.calls} 次；单步最慢 ${maxLat} ms；工具调用 ${toolEvents.length} 次（全部经参数校验与权限检查）`, fs: 11.5, fill: C.sub }));
  return renderPng({ name: "E6-图4-一次运行的步骤时序", w, h, svg: svgWrap({ w, h, body: b.join("\n"), title: "图4  一次正常运行（demo）的步骤时序（真实日志）" }) });
}

// ============ 图5：8 个用例结果 ============
function fig5() {
  const cases = readJson(latestCasesFile());
  const w = 1000;
  const rowH = 52;
  const h = 140 + cases.results.length * rowH + 60;
  const b = [];
  b.push(text({ x: 28, y: 92, s: `共 ${cases.total} 个用例，通过 ${cases.passed} 个｜模型 ${cases.model}｜数据 events-2026-w43.csv（${cases.facts.rowCount} 行）`, fs: 12, fill: C.sub }));
  const maxMs = Math.max(...cases.results.map((r) => r.wallMs ?? r.elapsedMs ?? 0), 1);

  cases.results.forEach((r, i) => {
    const y = 110 + i * rowH;
    b.push(box({ x: 24, y, w: 966, h: 44, text: "", fill: i % 2 ? "#fbfcfd" : C.white, edge: C.thin }));
    b.push(text({ x: 40, y: y + 20, s: r.pass ? "✓" : "✗", fs: 15, fill: r.pass ? "#2f6b46" : "#a33", bold: true }));
    b.push(text({ x: 66, y: y + 20, s: r.name, fs: 12.5, fill: C.ink, bold: true }));
    b.push(text({ x: 66, y: y + 37, s: r.expected, fs: 10, fill: C.sub }));
    b.push(text({ x: 560, y: y + 20, s: r.category, fs: 11.5, fill: C.label }));
    const statusColor = r.status === "success" ? "#2f6b46" : r.status === "step_limit" || r.status === "model_error" ? "#a33" : "#8a6d1f";
    b.push(text({ x: 640, y: y + 20, s: r.status, fs: 11.5, fill: statusColor, bold: true }));
    const ms = r.wallMs ?? r.elapsedMs ?? 0;
    const barW = Math.max(3, Math.round((ms / maxMs) * 130));
    b.push(`<rect x="790" y="${y + 12}" width="${barW}" height="14" rx="3" fill="#9aa8b6"/>`);
    b.push(text({ x: 930, y: y + 24, s: ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`, fs: 10.5, fill: C.sub }));
  });

  const footY = 110 + cases.results.length * rowH + 26;
  b.push(text({ x: 28, y: footY, s: "C1 使用真实模型与真实工具；C2—C8 用脚本化的模型响应模拟异常与边界，工具仍走真实代码路径。", fs: 11.5, fill: C.sub }));
  return renderPng({ name: "E6-图5-用例结果", w, h, svg: svgWrap({ w, h, body: b.join("\n"), title: "图5  8 个测试用例的实际结果" }) });
}

// ============ 图6：命令行实际输出 ============
function fig6() {
  const logFile = path.join(RUNS, "demo.log");
  if (!fs.existsSync(logFile)) throw new Error("runs/demo.log 不存在，请先运行 npm run demo");
  const raw = fs.readFileSync(logFile, "utf8").split(/\r?\n/).slice(0, 42).join("\n");
  const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
  body{margin:0;background:#0f172a;font-family:"Cascadia Mono","Consolas","Microsoft YaHei",monospace;}
  .bar{height:34px;background:#1e293b;display:flex;align-items:center;padding:0 14px;color:#94a3b8;font-size:13px;gap:8px}
  .dot{width:11px;height:11px;border-radius:50%}
  pre{margin:0;padding:16px 18px;color:#e2e8f0;font-size:13.5px;line-height:1.62;white-space:pre-wrap;word-break:break-all}
  .k{color:#7dd3fc}
  </style></head><body>
  <div class="bar"><span class="dot" style="background:#f87171"></span><span class="dot" style="background:#fbbf24"></span><span class="dot" style="background:#34d399"></span><span style="margin-left:10px">agent — node src/cli.mjs demo</span></div>
  <pre>${esc(raw)}</pre></body></html>`;
  return renderHtmlPng({ name: "E6-图6-命令行运行输出", html, w: 1240, h: 900, scale: 2 });
}

const only = process.argv[2];
const targets = [
  ["fig1", fig1],
  ["fig2", fig2],
  ["fig3", fig3],
  ["fig4", fig4],
  ["fig5", fig5],
  ["fig6", fig6]
];
for (const [name, fn] of targets) {
  if (only && only !== name) continue;
  const out = await fn();
  const p = typeof out === "string" ? out : out.pngPath;
  console.log(`${path.basename(p)}  ${fs.statSync(p).size} bytes`);
}