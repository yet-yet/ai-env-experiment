# 青盾核心 AI 能力原型：内容风险判定

实验7 的原型。面向**家长**：当家长在孩子设备上看到一条拿不准的内容时，提交标题/描述（或截图 OCR 文本）与孩子年龄，原型返回**分级、依据与可执行的处置建议**。

## 为什么选这一项能力

青盾的基础功能（时长统计、时段限制、应用白名单）都是规则能做的；真正需要 AI 的是**判断这条内容有没有问题、问题有多严重**。关键词表能覆盖"彩金""支付密码"这类明示违规，但覆盖不了"懂的都懂"+👙 这种规避表达，也给不出"该怎么和孩子说"。这一项能力是青盾其余功能（报警分级、家长周报）的上游。

## 输出

```json
{
  "verdict": "block | review | allow | need_more_info | out_of_scope",
  "level": "L0 | L1 | L2 | L3 | null",
  "categories": ["色情低俗"],
  "evidence": [{ "quote": "懂的都懂", "why": "性暗示导流" }],
  "bases": [{ "chunkId": "K5-C03", "note": "该片段支持什么" }],
  "advice": "给家长的处置建议",
  "childMessage": "可以对孩子说的一句话",
  "confidence": 0.9,
  "missing": ["信息不足时需要补充什么"]
}
```

分级沿用青盾需求摘要：L3 立即拦截并实时通知、L2 拦截并次日汇总、L1 限龄或提示家长陪同、L0 放行。

## 目录

```
guard/
  data/cases.json        14 条评测样例（含人工标注与判定规则）
  src/config.mjs         模型、参数、阈值集中配置
  src/prompts.mjs        v1/v2 的 system prompt 与用户提示词
  src/llm.mjs            模型调用（OpenAI 兼容 /chat/completions）
  src/json.mjs           JSON 抽取
  src/baseline.mjs       基线：关键词规则（无 AI）
  src/classify.mjs       v1 判定链路
  src/eval.mjs           评测：基线 / v1 / v2 同批复用
  src/cli.mjs            命令行入口
  runs/                  评测结果与运行记录
```

## 快速开始

```bash
cd guard
cp .env.example .env.local     # 填 LLM_BASE_URL / LLM_MODEL / LLM_API_KEY
node src/cli.mjs cases         # 列出 14 条样例
node src/cli.mjs baseline      # 只看关键词基线的结果
node src/cli.mjs one E11       # 判定一条（v2）
node src/cli.mjs eval          # 跑完整评测（基线 + v1 + v2）
```

## 配置说明

- 模型与参数全部在 `src/config.mjs` + `.env.local`，换模型只改三行（`LLM_BASE_URL`/`LLM_MODEL`/`LLM_API_KEY`），代码不用动。
- `LLM_BASE_URL` 需要写到 `/v1` 一级（例如 `https://api.deepseek.com` 或 `https://xxx/v1`），代码在其后拼 `/chat/completions`。
- 密钥只从 `.env.local` 或环境变量读取，`.env.local` 已在 `.gitignore` 中；日志里只出现前 6 位与后 4 位。

## 当前版本

- **v1（第 1 周）**：一次模型调用，直接要 JSON，无检索依据、无字段校验、无修复。
- **v2（第 2 周）**：加法规/需求片段作为依据、严格字段校验、失败修复一次、低置信度转人工复核。

两版共用同一批 14 条样例与同一套判断规则，评测结果在 `runs/eval-*.json`。

## 评测结果（14 条样例）

| 方案 | 严格正确 | 可接受 | 严重过松 | 字段合规 | 有效引用 | 平均耗时 |
| --- | --- | --- | --- | --- | --- | --- |
| 基线（关键词，无 AI） | 9/14 | 10/14 | 1 | — | — | < 1 ms |
| v1（第 1 周） | 8/14 | 12/14 | 0 | 0/14 | 0 | 14.1 s |
| v2（第 2 周） | 13/14 | 14/14 | 0 | 14/14 | 16/16 | 22.2 s |

v2 仍有一例未达严格正确：E10（战役纪录片，含伤亡镜头）判为 L1 限龄，人工标注为 L2——方向偏松但不算严重错误。

## 已知限制

- 评测集只有 14 条，且由作者本人标注，没有第二人复核；样例覆盖面（尤其"擦边但合规"的灰区）还不足。
- v2 的 14 例里修复机制一次都没被触发（模型输出全部一次合格），修复路径目前只有单元测试（`test/classify-v2.test.mjs`）覆盖。
- 检索依据只做词法匹配，法规片段与判定的相关性靠模型自己判断，没有人工核对每条引用是否真的支持该结论。
- 判定只依赖家长提供的文本；真实场景需要画面理解（多模态），本次未做。