import fs from "node:fs";
import path from "node:path";
import { config, AGENT_ROOT } from "./config.mjs";
import { createLogger, newTaskId } from "./logger.mjs";
import { runTool, toolSchemas, toolNames } from "./tools/registry.mjs";
import { policyOf } from "./policy.mjs";
import { expectedFacts, verifyReport, DATASET } from "./verify.mjs";

/**
 * 运行时 Harness：组织模型与工具的循环，执行所有“程序侧”的硬限制。
 * 一步 = 一次模型响应（含它提出的全部工具调用）。
 */

export const SYSTEM_PROMPT = `你是"青盾"项目的周报生成助手。青盾是一款面向未成年人家长的监护报警与内容引导工具。
你的任务是根据样例数据生成一份可核对的小结报告。

必须遵守：
1. 报告里的每个数字都必须来自工具返回结果，不得凭印象或推算填写；不确定就再调用一次工具。
2. 只允许调用给定的工具，不要编造工具名或参数；参数不符合要求时按报错信息改正后重试。
3. 先用 list_datasets 确认数据集名称，再用 aggregate_usage 取汇总数字（必要时用 query_events 看明细）。
4. 报告必须包含这几项，且写成"关键词 + 数字"的形式，程序会逐项核对：
   - 总使用时长：<总分钟数> 分钟
   - L3 硬报警：<条数> 条
   - 睡眠时段使用：<分钟数> 分钟
   - 使用时长最长的应用：<应用名>（<分钟数> 分钟）
5. 报告写好后调用 write_report 保存为 weekly-report.md。该操作需要用户确认，被拒绝时不要假装已保存。
6. 最后用一两句话向用户说明：统计口径、写入的文件名、以及是否有未完成的部分。`;

export function buildGoal({ dataset = DATASET, extra = "" } = {}) {
  return [
    `请为数据集 ${dataset} 生成一份"青盾周报（样例数据）"。`,
    "报告内容要求：",
    "1) 总使用时长（分钟）、按应用的使用时长排序；",
    "2) L3 硬报警的条数与主要类别；",
    "3) 睡眠时段（22:30—次日 07:00）的使用时长；",
    "4) 用一句话给出家长侧建议（基于上面的数字，不要引入资料外的事实）。",
    extra
  ]
    .filter(Boolean)
    .join("\n");
}

function withTimeout(promise, ms, onTimeout) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(onTimeout()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function safeJsonParse(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * @param {object} opts
 * @param {string} opts.goal 任务目标
 * @param {(o:object)=>Promise<object>} opts.callModel 模型调用（可注入，便于测试）
 * @param {(req:object)=>Promise<{approved:boolean,reason?:string}>} [opts.confirm] 人工确认
 */
export async function runAgent(opts) {
  const {
    goal = buildGoal(),
    callModel,
    confirm = async () => ({ approved: true, reason: "auto-approve（非交互运行）" }),
    taskId = newTaskId(),
    maxSteps = config.maxSteps,
    totalTimeoutMs = config.totalTimeoutMs,
    maxCorrections = 1,
    dataset = DATASET,
    logger = null,
    systemPrompt = SYSTEM_PROMPT
  } = opts;

  if (typeof callModel !== "function") throw new Error("runAgent 需要注入 callModel");

  const log = logger ?? createLogger({ taskId, goal, model: config.model });
  const startedAt = Date.now();
  const steps = [];
  const usage = { prompt: 0, completion: 0, total: 0, calls: 0 };
  let reportPath = null;
  let finalAnswer = null;
  let status = "running";
  let corrections = 0;
  let verify = null;

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: goal }
  ];

  const elapsed = () => Date.now() - startedAt;

  for (let step = 1; step <= maxSteps; step += 1) {
    if (elapsed() > totalTimeoutMs) {
      status = "timeout";
      log.log({ type: "stop", reason: "total_timeout", step, elapsedMs: elapsed() });
      break;
    }

    const modelRes = await callModel({ messages, tools: toolSchemas() });

    if (!modelRes.ok) {
      status = "model_error";
      log.log({ type: "model_error", step, code: modelRes.code, message: modelRes.message, attempts: modelRes.attempts });
      break;
    }

    usage.prompt += modelRes.usage?.prompt ?? 0;
    usage.completion += modelRes.usage?.completion ?? 0;
    usage.total += modelRes.usage?.total ?? 0;
    usage.calls += 1;

    const toolCalls = modelRes.toolCalls ?? [];
    const stepRecord = {
      step,
      content: modelRes.content ?? "",
      toolCalls: toolCalls.map((c) => ({ id: c.id, name: c.function?.name, argsText: c.function?.arguments })),
      results: [],
      latencyMs: modelRes.latencyMs
    };
    steps.push(stepRecord);
    log.log({
      type: "model_response",
      step,
      finishReason: modelRes.finishReason,
      content: modelRes.content ?? "",
      toolCalls: stepRecord.toolCalls,
      usage: modelRes.usage,
      latencyMs: modelRes.latencyMs
    });

    // 把模型响应按接口要求放回上下文（含 tool_calls），而不是只打印
    messages.push({
      role: "assistant",
      content: modelRes.content ?? "",
      ...(toolCalls.length
        ? {
            tool_calls: toolCalls.map((c) => ({
              id: c.id,
              type: "function",
              function: { name: c.function?.name, arguments: c.function?.arguments ?? "{}" }
            }))
          }
        : {})
    });

    if (!toolCalls.length) {
      finalAnswer = modelRes.content ?? "";
      log.log({ type: "final_answer", step, content: finalAnswer });
      break;
    }

    for (const call of toolCalls) {
      const name = call.function?.name;
      const parsed = safeJsonParse(call.function?.arguments ?? "{}");
      let result;

      if (!parsed.ok) {
        result = {
          ok: false,
          code: "BAD_ARGS_JSON",
          message: `工具参数不是合法 JSON：${parsed.error}。请重新给出完整、合法的 JSON 参数。`,
          latencyMs: 0
        };
        log.log({ type: "tool_result", step, name, code: result.code, message: result.message });
      } else if (!toolNames().includes(name)) {
        result = {
          ok: false,
          code: "UNKNOWN_TOOL",
          message: `工具 ${name} 不在允许调用的列表中。可用工具：${toolNames().join("、")}`,
          latencyMs: 0
        };
        log.log({ type: "tool_result", step, name, code: result.code, message: result.message });
      } else {
        const policy = policyOf(name);
        let approved = true;
        let denyReason = null;

        if (policy?.mode === "confirm") {
          log.log({ type: "confirm_request", step, name, args: parsed.value, policy });
          const decision = await withTimeout(
            Promise.resolve(confirm({ tool: name, args: parsed.value, policy, step })),
            config.confirmTimeoutMs,
            () => ({ approved: false, reason: `等待确认超过 ${config.confirmTimeoutMs} ms，按不执行处理` })
          );
          approved = Boolean(decision?.approved);
          denyReason = decision?.reason ?? null;
          log.log({ type: "confirm_result", step, name, approved, reason: denyReason });
        }

        if (!approved) {
          result = {
            ok: false,
            code: "DENIED",
            message: `用户未同意执行 ${name}${denyReason ? `（${denyReason}）` : ""}，该操作没有执行，磁盘未改动。`,
            latencyMs: 0
          };
          log.log({ type: "tool_result", step, name, code: result.code, message: result.message });
        } else {
          const exec = await runTool(name, parsed.value, { log, step });
          result = exec.ok
            ? { ok: true, code: "OK", data: exec.result, latencyMs: exec.latencyMs }
            : { ok: false, code: exec.code, message: exec.message, errors: exec.errors ?? null, latencyMs: exec.latencyMs };
          log.log({
            type: "tool_result",
            step,
            name,
            code: result.code,
            latencyMs: exec.latencyMs,
            result: exec.ok ? exec.result : undefined,
            message: exec.ok ? undefined : exec.message
          });
          if (exec.ok && name === "write_report") {
            reportPath = path.join(AGENT_ROOT, exec.result.path);
            log.log({ type: "side_effect", step, action: "write_file", path: exec.result.path, bytes: exec.result.bytes, sha256: exec.result.sha256, overwritten: exec.result.overwritten });
          }
        }
      }

      stepRecord.results.push({ name, ok: result.ok, code: result.code });
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }

  if (status === "running") {
    if (steps.length >= maxSteps && !finalAnswer) {
      status = "step_limit";
      log.log({ type: "stop", reason: "step_limit", steps: steps.length, maxSteps });
    }
  }

  // 结果检查：独立重算标准答案，再核对报告正文
  const facts = expectedFacts(dataset);
  if (status === "running" && finalAnswer !== null) {
    verify = checkReport(reportPath, facts);
    log.log({ type: "verify", step: steps.length, ok: verify.ok, checks: verify.checks });

    while (!verify.ok && corrections < maxCorrections) {
      corrections += 1;
      const hints = verify.failed.map((c) => `- ${c.label}：${c.hint ?? "与工具结果不一致"}`).join("\n");
      messages.push({
        role: "user",
        content: `结果检查未通过，报告没有满足要求：\n${hints}\n请先用工具核对数字，再重新调用 write_report 覆盖同一文件（weekly-report.md），不要只解释。`
      });
      log.log({ type: "correction_request", attempt: corrections, hints });

      if (steps.length >= maxSteps) {
        status = "step_limit";
        break;
      }
      const modelRes = await callModel({ messages, tools: toolSchemas() });
      if (!modelRes.ok) {
        status = "model_error";
        log.log({ type: "model_error", step: steps.length + 1, code: modelRes.code, message: modelRes.message });
        break;
      }
      usage.prompt += modelRes.usage?.prompt ?? 0;
      usage.completion += modelRes.usage?.completion ?? 0;
      usage.total += modelRes.usage?.total ?? 0;
      usage.calls += 1;

      const toolCalls = modelRes.toolCalls ?? [];
      steps.push({
        step: steps.length + 1,
        content: modelRes.content ?? "",
        toolCalls: toolCalls.map((c) => ({ id: c.id, name: c.function?.name, argsText: c.function?.arguments })),
        results: [],
        latencyMs: modelRes.latencyMs,
        correction: corrections
      });
      messages.push({
        role: "assistant",
        content: modelRes.content ?? "",
        ...(toolCalls.length
          ? {
              tool_calls: toolCalls.map((c) => ({
                id: c.id,
                type: "function",
                function: { name: c.function?.name, arguments: c.function?.arguments ?? "{}" }
              }))
            }
          : {})
      });

      for (const call of toolCalls) {
        const name = call.function?.name;
        const parsed = safeJsonParse(call.function?.arguments ?? "{}");
        const exec = parsed.ok ? await runTool(name, parsed.value, { log }) : { ok: false, code: "BAD_ARGS_JSON", message: parsed.error };
        if (exec.ok && name === "write_report") {
          reportPath = path.join(AGENT_ROOT, exec.result.path);
          log.log({ type: "side_effect", step: steps.length, action: "write_file", path: exec.result.path, bytes: exec.result.bytes, sha256: exec.result.sha256 });
        }
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(exec.ok ? { ok: true, code: "OK", data: exec.result } : { ok: false, code: exec.code, message: exec.message })
        });
      }
      if (!toolCalls.length) finalAnswer = modelRes.content ?? finalAnswer;
      verify = checkReport(reportPath, facts);
      log.log({ type: "verify", step: steps.length, ok: verify.ok, checks: verify.checks });
    }

    status = verify.ok ? "success" : "verify_failed";
  }

  const summary = {
    status,
    steps: steps.length,
    corrections,
    elapsedMs: elapsed(),
    usage,
    reportPath: reportPath ? path.relative(AGENT_ROOT, reportPath).replace(/\\/g, "/") : null,
    finalAnswer,
    verify
  };
  const summaryFile = log.finish(summary);
  return { taskId, ...summary, stepRecords: steps, logFile: log.file, summaryFile };
}

function checkReport(reportPath, facts) {
  if (!reportPath || !fs.existsSync(reportPath)) {
    return {
      ok: false,
      passed: 0,
      total: 0,
      checks: [],
      failed: [{ id: "missing_report", label: "报告文件", hint: "Agent 没有成功写出报告文件（write_report 未被调用或被拒绝）" }],
      facts
    };
  }
  const text = fs.readFileSync(reportPath, "utf8");
  const result = verifyReport(text, facts);
  return { ...result, reportChars: text.length, reportPath };
}