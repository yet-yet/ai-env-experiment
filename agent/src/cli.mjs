#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { AGENT_ROOT, REPORT_DIR, RUNS_DIR, config, maskSecret, requireConfig } from "./config.mjs";
import { callModel, describeModel } from "./llm.mjs";
import { buildGoal, runAgent } from "./harness.mjs";
import { describeTools, TIMEOUT_MS } from "./tools/registry.mjs";
import { expectedFacts, describeFacts, verifyReport, DATASET } from "./verify.mjs";
import { summarizeSchema } from "./validate.mjs";
import { FORBIDDEN, TOOL_POLICY } from "./policy.mjs";

const argv = process.argv.slice(2);
const command = argv[0] ?? "help";
const flags = new Map();
for (let i = 1; i < argv.length; i += 1) {
  const a = argv[i];
  if (a.startsWith("--")) {
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      flags.set(key, next);
      i += 1;
    } else {
      flags.set(key, true);
    }
  } else if (!flags.has("goal")) {
    flags.set("goal", a);
  }
}

const modeOf = () => (flags.get("yes") ? "yes" : flags.get("no") ? "no" : "ask");

function bar(title) {
  const line = "─".repeat(72);
  console.log(`\n${line}\n${title}\n${line}`);
}

function printTools() {
  bar("工具清单（模型只能调用这些工具）");
  for (const tool of describeTools()) {
    console.log(`\n● ${tool.name}  [${tool.policy.mode === "confirm" ? "需确认" : "自动执行"}｜${tool.policy.mutates ? "会修改数据" : "只读"}]`);
    console.log(`  用途：${tool.description}`);
    console.log(`  参数：${summarizeSchema(tool.parameters) || "无"}`);
    console.log(`  访问范围：${tool.policy.scope}`);
  }
  console.log(`\n最长等待：单次工具 ${TIMEOUT_MS} ms；模型 ${config.llmTimeoutMs} ms；总时限 ${config.totalTimeoutMs} ms；最大步数 ${config.maxSteps}`);
  console.log("\n明确禁止：");
  for (const item of FORBIDDEN) console.log(`  × ${item}`);
  console.log(`\n模型：${describeModel()}`);
}

async function makeConfirm() {
  const mode = modeOf();
  if (mode === "yes") return async () => ({ approved: true, reason: "命令行 --yes：预先同意" });
  if (mode === "no") return async () => ({ approved: false, reason: "命令行 --no：预先拒绝" });
  if (!stdin.isTTY) {
    return async () => ({ approved: false, reason: "非交互环境未显式同意（缺少 --yes），按不执行处理" });
  }
  const rl = readline.createInterface({ input: stdin, output: stdout });
  return async ({ tool, args, policy }) => {
    console.log(`\n需要确认的操作：${tool}（${policy.scope}${policy.mutates ? "｜会写入文件" : ""}）`);
    if (tool === "write_report") {
      const content = String(args.content ?? "");
      console.log(`  文件名：${args.filename}`);
      console.log(`  内容长度：${content.length} 字符，约 ${content.split(/\r?\n/).length} 行`);
      console.log(`  影响：写入 ${path.join("agent", "reports", args.filename)}，同名文件将被覆盖`);
      console.log("  预览（前 8 行）：");
      for (const line of content.split(/\r?\n/).slice(0, 8)) console.log(`    ${line}`);
    }
    const answer = await rl.question("  是否执行？(y/N) ");
    return { approved: /^y(es)?$/i.test(answer.trim()), reason: /^y(es)?$/i.test(answer.trim()) ? "用户输入 y 同意" : "用户未同意" };
  };
}

function printSteps(result) {
  console.log(`\n任务编号：${result.taskId}`);
  for (const step of result.stepRecords) {
    const calls = step.toolCalls.map((c) => `${c.name}(${(c.argsText ?? "").slice(0, 90)})`).join("、");
    console.log(`  第 ${step.step} 步｜${step.latencyMs} ms｜${calls || "（无工具调用，给出最终回答）"}`);
    if (step.results?.length) {
      console.log(`        结果：${step.results.map((r) => `${r.name}=${r.code}`).join("、")}`);
    }
  }
  console.log(`\n最终状态：${result.status}`);
  console.log(`总耗时 ${result.elapsedMs} ms｜步数 ${result.steps}｜模型调用 ${result.usage.calls} 次｜Token ${result.usage.total}（入 ${result.usage.prompt} / 出 ${result.usage.completion}）`);
  console.log(`报告文件：${result.reportPath ?? "（未生成）"}`);
  if (result.verify) {
    for (const check of result.verify.checks) {
      console.log(`  ${check.pass ? "✓" : "✗"} ${check.label}：期望 ${check.expected}${check.pass ? `，命中「${check.evidence}」` : `（${check.hint}）`}`);
    }
  }
  if (result.finalAnswer) console.log(`\n模型最终回答：\n${result.finalAnswer}`);
  console.log(`\n日志：${path.relative(AGENT_ROOT, result.logFile)}`);
}

async function cmdRun() {
  requireConfig();
  const goal = flags.get("goal") ? String(flags.get("goal")) : buildGoal({ dataset: flags.get("dataset") ?? DATASET });
  bar("开始运行 Agent");
  console.log(`目标：${goal.split("\n")[0]}`);
  console.log(`模型：${describeModel()}`);
  const result = await runAgent({
    goal,
    callModel,
    confirm: await makeConfirm(),
    dataset: flags.get("dataset") ?? DATASET,
    maxSteps: Number(flags.get("steps") ?? config.maxSteps)
  });
  printSteps(result);
  return result;
}

/* ---------------- 测试用例（模拟触发，异常与边界） ---------------- */

function scriptedModel(responses) {
  let i = 0;
  return async () => {
    const r = responses[Math.min(i, responses.length - 1)];
    i += 1;
    return {
      ok: true,
      content: "",
      toolCalls: [],
      finishReason: "stop",
      usage: { prompt: 100, completion: 40, total: 140 },
      model: "scripted",
      latencyMs: 1,
      ...r
    };
  };
}

const call = (name, args, index = 0) => ({
  id: `call_${index}_${Math.random().toString(36).slice(2, 7)}`,
  type: "function",
  function: { name, arguments: JSON.stringify(args) }
});

function reportContent(facts, title = "青盾周报（样例数据）") {
  return [
    `# ${title}`,
    "",
    `- 总使用时长：${facts.totalMinutes} 分钟`,
    `- L3 硬报警：${facts.l3Count} 条（主要是${facts.topL3Category.name}）`,
    `- 睡眠时段使用：${facts.sleepMinutes} 分钟`,
    `- 使用时长最长的应用：${facts.topApp.name}（${facts.topApp.minutes} 分钟）`,
    "",
    "建议：睡眠时段仍有使用，建议与孩子约定固定的收工时间。"
  ].join("\n");
}

async function cmdCases() {
  const facts = expectedFacts();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = path.join(RUNS_DIR, `cases-${stamp}`);
  fs.mkdirSync(outDir, { recursive: true });
  const results = [];

  const record = async (name, category, expected, fn) => {
    const started = Date.now();
    let outcome;
    try {
      outcome = await fn();
    } catch (err) {
      outcome = { status: "exception", error: err.message };
    }
    results.push({ name, category, expected, ...outcome, wallMs: Date.now() - started });
    const mark = outcome.pass ? "✓" : "✗";
    console.log(`${mark} ${name}｜${category}｜status=${outcome.status}｜${Date.now() - started} ms`);
    return outcome;
  };

  // 1) 正常完成：真实模型 + 真实工具
  await record("C1 正常完成", "正常", "模型自行完成统计并写报告，程序校验通过", async () => {
    const res = await runAgent({ goal: buildGoal({ dataset: DATASET }), callModel, confirm: async () => ({ approved: true, reason: "用例默认同意" }) });
    return { status: res.status, pass: res.status === "success", detail: `报告 ${res.reportPath}，校验 ${res.verify?.passed}/${res.verify?.total}`, taskId: res.taskId, steps: res.steps, usage: res.usage, elapsedMs: res.elapsedMs };
  });

  // 2) 参数错误：先给错参数，被程序拦下，再改正
  await record("C2 参数错误", "参数", "首次参数非法被拒绝（BAD_ARGS），改正后完成", async () => {
    const model = scriptedModel([
      { toolCalls: [call("aggregate_usage", { dataset: DATASET, metric: "duration", groupBy: "app" })] },
      { toolCalls: [call("aggregate_usage", { dataset: DATASET, metric: "minutes", groupBy: "none" }), call("aggregate_usage", { dataset: DATASET, metric: "alarm_count", groupBy: "alarm_level" }), call("aggregate_usage", { dataset: DATASET, metric: "minutes", groupBy: "sleep_window" }), call("aggregate_usage", { dataset: DATASET, metric: "minutes", groupBy: "app" })] },
      { toolCalls: [call("write_report", { filename: "case-param-fix.md", content: reportContent(facts) })] },
      { content: "已完成。", finishReason: "stop" }
    ]);
    const res = await runAgent({ goal: "测试参数错误恢复", callModel: model, confirm: async () => ({ approved: true }) });
    const codes = res.stepRecords.flatMap((s) => s.results.map((r) => r.code));
    return { status: res.status, pass: res.status === "success" && codes.includes("BAD_ARGS"), detail: `首次调用返回 ${codes[0]}，最终 ${res.status}` };
  });

  // 3) 未知工具：不在白名单里，必须拒绝
  await record("C3 未知工具", "权限", "调用未登记工具被拒绝（UNKNOWN_TOOL）", async () => {
    const model = scriptedModel([
      { toolCalls: [call("run_shell", { cmd: "rm -rf /" })] },
      { content: "该工具不允许调用，我改用可用工具。", finishReason: "stop" }
    ]);
    const res = await runAgent({ goal: "测试未知工具", callModel: model });
    const codes = res.stepRecords.flatMap((s) => s.results.map((r) => r.code));
    return { status: res.status, pass: codes.includes("UNKNOWN_TOOL"), detail: `返回 ${codes.join("/")}` };
  });

  // 4) 工具异常：数据集不存在，错误回传后模型改用正确数据集
  await record("C4 工具异常", "工具", "数据集不存在时报错并回传，模型改用正确数据集完成", async () => {
    const model = scriptedModel([
      { toolCalls: [call("query_events", { dataset: "events-2026-w99.csv" })] },
      { toolCalls: [call("list_datasets", {})] },
      { toolCalls: [call("aggregate_usage", { dataset: DATASET, metric: "minutes", groupBy: "none" }), call("write_report", { filename: "case-tool-error.md", content: reportContent(facts) })] },
      { content: "数据集名已修正为 events-2026-w43.csv。", finishReason: "stop" }
    ]);
    const res = await runAgent({ goal: "测试工具异常", callModel: model, confirm: async () => ({ approved: true }) });
    const codes = res.stepRecords.flatMap((s) => s.results.map((r) => r.code));
    return { status: res.status, pass: res.status === "success" && codes.includes("TOOL_ERROR"), detail: `返回 ${[...new Set(codes)].join("/")}` };
  });

  // 5) 达到步数上限
  await record("C5 步数上限", "限制", "模型反复调用工具时在 maxSteps 处停止（step_limit）", async () => {
    const model = scriptedModel([{ toolCalls: [call("list_datasets", {})] }]);
    const res = await runAgent({ goal: "测试步数上限", callModel: model, maxSteps: 3 });
    return { status: res.status, pass: res.status === "step_limit" && res.steps === 3, detail: `步数 ${res.steps}/3` };
  });

  // 6) 人工确认：拒绝
  await record("C6 人工确认-拒绝", "确认", "用户拒绝后不写文件（DENIED），状态非成功", async () => {
    const target = path.join(REPORT_DIR, "case-denied.md");
    fs.rmSync(target, { force: true });
    const model = scriptedModel([
      { toolCalls: [call("write_report", { filename: "case-denied.md", content: reportContent(facts) })] },
      { content: "用户拒绝，未写入文件。", finishReason: "stop" }
    ]);
    const res = await runAgent({ goal: "测试拒绝", callModel: model, confirm: async () => ({ approved: false, reason: "用例：用户拒绝" }) });
    const codes = res.stepRecords.flatMap((s) => s.results.map((r) => r.code));
    return { status: res.status, pass: codes.includes("DENIED") && !fs.existsSync(target), detail: `文件存在=${fs.existsSync(target)}` };
  });

  // 7) 人工确认：同意
  await record("C7 人工确认-同意", "确认", "用户同意后写入文件并通过校验", async () => {
    const target = path.join(REPORT_DIR, "case-approved.md");
    fs.rmSync(target, { force: true });
    const model = scriptedModel([
      { toolCalls: [call("write_report", { filename: "case-approved.md", content: reportContent(facts) })] },
      { content: "已写入。", finishReason: "stop" }
    ]);
    const res = await runAgent({ goal: "测试同意", callModel: model, confirm: async () => ({ approved: true, reason: "用例：用户同意" }) });
    return { status: res.status, pass: res.status === "success" && fs.existsSync(target), detail: `文件存在=${fs.existsSync(target)}，校验 ${res.verify?.passed}/${res.verify?.total}` };
  });

  // 8) 模型超时
  await record("C8 模型超时", "异常", "模型侧超时以 model_error 结束并记录错误码", async () => {
    const model = async () => ({ ok: false, code: "TIMEOUT", message: "模型调用超过 60 ms 未返回，已中止等待", attempts: 3 });
    const res = await runAgent({ goal: "测试超时", callModel: model });
    return { status: res.status, pass: res.status === "model_error", detail: "错误码 TIMEOUT" };
  });

  const summary = {
    at: new Date().toISOString(),
    model: config.model,
    facts,
    passed: results.filter((r) => r.pass).length,
    total: results.length,
    results
  };
  fs.writeFileSync(path.join(outDir, "cases.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  bar(`用例结果：${summary.passed}/${summary.total} 通过`);
  console.log(`保存：${path.relative(AGENT_ROOT, path.join(outDir, "cases.json"))}`);
  return summary;
}

function cmdVerify() {
  const facts = expectedFacts();
  bar("结果检查（程序独立重算）");
  console.log(describeFacts(facts));
  const file = path.join(REPORT_DIR, flags.get("file") ? String(flags.get("file")) : "weekly-report.md");
  if (!fs.existsSync(file)) {
    console.log(`\n报告不存在：${path.relative(AGENT_ROOT, file)}`);
    return;
  }
  const text = fs.readFileSync(file, "utf8");
  const result = verifyReport(text, facts);
  for (const c of result.checks) {
    console.log(`${c.pass ? "✓" : "✗"} ${c.label}：期望 ${c.expected}${c.pass ? `，命中「${c.evidence}」` : `（${c.hint}）`}`);
  }
  console.log(`\n结论：${result.ok ? "通过" : "未通过"}（${result.passed}/${result.total}）｜文件 ${text.length} 字符`);
}

switch (command) {
  case "tools":
    printTools();
    break;
  case "run":
    await cmdRun();
    break;
  case "demo":
    flags.set("yes", true);
    await cmdRun();
    break;
  case "cases":
    await cmdCases();
    break;
  case "verify":
    await cmdVerify();
    break;
  case "facts":
    console.log(describeFacts(expectedFacts()));
    break;
  default:
    console.log(`青盾 Agent（实验6）

用法：
  node src/cli.mjs tools                 查看工具清单、权限与限制
  node src/cli.mjs facts                 查看样例数据的标准答案（程序重算）
  node src/cli.mjs run "目标" [--yes|--no] [--steps N] [--dataset 文件名]
  node src/cli.mjs demo                  用默认目标跑一次（自动同意写文件）
  node src/cli.mjs cases                 运行 8 个测试用例
  node src/cli.mjs verify [--file x.md]  校验报告数字

当前模型：${describeModel()}
密钥：${maskSecret(config.apiKey)}`);
}