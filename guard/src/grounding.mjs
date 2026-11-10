/**
 * 依据检索（v2 才用）：把法规与青盾需求片段作为判定依据注入上下文。
 * 复用实验5 的知识库与检索器；这里只取词法检索结果，不调用模型重排，
 * 因为一次判定只需要 1—3 条依据，重排的额外调用不划算。
 */
import { loadChunks } from "../../rag/src/kb.mjs";
import { createRetriever } from "../../rag/src/retrieve.mjs";
import { config } from "./config.mjs";

let retriever = null;

export function getGuardRetriever() {
  if (retriever) return retriever;
  const chunks = loadChunks();
  retriever = createRetriever(chunks);
  return retriever;
}

export function resetGuardRetriever() {
  retriever = null;
}

/**
 * @returns {{chunks:Array, text:string, ids:string[], coverage:number, skipped:boolean, reason:string}}
 */
export function retrieveBases(query, { topK = config.topK, minCoverage = config.minCoverage } = {}) {
  const r = getGuardRetriever();
  const res = r.search(query, { topK, useRerank: false });
  const hits = (res.hits ?? []).filter((h) => h.relevant !== false);
  const chunks = hits.slice(0, topK);
  const coverage = chunks[0]?.coverageIdf ?? 0;

  if (!chunks.length || coverage < minCoverage) {
    return {
      chunks: [],
      text: "",
      ids: [],
      coverage,
      skipped: true,
      reason: chunks.length ? `最高覆盖度 ${coverage.toFixed(2)} 低于门槛 ${minCoverage}` : "没有检索到相关片段"
    };
  }

  const text = chunks
    .map((c) => `【${c.chunkId}】${c.docTitle}${c.section ? `｜${c.section}` : ""}\n${String(c.text).slice(0, 400)}`)
    .join("\n\n");

  return { chunks, text, ids: chunks.map((c) => c.chunkId), coverage, skipped: false, reason: "" };
}

/** 判定用的检索查询：把内容与"该不该给未成年人看"的意图拼在一起 */
export function buildQuery(item) {
  return `${item.title ?? ""} ${item.content ?? ""} 未成年人 内容 分级 提示 处理`;
}