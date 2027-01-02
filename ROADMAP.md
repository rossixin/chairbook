# Roadmap

Tracked as issues; this file is the one-page view. Each item links to its GitHub issue for discussion and claiming.

**Lead position: relay work across desktop AI apps — any brand, with or without a terminal. Memory and approvals sit underneath.**

## Shipped
- npm package `chairbook` published — `npx chairbook init` works out of the box ([#7](https://github.com/rossixin/chairbook/issues/7))

## v0.2.1 — relay hardening + desktop relay experience (shipped locally 2027-01-02; npm publish pending)
- Conflict detection at the root: `Where/Next` content-hash baseline, `--link` never conflicts, real conflicts park in `board/_pending/` and are folded into the next close
- Handoff slimming: log rotation into `handoff/_archive/`, extra hand-written sections preserved, `next` keeps the close summary
- Formal handoff header fields `board / role / ask / parent` — no more `meta:` strings in the log
- **Desktop relay card**: `init` generates `DESKTOP_CARD.md` with copy-paste start/stop prompts; pure file read/write relay for desktop apps that cannot run a CLI ([#9](https://github.com/rossixin/chairbook/issues/9), [#11](https://github.com/rossixin/chairbook/issues/11))
- **"Waiting on me" one-page digest**: `chairbook waiting [--write]` — read-only, zero model calls: pending proposals + parked board updates + blocked/asking handoffs + recent deliverables; `--write` refreshes `INBOX.md` ([#13](https://github.com/rossixin/chairbook/issues/13))
- Bilingual README/Roadmap re-ordered around cross-brand desktop relay as the first selling point

## v0.3 — connect cleanly without giving up control
- Hook recipes for Kiro CLI, Claude Code and Codex (start card on session start) ([#1](https://github.com/rossixin/chairbook/issues/1))
- `chairbook init` writes the right agent rule files for the agents it finds ([#2](https://github.com/rossixin/chairbook/issues/2))
- Ledger volume rotation — keep the active file small ([#3](https://github.com/rossixin/chairbook/issues/3))
- Read-only MCP server: exposes only `recall` / `start` / `propose` — never a direct ledger write ([#4](https://github.com/rossixin/chairbook/issues/4))
- Protect non-code deliverables: warn on overlapping files/folders claimed by two active handoffs (no git worktree required) ([#12](https://github.com/rossixin/chairbook/issues/12))
- Real-world relay workflows from non-technical users ([#8](https://github.com/rossixin/chairbook/issues/8)) and a plain-language bilingual glossary ([#10](https://github.com/rossixin/chairbook/issues/10))

## v0.4 — prove it
- Switch-agent handoff benchmark: a fresh agent reads only the start card and answers 10 questions; publish scores per agent ([#5](https://github.com/rossixin/chairbook/issues/5))
- Staleness check: flag a start card whose roadmap/handoff view lags behind recent activity

## Later
- Envelope handoff from Obsidian: a parent handoff fans out to several desktop agents, they claim, reply, and one lead agent merges (reuses `parent` + `board/role/ask`)
- A lightweight human task bench (dispatch / results / "waiting on me") reading the same Markdown files — never a second database of truth
- Importers for chat-archive exports (session recall tools) into proposals
