#!/usr/bin/env node
// Memory-layer test: pluggable engine (builtin / external), experience cards,
// retro extraction, checklist ticking.
//
// External-engine tests run against a throwaway sandbox copy of an external
// memory system (its scripts are copied into a temp dir and run there), so the
// real archives are never the working directory. When no such system is
// available the external block SKIPs — it never fails for an unrelated reason.
// Point CHAIRBOOK_TEST_MEMORY_SYSTEM at one to run it.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSandbox, fingerprintDir } from '../lib/memory.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'chairbook.mjs');
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'chairbook-mem-'));
let fail = 0; const log = [];
function b(args, { expect = 0, input, label, home = W } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: W, encoding: 'utf8', input, env: { ...process.env, CHAIRBOOK_HOME: home } });
  const ok = r.status === expect; if (!ok) fail += 1;
  log.push(`${ok ? 'PASS' : 'FAIL'}  ${label || args.join(' ').slice(0, 70)}  (exit ${r.status}${ok ? '' : `, want ${expect}`})`);
  if (!ok || process.env.VERBOSE) log.push(`${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}`.trim().split('\n').map((l) => `      ${l}`).join('\n'));
  return r;
}
const assert = (cond, label) => { if (!cond) fail += 1; log.push(`${cond ? 'PASS' : 'FAIL'}  ${label}`); };
const skip = (label) => log.push(`SKIP  ${label}`);

b(['init', W, '--owner', 'Mira'], { label: 'init' });

// ── builtin engine ────────────────────────────────────────────────────────
const show = b(['memory', 'engine', 'show'], { label: 'memory engine show (builtin default)' });
assert(/engine: builtin/.test(show.stdout), 'default engine is builtin — existing workspaces unchanged');
const map = b(['memory', 'mapping'], { label: 'memory mapping' });
assert(/external（外挂记忆库）/.test(map.stdout) && /builtin（内置账本）/.test(map.stdout), 'mapping table shows both backends');
b(['memory', 'doctor'], { label: 'memory doctor (builtin, empty ledger)' });

// ── cards: an index over approved ledger entries, never a second ledger ───
b(['cards', 'add', '--title', 'no ledger id', '--type', '方法', '--polarity', '正面', '--dpath', W, '--source', 'x', '--point', 'y'], { expect: 2, label: 'card without a ledger id is refused' });
b(['add', '--kind', 'lesson', '--source', 'retro 2027-01-02', '--body', 'Always copy the write channel into a sandbox before testing it.'], { label: 'owner adds a lesson (E-0001)' });
const card = b(['cards', 'add', '--title', 'Sandbox the write channel', '--ledger', 'E-0001', '--type', '踩坑', '--polarity', '反面',
  '--dpath', W, '--source', `${path.join(W, 'ROADMAP.md')}#L1`, '--project', 'memory', '--origin', 'agent-inferred',
  '--point', 'Write-channel scripts take their archive dir from their own location.', '--point', 'Copy them into a temp dir to test.'], { label: 'card bound to E-0001' });
assert(/CARD-0001/.test(card.stdout), 'card id assigned');
const cl = b(['cards', 'list'], { label: 'cards list' });
assert(/CARD-0001/.test(cl.stdout) && /E-0001/.test(cl.stdout), 'card lists with its ledger id');
const cs = b(['cards', 'search', 'sandbox'], { label: 'cards search' });
assert(/CARD-0001/.test(cs.stdout), 'card is findable by keyword');
b(['cards', 'verify'], { label: 'cards verify (card points at a real entry)' });
b(['cards', 'add', '--title', 'Orphan', '--ledger', 'E-9999', '--type', '数据', '--polarity', '正面', '--dpath', W, '--source', `${path.join(W, 'ROADMAP.md')}#L1`, '--point', 'x'], { label: 'card with an unknown ledger id is written' });
const orphan = b(['cards', 'verify'], { expect: 1, label: 'cards verify flags the orphan card' });
assert(/孤儿卡/.test(orphan.stdout), 'orphan card is named in the report');
fs.rmSync(path.join(W, 'cards', 'CARD-0002.md'), { force: true });

// ── retro: failed project → candidate lessons with source lines ───────────
const retroOk = path.join(W, 'retro-failed.md');
fs.writeFileSync(retroOk, `# 复盘：把记忆引擎接进主程序\n\n- 结果：失败（上线当天回滚）\n\n## 失败原因\n\n- 没先在沙箱里跑通审批链路，导致正式档案差点被写坏\n- 忘了把 lib/ 加进 package.json 的 files，发布包缺模块\n\n## 下次怎么做\n\n- 任何写入通道先复制进临时沙箱再验证\n- 发布前跑一次 npm pack --dry-run 看文件清单\n`);
const retroGood = path.join(W, 'retro-ok.md');
fs.writeFileSync(retroGood, `# 复盘：看板改版\n\n- 结果：成功\n\n## 经验\n\n- 先出方案再动手，改动很小\n`);
b(['retro', 'extract', retroGood], { expect: 2, label: 'a successful retro yields no failure lessons' });
const ex = b(['retro', 'extract', retroOk, '--project', 'memory', '--dpath', W], { label: 'retro extract on a failed project' });
assert(/from: .*retro-failed\.md#L\d+/.test(ex.stdout), 'every candidate carries a file + line source');
assert(/fix:/.test(ex.stdout), 'candidate pairs with its "next time" fix');
const exP = b(['retro', 'extract', retroOk, '--project', 'memory', '--dpath', W, '--propose', '--tool', 'kiro'], { label: 'retro extract --propose writes a proposal' });
assert(/proposal written/.test(exP.stdout), 'proposal written into proposals/');

// ── checklist: tick from the command line, then apply ────────────────────
b(['review', '--export'], { label: 'review --export' });
const clFile = path.join(W, 'proposals', fs.readdirSync(path.join(W, 'proposals')).find((f) => f.startsWith('checklist-')));
const ticked = b(['checklist', 'tick', clFile, '--item', '1', '--mark', 'x'], { label: 'checklist tick #1 → [x]' });
assert(/#1 → \[x\]/.test(ticked.stdout), 'tick reported');
b(['checklist', 'tick', clFile, '--item', '1', '--mark', 'q'], { expect: 2, label: 'an invalid mark is refused' });
b(['review', '--apply', clFile], { label: 'review --apply the ticked checklist' });
const led = fs.readFileSync(path.join(W, 'memory', 'ledger.md'), 'utf8');
assert(/^## E-0002 ·/m.test(led), 'approved item landed in the ledger');

// ── external engine (sandbox) ─────────────────────────────────────────────
const EXT = process.env.CHAIRBOOK_TEST_MEMORY_SYSTEM;
if (!EXT || !fs.existsSync(EXT)) {
  skip('external memory engine block (set CHAIRBOOK_TEST_MEMORY_SYSTEM to a memory system dir to run it)');
} else {
  const before = fingerprintDir(EXT);
  const sb = createSandbox({ label: 'chairbook-ext-test', scriptsFrom: EXT });
  b(['memory', 'engine', 'set', 'external', '--home', sb.mem, '--proposal-dir', sb.proposalDir, '--semantic-recall', sb.offlineRecall], { label: 'memory engine set external (sandbox home)' });
  const showExt = b(['memory', 'engine', 'show'], { label: 'memory engine show (external)' });
  assert(/engine: external/.test(showExt.stdout), 'engine switched to external');

  const p = b(['propose', '--tool', 'kiro', '--kind', 'lesson', '--source', 'sandbox test 2027-01-02', '--body', 'The adapter must not re-implement the backend\'s secret scan.'], { label: 'external propose' });
  assert(fs.existsSync(sb.proposalDir) && fs.readdirSync(sb.proposalDir).some((f) => f.endsWith('.md') && !f.includes('回执')), 'proposal landed in the external proposal dir');
  const w = b(['waiting'], { label: 'waiting digest with an external engine' });
  assert(/外挂记忆库待审提案/.test(w.stdout), 'waiting shows external pending proposals (gap closed)');

  b(['review', '--export', path.join(sb.proposalDir, '审批清单-测试.md')], { label: 'external review --export' });
  const extCl = path.join(sb.proposalDir, '审批清单-测试.md');
  b(['checklist', 'tick', extCl, '--item', '1', '--mark', 'x'], { label: 'tick the external checklist' });
  b(['review', '--apply', extCl], { label: 'external review --apply' });
  const rows = fs.existsSync(path.join(sb.proposalDir, '.review-ledger.jsonl')) ? fs.readFileSync(path.join(sb.proposalDir, '.review-ledger.jsonl'), 'utf8') : '';
  const idm = /"id"\s*:\s*"(MEM-\d{4})"/.exec(rows);
  assert(!!idm, 'external review ledger recorded an approved entry id');
  if (idm) {
    const rc = b(['recall', '--id', idm[1]], { label: 'external recall by id' });
    assert(rc.status === 0 && !/没找到/.test(rc.stdout), 'approved entry is recallable by id');
  }
  b(['add', '--kind', 'fact', '--source', 'x', '--body', 'direct write should be refused by default'], { expect: 2, label: 'external add is refused unless --allow-direct-write' });
  const doc = b(['memory', 'doctor'], { expect: 1, label: 'doctor flags two ledgers (builtin has entries + engine is external)' });
  assert(/两本账/.test(doc.stdout), 'two-ledger problem is named');

  const after = fingerprintDir(EXT);
  assert(before.digest === after.digest, `real memory system untouched (fingerprint ${before.digest} → ${after.digest})`);
  fs.rmSync(sb.root, { recursive: true, force: true });
}

console.log(log.join('\n'));
console.log(fail ? `\n${fail} failure(s)` : '\nall memory-layer checks passed');
process.exit(fail ? 1 : 0);
