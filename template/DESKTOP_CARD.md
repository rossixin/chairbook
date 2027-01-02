# 桌面交接卡 · Desktop relay card

> 一页纸，给**不能敲命令、但能读写本地文件**的桌面 AI 看。换任何品牌的桌面 App（Claude、ChatGPT、豆包、Kimi、Cursor、Obsidian 里的 AI…）都照这张卡接力。
> 能敲命令的 Agent 直接读 `AGENTS.md` 并运行 `chairbook start`，不必看这张卡。

- **工作区**：`{{WORKSPACE}}`
- **老板称呼**：{{OWNER}}
- **信条**：AI 提议，人拍板（Agents propose, the chair decides）。

## 三句话看懂这里有什么

1. 这是一个普通文件夹，里面全是 Markdown 文件——不用装任何软件，读文件、改文件就是接力。
2. 四样东西：`board/` 每个项目一页进度（现在到哪 / 下一步 / Owner's word / 本轮成果链接）；`handoff/` 做到一半的事（交接单）；`proposals/` 待老板审批的提议；`memory/ledger.md` 正式长期账本（只读，不许手改）。
3. 你的任务只有两个动作：**开工先读**，**收工写回**。

## 红线（任何情况下都不许碰）

- **绝不写、改、删 `board/*.md` 里的 `Owner's word` 区块**——那是老板专属留言栏，只读。
- **绝不手改 `memory/ledger.md`**——想留下经验，只在 `proposals/` 写新的提案单。
- 不删除任何文件；不覆盖别人的成果文件（新成果写新文件）；不把 API Key、密码、token 写进任何文件。
- 看板与交接单里英文小标题（`## Where things stand`、`## Next`、`## Owner's word`、`## This session's output`、`## Done`、`## Todo`、`## Log`）不要改名。

## 开工口令（复制整段，贴给任意桌面 Agent）

```text
请先读 `{{WORKSPACE}}\DESKTOP_CARD.md`，再读同一文件夹的 `CARD.md`；如果我要接着某个项目或某件事，再读 `board\<项目名>.md` 或 `handoff\<交接单>.md`（没指明就先问我，不要猜）。
读完先不要改任何文件，用大白话回答我五件事，并注明每条是从哪个文件读到的（读不到就写「文件里没写」，不要编）：
1. 现在在做什么；2. 做到哪一步；3. 卡在哪 / 有什么等我拍板；4. 下一步最该做什么、由谁做；5. 哪些事已经明确决定不做。
再列出你看到的红线（尤其 Owner's word 和不许碰的文件）。如果读的是交接单，请说明交接单的 next 是什么、你会先做哪一步。等我确认后再开始干活。
```

## 收工口令（复制整段，贴给桌面 Agent）

```text
这一轮先做到这，按桌面交接卡收工（只用读写文件，不用敲命令）：
1. 把本轮成果写成新文件，放进对应的项目资料目录（不覆盖旧文件）；在回复里给出文件的完整路径。
2. 若你在做某个项目，打开 `board\<项目名>.md`：只在 `## This session's output` 末尾追加一行 `- YYYY-MM-DD HH:MM · <你的工具名> · <成果文件完整路径>`。除非我明确让你改，否则不要改 `## Where things stand` 和 `## Next`；`## Owner's word` 一个字都不许动。
3. 若你手上有交接单 `handoff\<文件>.md`：更新头部字段 `next:`（下一步一句话）、`blocker:`、`updated:`（时间）；在 `## Done` 里把做完的待办改成 `- [x] …`；在 `## Log` 末尾追加一行 `- YYYY-MM-DD HH:MM · <你的工具名> · <做了什么>`。旧日志和手写小节原样保留，不许删。
4. 若这一件事做完了：把头部 `status:` 改为 `done`，`next:` 写成 `done — <一句话结果>`。
5. 若有需要我拍板的事：把 `status:` 改为 `waiting`，并在头部加一行 `- ask: <一句带 A/B 选项的具体问题>`；然后停下来等我答复。
6. 若有值得长期留下的经验（最多 5 条，每条必须写出处）：在 `proposals\` 新建一个 `YYYY-MM-DD-<工具名>-<主题>.md`，每条一小节写 `kind: fact|lesson|preference`、`text:`、`source:`；这不是正式记忆，等我批准。绝不直接改 `memory/ledger.md`。
7. 最后用 3 句话汇报：改了哪些文件、结果文件在哪、还有什么等我拍板。
```

## 交接单格式（手改照这个，字段都在头部）

```markdown
# Handoff: <标题>

- id: H-YYYYMMDD-NN
- status: active | waiting | blocked | done | dropped
- owner: <最后接手的人/工具>
- updated: YYYY-MM-DD HH:MM +08:00
- goal: <一句话目标>
- next: <下一步先做什么>
- blocker: none | <卡在哪>
- files: <结果文件路径; …>
- accept: <怎样算完成>
- board: <所属项目名>            （可选）
- role: <建议岗位，不绑品牌>       （可选）
- ask: <要老板拍板的一句话问题>    （可选）
- parent: <上级交接单编号>         （可选，信封/子任务用）

## Done
- [x] …

## Todo
- [ ] …

## Log (append-only)
- YYYY-MM-DD HH:MM · <工具名> · <经过>
```

## 文件地图

| 路径 | 是什么 | 你能做的 |
|---|---|---|
| `CARD.md` | 全局开工卡（五问 + 进行中的交接单 + 待审提案） | 只读 |
| `DESKTOP_CARD.md` | 本卡 | 只读 |
| `board/<项目名>.md` | 项目看板 | 只读各栏；追加 `This session's output`；**绝不碰 Owner's word** |
| `handoff/<文件>.md` | 交接单 | 改头部字段、勾 Done/Todo、追加 Log |
| `proposals/<文件>.md` | 提案单（待老板审批） | 只新建；不修改旧单 |
| `memory/ledger.md` | 正式长期账本 | 只读；绝不手改 |
| `INBOX.md` | 「待我拍板」一页摘要（老板看） | 只读 |

## 常见问题

- **能跑命令的 Agent 怎么接？** 读 `AGENTS.md`，开工 `chairbook start` / `chairbook board open --project "<项目名>"`；收工 `chairbook handoff update` / `chairbook board close`。它和桌面 Agent 读写的是同一批文件，可以互相接力。
- **老板怎么一眼看有什么在等他？** 能跑命令就看 `chairbook waiting`（或 `chairbook waiting --write` 刷新 `INBOX.md`）；不能跑命令就直接打开 `INBOX.md`。
- **在 Obsidian 里用？** 把工作区当作普通笔记库即可；不要用会「自动整理 Markdown」的插件去动 `board/` 和 `handoff/` 的英文小标题。
- **两个 Agent 同时用？** 同一张交接单同一时间只让一个 Agent 改；一个项目同时只让一个 Agent 改 `Where/Next`。只追加成果链接不冲突。
