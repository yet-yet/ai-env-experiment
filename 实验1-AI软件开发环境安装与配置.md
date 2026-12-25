# 实验1：AI软件开发环境安装与配置

## 学习通提交说明

- **提交平台：** 学习通。
- **班级：** 软工2班。
- **姓名：** 蔡春阳。
- **学号：** 24111302097。
- **文件命名：** 班级-学号-姓名-实验1-AI软件开发环境安装与配置.pdf。
- **截止时间：** 以学习通作业设置为准。

## 1. 实验目的

- 建立能够支撑个人软件持续开发的IDE、运行时、Git与GitHub/Gitee基础环境。
- 完成Codex、Claude Code、DeepSeek Harness等AI开发工具的安装或接入验证，理解命令行、IDE插件与API调用三类使用方式。
- 优先使用阿里云、腾讯云等平台提供的免费额度；没有可用额度时采用本地模型，并学会安全管理API密钥和本地模型配置。

> **相关课程参考**
> - [CMU 15-113：Effective Coding with AI（2026）](https://www.csd.cs.cmu.edu/course/15113/s26)：参考其对AI编程助手、版本控制、质量验证和AI使用透明性的综合要求。
> - [COMPSCI 1066：Build at the Speed of Thought（2026课程目录）](https://my.harvard.edu/course/COMPSCI1066/2026-Fall/001)：参考其比较不同AI模型和开发工具、理解AI做了什么与没有做什么的做法。

## 2. 实验内容

### 2.1 开发环境清单与技术栈选择

- 说明计划开发的软件类型及拟采用的语言、框架、数据库和运行平台，给出选择理由。
- 制作环境清单：工具名称、版本、安装位置或获取方式、验证命令、验证结果。
- 补充本机操作系统、处理器架构和可用内存等基本信息，检查所选技术之间是否存在版本兼容问题。

### 2.2 IDE、运行时与基础工具配置

- 完成IDE与运行时配置，创建最小项目并成功启动；报告中给出项目结构截图和运行结果。
- 记录至少一个实际配置问题，例如解释器/JDK选择、PATH、依赖下载、代理或插件冲突，并说明处理过程。
- 使用项目的依赖文件或包管理工具保存依赖版本，并给出重新安装依赖和启动项目的命令。

### 2.3 Git与GitHub/Gitee版本管理

- 创建个人软件仓库，设置README、.gitignore和开源许可或仓库可见性；完成首个可说明内容的提交。
- 报告中列出仓库地址、默认分支、关键命令及首个Commit Hash，说明后续分支和提交规范。
- 修改一次README或示例代码并完成第二次提交，通过提交历史说明Git如何记录文件变化。

### 2.4 AI开发工具安装与接入

- 从Codex、DeepSeek Harness、Claude Code等工具中至少配置两种，记录安装方式、版本、认证方式和可用入口。
- 使用完全相同的小任务分别验证两种工具，例如解释项目结构、生成README草案；在AI协作记录中保存任务、关键输入、采用或未采用的建议、人工修改和验证结果。
- 制作简单对比表，从完成度、正确性、可解释性和使用成本等方面比较结果，并确定后续使用的主要工具和备用工具。

### 2.5 模型服务与API密钥安全

- 完成一个云端或本地模型API的最小调用，记录模型名称、运行位置、请求类型、返回结果、时延和大致用量。
- 使用环境变量或本地配置文件管理密钥，将敏感文件加入.gitignore；截图必须对密钥、Token、账号信息进行遮挡。
- 使用云端模型时查看免费额度、计费方式和余额提醒设置；没有可用额度时使用Ollama或同类工具运行本地模型，并记录模型下载、启动和调用方式。

### 2.6 环境验收

- 建立环境验收表，依次验证：项目可启动、Git可提交与推送、两种AI工具可响应、模型API可调用、AI协作记录可查看、仓库中无明文密钥。
- 在报告中给出通过/未通过清单；未通过项必须写明原因、替代方案和预计完成时间。
- 关闭并重新打开终端或IDE，或者在新的项目目录中重新获取代码并执行关键验证，确认环境和运行说明能够复现。

## 3. 操作记录

### 3.1 机器情况与工具版本

我的电脑是 Windows 11 家庭版中文版，64 位，版本号 10.0.26200。处理器是 13 代酷睿 i7-13650HX，14 个物理核、20 个逻辑处理器，内存 15.63 GiB。这个配置跑 Node.js 和编辑器没有压力，真正需要留意的是后面做安卓端本地模型时内存够不够。

开发工具都装在这台机器的默认位置，没有单独改路径：Node.js 在 C:\Program Files\nodejs，npm 跟着 Node 一起装，Git 在 C:\Program Files\Git，VS Code 装在用户目录下的 AppData\Local\Programs\Microsoft VS Code。项目放在 D:\work\软件应用开发\ai-env-demo，整个仓库也在这个目录里，省得以后再搬。

版本是在 PowerShell 里一条一条敲出来核对的，见图1：Node.js v24.16.0，npm 11.13.0，Git 2.54.0.windows.1，VS Code 1.146.0。这四个版本是同一台机器上同时可用的，没有出现装完 Node 之后 Git 找不到、或者 VS Code 起不来终端的情况。

![图1 终端版本信息](素材/E1-图1-终端版本信息.png)

**图1 终端里逐条查询 Node.js、npm、Git 和 VS Code 的版本**

这一节的清单我按"工具—版本—位置—怎么验证"在心里过了一遍。Node.js、npm、Git、VS Code 的验证命令分别是 node --version、npm --version、git --version、code --version，输出就是图1里的四行；AI 工具 Codex CLI 和 Claude Code 的版本放在 3.5 节。兼容性上有一个点要确认：package.json 里写了 `engines.node >= 20`，本机是 24.16.0，满足要求；项目没有原生模块，不存在 Node ABI 对不上的问题。

### 3.2 最小项目与第一次运行

课程要求先有一个能跑起来的最小项目。我没有直接建安卓工程，而是先做了一个不依赖任何第三方包的 Node.js 小项目 `ai-env-demo`。理由很实际：安卓工程第一次同步 Gradle 要下载几百兆，网络一抖就卡在那里，容易把"环境有没有配好"和"依赖有没有下完"两件事混在一起。这个 Node 小项目只有四个源文件，跑通它就能确认编辑器、运行时、包管理器、Git 和 AI 工具这条链路是通的。

项目结构如图2，也是我在 VS Code 里日常打开的样子：左边是资源管理器，`src` 下是入口和测试，`scripts` 下是环境检查脚本，根目录放 `package.json`、`package-lock.json`、`.gitignore`、`.env.example`、`LICENSE` 和 `README.md`。

![图2 VS Code 项目结构](素材/E1-图2-VSCode项目结构.png)

**图2 在 VS Code 中打开 ai-env-demo 项目**

`src/index.js` 只做两件事：导出一个 `getEnvironmentSummary()`，把 Node 版本、平台、架构、CPU 核数和内存汇总成对象；直接用 `node src/index.js` 运行时打印这段摘要。`src/index.test.js` 用 Node 自带的 `node:test` 验证摘要里的字段类型和取值范围，不引入 Jest 之类的测试框架。`scripts/env-check.js` 打印本机环境和几个密钥变量"有没有设置"，不打印密钥本身。

装依赖、跑测试、启动这三步是在同一个终端窗口里连续做的，见图3和图4。`npm install` 因为项目没有第三方依赖，只用了半秒左右，输出 up to date；`npm test` 用 `node --test` 跑了 1 个用例，通过；`npm start` 打印了启动行和一段 JSON 摘要，里面 CPU 核数是 20、内存 15.63 GiB，和 3.1 节查到的机器信息对得上。

![图3 依赖安装与测试](素材/E1-图3-依赖安装与测试.png)

**图3 安装依赖并运行单元测试**

![图4 项目启动输出](素材/E1-图4-项目启动输出.png)

**图4 npm start 的实际输出**

测试输出这里我加了 `--test-reporter=tap`。默认的 spec 报告器会在终端里画对勾和圆圈，截图缩小到 A4 宽度后基本看不清，TAP 是纯文本，打印出来更干净。这不影响测试本身，`node --test` 跑的仍然是同一个用例。

### 3.3 两个实际踩到的坑

第一个坑是 ESM 下判断"当前文件是不是入口"的方式。最初 `src/index.js` 里写的是 `import.meta.url === "file://" + process.argv[1]`，本意是模仿 CommonJS 的 `require.main === module`。在 Windows 上这两边格式不一样：`import.meta.url` 是 `file:///D:/work/...`，`process.argv[1]` 是 `D:\work\...`，一个用正斜杠加协议头，一个用反斜杠，字符串永远不相等。结果是 `npm test` 能过，`npm start` 却只打印一行标题、不打印摘要，看起来像启动失败。

处理办法是用 `node:url` 的 `fileURLToPath()` 把 `import.meta.url` 转成普通路径，再和 `process.argv[1]` 比较：

```js
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log("AI environment demo started");
  console.log(JSON.stringify(getEnvironmentSummary(), null, 2));
}
```

改完在同一个终端窗口重新 `npm start`，摘要正常输出（图4）。这个问题我一开始以为是 Node 版本的问题，差点去改 `engines`，后来把两个值都打印出来对比才定位到是路径格式不一致。

第二个坑在复制仓库验证可复现性的时候。一开始用 `git clone --local . <临时目录>`，Git 会尝试在临时目录里给对象文件建硬链接，Windows 的临时目录不支持这个操作，克隆直接失败。换成 `git clone --no-local . <临时目录>` 之后，Git 走正常的复制流程，十几兆的对象很快就拷完了（图11）。代价是慢一点、占空间，但换目录验证本来就不该依赖原目录的文件。

第三个坑和 AI 工具本身有关。重装 Claude Code 之后，`claude` 命令突然找不到了，报"无法将 claude 项识别为 cmdlet"。去安装目录看，`node_modules\@anthropic-ai\claude-code` 明明在，但可执行入口只剩 `.claude-qy1pj1It` 这类临时文件名，`claude.cmd` 和 `claude.ps1` 没有生成出来，相当于包装上了却没链接好。重新执行一次 `npm install -g @anthropic-ai/claude-code@latest` 之后入口恢复，`claude --version` 输出 2.1.331，问题解决。

顺带记一个同类的：早先装 Codex CLI 时，主包装好了，但启动时报 `Missing optional dependency @openai/codex-win32-x64`。原因是它把各平台的原生二进制拆成别名包发布，`npm i -g @openai/codex` 不会自动带上，得单独装 `@openai/codex-win32-x64@npm:@openai/codex@0.153.4-win32-x64` 才有可执行文件。这两个问题的共同点是：npm 全局安装成功不等于命令能用，装完一定要执行一次 `--version` 验证入口。

### 3.4 Git 与 GitHub

仓库在 `https://github.com/yet-yet/ai-env-experiment`，默认分支 `main`，仓库是公开的，许可证用的是 MIT，写在 `ai-env-demo/LICENSE` 里。第一次提交前的命令是这几条：

```powershell
git init -b main
git add ai-env-demo
git commit -m "chore: add reproducible AI environment demo"
git remote add origin https://github.com/yet-yet/ai-env-experiment.git
git push -u origin main
```

首个提交是 `c4fe936`，提交信息 `chore: add reproducible AI environment demo`，时间 2026-09-13 21:04；紧接着第二次提交 `42d2f5a`，信息是 `docs: record environment acceptance result`，只改了 README，加了 4 行验收结果（图5）。用 `git show --stat` 看第二次提交，改动就是 `ai-env-demo/README.md | 4 ++++`，一行不多一行不少，这正好说明 Git 记的是文件内容的差异，而不是整份文件重存。后面为了让报告和复现证据也进仓库，又提交了 `fecbb3e`（补完实验报告）和 `3bcddbd`（补新目录复现证据）。

![图5 本地提交历史](素材/E1-图5-本地提交历史.png)

**图5 这条项目的提交历史和第二次提交的改动**

GitHub 上的仓库页面见图6，代码列表和提交记录见图7。这两张是 9 月 13 日推送完成后截的，所以页面上显示的提交数比现在少：这个仓库后来还放了实验 2 到实验 7 的文档和代码，现在一共 29 个提交。仓库建好之后我没有再改过远程地址和分支，`origin` 一直指向同一个地址。

![图6 GitHub 仓库页面](素材/E1-图6-GitHub仓库创建截图.png)

**图6 GitHub 仓库创建完成后的页面**

![图7 GitHub 仓库内容](素材/E1-图7-GitHub仓库内容截图.png)

**图7 推送完成后仓库里的文件和提交记录**

分支和提交规范是照着课程要求简化定下来的：日常改动直接提交到 `main`，但提交信息统一用 `feat:`、`fix:`、`docs:`、`chore:` 开头，写清改了什么；涉及多个实验的大改动用一次单独提交，不把不同实验的改动混在一起。这样以后回头看提交历史，能一眼分出哪次是加功能、哪次只是补文档。

### 3.5 AI 工具安装与接入

按课程要求配了两种：一个是在本机跑 DeepSeek 模型的那套开发环境（DeepSeek Harness），另一个是 Claude Code。选这两个的理由很实际，前者的模型和对话窗口都是现成的，日常写代码时直接在一个窗口里问；后者是命令行工具，适合塞进脚本和批量任务。

DeepSeek Harness 不是用 npm 装的，它是本机装的桌面程序加一个本地网页界面，装在默认位置，启动后窗口标题就是"DeepSeek Harness"（图8）。它不自带模型密钥，模型调用由环境自己托管，所以项目里不需要配任何 `OPENAI_API_KEY` 之类的东西。

Claude Code 是 npm 全局安装的，`@anthropic-ai/claude-code` 当前版本 2.1.331，命令行入口是 `claude`，认证信息放在用户目录的 `~/.claude/settings.json` 里，用 `ANTHROPIC_BASE_URL` 和 `ANTHROPIC_AUTH_TOKEN` 两个变量指向一个 OpenAI 兼容的中转服务。这个文件在用户目录，不在仓库里，所以不会跟着代码提交出去。项目目录里的任何文件都可以公开，密钥只存在于本机用户配置，这条后面 3.6 还会再验一次。

![图8 DeepSeek Harness 的运行窗口](素材/E1-图8-DeepSeekHarness运行.png)

**图8 DeepSeek Harness 的运行窗口，模型调用和代码编辑都在这个窗口里完成**

接入验证用的是同一个任务，两种工具输入完全一样，任务和结果都记在 `AI协作记录.md` 里：给出 `ai-env-demo` 的九个文件，要求用三点说明每部分作用，并给一句 README 改进建议，不允许执行命令、不允许改文件。

DeepSeek Harness 这边是在当前会话里直接提问的。它把九个文件按"元数据与依赖锁定、源码与测试、脚本与配置"分成三组讲：`package.json` 负责名称、`type: module` 和 `engines` 约束，`package-lock.json` 锁住依赖树；`src/index.js` 是入口并导出环境摘要，`src/index.test.js` 用 `node:test` 验证字段类型；`scripts/env-check.js`、`.env.example`、`.gitignore`、`LICENSE`、`README.md` 分别管环境检查、密钥模板、忽略规则、许可证和使用说明。它建议在 README 里补一段"为什么这个项目没有第三方依赖"，理由是这直接解释了 `npm install` 为什么只要半秒。

Claude Code 的入口是 `claude -p "<问题>" --output-format json`。它同样按职责分组，额外指出了 `type: module` 和 `engines` 的版本约束，还注意到环境检查脚本只打印密钥长度、不打印内容。这次调用输入 17,725 tokens，输出 753 tokens，接口耗时 53.1 秒，按返回字段折算成本约 0.0924 美元。

两边的建议我都只采纳了一部分。README 补"没有第三方依赖"这条有用，采纳了，现在 README 里有一句说明项目不依赖第三方运行时包；Claude 建议再加一节架构说明，我觉得九个文件已经列在 README 里，再加一节反而啰嗦，没采纳。两边都没有改文件，最终内容是人工写入的，写完跑 `npm test` 和 `npm start` 确认没坏（图9）。

![图9 项目在当前环境下的测试与启动结果](素材/E1-图9-项目在当前环境运行.png)

**图9 在当前环境里重新跑一遍测试和启动，结果与 9 月 13 日一致**

后来实际开发主要用 DeepSeek Harness，原因是提问、看文件、改文件在同一个窗口里，不用来回切命令行；Claude Code 作为备用，适合把"读一遍项目、给个结论"这种活塞进脚本里批量跑，`--output-format json` 的输出也方便我用程序处理。

### 3.6 密钥管理与最小调用

两种工具都先做了一次最小调用确认接口是通的。Claude Code 用 `claude -p "只回答四个字：接口可用" --output-format json`，返回"接口可用"，耗时 13.8 秒；DeepSeek Harness 是直接提问，正常返回。两次都是纯文本请求，返回里除了正文还有 token 用量字段，正好用来核对费用。

密钥管理分三层。第一层是模板：仓库里只放 `.env.example`，四个变量名 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`DEEPSEEK_API_KEY`、`DASHSCOPE_API_KEY` 后面都是空的，谁拿到仓库也拿不到密钥。第二层是忽略规则：`.gitignore` 里写了 `.env` 和 `.env.*`，但用 `!.env.example` 把模板文件单独放出来，所以真正的 `.env` 进不了版本库（图10）。第三层是输出脱敏：`scripts/env-check.js` 只打印"未设置"或者"已设置，N 个字符"，不会把密钥内容打到终端，截图也不会漏。

![图10 密钥文件忽略规则](素材/E1-图10-密钥文件忽略规则.png)

**图10 忽略规则生效和密钥模板里的变量名**

图10 里 `git check-ignore -v --no-index` 的输出是 `ai-env-demo/.gitignore:4:.env`，说明 `.env` 确实被第 4 行的规则挡住了；`--no-index` 是为了在文件还不存在时也能查规则。

这一节有两项没做完。一是免费额度和余额提醒：我用的是第三方中转，控制台里没找到余额提醒的设置项，也没绑定邮箱通知，只能靠每次调用后看返回的用量自己记。二是本地模型：Ollama 没装，也没有下载模型，所以"没有额度时用本地模型"这条备用方案目前是空的。这两项都写进了 4.3 节。

### 3.7 环境验收与复现

验收按 2.6 的六项逐条对：项目可启动，通过，`npm start` 正常打印摘要；Git 可提交，通过，本地已有多次提交；GitHub 可推送，通过，9 月 13 日推送成功；两种 AI 工具可响应，通过，DeepSeek Harness 和 Claude Code 都在这台机器上真正跑过同题任务；模型 API 可调用，通过，Claude Code 走中转返回了结果，返回字段里有 token 用量和成本；AI 协作记录可查看，通过，`AI协作记录.md` 在仓库根目录；仓库里没有明文密钥，通过，`.env` 被忽略，代码和文档里只有变量名。

最后一项是换目录复现。做法是先把仓库克隆到临时目录，再进到 `ai-env-demo` 里装依赖、跑测试，全程不看原目录（图11）。克隆用的是 `--no-local`，原因见 3.3。临时目录里 `npm ci` 只用了半秒多，`npm test` 同样通过 1 个用例。

![图11 新目录复现](素材/E1-图11-新目录复现.png)

**图11 在新目录重新克隆后安装依赖并跑测试**

这里我用的是 `npm ci` 而不是 `npm install`。`npm ci` 严格按 `package-lock.json` 安装，lock 和 `package.json` 对不上会直接报错，适合验证"别人拿到仓库能不能装出一模一样的环境"；`npm install` 会顺带更新 lock，日常开发用。因为项目没有第三方依赖，这一步看不出差别，但换成有依赖的项目，两者的区别就出来了。README 里写的复现步骤是 `npm install`、`npm run env:check`、`npm test`、`npm start` 四条，照着做能跑通。

## 4. 实验小结

### 4.1 完成了什么

这台机器上的开发环境现在是可用的：Windows 11、VS Code、Node.js 24、npm 11、Git 2.54 都装好并互相认得，GitHub 上有一个公开仓库，里面有能跑的最小项目、测试、环境检查脚本、密钥模板、忽略规则、MIT 许可证和 README。DeepSeek Harness 和 Claude Code 两种 AI 工具都装好了，同题任务都实际跑过，认证信息放在用户目录，仓库里没有留下任何明文密钥。

项目本身很小，但它把"编辑器—运行时—包管理—版本控制—远程仓库—AI 工具"这条链路完整走了一遍。后面做安卓端的时候，编辑器、Git 和两个 AI 工具可以直接接着用，需要重新配的只有 Android SDK 和 Gradle。

### 4.2 遇到的问题

最花时间的是 ESM 下入口判断的问题。表面现象是 `npm test` 通过、`npm start` 只打印标题，很容易误判成启动脚本写错了。实际原因是 `import.meta.url` 和 `process.argv[1]` 的路径格式在 Windows 上不一致，用 `fileURLToPath()` 统一之后解决。这件事让我后面写脚本时养成一个习惯：涉及路径比较的地方先把两边的值打印出来看，不靠猜。

第二个问题是 `git clone --local` 在 Windows 临时目录建硬链接失败，换成 `--no-local` 解决。第三个是 `claude` 命令在重装后丢失入口，重新装一遍才恢复；同类的还有 Codex CLI 缺平台二进制包，得单独装别名包。第四个是截图相关的小问题：默认测试报告器输出的符号在缩小的截图里看不清，改用 TAP 输出。这几个都不算大问题，但都真实卡过一段时间。

### 4.3 还没做的

余额提醒和本地模型两项没完成。中转服务的控制台没有余额提醒入口，我打算每次调用后把 token 用量记在 `AI协作记录.md` 里，用人工方式代替提醒；本地模型还没装，如果后面中转服务不稳定，再装 Ollama 并下一个 7B 左右的模型做备用。

还有一项要等后面实验才能验证：这个环境只证明了 Node 项目能跑，安卓工程能不能在同一套工具下顺利构建，要到实验 4 才见分晓。如果 Gradle 下载和 SDK 版本那边再出问题，我会把处理过程补到那份报告里。