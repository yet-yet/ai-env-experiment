// 应用层：AI 判定的任务编排（状态、取消、重复提交、持久化）
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTask, transition, validateInput, restoreSeq } from "./ai-task.mjs";
import { classifyContent, checkGrounding, needsHumanReview } from "../ai/guard-adapter.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const TASK_FILE = path.join(here, "..", "..", "data", "ai-tasks.json");

const tasks = new Map();
// 每个进行中任务的取消信号
const cancels = new Map();

export function loadTasks() {
  try {
    if (fs.existsSync(TASK_FILE)) {
      const raw = JSON.parse(fs.readFileSync(TASK_FILE, "utf8"));
      for (const t of raw) tasks.set(t.id, t);
      // 从已有编号恢复序号，避免重启后又从 T0001 开始
      restoreSeq(raw.map((t) => t.id));
    }
  } catch {
    // 文件损坏不影响启动，任务表按空表处理
  }
}

export function saveTasks() {
  fs.mkdirSync(path.dirname(TASK_FILE), { recursive: true });
  const arr = [...tasks.values()].slice(-100);
  const tmp = `${TASK_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(arr, null, 2), "utf8");
  fs.renameSync(tmp, TASK_FILE);
}

export function listTasks() {
  return [...tasks.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function getTask(id) {
  return tasks.get(id) ?? null;
}

// 提交任务：先做输入校验，再查重复（同标题+同年龄且未结束的任务视为重复）
export function submitTask(input) {
  const v = validateInput(input);
  if (!v.ok) {
    const err = new Error(v.errors.join("；"));
    err.code = "INPUT_INVALID";
    err.status = 400;
    throw err;
  }
  const mask = s=>String(s??"").replace(/[\w.+-]+@[\w.-]+\.[a-z]+/gi,"[邮箱]").replace(/1[3-9]\d{9}/g,"[手机]");
  input={title:mask(input.title),description:mask(input.description),age:input.age,platform:mask(input.platform)};
  const dup = [...tasks.values()].find(
    (t) =>
      ["queued", "running"].includes(t.state) &&
      t.input.title === String(input.title).trim() &&
      t.input.age === Number(input.age)
  );
  if (dup) {
    const err = new Error(`已有一条同样的任务正在处理（${dup.id}），请等它结束`);
    err.code = "DUPLICATE_TASK";
    err.status = 409;
    err.taskId = dup.id;
    throw err;
  }

  const task = createTask(input);
  tasks.set(task.id, task);
  saveTasks();
  runTask(task);
  return task;
}

async function runTask(task) {
  transition(task, "running", { attempts: task.attempts + 1 });
  saveTasks();

  const { ok, result, code, message } = await classifyContent(task.input);

  // 迟到的结果：任务已被取消，丢弃结果但保留记录
  if (task.state === "cancelled") {
    task.result = null;
    task.error = { code: "CANCELLED", message: "任务已取消，结果被丢弃" };
    saveTasks();
    return;
  }

  if (!ok) {
    transition(task, "failed", { error: { code, message } });
    saveTasks();
    cancels.delete(task.id);
    return;
  }

  const grounding = checkGrounding(result);
  if (!grounding.ok) {
    transition(task, "needs_review", {
      result,
      error: { code: "GROUNDING_FAILED", message: `证据不足：${grounding.problems.join("、")}` },
    });
    saveTasks();
    cancels.delete(task.id);
    return;
  }

  if (needsHumanReview(result)) {
    transition(task, "needs_review", { result });
    saveTasks();
    cancels.delete(task.id);
    return;
  }

  transition(task, "succeeded", { result });
  saveTasks();
  cancels.delete(task.id);
}

export function cancelTask(id) {
  const task = tasks.get(id);
  if (!task) {
    const err = new Error("任务不存在");
    err.code = "NOT_FOUND";
    err.status = 404;
    throw err;
  }
  if (!["queued", "running"].includes(task.state)) {
    const err = new Error(`任务已是 ${task.state} 状态，无法取消`);
    err.code = "NOT_CANCELLABLE";
    err.status = 409;
    throw err;
  }
  task.cancelRequested = true;
  // 只停止界面等待与结果采纳，模型调用本身无法中断
  transition(task, "cancelled", {
    error: { code: "CANCELLED", message: "已取消。模型的调用可能仍在后台完成，但结果不会被采用。" },
  });
  saveTasks();
  cancels.set(id, true);
  return task;
}

// 人工复核：家长对 needs_review 的任务给出裁决
// confirm  → 采纳 AI 结论，进入 succeeded
// dismiss  → 不采纳，进入 dismissed（不是 succeeded，否则界面会显示“已完成”）
export function reviewTask(id, decision) {
  const task = tasks.get(id);
  if (!task) {
    const err = new Error("任务不存在");
    err.code = "NOT_FOUND";
    err.status = 404;
    throw err;
  }
  if (task.state !== "needs_review") {
    const err = new Error(`只有待复核的任务可以裁决，当前是 ${task.state}`);
    err.code = "NOT_REVIEWABLE";
    err.status = 409;
    throw err;
  }
  if (!["confirm", "dismiss"].includes(decision)) {
    const err = new Error("decision 只能是 confirm 或 dismiss");
    err.code = "INPUT_INVALID";
    err.status = 400;
    throw err;
  }
  if (Date.now()-Date.parse(task.updatedAt) > Number(process.env.REVIEW_TTL_MS??120000)) {
    const err=new Error("本次确认已过期，保留原记录");
    err.code="REVIEW_EXPIRED";err.status=409;throw err;
  }
  const target = decision === "confirm" ? "succeeded" : "dismissed";
  transition(task, target, {
    error: null,
    review: { decision, at: new Date().toISOString() },
  });
  saveTasks();
  return task;
}

export function resetTasks() {
  tasks.clear();
  saveTasks();
}