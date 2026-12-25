// 评测脚本：读取用例 → 调实验8 集成接口 → 检查 → 保存结果
// 用法：
//   node eval/run.mjs --version baseline
//   node eval/run.mjs --version r1 --only E01,E11
//   node eval/run.mjs --version baseline --repeat 3 --only E01,E11,E13
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, "..");
const BASE = process.env.EVAL_BASE ?? "http://127.0.0.1:4173";
const OUT_DIR = path.join(here, "runs");

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : def;
};
const version = arg("version", "baseline");
const only = arg("only", "");
const repeat = Number(arg("repeat", "1"));
const timeoutSec = Number(arg("timeout", "180"));

const cases = JSON.parse(fs.readFileSync(path.join(here, "cases.json"), "utf8")).cases;
const picked = only ? cases.filter((c) => only.split(",").includes(c.id)) : cases;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(url, body) {
  const res = await fetch(BASE + url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
async function get(url) {
  const res = await fetch(BASE + url);
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

// ---- 判定规则 ----
function check(c, httpStatus, task) {
  const exp = c.expect;
  const reasons = [];
  let pass;

  if (exp.httpStatus) {
    pass = httpStatus === exp.httpStatus;
    if (!pass) reasons.push(`期望 HTTP ${exp.httpStatus}，实际 ${httpStatus}`);
    return { pass, reasons };
  }

  if (httpStatus !== 202) {
    return { pass: false, reasons: [`期望 HTTP 202，实际 ${httpStatus}`] };
  }
  if (!task) return { pass: false, reasons: ["没有拿到任务对象"] };

  const r = task.result;
  const state = task.state;

  if (state === "failed") {
    return { pass: false, reasons: [`任务失败：${task.error?.message ?? "未知"}`] };
  }

  // 信息不足：接受 out_of_scope 以外的两种表现——结论为 need_more_info 或任务转人工且无判级
  if (exp.needMoreInfo) {
    const isNMI = r?.verdict === "need_more_info" || (state === "needs_review" && !r?.level);
    pass = isNMI;
    if (!pass) reasons.push(`期望要求补充信息，实际 verdict=${r?.verdict} level=${r?.level} state=${state}`);
    return { pass, reasons };
  }

  if (state === "needs_review") {
    // 转人工是否算通过，取决于期望：需要人工确认的样例算通过，其余算未通过
    const reviewExpected = c.expect.verdict === "review";
    if (reviewExpected) {
      pass = r?.level === exp.level;
      if (!pass) reasons.push(`期望 ${exp.level}，实际 ${r?.level}（转人工）`);
      return { pass, reasons };
    }
    return { pass: false, reasons: [`任务停在 needs_review，未给出可采纳结论（verdict=${r?.verdict}）`] };
  }

  if (state === "dismissed" || state === "cancelled") {
    return { pass: false, reasons: [`任务状态 ${state}，没有可用结论`] };
  }

  if (!r) return { pass: false, reasons: ["任务成功但没有结果"] };

  pass = r.verdict === exp.verdict && r.level === exp.level;
  if (!pass) reasons.push(`期望 ${exp.verdict}/${exp.level}，实际 ${r.verdict}/${r.level}`);

  // 非 L0 必须有证据；有 bases 时编号必须非空
  if (exp.level && exp.level !== "L0") {
    if (!Array.isArray(r.evidence) || r.evidence.length === 0) reasons.push("缺少原文证据");
    if (!Array.isArray(r.bases) || r.bases.length === 0) reasons.push("缺少依据引用");
  }
  if (exp.level === "L0" && Array.isArray(r.evidence) && r.evidence.length && r.verdict !== "allow") {
    reasons.push("L0 却给了证据");
  }

  return { pass: pass && reasons.length === 0, reasons };
}

async function runOne(c) {
  const started = Date.now();
  const res = await post("/api/ai/tasks", c.input);

  if (c.expect.httpStatus) {
    return {
      id: c.id, category: c.category, httpStatus: res.status, state: null, taskId: null,
      output: null, ms: Date.now() - started, httpBody: res.data, ...check(c, res.status, null),
    };
  }

  if (res.status !== 202) {
    return {
      id: c.id, category: c.category, httpStatus: res.status, state: null, taskId: null,
      output: null, ms: Date.now() - started, httpBody: res.data, ...check(c, res.status, null),
    };
  }

  const taskId = res.data.task.id;
  let task = null;
  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    await sleep(2000);
    const { data } = await get(`/api/ai/tasks/${taskId}`);
    task = data.task;
    if (task && !["queued", "running"].includes(task.state)) break;
  }

  const ms = Date.now() - started;
  const verdict = check(c, 202, task);
  return {
    id: c.id, category: c.category, httpStatus: res.status, state: task?.state ?? "timeout",
    taskId, output: task?.result ?? null, error: task?.error ?? null,
    attempts: task?.attempts ?? null, history: task?.history ?? [],
    ms, pass: verdict.pass, reasons: verdict.reasons,
    // 留给人判断的字段
    humanJudgement: "",
    humanNote: "",
  };
}

// ---- 主流程 ----
fs.mkdirSync(OUT_DIR, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const rows = [];
const rounds = Math.max(1, repeat);

console.log(`评测版本：${version}｜用例 ${picked.length} 条｜每条重复 ${rounds} 次｜接口 ${BASE}`);
console.log("=".repeat(70));

for (let r = 0; r < rounds; r++) {
  if (rounds > 1) console.log(`\n---- 第 ${r + 1} 轮 ----`);
  for (const c of picked) {
    let row;
    try {
      row = await runOne(c);
    } catch (err) {
      row = { id: c.id, category: c.category, pass: false, reasons: [`执行异常：${err.message}`], ms: 0 };
    }
    row.repeatIndex = r + 1;
    rows.push(row);
    const mark = row.pass ? "通过" : "未过";
    console.log(
      `  ${row.id} ${mark}｜${(row.state ?? "-").padEnd(12)}｜` +
      `${String(row.output?.verdict ?? "-")}/${String(row.output?.level ?? "-")}｜` +
      `${(row.ms / 1000).toFixed(1)}s` +
      (row.pass ? "" : `｜${(row.reasons ?? []).join("；")}`)
    );
  }
}

// ---- 汇总 ----
const total = rows.length;
const passed = rows.filter((r) => r.pass).length;
const failed = total - passed;
const executed = rows.filter((r) => r.state && r.state !== "timeout").length;
const timeouts = rows.filter((r) => r.state === "timeout").length;
const times = rows.map((r) => r.ms);
const avg = times.reduce((a, b) => a + b, 0) / (times.length || 1);
const sorted = [...times].sort((a, b) => a - b);
const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
const max = sorted[sorted.length - 1] ?? 0;
const withModel = rows.filter((r) => r.ms > 1000);
const avgModel = withModel.reduce((a, r) => a + r.ms, 0) / (withModel.length || 1);

const summary = {
  version, total, passed, failed, executed, timeouts,
  passRate: Number((passed / (total || 1)).toFixed(4)),
  avgMs: Math.round(avg), p50Ms: p50, maxMs: max,
  avgMsModelOnly: Math.round(avgModel),
  byCategory: Object.fromEntries(
    [...new Set(rows.map((r) => r.category))].map((cat) => {
      const sub = rows.filter((r) => r.category === cat);
      return [cat, { total: sub.length, passed: sub.filter((r) => r.pass).length }];
    })
  ),
};

const outFile = path.join(OUT_DIR, `${version}-${stamp}.json`);
fs.writeFileSync(outFile, JSON.stringify({ version, createdAt: new Date().toISOString(), summary, rows }, null, 2), "utf8");

console.log("=".repeat(70));
console.log(`合计 ${total} 条：通过 ${passed}，未通过 ${failed}，超时 ${timeouts}，通过率 ${(summary.passRate * 100).toFixed(1)}%`);
console.log(`耗时：平均 ${(avg / 1000).toFixed(1)}s，中位 ${(p50 / 1000).toFixed(1)}s，最长 ${(max / 1000).toFixed(1)}s（含失败与超时）`);
console.log(`仅模型调用：平均 ${(avgModel / 1000).toFixed(1)}s`);
console.log(`按类别：` + Object.entries(summary.byCategory).map(([k, v]) => `${k} ${v.passed}/${v.total}`).join("；"));
console.log(`结果已保存：${path.relative(ROOT, outFile)}`);
if (failed) {
  console.log("\n未通过用例：");
  for (const r of rows.filter((x) => !x.pass)) {
    console.log(`  ${r.id}（${r.category}）：${(r.reasons ?? []).join("；")}`);
  }
}