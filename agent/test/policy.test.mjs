import test from "node:test";
import assert from "node:assert/strict";
import { resolveWithin, assertDataPath, assertReportPath, TOOL_POLICY, policyOf } from "../src/policy.mjs";
import { DATA_DIR, REPORT_DIR } from "../src/config.mjs";

test("允许目录内的相对路径被解析到该目录", () => {
  const res = resolveWithin(DATA_DIR, "events-2026-w43.csv");
  assert.equal(res.ok, true);
  assert.equal(res.path, `${DATA_DIR}\\events-2026-w43.csv`);
});

test(".. 越界被拒绝", () => {
  const res = resolveWithin(DATA_DIR, "../../src/config.mjs");
  assert.equal(res.ok, false);
  assert.match(res.reason, /越界/);
});

test("绝对路径被拒绝", () => {
  const res = resolveWithin(DATA_DIR, "C:\\Windows\\win.ini");
  assert.equal(res.ok, false);
  assert.match(res.reason, /绝对路径/);
});

test("只允许读取 .csv 数据文件", () => {
  assert.equal(assertDataPath("events.csv").ok, true);
  const bad = assertDataPath("events.txt");
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /\.csv/);
});

test("报告文件名只允许小写字母数字连字符和 .md", () => {
  assert.equal(assertReportPath("weekly-report.md").ok, true);
  for (const bad of ["Weekly.md", "../evil.md", "a.sh", "x".repeat(60) + ".md"]) {
    assert.equal(assertReportPath(bad).ok, false, `${bad} 应被拒绝`);
  }
});

test("权限表把写操作标为需确认", () => {
  assert.equal(policyOf("list_datasets").mode, "auto");
  assert.equal(policyOf("query_events").mode, "auto");
  assert.equal(policyOf("aggregate_usage").mode, "auto");
  assert.equal(policyOf("write_report").mode, "confirm");
  assert.equal(policyOf("write_report").mutates, true);
  assert.equal(policyOf("run_shell"), null);
});

test("所有登记工具都有权限声明", () => {
  for (const [name, policy] of Object.entries(TOOL_POLICY)) {
    assert.ok(policy.mode === "auto" || policy.mode === "confirm", `${name} 的 mode 非法`);
    assert.equal(typeof policy.mutates, "boolean");
  }
});

test("报告目录常量指向 agent/reports", () => {
  assert.ok(REPORT_DIR.endsWith("reports"));
});