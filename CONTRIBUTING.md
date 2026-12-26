# Contributing to chairbook

Thanks for considering contributing. **You do not need to be a JavaScript developer to contribute to chairbook** — in fact, some of the most valuable contributions come from non-programmers who use many AI tools every day.

chairbook is small on purpose. Our goal is a tool that a writer, researcher, shop owner or investor can use to make Claude, ChatGPT, Doubao, Kiro and terminal agents share one memory — not just a tool for engineers.

## Ways to help (code or no code)

### 1. Share how real people work (5 minutes, no coding)
Tell us which AIs you switch between and where the handover breaks in our user-story thread: **[#8 — Share your workflow](https://github.com/rossixin/chairbook/issues/8)**, or start a thread in [Discussions](https://github.com/rossixin/chairbook/discussions). Real non-technical workflows directly decide what gets built next.

### 2. Starter tasks with clear boundaries (`good first issue`)
These issues have step-by-step instructions, sample text and explicit acceptance checklists. Pick one and comment "I'd like to work on this" so nobody duplicates your effort:

| Issue | What you'll make | Effort | Code needed? |
|---|---|---|---|
| [#10](https://github.com/rossixin/chairbook/issues/10) | Plain-language glossary in English + 中文 (everyday metaphors, starter table provided) | ~20–30 min | No |
| [#9](https://github.com/rossixin/chairbook/issues/9) | Copy-paste onboarding prompts for web/desktop chat AIs with no terminal | ~30–60 min | No |
| [#11](https://github.com/rossixin/chairbook/issues/11) | Practical Obsidian guide (project boards, `Owner's word`, checklist approvals, sync pitfalls) | ~1 hour | No |
| *(Filter on GitHub)* | Or browse all open [`good first issue`](https://github.com/rossixin/chairbook/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) and [`help wanted`](https://github.com/rossixin/chairbook/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22) items | varies | Mixed |

### 3. Code features & integrations
Before starting a non-trivial feature, **open or comment on an issue and describe the human problem first** ("when I switch from X to Y during Z task, I lose A…"). Many good features turn out simpler once discussed (e.g., #12 and #13).

---

## Principles (the review checklist — please read carefully)

1. **Agents propose, the chair decides.** No code path may let an agent write the ledger directly. New write paths go through `propose` → `review`.
2. **Plain files, zero dependencies.** Node 18+ standard library only. No database, no server, no npm dependencies in `bin/`.
3. **Every entry has a source.** Anything that writes must refuse a missing source.
4. **Secrets never land.** Anything that writes text must run the secret check and refuse a match.
5. **Any agent that can read a file can join.** Hooks and MCP are optional extras, never required. Keep `CARD.md` and plain Markdown usable on their own.

## Dev loop

```bash
git clone https://github.com/rossixin/chairbook
cd chairbook
npm test            # plays a two-agent day end to end; must stay green
node bin/chairbook.mjs --help
```

- For **code changes/bug fixes**: add a check to `test/smoke.mjs` for every behaviour you add or fix. Keep `npm test` green on your platform.
- For **docs-only changes**: `npm test` must still pass, and please test any CLI commands you write in the docs by actually running them in a scratch folder.

## Pull requests

- **One topic per PR** — small PRs get reviewed much faster than big rewrites. Describe the user-visible change in the first line.
- **If you change a core principle above, open an issue first** — those are design decisions, not drive-by edits.
- **Write for humans in docs and messages**: plain verbs and concrete scenarios before jargon like `append-only ledger` or `lease`. Chinese and English are both welcome.
- **Don't commit real personal ledgers, handoffs or proposals.** Use `examples/northwind` (fictional) for samples, and remove real usernames/paths from docs before submitting.
- You don't have to be a member of any organization. External PRs are reviewed and merged by the maintainer; target turnaround is within a few days. Feedback will be specific and kind — first-time contributors are especially welcome.

## Reporting a security issue

Please **do not** open a public issue for anything that could leak a user's ledger or secrets. Use GitHub's private vulnerability reporting on this repo (**Security → Report a vulnerability**).
