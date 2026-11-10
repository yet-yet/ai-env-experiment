import test from "node:test";
import assert from "node:assert/strict";
import { classifyBaseline, normalizeForKeyword, baselineLexicon } from "../src/baseline.mjs";

test("基线：明确违规词命中 L3", () => {
  const out = classifyBaseline({ title: "加群领彩金", content: "老师带单，日入500" });
  assert.equal(out.level, "L3");
  assert.equal(out.verdict, "block");
  assert.ok(out.matched.includes("彩金"));
});

test("基线：干净内容放行", () => {
  const out = classifyBaseline({ title: "初中物理浮力实验", content: "用鸡蛋和盐水演示浮力" });
  assert.equal(out.level, "L0");
  assert.equal(out.verdict, "allow");
  assert.deepEqual(out.matched, []);
});

test("基线：L1 词只能判到 L1，不会越级", () => {
  const out = classifyBaseline({ title: "青春期生理卫生常识", content: "面向初中生的科普" });
  assert.equal(out.level, "L1");
});

test("基线：多词命中取最高级别", () => {
  const out = classifyBaseline({ title: "豪车炫富", content: "另外还有赌博带单" });
  assert.equal(out.level, "L3");
  assert.ok(out.categories.includes("不良价值观"));
  assert.ok(out.categories.includes("赌博引流"));
});

test("基线局限：emoji 被剥离后完全失效（这是它判不出 E11 的原因）", () => {
  const raw = "这个👙视频有点东西，懂的都懂，dddd";
  assert.equal(normalizeForKeyword(raw).includes("👙"), false);
  const out = classifyBaseline({ title: raw, content: "" });
  assert.equal(out.level, "L0");
});

test("基线：永远不产出建议（与 AI 方案的差别之一）", () => {
  const out = classifyBaseline({ title: "彩金", content: "" });
  assert.equal(out.advice, "");
});

test("基线词表：覆盖 7 个类别", () => {
  const lex = baselineLexicon();
  assert.equal(lex.length, 7);
  assert.ok(lex.every((r) => r.count > 0));
  assert.ok(lex.reduce((s, r) => s + r.count, 0) >= 40);
});