# chairbook — relay work across desktop AI apps on your own computer

**One folder of plain Markdown for handing work between different brands of desktop AI.** Switch from Claude to ChatGPT to Doubao, Kimi, Kiro, Cursor or a terminal agent without re-telling your story or losing where things stand. Project boards, handoffs and owner-approved memory all live in one local folder. No server, no database, zero dependencies.

> **Relay first.** AI A writes a handoff; AI B — even a desktop app that can't run a terminal — reads one page and continues. Memory and approvals sit underneath, there when you want them.
> **Agents propose, the chair decides.** AI 提议，你拍板。
> [中文说明](#中文) · [不懂命令行也能用 / For non-programmers](docs/FOR-NON-PROGRAMMERS.md) · [Roadmap](ROADMAP.md) · [Contribute](CONTRIBUTING.md)

---

<p align="center">
  <img src="docs/demo.svg" alt="chairbook start — a short briefing card answering five questions" width="900">
</p>

You use one AI for thinking, another because its quota ran out, another for code, and maybe a desktop app that can't touch a terminal. Every time you switch, you become the copy-paste messenger.

chairbook replaces the messenger with one ordinary folder of plain Markdown files on your own disk. No server, no database, no account, zero npm dependencies (Node 18+). **Any AI that can read or edit a file can join — including desktop apps that cannot run a CLI.**

### The relay in four steps

1. **AI A stops mid-work** → writes (or updates) a handoff: goal, next step, blocker, files, acceptance — plus formal header fields `board`, `role`, `ask` and optional `parent`.
2. **You switch to AI B — any brand, desktop or terminal** → paste one of the ready-made prompts in `DESKTOP_CARD.md` (a one-page card `init` generates for desktop apps that can't run commands), or let CLI agents run `chairbook start` / `chairbook board open --project "<name>"`.
3. **AI B writes back** → result file, handoff header + log line, board output link. A desktop app edits plain files; a CLI agent runs `chairbook handoff update` / `chairbook board close`.
4. **You stay in charge** → `chairbook waiting` (or open `INBOX.md`) prints a one-page, zero-model digest of everything waiting on you: pending proposals, parked board updates, blocked or asking handoffs, recent deliverables. `Owner's word` on every board is yours alone — agents never write it.

### What it does

1. **Relay unfinished work across brands of desktop AI, without a terminal.** Handoffs and boards are plain Markdown, so Claude, ChatGPT, Doubao, Kimi, Kiro, Cursor, Codex and local apps all read and write the same baton. Unlike git-worktree orchestrators, it needs no git and no CLI on the receiving side.
2. **Pick up where the last AI stopped.**
   `chairbook start` prints a short briefing card (~500 words) answering five questions: *what we're doing, how far we've got, where we're stuck, what's next, and what we decided NOT to do*. It also lists half-finished handoffs, pending proposals and recent lessons. Desktop apps read `CARD.md` + `DESKTOP_CARD.md`; nobody has to re-explain the story.
3. **Track every project on one page.**
   - **Project boards (`board/`)**: where it stands, the next step, links to deliverables, and an `Owner's word` section reserved for *you* (`board close` never rewrites it).
   - **A "waiting on me" digest**: one read-only page per glance — what needs your approval, what an agent parked, what is blocked, what just shipped.
4. **Keep results and lessons, and control what gets remembered.**
   - **Project boards (`board/`)**: one human-readable page per project showing where it stands, the next step, links to deliverables, and an `Owner's word` section reserved for *you* (`board close` never rewrites it).
   - **A long-term memory notebook (`memory/ledger.md`)**: facts, lessons and preferences are append-only. AIs cannot write to it directly. They hand you a proposal; you approve (`y/n` or a ticked Markdown checklist) and get a receipt. An AI's guess can never override something *you* actually said.
4. **Your files stay yours.**
   Everything is plain text you can open in Obsidian, VS Code, Notepad or any editor, and sync to a phone or second computer with Syncthing or your own drive. Nothing requires a cloud subscription.

```text
                    You — the chair (approve / steer / red lines)
                                    |
             One folder of plain Markdown on your own disk
       CARD.md · memory/ledger.md · handoff/ · board/ · proposals/
                                    |
        Any AI that can read a file (or run a command) can join in:
   Claude · ChatGPT · Doubao · Kimi · Kiro · Cursor · Codex · IDE & web AIs
```

---

## Try it in two minutes

**Prerequisite:** [Node.js 18+](https://nodejs.org).

```bash
npx chairbook init my-workspace --owner "Mira"
cd my-workspace
npx chairbook start --write    # generates CARD.md, your shareable start card
```

If you'd rather install it permanently, run `npm install -g chairbook` and use `chairbook` directly. The package is published on npm as [`chairbook`](https://www.npmjs.com/package/chairbook).

### Connect your desktop AIs (no terminal needed first)

- **Desktop apps that can read/edit local files but cannot run commands** (ChatGPT desktop, Claude desktop, Doubao, Kimi, Cursor chat, Obsidian-based workflows…):
  `chairbook init` writes **`DESKTOP_CARD.md` — a one-page relay card** with two copy-paste prompts:
  - **Start prompt (开工口令)**: points the app at the card, the start card, the board and the handoff, and asks it to restate the five questions and the red lines before touching any file.
  - **Stop prompt (收工口令)**: exact instructions for writing the result file, appending the board output link, updating handoff header fields and log, setting `ask` when a decision is needed, and filing proposals instead of editing the ledger.
  No CLI on that side: the app only reads and edits Markdown. It covers the same relay as the CLI path (issues [#9](https://github.com/rossixin/chairbook/issues/9), [#11](https://github.com/rossixin/chairbook/issues/11)).
- **Agents that can run commands** (Claude Code, Codex, Kiro CLI, etc.):
  `chairbook init` creates `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` pointing them at this workspace. At session start they run `chairbook start`; before ending a session they `propose` up to 5 items worth keeping (with a source) and update or close their handoff. Ready-made hook recipes are tracked in [#1](https://github.com/rossixin/chairbook/issues/1).
- **Plain web chats with no file access**: upload or paste `CARD.md` and the relevant files from `handoff/` or `board/`. We wrote a step-by-step guide with ready-to-copy prompts in [docs/FOR-NON-PROGRAMMERS.md](docs/FOR-NON-PROGRAMMERS.md).
- **Mix and match freely**: a desktop app can start a handoff and a CLI agent can finish it (or the reverse) — they read and write the same files.

## Example: a non-coding day

1. **Morning, Claude (web or desktop)** outlines a research report. You realize you also want a second opinion on structure. Before switching, Claude runs (or writes via proposal) a handoff: *Goal, outline so far, next section to draft, style rule "plain sentences, no buzzwords", and where the draft file lives.*
2. **Afternoon, Doubao or ChatGPT** picks up the handoff. It reads the brief instead of making you re-explain. It suggests two lessons for the long-term notebook (e.g., *"prefer plain sentences over buzzwords"*, marked as an agent inference or owner preference with origin).
3. **Evening, you (5 minutes, no coding needed)** run `chairbook review` (or open an exported Markdown checklist in Obsidian and mark `[x]` to approve, `[n]` to reject), then run `chairbook review --apply checklist.md`. Approved items get permanent IDs and a receipt file is saved next to the proposal. Rejected ones never touch your notebook.
4. **Next week, any new AI** opens `board/research-report.md` and immediately sees where the project stands, what's next, links to your finished drafts, and your personal notes in `Owner's word`.

## How it compares

Memory tools help AIs remember facts. Orchestrators run agents. chairbook is built around two questions that come up when you move between tools: "what was half-done and what's the next step?" and "who decided this should be remembered?"

| | chairbook | Mirabase | Basic Memory | OpenMemory (Mem0) | Orca / T3 Code |
|---|---|---|---|---|---|
| Joins with | **read a file** (MCP/hooks optional) | MCP / REST | MCP | MCP | their own app (CLI coding agents) |
| Works without git / for non-code work | **✅ yes** | ✅ | ✅ | ✅ | mainly code (git worktrees & diffs) |
| Storage | plain Markdown | versioned files + DB | Markdown + SQLite | DB | app state |
| Owner approves what is remembered | **✅ proposals → review → receipt** | ❌ | ❌ | ❌ | ❌ |
| Owner's words vs agent inferences | **✅ separate, inference can't override** | ❌ | ❌ | ❌ | ❌ |
| Work-in-progress handoff with lease | **✅ across tools** | partial (Claude Code handoff) | ❌ | ❌ | inside the app only |
| Every entry has a source | **required** | ✅ (version + sentence) | optional | ❌ | — |
| Semantic search | optional (local Ollama) | ✅ | ✅ | ✅ | — |

*Comparison from each project's public README as of 2026-12; corrections welcome via an issue.*

**What chairbook is not:** it is not a code version control system (use git for that), not a full chat-transcript archive (export chats with your favorite archive tool and feed proposals in), and not a parallel terminal/worktree launcher. Tools like Orca or T3 Code do that well; a chairbook handoff file works as the baton between them. It also isn't a graphical app yet. The current version is a file-and-CLI foundation, and friendlier human interfaces are on the roadmap (see [#13](https://github.com/rossixin/chairbook/issues/13)).

## Command cheat sheet (grouped by what you want to do)

| You want to… | Command |
|---|---|
| Create a shared workspace | `chairbook init [dir] --owner "Your Name"` (writes `DESKTOP_CARD.md` for desktop apps too) |
| See what is waiting on you | `chairbook waiting` (add `--write` to refresh `INBOX.md`, read-only, zero model calls) |
| Catch any AI up in 30 seconds | `chairbook start` (add `--write` to update `CARD.md`) |
| Search long-term memory | `chairbook recall <query> [--kind lesson]` |
| An AI suggests memories (≤5 at a time, source required) | `chairbook propose --tool claude-code --kind fact\|lesson\|preference --source "…" --body "…" [--origin owner-said\|agent-inferred]` |
| See what proposals are waiting | `chairbook review --list` |
| Approve interactively | `chairbook review` (answer `y` / `n`) |
| Approve in any Markdown editor (e.g. Obsidian) | `chairbook review --export` → edit `proposals/checklist-<date>.md` (`[x]` approve, `[n]` reject, `[ ]` later) → `chairbook review --apply <file>` |
| Owner writes directly (append-only, can supersede old IDs) | `chairbook add --kind … --source … --body "…" [--supersedes E-0001]` |
| Start a handoff baton | `chairbook handoff new --title "…" --goal "…" --next "…" [--by <tool>] [--todo "…"] [--files "…"] [--board "…"] [--role "…"] [--ask "…"] [--parent H-…]` |
| Claim / update / close a handoff | `chairbook handoff claim <id> --by <tool>` · `chairbook handoff update <id> --by <tool> --done "…" --next "…"` · `chairbook handoff close <id> --by <tool> --summary "…"` |
| Ask the owner to decide | `chairbook handoff update <id> --by <tool> --status waiting --ask "A or B?"` (answer clears it) |
| Track projects on one page each | `chairbook board init --project "…" [--dpath "…"]` · `chairbook board open --project "…"` · `chairbook board close --project "…" --by <tool> --now "…" --next "…" --link "…" [--expect <snapshot>]` |
| Health check the ledger | `chairbook check` |
| Use an existing memory system instead of the built-in ledger | `chairbook memory engine set external --home "<dir>"` · `chairbook memory engine show` · `chairbook memory doctor` (fails if two ledgers both hold entries) · `chairbook memory mapping` |
| Keep reusable know-how as an index over approved entries | `chairbook cards add --title "…" --ledger E-0001 --type 方法\|数据\|踩坑 --polarity 正面\|反面 --dpath "<project dir>" --source "<path>" --point "…"` · `chairbook cards list` · `chairbook cards search <query>` · `chairbook cards verify` (flags orphan cards) |
| Turn a failed project's retro into candidate lessons | `chairbook retro extract <retro.md> [--project "…"] [--propose --tool <name>]` (rule-based, every candidate carries file + line; 0 candidates is a valid answer) |
| Tick an exported checklist without opening an editor | `chairbook checklist tick <file> --item 1 --mark x` (`x` approve, `n` reject) |

A starter workspace is found by walking up from your current folder to a directory containing `.chairbook/`, or via the `CHAIRBOOK_HOME` environment variable. Run `npm test` from a cloned repo to see a simulated two-agent day end to end (in `examples/northwind` you can browse fictional sample boards, handoffs and proposals).

## Rules the tool enforces

- **No source → refused.** Entries and proposals without a source are rejected.
- **Secrets never land in the notebook.** Text matching API-key/token/password patterns (`sk-…`, `ghp_…`, `github_pat_…`, `Bearer …`, etc.) is refused (exit code 3) in proposals and handoff updates alike.
- **Proposals only.** Max 5 items per proposal. There is no code path in `propose` that writes the ledger; only `add` (owner) and `review` (owner approval) write it. Every review decision appends to a review log and writes a `.receipt.md` receipt file.
- **Your words outrank AI guesses.** Preferences record `origin` (`owner-said` or `agent-inferred`); an inference cannot silently become your explicit preference.
- **No silent overwrites during handover.** `handoff claim` refuses to let a second agent take over a handoff touched by someone else within the lease window (default 2 hours) unless given `--force`. Concurrent handoff updates check file modification times. `board close --expect <snapshot>` compares the *Where/Next content* since your snapshot: a link-only append by another agent is never a conflict, and a real conflict parks your update in `board/_pending/` (surfaced at the next `board open`, folded into the next close) instead of writing error notes into the board. Handoff logs auto-rotate older entries into `handoff/_archive/` so the active file stays one screen; hand-written extra sections are preserved.
- **Owner's section stays the owner's.** `board close` updates *Where things stand*, *Next* and the *This session's output* log, while keeping the `Owner's word` section intact.

## Status & roadmap

Version `0.2.1`, MIT licensed, zero dependencies. Extracted from a real personal multi-agent setup running across different desktop and CLI tools on Windows, then hardened with concurrent-write and secret checks.

- **Shipped in this line (relay first):**
  - conflict detection at the root — content-hash baseline for `Where/Next`, link-only appends never conflict, real conflicts parked in `board/_pending/` instead of error-note retry loops;
  - handoff slimming — log rotation to `handoff/_archive/`, hand-written extra sections preserved, closed handoffs keep the outcome;
  - formal header fields `board / role / ask / parent` instead of `meta:` strings in the log;
  - **desktop relay card (`DESKTOP_CARD.md`)** with copy-paste start/stop prompts for apps that cannot run a CLI;
  - **`chairbook waiting` / `INBOX.md`** — one-page read-only "waiting on me" digest, zero model calls.
- **Next up (v0.3):** hook recipes ([#1](https://github.com/rossixin/chairbook/issues/1)), automatic rule files on `init` ([#2](https://github.com/rossixin/chairbook/issues/2)), ledger volume rotation ([#3](https://github.com/rossixin/chairbook/issues/3)), read-only MCP ([#4](https://github.com/rossixin/chairbook/issues/4)), protecting overlapping non-code file scopes ([#12](https://github.com/rossixin/chairbook/issues/12)), switch-agent benchmark ([#5](https://github.com/rossixin/chairbook/issues/5)).
- **For non-programmers & everyday work:** the desktop relay card covers the onboarding prompts ([#9](https://github.com/rossixin/chairbook/issues/9)) and the Obsidian workflow guide ([#11](https://github.com/rossixin/chairbook/issues/11)); the "waiting on me" digest is [#13](https://github.com/rossixin/chairbook/issues/13).
- **Want to help or just tell us your story?**
  - Non-programmers: [share how you juggle AIs today (#8)](https://github.com/rossixin/chairbook/issues/8) or visit [Discussions](https://github.com/rossixin/chairbook/discussions).
  - New contributors: look for the [`good first issue`](https://github.com/rossixin/chairbook/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) label, e.g. [#9](https://github.com/rossixin/chairbook/issues/9), [#10](https://github.com/rossixin/chairbook/issues/10), [#11](https://github.com/rossixin/chairbook/issues/11). No contribution too small: docs, translations and real-world workflows count.

---

## 中文

### 一句话说明

**chairbook 是一套放在你自己电脑硬盘上、让不同桌面 AI 之间互相「接力」的共享笔记本。** 上午用 Claude 写方案，下午换豆包接着改，明天再开 ChatGPT 或终端里的编程 Agent 继续：项目看板、交接单和经你拍板的长期记忆都在同一个 Markdown 文件夹里，不用重新把背景讲一遍，AI 也不能把你的话偷偷换成它自己的猜测。

> 它的信条就一句话：**「AI 提议，人拍板」（agents propose, the chair decides）。**

### 为什么需要它

1. **换 AI 时不用把背景再讲一遍**
   换 AI 前让它写一张交接单，新 AI 开工前先读一张约 500 字的「开工卡」（`CARD.md`）。上面写着：现在在做什么、做到哪了、卡在哪、下一步做什么、之前明确决定不做什么。能跑命令的 AI 直接运行 `chairbook start`；只能在网页或聊天框里看文件的 AI，把这张卡发给它就行。
2. **做到一半的活，可以像接力棒一样交出去**
   交接单里写清目标、下一步、卡点、涉及的文件、验收标准和认领人，并保留操作日志。很多多 Agent 工具要建在 git 代码分支上；chairbook 不需要。你不用是程序员，文件夹也不用是 git 仓库，写报告、做市场调研、运营自媒体、整理学习笔记都能用。
3. **成果有地方放，记什么由你决定**
   - **项目看板（`board/`）**：一个项目一页纸，写清现在到哪、下一步做什么、成果链接。上面专门有一块 **`Owner's word`（你的专属留言栏）** 写你的想法和红线，AI 工具收工更新看板时不会覆盖这一块。
   - **长期记忆账本（`memory/ledger.md`）**：AI 不能直接往里写。它觉得哪条经验值得留，只能写一张「提案单」递给你；你用 `y/n` 或者在 Markdown 清单里打勾批准，批准后才会写进去，并自动留一张回执。AI 自己猜的偏好，永远覆盖不了你亲口说的原话。
4. **都是普通文件，不会被平台锁死**
   没有服务器、没有数据库、不要账号，文件全是普通 Markdown 文本。你可以用记事本、Obsidian、VS Code 打开，也可以用 Syncthing 或自己的网盘同步到手机和另一台电脑（同步配置参考：[Syncthing 三端同步指南](docs/SYNCTHING_SETUP.md)）。

### 快速上手（两分钟跑通）

准备：装好 [Node.js 18+](https://nodejs.org)。

```bash
npx chairbook init my-workspace --owner "你的名字"
cd my-workspace
npx chairbook start --write    # 生成开工卡 CARD.md
```

想装成常驻命令就跑 `npm install -g chairbook`，之后直接用 `chairbook`。包已发布在 npm：[chairbook](https://www.npmjs.com/package/chairbook)。

接入各种 AI：
- **不能敲命令的桌面 App（第一优先）**：`init` 会生成一页纸 **`DESKTOP_CARD.md`（桌面交接卡）**，里面有现成的「开工口令」和「收工口令」两段文字，复制贴给任意品牌桌面 AI 就能接力——它只需要会读写本地 Markdown 文件，不用会命令行（覆盖 [#9](https://github.com/rossixin/chairbook/issues/9)、[#11](https://github.com/rossixin/chairbook/issues/11) 场景）。
- **能跑命令的 Agent（Claude Code、Codex、Kiro CLI 等）**：初始化时会自动生成 `AGENTS.md`、`CLAUDE.md`、`GEMINI.md`，里面告诉 AI 怎么开工读卡、收工提提案、更新交接单和看板。和桌面 App 读写的是同一批文件，两边可以互相接力（各工具自动注入 hook 的方案见 [#1](https://github.com/rossixin/chairbook/issues/1)）。
- **纯网页聊天 AI（ChatGPT 网页版、Claude 网页版、豆包等）**：如果它能读你本地文件，让它读 `DESKTOP_CARD.md` / `AGENTS.md` / `CARD.md`；如果完全读不到本地文件，上传或粘贴 `CARD.md` 和相关交接单就能接力。我们专门写了一篇大白话指南，里面有现成的复制粘贴提示词模板：

👉 **[《不懂命令行也能用：Chairbook 人类使用指南》](docs/FOR-NON-PROGRAMMERS.md)**

**老板一眼看有什么在等自己**：能跑命令就运行 `chairbook waiting`（只读、零模型调用：待审提案 + 停放更新 + 阻塞/带 ask 的交接单 + 新成果），或 `chairbook waiting --write` 刷新出 `INBOX.md`；不能跑命令就直接打开 `INBOX.md`（[#13](https://github.com/rossixin/chairbook/issues/13)）。

### 三条硬规矩（代码里真的会拦）

- **没出处不准记；像密钥的字符串直接拒写**（防止 API Key、密码混进长期笔记）。
- **AI 只能提议，不能直接写正式账本**：一次最多提 5 条；审批时 `[x]` 批准、`[n]` 拒绝、`[ ]` 暂不处理，每次审批都会留回执文件。
- **你的原话优先于 AI 猜测**：偏好会区分「你亲口说的（`owner-said`）」和「AI 推断的（`agent-inferred`）」；交接单有 2 小时认领保护期和并发修改检测，避免两个 AI 同时抢同一个活、互相覆盖进度。

### 当前状态与想请你帮忙的地方

当前版本 `0.2.1`，MIT 开源协议，零外部依赖。现在它还是一套轻量的本地文件夹加命令行工具，还不是开箱即用的图形界面软件。不过，「换任何品牌的桌面 AI 都能接力」是它的第一卖点，`DESKTOP_CARD.md` 和 `INBOX.md` 让不懂命令行的人也能全程只用复制粘贴。

- **如果你是非技术用户**：欢迎在这个帖子里讲讲你平时怎么在几个 AI 之间来回接力，完全不用贴代码，中文英文都行：👉 **[讲讲你的使用场景 (#8)](https://github.com/rossixin/chairbook/issues/8)**，或者去 [Discussions](https://github.com/rossixin/chairbook/discussions) 随便聊。
- **如果你想贡献开源（哪怕完全不会写代码）**：帮忙写大白话术语表、Obsidian 使用指南、聊天提示词模板都非常欢迎。可以从 [`good first issue`](https://github.com/rossixin/chairbook/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) 标签里的任务开始（比如 [#9](https://github.com/rossixin/chairbook/issues/9)、[#10](https://github.com/rossixin/chairbook/issues/10)、[#11](https://github.com/rossixin/chairbook/issues/11)），详见 [贡献指南](CONTRIBUTING.md)。
