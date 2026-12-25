// 数据层：用单个 JSON 文件做持久化，提供初始化、清空与恢复
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(here, "..", "..", "data");
export const DB_FILE = path.join(DATA_DIR, "db.json");

const EMPTY = { policy: null, sessions: [], alerts: [], interests: [], nextId: 1 };

export function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function load() {
  ensureDir();
  if (!fs.existsSync(DB_FILE)) return structuredClone(EMPTY);
  try {
    const raw = fs.readFileSync(DB_FILE, "utf8");
    const data = JSON.parse(raw);
    return { ...structuredClone(EMPTY), ...data };
  } catch (err) {
    // 数据文件损坏时不静默重置，交给上层决定
    const e = new Error(`数据文件无法解析：${err.message}`);
    e.code = "DB_CORRUPT";
    throw e;
  }
}

export function save(data) {
  ensureDir();
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, DB_FILE);
}

export function reset() {
  ensureDir();
  if (fs.existsSync(DB_FILE)) fs.rmSync(DB_FILE, { force: true });
  return structuredClone(EMPTY);
}