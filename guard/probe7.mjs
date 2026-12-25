import { config } from "./src/config.mjs";
import { SYSTEM_V2, buildUserPrompt } from "./src/prompts.mjs";
import { retrieveBases, buildQuery } from "./src/grounding.mjs";
import { loadCases } from "./src/eval.mjs";

const cases = loadCases();
for (const model of ["gpt-5.6-sol", "gpt-6-astra"]) {
  for (const id of ["E09", "E11"]) {
    const item = cases.find((c) => c.id === id);
    const g = retrieveBases(buildQuery(item));
    const t0 = Date.now();
    const res = await fetch(`${config.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: SYSTEM_V2 }, { role: "user", content: buildUserPrompt(item, g.text) }],
        temperature: 0, max_tokens: 1200, response_format: { type: "json_object" }
      })
    });
    const j = await res.json();
    const c = j.choices?.[0]?.message?.content ?? "";
    let parsed = {};
    try { parsed = JSON.parse(c); } catch { parsed = { parseError: c.slice(0, 80) }; }
    console.log(`${model} ${id} ${Date.now() - t0}ms tok=${j.usage?.total_tokens} → ${parsed.verdict}/${parsed.level} conf=${parsed.confidence} bases=${(parsed.bases ?? []).map(b => b.chunkId).join(",")}`);
    console.log(`   advice: ${String(parsed.advice ?? "").slice(0, 80)}`);
  }
}
