# AI 协作记录

## 任务

两种工具使用完全相同的输入和问题。

问题：

> 根据这个项目结构，用三点说明每个部分的作用，并给出一句 README 改进建议。不要执行命令，也不要修改文件。

输入文件（`ai-env-demo`，共 9 个）：

- package.json
- package-lock.json
- src/index.js
- src/index.test.js
- scripts/env-check.js
- .env.example
- .gitignore
- LICENSE
- README.md

## DeepSeek Harness

- 安装方式：本机桌面程序，自带本地网页界面，不通过 npm 安装。
- 可用入口：桌面程序窗口（窗口标题为“DeepSeek Harness”），模型调用与代码编辑在同一窗口完成。
- 认证方式：由环境自身托管模型密钥，项目内不保存任何密钥。
- 结果：把九个文件按“元数据与依赖锁定 / 源码与测试 / 脚本与配置”三组说明作用，并建议在 README 中补充“为什么这个项目没有第三方依赖”。
- 采纳情况：采纳。README 已补充说明项目不依赖第三方运行时包。

## Claude Code

- 安装方式：`npm install -g @anthropic-ai/claude-code@latest`。
- 版本：2.1.331（`claude --version`）。
- 认证方式：用户目录 `~/.claude/settings.json` 中的 `ANTHROPIC_BASE_URL` 与 `ANTHROPIC_AUTH_TOKEN`，指向一个 OpenAI 兼容的中转服务，不在仓库中。
- 可用入口：`claude -p "<问题>" --output-format json`。
- 实测：输入 17,725 tokens，输出 753 tokens，接口耗时 53.1 秒，折算成本约 0.0924 美元。
- 结果：按职责分组说明项目结构，指出 `type: module` 与 `engines` 的版本约束，注意到环境检查脚本只打印密钥长度、不打印内容。
- 采纳情况：部分采纳。“补架构说明”未采纳，九个文件已列在 README 中，再加一节重复。

## 密钥与脱敏

- 仓库内只有 `.env.example`，变量值全部为空。
- `.gitignore` 中的 `.env`、`.env.*` 规则挡住真实密钥文件，`!.env.example` 单独放行模板。
- `scripts/env-check.js` 只输出“未设置”或“已设置，N 个字符”，不打印内容。

## 人工取舍与验证

两种工具都没有修改文件，最终内容由人工写入。写入后执行 `node --test --test-reporter=tap` 与 `npm start` 验证，1 个用例通过，启动摘要正常输出。

## 本次记录的安装问题

- `claude` 命令在重装后丢失入口，安装目录里只剩 `.claude-qy1pj1It` 这类临时文件，重新执行 `npm install -g @anthropic-ai/claude-code@latest` 后恢复。
- 早先安装 Codex CLI 时报 `Missing optional dependency @openai/codex-win32-x64`，需要另装别名包 `@openai/codex-win32-x64@npm:@openai/codex@0.153.4-win32-x64`。