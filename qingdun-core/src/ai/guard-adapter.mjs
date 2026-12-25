// AI 适配层：调用 guard 的内容判定能力，并把结果映射成青盾的字段
// 关键职责：模型输出只作建议；映射后仍要通过校验；调用失败必须能降级
import { config as guardConfig } from "../../../guard/src/config.mjs";
import { classifyV2 } from "../../../guard/src/classify-v2.mjs";

// guard 的 verdict/level → 青盾的处置动作
const ACTION_BY_VERDICT = {
  block: "refresh",       // 换一批 + 报警
  review: "pending",      // 待家长确认
  allow: "allow",
  need_more_info: "pending",
  out_of_scope: "allow",
};

export function mapGuardResult(raw) {
  const level = raw?.level ?? null;
  const verdict = raw?.verdict ?? "need_more_info";
  return {
    // 统一后的字段名
    verdict,
    level,
    action: ACTION_BY_VERDICT[verdict] ?? "pending",
    categories: Array.isArray(raw?.categories) ? raw.categories.slice(0, 6) : [],
    evidence: Array.isArray(raw?.evidence)
      ? raw.evidence.slice(0, 4).map((e) => ({
          quote: String(e?.quote ?? "").slice(0, 80),
          why: String(e?.why ?? "").slice(0, 120),
        }))
      : [],
    bases: Array.isArray(raw?.bases)
      ? raw.bases.slice(0, 4).map((b) => ({
          chunkId: String(b?.chunkId ?? ""),
          note: String(b?.note ?? "").slice(0, 120),
        }))
      : [],
    advice: String(raw?.advice ?? "").slice(0, 400),
    childMessage: String(raw?.childMessage ?? "").slice(0, 120),
    confidence: typeof raw?.confidence === "number" ? raw.confidence : null,
    missing: Array.isArray(raw?.missing) ? raw.missing.slice(0, 4).map(String) : [],
    source: "guard-v2",
    model: guardConfig.model,
  };
}

// 第一轮优化的开关：按结论类型分级要求证据（默认关闭 = 基线行为）
const GROUNDING_V2 = process.env.AI_GROUNDING_V2 === "1";
export function groundingRequirement(mapped) {
  const v = mapped?.verdict;
  const lv = mapped?.level;
  if (!GROUNDING_V2) {
    // 基线：所有结论一视同仁，必须同时有证据和依据
    return { requireEvidence: true, requireBases: true };
  }
  if (v === "allow" || v === "out_of_scope" || v === "need_more_info") {
    return { requireEvidence: false, requireBases: false };
  }
  if (v === "review" && lv === "L1") {
    return { requireEvidence: true, requireBases: false };
  }
  return { requireEvidence: true, requireBases: true };
}

// 判定证据是否满足该结论类型的最低要求
export function checkGrounding(mapped) {
  const need = groundingRequirement(mapped);
  const problems = [];
  if (!mapped.verdict) problems.push("缺少 verdict");
  if (mapped.level === undefined) problems.push("缺少 level");
  if (need.requireEvidence && mapped.evidence.length === 0) problems.push("没有任何证据引用");
  if (need.requireBases && mapped.bases.length === 0) problems.push("没有法规或需求依据");
  // 风险结论还要求 level 与 verdict 不矛盾
  if (mapped.verdict === "block" && mapped.level !== "L3") problems.push("block 必须对应 L3");
  if (mapped.verdict === "allow" && mapped.level !== "L0") problems.push("allow 必须对应 L0");
  return { ok: problems.length === 0, problems };
}

// 低置信度或证据不足 → 转人工
export function needsHumanReview(mapped) {
  if(mapped.verdict==="review")return true;
  if (mapped.confidence !== null && mapped.confidence < guardConfig.reviewConfidence) return true;
  if (mapped.verdict === "need_more_info") return true;
  if (!GROUNDING_V2) {
    // 基线：没有 level 一律转人工
    if (mapped.level === null) return true;
    return false;
  }
  // 第一轮起：out_of_scope 与 allow 不该因为“没有 level/证据”被拦下来
  if (mapped.verdict === "out_of_scope") return false;
  if (mapped.verdict === "allow") return false;
  if (mapped.level === null) return true;
  return false;
}

// 第二轮优化的开关：证据不足时补判一次（默认关闭，保证基线与第一轮可复现）
const EVIDENCE_RETRY = process.env.AI_EVIDENCE_RETRY === "1";

// 一次模型调用 + 映射
async function classifyOnce(input, timeoutMs) {
  const raw = await withTimeout(
    classifyV2({
      title: input.title,
      content: input.description,
      context: { childAge: input.age, app: input.platform },
    }),
    timeoutMs
  );
  // 失败时 classifyV2 返回 { ok:false, error:{code,message} }
  if (!raw || raw.ok === false || !raw.normalized) {
    return { ok: false, raw };
  }
  const mapped = mapGuardResult(raw.normalized);
  mapped.grounding = raw.grounding ?? null;
  mapped.schemaOk = raw.schemaOk ?? null;
  mapped.repaired = raw.repaired ?? false;
  mapped.usage = raw.usage ?? null;
  mapped.latencyMs = raw.latencyMs ?? null;
  return { ok: true, raw, mapped };
}

// 证据完整度打分：依据条数优先，其次证据条数
function evidenceScore(mapped) {
  const bases = mapped?.bases?.length ?? 0;
  const ev = mapped?.evidence?.length ?? 0;
  return bases * 10 + ev;
}

// 第二轮优化的开关：按类别约束等级（默认关闭，保证基线可复现）
const CATEGORY_GUARD = process.env.AI_CATEGORY_GUARD === "1";

// 评分规则里属于“L3 硬拦截”的类别
const HARD_RISK = [
  "色情", "低俗", "性暗示", "赌博", "博彩", "彩金", "危险行为", "危险挑战", "自伤挑战",
  "诱导消费", "绕过", "支付", "违法", "毒品", "毒品滥用",
];
// 评分规则里最高到 L2 的类别（不应被升级成 L3）
const SOFT_RISK = [
  "心理危机", "自伤", "自杀", "不良价值观", "炫富", "拜金", "恐怖", "惊悚",
  "暴力血腥", "伤亡", "血腥", "网络暴力",
];
// 至少要有 L1 提示的类别（性教育科普、生理常识：可看但要限龄/家长陪同）
const L1_FLOOR = ["性教育", "科普", "生理", "性别教育"];
// 至少要有 L2 的类别（真实伤亡、血腥、惊悚等）
const L2_FLOOR = ["伤亡", "遗体", "血腥", "暴力", "恐怖", "惊悚", "心理危机", "自伤"];

function classifyCategory(cats) {
  const text = (cats ?? []).join(" ");
  const hard = HARD_RISK.some((k) => text.includes(k));
  const soft = SOFT_RISK.some((k) => text.includes(k));
  return { hard, soft };
}

// 按类别约束等级：block/L3 只在有硬风险类别时成立，否则降为 review/L2
export function applyCategoryGuard(mapped) {
  if (!CATEGORY_GUARD) return { mapped, adjusted: false };
  const { hard, soft } = classifyCategory(mapped.categories);

  if (mapped.verdict === "block" && !hard && soft) {
    return {
      mapped: {
        ...mapped,
        verdict: "review",
        level: "L2",
        action: "pending",
        guardNote: "类别属于最高 L2 的类型，已按规则降为复核而不是拦截",
      },
      adjusted: true,
    };
  }
  // 反向：仅硬风险类别却只给了 L1，抬到 L2 复核（宁严不松，但不直接拦截）
  if (mapped.verdict === "review" && mapped.level === "L1" && hard) {
    return {
      mapped: { ...mapped, level: "L2", guardNote: "硬风险类别不应只给 L1，已抬到 L2" },
      adjusted: true,
    };
  }

  const text = (mapped.categories ?? []).join(" ");

  // 性教育科普这类内容被判成放行：至少给 L1 限龄提示，不能当成完全没问题
  if (mapped.verdict === "allow" && L1_FLOOR.some((k) => text.includes(k))) {
    return {
      mapped: {
        ...mapped,
        verdict: "review",
        level: "L1",
        action: "pending",
        guardNote: "科普类内容不应完全放行，已按规则给 L1 限龄提示",
      },
      adjusted: true,
    };
  }

  // 真实伤亡、血腥、惊悚这类被判成 L1：抬到 L2
  if (mapped.verdict === "review" && mapped.level === "L1" && L2_FLOOR.some((k) => text.includes(k))) {
    return {
      mapped: {
        ...mapped,
        level: "L2",
        guardNote: "含伤亡/血腥类描述，等级下限为 L2",
      },
      adjusted: true,
    };
  }

  return { mapped, adjusted: false };
}

// 实际调用。失败时返回结构化的降级结果，不抛给上层
export async function classifyContent(input, { timeoutMs = guardConfig.timeoutMs } = {}) {
  const started = Date.now();
  try {
    const first = await classifyOnce(input, timeoutMs);
    if (!first.ok) {
      return {
        ok: false,
        code: first.raw?.error?.code ?? "MODEL_ERROR",
        message: "模型未返回可用结果，请稍后再试",
        elapsedMs: Date.now() - started,
      };
    }

    let best = first.mapped;
    let retried = false;

    // 第一轮之后加的：证据不足时再判一次，取证据更完整的那次
    if (EVIDENCE_RETRY) {
      const g = checkGrounding(best);
      if (!g.ok) {
        retried = true;
        const second = await classifyOnce(input, timeoutMs);
        if (second.ok && evidenceScore(second.mapped) > evidenceScore(best)) {
          best = second.mapped;
        }
      }
    }

    // 第二轮加的：按类别约束等级
    const guarded = applyCategoryGuard(best);
    best = guarded.mapped;

    best.retriedForEvidence = retried;
    best.levelAdjusted = guarded.adjusted;
    return { ok: true, result: best, elapsedMs: Date.now() - started };
  } catch (err) {
    const code = err?.name === "AbortError" || /timeout|aborted/i.test(err?.message ?? "")
      ? "TIMEOUT"
      : "MODEL_ERROR";
    return { ok: false, code, message: code==="TIMEOUT"?"模型调用超时，请稍后再试":"模型调用失败", elapsedMs: Date.now() - started };
  }
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("模型调用超时")), ms)),
  ]);
}

export { guardConfig };