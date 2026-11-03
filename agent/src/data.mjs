import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.mjs";

/**
 * 样例数据加载：只从 data/ 目录读取 .csv，解析后做字段校验与范围检查。
 * 数据是合成的（无真实用户信息），字段含义见 README。
 */

const COLUMNS = ["date", "app", "category", "minutes", "alarm_level", "alarm_category", "sleep_window"];
const APP_ENUM = ["douyin", "kuaishou", "bilibili", "xiaohongshu", "game-xy"];
const CATEGORY_ENUM = ["短视频", "长视频", "社交", "游戏", "学习"];
const ALARM_LEVEL_ENUM = ["", "L1", "L2", "L3"];

const cache = new Map();

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const header = lines[0].split(",").map((s) => s.trim());
  const missing = COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`表头缺少字段：${missing.join(", ")}`);
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = lines[i].split(",").map((s) => s.trim());
    if (cells.length !== header.length) {
      throw new Error(`第 ${i + 1} 行列数为 ${cells.length}，表头为 ${header.length} 列`);
    }
    const row = {};
    header.forEach((h, idx) => {
      row[h] = cells[idx];
    });
    rows.push(row);
  }
  return rows;
}

function validateRows(rows, name) {
  const problems = [];
  rows.forEach((row, i) => {
    const line = i + 2;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) problems.push(`第 ${line} 行 date 格式应为 YYYY-MM-DD`);
    if (!APP_ENUM.includes(row.app)) problems.push(`第 ${line} 行 app 不在允许范围：${row.app}`);
    if (!CATEGORY_ENUM.includes(row.category)) problems.push(`第 ${line} 行 category 不在允许范围：${row.category}`);
    const minutes = Number(row.minutes);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 720) {
      problems.push(`第 ${line} 行 minutes 应为 0—720 的整数，实际是 ${row.minutes}`);
    }
    if (!ALARM_LEVEL_ENUM.includes(row.alarm_level)) {
      problems.push(`第 ${line} 行 alarm_level 只能是空/L1/L2/L3，实际是 ${row.alarm_level}`);
    }
    if (row.sleep_window !== "0" && row.sleep_window !== "1") {
      problems.push(`第 ${line} 行 sleep_window 只能是 0 或 1`);
    }
  });
  if (problems.length) {
    const err = new Error(`数据文件 ${name} 校验失败：${problems.slice(0, 5).join("；")}`);
    err.problems = problems;
    throw err;
  }
  return rows.map((r) => ({
    date: r.date,
    app: r.app,
    category: r.category,
    minutes: Number(r.minutes),
    alarmLevel: r.alarm_level,
    alarmCategory: r.alarm_category,
    sleepWindow: r.sleep_window === "1"
  }));
}

export function loadDataset(name) {
  if (cache.has(name)) return cache.get(name);
  if (!/^[a-z0-9][a-z0-9-]*\.csv$/.test(name ?? "")) {
    throw new Error(`数据集名只允许小写字母、数字与连字符，且以 .csv 结尾：${name}`);
  }
  const file = path.join(DATA_DIR, name);
  if (!fs.existsSync(file)) {
    const available = listDatasets().map((d) => d.name).join("、") || "（无）";
    throw new Error(`数据集不存在：${name}；可用数据集：${available}`);
  }
  const text = fs.readFileSync(file, "utf8");
  const rows = validateRows(parseCsv(text), name);
  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const dataset = {
    name,
    rows,
    meta: {
      rowCount: rows.length,
      dateFrom: dates[0] ?? null,
      dateTo: dates.at(-1) ?? null,
      apps: [...new Set(rows.map((r) => r.app))].sort(),
      bytes: Buffer.byteLength(text)
    }
  };
  cache.set(name, dataset);
  return dataset;
}

export function listDatasets() {
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs
    .readdirSync(DATA_DIR)
    .filter((f) => f.endsWith(".csv"))
    .sort()
    .map((f) => {
      try {
        const ds = loadDataset(f);
        return { name: f, ...ds.meta };
      } catch (err) {
        return { name: f, error: err.message };
      }
    });
}

export function filterRows(rows, { app, category, dateFrom, dateTo } = {}) {
  return rows.filter((r) => {
    if (app && r.app !== app) return false;
    if (category && r.category !== category) return false;
    if (dateFrom && r.date < dateFrom) return false;
    if (dateTo && r.date > dateTo) return false;
    return true;
  });
}