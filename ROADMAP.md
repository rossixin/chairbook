# Roadmap

Tracked as issues; this file is the one-page view. Each item links to its GitHub issue for discussion and claiming.

## Before public launch
- Publish (or reserve) the npm package name so `npx chairbook` works out of the box ([#7](https://github.com/rossixin/chairbook/issues/7))

## v0.2 — make it easy to start (for coders AND non-coders)
- Hook recipes for Kiro CLI, Claude Code and Codex (start card on session start) ([#1](https://github.com/rossixin/chairbook/issues/1))
- `chairbook init` writes the right agent rule files for the agents it finds ([#2](https://github.com/rossixin/chairbook/issues/2))
- Ledger volume rotation — keep the active file small ([#3](https://github.com/rossixin/chairbook/issues/3))
- Non-programmer & plain-chat onboarding:
  - Real workflow stories from non-technical users ([#8](https://github.com/rossixin/chairbook/issues/8))
  - Copy-paste prompts for web/desktop chats with no terminal ([#9](https://github.com/rossixin/chairbook/issues/9))
  - Plain-language bilingual glossary ([#10](https://github.com/rossixin/chairbook/issues/10))
  - Practical Obsidian integration guide ([#11](https://github.com/rossixin/chairbook/issues/11))

## v0.3 — connect cleanly without giving up control
- Read-only MCP server: exposes only `recall` / `start` / `propose` — never a direct ledger write ([#4](https://github.com/rossixin/chairbook/issues/4))
- "Waiting on me" one-page read-only digest: pending proposals + blocked handoffs + new deliverables, zero model calls ([#13](https://github.com/rossixin/chairbook/issues/13))
- Protect non-code deliverables: warn on overlapping files/folders claimed by two active handoffs (no git worktree required) ([#12](https://github.com/rossixin/chairbook/issues/12))

## v0.4 — prove it
- Switch-agent handoff benchmark: a fresh agent reads only the start card and answers 10 questions; publish scores per agent ([#5](https://github.com/rossixin/chairbook/issues/5))
- Staleness check: flag a start card whose roadmap/handoff view lags behind recent activity

## Later
- Relay: a handoff file as the baton between a planner, an executor and a coder/writer agent
- Importers for chat-archive exports (session recall tools) into proposals
- A lightweight human dashboard (reading the same Markdown files — never a second database of truth)
