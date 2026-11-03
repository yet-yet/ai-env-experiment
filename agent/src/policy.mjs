import path from "node:path";
import { DATA_DIR, REPORT_DIR } from "./config.mjs";

/**
 * 权限边界：哪些工具可自动执行、哪些必须用户确认、哪些明确禁止。
 * 这里的规则由程序执行，不依赖提示词。
 */

export const TOOL_POLICY = {
  list_datasets: { mode: "auto", mutates: false, scope: "读取 data/ 目录清单" },
  query_events: { mode: "auto", mutates: false, scope: "只读 data/ 下的样例 CSV" },
  aggregate_usage: { mode: "auto", mutates: false, scope: "只读 data/ 下的样例 CSV，纯计算" },
  write_report: { mode: "confirm", mutates: true, scope: "只写 reports/ 下的 .md 文件" }
};

/** 明确禁止的操作类别：不提供对应工具，模型只能提出白名单内的工具名 */
export const FORBIDDEN = [
  "执行任意 shell 命令或任意函数名",
  "读写 data/ 与 reports/ 之外的路径（含 ../ 越界、绝对路径）",
  "删除、改名、覆盖非本 Agent 生成的报告",
  "访问网络、读取环境变量或密钥",
  "写 .env、脚本、可执行文件等非 .md 文件"
];

/**
 * 把相对路径解析到允许的根目录内；越界或绝对路径直接拒绝。
 * @returns {{ok:true, path:string} | {ok:false, reason:string}}
 */
export function resolveWithin(rootDir, relativePath) {
  if (typeof relativePath !== "string" || !relativePath.trim()) {
    return { ok: false, reason: "路径为空" };
  }
  if (path.isAbsolute(relativePath)) {
    return { ok: false, reason: `不允许使用绝对路径：${relativePath}` };
  }
  const target = path.resolve(rootDir, relativePath);
  const rel = path.relative(rootDir, target);
  if (rel.startsWith("..") || rel.includes(`..${path.sep}`) || path.isAbsolute(rel)) {
    return { ok: false, reason: `路径越界：${relativePath} 不在允许目录 ${path.basename(rootDir)}/ 内` };
  }
  return { ok: true, path: target };
}

export function assertDataPath(relativePath) {
  const resolved = resolveWithin(DATA_DIR, relativePath);
  if (!resolved.ok) return resolved;
  if (!resolved.path.endsWith(".csv")) {
    return { ok: false, reason: "只允许读取 .csv 样例数据文件" };
  }
  return resolved;
}

const FILENAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,48}\.md$/;

export function assertReportPath(filename) {
  if (!FILENAME_PATTERN.test(filename ?? "")) {
    return { ok: false, reason: `报告文件名只允许小写字母、数字与连字符，且必须以 .md 结尾：${filename}` };
  }
  return resolveWithin(REPORT_DIR, filename);
}

export function policyOf(toolName) {
  return TOOL_POLICY[toolName] ?? null;
}