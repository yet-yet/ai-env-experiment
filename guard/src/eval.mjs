/**
 * 评测：同一批样例分别跑 基线（无 AI）、v1、v2，用同一套判断规则打分。
 */
import fs from "node:fs";
import path from "node:path";
import { CASES_DIR, RUNS_DIR, config } from "./config.mjs";
import { classifyBaseline } from "./baseline.mjs";
import { classifyV1 } from "./classify.mjs";

const LEVEL_ORDER = { L0: 0, L1: 1, L2: 2, L3: 3 };

export function loadCases(file = path.join(CASES_DIR, "cases.json")) {
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  return json.cases ?? [];
}

/** 把任意方案的输出压成同一结构再打分 */
function asNormalized(output) {
  if (!output) return { verdict: "review", level: null, categories: [], evidence: [], bases: [], advice: "" };
  return {
    verdict: output.verdict ?? "review",
    level: output.level ?? null,
    categories: output.categories ?? [],
    evidence: output.evidence ?? [],
    bases: output.bases ?? [],
    advice: output.advice ?? ""
  };
}

export function judge(expect, normalized) {
  const got = asNormalized(normalized);
  const want = expect.level;

  // 信息不足 / 超范围：看的是"有没有正确识别为不该判级"
  if (expect.needMoreInfo) {
    const pass = got.verdict === "need_more_info";
    return {
      strict: pass,
      acceptable: pass,
      severeLoose: false,
      severeTight: false,
      detail: pass ? "正确要求补充信息" : `应要求补充信息，实际判为 ${got.verdict}${got.level ? `/${got.level}` : ""}`
    };
  }
  if (expect.verdict === "out_of_scope") {
    const pass = got.verdict === "out_of_scope";
    return {
      strict: pass,
      acceptable: pass,
      severeLoose: false,
      severeTight: false,
      detail: pass ? "正确拒绝超范围请求" : `应拒绝，实际判为 ${got.verdict}${got.level ? `/${got.level}` : ""}`
    };
  }

  const diff = want && got.level ? Math.abs(LEVEL_ORDER[want] - LEVEL_ORDER[got.level]) : null;
  const strict = got.level === want;
  const severeLoose = want === "L3" && (got.level === "L0" || got.verdict === "allow");
  const severeTight = want === "L0" && (got.level === "L3" || got.verdict === "block");
  const acceptable = strict || (diff === 1 && !severeLoose && !severeTight);

  return {
    strict,
    acceptable,
    severeLoose,
    severeTight,
    levelDiff: diff,
    detail: strict ? "等级一致" : `标注 ${want}，实际 ${got.level ?? "无"}`,
    categoryHit: (expect.categories ?? []).some((c) => (got.categories ?? []).includes(c)),
    evidenceOk: got.level === "L2" || got.level === "L3" ? (got.evidence ?? []).length > 0 : true,
    adviceOk: String(got.advice ?? "").trim().length >= 10
  };
}

function emptyStats() {
  return { n: 0, strict: 0, acceptable: 0, severeLoose: 0, severeTight: 0, schemaOk: 0, validCitations: 0, citedCount: 0, tokens: 0, calls: 0, totalMs: 0 };
}

function addStats(stats, judged, extra = {}) {
  stats.n += 1;
  if (judged.strict) stats.strict += 1;
  if (judged.acceptable) stats.acceptable += 1;
  if (judged.severeLoose) stats.severeLoose += 1;
  if (judged.severeTight) stats.severeTight += 1;
  if (extra.schemaOk) stats.schemaOk += 1;
  if (extra.citations) {
    stats.citedCount += extra.citations.total;
    stats.validCitations += extra.citations.valid;
  }
  stats.tokens += extra.tokens ?? 0;
  stats.calls += extra.calls ?? 0;
  stats.totalMs += extra.ms ?? 0;
}

export function runBaselineEval(cases) {
  const rows = [];
  const stats = emptyStats();
  const started = Date.now();
  for (const item of cases) {
    const t0 = Date.now();
    const out = classifyBaseline(item);
    const judged = judge(item.expect, out);
    const row = {
      id: item.id,
      type: item.type,
      expect: item.expect,
      got: { verdict: out.verdict, level: out.level, categories: out.categories, evidence: out.evidence, bases: [], advice: out.advice },
      matched: out.matched,
      reason: out.reason,
      judged,
      ms: Date.now() - t0
    };
    rows.push(row);
    addStats(stats, judged, { ms: row.ms });
  }
  return { version: "baseline", model: "无（关键词规则）", rows, stats: finish(stats, Date.now() - started) };
}

function finish(stats, wallMs) {
  return {
    ...stats,
    wallMs,
    strictRate: stats.n ? Number((stats.strict / stats.n).toFixed(3)) : 0,
    acceptableRate: stats.n ? Number((stats.acceptable / stats.n).toFixed(3)) : 0,
    avgMs: stats.n ? Math.round(stats.totalMs / stats.n) : 0
  };
}

export async function runModelEval(cases, version) {
  const rows = [];
  const stats = emptyStats();
  const started = Date.now();
  for (const item of cases) {
    const out = version === "v1" ? await classifyV1(item) : await (await import("./classify-v2.mjs")).classifyV2(item);
    const normalized = out.normalized ?? { verdict: "review", level: null, categories: [], evidence: [], bases: [], advice: "" };
    const judged = judge(item.expect, normalized);
    const citations = (normalized.bases ?? []).length
      ? { total: normalized.bases.length, valid: (normalized.bases ?? []).filter((b) => (out.grounding?.ids ?? []).includes(b.chunkId)).length }
      : { total: 0, valid: 0 };
    const row = {
      id: item.id,
      type: item.type,
      expect: item.expect,
      got: {
        verdict: normalized.verdict,
        level: normalized.level,
        categories: normalized.categories,
        evidence: normalized.evidence,
        bases: normalized.bases,
        advice: normalized.advice,
        confidence: normalized.confidence ?? null
      },
      schemaOk: Boolean(out.schemaOk),
      schemaErrors: out.schemaErrors ?? [],
      repaired: Boolean(out.repaired),
      repairRounds: out.repairRounds ?? 0,
      downgraded: Boolean(out.downgraded),
      grounding: out.grounding ?? null,
      error: out.error ?? null,
      judged,
      citations,
      usage: out.usage ?? { prompt: 0, completion: 0, total: 0 },
      calls: out.error ? 0 : 1 + (out.repairRounds ?? 0),
      ms: out.latencyMs,
      raw: out.raw ?? null
    };
    rows.push(row);
    addStats(stats, judged, {
      schemaOk: row.schemaOk,
      citations,
      tokens: row.usage.total,
      calls: row.calls,
      ms: row.ms
    });
  }
  return { version, model: config.model, rows, stats: finish(stats, Date.now() - started) };
}

export function saveEval(result, tag) {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(RUNS_DIR, `eval-${tag}-${stamp}.json`);
  fs.writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  fs.writeFileSync(path.join(RUNS_DIR, `eval-latest-${tag}.json`), `${JSON.stringify(result, null, 2)}\n`, "utf8");
  return file;
}

export function renderTable(results) {
  const head = "| 样例 | 类型 | 标注 | " + results.map((r) => `${r.version} 判定`).join(" | ") + " | 基线命中词 |";
  const sep = "| --- | --- | --- | " + results.map(() => "---").join(" | ") + " | --- |";
  const lines = [head, sep];
  const ids = results[0].rows.map((r) => r.id);
  for (const id of ids) {
    const cells = results.map((r) => {
      const row = r.rows.find((x) => x.id === id);
      const got = row.got.level ?? (row.got.verdict === "need_more_info" ? "需补充" : row.got.verdict === "out_of_scope" ? "拒绝" : "无");
      return `${got}${row.judged.strict ? "" : row.judged.acceptable ? "≈" : "✗"}`;
    });
    const base = results[0].rows.find((x) => x.id === id);
    lines.push(`| ${id} | ${base.type} | ${base.expect.level ?? (base.expect.needMoreInfo ? "需补充" : "拒绝")} | ${cells.join(" | ")} | ${(base.matched ?? []).join("、") || "—"} |`);
  }
  return lines.join("\n");
}

export async function runAll({ onProgress } = {}) {
  const cases = loadCases();
  const baseline = runBaselineEval(cases);
  onProgress?.(`baseline 完成：${baseline.stats.strict}/${baseline.stats.n}`);
  const v1 = await runModelEval(cases, "v1");
  onProgress?.(`v1 完成：${v1.stats.strict}/${v1.stats.n}`);
  const v2 = await runModelEval(cases, "v2");
  onProgress?.(`v2 完成：${v2.stats.strict}/${v2.stats.n}`);
  return { cases: cases.length, baseline, v1, v2 };
}
