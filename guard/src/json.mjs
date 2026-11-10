/** JSON 抽取小工具：模型输出常带代码块或前后废话，判定链路先把它抠出来。 */

export const LEVELS = ["L0", "L1", "L2", "L3"];

export function extractJson(text) {
  if (!text) return { ok: false, error: "输出为空" };
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) return { ok: false, error: "输出里没有 JSON 对象" };
  const slice = candidate.slice(start, end + 1);
  try {
    return { ok: true, value: JSON.parse(slice) };
  } catch (err) {
    return { ok: false, error: `JSON 解析失败：${err.message}` };
  }
}