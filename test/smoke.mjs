#!/usr/bin/env node
// Smoke test: plays a two-agent day for a fictional team (Northwind Studio) end to end.
//   node test/smoke.mjs                 run in a temp dir, print results, exit 1 on any failure
//   node test/smoke.mjs --keep <dir>    keep the resulting workspace (used to build examples/northwind)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'chairbook.mjs');
const keepIdx = process.argv.indexOf('--keep');
const W = keepIdx > 0 ? path.resolve(process.argv[keepIdx + 1]) : fs.mkdtempSync(path.join(os.tmpdir(), 'chairbook-'));
if (keepIdx > 0) { fs.rmSync(W, { recursive: true, force: true }); fs.mkdirSync(W, { recursive: true }); }
let fail = 0; const log = [];
function b(args, { expect = 0, input, label } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: W, encoding: 'utf8', input, env: { ...process.env, CHAIRBOOK_HOME: W } });
  const ok = r.status === expect; if (!ok) fail += 1;
  log.push(`${ok ? 'PASS' : 'FAIL'}  ${label || args.join(' ').slice(0, 70)}  (exit ${r.status}${ok ? '' : `, want ${expect}`})`);
  if (!ok || process.env.VERBOSE) log.push(`${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}`.trim().split('\n').map((l) => `      ${l}`).join('\n'));
  return r;
}
const assert = (cond, label) => { if (!cond) fail += 1; log.push(`${cond ? 'PASS' : 'FAIL'}  ${label}`); };

b(['init', W, '--owner', 'Mira'], { label: 'init' });
fs.writeFileSync(path.join(W, 'ROADMAP.md'), `# Roadmap

## Doing
- Main line: ship the v1 booking widget for the Lisbon café chain
- Side: tidy the design system

## Done so far
- Customer interviews (12) · data model · API skeleton

## Blocked on
- Payment provider sandbox keys — waiting on the client

## Next
- Mira: chase the sandbox keys; agents: finish the slot-picker UI

## Not doing
- No native mobile app in v1; no multi-currency until v2
`);
b(['add', '--kind', 'fact', '--source', 'kickoff call 2026-12-01', '--body', 'The client wants bookings to close 2 hours before the slot starts.'], { label: 'owner adds a fact' });
b(['propose', '--tool', 'claude-code', '--kind', 'lesson', '--source', 'session 2026-12-18 slot-picker', '--body', 'The date library parses "2026-12-18" as UTC midnight; always pass the café timezone explicitly or slots shift a day.',
  '--kind', 'preference', '--origin', 'agent-inferred', '--source', 'Mira asked twice for conclusions first', '--body', 'Mira prefers the conclusion first, details after.'], { label: 'agent proposes 2 items' });
b(['propose', '--tool', 'kiro', '--kind', 'fact', '--source', 'x', '--body', 'token is sk-abcdefghijklmnopqrstuvwx'], { expect: 3, label: 'secret in a proposal is refused' });
b(['propose', '--tool', 'kiro', ...Array.from({ length: 6 }, (_, i) => ['--kind', 'fact', '--source', 's', '--body', `item ${i}`]).flat()], { expect: 2, label: 'more than 5 items is refused' });
b(['add', '--kind', 'preference', '--source', 'x', '--body', 'no origin'], { expect: 2, label: 'preference without origin is refused' });

b(['review', '--list'], { label: 'review --list' });
b(['review', '--export'], { label: 'review --export' });
const cl = fs.readdirSync(path.join(W, 'proposals')).find((f) => f.startsWith('checklist-'));
const clp = path.join(W, 'proposals', cl);
let t = fs.readFileSync(clp, 'utf8'); let n = 0;
t = t.replace(/^- \[ \]/gm, () => (n++ === 0 ? '- [x]' : '- [n]'));
fs.writeFileSync(clp, t);
b(['review', '--apply', clp, '--dry-run'], { label: 'review --apply --dry-run' });
assert(!fs.readFileSync(path.join(W, 'memory', 'ledger.md'), 'utf8').includes('E-0002'), 'dry-run wrote nothing');
b(['review', '--apply', clp], { label: 'owner approves 1, rejects 1' });
const ledger = fs.readFileSync(path.join(W, 'memory', 'ledger.md'), 'utf8');
assert(ledger.includes('## E-0002') && ledger.includes('approved: Mira'), 'approved item is in the ledger with the owner as approver');
assert(!ledger.includes('conclusion first'), 'rejected item is not in the ledger');
assert(fs.readdirSync(path.join(W, 'proposals')).some((f) => f.endsWith('.receipt.md')), 'receipt written next to the proposal');
b(['review', '--list'], { label: 'nothing left to review' });

b(['handoff', 'new', '--by', 'claude-code', '--title', 'Slot picker UI', '--goal', 'Customers pick a 30-min slot on mobile', '--next', 'Wire the timezone fix into SlotGrid, then run the e2e test', '--todo', 'timezone fix', '--todo', 'e2e test', '--files', 'src/SlotGrid.tsx'], { label: 'agent A opens a handoff' });
b(['handoff', 'claim', 'Slot picker', '--by', 'kiro'], { expect: 3, label: 'agent B is warned: A touched it minutes ago' });
b(['handoff', 'claim', 'Slot picker', '--by', 'kiro', '--force'], { label: 'agent B claims after confirming A stopped' });
b(['handoff', 'update', 'Slot picker', '--by', 'kiro', '--done', 'timezone fix', '--next', 'Run the e2e test (npm run e2e)'], { label: 'agent B moves it forward' });
b(['handoff', 'update', 'Slot picker', '--by', 'kiro', '--log', 'key sk-abcdefghijklmnopqrstuvwx'], { expect: 3, label: 'secret in a handoff is refused' });
b(['handoff', 'new', '--by', 'kiro', '--title', 'Payment sandbox', '--goal', 'Test card payments', '--next', 'Wait for sandbox keys from the client', '--block', 'client has not sent the keys'], { label: 'blocked handoff' });

const s = b(['start'], { label: 'start card' });
const c = s.stdout;
assert(c.includes('booking widget') && c.includes('Slot picker UI') && c.includes('Run the e2e test') && c.includes('timezone'), 'card has the five questions, the open handoff with its next step, and the lesson');
assert(c.indexOf('Slot picker UI') < c.indexOf('Payment sandbox'), 'active work is listed before blocked work');
b(['start', '--write'], { label: 'start --write' });
assert(fs.existsSync(path.join(W, 'CARD.md')), 'CARD.md exists for agents that cannot run commands');
b(['recall', 'timezone', 'mistake'], { label: 'recall finds the lesson' });
b(['check'], { label: 'ledger check' });

// ── board: the daily status page, layered on top of the above ──
const bl1 = b(['board', 'list'], { label: 'board list (empty)' });
assert(!/README/.test(bl1.stdout), 'board list ignores board/README.md');
b(['board', 'init', '--project', 'Booking Widget', '--dpath', 'D:\\data\\booking-widget'], { label: 'board init' });
b(['board', 'init', '--project', 'Booking Widget'], { expect: 2, label: 'board init refuses to overwrite an existing project' });
const open1 = b(['board', 'open', '--project', 'Booking Widget'], { label: 'board open (fresh project)' });
assert(open1.stdout.includes('nothing yet'), 'fresh project has nothing in any section yet');
const mtimeMatch = /snapshot mtime (\d+(?:\.\d+)?)/.exec(open1.stdout);
assert(!!mtimeMatch, 'open prints a snapshot mtime to use for conflict detection');
b(['board', 'close', '--project', 'Booking Widget', '--by', 'claude-code', '--now', 'Slot picker UI wired, e2e passing', '--next', 'Ship to staging', '--link', '[[2026-12-23-slot-picker-done]]'],
  { label: 'board close writes now/next/link' });
const bp = path.join(W, 'board', 'Booking-Widget.md');
const boardText = fs.readFileSync(bp, 'utf8');
assert(boardText.includes('Slot picker UI wired') && boardText.includes('Ship to staging') && boardText.includes('2026-12-23-slot-picker-done'), 'board page has the new state and a linked output, not inline prose');
assert(boardText.includes("Owner's word"), "board page keeps the owner's-word section intact");
b(['board', 'close', '--project', 'Booking Widget', '--by', 'kiro', '--expect', mtimeMatch[1], '--now', 'should not land', '--link', 'stale-link'],
  { label: 'stale --expect parks now/next instead of failing' });
const afterStale = fs.readFileSync(bp, 'utf8');
assert(afterStale.includes('Slot picker UI wired'), 'stale close did not clobber "where things stand"');
assert(!afterStale.includes('CONFLICT'), 'no conflict note is written into the board');
assert(!afterStale.includes('should not land'), 'stale now/next is parked, not written into Where');
assert(afterStale.includes('stale-link'), 'append-only links land even on a stale snapshot');
const pendingPath = path.join(W, 'board', '_pending', 'Booking-Widget.md');
assert(fs.existsSync(pendingPath) && fs.readFileSync(pendingPath, 'utf8').includes('should not land'), 'stale now/next parked in board/_pending');
b(['board', 'close', '--project', 'Booking Widget', '--by', 'kiro', '--expect', mtimeMatch[1], '--now', 'should not land', '--link', 'stale-link-2'],
  { label: 'retrying the same stale close does not duplicate the parked update' });
assert((fs.readFileSync(pendingPath, 'utf8').match(/should not land/g) || []).length === 1, 'parked update deduplicated on retry');
const openP = b(['board', 'open', '--project', 'Booking Widget'], { label: 'board open shows parked updates' });
assert(openP.stdout.includes('Pending board updates') && openP.stdout.includes('should not land'), 'open surfaces parked updates to the next agent');
const open2 = b(['board', 'open', '--project', 'Booking Widget'], { label: 'board open (after a write)' });
const mtime2 = /snapshot mtime (\d+(?:\.\d+)?)/.exec(open2.stdout);
b(['board', 'close', '--project', 'Booking Widget', '--by', 'kiro', '--expect', mtime2[1], '--now', 'Slot picker demo-ready', '--next', 'Prep the demo'], { label: 'board close with the fresh --expect succeeds' });
assert(fs.readFileSync(bp, 'utf8').includes('Slot picker demo-ready'), 'fresh close replaces where things stand');
assert(!fs.existsSync(pendingPath), 'a successful state close consumes the parked updates');
assert(fs.readFileSync(path.join(W, 'board', '_archive', 'Booking-Widget.md'), 'utf8').includes('should not land'), 'parked updates preserved in the archive, nothing deleted');
// root fix: a link-only append by another agent changes mtime but must NOT conflict
const open3 = b(['board', 'open', '--project', 'Booking Widget'], { label: 'board open (baseline for link-only interleave)' });
const m3 = /snapshot mtime (\d+(?:\.\d+)?)/.exec(open3.stdout);
b(['board', 'close', '--project', 'Booking Widget', '--by', 'claude-code', '--link', 'interleaved-link'], { label: 'another agent appends a link only' });
b(['board', 'close', '--project', 'Booking Widget', '--by', 'kiro', '--expect', m3[1], '--now', 'State after link-only interleave', '--next', 'Keep going'], { label: 'link-only interleave is not a conflict (root fix)' });
assert(fs.readFileSync(bp, 'utf8').includes('State after link-only interleave'), 'Where updated despite mtime change from a link-only append');
// external touch (sync software / editor re-save) with unchanged content must not conflict either
const open4 = b(['board', 'open', '--project', 'Booking Widget'], { label: 'board open (baseline for external touch)' });
const m4 = /snapshot mtime (\d+(?:\.\d+)?)/.exec(open4.stdout);
fs.writeFileSync(bp, fs.readFileSync(bp, 'utf8'));
b(['board', 'close', '--project', 'Booking Widget', '--by', 'kiro', '--expect', m4[1], '--now', 'State after external touch', '--next', 'Keep going'], { label: 'external touch with unchanged content is not a conflict' });
assert(fs.readFileSync(bp, 'utf8').includes('State after external touch'), 'Where updated despite an external no-op touch');
// the owner may write any markdown in Owner's word, including a "## " heading — it must survive an agent's close
fs.writeFileSync(bp, fs.readFileSync(bp, 'utf8').replace("## Owner's word\n", "## Owner's word\n2026-12-24 · 先做 A\n\n## 我的补充要求\n- 不要动这个标题\n"));
b(['board', 'close', '--project', 'Booking Widget', '--by', 'kiro', '--now', 'Slot picker demo-ready', '--next', 'Prep the demo, after A'], { label: 'board close after the owner wrote a heading' });
const afterOwn = fs.readFileSync(bp, 'utf8');
assert(afterOwn.includes('## 我的补充要求') && afterOwn.includes('不要动这个标题') && afterOwn.includes('先做 A'), "a '## ' heading inside Owner's word survives a close");

// "This session's output" is append-only and would grow forever — it must compact
for (let i = 1; i <= 25; i += 1) {
  b(['board', 'close', '--project', 'Booking Widget', '--by', 'claude-code', '--link', `log-entry-${String(i).padStart(2, '0')}`],
    { label: i === 1 ? 'board close appends many log entries (compaction setup)' : undefined });
}
const compactedText = fs.readFileSync(bp, 'utf8');
const archiveFile = path.join(W, 'board', '_archive', 'Booking-Widget.md');
assert(fs.existsSync(archiveFile), 'board log compaction created an archive file once the log grew past the cap');
const archiveText = fs.existsSync(archiveFile) ? fs.readFileSync(archiveFile, 'utf8') : '';
assert(archiveText.includes('log-entry-01') && !compactedText.includes('log-entry-01'), 'oldest log entries moved to the archive file, not left in the board file');
assert(compactedText.includes('log-entry-25'), 'most recent log entry stays inline in the board file');
assert(compactedText.includes('earlier entries archived'), 'board file points to the archive when entries were moved out');
const outputSection = compactedText.split("## This session's output")[1] || '';
assert((outputSection.match(/^- /gm) || []).length <= 20, 'board file keeps at most the configured cap of log entries inline');
const blAfter = b(['board', 'list'], { label: 'board list still ignores the _archive folder' });
assert(!/_archive/.test(blAfter.stdout), 'board list does not treat the archive folder as a project');
const s2 = b(['start'], { label: 'start card lists boards' });
assert(s2.stdout.includes('## Boards') && s2.stdout.includes('Booking-Widget'), 'start card now shows the board list');
b(['handoff', 'update', 'Slot picker', '--by', 'kiro', '--status', 'activ'], { expect: 2, label: 'a misspelled handoff status is refused, not silently dropped from the list' });
b(['board', 'close', '--project', 'No Such Project', '--by', 'kiro', '--now', 'x'], { expect: 2, label: 'board close on an unknown project is refused, not guessed' });
b(['board', 'open', '--project', 'No Such Project'], { expect: 2, label: 'board open on an unknown project is refused, not guessed' });

// ── handoff: extra sections survive, formal fields, log rotation, close keeps the outcome ──
const hp = path.join(W, 'handoff', 'Slot-picker-UI.md');
fs.appendFileSync(hp, '\n## Cross-check notes\n- B: question the timezone assumption\n');
b(['handoff', 'update', 'Slot picker', '--by', 'kiro', '--board', 'Booking Widget', '--ask', 'ship friday?'], { label: 'handoff update with formal fields keeps extra sections' });
const hText = fs.readFileSync(hp, 'utf8');
assert(hText.includes('## Cross-check notes') && hText.includes('question the timezone assumption'), 'extra handoff sections are preserved, not dropped');
assert(hText.includes('- board: Booking Widget') && hText.includes('- ask: ship friday?'), 'formal board/ask fields live in the header, not smuggled into Log');
for (let i = 1; i <= 20; i += 1) b(['handoff', 'update', 'Slot picker', '--by', 'kiro', '--log', `note ${i}`], { label: i === 1 ? 'handoff log rotation setup' : undefined });
const hText2 = fs.readFileSync(hp, 'utf8');
const hArchive = path.join(W, 'handoff', '_archive', 'Slot-picker-UI.md');
assert(fs.existsSync(hArchive) && fs.readFileSync(hArchive, 'utf8').includes('created:'), 'oldest handoff log entries moved to handoff/_archive, nothing deleted');
assert((hText2.split('## Log')[1].split(/^## /m)[0].match(/^- /gm) || []).length <= 15, 'handoff log capped inline');
assert(hText2.includes('earlier log archived'), 'handoff points to its log archive');
assert(hText2.includes('## Cross-check notes'), 'extra sections still intact after rotation');
b(['handoff', 'close', 'Slot picker', '--by', 'kiro', '--summary', 'e2e green, shipped to staging'], { label: 'handoff close keeps the outcome' });
const hClosed = fs.readFileSync(hp, 'utf8');
assert(hClosed.includes('- next: done — e2e green, shipped to staging'), 'closed handoff keeps the outcome in next, not a bare dash');
assert(!hClosed.includes('- ask:'), 'ask cleared on close');

// parent (envelope link to parent task) survives updates and close
b(['handoff', 'new', '--by', 'boss', '--title', 'Envelope child A', '--goal', 'subtask', '--next', 'do', '--parent', 'H-20270101-99'], { label: 'handoff new with --parent' });
const childPath = path.join(W, 'handoff', 'Envelope-child-A.md');
b(['handoff', 'update', 'Envelope child A', '--by', 'agent-b', '--log', 'progress'], { label: 'handoff update preserves parent' });
assert(fs.readFileSync(childPath, 'utf8').includes('- parent: H-20270101-99'), 'parent header field survives handoff update');
b(['handoff', 'close', 'Envelope child A', '--by', 'agent-b', '--summary', 'done with proof'], { label: 'child handoff close' });
assert(fs.readFileSync(childPath, 'utf8').includes('- parent: H-20270101-99'), 'parent header field survives handoff close');

// ── desktop relay card + "waiting on me" digest (issues #9, #11, #13) ──
const deskCard = path.join(W, 'DESKTOP_CARD.md');
assert(fs.existsSync(deskCard), 'init generates DESKTOP_CARD.md for desktop apps that cannot run a CLI');
const dcText = fs.existsSync(deskCard) ? fs.readFileSync(deskCard, 'utf8') : '';
assert(dcText.includes('开工口令') && dcText.includes('收工口令') && dcText.includes("Owner's word") && dcText.includes(W), 'desktop card has copy-paste start/stop prompts, the red line and the real workspace path');
assert(!/\{\{WORKSPACE\}\}|\{\{OWNER\}\}/.test(dcText), 'desktop card placeholders are filled in on init');

b(['propose', '--tool', 'desktop-app', '--kind', 'lesson', '--source', 'trial run 2026-12-23', '--body', "Always read Owner's word before editing a board."], { label: 'proposal left pending for the digest' });
b(['handoff', 'new', '--by', 'desktop-app', '--title', 'Waiting ask item', '--goal', 'check waiting digest', '--next', 'answer owner question', '--ask', 'ship today? A yes / B no', '--board', 'Booking Widget', '--role', 'reviewer', '--parent', 'H-20270101-99'], { label: 'handoff with formal ask/board/role/parent' });
b(['handoff', 'update', 'Waiting ask item', '--by', 'desktop-app', '--status', 'waiting'], { label: 'handoff marked waiting' });
const deliverable = path.join(W, 'result.md');
fs.writeFileSync(deliverable, '# result\n', 'utf8');
b(['handoff', 'new', '--by', 'desktop-app', '--title', 'Done with file', '--goal', 'deliver', '--next', 'write result', '--files', deliverable], { label: 'deliverable handoff' });
b(['handoff', 'close', 'Done with file', '--by', 'desktop-app', '--summary', 'result delivered'], { label: 'deliverable handoff closed' });
const ow = b(['board', 'open', '--project', 'Booking Widget'], { label: 'board open baseline for parked update' });
const m5 = /snapshot mtime (\d+(?:\.\d+)?)/.exec(ow.stdout);
b(['board', 'close', '--project', 'Booking Widget', '--by', 'kiro', '--now', 'moving', '--next', 'keep moving'], { label: 'board close moves state' });
b(['board', 'close', '--project', 'Booking Widget', '--by', 'claude-code', '--expect', m5[1], '--now', 'parked digest update', '--next', 'fold me in'], { label: 'stale close parks an update for the digest' });
const wt = b(['waiting'], { label: 'waiting digest (read-only, zero model calls)' });
const wout = wt.stdout;
assert(wout.includes('待审提案') && wout.includes('Owner') && wout.includes("Always read Owner's word"), 'digest lists pending proposals');
assert(wout.includes('Waiting ask item') && wout.includes('ship today? A yes / B no'), 'digest lists handoff with ask');
assert(wout.includes('Payment sandbox') && wout.includes('client has not sent the keys'), 'digest lists blocked handoffs');
assert(wout.includes('停放更新') && wout.includes('parked digest update'), 'digest lists parked board updates');
assert(wout.includes('新成果') && wout.includes('Done with file') && wout.includes('存在'), 'digest lists recent deliverables with file existence');
assert(!fs.existsSync(path.join(W, 'INBOX.md')), 'waiting without --write writes nothing');
b(['waiting', '--write'], { label: 'waiting --write refreshes INBOX.md' });
const inbox = path.join(W, 'INBOX.md');
assert(fs.existsSync(inbox) && fs.readFileSync(inbox, 'utf8').includes('Waiting ask item'), 'INBOX.md written with the digest');

console.log(log.join('\n'));
console.log(`\n${fail ? `✗ ${fail} failure(s)` : '✓ all passed'}  — workspace: ${W}`);
process.exit(fail ? 1 : 0);
