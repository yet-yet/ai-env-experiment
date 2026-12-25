// 领域层：分档策略引擎（纯函数，不依赖任何外部系统）
// 对应实验3 的「分档策略引擎」，负责把年龄换算成阈值矩阵，并校验家长输入。

export const AGE_TIERS = {
  D1: { label: "不满 3 岁", minAge: 0, maxAge: 2 },
  D2: { label: "3—8 岁", minAge: 3, maxAge: 7 },
  D3: { label: "8—12 岁", minAge: 8, maxAge: 11 },
  D4: { label: "12—16 岁", minAge: 12, maxAge: 15 },
  D5: { label: "16—18 岁", minAge: 16, maxAge: 17 },
};

// 各档位的默认阈值：软阈值（只提醒）、连续使用阈值、睡眠时段
const TIER_DEFAULTS = {
  D1: { softLimitMin: 30, continuousLimitMin: 60, sleepStart: "20:30", sleepEnd: "07:00" },
  D2: { softLimitMin: 60, continuousLimitMin: 120, sleepStart: "21:00", sleepEnd: "07:00" },
  D3: { softLimitMin: 90, continuousLimitMin: 180, sleepStart: "22:30", sleepEnd: "07:00" },
  D4: { softLimitMin: 120, continuousLimitMin: 240, sleepStart: "23:00", sleepEnd: "06:30" },
  D5: { softLimitMin: 150, continuousLimitMin: 300, sleepStart: "23:30", sleepEnd: "06:30" },
};

export const LIMITS = {
  softMinMin: 15,
  softMaxMin: 600,
  continuousMinMin: 15,
  continuousMaxMin: 600,
  maxInterests: 8,
};

export function tierOfAge(age) {
  if (!Number.isInteger(age) || age < 0 || age > 17) {
    throw new RangeError(`年龄必须是 0—17 的整数，收到 ${age}`);
  }
  for (const [code, t] of Object.entries(AGE_TIERS)) {
    if (age >= t.minAge && age <= t.maxAge) return code;
  }
  throw new RangeError(`无法确定年龄 ${age} 的档位`);
}

function parseHM(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(text ?? "").trim());
  if (!m) throw new RangeError(`时间格式应为 HH:MM，收到 ${text}`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) throw new RangeError(`时间超出范围：${text}`);
  return h * 60 + min;
}

export function validatePolicy(input) {
  const errors = [];
  let age = Number(input?.age);
  if (!Number.isInteger(age) || age < 0 || age > 17) errors.push("年龄需为 0—17 的整数");

  const soft = Number(input?.softLimitMin);
  if (!Number.isInteger(soft) || soft < LIMITS.softMinMin || soft > LIMITS.softMaxMin) {
    errors.push(`软阈值需为 ${LIMITS.softMinMin}—${LIMITS.softMaxMin} 的整数分钟`);
  }

  const cont = Number(input?.continuousLimitMin);
  if (!Number.isInteger(cont) || cont < LIMITS.continuousMinMin || cont > LIMITS.continuousMaxMin) {
    errors.push(`连续使用阈值需为 ${LIMITS.continuousMinMin}—${LIMITS.continuousMaxMin} 的整数分钟`);
  }

  let start = null;
  let end = null;
  try {
    start = parseHM(input?.sleepStart);
  } catch (e) {
    errors.push(`睡眠时段起始：${e.message}`);
  }
  try {
    end = parseHM(input?.sleepEnd);
  } catch (e) {
    errors.push(`睡眠时段结束：${e.message}`);
  }
  if (start !== null && end !== null && start === end) {
    errors.push("睡眠时段的起止时间不能相同");
  }

  const interests = Array.isArray(input?.interests) ? input.interests : [];
  if (interests.length > LIMITS.maxInterests) {
    errors.push(`兴趣方向最多 ${LIMITS.maxInterests} 个，收到 ${interests.length} 个`);
  }
  const cleaned = [];
  for (const raw of interests) {
    const name = String(raw ?? "").trim();
    if (!name) continue;
    if (name.length > 12) errors.push(`兴趣方向「${name}」超过 12 个字`);
    if (!cleaned.includes(name)) cleaned.push(name);
  }

  return { ok: errors.length === 0, errors, interests: cleaned };
}

// 由年龄与家长输入生成完整策略对象
export function buildPolicy(input) {
  const check = validatePolicy(input);
  if (!check.ok) {
    const err = new Error(check.errors.join("；"));
    err.code = "POLICY_INVALID";
    err.details = check.errors;
    throw err;
  }
  const age = Number(input.age);
  const tier = tierOfAge(age);
  const defaults = TIER_DEFAULTS[tier];
  const start = parseHM(input.sleepStart);
  const end = parseHM(input.sleepEnd);

  return {
    tier,
    tierLabel: AGE_TIERS[tier].label,
    age,
    softLimitMin: Number(input.softLimitMin),
    continuousLimitMin: Number(input.continuousLimitMin),
    sleepStart: String(input.sleepStart).trim(),
    sleepEnd: String(input.sleepEnd).trim(),
    // 结束早于开始视为跨天，这里只记录下来，供时长归属使用
    crossesMidnight: end < start,
    interests: check.interests,
    defaults,
  };
}

export function defaultPolicyForAge(age) {
  const tier = tierOfAge(age);
  const d = TIER_DEFAULTS[tier];
  return buildPolicy({
    age,
    softLimitMin: d.softLimitMin,
    continuousLimitMin: d.continuousLimitMin,
    sleepStart: d.sleepStart,
    sleepEnd: d.sleepEnd,
    interests: [],
  });
}