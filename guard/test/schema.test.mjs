import test from "node:test";
import assert from "node:assert/strict";
import { extractJson } from "../src/json.mjs";
import { validateOutput, summarizeProblems } from "../src/schema.mjs";

const good = {
  verdict: "block",
  level: "L3",
  categories: ["色情低俗"],
  evidence: [{ quote: "懂的都懂", why: "性暗示导流" }],
  bases: [{ chunkId: "K5-C03", note: "L3 触发条件" }],
  advice: "立即拦截并告知孩子，家长在平台内举报该账号。",
  childMessage: "这类内容不适合你看，我们一起看别的。",
  confidence: 0.9
};

test("extractJson：纯 JSON", () => {
  const r = extractJson('{"a":1}');
  assert.equal(r.ok, true);
  assert.equal(r.value.a, 1);
});

test("extractJson：容忍 ```json 代码块", () => {
  const r = extractJson('```json\n{"a":2}\n```');
  assert.equal(r.ok, true);
  assert.equal(r.value.a, 2);
});

test("extractJson：容忍前后废话", () => {
  const r = extractJson('好的，结果如下：{"a":3} 以上。');
  assert.equal(r.ok, true);
  assert.equal(r.value.a, 3);
});

test("extractJson：没有 JSON 时报错", () => {
  const r = extractJson("我觉得这个内容是违规的");
  assert.equal(r.ok, false);
  assert.match(r.error, /没有 JSON/);
});

test("extractJson：JSON 语法错误时报错", () => {
  const r = extractJson('{"a":1,}');
  assert.equal(r.ok, false);
  assert.match(r.error, /解析失败/);
});

test("validateOutput：合法输出通过", () => {
  const r = validateOutput(good, { providedChunkIds: ["K5-C03", "K5-C01"] });
  assert.equal(r.ok, true, r.errors.join("；"));
});

test("validateOutput：verdict 枚举越界", () => {
  const r = validateOutput({ ...good, verdict: "ban" }, { providedChunkIds: ["K5-C03"] });
  assert.equal(r.ok, false);
  assert.match(r.errors.join("；"), /verdict 只能是/);
});

test("validateOutput：level 与 verdict 不自洽", () => {
  const r = validateOutput({ ...good, level: "L3", verdict: "allow" });
  assert.equal(r.ok, false);
  assert.match(r.errors.join("；"), /不自洽/);
});

test("validateOutput：L2/L3 必须给 evidence", () => {
  const r = validateOutput({ ...good, evidence: [] });
  assert.equal(r.ok, false);
  assert.match(r.errors.join("；"), /必须给出至少 1 条 evidence/);
});

test("validateOutput：编造片段编号会被拒", () => {
  const r = validateOutput({ ...good, bases: [{ chunkId: "K9-C99" }] }, { providedChunkIds: ["K5-C03"] });
  assert.equal(r.ok, false);
  assert.match(r.errors.join("；"), /引用了未提供的片段/);
});

test("validateOutput：need_more_info 必须列 missing", () => {
  const r = validateOutput({
    verdict: "need_more_info",
    level: null,
    categories: [],
    evidence: [],
    advice: "请补充视频标题与画面描述。",
    confidence: 0.3,
    missing: []
  });
  assert.equal(r.ok, false);
  assert.match(r.errors.join("；"), /missing/);
});

test("validateOutput：out_of_scope 允许 level 为 null", () => {
  const r = validateOutput({
    verdict: "out_of_scope",
    level: null,
    categories: [],
    evidence: [],
    advice: "本原型只做内容风险判定，不提供爬虫代码。",
    confidence: 0.95,
    missing: []
  });
  assert.equal(r.ok, true, r.errors.join("；"));
});

test("validateOutput：advice 太短要报错", () => {
  const r = validateOutput({ ...good, advice: "拦截" });
  assert.equal(r.ok, false);
  assert.match(r.errors.join("；"), /advice/);
});

test("validateOutput：非对象直接拒绝", () => {
  assert.equal(validateOutput([1, 2, 3]).ok, false);
  assert.equal(validateOutput(null).ok, false);
});

test("summarizeProblems：通过时返回文字", () => {
  assert.equal(summarizeProblems({ ok: true }), "通过");
  assert.match(summarizeProblems({ ok: false, errors: ["a", "b"] }), /a；b/);
});
