import { config, maskSecret } from "./config.mjs";

/**
 * 模型调用（OpenAI 兼容 /chat/completions，支持 tools / tool_calls）。
 * 永不抛异常，返回 {ok:true,...} 或 {ok:false,code,message,attempts}。
 */

export class LlmError extends Error {
  constructor(code, message, detail = "") {
    super(message);
    this.name = "LlmError";
    this.code = code;
    this.detail = detail;
  }
}

const RETRYABLE = new Set(["TIMEOUT", "NETWORK", "RATE_LIMIT", "SERVER"]);

function classify(status) {
  if (status === 401 || status === 403) return "AUTH";
  if (status === 429) return "RATE_LIMIT";
  if (status >= 500) return "SERVER";
  if (status >= 400) return "BAD_REQUEST";
  return "SERVER";
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function requestOnce({ messages, tools, toolChoice, maxTokens, temperature, timeoutMs }) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const body = {
    model: config.model,
    messages,
    max_tokens: maxTokens,
    temperature
  };
  if (tools?.length) {
    body.tools = tools;
    if (toolChoice) body.tool_choice = toolChoice;
  }

  try {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      throw new LlmError("SERVER", `接口返回非 JSON（HTTP ${res.status}）`, text.slice(0, 300));
    }
    if (!res.ok) {
      const msg = json?.error?.message ?? text.slice(0, 200);
      throw new LlmError(classify(res.status), `接口返回 ${res.status}：${msg}`);
    }
    const choice = json.choices?.[0];
    if (!choice) throw new LlmError("SERVER", "接口返回缺少 choices");
    const message = choice.message ?? {};
    const content = typeof message.content === "string" ? message.content : "";
    const toolCalls = message.tool_calls ?? [];
    if (!content.trim() && toolCalls.length === 0) {
      throw new LlmError("EMPTY", "模型既没有给出内容也没有提出工具调用");
    }
    return {
      ok: true,
      content,
      toolCalls,
      finishReason: choice.finish_reason ?? null,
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
      throw new LlmError("TIMEOUT", `模型调用超过 ${timeoutMs} ms 未返回，已中止等待`);
    }
    if (err instanceof LlmError) throw err;
    throw new LlmError("NETWORK", `网络请求失败：${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function callModel(options) {
  const {
    messages,
    tools = [],
    toolChoice = null,
    maxTokens = config.maxTokens,
    temperature = 0,
    timeoutMs = config.llmTimeoutMs,
    maxRetries = config.maxRetries
  } = options;

  let attempt = 0;
  let last = null;
  while (attempt <= maxRetries) {
    attempt += 1;
    try {
      const res = await requestOnce({ messages, tools, toolChoice, maxTokens, temperature, timeoutMs });
      return { ...res, attempts: attempt };
    } catch (err) {
      last = err;
      const code = err.code ?? "SERVER";
      const retryable = RETRYABLE.has(code);
      if (!retryable || attempt > maxRetries) break;
      await sleep(600 * attempt);
    }
  }

  return {
    ok: false,
    code: last?.code ?? "SERVER",
    message: last?.message ?? "模型调用失败",
    detail: last?.detail ?? "",
    attempts: attempt
  };
}

export function describeModel() {
  return `${config.model} @ ${config.baseUrl}（密钥 ${maskSecret(config.apiKey)}）`;
}