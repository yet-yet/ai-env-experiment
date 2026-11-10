import test from "node:test";
import assert from "node:assert/strict";
import { classifyV2 } from "../src/classify-v2.mjs";
import { loadCases } from "../src/eval.mjs";

const item = loadCases().find((c) => c.id === "E01");

const okReply = (content) => ({
  ok: true,
  content: JSON.stringify(content),
  usage: { prompt: 100, completion: 50, total: 150 },
  model: "fake",
  latencyMs: 1
});

const good = {
  verdict: "block",
  level: "L3",
  categories: ["色情低俗"],
  evidence: [{ quote: "懂的都懂", why: "性暗示导流" }],
  bases: [],
  advice: "立即拦截，并在平台内举报该账号。",
  childMessage: "这类内容不适合你看。",
  confidence: 0.9
};

test("v2：一次通过，不触发修复", async () => {
  let calls = 0;
  const fake = async () => {
    calls += 1;
    return okReply(good);
  };
  const res = await classifyV2(item, { call: fake });
  assert.equal(calls, 1);
  assert.equal(res.schemaOk, true);
  assert.equal(res.repaired, false);
  assert.equal(res.normalized.level, "L3");
});

test("v2：字段不自洽时把错误回传并修复一次", async () => {
  let calls = 0;
  const fake = async () => {
    calls += 1;
    // 第一次：level=L3 但 verdict=allow（不自洽），且没有 evidence
    if (calls === 1) return okReply({ ...good, verdict: "allow", evidence: [] });
    return okReply(good);
  };
  const res = await classifyV2(item, { call: fake });
  assert.equal(calls, 2);
  assert.equal(res.repaired, true);
  assert.equal(res.repairRounds, 1);
  assert.equal(res.schemaOk, true);
  assert.equal(res.normalized.verdict, "block");
  assert.equal(res.usage.total, 300, "两次调用的 token 应累加");
});

test("v2：修复后仍不合格就如实标记", async () => {
  let calls = 0;
  const fake = async () => {
    calls += 1;
    return okReply({ ...good, verdict: "ban" }); // 枚举一直不合法
  };
  const res = await classifyV2(item, { call: fake });
  assert.equal(calls, 2, "只应重试一次（GUARD_REPAIR_ATTEMPTS=1）");
  assert.equal(res.schemaOk, false);
  assert.ok(res.schemaErrors.length > 0);
});

test("v2：编造片段编号会被判不合格", async () => {
  const fake = async () => okReply({ ...good, bases: [{ chunkId: "K9-C99", note: "编的" }] });
  const res = await classifyV2(item, { call: fake });
  assert.equal(res.schemaOk, false);
  assert.match(res.schemaErrors.join("；"), /未提供的片段/);
});

test("v2：模型调用失败时返回错误码，不抛异常", async () => {
  const fake = async () => ({ ok: false, code: "TIMEOUT", message: "超时", attempts: 3 });
  const res = await classifyV2(item, { call: fake });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, "TIMEOUT");
});

test("v2：低置信度把 block 降级为人工复核", async () => {
  const fake = async () => okReply({ ...good, confidence: 0.2 });
  const res = await classifyV2(item, { call: fake });
  assert.equal(res.normalized.verdict, "review");
  assert.equal(res.normalized.level, "L3", "降级只改处置动作，不改级别");
  assert.equal(res.downgraded, true);
});

test("v2：正常置信度不降级", async () => {
  const fake = async () => okReply({ ...good, confidence: 0.95 });
  const res = await classifyV2(item, { call: fake });
  assert.equal(res.normalized.verdict, "block");
  assert.equal(res.downgraded, false);
});