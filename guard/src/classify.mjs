/**
 * 判定主链路（v1）：一次模型调用，无检索依据、无字段校验、无修复。
 * 这是第 1 周的可运行初版，保留下来用于和 v2 在同一批样例上对比。
 */
import { config } from "./config.mjs";
import { callChat } from "./llm.mjs";
import { SYSTEM_V1, buildUserPrompt } from "./prompts.mjs";
import { extractJson, LEVELS } from "./json.mjs";

const LEVEL_ORDER = { L0: 0, L1: 1, L2: 2, L3: 3 };

function normLevel(value) {
  if (typeof value !== "string") return null;
  const upper = value.toUpperCase().trim();
  return LEVELS.includes(upper) ? upper : null;
}

function verdictFromLevel(level) {
  if (level === "L3") return "block";
  if (level === "L1" || level === "L2") return "review";
  if (level === "L0") return "allow";
  return "review";
}

/** v1 只要求 level/categories/reason/advice，这里适配成统一结构便于和 v2 对比 */
function adaptV1(parsed, text) {
  const level = normLevel(parsed?.level ?? parsed?.Level);
  const categories = Array.isArray(parsed?.categories) ? parsed.categories : [];
  const reason = parsed?.reason ?? parsed?.why ?? "";
  const advice = parsed?.advice ?? "";
  const saysUnsure = /无法判断|信息不足|不确定|无法确定/.test(String(text ?? ""));
  return {
    verdict: level ? verdictFromLevel(level) : saysUnsure ? "need_more_info" : "review",
    level,
    categories,
    evidence: reason ? [{ quote: "", why: String(reason) }] : [],
    bases: [],
    advice: String(advice ?? ""),
    childMessage: "",
    confidence: null,
    missing: saysUnsure && !level ? ["更具体的内容描述"] : []
  };
}

export async function classifyV1(item) {
  const started = Date.now();
  const messages = [
    { role: "system", content: SYSTEM_V1 },
    { role: "user", content: buildUserPrompt(item) }
  ];
  const res = await callChat({ messages, jsonMode: false });
  if (!res.ok) {
    return {
      version: "v1",
      ok: false,
      error: { code: res.code, message: res.message, attempts: res.attempts },
      latencyMs: Date.now() - started
    };
  }
  const parsed = extractJson(res.content);
  const normalized = parsed.ok
    ? adaptV1(parsed.value, res.content)
    : {
        verdict: "review",
        level: null,
        categories: [],
        evidence: [],
        bases: [],
        advice: "",
        confidence: null,
        missing: [],
        parseError: parsed.error
      };
  return {
    version: "v1",
    ok: parsed.ok,
    normalized,
    schemaOk: false, // v1 没有字段校验，这一列必然为 0
    schemaErrors: parsed.ok ? [] : [parsed.error],
    repaired: false,
    repairRounds: 0,
    grounding: { skipped: true, reason: "v1 不检索依据", ids: [], coverage: 0 },
    raw: res.content,
    usage: res.usage,
    model: res.model,
    latencyMs: Date.now() - started,
    callMs: res.latencyMs
  };
}

/** 统一入口：v2 按需动态加载，保证 v1 可以独立运行 */
export async function classify(item, version = config.version) {
  if (version === "v1") return classifyV1(item);
  const { classifyV2 } = await import("./classify-v2.mjs");
  return classifyV2(item);
}

export async function classifyV2Lazy(item) {
  const { classifyV2 } = await import("./classify-v2.mjs");
  return classifyV2(item);
}

export { LEVEL_ORDER, verdictFromLevel };
