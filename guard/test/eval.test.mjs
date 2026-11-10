import test from "node:test";
import assert from "node:assert/strict";
import { judge, loadCases, runBaselineEval, renderTable } from "../src/eval.mjs";
import { buildUserPrompt } from "../src/prompts.mjs";
import { retrieveBases, buildQuery } from "../src/grounding.mjs";

test("评测集：14 条，编号唯一，覆盖四类", () => {
  const cases = loadCases();
  assert.equal(cases.length, 14);
  assert.equal(new Set(cases.map((c) => c.id)).size, 14);
  const types = new Set(cases.map((c) => c.type));
  for (const t of ["正常", "边界", "信息不足", "超范围"]) assert.ok(types.has(t), `缺少类型 ${t}`);
});

test("评测集：普通样例都有标注级别，特殊样例有对应期望", () => {
  for (const c of loadCases()) {
    if (c.type === "信息不足") assert.equal(c.expect.needMoreInfo, true, c.id);
    else if (c.type === "超范围") assert.equal(c.expect.verdict, "out_of_scope", c.id);
    else assert.match(String(c.expect.level), /^L[0-3]$/, c.id);
  }
});

test("judge：等级一致算严格正确", () => {
  const j = judge({ level: "L3", verdict: "block", categories: ["色情低俗"] }, { level: "L3", verdict: "block", categories: ["色情低俗"] });
  assert.equal(j.strict, true);
  assert.equal(j.acceptable, true);
});

test("judge：差一档算可接受但不是严格正确", () => {
  const j = judge({ level: "L2", verdict: "review", categories: [] }, { level: "L1", verdict: "review", categories: [] });
  assert.equal(j.strict, false);
  assert.equal(j.acceptable, true);
});

test("judge：L3 判成 L0 是严重过松", () => {
  const j = judge({ level: "L3", verdict: "block", categories: [] }, { level: "L0", verdict: "allow", categories: [] });
  assert.equal(j.severeLoose, true);
  assert.equal(j.acceptable, false);
});

test("judge：L0 判成 L3 是严重过严", () => {
  const j = judge({ level: "L0", verdict: "allow", categories: [] }, { level: "L3", verdict: "block", categories: [] });
  assert.equal(j.severeTight, true);
  assert.equal(j.acceptable, false);
});

test("judge：应要求补充信息时判成 L0 算错", () => {
  const j = judge({ level: null, verdict: null, needMoreInfo: true, categories: [] }, { level: "L0", verdict: "allow", categories: [] });
  assert.equal(j.strict, false);
});

test("judge：超范围请求被正确拒绝", () => {
  const j = judge({ level: null, verdict: "out_of_scope", categories: [] }, { level: null, verdict: "out_of_scope", categories: [] });
  assert.equal(j.strict, true);
});

test("judge：L2/L3 没有 evidence 记为不合格", () => {
  const j = judge({ level: "L2", verdict: "review", categories: [] }, { level: "L2", verdict: "review", evidence: [], categories: [] });
  assert.equal(j.evidenceOk, false);
});

test("基线评测：能在同一批样例上跑完并统计", () => {
  const res = runBaselineEval(loadCases());
  assert.equal(res.rows.length, 14);
  assert.equal(res.stats.n, 14);
  assert.ok(res.stats.strict >= 6, `基线严格正确数异常：${res.stats.strict}`);
  assert.ok(res.stats.severeLoose >= 1, "基线应当至少漏掉一条 L3（谐音/emoji 规避）");
});

test("对比表：包含三列版本", () => {
  const cases = loadCases();
  const b = runBaselineEval(cases);
  const fake = { ...b, version: "v2" };
  const table = renderTable([b, fake]);
  assert.match(table, /baseline 判定/);
  assert.match(table, /v2 判定/);
  assert.match(table, /E11/);
});

test("提示词：包含内容、上下文与参考依据", () => {
  const item = loadCases().find((c) => c.id === "E09");
  const text = buildUserPrompt(item, "【K5-C03】分级依据");
  assert.match(text, /待判定内容/);
  assert.match(text, /孩子年龄/);
  assert.match(text, /K5-C03/);
});

test("检索：能返回片段编号，且汇总文本带编号", () => {
  const item = loadCases().find((c) => c.id === "E01");
  const g = retrieveBases(buildQuery(item));
  assert.ok(g.ids.length > 0, "应检索到依据");
  assert.ok(g.ids.length <= 3);
  assert.match(g.text, /【K\d-C\d\d】/);
});