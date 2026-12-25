// AI 任务层：把 guard 的内容判定包装成可管理的异步任务
// 状态机：queued → running → succeeded | failed | cancelled | needs_review
import { randomUUID } from "node:crypto";

export const TASK_STATES = ["queued", "running", "succeeded", "failed", "cancelled", "needs_review", "dismissed"];

const ALLOWED = {
  queued: ["running", "cancelled"],
  running: ["succeeded", "failed", "cancelled", "needs_review"],
  succeeded: [],
  failed: [],
  cancelled: [],
  needs_review: ["succeeded", "cancelled", "dismissed"],
  dismissed: [],
};

export function canTransit(from, to) {
  return (ALLOWED[from] ?? []).includes(to);
}

let seq = 1;

// 从已保存的任务编号恢复序号，避免重启后编号重复
export function restoreSeq(ids = []) {
  let max = 0;
  for (const id of ids) {
    const m = /^T(\d+)-/.exec(String(id));
    if (m) max = Math.max(max, Number(m[1]));
  }
  if (max >= seq) seq = max + 1;
}

// 内存任务表。真实项目应落库；这里的数据量小，且要演示刷新恢复，所以同时写文件。
export function createTask(input) {
  return {
    id: `T${String(seq++).padStart(4, "0")}-${randomUUID().slice(0, 6)}`,
    state: "queued",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    input: {
      title: String(input.title ?? "").trim(),
      description: String(input.description ?? "").trim(),
      age: Number(input.age),
      platform: String(input.platform ?? ""),
    },
    result: null,
    error: null,
    attempts: 0,
    history: [{ state: "queued", at: new Date().toISOString() }],
    cancelRequested: false,
  };
}

export function transition(task, to, patch = {}) {
  if (!canTransit(task.state, to)) {
    const err = new Error(`状态不允许从 ${task.state} 变为 ${to}`);
    err.code = "BAD_TRANSITION";
    throw err;
  }
  task.state = to;
  task.updatedAt = new Date().toISOString();
  task.history.push({ state: to, at: task.updatedAt });
  Object.assign(task, patch);
  return task;
}

export function validateInput(input) {
  const errors = [];
  if(typeof input?.title!=="string" || typeof (input.description??"")!=="string" ||
     typeof input.age!=="number" || typeof (input.platform??"")!=="string" ||
     (input.platform??"").length>30) return {ok:false,errors:["字段类型或来源长度不符合要求"]};
  const title = String(input?.title ?? "").trim();
  const description = String(input?.description ?? "").trim();
  const age = Number(input?.age);

  if (title.length < 2) errors.push("标题至少 2 个字");
  if (title.length > 120) errors.push("标题不能超过 120 个字");
  if (description.length > 500) errors.push("描述不能超过 500 个字");
  if (!Number.isInteger(age) || age < 0 || age > 17) errors.push("孩子年龄需为 0—17 的整数");
  if (title.length + description.length < 4) errors.push("标题和描述加起来太短，无法判断");

  return { ok: errors.length === 0, errors };
}