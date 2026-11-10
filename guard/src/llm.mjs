/**
 * 模型调用（OpenAI 兼容 /chat/completions）。
 * 不抛异常：返回 {ok:true, content, usage, ...} 或 {ok:false, code, message, attempts}。
 */
import { config } from "./config.mjs";

const RETRYABLE = new Set(["TIMEOUT", "NETWORK", "RATE_LIMIT", "SERVER"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function classifyStatus(status) {
  if (status === 401 || status === 403) return "AUTH";
  if (status === 429) return "RATE_LIMIT";
  if (status >= 500) return "SERVER";
  if (status >= 400) return "BAD_REQUEST";
  return "SERVER";
}

async function once({ messages, maxTokens, temperature, timeoutMs, jsonMode }) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const body = { model: config.model, messages, max_tokens: maxTokens, temperature };
  if (jsonMode) body.response_format = { type: "json_object" };
  try {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const text = await res.text();
    if (!res.ok) {
      let msg = text.slice(0, 200);
      try {
        msg = JSON.parse(text)?.error?.message ?? msg;
      } catch {
        /* 保留原文 */
      }
      const err = new Error(`接口返回 ${res.status}：${msg}`);
      err.code = classifyStatus(res.status);
      throw err;
    }
    const json = JSON.parse(text);
    const content = json.choices?.[0]?.message?.content ?? "";
    if (!String(content).trim()) {
      const err = new Error("模型返回空内容");
      err.code = "EMPTY";
      throw err;
    }
    return {
      ok: true,
      content,
      finishReason: json.choices?.[0]?.finish_reason ?? null,
      usage: {
        prompt: json.usage?.prompt_tokens ?? 0,
        completion: json.usage?.completion_tokens ?? 0,
        total: json.usage?.total_tokens ?? 0
      },
      model: json.model ?? config.model,
      latencyMs: Date.now() - started
    };
  } catch (err) {
    if (err.name === "AbortError" || err.code === "ABORT_ERR") {
      const e = new Error(`模型调用超过 ${timeoutMs} ms 未返回，已中止等待`);
      e.code = "TIMEOUT";
      throw e;
    }
    if (!err.code) err.code = "NETWORK";
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function callChat({
  messages,
  maxTokens = config.maxTokens,
  temperature = config.temperature,
  timeoutMs = config.timeoutMs,
  maxRetries = config.maxRetries,
  jsonMode = true
}) {
  let attempt = 0;
  let last = null;
  while (attempt <= maxRetries) {
    attempt += 1;
    try {
      return { ...(await once({ messages, maxTokens, temperature, timeoutMs, jsonMode })), attempts: attempt };
    } catch (err) {
      last = err;
      if (!RETRYABLE.has(err.code) || attempt > maxRetries) break;
      await sleep(600 * attempt);
    }
  }
  return { ok: false, code: last?.code ?? "SERVER", message: last?.message ?? "模型调用失败", attempts: attempt };
}

export function describeModel() {
  return `${config.model} @ ${config.baseUrl}｜temperature=${config.temperature}｜max_tokens=${config.maxTokens}`;
}