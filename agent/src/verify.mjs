import { loadDataset, filterRows } from "./data.mjs";

/**
 * 结果检查：不从模型回答里取数字，而是由程序独立重算一遍“标准答案”，
 * 再检查报告里是否出现同样的数字。模型说“已完成”不算完成。
 */

export const DATASET = "events-2026-w43.csv";

export function expectedFacts(dataset = DATASET) {
  const ds = loadDataset(dataset);
  const rows = ds.rows;
  const totalMinutes = rows.reduce((s, r) => s + r.minutes, 0);
  const sleepMinutes = rows.filter((r) => r.sleepWindow).reduce((s, r) => s + r.minutes, 0);
  const alarms = rows.filter((r) => r.alarmLevel !== "");
  const l3 = rows.filter((r) => r.alarmLevel === "L3");

  const byApp = new Map();
  for (const r of rows) byApp.set(r.app, (byApp.get(r.app) ?? 0) + r.minutes);
  const topApp = [...byApp.entries()].sort((a, b) => b[1] - a[1])[0];

  const byAlarmCategory = new Map();
  for (const r of l3) byAlarmCategory.set(r.alarmCategory || "未分类", (byAlarmCategory.get(r.alarmCategory || "未分类") ?? 0) + 1);
  const topL3Category = [...byAlarmCategory.entries()].sort((a, b) => b[1] - a[1])[0];

  return {
    dataset,
    rowCount: rows.length,
    dateFrom: ds.meta.dateFrom,
    dateTo: ds.meta.dateTo,
    totalMinutes,
    sleepMinutes,
    alarmTotal: alarms.length,
    l3Count: l3.length,
    topApp: { name: topApp?.[0] ?? null, minutes: topApp?.[1] ?? 0 },
    topL3Category: { name: topL3Category?.[0] ?? null, count: topL3Category?.[1] ?? 0 },
    appTotals: [...byApp.entries()].map(([app, minutes]) => ({ app, minutes })).sort((a, b) => b.minutes - a.minutes)
  };
}

const CHECK_DEFS = [
  {
    id: "total_minutes",
    label: "总使用时长（分钟）",
    keywords: ["总使用时长", "总时长", "合计时长", "累计使用"],
    value: (f) => f.totalMinutes
  },
  {
    id: "l3_count",
    label: "L3 硬报警条数",
    keywords: ["L3"],
    value: (f) => f.l3Count
  },
  {
    id: "sleep_minutes",
    label: "睡眠时段使用时长（分钟）",
    keywords: ["睡眠时段"],
    value: (f) => f.sleepMinutes
  },
  {
    id: "top_app",
    label: "使用时长最长的应用名",
    keywords: ["时长最长", "使用最多", "占比最高", "排名第一"],
    value: (f) => f.topApp.name
  }
];

function lineMatches(lines, keywords, needle) {
  const text = String(needle);
  for (const line of lines) {
    if (!keywords.some((k) => line.includes(k))) continue;
    if (line.includes(text)) return line;
  }
  return null;
}

/**
 * @param {string} reportText 报告正文
 * @param {object} facts expectedFacts() 的结果
 */
export function verifyReport(reportText, facts) {
  const lines = String(reportText).split(/\r?\n/);
  const checks = CHECK_DEFS.map((def) => {
    const value = def.value(facts);
    const line = lineMatches(lines, def.keywords, value);
    return {
      id: def.id,
      label: def.label,
      expected: value,
      pass: line !== null,
      evidence: line ? line.trim().slice(0, 120) : null,
      hint: line === null ? `报告里没有找到包含「${def.keywords[0]}」且带 ${value} 的那一行` : null
    };
  });

  const missingSections = ["总使用时长", "L3", "睡眠时段"].filter((k) => !String(reportText).includes(k));
  if (missingSections.length) {
    checks.push({
      id: "sections",
      label: "必需小节",
      expected: missingSections.length === 0,
      pass: false,
      evidence: null,
      hint: `报告缺少必需内容：${missingSections.join("、")}`
    });
  }

  const failed = checks.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: checks.length - failed.length,
    total: checks.length,
    checks,
    failed,
    facts
  };
}

export function describeFacts(facts) {
  return [
    `数据集 ${facts.dataset}（${facts.dateFrom} ~ ${facts.dateTo}，${facts.rowCount} 行）`,
    `总使用时长 ${facts.totalMinutes} 分钟`,
    `睡眠时段 ${facts.sleepMinutes} 分钟`,
    `报警 ${facts.alarmTotal} 条，其中 L3 ${facts.l3Count} 条`,
    `最长应用 ${facts.topApp.name}（${facts.topApp.minutes} 分钟）`
  ].join("；");
}