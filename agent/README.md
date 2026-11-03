# 青盾周报生成 Agent（实验6：工具调用、Agent 与运行时 Harness）

用一个小而可检查的任务演示单 Agent：**从样例使用数据生成一份可核对的周报**。模型决定调哪个工具、按什么顺序；程序负责参数校验、权限边界、步数与时限、结果检查与日志。

## 依赖与运行

- Node.js ≥ 20（用全局 `fetch` 与 `node:test`），**无第三方运行时依赖**。
- 需要能调用 OpenAI 兼容接口的模型密钥：

```bash
cd agent
cp .env.example .env.local        # 填入 LLM_BASE_URL / LLM_MODEL / LLM_API_KEY
npm run data                      # 生成合成样例数据 data/events-2026-w43.csv
npm test                          # 48 个单元测试（不联网）
npm run tools                     # 查看工具清单、权限与限制
npm run demo                      # 用默认目标跑一次（自动同意写文件）
npm run run -- "目标" --yes        # 自定义目标
npm run cases                     # 8 个测试用例（含一次真实模型运行）
node src/cli.mjs verify           # 只用程序重算的数字校验 reports/weekly-report.md
```

## 目录

```
agent/
  data/events-2026-w43.csv   合成样例数据（56 行，无真实用户信息）
  reports/                   Agent 写出的报告（write_report 的目标目录）
  runs/                      每次运行的 JSONL 审计日志与 JSON 摘要
  scripts/make-data.mjs      样例数据生成（固定种子，可复现）
  src/
    config.mjs               环境变量、路径、各项限制
    llm.mjs                  模型调用（OpenAI 兼容 tools/tool_calls）、重试、超时、错误分类
    validate.mjs             参数校验（JSON Schema 子集）
    policy.mjs               权限边界：自动/需确认/禁止、路径白名单
    data.mjs                 样例数据加载、字段校验、过滤
    tools/registry.mjs       工具注册表、白名单分发、工具超时
    tools/handlers.mjs       4 个工具的实现
    harness.mjs              Agent 循环、停止控制、确认门、结果检查与纠正
    verify.mjs               标准答案重算 + 报告校验
    logger.mjs               任务编号、审计日志、密钥遮挡
    cli.mjs                  命令行入口（tools / run / demo / cases / verify / facts）
  test/                      48 个用例（validate / policy / tools / verify / harness）
```

## 工具

| 工具 | 权限 | 说明 |
| --- | --- | --- |
| `list_datasets` | 自动 | 列出 `data/` 下的数据集与元数据 |
| `query_events` | 自动 | 查明细，最多 50 行，支持分页 |
| `aggregate_usage` | 自动 | 聚合统计（时长 / 报警条数，7 种分组） |
| `write_report` | **需确认** | 写 `reports/<name>.md`，同名覆盖，返回字节数与摘要 |

明确禁止：任意 shell 命令、任意函数名、`data/` 与 `reports/` 之外的路径、非 `.md` 文件、网络访问、读取密钥。

## 运行机制

- **一步** = 一次模型响应（含它提出的全部工具调用）。
- 限制：最大 12 步、单次模型 60 s、单次工具 5 s、总时限 240 s、模型重试 2 次（只对超时/网络/限流/5xx）。
- **结果检查**：模型说完不算完成。程序用 `verify.mjs` 独立重算总时长、L3 条数、睡眠时段时长与最长应用，逐项核对报告正文；不通过则把失败项发回模型纠正一次，仍不通过判定 `verify_failed`。
- **确认门**：`write_report` 执行前打印文件名、内容长度与预览，用户 `y` 才执行；拒绝或确认超时一律不执行。
- **日志**：`runs/<taskId>.jsonl` 逐事件记录（模型响应、工具调用与参数、工具结果、确认、副作用、校验），`runs/<taskId>.json` 保存摘要。密钥只显示前 6 位与后 4 位。

## 已知局限

- 样例数据是合成的，规模很小（56 行），不能代表真实量级。
- 结果检查只核对 4 个关键数字与 3 个必需关键词，报告里的其他表述（例如建议部分）不做事实校验。
- 报告正文由模型一次写出，`max_tokens` 偏小时可能截断；本次上限 2000，报告约 600 字，未触发。
- 工具超时只做了“停止等待”，没有真正取消后台计算（Node 里没有通用的协作式中断）。