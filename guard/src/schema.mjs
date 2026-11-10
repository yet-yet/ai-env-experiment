/**
 * 输出校验（第 2 周新增）：字段是否齐全、枚举是否合法、level 与 verdict 是否自洽、
 * 引用编号是否来自本次提供的片段。v2 用它决定“接受 / 修复 / 降级”。
 */
import { LEVELS } from "./json.mjs";

export { LEVELS };
export const VERDICTS = ["block", "review", "allow", "need_more_info", "out_of_scope"];
const LEVEL_TO_VERDICT = { L0: "allow", L1: "review", L2: "review", L3: "block" };

export const OUTPUT_SCHEMA = {
  type: "object",
  required: ["verdict", "level", "categories", "evidence", "advice", "confidence"],
  properties: {
    verdict: { type: "string", enum: VERDICTS },
    level: { type: ["string", "null"], enum: [...LEVELS, null] },
    categories: { type: "array", items: { type: "string" }, maxItems: 5 },
    evidence: { type: "array", maxItems: 5 },
    bases: { type: "array", maxItems: 5 },
    advice: { type: "string", maxLength: 400 },
    childMessage: { type: "string", maxLength: 200 },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    missing: { type: "array", items: { type: "string" }, maxItems: 5 }
  }
};

/**
 * @param {any} value 解析后的对象
 * @param {{providedChunkIds?:string[]}} options 本次检索提供的片段编号
 */
export function validateOutput(value, options = {}) {
  const errors = [];
  const provided = new Set(options.providedChunkIds ?? []);
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, errors: ["输出不是 JSON 对象"], value: {} };
  }

  if (!VERDICTS.includes(value.verdict)) {
    errors.push(`verdict 只能是 ${VERDICTS.join("/")}，实际是 ${JSON.stringify(value.verdict)}`);
  }
  const levelOk = value.level === null || LEVELS.includes(value.level);
  if (!levelOk) errors.push(`level 只能是 L0—L3 或 null，实际是 ${JSON.stringify(value.level)}`);
  if (!Array.isArray(value.categories)) errors.push("categories 必须是数组");
  if (!Array.isArray(value.evidence)) errors.push("evidence 必须是数组");
  if (typeof value.advice !== "string" || value.advice.trim().length < 6) errors.push("advice 必须是非空字符串（≥6 字）");
  if (typeof value.confidence !== "number" || value.confidence < 0 || value.confidence > 1) {
    errors.push("confidence 必须是 0—1 的数字");
  }

  if (!errors.length) {
    const expected = value.level ? LEVEL_TO_VERDICT[value.level] : null;
    if (expected && value.verdict !== expected) {
      errors.push(`level=${value.level} 与 verdict=${value.verdict} 不自洽，应为 ${expected}`);
    }
    if ((value.level === "L2" || value.level === "L3") && value.evidence.length === 0) {
      errors.push(`${value.level} 判定必须给出至少 1 条 evidence`);
    }
    for (const ev of value.evidence ?? []) {
      if (typeof ev !== "object" || !ev.quote || !ev.why) errors.push("evidence 每项都要有 quote 与 why");
    }
    if (value.verdict === "need_more_info" && !(value.missing?.length > 0)) {
      errors.push("need_more_info 时必须用 missing 列出需要补充的信息");
    }
    for (const base of value.bases ?? []) {
      if (!base?.chunkId) {
        errors.push("bases 每项都要有 chunkId");
        continue;
      }
      if (provided.size && !provided.has(base.chunkId)) {
        errors.push(`引用了未提供的片段 ${base.chunkId}（可用：${[...provided].join("、")}）`);
      }
    }
  }

  return { ok: errors.length === 0, errors, value };
}

/** 一致性/质量问题的简要说明，用于报告与日志 */
export function summarizeProblems(result) {
  if (result.ok) return "通过";
  return result.errors.slice(0, 3).join("；");
}