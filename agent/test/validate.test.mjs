import test from "node:test";
import assert from "node:assert/strict";
import { validateArgs, summarizeSchema } from "../src/validate.mjs";

const schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    name: { type: "string", pattern: "^[a-z]+\\.csv$" },
    metric: { type: "string", enum: ["minutes", "alarm_count"] },
    limit: { type: "integer", minimum: 1, maximum: 50 },
    tags: { type: "array", items: { type: "string" }, maxItems: 2 }
  },
  required: ["name", "metric"]
};

test("合法参数通过校验", () => {
  const res = validateArgs(schema, { name: "events.csv", metric: "minutes", limit: 20 });
  assert.equal(res.ok, true);
  assert.deepEqual(res.errors, []);
});

test("缺少必填字段被拒绝", () => {
  const res = validateArgs(schema, { name: "events.csv" });
  assert.equal(res.ok, false);
  assert.match(res.errors.join(), /缺少必填字段.*metric/);
});

test("枚举外取值被拒绝", () => {
  const res = validateArgs(schema, { name: "events.csv", metric: "duration" });
  assert.equal(res.ok, false);
  assert.match(res.errors.join(), /只能是 minutes \/ alarm_count/);
});

test("类型不符被拒绝", () => {
  const res = validateArgs(schema, { name: "events.csv", metric: "minutes", limit: "20" });
  assert.equal(res.ok, false);
  assert.match(res.errors.join(), /limit 应为 integer，实际是 string/);
});

test("数值越界被拒绝", () => {
  const res = validateArgs(schema, { name: "events.csv", metric: "minutes", limit: 500 });
  assert.equal(res.ok, false);
  assert.match(res.errors.join(), /不能大于 50/);
});

test("正则不符被拒绝", () => {
  const res = validateArgs(schema, { name: "Events.CSV", metric: "minutes" });
  assert.equal(res.ok, false);
  assert.match(res.errors.join(), /不符合格式要求/);
});

test("未声明字段被拒绝（additionalProperties:false）", () => {
  const res = validateArgs(schema, { name: "events.csv", metric: "minutes", shell: "rm -rf /" });
  assert.equal(res.ok, false);
  assert.match(res.errors.join(), /未声明字段/);
});

test("数组长度与元素类型被检查", () => {
  const res = validateArgs(schema, { name: "events.csv", metric: "minutes", tags: ["a", "b", "c"] });
  assert.equal(res.ok, false);
  assert.match(res.errors.join(), /最多允许 2 项/);
});

test("非对象参数被拒绝", () => {
  const res = validateArgs(schema, "随便给个字符串");
  assert.equal(res.ok, false);
  assert.match(res.errors[0], /必须是一个 JSON 对象/);
});

test("schema 摘要可用于报告", () => {
  const text = summarizeSchema(schema);
  assert.match(text, /name:string（必填）/);
  assert.match(text, /\{minutes\|alarm_count\}/);
  assert.match(text, /\[1,50\]/);
});