import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { REPORT_DIR } from "../config.mjs";
import { loadDataset, filterRows, listDatasets } from "../data.mjs";
import { assertDataPath, assertReportPath } from "../policy.mjs";

/**
 * 工具实现。每个 handler 只管“业务”，不做权限判断；
 * 权限（路径白名单、是否需确认）由 policy.mjs + registry 在执行前统一完成。
 */

export class ToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ToolError";
    this.code = code;
  }
}

function requireDataset(name) {
  const checked = assertDataPath(name);
  if (!checked.ok) throw new ToolError("PATH_DENIED", checked.reason);
  return loadDataset(name);
}

/** 1) 列出可用样例数据集 */
export function listDatasetsTool() {
  const datasets = listDatasets();
  if (!datasets.length) {
    return { datasets: [], note: "data/ 下没有找到 .csv 样例数据，请先运行 npm run data" };
  }
  return { datasets };
}

/** 2) 查询事件明细（最多 50 条，避免把整表塞进上下文） */
export function queryEventsTool(args) {
  const dataset = requireDataset(args.dataset);
  const rows = filterRows(dataset.rows, args);
  const limit = args.limit ?? 20;
  const offset = args.offset ?? 0;
  const page = rows.slice(offset, offset + limit);
  return {
    dataset: dataset.name,
    matched: rows.length,
    returned: page.length,
    offset,
    limit,
    truncated: offset + page.length < rows.length,
    columns: ["date", "app", "category", "minutes", "alarmLevel", "alarmCategory", "sleepWindow"],
    rows: page
  };
}

/** 3) 聚合统计（纯计算，不写任何文件） */
export function aggregateUsageTool(args) {
  const dataset = requireDataset(args.dataset);
  const rows = filterRows(dataset.rows, args);
  const { metric, groupBy } = args;

  if (metric === "minutes") {
    const groups = new Map();
    for (const row of rows) {
      const key = groupKey(row, groupBy);
      groups.set(key, (groups.get(key) ?? 0) + row.minutes);
    }
    const total = rows.reduce((sum, r) => sum + r.minutes, 0);
    const items = [...groups.entries()]
      .map(([key, minutes]) => ({ key, minutes, share: total ? Number((minutes / total).toFixed(4)) : 0 }))
      .sort((a, b) => b.minutes - a.minutes);
    return { dataset: dataset.name, metric, groupBy, matched: rows.length, total, unit: "minutes", items };
  }

  // metric === "alarm_count"
  const alarms = rows.filter((r) => r.alarmLevel !== "");
  const groups = new Map();
  for (const row of alarms) {
    const key = groupKey(row, groupBy);
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const items = [...groups.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  return {
    dataset: dataset.name,
    metric,
    groupBy,
    matched: rows.length,
    alarmTotal: alarms.length,
    unit: "count",
    items
  };
}

function groupKey(row, groupBy) {
  switch (groupBy) {
    case "app":
      return row.app;
    case "category":
      return row.category;
    case "date":
      return row.date;
    case "alarm_level":
      return row.alarmLevel || "无报警";
    case "alarm_category":
      return row.alarmCategory || "无报警";
    case "sleep_window":
      return row.sleepWindow ? "睡眠时段(22:30-07:00)" : "非睡眠时段";
    case "none":
      return "全部";
    default:
      return "全部";
  }
}

/** 4) 写报告（需要人工确认；只写 reports/ 下的 .md） */
export function writeReportTool(args) {
  const checked = assertReportPath(args.filename);
  if (!checked.ok) throw new ToolError("PATH_DENIED", checked.reason);
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const exists = fs.existsSync(checked.path);
  const content = args.content.endsWith("\n") ? args.content : `${args.content}\n`;
  fs.writeFileSync(checked.path, content, "utf8");
  const buffer = Buffer.from(content, "utf8");
  return {
    path: path.relative(path.dirname(REPORT_DIR), checked.path).replace(/\\/g, "/"),
    bytes: buffer.byteLength,
    sha256: crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 16),
    // 重复调用是“覆盖”而不是“追加”，因此不会产生内容重复；覆盖前是否已有文件如实返回
    overwritten: exists
  };
}