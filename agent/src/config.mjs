import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const AGENT_ROOT = path.resolve(here, "..");
export const DATA_DIR = path.join(AGENT_ROOT, "data");
export const REPORT_DIR = path.join(AGENT_ROOT, "reports");
export const RUNS_DIR = path.join(AGENT_ROOT, "runs");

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

const fileEnv = loadEnvFile(path.join(AGENT_ROOT, ".env.local"));
const pick = (key, fallback) => process.env[key] ?? fileEnv[key] ?? fallback;
const num = (key, fallback) => {
  const v = Number(pick(key, fallback));
  return Number.isFinite(v) ? v : fallback;
};

export const config = {
  provider: pick("LLM_PROVIDER", "deepseek"),
  baseUrl: String(pick("LLM_BASE_URL", "https://api.deepseek.com")).replace(/\/+$/, ""),
  model: pick("LLM_MODEL", "deepseek-chat"),
  apiKey: pick("LLM_API_KEY", ""),
  llmTimeoutMs: num("LLM_TIMEOUT_MS", 60000),
  maxTokens: num("LLM_MAX_TOKENS", 2000),
  maxSteps: num("AGENT_MAX_STEPS", 12),
  totalTimeoutMs: num("AGENT_TOTAL_TIMEOUT_MS", 240000),
  toolTimeoutMs: num("AGENT_TOOL_TIMEOUT_MS", 5000),
  maxRetries: num("AGENT_MAX_RETRIES", 2),
  confirmTimeoutMs: num("AGENT_CONFIRM_TIMEOUT_MS", 120000)
};

/** 只显示密钥的前 6 位与后 4 位，用于日志与报告，不泄露完整值 */
export function maskSecret(value) {
  if (!value) return "（未配置）";
  if (value.length <= 12) return "***";
  return `${value.slice(0, 6)}…${value.slice(-4)}（共 ${value.length} 字符）`;
}

export function requireConfig() {
  if (!config.apiKey || config.apiKey.includes("your-key")) {
    const err = new Error("未配置 LLM_API_KEY：请复制 .env.example 为 .env.local 并填入密钥");
    err.code = "CONFIG";
    throw err;
  }
  return config;
}