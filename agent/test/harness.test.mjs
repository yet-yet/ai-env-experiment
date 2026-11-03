import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { runAgent, buildGoal } from "../src/harness.mjs";
import { expectedFacts } from "../src/verify.mjs";
import { REPORT_DIR } from "../src/config.mjs";

const facts = expectedFacts();

const goodReport = [
  "# 青盾周报（样例数据）",
  `- 总使用时长：${facts.totalMinutes} 分钟`,
  `- L3 硬报警：${facts.l3Count} 条`,
  `- 睡眠时段使用：${facts.sleepMinutes} 分钟`,
  `- 使用时长最长的应用：${facts.topApp.name}（${facts.topApp.minutes} 分钟）`
].join("\n");

const call = (name, args, id = "c1") => ({
  id,
  type: "function",
  function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) }
});

function scripted(responses) {
  const seen = [];
  let i = 0;
  const fn = async ({ messages }) => {
    seen.push(structuredClone(messages));
    const r = responses[Math.min(i, responses.length - 1)];
    i += 1;
    return {
      ok: true,
      content: "",
      toolCalls: [],
      finishReason: "stop",
      usage: { prompt: 10, completion: 5, total: 15 },
      model: "scripted",
      latencyMs: 1,
      ...r
    };
  };
  fn.seen = seen;
  return fn;
}

test("正常完成：走完工具循环并通过结果校验", async () => {
  const filename = "test-harness-ok.md";
  fs.rmSync(path.join(REPORT_DIR, filename), { force: true });
  const model = scripted([
    { toolCalls: [call("list_datasets", {})] },
    { toolCalls: [call("aggregate_usage", { dataset: "events-2026-w43.csv", metric: "minutes", groupBy: "none" })] },
    { toolCalls: [call("write_report", { filename, content: goodReport })] },
    { content: "已完成。" }
  ]);
  const res = await runAgent({ goal: buildGoal(), callModel: model, confirm: async () => ({ approved: true }) });
  assert.equal(res.status, "success");
  assert.equal(res.steps, 4);
  assert.equal(res.verify.ok, true);
  assert.equal(res.reportPath, `reports/${filename}`);
  assert.ok(fs.existsSync(path.join(REPORT_DIR, filename)));
  fs.rmSync(path.join(REPORT_DIR, filename), { force: true });
});

test("工具结果按接口要求回填到上下文（role=tool + tool_call_id）", async () => {
  const model = scripted([
    { toolCalls: [call("list_datasets", {}, "call_abc")] },
    { content: "结束" }
  ]);
  await runAgent({ goal: "测试上下文回填", callModel: model });
  const second = model.seen[1];
  const assistant = second.find((m) => m.role === "assistant" && m.tool_calls);
  const toolMsg = second.find((m) => m.role === "tool");
  assert.ok(assistant, "assistant 消息里应保留 tool_calls");
  assert.equal(assistant.tool_calls[0].id, "call_abc");
  assert.equal(toolMsg.tool_call_id, "call_abc");
  const payload = JSON.parse(toolMsg.content);
  assert.equal(payload.ok, true);
  assert.ok(payload.data.datasets.length >= 1);
});

test("参数错误以 BAD_ARGS 回传，模型可据此改正", async () => {
  const model = scripted([
    { toolCalls: [call("aggregate_usage", { dataset: "events-2026-w43.csv", metric: "duration", groupBy: "app" })] },
    { content: "参数已修正" }
  ]);
  const res = await runAgent({ goal: "测试参数错误", callModel: model });
  assert.equal(res.stepRecords[0].results[0].code, "BAD_ARGS");
  const toolMsg = model.seen[1].find((m) => m.role === "tool");
  const payload = JSON.parse(toolMsg.content);
  assert.equal(payload.ok, false);
  assert.match(payload.message, /参数不符合要求/);
});

test("工具参数不是合法 JSON 时返回 BAD_ARGS_JSON", async () => {
  const model = scripted([
    { toolCalls: [{ id: "c1", type: "function", function: { name: "query_events", arguments: "{dataset: events}" } }] },
    { content: "改正" }
  ]);
  const res = await runAgent({ goal: "测试坏 JSON", callModel: model });
  assert.equal(res.stepRecords[0].results[0].code, "BAD_ARGS_JSON");
});

test("未登记的工具名被拒绝，不执行任何操作", async () => {
  const model = scripted([{ toolCalls: [call("exec_shell", { cmd: "whoami" })] }, { content: "放弃" }]);
  const res = await runAgent({ goal: "测试白名单", callModel: model });
  assert.equal(res.stepRecords[0].results[0].code, "UNKNOWN_TOOL");
  assert.equal(res.status, "verify_failed");
});

test("达到步数上限时停止并标记 step_limit", async () => {
  const model = scripted([{ toolCalls: [call("list_datasets", {})] }]);
  const res = await runAgent({ goal: "测试步数上限", callModel: model, maxSteps: 3 });
  assert.equal(res.status, "step_limit");
  assert.equal(res.steps, 3);
});

test("总时限到达前检查，超时标记 timeout", async () => {
  const model = scripted([{ content: "不该被执行" }]);
  const res = await runAgent({ goal: "测试总超时", callModel: model, totalTimeoutMs: -1 });
  assert.equal(res.status, "timeout");
  assert.equal(res.steps, 0);
});

test("用户拒绝后不写文件，返回 DENIED", async () => {
  const filename = "test-harness-denied.md";
  const target = path.join(REPORT_DIR, filename);
  fs.rmSync(target, { force: true });
  const model = scripted([
    { toolCalls: [call("write_report", { filename, content: goodReport })] },
    { content: "用户拒绝" }
  ]);
  const res = await runAgent({
    goal: "测试拒绝",
    callModel: model,
    confirm: async () => ({ approved: false, reason: "测试：拒绝" })
  });
  assert.equal(res.stepRecords[0].results[0].code, "DENIED");
  assert.equal(fs.existsSync(target), false, "被拒绝时不应产生文件");
  assert.equal(res.status, "verify_failed");
});

test("模型侧失败以 model_error 结束并记录错误码", async () => {
  const model = async () => ({ ok: false, code: "AUTH", message: "接口返回 401", attempts: 1 });
  const res = await runAgent({ goal: "测试模型失败", callModel: model });
  assert.equal(res.status, "model_error");
  assert.ok(res.steps === 0);
});

test("报告数字不对时触发一次纠正，纠正后通过", async () => {
  const filename = "test-harness-correct.md";
  fs.rmSync(path.join(REPORT_DIR, filename), { force: true });
  const wrong = goodReport.replace(`总使用时长：${facts.totalMinutes} 分钟`, "总使用时长：999 分钟");
  const model = scripted([
    { toolCalls: [call("write_report", { filename, content: wrong })] },
    { content: "写好了" },
    { toolCalls: [call("write_report", { filename, content: goodReport })] },
    { content: "已修正" }
  ]);
  const res = await runAgent({ goal: "测试纠正", callModel: model, confirm: async () => ({ approved: true }) });
  assert.equal(res.corrections, 1);
  assert.equal(res.status, "success");
  const correctionMsg = model.seen[2]?.find((m) => m.role === "user" && String(m.content).includes("结果检查未通过"));
  assert.ok(correctionMsg, "应把未通过的检查项作为提示发回模型");
  fs.rmSync(path.join(REPORT_DIR, filename), { force: true });
});

test("纠正次数用尽仍未通过则判 verify_failed", async () => {
  const filename = "test-harness-wrong.md";
  fs.rmSync(path.join(REPORT_DIR, filename), { force: true });
  const wrong = goodReport.replace(`睡眠时段使用：${facts.sleepMinutes} 分钟`, "睡眠时段使用：10 分钟");
  const model = scripted([
    { toolCalls: [call("write_report", { filename, content: wrong })] },
    { content: "完成" },
    { content: "还是这样" }
  ]);
  const res = await runAgent({ goal: "测试校验失败", callModel: model, confirm: async () => ({ approved: true }) });
  assert.equal(res.status, "verify_failed");
  assert.equal(res.verify.ok, false);
  assert.ok(res.verify.failed.some((c) => c.id === "sleep_minutes"));
  fs.rmSync(path.join(REPORT_DIR, filename), { force: true });
});

test("没有写报告时校验直接失败并说明原因", async () => {
  const model = scripted([{ content: "我没有写文件" }]);
  const res = await runAgent({ goal: "测试无报告", callModel: model });
  assert.equal(res.status, "verify_failed");
  assert.equal(res.verify.failed[0].id, "missing_report");
});