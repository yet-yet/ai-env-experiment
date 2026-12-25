// 应用层：把策略、会话、报警串成一条业务闭环
import { buildPolicy } from "../domain/policy.mjs";
import { evaluateAlerts, dayKey } from "../domain/usage.mjs";
import { load, save, reset } from "../data/store.mjs";

export class ServiceError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function getState() {
  return load();
}

export function createPolicy(input) {
  const db = load();
  let policy;
  try {
    policy = buildPolicy(input);
  } catch (err) {
    if (err.code === "POLICY_INVALID") {
      throw new ServiceError("POLICY_INVALID", err.message);
    }
    if (err instanceof RangeError) {
      throw new ServiceError("POLICY_INVALID", err.message);
    }
    throw err;
  }
  const version = (db.policy?.version ?? 0) + 1;
  db.policy = { ...policy, version, savedAt: new Date().toISOString() };
  db.interests = policy.interests.map((name, i) => ({
    id: i + 1, name, weight: "中", source: "家长录入",
  }));
  save(db);
  return db.policy;
}

export function addSession(input) {
  const db = load();
  const startedAt = new Date(input.startedAt);
  const endedAt = new Date(input.endedAt);
  if (Number.isNaN(startedAt.getTime()) || Number.isNaN(endedAt.getTime())) {
    throw new ServiceError("SESSION_INVALID", "开始/结束时间无法解析");
  }
  if (endedAt <= startedAt) {
    throw new ServiceError("SESSION_INVALID", "结束时间必须晚于开始时间");
  }
  if (!input.packageName) {
    throw new ServiceError("SESSION_INVALID", "缺少应用包名");
  }
  const durationMin = (endedAt - startedAt) / 60000;
  if (durationMin > 24 * 60) {
    throw new ServiceError("SESSION_INVALID", "单条会话不能超过 24 小时");
  }
  const session = {
    id: db.nextId++,
    packageName: String(input.packageName),
    appLabel: String(input.appLabel ?? input.packageName),
    startedAt: startedAt.toISOString(),
    endedAt: endedAt.toISOString(),
    foreground: input.foreground !== false,
    interactive: input.interactive !== false,
  };
  db.sessions.push(session);
  save(db);
  return session;
}

export function runEvaluation(now = new Date()) {
  const db = load();
  if (!db.policy) {
    throw new ServiceError("POLICY_MISSING", "还没有策略，请先完成配置", 409);
  }
  const result = evaluateAlerts({
    policy: db.policy,
    sessions: db.sessions,
    existingAlerts: db.alerts,
    now,
  });
  const created = [];
  for (const a of result.fresh) {
    const alert = {
      id: db.nextId++,
      level: a.level,
      alertClass: a.alertClass,
      dedupKey: a.dedupKey,
      reason: a.reason,
      value: a.value,
      day: dayKey(now),
      createdAt: now.toISOString(),
      delivered: a.level === "L3",
      read: false,
    };
    db.alerts.push(alert);
    created.push(alert);
  }
  save(db);
  return { summary: result.summary, created, suppressed: result.suppressed };
}

export function resetAll() {
  return reset();
}