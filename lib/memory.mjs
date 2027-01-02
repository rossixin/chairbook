// chairbook memory layer — pluggable memory engine + experience cards + retro extraction.
//
// One workspace, one ledger. `memory.engine` in .chairbook/config.json picks the backend:
//   builtin   → chairbook's own ledger (memory/ledger.md + proposals/)
//   external  → an existing memory system on this machine (its own propose/review/recall/add scripts)
//
// The adapter only does three things: translate the vocabulary, validate the entry
// structure at the door, and route the action to the backend's own channel. It never
// re-implements what the backend already does (secret scan, dedupe, rotation,
// supersede checks, semantic recall, review ledger, numbering).
//
// Zero dependencies, Node 18+.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

// ───────────────────────────────────────────────────────────── helpers ────
export const flat = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const pad = (n, w = 4) => String(n).padStart(w, '0');

export function stamp(d = new Date()) {
  const off = -d.getTimezoneOffset(); const b = new Date(d.getTime() + off * 60e3);
  const p = (x) => String(x).padStart(2, '0'); const sg = off >= 0 ? '+' : '-';
  return `${b.toISOString().slice(0, 16).replace('T', ' ')} ${sg}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
}

export function runNode(script, args = [], { env = {}, cwd } = {}) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd, env: { ...process.env, ...env } });
  return { code: r.status === null ? 1 : r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error.message) : '' };
}

const listDirFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort() : []);
const readJsonl = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []);

// ───────────────────────────────────────────────────────────── vocabulary ─
export const KINDS = ['fact', 'lesson', 'preference'];
export const ORIGINS = ['owner-said', 'agent-inferred'];

export const VOCAB = {
  builtin: {
    kind: { fact: 'fact', lesson: 'lesson', preference: 'preference' },
    origin: { 'owner-said': 'owner-said', 'agent-inferred': 'agent-inferred' },
    idPrefix: 'E-',
    receiptSuffix: '.receipt.md',
    reviewLedger: '.review.jsonl',
  },
  external: {
    kind: { fact: '结论', lesson: '教训', preference: '偏好' },
    origin: { 'owner-said': '董事长原话', 'agent-inferred': 'Agent推断、未经确认' },
    idPrefix: 'MEM-/PREF-',
    receiptSuffix: '.回执.md',
    reviewLedger: '.review-ledger.jsonl',
  },
};

// Where each action lands in each backend. Rendered by `chairbook memory mapping`.
export const MAPPING = [
  { action: 'propose（写提案）', builtin: 'chairbook propose → proposals/*.md', external: '<home>/propose.mjs → 待转写提案/*.md' },
  { action: 'review 导出清单', builtin: 'chairbook review --export', external: '<home>/review.mjs --export' },
  { action: 'review 按清单执行', builtin: 'chairbook review --apply → .receipt.md + .review.jsonl', external: '<home>/review.mjs --apply → .回执.md + .review-ledger.jsonl' },
  { action: 'recall（检索）', builtin: 'chairbook recall（BM25 + 可选语义）', external: '<home>/recall.mjs' },
  { action: 'add（维护者直写）', builtin: 'chairbook add', external: '<home>/append-entry.mjs（适配层默认关闭）' },
  { action: '原话保护', builtin: 'agent-inferred 不能取代 owner-said', external: 'Agent推断 不能作废 董事长原话（后端硬校验）' },
  { action: '没出处', builtin: '无 source 拒写', external: '无 source 拒写（后端双层）' },
];

export function renderMappingTable() {
  const head = ['统一动作', 'builtin（内置账本）', 'external（外挂记忆库）'];
  const rows = MAPPING.map((r) => [r.action, r.builtin, r.external]);
  const width = [0, 1, 2].map((i) => Math.max(head[i].length, ...rows.map((r) => r[i].length)));
  const line = (cells) => `| ${cells.map((c, i) => c.padEnd(width[i])).join(' | ')} |`;
  return [line(head), `|${width.map((w) => '-'.repeat(w + 2)).join('|')}|`, ...rows.map(line)].join('\n');
}

// ───────────────────────────────────────────────────────────── config ─────
export function readMemoryConfig(raw = {}) {
  const mem = raw.memory || {}; const ext = mem.external || {};
  return {
    engine: mem.engine === 'external' ? 'external' : 'builtin',
    externalConfigured: !!ext.home,
    external: {
      home: ext.home || '',
      proposalDir: ext.proposalDir || '',
      approver: ext.approver || '董事长',
      semanticRecall: ext.semanticRecall || '',
      legacyStatusDir: ext.legacyStatusDir || '',
    },
    builtin: { bin: (mem.builtin && mem.builtin.bin) || process.env.CHAIRBOOK_BIN || '' },
  };
}

// Structure-only validation at the door. Secrets, dedupe, rotation and supersede
// rules stay in the backend — the adapter must not become a second gatekeeper.
export function validateItems(items) {
  const problems = [];
  items.forEach((it, i) => {
    const tag = `条目${i + 1}`;
    if (!KINDS.includes(it.kind)) problems.push(`${tag}: kind 只能是 ${KINDS.join('/')}，收到「${it.kind}」`);
    if (!flat(it.source)) problems.push(`${tag}: 没有出处（source 为空）——没出处的条目不写`);
    if (!flat(it.body)) problems.push(`${tag}: 没有正文（body 为空）`);
    if (it.kind === 'preference' && !ORIGINS.includes(it.origin)) problems.push(`${tag}: 偏好必须标依据 origin（${ORIGINS.join(' | ')}），收到「${it.origin || '（空）'}」`);
    for (const [k, v] of [['source', it.source], ['body', it.body]]) {
      if (typeof v === 'string' && v.trim().startsWith('--')) problems.push(`${tag}: ${k} 不能以 "--" 开头（后端命令行解析会当成开关）`);
    }
  });
  return problems;
}

// ───────────────────────────────────────────────────────────── engine ─────
export function createEngine({ workspace, config, sandboxGuard = false }) {
  const cfg = config || readMemoryConfig({});
  const mode = cfg.engine; const v = VOCAB[mode];
  if (mode === 'external' && !cfg.external.home) {
    throw new Error('memory.engine = external 但没有配置 memory.external.home —— 先运行 `chairbook memory engine set external --home "<记忆库目录>"`');
  }
  if (sandboxGuard) assertSandbox(workspace, 'workspace');

  const paths = mode === 'external'
    ? {
      home: cfg.external.home,
      proposalDir: cfg.external.proposalDir || path.join(cfg.external.home, '待转写提案'),
      ledgerFile: path.join(cfg.external.home, '长期档.md'),
      builtinLedger: path.join(workspace, 'memory', 'ledger.md'),
    }
    : {
      home: workspace,
      proposalDir: path.join(workspace, 'proposals'),
      ledgerFile: path.join(workspace, 'memory', 'ledger.md'),
      builtinLedger: path.join(workspace, 'memory', 'ledger.md'),
    };
  if (sandboxGuard && mode === 'external') assertSandbox(paths.home, 'external.home');

  const env = mode === 'external'
    ? {
      MEM_DIR: paths.home,
      PROPOSAL_DIR: paths.proposalDir,
      RECALL_PATH: cfg.external.semanticRecall || path.join(paths.home, 'semantic-recall.mjs'),
      APPROVER: cfg.external.approver,
      LEGACY_STATUS_DIR: cfg.external.legacyStatusDir || path.join(paths.home, '.no-legacy-status'),
    }
    : { CHAIRBOOK_HOME: workspace };

  const script = (name) => path.join(paths.home, name);
  const bin = cfg.builtin.bin;
  const run = (args) => (mode === 'external' ? runNode(script(args[0]), args.slice(1), { env }) : runNode(bin, args, { env }));

  const engine = {
    mode, vocab: v, paths, env,

    describe() {
      return mode === 'external'
        ? `外挂记忆库（home=${paths.home}，提案目录=${paths.proposalDir}）`
        : `内置 chairbook 账本（workspace=${workspace}，ledger=${paths.ledgerFile}）`;
    },

    listProposals() {
      return listDirFiles(paths.proposalDir).filter((f) => f !== 'README.md' && !f.endsWith(v.receiptSuffix) && !f.startsWith('审批清单-') && !f.startsWith('checklist-'));
    },

    propose({ tool, items }) {
      const problems = validateItems(items);
      if (problems.length) return { code: 2, stdout: '', stderr: problems.map((p) => `✗ ${p}`).join('\n'), file: null, rejectedBy: 'adapter' };
      const before = new Set(engine.listProposals());
      const args = [mode === 'external' ? 'propose.mjs' : 'propose', '--tool', tool];
      for (const it of items) {
        args.push('--kind', v.kind[it.kind], '--source', it.source, '--body', it.body);
        if (it.kind === 'preference') args.push('--origin', v.origin[it.origin]);
      }
      const r = run(args);
      const created = engine.listProposals().filter((f) => !before.has(f));
      return { ...r, file: created.length ? path.join(paths.proposalDir, created[created.length - 1]) : null };
    },

    exportChecklist(outFile) {
      return run(mode === 'external' ? ['review.mjs', '--export', outFile] : ['review', '--export', outFile]);
    },

    applyChecklist(file, { dryRun = false } = {}) {
      const extra = dryRun ? ['--dry-run'] : [];
      return run(mode === 'external' ? ['review.mjs', '--apply', file, ...extra] : ['review', '--apply', file, ...extra]);
    },

    recall(query, { file, all = false, lessons = false, id, top } = {}) {
      if (mode === 'external') {
        const args = ['recall.mjs'];
        if (id) args.push('--id', id);
        else {
          if (lessons) args.push('--lessons');
          else args.push(...String(query || '').split(/\s+/).filter(Boolean));
          if (file) args.push('--file', file);
          if (all) args.push('--all');
        }
        return run(args);
      }
      const args = ['recall'];
      if (query) args.push(String(query));
      if (all) args.push('--all');
      if (top) args.push('--top', String(top));
      return run(args);
    },

    reviewLedger() { return readJsonl(path.join(paths.proposalDir, v.reviewLedger)); },
    receiptPath(proposalFile) { return path.join(paths.proposalDir, proposalFile.replace(/\.md$/, v.receiptSuffix)); },

    entryExists(id) {
      if (mode === 'external') {
        const r = run(['recall.mjs', '--id', id]);
        return r.code === 0 && !/没找到|not found/.test(r.stdout);
      }
      if (!fs.existsSync(paths.ledgerFile)) return false;
      return new RegExp(`^## ${id} ·`, 'm').test(fs.readFileSync(paths.ledgerFile, 'utf8'));
    },

    // Direct write is off by default: approval goes propose → review. Only the
    // maintainer / the owner opens it explicitly.
    add({ item, allowDirectWrite = false }) {
      if (!allowDirectWrite) return { code: 2, stdout: '', stderr: '✗ 适配层默认不直写账本：请走 propose → review（审批），或显式 --allow-direct-write（仅维护者/董事长）' };
      const problems = validateItems([item]);
      if (problems.length) return { code: 2, stdout: '', stderr: problems.map((p) => `✗ ${p}`).join('\n') };
      let args;
      if (mode === 'external') {
        args = ['append-entry.mjs', '--file', item.kind === 'preference' ? 'pref' : 'long'];
        if (item.kind === 'preference') args.push('--origin', v.origin[item.origin]); else args.push('--kind', v.kind[item.kind]);
        args.push('--source', item.source, '--body', item.body);
        if (item.by) args.push('--by', item.by);
        if (item.approved) args.push('--approved', item.approved);
      } else {
        args = ['add', '--kind', v.kind[item.kind], '--source', item.source, '--body', item.body];
        if (item.kind === 'preference') args.push('--origin', v.origin[item.origin]);
        if (item.by) args.push('--by', item.by);
      }
      if (item.supersedes) args.push('--supersedes', item.supersedes);
      return run(args);
    },

    // One ledger only: the builtin ledger and the external ledger must never both hold entries.
    doctor() {
      const lines = []; const problems = [];
      lines.push(`引擎：${mode}（${engine.describe()}）`);
      const builtinText = fs.existsSync(paths.builtinLedger) ? fs.readFileSync(paths.builtinLedger, 'utf8') : '';
      const builtinEntries = (builtinText.match(/^## E-\d{4} ·/gm) || []).length;
      const externalLong = mode === 'external' ? path.join(paths.home, '长期档.md') : '';
      const externalEntries = externalLong && fs.existsSync(externalLong) ? (fs.readFileSync(externalLong, 'utf8').match(/^## MEM-\d{4} ·/gm) || []).length : 0;
      lines.push(`内置账本条目：${builtinEntries}（${paths.builtinLedger}）`);
      lines.push(mode === 'external' ? `外挂账本条目：${externalEntries}（${externalLong}）` : '外挂账本：未启用（builtin 模式不检查外挂账本）');
      if (mode === 'external' && builtinEntries > 0) problems.push('两本账：引擎是 external，但内置 memory/ledger.md 已有条目——只能留一本');
      if (mode === 'external' && !fs.existsSync(script('append-entry.mjs'))) problems.push(`外挂 home 缺 append-entry.mjs：${paths.home}`);
      if (mode === 'external' && !fs.existsSync(script('propose.mjs'))) problems.push(`外挂 home 缺 propose.mjs：${paths.home}`);
      if (mode === 'builtin' && bin && !fs.existsSync(bin)) problems.push(`找不到 chairbook CLI：${bin}`);
      lines.push(`提案目录：${paths.proposalDir}（${engine.listProposals().length} 份提案单）`);
      return { ok: problems.length === 0, mode, lines, problems };
    },
  };
  return engine;
}

// ───────────────────────────────────────────────────────────── checklist ──
// Both backends locate an item the same way: an HTML comment naming
// <proposal file>#<index>, followed by a checkbox line. One parser serves both.
const ITEM_COMMENT = /^<!--\s*item:(.+)#(\d+)\s*-->\s*$/;
const BOX = /^(\s*)- \[( |x|X|n|N)\](.*)$/;

export function parseChecklist(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const items = []; let cur = null;
  lines.forEach((line, i) => {
    const c = ITEM_COMMENT.exec(line);
    if (c) { cur = { key: `${c[1]}#${c[2]}`, proposal: c[1], index: Number(c[2]) }; return; }
    if (!cur) return;
    const b = BOX.exec(line);
    if (b) { items.push({ ...cur, line: i, mark: b[2].toLowerCase(), text: b[3].trim() }); cur = null; }
  });
  return items;
}

// decisions: { '1': 'x', '2': 'n' } (by item index) or { '<file>#1': 'x' } (by full key).
// [x] approve · [n] reject · [ ] leave for later.
export function tickChecklist(file, decisions) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const applied = [];
  for (const it of parseChecklist(file)) {
    const want = decisions[it.key] ?? decisions[String(it.index)];
    if (!want) continue;
    const mark = String(want).toLowerCase();
    if (mark !== 'x' && mark !== 'n') throw new Error(`勾选只能是 x 或 n，收到：${want}`);
    lines[it.line] = lines[it.line].replace(/^(\s*)- \[[ xXnN]\]/, `$1- [${mark}]`);
    applied.push({ key: it.key, mark });
  }
  fs.writeFileSync(file, lines.join('\n'), 'utf8');
  return applied;
}

// ───────────────────────────────────────────────────────────── cards ──────
// An experience card is an index over an approved ledger entry — never a second
// source of truth. A card without a ledger id, a source path or a project dpath
// is refused, so "written somewhere, unfindable elsewhere" cannot come back.
export const CARD_TYPES = ['方法', '数据', '踩坑'];
export const POLARITY = ['正面', '反面'];
const LEDGER_ID = /^(?:MEM|PREF|E)-\d{4}$/;

export function validateCard(card) {
  const p = [];
  if (!flat(card.title)) p.push('缺标题（一句话结论）');
  if (!LEDGER_ID.test(String(card.ledger || ''))) p.push(`缺账本编号或格式不对（要 MEM-xxxx / PREF-xxxx / E-xxxx）：${card.ledger || '（空）'}——卡不能脱离账本单独存在`);
  if (!flat(card.sourcePath)) p.push('缺来源路径——没出处的卡不写');
  if (!flat(card.dpath)) p.push('缺项目资料目录 dpath——卡必须挂到项目资料上');
  else if (!fs.existsSync(String(card.dpath).split('#')[0])) p.push(`dpath 不存在：${card.dpath}`);
  if (!CARD_TYPES.includes(card.type)) p.push(`类型只能是 ${CARD_TYPES.join('/')}，收到「${card.type}」`);
  if (!POLARITY.includes(card.polarity)) p.push(`正反面只能是 ${POLARITY.join('/')}，收到「${card.polarity}」`);
  if (!ORIGINS.includes(card.origin)) p.push(`依据只能是 ${ORIGINS.join(' | ')}，收到「${card.origin || '（空）'}」`);
  const points = card.points || [];
  if (!points.length) p.push('缺要点（至少 1 行）');
  if (points.length > 5) p.push(`要点最多 5 行（轻量阅读卡），收到 ${points.length} 行`);
  points.forEach((l, i) => { if (flat(l).length > 200) p.push(`要点第 ${i + 1} 行超过 200 字，请写成项目文档再链接`); });
  return p;
}

function cardBody(card) {
  const originText = card.origin === 'owner-said' ? '董事长原话' : 'Agent推断、未经确认';
  return [
    `# ${card.id} · ${card.type} · ${card.polarity}`, '',
    `- 标题：${flat(card.title)}`,
    `- 账本条目：${card.ledger}（唯一正本；本卡只做索引与摘要，不另存一份结论）`,
    `- 项目：${flat(card.project) || '（未填）'}`,
    `- 项目资料目录（dpath）：${card.dpath}`,
    `- 来源路径：${card.sourcePath}`,
    `- 依据：${originText}`,
    `- 收录：${card.at} · ${card.by}`, '',
    '## 要点（≤5 行）', '',
    ...card.points.map((l) => `- ${flat(l)}`), '',
  ].join('\n');
}

export const cardFile = (dir, id) => path.join(dir, `${id}.md`);
export function listCards(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^CARD-\d{4}\.md$/.test(f)).sort().map((f) => path.join(dir, f));
}
export function readCard(file) {
  const text = fs.readFileSync(file, 'utf8');
  const head = /^# (CARD-\d{4}) · (.+?) · (.+)$/m.exec(text) || [];
  const field = (k) => (new RegExp(`^- ${k}：(.+)$`, 'm').exec(text) || [])[1] || '';
  const points = [...text.split(/^## 要点.*$/m).slice(1).join('\n').matchAll(/^- (.+)$/gm)].map((m) => m[1].trim());
  return {
    id: head[1] || path.basename(file, '.md'), type: head[2] || '', polarity: head[3] || '',
    title: field('标题'), ledger: field('账本条目').split('（')[0].trim(), project: field('项目'),
    dpath: field('项目资料目录（dpath）'), sourcePath: field('来源路径'),
    origin: field('依据') === '董事长原话' ? 'owner-said' : 'agent-inferred',
    at: field('收录'), points, file,
  };
}
export function writeCard(dir, card, { by = 'chairbook' } = {}) {
  const problems = validateCard(card);
  if (problems.length) return { ok: false, problems };
  fs.mkdirSync(dir, { recursive: true });
  const id = card.id || `CARD-${pad(listCards(dir).length + 1)}`;
  const full = { ...card, id, by: card.by || by, at: card.at || stamp() };
  fs.writeFileSync(cardFile(dir, id), cardBody(full), 'utf8');
  renderIndex(dir);
  return { ok: true, card: full, file: cardFile(dir, id) };
}
export function renderIndex(dir) {
  const cards = listCards(dir).map(readCard);
  const lines = ['# 经验成果卡索引（自动生成，勿手改）', '', `共 ${cards.length} 张。每张卡的正文正本在账本条目里。`, '',
    '| 卡 | 类型 | 正反面 | 标题 | 账本条目 | 项目 | 来源路径 |', '|---|---|---|---|---|---|---|',
    ...cards.map((c) => `| ${c.id} | ${c.type} | ${c.polarity} | ${c.title} | ${c.ledger} | ${c.project} | ${c.sourcePath} |`), ''];
  fs.writeFileSync(path.join(dir, 'INDEX.md'), lines.join('\n'), 'utf8');
  return cards.length;
}
export function searchCards(dir, query) {
  const terms = String(query || '').split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const hits = [];
  for (const f of listCards(dir)) {
    const c = readCard(f);
    const hay = [c.id, c.type, c.polarity, c.title, c.ledger, c.project, c.dpath, c.sourcePath, ...c.points].join('\n').toLowerCase();
    const n = terms.filter((t) => hay.includes(t.toLowerCase())).length;
    if (n) hits.push({ card: c, hits: n });
  }
  return hits.sort((a, b) => b.hits - a.hits);
}
export function verifyCards(dir, engine) {
  const problems = []; const cards = listCards(dir).map(readCard);
  for (const c of cards) {
    if (!engine.entryExists(c.ledger)) problems.push(`${c.id} 指向的账本条目 ${c.ledger} 在账本里找不到（孤儿卡）`);
    if (!fs.existsSync(String(c.sourcePath).split('#')[0])) problems.push(`${c.id} 的来源路径已失效：${c.sourcePath}`);
  }
  return { ok: problems.length === 0, cards: cards.length, problems };
}
// After approval, turn "card intents" into real cards: only entries the owner
// approved get a card, rejected ones never do.
export function materializeFromReview({ engine, proposalFile, intents, cardsDir, by }) {
  const rows = engine.reviewLedger().filter((r) => r.file === proposalFile);
  const created = []; const skipped = [];
  for (const intent of intents) {
    const row = rows.find((r) => Number(r.item) === Number(intent.index));
    if (!row) { skipped.push({ index: intent.index, why: '台账里没有这一条的决定' }); continue; }
    if (row.decision !== 'yes' || !row.id) { skipped.push({ index: intent.index, why: `审批决定是 ${row.decision}，不收卡` }); continue; }
    const res = writeCard(cardsDir, { ...intent.card, ledger: row.id }, { by });
    if (!res.ok) { skipped.push({ index: intent.index, why: res.problems.join('；') }); continue; }
    created.push(res.card);
  }
  return { created, skipped };
}

// ───────────────────────────────────────────────────────────── retro ──────
// A failed project's retro → candidate lessons. Rule-based (no model calls), so
// the result is reproducible and explainable. 0 candidates is a valid answer.
const FAIL_LINE = /^(?:[-*]\s*)?(?:结果|状态|结论|结局)[：:]\s*(.+)$/m;
const FAIL_WORD = /失败|未达成|中止|放弃|没做成|未完成|黄了/;
const LESSON_SECTION = /失败|踩坑|问题|原因|教训|没做成|复盘/;
const FIX_SECTION = /改进|下次|对策|怎么办|修正|后续/;
const SIGNAL = /因为|导致|没|未|忘记|漏|超时|失败|误|坑|下次|应该|不要|必须|避免|错/;
const MIN_LEN = 12;
const clean = (line) => flat(line.replace(/^\s*(?:[-*+]|\d+[.)])\s*/, '').replace(/^\s*>\s*/, ''));

export function extractLessons({ retroFile, project = '', dpath = '', max = 3 }) {
  const abs = path.resolve(retroFile);
  if (!fs.existsSync(abs)) throw new Error(`复盘文件不存在：${abs}`);
  const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
  const failMatch = FAIL_LINE.exec(lines.join('\n'));
  if (!failMatch || !FAIL_WORD.test(failMatch[1])) throw new Error('这份复盘没有标记项目失败（缺「结果：失败 / 未达成 / 中止」），不提炼反面教训');
  const failure = { text: flat(failMatch[0]), line: lines.findIndex((l) => FAIL_LINE.test(l)) + 1 };

  let section = ''; const raw = []; const fixes = [];
  lines.forEach((line, i) => {
    const h = /^#{2,3}\s+(.+)$/.exec(line);
    if (h) { section = flat(h[1]); return; }
    const text = clean(line);
    if (!text || text.length < MIN_LEN) return;
    if (LESSON_SECTION.test(section)) { if (SIGNAL.test(text)) raw.push({ text, section, line: i + 1 }); }
    else if (FIX_SECTION.test(section)) fixes.push({ text, section, line: i + 1 });
  });

  const seen = new Set(); const candidates = [];
  for (const r of raw) {
    const key = r.text.replace(/[^\u4e00-\u9fffa-zA-Z0-9]/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    const fix = fixes[candidates.length];
    candidates.push({
      body: r.text, section: r.section, sourcePath: `${abs}#L${r.line}`,
      fix: fix ? { text: fix.text, sourcePath: `${abs}#L${fix.line}` } : null,
    });
    if (candidates.length >= max) break;
  }
  return { project, dpath: dpath || path.dirname(abs), retroFile: abs, failure, candidates };
}

export function toProposalItems(extraction, { project = '' } = {}) {
  return extraction.candidates.map((c) => ({
    kind: 'lesson', body: c.body,
    source: `${c.sourcePath}（项目：${project || extraction.project || '未填'}；复盘小节：${c.section}）`,
  }));
}

export function toCardIntents(extraction, { project = '', dpath = '', origin = 'agent-inferred' } = {}) {
  return extraction.candidates.map((c, i) => ({
    index: i + 1,
    card: {
      title: c.body.length > 60 ? `${c.body.slice(0, 58)}…` : c.body,
      type: '踩坑', polarity: '反面',
      project: project || extraction.project, dpath: dpath || extraction.dpath,
      sourcePath: c.sourcePath, origin,
      points: [`教训：${c.body}`, ...(c.fix ? [`对策：${c.fix.text}（${c.fix.sourcePath}）`] : [])],
    },
  }));
}

// ───────────────────────────────────────────────────────────── sandbox ────
// Used by tests and by anyone who wants to try the external engine without
// touching the real memory system: the write-channel scripts are copied into a
// temp dir and run there, so the real archives are never the working directory.
export const MARKER = '.sandbox-marker.json';
const COPY_SCRIPTS = ['append-entry.mjs', 'recall.mjs', 'propose.mjs', 'review.mjs'];
const ARCHIVE_RE = /^(长期档(?:-\d+)?|私有偏好(?:-\d+)?|问答集|原始日志)\.md$/;

export function fingerprintDir(dir) {
  const rows = [];
  const push = (rel, st) => rows.push(`${rel}\t${st.size}\t${Math.round(st.mtimeMs)}`);
  for (const name of fs.readdirSync(dir).sort()) {
    const st = fs.statSync(path.join(dir, name));
    if (st.isFile() && ARCHIVE_RE.test(name)) push(name, st);
  }
  const propDir = path.join(dir, '待转写提案');
  if (fs.existsSync(propDir)) for (const name of fs.readdirSync(propDir).sort()) { const st = fs.statSync(path.join(propDir, name)); if (st.isFile()) push(`待转写提案/${name}`, st); }
  return { digest: crypto.createHash('sha1').update(rows.join('\n')).digest('hex').slice(0, 12), files: rows.length };
}

export function createSandbox({ label = 'chairbook-sandbox', scriptsFrom } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `${label}-`));
  const mem = path.join(root, 'mem'); const proposalDir = path.join(mem, '待转写提案'); const workspace = path.join(root, 'workspace');
  fs.mkdirSync(proposalDir, { recursive: true }); fs.mkdirSync(workspace, { recursive: true });
  if (scriptsFrom) {
    for (const s of COPY_SCRIPTS) {
      const src = path.join(scriptsFrom, s);
      if (!fs.existsSync(src)) throw new Error(`只读复制源缺失：${src}`);
      fs.copyFileSync(src, path.join(mem, s));
    }
  }
  const offlineRecall = path.join(root, 'semantic-recall.offline.mjs');
  fs.writeFileSync(offlineRecall, '// sandbox stub: pretend Ollama is offline so dedupe is skipped, not faked\nprocess.exit(1);\n', 'utf8');
  const note = 'chairbook memory sandbox: every write lands here, never in the real memory system';
  for (const d of [root, mem, workspace]) fs.writeFileSync(path.join(d, MARKER), `${JSON.stringify({ sandbox: true, createdAt: new Date().toISOString(), note }, null, 2)}\n`, 'utf8');
  return { root, mem, proposalDir, workspace, offlineRecall, legacyStatusDir: path.join(root, 'legacy-status-empty') };
}

export function assertSandbox(dir, what = '目录') {
  const abs = path.resolve(dir);
  if (!fs.existsSync(path.join(abs, MARKER))) throw new Error(`拒绝执行：${what} 不是沙箱（缺 ${MARKER}）：${abs}`);
  return abs;
}
