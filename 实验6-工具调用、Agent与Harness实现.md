# 实验6：工具调用、Agent与Harness实现

## 学习通提交说明

- **提交平台：** 只向学习通对应的作业上传一份PDF文件。
- **班级：** 软工2班。
- **姓名：** 蔡春阳。
- **学号：** 24111302097。
- **项目名称：** 青少年上网内容净化与监护管理助手（工作名：青盾）。
- **文件命名：** 班级-学号-姓名-实验6-工具调用、Agent与Harness实现.pdf。
- **PDF内容：** 任务说明、工具接口、Agent、Harness、执行日志和实验小结，附仓库链接与Commit。
- **仓库链接：** https://github.com/yet-yet/ai-env-experiment
- **代码路径：** `agent/`（工具、Agent、Harness、测试、运行记录）
- **本次Commit：** 见 3.3 提交记录。
- **截止时间：** 以学习通作业设置为准。

> **阅读约定**
>
> - 第 2 节按题目逐条给出**实际做了什么、程序跑出来是什么样**；所有数字都来自 `agent/runs/` 下的运行记录，不是估计值。
> - 标注「⚠」的位置是本次**没做到或做得不够**的部分，如实保留。
> - 报告里的日志片段为原样摘录（密钥已遮挡），可在 `agent/runs/<任务编号>.jsonl` 中逐条核对。

## 1. 实验目的

- 掌握工具接口定义、参数验证、权限边界和结果反馈。
- 实现一个由模型根据任务和工具结果决定下一步操作、运行状态可查看且能够终止的单 Agent。
- 编写运行时 Harness，完成上下文组织、工具执行、结果检查、停止控制和日志记录。

本次实验选择的任务是**「根据样例使用数据生成青盾周报」**：范围小、结果能用程序复算。选它的理由是——周报里的每个数字都可以由程序重新算一遍，因此“模型说完成了”这件事可以被验证，而不必凭感觉判断。

## 2. 实验内容

### 2.1 任务选择与边界

#### 2.1.1 任务目标与可用数据

| 项目 | 内容 |
| --- | --- |
| 任务目标 | 读取样例使用事件，统计总时长、各应用时长、L3 硬报警条数、睡眠时段时长，生成一份 Markdown 周报并写入 `agent/reports/` |
| 可用数据 | `agent/data/events-2026-w43.csv`：56 行合成样例数据（2026-10-19 ~ 10-25），字段 `date,app,category,minutes,alarm_level,alarm_category,sleep_window` |
| 数据来源与性质 | **程序生成**（`scripts/make-data.mjs`，固定随机种子）。不含任何真实用户信息，可安全提交与公开 |
| 可用工具 | `list_datasets`、`query_events`、`aggregate_usage`、`write_report`（详见 2.2） |
| 停止条件 | 模型给出最终回答（无工具调用）／达到 12 步／总耗时超过 240 s／模型侧错误不可重试／结果检查失败且纠正次数用尽 |
| 成功标准 | ① 报告文件存在且非空；② 报告中的总时长 = 1480 分钟；③ L3 条数 = 7；④ 睡眠时段 = 136 分钟；⑤ 最长应用 = douyin。②—⑤ 由程序独立重算后核对，不看模型的自述 |

#### 2.1.2 一组输入与预期结果

- **输入（goal）：**
  ```
  请为数据集 events-2026-w43.csv 生成一份"青盾周报（样例数据）"。
  报告内容要求：
  1) 总使用时长（分钟）、按应用的使用时长排序；
  2) L3 硬报警的条数与主要类别；
  3) 睡眠时段（22:30—次日 07:00）的使用时长；
  4) 用一句话给出家长侧建议（基于上面的数字，不要引入资料外的事实）。
  ```
- **预期结果：** Agent 依次调用 `list_datasets` → `aggregate_usage`（若干次）→ `write_report`，产出 `reports/weekly-report.md`，其中含 1480 分钟、L3 7 条、睡眠时段 136 分钟、douyin 507 分钟；程序校验 4/4 通过。
- **实际结果：** 7 步、10.2 s、Token 24433，校验 4/4 通过（见 2.3.5 与 3.1 图4）。

#### 2.1.3 哪些由程序预设，哪些由模型决定

| 由程序预设（不随模型变化） | 由模型决定 |
| --- | --- |
| 可调用的工具集合与各自参数格式 | 这一轮调用哪个（些）工具 |
| 参数的类型、范围、枚举、正则 | 参数的具体取值（数据集、分组维度、日期范围） |
| 允许访问的目录（`data/`、`reports/`）与文件类型 | 调用顺序与并行批次 |
| 最大步数、各项超时、重试上限 | 何时认为信息足够、给出最终回答 |
| `write_report` 执行前必须人工确认 | 报告正文的措辞与结构 |
| 报告是否算完成（程序重算数字后判定） | 数值不够时是否再取一次 |

#### 2.1.4 自动执行 / 必须确认 / 明确禁止

| 类别 | 内容 | 实现位置 |
| --- | --- | --- |
| 允许自动执行 | `list_datasets`、`query_events`、`aggregate_usage`（全部只读，不产生副作用） | `src/policy.mjs` 的 `TOOL_POLICY`，`mode: "auto"` |
| 必须用户确认 | `write_report`（写磁盘、覆盖同名文件） | 同上，`mode: "confirm"`；执行前打印文件名、内容长度、覆盖影响与前 8 行预览 |
| 明确禁止 | 任意 shell 命令、任意函数名、`data/` 与 `reports/` 之外的路径、非 `.md` 文件、删除/改名现有文件、访问网络、读取密钥 | 不提供对应工具；路径由 `resolveWithin()` 强制限定；文件名由正则约束 |

**关键点：这些限制不是写在提示词里“请勿越界”，而是代码执行。** 即使模型输出 `run_shell` 或 `../../src/config.mjs`，请求也到不了执行层（见 2.6 的 C3 与单元测试）。

### 2.2 工具接口与参数约束

#### 2.2.1 四个工具

| 工具 | 用途 | 输入字段（类型/必填/约束） | 返回结果 | 可能错误 |
| --- | --- | --- | --- | --- |
| `list_datasets` | 列出可用数据集，确认文件名 | 无参数 | `{datasets:[{name,rowCount,dateFrom,dateTo,apps,bytes}]}` | `TOOL_ERROR`（data 目录不可读） |
| `query_events` | 查明细，确认数据长什么样 | `dataset` string 必填（`^[a-z0-9-]+\.csv$`）；`app` 枚举 5 选 1；`category` 枚举 5 选 1；`dateFrom`/`dateTo` `^\d{4}-\d{2}-\d{2}$`；`limit` int 1—50；`offset` int 0—1000 | `{dataset,matched,returned,offset,limit,truncated,columns,rows[]}` | `BAD_ARGS`、`PATH_DENIED`、`TOOL_ERROR`（数据集不存在/校验失败）、`TOOL_TIMEOUT` |
| `aggregate_usage` | 取汇总数字（优先用它） | `dataset` 同左；`metric` 枚举 `minutes`/`alarm_count`；`groupBy` 枚举 7 选 1（app/category/date/alarm_level/alarm_category/sleep_window/none）；`dateFrom`/`dateTo` | `{metric,groupBy,matched,total 或 alarmTotal,items:[{key,minutes|count,share}]}` | 同上 |
| `write_report` | 写周报（**需确认**） | `filename` string 必填（`^[a-z0-9][a-z0-9-]{0,48}\.md$`）；`content` string 必填，≤8000 字符 | `{path,bytes,sha256(前16位),overwritten}` | `BAD_ARGS`、`PATH_DENIED`、`DENIED`（用户拒绝）、`TOOL_TIMEOUT` |

工具清单与权限可直接用命令查看：`npm run tools`（对应 2.2 的表格，含“访问范围/是否修改数据/最长等待”）。

#### 2.2.2 允许调用的工具列表与执行前检查

`src/tools/registry.mjs` 里的 `TOOL_DEFS` 就是白名单，执行顺序固定为四步：

```
模型给出 tool_name + arguments
  → ① 名称在 TOOL_DEFS 中？否则 UNKNOWN_TOOL（并回传可用工具名）
  → ② 参数过 JSON Schema 校验？否则 BAD_ARGS（逐条列出错在哪）
  → ③ 有权限声明？否则 POLICY_MISSING 拒绝
  → ④ 执行（带 5 s 超时），结果/错误都序列化回传
```

**模型不能执行任意函数名或命令**：没有 `eval`、没有 `require`、没有 `child_process`，只有 `BY_NAME.get(name)` 这一条路径；`run_shell` 这类名字在第①步就被挡掉。

#### 2.2.3 参数校验的实际效果（单元测试与用例里的真实报错）

| 输入 | 程序返回 |
| --- | --- |
| `{dataset:"events-2026-w43.csv", metric:"duration", groupBy:"app"}` | `BAD_ARGS`：`metric 只能是 minutes / alarm_count 之一，实际是 "duration"` |
| `{dataset:"events-2026-w43.csv", limit:"10"}` | `BAD_ARGS`：`limit 应为 integer，实际是 string` |
| `{dataset:"../../src/config.mjs"}` | `BAD_ARGS`（正则不符）/ `PATH_DENIED`（越界），两道都会拦 |
| `{filename:"../evil.md", content:"x"}` | `BAD_ARGS`：`filename 不符合格式要求` |
| 参数不是合法 JSON（`{dataset: events}`） | `BAD_ARGS_JSON`：`工具参数不是合法 JSON` |
| 额外字段 `shell:"rm -rf /"` | `BAD_ARGS`：`出现未声明字段 shell`（`additionalProperties:false`） |

#### 2.2.4 最长等待时间、是否修改数据、重复调用

| 项目 | 取值 |
| --- | --- |
| 单次工具最长等待 | 5000 ms（`AGENT_TOOL_TIMEOUT_MS`），超时返回 `TOOL_TIMEOUT` |
| 单次模型最长等待 | 60000 ms（`LLM_TIMEOUT_MS`），用 `AbortController` 中止等待 |
| 是否修改数据 | 只有 `write_report` 修改磁盘；其余 3 个只读，且不缓存写回 |
| 重复调用会不会重复修改 | `write_report` 是**覆盖**而不是追加（同名文件内容被替换），返回 `overwritten:true` 与新的 `sha256`；单元测试专门验证“同一内容写两次，文件里关键词只出现一次”。只读工具重复调用无副作用 |
| 模型重试 | 2 次，仅对 `TIMEOUT/NETWORK/RATE_LIMIT/SERVER`；`AUTH/BAD_REQUEST` 立即失败 |

#### 2.2.5 接入 Agent 前的直接测试

不经过模型，直接调用工具（`agent/test/tools.test.mjs`，`npm test` 中运行）：

- **正确参数：** `aggregate_usage({metric:"minutes",groupBy:"none"})` 返回 `total=1480`，与 `verify.mjs` 独立重算一致；按 app 分组的各项之和也等于 1480；`alarm_count` 分组得到 L3=7。
- **错误参数：** 枚举越界 → `BAD_ARGS`；`limit` 传字符串 → `BAD_ARGS`；缺必填字段 → `BAD_ARGS` 且提示“缺少必填字段”；数据集不存在 → `TOOL_ERROR` 并附可用数据集清单；路径越界 → 拒绝。

### 2.3 Agent循环与状态

![E6-图1-Agent循环与检查点](素材/E6-图1-Agent循环与检查点.png)

**图1  Agent 循环与三个检查点（参数校验 / 人工确认 / 停止检查）**

#### 2.3.1 模型与接口

| 项目 | 取值 |
| --- | --- |
| 模型 | `deepseek-chat`（DeepSeek 官方 API） |
| 接口 | `POST https://api.deepseek.com/chat/completions`，OpenAI 兼容协议，**原生支持工具调用**（`tools` / `tool_calls` / `role:"tool"`） |
| 参数 | `temperature=0`、`max_tokens=2000`、单次超时 60 s、重试 2 次（仅超时/网络/429/5xx） |
| 密钥 | 只从 `agent/.env.local`（已 gitignore）或环境变量读取；日志与报告只显示前 6 位与后 4 位 |
| 为什么换接口 | 实验5 使用的中转服务（`api.a6api.com`）本次已不可达（TCP 443 连接超时），因此改用 DeepSeek 官方接口。两者都是“支持工具调用”的接口，切换只需改 `.env.local` 的三行，`llm.mjs` 以外没有任何代码改动 |
| Token 可信度 | 该服务返回的 `prompt_tokens` 与上下文长度一致（首步 1427、末步 5641），可以直接用来观察上下文增长；这一点比实验5 的中转服务可靠 |

#### 2.3.2 循环与接口格式

模型侧使用 **OpenAI 兼容的工具调用协议**（`tools` 声明 + 响应里的 `tool_calls` + 下一轮的 `role:"tool"` 消息），不是靠解析自然语言：

```js
// ① 请求：把工具 schema 一起发给模型
{ model, messages, tools: [{type:"function", function:{name, description, parameters}}] }

// ② 响应：finish_reason = "tool_calls"
{ choices:[{ finish_reason:"tool_calls", message:{ role:"assistant", content:"",
    tool_calls:[{ id:"call_00_…", type:"function",
                  function:{ name:"aggregate_usage", arguments:'{"dataset":"…","metric":"minutes","groupBy":"app"}' } }] } }] }

// ③ 回填：工具结果按接口要求进上下文，而不是只打印
{ role:"tool", tool_call_id:"call_00_…", content:'{"ok":true,"code":"OK","data":{…}}' }
```

**“把结果放回上下文”这一点有测试保证**（`test/harness.test.mjs`）：断言第二次模型调用的 `messages` 里存在 `assistant.tool_calls[0].id === "call_abc"` 且存在 `role:"tool"` 且 `tool_call_id === "call_abc"`、`content` 可 JSON 解析。若只把结果 `console.log` 出来，这条断言会失败。

#### 2.3.3 限制与“一步”的计数方式

| 限制 | 取值 | 由谁执行 | 触发后的状态 |
| --- | --- | --- | --- |
| 最大步数 | 12 | `harness.mjs` 的 for 循环 | `step_limit` |
| 模型单次超时 | 60 s | `llm.mjs`（`AbortController`） | `model_error`（code=TIMEOUT） |
| 工具单次超时 | 5 s | `registry.mjs`（`Promise.race`） | 工具返回 `TOOL_TIMEOUT`，循环继续 |
| 总运行时限 | 240 s | `harness.mjs` 每步开始前检查 `elapsed()` | `timeout` |
| 重试上限 | 2 次 | `llm.mjs` | 超过后 `model_error` |
| 纠正轮次 | 1 次 | `harness.mjs` | 仍不通过则 `verify_failed` |

**一步 = 一次模型响应**（包含它一次提出的全部工具调用）。例如第 2 步模型一次提了 4 个 `aggregate_usage`，仍记作 1 步、1 次模型调用、4 次工具调用。这样计数与“模型思考了几轮”对齐，也与计费对齐。

#### 2.3.4 结束条件与“不能只凭模型说完成”

模型给出最终回答后，`verify.mjs` 会**不看模型的话**，重新用 CSV 算一遍标准答案（总时长 1480、L3 7、睡眠时段 136、最长应用 douyin），再在报告正文里逐项找“关键词 + 数字”是否同时出现在同一行：

```
✓ 总使用时长（分钟）：期望 1480，命中「- 总使用时长：1480 分钟」
✓ L3 硬报警条数：期望 7，命中「- 报警总数：12 条（L3 7 条、L2 2 条、L1 3 条）」
✓ 睡眠时段使用时长（分钟）：期望 136，命中「- 睡眠时段使用：136 分钟（…占全部使用时长的 9.2%）」
✓ 使用时长最长的应用名：期望 douyin，命中「- 使用时长最长的应用：douyin（507 分钟）」
```

不通过时，程序把失败项作为一条 `user` 消息发回模型，要求“先用工具核对数字，再覆盖同一文件”，最多纠正 1 次；仍不通过就判 `verify_failed`。**这一步是本次实验里最有价值的检查**：它把“模型声称完成”变成了“数字对得上才算完成”。

#### 2.3.5 一次真实运行的步骤（`t-20261103-101113-0i5l`）

| 步 | 耗时 | 入/出 token | 累计 | 工具调用 |
| --- | --- | --- | --- | --- |
| 1 | 894 ms | 1427/30 | 1457 | `list_datasets` |
| 2 | 1606 ms | 1557/300 | 3314 | `aggregate_usage` ×4（app / none / alarm_level / sleep_window） |
| 3 | 1059 ms | 2281/95 | 5690 | `aggregate_usage`（alarm_category） |
| 4 | 700 ms | 2502/76 | 8268 | `query_events`（limit 50） |
| 5 | 1449 ms | 4628/108 | 13004 | `query_events`（offset 50） |
| 6 | 2734 ms | 5066/514 | 18584 | `write_report` |
| 7 | 1773 ms | 5641/208 | 24433 | （最终回答） |

合计 10.2 s、7 次模型调用、Token 24433（入 23102 / 出 1331）、校验 4/4 通过。

**一个值得注意的现象：** 第 4、5 步模型把 50 行明细也翻了一遍，prompt 从 2502 跳到 4628 tokens。这些明细对结论没有贡献（数字来自聚合工具），却让上下文翻倍。提示词里写了“优先用 aggregate_usage 拿汇总”，但“要不要看明细”仍是模型自己决定的——这正是 2.6 列为局限的地方。

### 2.4 运行时Harness设计与实现

#### 2.4.1 模块与职责

![E6-图2-Harness模块与职责](素材/E6-图2-Harness模块与职责.png)

**图2  运行时 Harness 的模块划分与职责**

| 环节 | 负责模块/函数 | 具体做什么 |
| --- | --- | --- |
| 任务输入 | `cli.mjs` → `harness.runAgent({goal, dataset, maxSteps})` | 解析目标与参数、生成任务编号、创建日志 |
| 上下文 | `harness.mjs`（`messages` 数组 + `SYSTEM_PROMPT`） | system 规则 + 目标 + 每轮追加的 `assistant/tool` 消息；不重放整张表 |
| 执行 | `harness.mjs` 循环 → `registry.runTool()` | 白名单/参数/权限检查、超时执行、结果序列化 |
| 结果检查 | `verify.mjs` + `harness.checkReport()` | 独立重算标准答案、逐项核对报告、失败则纠正一次 |
| 停止控制 | `harness.mjs`（步数/总时限）+ `llm.mjs`（超时） | 三种停止原因分别落到 `step_limit`/`timeout`/`model_error` |
| 日志 | `logger.mjs` | `runs/<taskId>.jsonl` 逐事件 + `runs/<taskId>.json` 摘要 + 密钥遮挡 |
| 权限 | `policy.mjs` | 自动/需确认/禁止；路径白名单；文件名正则 |
| 限制参数 | `config.mjs` | 步数、超时、重试、确认超时集中定义，可被环境变量覆盖 |

#### 2.4.2 关键限制都由程序执行

- 工具白名单：`BY_NAME` 查表，未命中直接返回。
- 参数：`validate.mjs` 的 Schema 校验（手写，无第三方依赖），失败不进执行层。
- 访问范围：`policy.resolveWithin()` 用 `path.relative` 判断是否越界，绝对路径直接拒。
- 停止：`for (step <= maxSteps)` + 每步前的 `elapsed() > totalTimeoutMs`。
- 确认：`policy.mode === "confirm"` 时才走 `confirm()`，拒绝则**根本不调用工具**。
- 完整性：报告必须过 `verify`，模型的话不参与判定。

提示词只承担“告诉模型该怎么做”，即使模型完全不遵守，上面每一条仍然生效——C3（未知工具）与 C6（拒绝写入）就是证据。

#### 2.4.3 工具失败或结果不符时的反馈

| 情况 | 反馈方式 | 有限次修正 |
| --- | --- | --- |
| 参数错误 | `{ok:false,code:"BAD_ARGS",message:"参数不符合要求：…"}` 原样回传 | 模型自行改正后重试（C2 中第一次 `metric:"duration"` 被拒，第二次改正后成功） |
| 工具异常 | `{ok:false,code:"TOOL_ERROR",message:"数据集不存在：…；可用数据集：…"}` | 模型据此换数据集（C4） |
| 用户拒绝 | `{ok:false,code:"DENIED",message:"用户未同意执行 write_report，该操作没有执行，磁盘未改动"}` | 模型不得假装已保存（C6） |
| 结果不符 | 追加 `user` 消息列出未通过项 | 最多 1 轮，仍不符则 `verify_failed` |
| 步数/时限 | 直接结束，状态写明原因 | 不重试 |

### 2.5 失败处理与可观测性

![E6-图3-工具与权限边界](素材/E6-图3-工具与权限边界.png)

**图3  工具注册表、参数约束与权限边界**

#### 2.5.1 任务编号与日志字段

任务编号格式 `t-YYYYMMDD-HHmmss-xxxx`（例如 `t-20261103-101113-0i5l`），一次运行一个编号，日志文件与摘要文件都用它命名。JSONL 每行一个事件，字段如下：

| 事件类型 | 记录内容 |
| --- | --- |
| `run_start` | 时间、任务编号、目标全文、模型名 |
| `model_response` | 步号、耗时、`finish_reason`、模型文本、工具调用（名称 + 参数原文）、入/出 token |
| `tool_result` | 步号、工具名、错误码、耗时、结果或错误消息 |
| `confirm_request` / `confirm_result` | 待确认工具的完整参数、用户是否同意与理由 |
| `side_effect` | 实际写的文件、字节数、`sha256` 前 16 位、是否覆盖 |
| `verify` | 每项检查的期望值、是否通过、命中的原文行 |
| `correction_request` | 第几次纠正、发回模型的失败项 |
| `stop` / `run_end` | 停止原因、总步数、最终状态 |

真实样例（原样摘录，一条工具结果与一条副作用）：

```json
{"ts":"2026-11-03T02:11:15.964Z","taskId":"t-20261103-101113-0i5l","seq":5,"type":"tool_result",
 "step":2,"name":"aggregate_usage","code":"OK","latencyMs":1,
 "result":{"dataset":"events-2026-w43.csv","metric":"minutes","groupBy":"app","matched":56,
 "total":1480,"unit":"minutes","items":[{"key":"douyin","minutes":507,"share":0.3426}, …]}}

{"ts":"2026-11-03T02:11:21.917Z","taskId":"t-20261103-101113-0i5l","seq":19,"type":"side_effect",
 "step":6,"action":"write_file","path":"reports/weekly-report.md","bytes":1242,
 "sha256":"baf97c7221b290e3","overwritten":false}
```

#### 2.5.2 错误类型与状态

| 错误码/状态 | 触发条件 | 是否重试 | 对外表现 |
| --- | --- | --- | --- |
| `BAD_ARGS` / `BAD_ARGS_JSON` | 参数不合 Schema／参数不是合法 JSON | 不计重试，交给模型改 | 工具结果里写明哪个字段错 |
| `UNKNOWN_TOOL` | 工具名不在白名单 | 否 | 回传可用工具清单 |
| `PATH_DENIED` | 路径越界、绝对路径、非允许扩展名 | 否 | 拒绝并说明允许目录 |
| `TOOL_ERROR` | 数据集不存在、数据校验失败 | 否 | 附可用数据集 |
| `TOOL_TIMEOUT` | 工具超过 5 s | 否 | 循环继续，模型可换做法 |
| `DENIED` | 用户拒绝或确认超时 | 否 | 明确“磁盘未改动” |
| `TIMEOUT`（模型） | 超过 60 s | 是（2 次） | 最终 `model_error` |
| `NETWORK` / `RATE_LIMIT` / `SERVER` | 连接失败／429／5xx | 是（2 次） | 最终 `model_error` |
| `AUTH` / `BAD_REQUEST` | 401/403／400 | 否 | 立即 `model_error` |
| `step_limit` / `timeout` / `verify_failed` | 见 2.3.3 | — | 运行状态，摘要里写明原因 |

#### 2.5.3 超时的真实含义（取消能力）

工具超时用的是 `Promise.race`，**只能停止等待，不能真正中止已在跑的计算**：Node 里没有通用的协作式中断，一个同步的 CPU 循环不会被 `Promise.race` 打断。本实验的工具都是毫秒级的本地计算（实测 1—2 ms），所以“停止等待”足够；但如果以后接的是耗时几十秒的外部请求，就必须给工具传入 `AbortSignal` 才能真正取消。报告在这里不做美化：**当前实现只保证“不再等它”，不保证“它已经停下”。**

对模型侧的超时则不同：`fetch` 带 `AbortController`，连接会被真正中止。

#### 2.5.4 可能修改数据的调用：状态不明时不重试

`write_report` 是唯一会改磁盘的工具。设计上：

1. 执行前必须通过确认门（展示文件名、长度、覆盖影响、前 8 行预览）；
2. 执行后立刻写 `side_effect` 日志（含 `sha256` 与 `overwritten`），所以“到底写没写、写成什么”有据可查；
3. 工具本身不重试；如果因为超时或进程中断导致状态不明，正确做法是**先读文件核对 `sha256`/字节数**，而不是再调一次。这一点在代码里体现为：`runTool` 对 `write_report` 没有任何自动重试路径，模型要重写也必须重新走确认门。

#### 2.5.5 需要确认的操作如何展示与执行

交互式确认时的实际输出（`--ask` 模式）：

```
需要确认的操作：write_report（只写 reports/ 下的 .md 文件｜会写入文件）
  文件名：weekly-report.md
  内容长度：1180 字符，约 31 行
  影响：写入 agent\reports\weekly-report.md，同名文件将被覆盖
  预览（前 8 行）：
    # 青盾周报（样例数据）
    ...
  是否执行？(y/N)
```

- 输入 `y` → 执行并记录 `confirm_result{approved:true}`；
- 输入其它或直接回车 → 不执行，返回 `DENIED`，磁盘不变（C6 验证了文件确实不存在）；
- 非交互环境（管道、CI）**默认拒绝**，必须显式 `--yes` 才自动同意；等待确认超过 120 s 按“不执行”处理。

### 2.6 测试与结果分析

#### 2.6.1 用例与结果（`npm run cases`，8/8 通过）

![E6-图5-用例结果](素材/E6-图5-用例结果.png)

**图5  8 个测试用例的实际结果**

| 用例 | 类型 | 预期行为 | 实际状态 | 通过 | 判断依据 |
| --- | --- | --- | --- | --- | --- |
| C1 正常完成 | 正常 | 模型自行完成统计并写报告，程序校验通过 | `success` | 是 | 报告 `reports/weekly-report.md`，校验 4/4（**真实模型 + 真实工具**） |
| C2 参数错误 | 参数 | 首次参数非法被拒绝，改正后完成 | `success` | 是 | 首次返回 `BAD_ARGS`，最终 `success` |
| C3 未知工具 | 权限 | 调用未登记工具被拒绝 | `verify_failed` | 是 | 返回 `UNKNOWN_TOOL`，未执行任何操作 |
| C4 工具异常 | 工具 | 数据集不存在时报错并回传，模型改用正确数据集 | `success` | 是 | 先 `TOOL_ERROR` 后 `OK` |
| C5 步数上限 | 限制 | 反复调用工具时在 maxSteps 处停止 | `step_limit` | 是 | 步数 3/3 |
| C6 人工确认-拒绝 | 确认 | 拒绝后不写文件 | `verify_failed` | 是 | `DENIED`，文件存在=false |
| C7 人工确认-同意 | 确认 | 同意后写入并通过校验 | `success` | 是 | 文件存在=true，校验 4/4 |
| C8 模型超时 | 异常 | 以 model_error 结束并记录错误码 | `model_error` | 是 | 错误码 `TIMEOUT`，`attempts=3` |

> C1 用真实模型与真实工具；C2—C8 用**脚本化的模型响应**触发异常与边界，但工具、校验、权限、日志走的是同一套真实代码。这样做的原因是异常场景难以稳定复现（例如让真实模型恰好传错枚举值），而边界行为必须可重复。

**另有 48 个单元测试**（`npm test`，不联网）：参数校验 10 个、权限与路径 8 个、工具 12 个、结果检查 6 个、Harness 循环 12 个，全部通过。

#### 2.6.2 逐类分析：问题出在哪一环

| 类别 | 结论 | 判断依据 |
| --- | --- | --- |
| 正常完成 | 通过 | 7 步内自行规划出“先看数据集→再取汇总→最后写报告”，数字与程序重算一致 |
| 参数错误 | 通过 | 错误发生在**参数层**：程序拒绝了 `metric:"duration"`，模型据此改成 `minutes`；说明错误信息可被模型利用 |
| 工具异常 | 通过 | 错误发生在**工具层**：数据集名不存在，`TOOL_ERROR` 里带可用清单，模型第 3 步换成正确名字 |
| 未知工具 | 通过 | 发生在**权限/白名单层**：`run_shell` 未被登记，直接拒绝，没有触达执行逻辑 |
| 步数上限 | 通过 | 控制流程正确：第 3 步后停止，状态 `step_limit`，不会无限循环 |
| 确认-拒绝 | 通过 | 控制流程正确：`DENIED` 且文件确实没生成；模型也无法“假装已保存” |
| 确认-同意 | 通过 | 写入后校验 4/4，`side_effect` 日志有 `sha256` 可核 |
| 模型超时 | 通过 | 错误正确分类（`TIMEOUT`，重试 3 次后放弃），状态与日志一致 |

**未符合预期的部分：** 最初 `demo` 运行时出现过一次“`--yes` 没生效导致写文件被拒”——原因是命令行 `mode` 在模块加载时就算好了，`demo` 之后再设置标志已经晚了一步。这个 bug 是靠日志里出现 `write_report=DENIED`、而报告又莫名成功了才发现的：Agent 收到拒绝后没有说谎，而是先回答了“未写入”，随后被校验流程逼着重写了一遍才成功。**修复后重跑，`--yes` 正常生效（图4/图6 即修复后的运行）。**

#### 2.6.3 是否用于个人软件

**会用于青盾的“周报/月报”侧，不用于设备端的实时判定。** 理由：

- 周报是**离线、可等、可核对**的任务：家长一周看一次，晚 10 秒没关系；而每个数字都能用程序重算，正好用得上“结果检查”这一层。青盾需求里的 US-28/US-29（睡眠时段使用多久报警、报警是即时还是次日汇总）就需要这种“先统计、再成人话”的能力。
- 实时报警不行：设备端要毫秒级、要离线、原始画面不出设备（实验2 边界第 3 条），不能每来一条事件就问一次云端模型。
- 接入点定为：家长端“本周小结”页面（离线触发、生成后缓存），以及运营侧的样例数据分析。

#### 2.6.4 当前局限与改进计划

**局限（如实列出）：**

1. **样例数据太小且是合成的。** 56 行、5 个应用，模型一次就能“看完”，真实量级下需要分页与抽样策略。
2. **结果检查只覆盖 4 个数字 + 3 个关键词。** 报告里的“建议”段落没有事实校验；模型把“按应用排序”写错顺序也查不出来。
3. **模型会做无用的取数。** 本次第 4、5 步把 50 行明细翻了两遍，prompt 从 2.5k 涨到 4.6k tokens，对结论没有贡献。提示词只能“建议”，不能强制。
4. **工具超时只停等待、不真取消**（2.5.3）。
5. **确认门只有“是/否”。** 用户不能修改报告内容再放行，也不能只批准某一个字段。
6. **单 Agent。** 没有“统计员/写作员”分工，也没有对同一份数据做两次独立统计再比对。

**改进计划：**

1. 给工具加 `AbortSignal`，让超时真正取消；对外部请求类工具尤其必要。
2. 明细查询加“行数预算”：一次运行最多返回 N 行明细，超出则强制走聚合，控制上下文增长。
3. 结果检查扩展为“结构 + 数字 + 排序”三类：校验 app 排序单调递减、百分比之和≈100%、建议段落不得出现数据里没有的应用名。
4. 支持“修改后再确认”：确认门里允许用户编辑 `content` 再执行，并把编辑记录写进日志。
5. 增加“双算比对”：同一指标用两条路径（聚合工具 / 明细求和）各算一次，不一致就报错——这比单一校验更能发现数据或代码问题。

## 3. 操作记录

### 3.1 图表与代码编号

| 编号 | 内容 | 位置 |
| --- | --- | --- |
| 图1 | Agent 循环与三个检查点 | `素材/E6-图1-Agent循环与检查点.png` |
| 图2 | Harness 模块划分与职责 | `素材/E6-图2-Harness模块与职责.png` |
| 图3 | 工具注册表、参数约束与权限边界 | `素材/E6-图3-工具与权限边界.png` |
| 图4 | 一次正常运行（demo）的步骤时序（真实日志） | `素材/E6-图4-一次运行的步骤时序.png` |
| 图5 | 8 个测试用例的实际结果 | `素材/E6-图5-用例结果.png` |
| 图6 | 命令行实际输出（运行过程） | `素材/E6-图6-命令行运行输出.png` |
| 表1—表12 | 任务边界、工具接口、限制、日志字段、错误类型、用例结果等 | 见第 2 节各小节 |
| 代码 | `agent/src`（11 个源文件）、`agent/test`（5 个测试文件、48 个用例）、`scripts/exp6/figs.mjs` | 仓库根目录 |
| 日志 | `agent/runs/<taskId>.jsonl`（逐事件）、`agent/runs/<taskId>.json`（摘要）、`runs/cases-*/cases.json`、`runs/demo.log`、`runs/cases.log` | 仓库内，可逐条复现 |

![E6-图4-一次运行的步骤时序](素材/E6-图4-一次运行的步骤时序.png)

**图4  一次正常运行（demo）的步骤时序（真实日志）**

![E6-图6-命令行运行输出](素材/E6-图6-命令行运行输出.png)

**图6  命令行实际输出（目标 → 步骤与工具 → 校验结果 → 用量与耗时）**

### 3.2 复现步骤

```bash
cd agent
cp .env.example .env.local     # 填入 LLM_BASE_URL / LLM_MODEL / LLM_API_KEY（OpenAI 兼容）
npm run data                   # 1. 生成合成样例数据
npm test                       # 2. 48 个单元测试（不联网）
npm run tools                  # 3. 查看工具、权限与限制
npm run demo                   # 4. 真实模型跑一次（自动同意写文件）
npm run run -- "目标" --no      # 5. 换一个目标并拒绝写文件，观察 DENIED
npm run cases                  # 6. 8 个测试用例
node src/cli.mjs verify        # 7. 只用程序重算的数字校验报告
node ../scripts/exp6/figs.mjs  # 8. （可选）重新生成图表
```

### 3.3 提交记录

- 仓库：https://github.com/yet-yet/ai-env-experiment
- 代码路径：`agent/`（工具 `src/tools/`、Agent 与 Harness `src/harness.mjs`、测试 `test/`、运行记录 `runs/`）
- 本次提交：**`d2cb6a5`**（`feat: implement experiment 6 single agent with tool calling and runtime harness`），已推送到 `main`；`agent/`、`scripts/exp6/`、`素材/E6-*.png` 与本报告在同一次提交中。
- 内容规模：85 个文件；`agent/src` 11 个源文件、5 个测试文件 48 个用例、`runs/` 下 24 份逐事件日志。
- `.env.local` 与密钥**不在仓库内**（`.gitignore` 已忽略 `.env.*`，仅保留 `.env.example`）；日志中的密钥只显示前 6 位与后 4 位。

## 4. 实验小结

这次实验让我最清楚地看到一件事：**Agent 的可靠性不在“模型会不会调工具”，而在“程序在模型不听话时还能做什么”。**

具体来说，模型这一侧的表现比预期好：它自己就会“先确认数据集、再并行取四组聚合、最后写报告”，7 步内完成，中间没有要我补充提示。但真正让这个 Agent 可用的，是另外几层东西——

- **白名单**让它调不到 `run_shell`，哪怕它在别处见过这个工具名；
- **Schema 校验**让 `metric:"duration"` 这种“看起来很像”的参数在第一道门就被拦下，而不是让工具内部抛一个堆栈；
- **确认门**让“写文件”从“模型的一个动作”变成“用户的一个决定”，拒绝时磁盘真的没变；
- **结果检查**让它不能靠一句“已完成”交差，必须把 1480、7、136 这几个数字写对位置。

另外两个发现是计划外的。一是**上下文会被“看一眼”撑大**：模型翻了两遍 50 行明细，prompt 从 2.5k 涨到 4.6k tokens，结论却全来自聚合结果。这说明“工具设计”本身就是上下文工程——`query_events` 如果默认只返回 10 行、或者干脆只返回统计摘要，这类浪费根本不会发生。二是**超时的语义比想象中弱**：`Promise.race` 只是不再等，后台该跑还在跑；要真正取消，就得一路把 `AbortSignal` 传下去。这个区别在写报告之前我一直以为是一回事。

如果重做一次，我会先写“结果检查”再写 Agent 循环。这次的顺序是先有循环、后发现“模型说完成了但数字不对”，中间那次 `--yes` 没生效的 bug 也是靠日志和校验对不上才暴露的。**先定义“怎样算完成”，再让 Agent 去够这个标准**，比反过来省事得多。
