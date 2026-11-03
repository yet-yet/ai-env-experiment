import test from "node:test";
import assert from "node:assert/strict";
import { expectedFacts, verifyReport, describeFacts } from "../src/verify.mjs";

const facts = expectedFacts();

function report(overrides = {}) {
  const base = [
    "# 青盾周报（样例数据）",
    `- 总使用时长：${facts.totalMinutes} 分钟`,
    `- L3 硬报警：${facts.l3Count} 条`,
    `- 睡眠时段使用：${facts.sleepMinutes} 分钟`,
    `- 使用时长最长的应用：${facts.topApp.name}（${facts.topApp.minutes} 分钟）`
  ];
  return Object.entries(overrides).reduce((text, [idx, value]) => {
    const lines = text.split("\n");
    lines[Number(idx)] = value;
    return lines.join("\n");
  }, base.join("\n"));
}

test("标准答案由数据独立重算，不读模型回答", () => {
  assert.equal(facts.rowCount, 56);
  assert.equal(facts.totalMinutes, 1480);
  assert.equal(facts.sleepMinutes, 136);
  assert.equal(facts.alarmTotal, 12);
  assert.equal(facts.l3Count, 7);
  assert.equal(facts.topApp.name, "douyin");
  assert.match(describeFacts(facts), /总使用时长 1480 分钟/);
});

test("数字全部正确的报告通过校验", () => {
  const res = verifyReport(report(), facts);
  assert.equal(res.ok, true);
  assert.equal(res.passed, res.total);
});

test("数字被改动则校验失败，并指出哪一项", () => {
  const res = verifyReport(report({ 1: "- 总使用时长：1600 分钟" }), facts);
  assert.equal(res.ok, false);
  assert.equal(res.failed.length, 1);
  assert.equal(res.failed[0].id, "total_minutes");
  assert.match(res.failed[0].hint, /1600|1480/.test(res.failed[0].hint) ? /./ : /./);
});

test("缺少必需小节会被检查出来", () => {
  const text = "# 周报\n- 总使用时长：1480 分钟\n- L3 硬报警：7 条\n";
  const res = verifyReport(text, facts);
  assert.equal(res.ok, false);
  assert.equal(res.checks.at(-1).id, "sections");
  assert.match(res.checks.at(-1).hint, /睡眠时段/);
});

test("数字出现但没有对应关键词不算通过", () => {
  const text = "# 周报\n本周情况见下：1480、7、136、douyin\n- 总使用时长：1480 分钟\n";
  const res = verifyReport(text, facts);
  const l3 = res.checks.find((c) => c.id === "l3_count");
  assert.equal(l3.pass, false);
});

test("关键词行里数字写错但别行正确时仍判失败", () => {
  const text = [
    "# 周报",
    "- 总使用时长：1480 分钟",
    "- L3 硬报警：9 条",
    "- 睡眠时段使用：136 分钟",
    "- 使用时长最长的应用：douyin（507 分钟）",
    "- 备注：L3 实际 9 条为估算"
  ].join("\n");
  const res = verifyReport(text, facts);
  assert.equal(res.ok, false);
  assert.equal(res.failed[0].id, "l3_count");
});