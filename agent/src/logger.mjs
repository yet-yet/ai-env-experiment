import fs from "node:fs";
import path from "node:path";
import { RUNS_DIR, config } from "./config.mjs";

/**
 * 运行日志：每次运行一个任务编号，逐条事件写入 runs/<taskId>.jsonl，
 * 结束时写入 runs/<taskId>.json 摘要。密钥一律遮挡。
 */

export function newTaskId(now = new Date()) {
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const rand = Math.random().toString(36).slice(2, 6);
  return `t-${stamp}-${rand}`;
}

export function redact(value) {
  let text = typeof value === "string" ? value : JSON.stringify(value);
  const key = config.apiKey;
  if (key && key.length > 8) {
    text = text.split(key).join(`${key.slice(0, 6)}…（已遮挡）`);
  }
  return text;
}

export function createLogger({ taskId, goal, model }) {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const file = path.join(RUNS_DIR, `${taskId}.jsonl`);
  let seq = 0;

  function write(event) {
    seq += 1;
    const line = {
      ts: new Date().toISOString(),
      taskId,
      seq,
      ...event
    };
    fs.appendFileSync(file, `${redact(line)}\n`, "utf8");
    return line;
  }

  write({ type: "run_start", goal, model });

  return {
    taskId,
    file,
    log: write,
    finish(summary) {
      write({ type: "run_end", status: summary.status, steps: summary.steps });
      const outFile = path.join(RUNS_DIR, `${taskId}.json`);
      fs.writeFileSync(outFile, `${JSON.stringify({ taskId, goal, model, ...summary }, null, 2)}\n`, "utf8");
      return outFile;
    }
  };
}