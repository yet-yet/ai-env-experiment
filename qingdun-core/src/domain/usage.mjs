// 领域层：时长统计与分级报警规则（纯函数）
// 对应实验3 的「时长统计服务」「报警规则」，含 5 分钟断段、跨应用合并、通讯类排除。

export const BREAK_GAP_MIN = 5;          // 中断超过 5 分钟即重新计时
const COMM_PACKAGES = new Set(["com.tencent.mm", "com.tencent.mobileqq"]);

function toMin(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) throw new RangeError(`时间格式无效：${ts}`);
  return d.getTime() / 60000;
}

// 按本地时区取“自然日内的分钟数”，用于判断是否落在睡眠时段
function toLocalMin(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) throw new RangeError(`时间格式无效：${ts}`);
  return (d.getTime() - d.getTimezoneOffset() * 60000) / 60000;
}

function hmToMin(text) {
  const [h, m] = String(text).split(":").map(Number);
  return h * 60 + m;
}

// 把一串会话合并成连续段：前台有交互、间隔不超过 5 分钟、跨应用合并
export function buildContinuousSegments(sessions, gapMin = BREAK_GAP_MIN) {
  const usable = sessions
    .filter((s) => s.foreground && s.interactive)
    .map((s) => ({ ...s, start: toMin(s.startedAt), end: toMin(s.endedAt) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);

  const segments = [];
  let cur = null;
  for (const s of usable) {
    if (!cur) {
      cur = { start: s.start, end: s.end, minutes: s.end - s.start, packages: new Set([s.packageName]) };
      continue;
    }
    if (s.start - cur.end < gapMin) {
      cur.end = Math.max(cur.end, s.end);
      cur.minutes = cur.end - cur.start;
      cur.packages.add(s.packageName);
    } else {
      segments.push(cur);
      cur = { start: s.start, end: s.end, minutes: s.end - s.start, packages: new Set([s.packageName]) };
    }
  }
  if (cur) segments.push(cur);
  return segments.map((s) => ({
    minutes: Math.round(s.minutes),
    packages: [...s.packages],
    start: new Date(s.start * 60000).toISOString(),
    end: new Date(s.end * 60000).toISOString(),
  }));
}

// 睡眠时段内的累计分钟数：只算非通讯类，且只保留时长不保留应用明细
export function sleepWindowMinutes(sessions, policy) {
  const start = hmToMin(policy.sleepStart);
  const end = hmToMin(policy.sleepEnd);
  const crosses = end < start;

  let total = 0;
  for (const s of sessions) {
    if (COMM_PACKAGES.has(s.packageName)) continue;
    // 用本地时间含义的分钟数，避免 UTC 偏移把时段算错
    const a = toLocalMin(s.startedAt);
    const b = toLocalMin(s.endedAt);
    if (b <= a) continue;
    // 逐个自然日切片计算与睡眠窗口的重叠
    const dayStart = Math.floor(a / 1440) - 1;
    const dayEnd = Math.floor(b / 1440) + 1;
    for (let d = dayStart; d <= dayEnd; d++) {
      const base = d * 1440;
      const wS = base + start;
      const wE = crosses ? base + 1440 + end : base + end;
      const lo = Math.max(a, wS);
      const hi = Math.min(b, wE);
      if (hi > lo) total += hi - lo;
    }
  }
  return Math.round(total);
}

export function longestSegment(segments) {
  return segments.reduce((m, s) => Math.max(m, s.minutes), 0);
}

// 分级报警：L1 只给孩子看，L2 当日汇总，L3 实时必达
export function evaluateAlerts({ policy, sessions, existingAlerts = [], now = new Date() }) {
  const segments = buildContinuousSegments(sessions);
  const totalMin = Math.round(
    sessions.filter((s) => s.foreground).reduce((sum, s) => sum + (toMin(s.endedAt) - toMin(s.startedAt)), 0)
  );
  const contMin = longestSegment(segments);
  const sleepMin = sleepWindowMinutes(sessions, policy);
  const alerts = [];

  if (contMin >= policy.continuousLimitMin) {
    alerts.push({
      level: "L3",
      alertClass: "continuous_use",
      dedupKey: `continuous_use|system|${dayKey(now)}|${Math.floor(contMin / policy.continuousLimitMin)}`,
      reason: `连续使用 ${contMin} 分钟，超过阈值 ${policy.continuousLimitMin} 分钟`,
      value: contMin,
    });
  }

  if (sleepMin > 30) {
    alerts.push({
      level: "L3",
      alertClass: "sleep_use",
      dedupKey: `sleep_use|system|${dayKey(now)}`,
      reason: `睡眠时段累计使用 ${sleepMin} 分钟，超过 30 分钟`,
      value: sleepMin,
    });
  }

  if (totalMin > policy.softLimitMin) {
    alerts.push({
      level: "L2",
      alertClass: "soft_limit",
      dedupKey: `soft_limit|system|${dayKey(now)}`,
      reason: `当日累计使用 ${totalMin} 分钟，超过软阈值 ${policy.softLimitMin} 分钟`,
      value: totalMin,
    });
  } else if (totalMin >= Math.round(policy.softLimitMin * 0.8)) {
    alerts.push({
      level: "L1",
      alertClass: "soft_limit_warn",
      dedupKey: `soft_limit_warn|system|${dayKey(now)}`,
      reason: `当日累计使用 ${totalMin} 分钟，已达软阈值的 80%`,
      value: totalMin,
      toChildOnly: true,
    });
  }

  const seen = new Set(existingAlerts.map((a) => a.dedupKey));
  return {
    summary: { totalMin, continuousMin: contMin, sleepMin, segments: segments.length },
    fresh: alerts.filter((a) => !seen.has(a.dedupKey)),
    suppressed: alerts.filter((a) => seen.has(a.dedupKey)).map((a) => a.dedupKey),
  };
}

export function dayKey(date) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

// 兴趣可见性按年龄分档
export function visibleInterest(age, tag) {
  if (age < 12) return { name: tag.name, weight: tag.weight, source: tag.source };
  if (age < 16) return { name: tag.name };
  return { count: 1 };
}