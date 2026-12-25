// 测试用例：覆盖策略校验、时长统计、分级报警与异常处理
import test from "node:test";
import assert from "node:assert/strict";
import { buildPolicy, tierOfAge, validatePolicy } from "../src/domain/policy.mjs";
import { buildContinuousSegments, evaluateAlerts, sleepWindowMinutes } from "../src/domain/usage.mjs";

const basePolicy = () =>
  buildPolicy({
    age: 10,
    softLimitMin: 90,
    continuousLimitMin: 180,
    sleepStart: "22:30",
    sleepEnd: "07:00",
    interests: ["恐龙", "篮球"],
  });

const at = (h, m = 0) => {
  const d = new Date(2026, 10, 20, h, m, 0);
  return d.toISOString();
};

test("TC-01 年龄换算到档位，边界值正确", () => {
  assert.equal(tierOfAge(2), "D1");
  assert.equal(tierOfAge(3), "D2");
  assert.equal(tierOfAge(11), "D3");
  assert.equal(tierOfAge(12), "D4");
  assert.equal(tierOfAge(17), "D5");
});

test("TC-02 非法年龄与越界阈值被拒绝并给出原因", () => {
  assert.throws(() => tierOfAge(18), RangeError);
  const r = validatePolicy({
    age: 10, softLimitMin: 5, continuousLimitMin: 999,
    sleepStart: "25:00", sleepEnd: "07:00", interests: [],
  });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("软阈值")));
  assert.ok(r.errors.some((e) => e.includes("连续使用阈值")));
  assert.ok(r.errors.some((e) => e.includes("时间超出范围")));
});

test("TC-03 跨零点的睡眠时段被正确识别", () => {
  const p = basePolicy();
  assert.equal(p.crossesMidnight, true);
  assert.equal(p.tier, "D3");
  assert.deepEqual(p.interests, ["恐龙", "篮球"]);
});

test("TC-04 中断超过 5 分钟重新计段，跨应用合并", () => {
  const sessions = [
    { packageName: "com.ss.android.ugc.aweme", startedAt: at(19, 0), endedAt: at(19, 40), foreground: true, interactive: true },
    { packageName: "com.xingin.xhs", startedAt: at(19, 43), endedAt: at(20, 10), foreground: true, interactive: true },
    { packageName: "com.ss.android.ugc.aweme", startedAt: at(21, 0), endedAt: at(21, 30), foreground: true, interactive: true },
  ];
  const segs = buildContinuousSegments(sessions);
  assert.equal(segs.length, 2);
  assert.equal(segs[0].minutes, 70);
  assert.deepEqual(segs[0].packages.sort(), ["com.ss.android.ugc.aweme", "com.xingin.xhs"]);
  assert.equal(segs[1].minutes, 30);
});

test("TC-05 连续使用达到 180 分钟生成 L3，重复计算不重复报警", () => {
  const sessions = [
    { packageName: "com.ss.android.ugc.aweme", startedAt: at(18, 0), endedAt: at(21, 5), foreground: true, interactive: true },
  ];
  const first = evaluateAlerts({ policy: basePolicy(), sessions, existingAlerts: [], now: new Date(2026, 10, 20, 21, 10) });
  const l3 = first.fresh.find((a) => a.alertClass === "continuous_use");
  assert.ok(l3, "应生成连续使用报警");
  assert.equal(l3.level, "L3");

  const second = evaluateAlerts({
    policy: basePolicy(), sessions,
    existingAlerts: first.fresh.map((a, i) => ({ ...a, id: i })),
    now: new Date(2026, 10, 20, 21, 11),
  });
  assert.equal(second.fresh.length, 0);
  assert.equal(second.suppressed.length, first.fresh.length);
});

test("TC-06 睡眠时段只统计非通讯类应用", () => {
  const sessions = [
    { packageName: "com.ss.android.ugc.aweme", startedAt: at(23, 0), endedAt: at(23, 50), foreground: true, interactive: true },
    { packageName: "com.tencent.mm", startedAt: at(23, 50), endedAt: at(23, 59), foreground: true, interactive: true },
  ];
  const minutes = sleepWindowMinutes(sessions, basePolicy());
  assert.equal(minutes, 50);
});

test("TC-07 未超过软阈值 80% 时不产生任何报警", () => {
  const sessions = [
    { packageName: "com.ss.android.ugc.aweme", startedAt: at(19, 0), endedAt: at(19, 30), foreground: true, interactive: true },
  ];
  const r = evaluateAlerts({ policy: basePolicy(), sessions, existingAlerts: [], now: new Date(2026, 10, 20, 19, 40) });
  assert.equal(r.fresh.length, 0);
  assert.equal(r.summary.totalMin, 30);
});

test("TC-08 空会话列表不报错，统计为 0", () => {
  const r = evaluateAlerts({ policy: basePolicy(), sessions: [], existingAlerts: [], now: new Date(2026, 10, 20) });
  assert.equal(r.summary.totalMin, 0);
  assert.equal(r.summary.continuousMin, 0);
  assert.equal(r.fresh.length, 0);
});