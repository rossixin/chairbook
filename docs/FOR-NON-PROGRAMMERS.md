# 不懂命令行，也能让几个 AI 接力干活：Chairbook 人类使用指南

> **English summary (for non-programmers):** chairbook keeps your project status, half-finished tasks and long-term preferences in one ordinary folder of plain Markdown files. You never have to let an AI write directly into its long-term memory: it proposes, you approve. If you only use browser or desktop chat apps without a terminal, you can still share progress by uploading `CARD.md` plus a task handoff file (or pasting their text) and pasting a short prompt — a ready-to-use starter prompt is below. In this guide, the full step-by-step walkthrough is in Chinese; English command reference is in the [README](../README.md).

---

## 一、先说人话：这套东西到底帮你干什么？

想象你请了好几个兼职助理：一个擅长写方案（比如 Claude），一个中文接地气（比如豆包），一个便宜量大（比如 Kimi 或 DeepSeek），还有一个会写代码（比如 Claude Code 或 Cursor）。

**他们最大的毛病是：互相不认识，而且记性很短。**
- 上午跟 A 聊了一个小时的背景，下午换 B，你得从头再讲一遍；
- 你明明说过「不要写花里胡哨的排比句」，三天后它又犯了；
- 做到一半的活停在某个聊天窗口里，过了几天你自己都忘了聊到哪。

Chairbook 做的事非常简单：**在你电脑上建一个普通文件夹，让这些 AI 都看同一本「工作手册」。** 手册里只有普通的 `.md` 文本文件，你用记事本就能打开。

### 这本手册里有 4 样东西（用办公桌比喻秒懂）

| 文件/文件夹 | 办公桌比喻 | 你实际用来干什么 |
|---|---|---|
| `CARD.md`（开工卡） | **放在桌角的一张「前情提要便签」** | 新 AI 来接班，先读这 500 字左右，立刻知道在干啥、做到哪、下一步、哪些事你拍板不做了。 |
| `handoff/`（交接单） | **接力棒＋任务卡** | 一件事没干完要换 AI 时，把目标、下一步、卡点、验收标准写在这张卡上。认领有保护期，防止两个 AI 抢同一个活。 |
| `board/`（项目看板） | **每个项目一张进度白板** | 一个项目一个文件。写「现在到哪」「下一步」「成果文件链接」，还有 **`Owner's word` 老板专属栏**——你写在这里的话，工具不会覆盖。 |
| `memory/ledger.md`＋`proposals/`（账本和提案单） | **正式档案本＋一叠便利贴** | AI 想记经验只能写「便利贴」（提案单）递给你。你点头批准（在清单里打勾或终端按 y），它才会誊进「正式档案本」。 |

---

## 二、不想敲命令？三条路任选（按你的习惯选一条就行）

### 路线 A（最省心，推荐给 90% 的人）：让「会干活的 AI」帮你搭好

你只需要做一件事：先在自己电脑上装好 **Node.js 18 以上版本**（去 [nodejs.org](https://nodejs.org) 下载 LTS 版，一路点下一步即可；git 一般装 Claude Code 等工具时已经有了，没有的话让 AI 提醒你装）。

然后，打开你常用的**能操作电脑/终端的 AI**（比如 Claude Code、Codex、Kiro、Qoder、WorkBuddy，或豆包办公里能执行命令的助手），把下面这段话**原封不动复制发给它**：

```text
请帮我安装并初始化一个开源工具 chairbook（仓库地址：https://github.com/rossixin/chairbook），它是一个放在本地文件夹里的 Markdown 记忆与交接手册，不需要服务器和数据库。请按下面的步骤帮我操作，遇到报错先停下来告诉我，不要擅自改系统其他配置：
1. 在我指定的目录（如果你不确定放哪，先问我）执行 git clone https://github.com/rossixin/chairbook.git，进入目录后用 npm link 把 chairbook 命令装好（如果不方便全局安装，就直接用 node <仓库路径>/bin/chairbook.mjs 调用）。
2. 为我的工作手册建一个独立文件夹并初始化：chairbook init my-workspace --owner "我的称呼"（文件夹名用英文，owner 可以问我想怎么称呼）。
3. 进入该文件夹运行 chairbook start --write，确认生成了 CARD.md。
4. 告诉我在后续对话里我应该怎么让你遵守里面的 AGENTS.md 规则：开工先跑 chairbook start，收工把值得记的结论用 chairbook propose 提提案，不要直接改 memory/ledger.md，也不要碰 board/ 里的 Owner's word 区块。
5. 最后用人话向我演示一次：怎么把一个没做完的小任务写成一张交接单（chairbook handoff new），以及我怎么在电脑上查看和批准提案。
```

搭好之后，**以后你日常只需要对 AI 说三句人话**：

- **开工时**：「先读一下 `<你的工作手册路径>` 里的 `CARD.md`（或跑一下 `chairbook start`），接着上次的活干。」
- **换 AI 前**：「这个活先干到这，帮我写一张交接单，写清楚目标、下一步和还差什么，放到交接目录里。」
- **收工想留经验时**：「今天有什么值得长期记住的规矩或教训？提提案给我看看，我批准了再记。」

### 路线 B：纯网页 / 桌面聊天框（AI 完全碰不到你电脑文件）

比如你在公司电脑上用网页版 ChatGPT、Claude.ai 或豆包网页版，没法让它跑命令。**照样能用，只是靠「传文件/粘贴文本」接力：**

1. 先用路线 A 在家里的电脑（或让会敲命令的 AI）建好工作手册，同步到你能用的位置。
2. 当你要开一个新对话接着干活时，把这两样东西**上传或粘贴**进对话框：
   - `CARD.md` 的全部文字（很短，约 500 字）；
   - 当前那件事在 `handoff/` 或 `board/` 里对应的那个 `.md` 文件内容。
3. 附上这段**「接手阅读指令」**（直接复制）：

```text
我现在把共享工作手册里的「开工卡」和当前任务「交接单/项目看板」内容发给你。请你先不要急着直接输出最终成果，按以下规则接手：
1. 用大白话向我复述一遍：这个项目的目标是什么、目前做到哪一步、卡在哪里、下一步最该做什么。请分别注明你是从哪一段内容里读到的，读不到的地方直接说「文件里没写」，不要自己编进度。
2. 特别检查并告诉我：文件里有哪些「决定不做的事」和我的专属要求（Owner's word / 红线），你接下来必须严格遵守。
3. 等我确认你的理解没错后，我们再开始干活。
4. 今天聊完我准备收工时，请你另外整理一份「建议加入长期记忆的清单」（最多 5 条，每条写清依据来自哪次对话或哪个文件）。注意：这些只是提案，未经我点头批准不算正式记忆。
```

4. 聊完拿到它给的「建议记忆清单」后，**不要直接信它说的「已经记住了」**——纯聊天窗口改不了你本地文件。把清单带回家，让本地会敲命令的 AI 帮你跑 `chairbook propose` 写提案，再由你本人审批。

### 路线 C：你本来就在用 Obsidian

Chairbook 的文件就是普通 Markdown，放在 Obsidian 库里完全没问题：

- 建议把工作手册建在库里的一个**子文件夹**（例如 `chairbook init ./ai-workspace`），不要直接拿 Obsidian 库根目录初始化，免得根目录多出几个规则文件显得乱。
- `board/` 里的每个项目文件就是你的**项目主页**：打开它就能看进度和成果链接。`Owner's word` 区域可以随便写你自己的话，也可以用 Obsidian 双链 `[[某个名词]]` 做术语链接——双链只会多 `[[ ]]` 几个字符，不会自动把目标笔记内容塞进 AI 上下文，只有 AI 主动点开那页才花 token。
- **收工审批提案不用开终端输一堆字**：让 AI 跑一句 `chairbook review --export`，会在 `proposals/` 里生成一个 `checklist-日期.md`。你在 Obsidian 里打开它，把想批准的条目改成 `- [x]`（想拒绝改成 `- [n]`，不改保持 `- [ ]` 就跳过），回到电脑让 AI 跑 `chairbook review --apply <那个文件路径>` 就正式生效并留回执了。
- **两条避坑提醒**：
  1. 看板和交接单里的英文小标题（如 `Where things stand`、`Next`、`Owner's word`、`This session's output`）**不要改名**，程序靠它们识别段落。
  2. 关掉或避开会「自动整理/重写 Markdown 元数据」的 Obsidian 插件去碰 `board/`、`handoff/` 文件夹。

---

## 三、用大白话理解三条安全底线（防止 AI 把你的笔记搞乱）

1. **「便利贴」和「正式档案」分开**：
   AI 经常会有「我觉得你应该喜欢这样」的猜测。在 Chairbook 里，它写的偏好会标明是「你亲口说的（`owner-said`）」还是「AI 猜的（`agent-inferred`）」。AI 猜的覆盖不了你原话，没你批准也进不了长期记忆。
2. **没出处不写，像密码的东西自动拦截**：
   每条提案和记忆都必须写清楚来源（哪次对话、哪个文件），程序遇到 `sk-...`、`ghp_...` 这类像 API Key 的字符串会直接拒写，保护你的密钥不被误存。
3. **接力棒有「认领牌」**：
   一个 AI 刚认领了交接单（默认 2 小时内），另一个 AI 跑来抢会收到拒绝提示，必须你或它确认前一个已经停了并加 `--force` 才能接。这样不会两个 AI 同时改同一堆进度记录。

---

## 四、诚实告诉你：现在有什么、还没有什么（2026-12 现状）

我们不希望不懂技术的朋友满怀期待进来，结果发现货不对板，所以把话说透：

- **现在已经是好用的**：本地 Markdown 文件底座、开工卡、项目看板（含 `Owner's word` 保护）、交接单认领与并发检查、提案审批与回执、密钥拦截、命令行端到端自动测试（`npm test`）。跟任何「能读文件或敲命令」的 AI 都能配合，不挑工具品牌，也不强制装插件。
- **现在还不是的**：它**还不是一个点鼠标就完事的桌面图形软件（GUI）**，日常自动化主要依赖「让 AI 帮你跑命令」或「你在 Obsidian 里打勾」。开箱即用的图形总控界面（驾驶舱）还在演进路线上。
- **正在补齐的非技术体验（欢迎去投票或认领开发）**：
  - [#8 非程序员工作流征集](https://github.com/rossixin/chairbook/issues/8)：聊聊你最真实的痛点；
  - [#9 网页聊天专用复制提示词模板](https://github.com/rossixin/chairbook/issues/9)（`good first issue`）；
  - [#10 大白话术语表](https://github.com/rossixin/chairbook/issues/10)（`good first issue`）；
  - [#11 Obsidian 详细指南](https://github.com/rossixin/chairbook/issues/11)（`good first issue`）；
  - [#12 非代码文件防抢改提醒](https://github.com/rossixin/chairbook/issues/12)：两个 AI 同时认领涉及同一文件的任务时提前提醒；
  - [#13 「等我来拍板」一页汇总](https://github.com/rossixin/chairbook/issues/13)：把待批提案、被卡住的交接单和新成果集中在一页纸里，不用挨个命令查。

---

## 五、常见问题（FAQ）

**Q1：我的隐私会被传到作者的服务器吗？**
不会。Chairbook 代码只读写你指定文件夹里的本地文件，没有任何上传接口，也不需要注册账号。只有你主动用 Syncthing 或网盘同步时，文件才会按你自己的设置同步到你的其他设备。

**Q2：用手机能看进度、批提案吗？**
能看、能打勾。把工作手册文件夹用 Syncthing 同步到手机，用手机上的 Obsidian 或任意 Markdown 查看器打开 `CARD.md`、`board/` 或导出的提案清单就能看和打勾；最后让电脑上的 AI 跑一句 `review --apply` 生效即可。

**Q3：用它要不要额外花 AI 模型的 API 钱？**
核心功能**一分钱模型费都不用**——它本身不调用大模型，纯本地脚本跑命令。只有「语义相似度查重/检索」是可选增强，需要本地跑 Ollama（也是跑在你自己电脑上、不走云端 API），不开 Ollama 时会自动退回普通关键词检索，完全不影响主流程。
