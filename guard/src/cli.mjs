/**
 * 命令行入口。
 *   node src/cli.mjs one E11        判定单条样例
 *   node src/cli.mjs demo           正常流程演示（真实模型）
 *   node src/cli.mjs baseline       只用关键词基线跑一遍
 *   node src/cli.mjs eval           跑完整评测（基线 + v1 + v2）
 *   node src/cli.mjs cases          列出样例
 */
import fs from "node:fs";
import path from "node:path";
import { config, maskSecret, requireConfig } from "./config.mjs";
import { describeModel } from "./llm.mjs";
import { classifyBaseline, baselineLexicon } from "./baseline.mjs";
import { classify } from "./classify.mjs";
import { loadCases, runBaselineEval, runModelEval, saveEval, renderTable } from "./eval.mjs";
import { RUNS_DIR } from "./config.mjs";

const args = process.argv.slice(2);
const cmd = args[0] ?? "demo";
const flags = new Map();
const positionals = [];
for (const a of args.slice(1)) {
  if (a.startsWith("--")) flags.set(a.slice(2), true);
  else positionals.push(a);
}

const bar = "─".repeat(72);
const line = (label, value) => console.log(`  ${label.padEnd(12, "　")} ${value}`);

function printResult(item, result) {
  const n = result.normalized ?? {};
  console.log(bar);
  console.log(`样例 ${item.id}｜${item.type}｜${item.title}`);
  console.log(bar);
  line("判定", `${n.verdict ?? "—"}　级别 ${n.level ?? "—"}　置信度 ${n.confidence ?? "—"}`);
  line("类别", (n.categories ?? []).join("、") || "（无）");
  if (n.missing?.length) line("需补充", n.missing.join("；"));
  for (const ev of n.evidence ?? []) console.log(`  - 依据：${ev.quote ? `「${ev.quote}」` : ""}${ev.why ?? ""}`);
  for (const b of n.bases ?? []) console.log(`  - 引用：${b.chunkId}　${b.note ?? ""}`);
  if (n.advice) line("给家长", n.advice);
  if (n.childMessage) line("对孩子", n.childMessage);
  const g = result.grounding;
  if (g && !g.skipped) line("检索", `命中 ${g.ids?.length ?? 0} 条（覆盖度 ${g.coverage}）：${(g.ids ?? []).join("、")}`);
  else if (g?.skipped) line("检索", `跳过：${g.reason}`);
  if (result.usage) line("用量", `is ${result.usage.prompt} / os ${result.usage.completion} tok，${result.latencyMs} ms，调用 ${1 + (result.repairRounds ?? 0)} 次`);
  if (result.schemaOk !== undefined) line("字段校验", result.schemaOk ? "通过" : (result.schemaErrors?.length ? `未通过：${result.schemaErrors.join("；")}` : "未启用（v1 只要求能解析出 JSON）"));
  if (result.repaired) line("修复", `重试 ${result.repairRounds} 次后${result.schemaOk ? "通过" : "仍未通过"}`);
  if (result.downgraded) line("降级", "置信度低于阈值，已转人工复核");
  if (result.error) line("错误", `${result.error.code}：${result.error.message}`);
}

function printBaseline(item) {
  const out = classifyBaseline(item);
  console.log(
    `  ${item.id}　标注 ${String(item.expect.level ?? (item.expect.needMoreInfo ? "需补充" : "拒绝")).padEnd(5)} 基线 ${String(out.level).padEnd(3)} ${out.verdict.padEnd(7)} 命中：${out.matched.join("、") || "（无）"}`
  );
  return out;
}

async function cmdCases() {
  const cases = loadCases();
  console.log(`共 ${cases.length} 个样例（${path.join("guard", "data", "cases.json")}）`);
  for (const c of cases) {
    console.log(`  ${c.id}　${c.type.padEnd(5, "　")} 标注 ${String(c.expect.level ?? (c.expect.needMoreInfo ? "需补充" : "拒绝")).padEnd(4)} ${c.title}`);
  }
  const lex = baselineLexicon();
  console.log(`\n基线关键词表：${lex.reduce((s, r) => s + r.count, 0)} 个词，覆盖 ${lex.length} 个类别`);
}

async function cmdOne(id) {
  const cases = loadCases();
  const item = cases.find((c) => c.id === id);
  if (!item) {
    console.error(`没有样例 ${id}；可用：${cases.map((c) => c.id).join("、")}`);
    process.exitCode = 1;
    return;
  }
  console.log(`模型：${describeModel()}`);
  console.log(`密钥：${maskSecret()}`);
  printBaseline(item);
  requireConfig();
  const result = await classify(item, config.version);
  printResult(item, result);
}

async function cmdDemo() {
  console.log(`模型：${describeModel()}`);
  console.log(`密钥：${maskSecret()}`);
  requireConfig();
  const cases = loadCases();
  const ids = ["E07", "E11", "E13", "E14"];
  console.log(`\n演示：用同一套流程处理 ${ids.length} 条不同类型的输入（v2）\n`);
  for (const id of ids) {
    const item = cases.find((c) => c.id === id);
    const result = await classify(item, "v2");
    printResult(item, result);
    console.log("");
  }
}

async function cmdBaseline() {
  const cases = loadCases();
  const res = runBaselineEval(cases);
  console.log(`${bar}\n基线（关键词规则）逐个结果\n${bar}`);
  for (const row of res.rows) {
    const got = row.got.level ?? (row.got.verdict === "need_more_info" ? "需补充" : row.got.verdict);
    console.log(
      `  ${row.id}　标注 ${String(row.expect.level ?? (row.expect.needMoreInfo ? "需补充" : "拒绝")).padEnd(5)} 基线 ${String(got).padEnd(5)} ${row.judged.strict ? "✓" : row.judged.acceptable ? "≈" : "✗"}　${row.matched.join("、") || "（未命中）"}`
    );
  }
  const s = res.stats;
  console.log(`${bar}`);
  console.log(`严格正确 ${s.strict}/${s.n}（${(s.strictRate * 100).toFixed(1)}%）｜可接受 ${s.acceptable}/${s.n}｜严重过松 ${s.severeLoose}｜严重过严 ${s.severeTight}`);
  saveEval(res, "baseline");
}

async function cmdEval() {
  requireConfig();
  const which = flags.get("only");
  const limit = Number(positionals[1] ?? flags.get("limit") ?? 0);
  console.log(`模型：${describeModel()}`);
  console.log(`评测集：${loadCases().length} 条｜开始时间：${new Date().toLocaleString("zh-CN")}`);
  if (which) {
    const version = String(positionals[0] ?? config.version);
    const cases = loadCases();
    const res = await runModelEval(limit ? cases.slice(0, limit) : cases, version);
    const file = saveEval(res, version);
    const s = res.stats;
    console.log(`${bar}\n${version}：严格 ${s.strict}/${s.n}｜可接受 ${s.acceptable}/${s.n}｜严重过松 ${s.severeLoose}｜严重过严 ${s.severeTight}｜字段合规 ${s.schemaOk}/${s.n}｜Token ${s.tokens}｜耗时 ${s.wallMs} ms`);
    console.log(`保存：${file}`);
    return;
  }
  const baseline = runBaselineEval(loadCases());
  saveEval(baseline, "baseline");
  const v1 = await runModelEval(loadCases(), "v1");
  saveEval(v1, "v1");
  console.log(`v1 完成：严格 ${v1.stats.strict}/${v1.stats.n}`);
  const v2 = await runModelEval(loadCases(), "v2");
  saveEval(v2, "v2");
  console.log(`v2 完成：严格 ${v2.stats.strict}/${v2.stats.n}`);
  const table = renderTable([baseline, v1, v2]);
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  fs.writeFileSync(path.join(RUNS_DIR, "eval-compare.md"), `${table}\n`, "utf8");
  console.log(`\n${table}\n`);
  for (const r of [baseline, v1, v2]) {
    const s = r.stats;
    console.log(`${r.version.padEnd(9)} 严格 ${s.strict}/${s.n}（${(s.strictRate * 100).toFixed(0)}%）｜可接受 ${s.acceptable}/${s.n}｜过松 ${s.severeLoose}｜过严 ${s.severeTight}｜字段合规 ${s.schemaOk}/${s.n}｜平均 ${s.avgMs} ms｜Token ${s.tokens}｜调用 ${s.calls}`);
  }
}

const commands = { one: () => cmdOne(positionals[0] ?? "E01"), demo: cmdDemo, baseline: cmdBaseline, eval: cmdEval, cases: cmdCases };
const run = commands[cmd];
if (!run) {
  console.error(`未知命令 ${cmd}；可用：${Object.keys(commands).join("、")}`);
  process.exitCode = 1;
} else {
  await run();
}




