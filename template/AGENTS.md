# AGENTS.md — read this first / 先读这个

You are joining a **chairbook** workspace. Memory, lessons and work-in-progress live in plain files here, so any agent — any vendor, any model — can pick up where the last one stopped.
这是一个 **chairbook** 工作区：记忆、教训、做到一半的事都在这里的普通文件里，换哪家 Agent、哪个模型都能接着干。

## Start / 开工

0. Can't run commands (desktop chat app that can only read/edit files)? Read `DESKTOP_CARD.md` — one page with ready-to-copy start/stop prompts. / 不能跑命令的桌面 App？读 `DESKTOP_CARD.md`（一页纸，含可复制的开工/收工口令）。
1. Read `CARD.md` (or run `chairbook start` if you can run commands). It answers the five questions, lists work in progress, pending proposals and recent lessons.
   读 `CARD.md`（能跑命令就 `chairbook start`）：五问、做到一半的事、待审提案、最近教训。
2. **Working on a named project?** `chairbook board open --project "<name>"` first — it prints where that project stands, its next step, and the owner's own notes (prefixed with a date). Never guess which project you are in; if the owner didn't name one, ask, or `chairbook board list` to see what exists.
   **要推进一个具名项目？** 先跑 `chairbook board open --project "<项目名>"`——打印该项目现在到哪、下一步、以及老板自己写的话（带日期）。不要猜自己在哪个项目；老板没说就先问，或 `chairbook board list` 看现有项目。
3. If you take over a handoff: `chairbook handoff claim <id> --by <you>`.
   接手交接单：`chairbook handoff claim <编号> --by <你>`。

You are ready when you can say: what we are doing, how far along, where we are stuck, what's next, what we decided not to do — **and the next step of the work in progress**.
能说出五问、并说出做到一半的事下一步是什么，就可以开工。

## Stop / 收工

1. Work in progress → `chairbook handoff update <id> --by <you> --done "…" --next "…"` (new work: `handoff new`; finished: `handoff close`). Can't run commands? Edit `handoff/*.md` by hand following `handoff/README.md`.
2. **Working on a board project?** `chairbook board close --project "<name>" --by <you> --now "…" --next "…" --link "[[result file]]"` — this overwrites "where things stand"/"next" (they are current-state, not history) and appends a link to this session's output. Pass `--expect <snapshot>` from `board open`: a link-only append by another agent never conflicts; if Where/Next really changed, your update is parked in `board/_pending/` and shown at the next `board open` — fold it into your close, never overwrite blindly.
   **在推进看板项目？** 用上面的 `board close` 回写"现在到哪了/下一步"，并追加本轮成果链接。带上 `board open` 给的 `--expect <snapshot>`：别人只追加成果链接不算冲突；若进展栏真的变了，你的更新会停放在 `board/_pending/` 并在下次 `board open` 置顶显示——把它合并进你的收工总结，不要盲目覆盖。
3. Worth keeping (≤5 items, each with a source) → `chairbook propose --tool <you> --kind fact|lesson|preference --source "…" --body "…"`. Proposals only; **the owner approves** (`chairbook review`).

## Never / 不要

- Edit `memory/ledger.md` by hand — it is append-only; corrections are new entries with `--supersedes`.
- **Write, edit, delete, or "clean up" a board project's "Owner's word" section — ever.** It is the owner's only, under any circumstance. Read it; never touch it.
  **绝不写、改、删或"整理"看板项目的"Owner's word"（老板专属）区块。** 只读，任何情况下都不碰。
- Delete files (archive instead), run git on the owner's behalf, or write secrets anywhere.
- Treat an agent inference as something the owner said.
