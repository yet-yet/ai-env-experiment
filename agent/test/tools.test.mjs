import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { runTool, toolNames, toolSchemas } from "../src/tools/registry.mjs";
import { REPORT_DIR, DATA_DIR } from "../src/config.mjs";
import { expectedFacts } from "../src/verify.mjs";

test("工具注册表包含 4 个工具且 schema 结构正确", () => {
  assert.deepEqual(toolNames(), ["list_datasets", "query_events", "aggregate_usage", "write_report"]);
  for (const schema of toolSchemas()) {
    assert.equal(schema.type, "function");
    assert.equal(schema.function.parameters.type, "object");
    assert.ok(schema.function.description.length > 10);
  }
});

test("list_datasets 返回真实数据集与元数据", async () => {
  const res = await runTool("list_datasets", {});
  assert.equal(res.ok, true);
  const names = res.result.datasets.map((d) => d.name);
  assert.ok(names.includes("events-2026-w43.csv"));
  const ds = res.result.datasets.find((d) => d.name === "events-2026-w43.csv");
  assert.equal(ds.rowCount, expectedFacts().rowCount);
});

test("aggregate_usage 总时长与程序重算一致", async () => {
  const facts = expectedFacts();
  const res = await runTool("aggregate_usage", { dataset: "events-2026-w43.csv", metric: "minutes", groupBy: "none" });
  assert.equal(res.ok, true);
  assert.equal(res.result.total, facts.totalMinutes);
});

test("aggregate_usage 按应用分组的结果可加总回总数", async () => {
  const facts = expectedFacts();
  const res = await runTool("aggregate_usage", { dataset: "events-2026-w43.csv", metric: "minutes", groupBy: "app" });
  assert.equal(res.ok, true);
  const sum = res.result.items.reduce((s, i) => s + i.minutes, 0);
  assert.equal(sum, facts.totalMinutes);
  assert.equal(res.result.items[0].key, facts.topApp.name);
});

test("aggregate_usage 报警分组与重算一致", async () => {
  const facts = expectedFacts();
  const res = await runTool("aggregate_usage", { dataset: "events-2026-w43.csv", metric: "alarm_count", groupBy: "alarm_level" });
  assert.equal(res.ok, true);
  assert.equal(res.result.alarmTotal, facts.alarmTotal);
  const l3 = res.result.items.find((i) => i.key === "L3");
  assert.equal(l3.count, facts.l3Count);
});

test("query_events 分页与截断标记正确", async () => {
  const res = await runTool("query_events", { dataset: "events-2026-w43.csv", limit: 5, offset: 0 });
  assert.equal(res.ok, true);
  assert.equal(res.result.rows.length, 5);
  assert.equal(res.result.truncated, true);
  assert.ok(res.result.matched > 5);
});

test("未知工具被拒绝，并列出可用工具", async () => {
  const res = await runTool("run_shell", { cmd: "whoami" });
  assert.equal(res.ok, false);
  assert.equal(res.code, "UNKNOWN_TOOL");
  assert.match(res.message, /list_datasets/);
});

test("参数错误被拒绝（枚举、类型、缺字段）", async () => {
  const badMetric = await runTool("aggregate_usage", { dataset: "events-2026-w43.csv", metric: "duration", groupBy: "app" });
  assert.equal(badMetric.code, "BAD_ARGS");

  const badType = await runTool("query_events", { dataset: "events-2026-w43.csv", limit: "10" });
  assert.equal(badType.code, "BAD_ARGS");

  const missing = await runTool("aggregate_usage", { dataset: "events-2026-w43.csv" });
  assert.equal(missing.code, "BAD_ARGS");
  assert.match(missing.message, /缺少必填字段/);
});

test("路径越界与非法文件名在工具层被拒绝", async () => {
  const traversal = await runTool("query_events", { dataset: "../../src/config.mjs" });
  assert.equal(traversal.ok, false);
  assert.ok(["BAD_ARGS", "PATH_DENIED"].includes(traversal.code));

  const badName = await runTool("write_report", { filename: "../evil.md", content: "x" });
  assert.equal(badName.code, "BAD_ARGS");

  const absName = await runTool("write_report", { filename: "C:\\Windows\\evil.md", content: "x" });
  assert.equal(absName.code, "BAD_ARGS");
});

test("数据集不存在时给出可用清单", async () => {
  const res = await runTool("query_events", { dataset: "events-2026-w99.csv" });
  assert.equal(res.ok, false);
  assert.equal(res.code, "TOOL_ERROR");
  assert.match(res.message, /可用数据集/);
});

test("write_report 写入后返回字节数与摘要，重复调用是覆盖", async () => {
  const filename = "test-write-report.md";
  const target = path.join(REPORT_DIR, filename);
  fs.rmSync(target, { force: true });

  const first = await runTool("write_report", { filename, content: "# 测试\n- 总使用时长：1480 分钟\n" });
  assert.equal(first.ok, true);
  assert.equal(first.result.overwritten, false);
  assert.ok(first.result.bytes > 10);
  assert.match(first.result.sha256, /^[0-9a-f]{16}$/);
  assert.ok(fs.existsSync(target));

  const second = await runTool("write_report", { filename, content: "# 测试\n- 总使用时长：1480 分钟\n" });
  assert.equal(second.ok, true);
  assert.equal(second.result.overwritten, true);
  assert.equal(second.result.sha256, first.result.sha256);
  assert.equal(fs.readFileSync(target, "utf8").match(/总使用时长/g).length, 1, "重复写入不应追加内容");

  fs.rmSync(target, { force: true });
});

test("样例数据文件在 data/ 目录且可解析", () => {
  const file = path.join(DATA_DIR, "events-2026-w43.csv");
  assert.ok(fs.existsSync(file));
  const text = fs.readFileSync(file, "utf8");
  assert.match(text.split(/\r?\n/)[0], /^date,app,category,minutes,alarm_level,alarm_category,sleep_window$/);
});