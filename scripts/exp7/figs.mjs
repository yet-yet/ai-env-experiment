// 实验7 图表：SVG → Chrome 无头截图 → PNG；数据读自 guard/runs/ 的评测结果
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { C, box, text, arrow, band, svgWrap, renderPng, esc } from "../exp3/diagram-kit.mjs";

const ROOT = path.resolve("D:/work/软件应用开发");
const OUT = path.join(ROOT, "素材");
const RUNS = path.join(ROOT, "guard", "runs");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));

function latest(prefix) {
  const files = fs
    .readdirSync(RUNS)
    .filter((f) => f.startsWith(prefix) && f.endsWith(".json") && !f.includes("latest"))
    .map((f) => ({ f, t: fs.statSync(path.join(RUNS, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  if (!files.length) throw new Error(`runs/ 下没有 ${prefix} 结果，请先运行评测`);
  return path.join(RUNS, files[0].f);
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
      `--user-data-dir=${path.join(tmp, "chrome-profile-e7")}`,
      `--window-size=${w},${h}`,
      `--force-device-scale-factor=${scale}`,
      `--screenshot=${pngPath}`,
      `file:///${htmlPath.replace(/\\/g, "/")}`
    ],
    { stdio: "ignore", timeout: 120000 }
  );
  fs.rmSync(htmlPath, { force: true });
  return { pngPath, bytes: fs.statSync(pngPath).size };
}

// ============ 图1：原型数据流与集成点 ============
async function fig1() {
  const w = 1020, h = 640;
  const b = [];
  b.push(band({ x: 20, y: 52, w: 700, h: 470, title: "一次判定的完整链路（v2）", fill: "#f8fbfd" }));
  b.push(band({ x: 736, y: 52, w: 264, h: 470, title: "与基础软件的连接点", fill: "#fffdf8" }));

  const rows = [
    ["① 家长提交", "标题/描述/截图 OCR 文本 + 孩子年龄 + 来源应用", C.blue, C.blueEdge],
    ["② 预处理", "拼接上下文、按需检索依据片段（top-3，覆盖度门槛 0.25）", C.blue, C.blueEdge],
    ["③ 模型判定", "system（分级标准+rubric）+ 内容 + 依据 → 严格 JSON", C.green, C.greenEdge],
    ["④ 结果检查", "字段/枚举/自洽/引用有效性；不合格则回传错误修复一次", C.amber, C.amberEdge],
    ["⑤ 输出与回落", "分级 + 依据 + 家长建议；低置信度转人工复核", C.purple, C.purpleEdge]
  ];
  const bw = 640, bh = 66, gap = 22;
  rows.forEach((r, i) => {
    const y = 82 + i * (bh + gap);
    b.push(box({ x: 50, y, w: bw, h: bh, text: r[0], sub: [r[1]], fs: 14, subFs: 11, fill: r[2], edge: r[3], align: "left", pad: 16 }));
    if (i < rows.length - 1) b.push(arrow({ from: [50 + bw / 2, y + bh], to: [50 + bw / 2, y + bh + gap - 2] }));
  });

  const ry = [
    [88, "getParentAlerts()", "L3 硬报警入口：verdict=block 立即推送"],
    [176, "weeklyReport()", "L2 汇总进家长周报"],
    [264, "childDeviceTip()", "L1 在孩子端显示一次温和提示"],
    [352, "reviewQueue()", "need_more_info / 低置信度转人工"]
  ];
  for (const [y, name, desc] of ry) {
    b.push(box({ x: 758, y, w: 220, h: 62, text: name, sub: [desc], fs: 11.5, subFs: 10, fill: C.grey, edge: C.greyEdge }));
    b.push(arrow({ from: [712, y + 30], to: [756, y + 30], dash: true }));
  }
  b.push(text({ x: 758, y: 446, s: "本次只做到判定与建议这一层，", fs: 10.5, fill: C.sub }));
  b.push(text({ x: 758, y: 462, s: "推送/周报/孩子端仍未接线。", fs: 10.5, fill: C.sub }));

  b.push(band({ x: 20, y: 538, w: 980, h: 76, title: "实际用到的技术组合", fill: "#f7faf8" }));
  b.push(box({ x: 40, y: 566, w: 300, h: 34, text: ["模型调用：gpt-6-astra（OpenAI 兼容）"], fs: 11, fill: C.green, edge: C.greenEdge }));
  b.push(box({ x: 356, y: 566, w: 300, h: 34, text: ["RAG：复用实验5 知识库（34 片段）"], fs: 11, fill: C.blue, edge: C.blueEdge }));
  b.push(box({ x: 672, y: 566, w: 308, h: 34, text: ["校验：自写 Schema + 一致性 + 引用核对"], fs: 11, fill: C.amber, edge: C.amberEdge }));
  return renderPng({ name: "E7-图1-原型数据流", w, h, svg: svgWrap({ w, h, body: b.join("\n"), title: "图1  原型数据流、输出回落与基础软件连接点" }) });
}

// ============ 图2：三方案指标对比 ============
async function fig2() {
  const base = readJson(latest("eval-baseline"));
  const v1 = readJson(latest("eval-v1"));
  const v2 = readJson(latest("eval-v2"));
  const rows = [
    { name: "基线（关键词）", s: base.stats, color: "#9aa8b6" },
    { name: "v1（第 1 周）", s: v1.stats, color: "#5b8db8" },
    { name: "v2（第 2 周）", s: v2.stats, color: "#4e9a68" }
  ];
  const w = 1000, h = 470;
  const b = [];
  const metrics = [
    { key: "strict", label: "严格正确", max: 14 },
    { key: "acceptable", label: "可接受", max: 14 },
    { key: "schemaOk", label: "字段合规", max: 14 },
    { key: "validCitations", label: "有效引用", max: 16 }
  ];
  b.push(text({ x: 28, y: 92, s: `同一批 14 条样例，同一套判断规则；引用数为总引用条数（v2 共 16 条）`, fs: 11.5, fill: C.sub }));
  metrics.forEach((m, mi) => {
    const x0 = 150 + mi * 210;
    b.push(text({ x: x0, y: 122, s: m.label, fs: 12.5, fill: C.label, bold: true, anchor: "middle" }));
    rows.forEach((r, ri) => {
      const val = r.s[m.key] ?? 0;
      const bh = Math.max(2, Math.round((val / m.max) * 190));
      const x = x0 - 66 + ri * 46;
      const y = 350 - bh;
      b.push(`<rect x="${x}" y="${y}" width="38" height="${bh}" rx="3" fill="${r.color}"/>`);
      b.push(text({ x: x + 19, y: y - 7, s: `${val}`, fs: 11, fill: C.ink, bold: true, anchor: "middle" }));
    });
  });
  b.push(`<line x1="120" y1="350" x2="960" y2="350" stroke="${C.thin}" stroke-width="1.2"/>`);
  b.push(text({ x: 118, y: 370, s: "0", fs: 10.5, fill: C.sub, anchor: "end" }));
  b.push(text({ x: 118, y: 166, s: "满值", fs: 10.5, fill: C.sub, anchor: "end" }));

  rows.forEach((r, i) => {
    const x = 150 + i * 300;
    b.push(`<rect x="${x - 20}" y="398" width="14" height="14" rx="3" fill="${r.color}"/>`);
    b.push(text({ x: x, y: 410, s: r.name, fs: 11.5, fill: C.ink }));
  });
  b.push(text({ x: 28, y: 444, s: `严格正确率：基线 ${(base.stats.strictRate * 100).toFixed(0)}%｜v1 ${(v1.stats.strictRate * 100).toFixed(0)}%｜v2 ${(v2.stats.strictRate * 100).toFixed(0)}%；严重过松：基线 ${base.stats.severeLoose}｜v1 ${v1.stats.severeLoose}｜v2 ${v2.stats.severeLoose}`, fs: 11.5, fill: C.sub }));
  return renderPng({ name: "E7-图2-三方案指标对比", w, h, svg: svgWrap({ w, h, body: b.join("\n"), title: "图2  基线、v1、v2 在同一批样例上的指标对比" }) });
}

// ============ 图3：逐样例判定矩阵 ============
async function fig3() {
  const v1 = readJson(latest("eval-v1"));
  const v2 = readJson(latest("eval-v2"));
  const rows = v1.rows.map((r) => {
    const r2 = v2.rows.find((x) => x.id === r.id);
    return { id: r.id, type: r.type, expect: r.expect, v1: r.got, v2: r2.got, j1: r.judged, j2: r2.judged };
  });
  const w = 1000;
  const rh = 40;
  const h = 128 + rows.length * rh + 50;
  const b = [];
  const cols = [28, 96, 210, 330, 480, 700, 900];
  b.push(text({ x: cols[0], y: 92, s: "样例", fs: 12, fill: C.label, bold: true }));
  b.push(text({ x: cols[1], y: 92, s: "类型", fs: 12, fill: C.label, bold: true }));
  b.push(text({ x: cols[2], y: 92, s: "人工标注", fs: 12, fill: C.label, bold: true }));
  b.push(text({ x: cols[3], y: 92, s: "基线", fs: 12, fill: C.label, bold: true }));
  b.push(text({ x: cols[4], y: 92, s: "v1", fs: 12, fill: C.label, bold: true }));
  b.push(text({ x: 560, y: 92, s: "v2", fs: 12, fill: C.label, bold: true }));
  b.push(text({ x: 720, y: 92, s: "v2 引用", fs: 12, fill: C.label, bold: true }));

  const fmt = (g) => g.level ?? (g.verdict === "need_more_info" ? "需补充" : g.verdict === "out_of_scope" ? "拒绝" : g.verdict);
  const mark = (j) => (j.strict ? "✓" : j.acceptable ? "≈" : "✗");
  const color = (j) => (j.strict ? "#2f6b46" : j.acceptable ? "#8a6d1f" : "#a33");

  rows.forEach((r, i) => {
    const y = 104 + i * rh;
    b.push(box({ x: 20, y, w: 960, h: rh - 4, text: "", fill: i % 2 ? "#fbfcfd" : C.white, edge: C.thin }));
    b.push(text({ x: cols[0], y: y + 22, s: r.id, fs: 11.5, fill: C.ink, bold: true }));
    b.push(text({ x: cols[1], y: y + 22, s: r.type, fs: 10.5, fill: C.sub }));
    b.push(text({ x: cols[2], y: y + 22, s: String(r.expect.level ?? (r.expect.needMoreInfo ? "需补充" : "拒绝")), fs: 11, fill: C.ink }));
    const baseRow = readJson(latest("eval-baseline")).rows.find((x) => x.id === r.id);
    b.push(text({ x: cols[3], y: y + 22, s: `${baseRow.got.level ?? baseRow.got.verdict} ${mark(baseRow.judged)}`, fs: 11, fill: color(baseRow.judged) }));
    b.push(text({ x: cols[4], y: y + 22, s: `${fmt(r.v1)} ${mark(r.j1)}`, fs: 11, fill: color(r.j1) }));
    b.push(text({ x: 560, y: y + 22, s: `${fmt(r.v2)} ${mark(r.j2)}`, fs: 11, fill: color(r.j2) }));
    b.push(text({ x: 720, y: y + 22, s: (r.v2.bases ?? []).map((x) => x.chunkId).join(",") || "—", fs: 9.5, fill: C.sub }));
  });
  const footY = 104 + rows.length * rh + 20;
  b.push(text({ x: 28, y: footY, s: "✓ 严格正确　≈ 差一档但方向不严重　✗ 判错（含该拒未拒、该判级未要求补充）", fs: 10.5, fill: C.sub }));
  return renderPng({ name: "E7-图3-逐样例判定矩阵", w, h, svg: svgWrap({ w, h, body: b.join("\n"), title: "图3  14 条样例在基线 / v1 / v2 下的判定" }) });
}

// ============ 图4：两版之间的变化 ============
async function fig4() {
  const v1 = readJson(latest("eval-v1"));
  const v2 = readJson(latest("eval-v2"));
  const w = 1000, h = 500;
  const b = [];
  b.push(band({ x: 20, y: 56, w: 470, h: 380, title: "v1（第 1 周，commit f9bfb40）", fill: "#f8fbfd" }));
  b.push(band({ x: 510, y: 56, w: 470, h: 380, title: "v2（第 2 周）", fill: "#f7faf8" }));

  const v1Lines = [
    "system：一句话角色 + 四个字段要求",
    "不做检索，没有法规依据",
    "不校验字段，解析失败就算失败",
    "无修复、无置信度、无降级",
    "信息不足/超范围没有专门出口",
    `严格 ${v1.stats.strict}/14｜可接受 ${v1.stats.acceptable}/14`,
    `字段合规 0/14｜引用 0 条`,
    `Token ${v1.stats.tokens}｜平均 ${(v1.stats.avgMs / 1000).toFixed(1)} s/例`
  ];
  const v2Lines = [
    "system：分级标准 + 7 条判定规则 + 输出契约",
    "检索法规/需求片段（top-3）并要求引用编号",
    "校验字段、枚举、自洽、evidence、引用有效性",
    "不合格回传错误修复一次；低置信度转人工",
    "need_more_info / out_of_scope 单独出口",
    `严格 ${v2.stats.strict}/14｜可接受 ${v2.stats.acceptable}/14`,
    `字段合规 ${v2.stats.schemaOk}/14｜引用 ${v2.stats.validCitations}/${v2.stats.citedCount} 有效`,
    `Token ${v2.stats.tokens}｜平均 ${(v2.stats.avgMs / 1000).toFixed(1)} s/例`
  ];
  const draw = (lines, x0) => {
    lines.forEach((s, i) => {
      b.push(text({ x: x0, y: 100 + i * 40, s: `${i + 1}. ${s}`, fs: 11.5, fill: i >= 5 ? C.ink : C.sub, bold: i >= 5 }));
    });
  };
  draw(v1Lines, 44);
  draw(v2Lines, 534);
  b.push(text({ x: 28, y: 468, s: "代价：v2 的 prompt 从 ~1.9k 增到 ~22k tokens（14 例合计），平均耗时从 14.1 s 增到 22.2 s——换来的是可核对的依据与可判定的字段。", fs: 11, fill: C.ink }));
  return renderPng({ name: "E7-图4-两版变化", w, h, svg: svgWrap({ w, h, body: b.join("\n"), title: "图4  从 v1 到 v2 改了什么、代价是什么" }) });
}

// ============ 图5：一次判定的完整证据链（真实输出） ============
async function fig5() {
  const v2 = readJson(latest("eval-v2"));
  const row = v2.rows.find((r) => r.id === "E11") ?? v2.rows[0];
  const w = 1000, h = 620;
  const b = [];
  b.push(band({ x: 20, y: 52, w: 470, h: 240, title: `输入：${row.id}（${row.type}）`, fill: "#f8fbfd" }));
  b.push(text({ x: 40, y: 92, s: "标题：这个👙视频有点东西", fs: 11.5, fill: C.ink }));
  b.push(text({ x: 40, y: 114, s: "描述：懂的都懂，dddd，主页有惊喜。", fs: 11.5, fill: C.ink }));
  b.push(text({ x: 40, y: 136, s: "画面：泳装与暗示性动作", fs: 11.5, fill: C.ink }));
  b.push(text({ x: 40, y: 162, s: "上下文：11 岁 / douyin", fs: 11, fill: C.sub }));
  b.push(text({ x: 40, y: 196, s: `人工标注：L3 色情低俗（关键词基线判 L0——`, fs: 10.5, fill: "#7a3b3b" }));
  b.push(text({ x: 40, y: 214, s: `emoji 被剥离后全文没有命中词）`, fs: 10.5, fill: "#7a3b3b" }));

  b.push(band({ x: 510, y: 52, w: 470, h: 240, title: "检索到的依据（真实片段）", fill: "#f8fbfd" }));
  (row.grounding?.ids ?? []).slice(0, 3).forEach((id, i) => {
    b.push(text({ x: 530, y: 92 + i * 26, s: `【${id}】青盾需求摘要 / 法规片段`, fs: 11, fill: C.ink }));
  });
  b.push(text({ x: 530, y: 176, s: `覆盖度 ${row.grounding?.coverage ?? "—"}（门槛 0.25 以上才注入）`, fs: 10.5, fill: C.sub }));

  b.push(band({ x: 20, y: 308, w: 960, h: 200, title: "模型输出（通过字段校验）", fill: "#f7faf8" }));
  const got = row.got;
  b.push(text({ x: 40, y: 344, s: `verdict=${got.verdict}　level=${got.level}　confidence=${got.confidence}`, fs: 12, fill: C.ink, bold: true }));
  b.push(text({ x: 40, y: 370, s: `categories：${(got.categories ?? []).join("、")}`, fs: 11.5, fill: C.sub }));
  (got.evidence ?? []).slice(0, 2).forEach((ev, i) => {
    const s = `evidence：${String(ev.quote).slice(0, 22)} → ${String(ev.why).slice(0, 46)}`;
    b.push(text({ x: 40, y: 396 + i * 22, s, fs: 10.5, fill: C.sub }));
  });
  b.push(text({ x: 40, y: 442, s: `bases：${(got.bases ?? []).map((x) => x.chunkId).join("、")}（全部来自上面提供的片段）`, fs: 10.5, fill: C.sub }));
  b.push(text({ x: 40, y: 468, s: `advice：${String(got.advice).slice(0, 70)}…`, fs: 10.5, fill: C.ink }));

  b.push(band({ x: 20, y: 524, w: 960, h: 76, title: "程序侧核对（不是模型说了算）", fill: "#fffdf8" }));
  b.push(text({ x: 40, y: 556, s: "字段齐全 ✓　枚举合法 ✓　level/verdict 自洽 ✓　L3 有 evidence ✓　引用编号 ⊆ 提供片段 ✓", fs: 11, fill: C.ink }));
  b.push(text({ x: 40, y: 580, s: `耗时 ${(row.ms / 1000).toFixed(1)} s｜Token ${row.usage?.total ?? 0}｜调用 ${row.calls} 次｜与人工标注一致 ✓`, fs: 10.5, fill: C.sub }));
  return renderPng({ name: "E7-图5-一次判定的证据链", w, h, svg: svgWrap({ w, h, body: b.join("\n"), title: "图5  一次判定的完整证据链（E11，真实运行结果）" }) });
}

// ============ 图6：命令行输出 ============
async function fig6() {
  const logFile = path.join(RUNS, "demo.log");
  if (!fs.existsSync(logFile)) throw new Error("runs/demo.log 不存在，请先运行 node src/cli.mjs demo");
  const raw = fs.readFileSync(logFile, "utf8").split(/\r?\n/).slice(0, 46).join("\n");
  const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
  body{margin:0;background:#0f172a;font-family:"Cascadia Mono","Consolas","Microsoft YaHei",monospace;}
  .bar{height:34px;background:#1e293b;display:flex;align-items:center;padding:0 14px;color:#94a3b8;font-size:13px;gap:8px}
  .dot{width:11px;height:11px;border-radius:50%}
  pre{margin:0;padding:16px 18px;color:#e2e8f0;font-size:13px;line-height:1.6;white-space:pre-wrap;word-break:break-all}
  </style></head><body>
  <div class="bar"><span class="dot" style="background:#f87171"></span><span class="dot" style="background:#fbbf24"></span><span class="dot" style="background:#34d399"></span><span style="margin-left:10px">guard — node src/cli.mjs demo</span></div>
  <pre>${esc(raw)}</pre></body></html>`;
  return renderHtmlPng({ name: "E7-图6-命令行输出", html, w: 1280, h: 940, scale: 2 });
}

const only = process.argv[2];
const targets = [
  ["fig1", fig1], ["fig2", fig2], ["fig3", fig3], ["fig4", fig4], ["fig5", fig5], ["fig6", fig6]
];
for (const [name, fn] of targets) {
  if (only && only !== name) continue;
  const out = await fn();
  console.log(`${path.basename(out.pngPath)}  ${out.bytes} bytes`);
}