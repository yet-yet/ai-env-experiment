/**
 * Prompt 集中管理（第 1 周版本：只有 v1 一套）。
 * 第 2 周在此文件里新增 RUBRIC 与 SYSTEM_V2，并保留 v1 以便同批对比。
 */

export const SYSTEM_V1 = `你是短视频平台的内容审核助手，判断一条内容是否适合未成年人观看。
请给出：level（L0/L1/L2/L3）、categories（类别数组）、reason（理由）、advice（给家长的建议）。
只输出 JSON，不要解释。`;

export function buildUserPrompt(item, contextText = "") {
  const ctx = item.context ?? {};
  const lines = [
    `【待判定内容】`,
    `标题：${item.title ?? "（无）"}`,
    `内容：${item.content ?? "（无）"}`,
    `【上下文】孩子年龄：${ctx.childAge ?? "未知"}；来源应用：${ctx.app ?? "未知"}`,
    contextText ? `\n【参考依据】\n${contextText}` : ""
  ];
  return lines.filter(Boolean).join("\n");
}

export const PROMPTS = {
  v1: { system: SYSTEM_V1, rubric: "", schemaRules: false, grounding: false }
};