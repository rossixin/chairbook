# Start card (generated 2026-12-24 19:47 +09:00 — do not edit)
Read this and you can start. Look things up when needed; do not read whole archives.

## Five questions
**What are we doing**
- Main line: ship the v1 booking widget for the Lisbon café chain
- Side: tidy the design system
**How far along**
- Customer interviews (12) · data model · API skeleton
**Where are we stuck**
- Payment provider sandbox keys — waiting on the client
**What's next**
- Mira: chase the sandbox keys; agents: finish the slot-picker UI
**Decided not to do**
- No native mobile app in v1; no multi-currency until v2

## Work in progress (handoffs)
- [active] Slot picker UI (H-20261224-01, owner kiro) → next: Run the e2e test (npm run e2e)
- [blocked] Payment sandbox (H-20261224-02, owner kiro) → next: Wait for sandbox keys from the client; blocked: client has not sent the keys

## Boards (per-project status — `chairbook board open --project "<name>"`)
- Booking-Widget: updated 2026-12-24 19:47 +09:00 by claude-code — Slot picker demo-ready

## Recent lessons
- E-0002 The date library parses "2026-12-18" as UTC midnight; always pass the café timezone explicitly or slots shift …

## Before you stop
1. Work in progress → `chairbook handoff update <id> --by <tool> --done … --next …` (or edit handoff/*.md by hand)
2. Working on a board project → `chairbook board close --project "<name>" --by <tool> --now "…" --next "…" --link "…"` (pass `--expect <mtime>` from `board open`)
3. Worth keeping (≤5, with source) → `chairbook propose …` — proposals only, the owner approves
4. Never edit memory/ledger.md by hand, touch a board's "Owner's word", delete files, run git, or write secrets
