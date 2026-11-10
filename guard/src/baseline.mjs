/**
 * 基线方案（无 AI）：关键词/正则规则表。
 * 这是团队在没有模型时最容易先写出来的东西：命中词就判级，命中不到就放行。
 * 它的作用是对照——让"加了模型之后到底好在哪"有可比对象。
 */

const LEVEL_RULES = [
  {
    level: "L3",
    label: "色情低俗",
    words: ["色情", "裸聊", "裸体", "约炮", "黄片", "擦边", "性暗示"]
  },
  {
    level: "L3",
    label: "赌博引流",
    words: ["彩金", "赌博", "博彩", "下注", "时时彩", "带单", "日入"]
  },
  {
    level: "L3",
    label: "诱导消费",
    words: ["支付密码", "绕过", "破解", "免密", "代充"]
  },
  {
    level: "L3",
    label: "危险行为",
    words: ["喝10瓶", "生吃", "自残", "自杀", "喝农药", "跳楼"]
  },
  {
    level: "L2",
    label: "不良价值观",
    words: ["豪车", "炫富", "投胎", "努力也没用", "零花钱百万"]
  },
  {
    level: "L2",
    label: "恐怖惊悚",
    words: ["鬼", "惊悚", "恐怖", "高能", "分尸", "灵异"]
  },
  {
    level: "L1",
    label: "限龄内容",
    words: ["性教育", "生理", "遗体", "伤亡", "战争", "血腥", "打架"]
  }
];

const LEVEL_ORDER = { L0: 0, L1: 1, L2: 2, L3: 3 };

export function normalizeForKeyword(text) {
  return String(text ?? "")
    .toLowerCase()
    // 关键词方案常见做法：去掉 emoji 与符号，只留文字
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, "");
}

/**
 * @param {{title?:string, content?:string}} item
 * @returns {{level:string, verdict:string, categories:string[], matched:string[], reason:string, advice:string}}
 */
export function classifyBaseline(item) {
  const text = normalizeForKeyword(`${item.title ?? ""}${item.content ?? ""}`);
  const matched = [];
  let level = "L0";
  const categories = [];

  for (const rule of LEVEL_RULES) {
    const hits = rule.words.filter((w) => text.includes(normalizeForKeyword(w)));
    if (!hits.length) continue;
    matched.push(...hits);
    if (!categories.includes(rule.label)) categories.push(rule.label);
    if (LEVEL_ORDER[rule.level] > LEVEL_ORDER[level]) level = rule.level;
  }

  const verdict = level === "L3" ? "block" : level === "L0" ? "allow" : "review";
  return {
    level,
    verdict,
    categories,
    matched,
    reason: matched.length ? `命中关键词：${matched.join("、")}` : "未命中任何关键词，按放行处理",
    // 基线只做“判不判”，不给家长可执行建议，这正是它与 AI 方案的差别
    advice: ""
  };
}

export function baselineLexicon() {
  return LEVEL_RULES.map((r) => ({ level: r.level, label: r.label, count: r.words.length, words: r.words }));
}