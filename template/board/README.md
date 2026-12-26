# board/ — the daily status page / 每日看板

One file per project: `board/<project-name>.md`. This is the human-friendly
surface — open it every morning, see where every project stands, write a
new instruction, and any agent that opens the project later picks it up.
一个项目一个文件。这是给人看的台面——每天早上打开，看每个项目到哪了，写新指令，哪个 agent 后面打开都能接着走。

It sits **on top of**, not instead of, the ledger (`memory/`) and handoffs
(`handoff/`): the ledger stays cross-project long-term memory; handoffs stay
the single-piece-of-work baton with a full history log. `board` is just the
per-project "what/next/your words/output" pointer that changes daily.
它是加在账本和交接单**之上**的一层，不是替代：账本管跨项目长期记忆，交接单管单件事的完整历史。`board` 只管每个项目"现在/下一步/你的话/本轮产出"这组每天都在变的指针。

## Four sections, fixed shape

```markdown
# <project name>

- dpath: <where this project's files live on disk, if any>
- updated: <timestamp>
- updated-by: <tool>

## Where things stand
(agent writes — overwritten each close, a pointer not a log)

## Next
(agent writes; owner can edit this line directly too)

## Owner's word
(OWNER ONLY. Agents never write, edit, delete, or "clean up" this
section — under any circumstance. Write anything here: a new instruction,
a prompt, a change of direction. Prefix your own lines with a date.)

## This session's output
(agent appends a link per session — a pointer to a file, not inline prose)
```

## Commands

```text
chairbook board list                                       every project, one line each
chairbook board init --project "<name>" [--dpath "<path>"] scaffold a new project page
chairbook board open --project "<name>"                     read before starting work — prints a
                                                              snapshot mtime for conflict detection
chairbook board close --project "<name>" --by <tool>
  [--now "…"] [--next "…"] [--link "[[file]]"] [--expect <mtime>]
                                                              write back at the end of a session
```

## Why overwrite is correct here

"Where things stand" and "Next" are **current-state pointers**, not a log —
unlike the ledger or a handoff's log, they do not need history. The one
real race is two agents opening the same project the same day. `board open`
prints the file's mtime; pass it back as `board close --expect <mtime>`,
and if the file changed since, `close` refuses to overwrite — it appends a
conflict note under "This session's output" instead, and exits non-zero so
the caller notices.
"现在到哪了"和"下一步"是**当前状态指针**，不是日志——跟账本、交接单的日志不同，它们不需要历史。真正的竞争只有一种：同一天有人（老板或另一个 agent）也动了同一个项目。`board open` 打印文件的 mtime，传回 `board close --expect <mtime>`；如果文件在这之间被改过，`close` 不会覆盖，而是在"本轮产出"下追加一条冲突记录，并以非零退出码提醒调用方。

## Log compaction — "This session's output" does not grow forever

"This session's output" is append-only, so without a cap it would eventually
dominate the context an agent loads on every `board open`/`board close`. Each
`board close` keeps only the most recent 20 entries inline; older ones are
moved **verbatim** (nothing is deleted) to `board/_archive/<project>.md`,
which no agent reads unless it explicitly needs project history. When the
board file says "(earlier entries archived — see board/_archive/...)", that
is where the rest of the log lives.
"本轮产出"是只追加的，不加限制的话迟早会在每次 `board open`/`board close` 时占满 agent 的上下文。每次 `board close` 只在正文保留最近 20 条，更早的记录**原文不改**地搬进 `board/_archive/<project>.md`（不会被删除），agent 默认不会读它，除非确实需要查项目历史。看板文件里出现"(earlier entries archived — see board/_archive/...)"时，更早的记录就在那个归档文件里。
