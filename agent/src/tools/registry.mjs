import { config } from "../config.mjs";
import { validateArgs } from "../validate.mjs";
import { policyOf, TOOL_POLICY } from "../policy.mjs";
import { aggregateUsageTool, listDatasetsTool, queryEventsTool, writeReportTool, ToolError } from "./handlers.mjs";

/**
 * 工具注册表：模型只能调用这里登记的工具；名称、参数、权限在执行前统一检查。
 * 工具的“最长等待时间”由 TIMEOUT_MS 控制；是否修改数据写在 TOOL_POLICY 里。
 */

export const TIMEOUT_MS = config.toolTimeoutMs;

export const TOOL_DEFS = [
  {
    name: "list_datasets",
    description: "列出 data/ 下可用的样例数据集，返回文件名、行数与日期范围。做任何统计前先调用它确认数据集名称。",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
    handler: listDatasetsTool
  },
  {
    name: "query_events",
    description:
      "按条件查询样例使用事件明细，最多返回 50 行。只用于确认数据长什么样（例如看某个应用某天的事件），不要用它来汇总。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        dataset: { type: "string", pattern: "^[a-z0-9][a-z0-9-]*\\.csv$", description: "数据集文件名，如 events-2026-w43.csv" },
        app: { type: "string", enum: ["douyin", "kuaishou", "bilibili", "xiaohongshu", "game-xy"], description: "应用名" },
        category: { type: "string", enum: ["短视频", "长视频", "社交", "游戏", "学习"], description: "内容类别" },
        dateFrom: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "开始日期，含当天" },
        dateTo: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "结束日期，含当天" },
        limit: { type: "integer", minimum: 1, maximum: 50, description: "返回行数上限，默认 20" },
        offset: { type: "integer", minimum: 0, maximum: 1000, description: "跳过前 N 行，用于翻页" }
      },
      required: ["dataset"]
    },
    handler: queryEventsTool
  },
  {
    name: "aggregate_usage",
    description:
      "对样例数据做聚合统计，返回分组结果与总计。metric=minutes 统计使用时长（分钟），metric=alarm_count 统计报警条数。优先用它拿汇总数字。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        dataset: { type: "string", pattern: "^[a-z0-9][a-z0-9-]*\\.csv$" },
        metric: { type: "string", enum: ["minutes", "alarm_count"], description: "minutes=使用时长；alarm_count=报警条数" },
        groupBy: {
          type: "string",
          enum: ["app", "category", "date", "alarm_level", "alarm_category", "sleep_window", "none"],
          description: "分组维度"
        },
        dateFrom: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        dateTo: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }
      },
      required: ["dataset", "metric", "groupBy"]
    },
    handler: aggregateUsageTool
  },
  {
    name: "write_report",
    description:
      "把周报写入 reports/ 目录（.md 文件）。此操作会修改磁盘文件，执行前需要用户确认。写入前请先把数字统计准确。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        filename: {
          type: "string",
          pattern: "^[a-z0-9][a-z0-9-]{0,48}\\.md$",
          description: "只允许小写字母、数字、连字符，以 .md 结尾，如 weekly-report.md"
        },
        content: { type: "string", maxLength: 8000, description: "报告正文（Markdown）" }
      },
      required: ["filename", "content"]
    },
    handler: writeReportTool
  }
];

const BY_NAME = new Map(TOOL_DEFS.map((t) => [t.name, t]));

/** 给模型用的 function 定义（OpenAI 兼容格式） */
export function toolSchemas() {
  return TOOL_DEFS.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.parameters }
  }));
}

export function toolNames() {
  return TOOL_DEFS.map((t) => t.name);
}

export function describeTools() {
  return TOOL_DEFS.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
    policy: TOOL_POLICY[t.name]
  }));
}

function withTimeout(promise, ms, name) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new ToolError("TOOL_TIMEOUT", `工具 ${name} 超过 ${ms} ms 未返回，已停止等待（后台计算可能仍在进行）`);
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * 执行一次工具调用：名称白名单 → 参数校验 → 执行（带超时）→ 结构化结果。
 * 不抛异常，始终返回 {ok, ...}，便于把错误原样回传给模型。
 */
export async function runTool(name, rawArgs, ctx = {}) {
  const started = Date.now();
  const tool = BY_NAME.get(name);
  if (!tool) {
    return {
      ok: false,
      code: "UNKNOWN_TOOL",
      message: `工具 ${name} 不在允许调用的列表中。可用工具：${toolNames().join("、")}`,
      latencyMs: Date.now() - started
    };
  }

  const args = rawArgs ?? {};
  const checked = validateArgs(tool.parameters, args);
  if (!checked.ok) {
    return {
      ok: false,
      code: "BAD_ARGS",
      message: `参数不符合要求：${checked.errors.join("；")}`,
      errors: checked.errors,
      latencyMs: Date.now() - started
    };
  }

  const policy = policyOf(name);
  if (!policy) {
    return { ok: false, code: "POLICY_MISSING", message: `工具 ${name} 缺少权限声明，已拒绝执行`, latencyMs: Date.now() - started };
  }

  try {
    const result = await withTimeout(Promise.resolve(tool.handler(args, ctx)), TIMEOUT_MS, name);
    return { ok: true, result, latencyMs: Date.now() - started, policy };
  } catch (err) {
    const code = err instanceof ToolError ? err.code : "TOOL_ERROR";
    return { ok: false, code, message: err.message, latencyMs: Date.now() - started };
  }
}