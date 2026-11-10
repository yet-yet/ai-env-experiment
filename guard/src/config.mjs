import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const GUARD_ROOT = path.resolve(here, "..");
export const CASES_DIR = path.join(GUARD_ROOT, "data");
export const RUNS_DIR = path.join(GUARD_ROOT, "runs");

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

const fileEnv = loadEnvFile(path.join(GUARD_ROOT, ".env.local"));
const pick = (key, fallback) => process.env[key] ?? fileEnv[key] ?? fallback;
const num = (key, fallback) => {
  const v = Number(pick(key, fallback));
  return Number.isFinite(v) ? v : fallback;
};

export const config = {
  baseUrl: String(pick("LLM_BASE_URL", "https://api.deepseek.com")).replace(/\/+$/, ""),
  model: pick("LLM_MODEL", "deepseek-chat"),
  apiKey: pick("LLM_API_KEY", ""),
  temperature: num("LLM_TEMPERATURE", 0),
  maxTokens: num("LLM_MAX_TOKENS", 1600),
  timeoutMs: num("LLM_TIMEOUT_MS", 60000),
  maxRetries: num("LLM_MAX_RETRIES", 2),
  // 原型版本：v1（第 1 周）/ v2（第 2 周）
  version: pick("GUARD_VERSION", "v2"),
  // 检索：进入上下文的最大片段数与相关性门槛
  topK: num("GUARD_TOPK", 3),
  minCoverage: num("GUARD_MIN_COVERAGE", 0.25),
  // 低置信度转人工复核的阈值（v2）
  reviewConfidence: num("GUARD_REVIEW_CONFIDENCE", 0.55),
  // 输出不合格时的修复重试次数（v2）
  repairAttempts: num("GUARD_REPAIR_ATTEMPTS", 1)
};

export function maskSecret(value = config.apiKey) {
  if (!value) return "（未配置）";
  if (value.length <= 12) return "***";
  return `${value.slice(0, 6)}…${value.slice(-4)}（共 ${value.length} 字符）`;
}

export function requireConfig() {
  if (!config.apiKey || config.apiKey.includes("your-key")) {
    throw new Error("未配置 LLM_API_KEY：请把 .env.example 复制为 .env.local 并填入密钥");
  }
  return config;
}

