#!/usr/bin/env node
// chairbook — agents propose, the chair decides
// 主席账本 —— 给能读本地文件的任意 Agent 用的「有人把关的记忆 + 交接」
//
// Any agent that can read files can join. Agents propose; the owner approves.
// 任何能读文件的 Agent 都能接入；Agent 只提议，人拍板。
//
// Zero dependencies. Node 18+. Plain Markdown on disk. MIT.
//
//   chairbook init [dir]                      scaffold a workspace (incl. DESKTOP_CARD.md for desktop AI apps)
//   chairbook start [--write]                 the start-of-session card (≈500 words): five questions + open handoffs + pending proposals + lessons
//   chairbook waiting [--write] [--days N]    read-only one-page "waiting on me" digest (no model calls); --write refreshes INBOX.md
//   chairbook recall <query> [--kind lesson]  search the ledger (keyword; + semantic if Ollama is up)
//   chairbook propose --tool T --kind fact|lesson|preference --source S --body B [--origin owner-said|agent-inferred]
//   chairbook review [--list | --export | --apply FILE] [--dry-run]     owner approves proposals into the ledger
//   chairbook add --kind K --source S --body B [--supersedes E-0001]      owner writes directly (append-only)
//   chairbook board list|init|open|close …                  one status page per project: what/next/owner's word/output
//   chairbook handoff list|show|new|update|claim|close …                  work in progress that survives switching agents
//   chairbook check                           verify the ledger is append-only and well-formed
//   chairbook memory engine show|set … | doctor | mapping   pluggable memory backend: builtin ledger or an external memory system
//   chairbook cards list|search|verify|add …  experience cards — an index over approved ledger entries, never a second ledger
//   chairbook retro extract <file> [--propose] failed-project retro → candidate lessons (rule-based, each with a source line)
//   chairbook checklist tick <file> --item N --mark x|n       tick an exported review checklist from the command line
//
// Workspace is found by walking up from cwd to a folder containing .chairbook/, or CHAIRBOOK_HOME.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { StringDecoder } from 'node:string_decoder';
import {
  readMemoryConfig, createEngine, runNode, renderMappingTable,
  listCards, readCard, searchCards, verifyCards, writeCard,
  extractLessons, toProposalItems, toCardIntents,
  parseChecklist, tickChecklist, CARD_TYPES, POLARITY,
} from '../lib/memory.mjs';

// ───────────────────────────────────────────────────────────── helpers ────
const argv = process.argv.slice(2);
function parseArgs(a) {
  const o = { _: [] };
  for (let i = 0; i < a.length; i += 1) {
    if (!a[i].startsWith('--')) { o._.push(a[i]); continue; }
    const k = a[i].slice(2); const n = a[i + 1];
    const v = n === undefined || n.startsWith('--') ? true : (i += 1, n);
    o[k] = o[k] === undefined ? v : [].concat(o[k], v);
  }
  return o;
}
const A = parseArgs(argv);
const one = (v) => (Array.isArray(v) ? v[v.length - 1] : v);
const many = (v) => (v === undefined ? [] : [].concat(v)).filter((x) => typeof x === 'string');
const die = (msg, code = 2) => { console.error(`✗ ${msg}`); process.exit(code); };
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
// Atomic write: write to a temp file in the same directory, then rename over
// the target. A crash/power-loss mid-write leaves the temp file, never a
// half-written target — used for every file multiple agents may write.
const atomicWrite = (file, body) => { const tmp = `${file}.tmp-${process.pid}`; fs.writeFileSync(tmp, body, 'utf8'); fs.renameSync(tmp, file); };
function stamp(d = new Date()) {
  const off = -d.getTimezoneOffset(); const b = new Date(d.getTime() + off * 60e3);
  const p = (x) => String(x).padStart(2, '0'); const sg = off >= 0 ? '+' : '-';
  return `${b.toISOString().slice(0, 16).replace('T', ' ')} ${sg}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
}
const today = () => stamp().slice(0, 10);
const CRED = /\bsk-[A-Za-z0-9_-]{16,}|\bghp_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|Bearer\s+[A-Za-z0-9._-]{20,}|AKIA[0-9A-Z]{16}|\bAIza[0-9A-Za-z_-]{30,}|(?:password|passwd|api[_-]?key|secret)\s*[:=]\s*["']?[^\s"'$<{]{8,}/i;
const slug = (s) => s.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-').slice(0, 32).replace(/^-|-$/g, '');

// ───────────────────────────────────────────────────────────── workspace ──
function findHome() {
  if (process.env.CHAIRBOOK_HOME) return process.env.CHAIRBOOK_HOME;
  let d = process.cwd();
  for (;;) { if (fs.existsSync(path.join(d, '.chairbook'))) return d; const up = path.dirname(d); if (up === d) return null; d = up; }
}
const HOME = A._[0] === 'init' ? path.resolve(A._[1] || '.') : findHome();
if (!HOME && A._[0] && A._[0] !== 'help') die('not inside a chairbook workspace (run `chairbook init`, or set CHAIRBOOK_HOME)');
const P = HOME && {
  cfg: path.join(HOME, '.chairbook', 'config.json'),
  ledger: path.join(HOME, 'memory', 'ledger.md'),
  proposals: path.join(HOME, 'proposals'),
  reviewLog: path.join(HOME, 'proposals', '.review.jsonl'),
  handoff: path.join(HOME, 'handoff'),
  roadmap: path.join(HOME, 'ROADMAP.md'),
  card: path.join(HOME, 'CARD.md'),
  vectors: path.join(HOME, '.chairbook', 'vectors.json'),
};
const BOARD_DIR = HOME && path.join(HOME, 'board');
const cfg = () => ({ owner: 'owner', leaseHours: 2, ollama: { host: 'http://127.0.0.1:11434', model: 'bge-m3' }, ...(fs.existsSync(P.cfg) ? JSON.parse(fs.readFileSync(P.cfg, 'utf8')) : {}) });

// ───────────────────────────────────────────── memory engine (pluggable) ──
// `memory.engine` picks the backend: builtin (this ledger) or external (an
// existing memory system on this machine, driven through its own scripts).
// Default stays builtin, so nothing changes for existing workspaces.
const memCfg = () => readMemoryConfig(cfg());
const CARDS_DIR = HOME && path.join(HOME, 'cards');
function externalEngine() {
  const c = memCfg();
  if (c.engine !== 'external') return null;
  try { return createEngine({ workspace: HOME, config: c }); } catch (e) { die(String(e.message || e)); }
  return null;
}
const pipeOut = (r) => { if (r.stdout) process.stdout.write(r.stdout); if (r.code !== 0) { if (r.stderr || r.error) process.stderr.write(r.stderr || r.error); process.exitCode = r.code; } };

// ───────────────────────────────────────────────────────────── ledger (append-only) ───
// ## E-0001 · 2026-12-18 09:00 +08:00
// - kind: fact | lesson | preference
// - text: …
// - origin: owner-said | agent-inferred     (preference only)
// - source: …
// - by: … / - approved: … / - supersedes: E-0000
const KINDS = ['fact', 'lesson', 'preference'];
const ORIGINS = ['owner-said', 'agent-inferred'];
function readLedger() {
  if (!fs.existsSync(P.ledger)) return [];
  const t = fs.readFileSync(P.ledger, 'utf8');
  return t.split(/^## /m).slice(1).map((b) => {
    const head = b.split('\n')[0]; const id = (/^(E-\d{4})/.exec(head) || [])[1];
    const f = (k) => ((new RegExp(`^- ${k}:[ \\t]*(.*)$`, 'm')).exec(b) || [])[1]?.trim() || '';
    return id && { id, at: (head.split('·')[1] || '').trim(), kind: f('kind'), text: f('text'), origin: f('origin'), source: f('source'), by: f('by'), approved: f('approved'), supersedes: f('supersedes') };
  }).filter(Boolean);
}
function liveLedger() { const all = readLedger(); const dead = new Set(all.map((e) => e.supersedes).filter(Boolean)); return all.map((e) => ({ ...e, dead: dead.has(e.id) })); }
function append({ kind, text, source, origin, by, approved, supersedes }) {
  if (!KINDS.includes(kind)) die(`kind must be one of ${KINDS.join('/')}`);
  if (!flat(source)) die('source is required — every entry must say where it came from');
  if (!flat(text)) die('body is required');
  if (CRED.test(text) || CRED.test(source)) die('looks like a secret — refusing to write it', 3);
  if (kind === 'preference' && !ORIGINS.includes(origin)) die(`preference needs --origin ${ORIGINS.join('|')}`);
  fs.mkdirSync(path.dirname(P.ledger), { recursive: true });
  const lock = path.join(path.dirname(P.ledger), '.ledger.lock');
  let got = false;
  for (let i = 0; i < 50 && !got; i += 1) { try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); got = true; } catch { const t = Date.now() + 40; while (Date.now() < t); } }
  if (!got) die('ledger is busy (another chairbook is writing) — try again in a moment', 3);
  try {
    const all = readLedger();
    if (supersedes) {
      const old = all.find((e) => e.id === supersedes);
      if (!old) die(`nothing to supersede: ${supersedes}`);
      if (old.kind === 'preference' && old.origin === 'owner-said' && origin !== 'owner-said') die('an agent inference cannot supersede something the owner said');
    }
    const id = `E-${String(all.length + 1).padStart(4, '0')}`;
    const L = [`## ${id} · ${stamp()}`, `- kind: ${kind}`, `- text: ${flat(text)}`];
    if (kind === 'preference') L.push(`- origin: ${origin}`);
    L.push(`- source: ${flat(source)}`);
    if (by) L.push(`- by: ${by}`);
    if (approved) L.push(`- approved: ${approved}`);
    if (supersedes) L.push(`- supersedes: ${supersedes}`);
    fs.appendFileSync(P.ledger, `\n${L.join('\n')}\n`, 'utf8');
    return id;
  } finally { try { fs.unlinkSync(lock); } catch { /* already gone */ } }
}

// ───────────────────────────────────────────────────────────── recall ─────
function tokens(s) {
  const t = s.toLowerCase(); const out = t.match(/[a-z0-9_.-]{2,}/g) || [];
  for (const seg of t.replace(/[^\u4e00-\u9fff]+/g, ' ').split(' ').filter(Boolean)) { if (seg.length === 1) out.push(seg); for (let i = 0; i < seg.length - 1; i += 1) out.push(seg.slice(i, i + 2)); }
  return out;
}
function bm25(docs, q) {
  const D = docs.map(tokens); const N = D.length || 1; const avg = D.reduce((a, d) => a + d.length, 0) / N || 1;
  const df = new Map(); for (const d of D) for (const w of new Set(d)) df.set(w, (df.get(w) || 0) + 1);
  const qs = [...new Set(tokens(q))];
  return D.map((d) => { const tf = new Map(); for (const w of d) tf.set(w, (tf.get(w) || 0) + 1); let s = 0; for (const w of qs) { const f = tf.get(w); if (!f) continue; const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5)); s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.length / avg)); } return s; });
}
async function embed(texts) {
  const { host, model } = cfg().ollama;
  const r = await fetch(`${host}/api/embed`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, input: texts }), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`ollama ${r.status}`);
  return (await r.json()).embeddings;
}
async function semantic(entries, q) {
  try {
    const cache = fs.existsSync(P.vectors) ? JSON.parse(fs.readFileSync(P.vectors, 'utf8')) : {};
    const key = (e) => crypto.createHash('sha1').update(`${e.kind}:${e.text}`).digest('hex').slice(0, 16);
    const need = entries.filter((e) => !cache[key(e)]);
    for (let i = 0; i < need.length; i += 16) { const b = need.slice(i, i + 16); (await embed(b.map((e) => `${e.kind === 'lesson' ? 'lesson (a mistake to avoid): ' : ''}${e.text}`))).forEach((v, j) => { cache[key(b[j])] = v; }); }
    if (need.length) { fs.mkdirSync(path.dirname(P.vectors), { recursive: true }); fs.writeFileSync(P.vectors, JSON.stringify(cache)); }
    const [qv] = await embed([q]);
    return entries.map((e) => { const v = cache[key(e)]; let d = 0, x = 0, y = 0; for (let i = 0; i < v.length; i += 1) { d += v[i] * qv[i]; x += v[i] * v[i]; y += qv[i] * qv[i]; } return d / Math.sqrt(x * y || 1); });
  } catch { return null; }
}
async function recall(q, { kind, all, top = 8 } = {}) {
  let es = liveLedger().filter((e) => (all || !e.dead) && (!kind || e.kind === kind));
  if (!es.length) return [];
  if (!q) return es.slice(-top).reverse().map((e) => ({ e, s: 1 }));
  const kw = bm25(es.map((e) => e.text), q); const km = Math.max(...kw, 1e-9);
  const sv = await semantic(es, q);
  const mm = (a) => { const lo = Math.min(...a), hi = Math.max(...a); return a.map((v) => (hi > lo ? (v - lo) / (hi - lo) : 0)); };
  const svn = sv && mm(sv);
  const lessonQ = /mistake|pitfall|lesson|wrong|坑|教训|踩|错/i.test(q);
  return es.map((e, i) => ({ e, s: (svn ? 0.6 * svn[i] + 0.4 * kw[i] / km : kw[i] / km) * (lessonQ && e.kind === 'lesson' ? 1.4 : 1), sem: sv?.[i] }))
    .filter((x) => x.s > 0.2).sort((a, b) => b.s - a.s).slice(0, top);
}

// ───────────────────────────────────────────────────────────── proposals ──
function parseProposal(file) {
  const md = fs.readFileSync(path.join(P.proposals, file), 'utf8');
  const tool = (/^- tool:\s*(.+)$/m.exec(md) || [])[1] || '';
  return { file, tool, items: md.split(/^### /m).slice(1).map((b) => {
    const f = (k) => ((new RegExp(`^- ${k}:[ \\t]*(.*)$`, 'm')).exec(b) || [])[1]?.trim() || '';
    return { kind: f('kind'), body: f('text'), source: f('source'), origin: f('origin') };
  }).filter((x) => x.kind && x.body) };
}
function listProposals() { return fs.existsSync(P.proposals) ? fs.readdirSync(P.proposals).filter((f) => f.endsWith('.md') && !f.endsWith('.receipt.md') && !f.startsWith('checklist-') && !f.includes('.sync-conflict-')).sort() : []; }
function reviewLog() { return fs.existsSync(P.reviewLog) ? fs.readFileSync(P.reviewLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; }
function pendingProposals() {
  const log = reviewLog();
  return listProposals().map(parseProposal).map((p) => ({ ...p, decided: new Set(log.filter((r) => r.file === p.file && r.decision !== 'skip').map((r) => r.item)) }))
    .filter((p) => p.items.some((_, i) => !p.decided.has(i + 1)));
}

// ───────────────────────────────────────────────────────────── handoff ────
const HF = ['id', 'status', 'owner', 'updated', 'goal', 'next', 'blocker', 'files', 'accept'];
// Optional header fields — rendered only when set, so older files stay byte-identical.
// They give machine-readable facts (which board, which role, a question for the
// owner) a formal home instead of smuggling them into Log as `meta:` strings.
const HF_OPT = ['board', 'role', 'ask', 'parent'];
const OPEN = ['active', 'waiting', 'blocked'];
function parseListBlocks(secText, markerRe, stripRe) {
  const rawNotes = []; const blocks = [];
  for (const l of secText.split('\n')) {
    if (markerRe.test(l)) blocks.push([l]);
    else if (blocks.length) blocks[blocks.length - 1].push(l);
    else if (l.trim() && !/^\((none|none yet)\)$/.test(l.trim())) rawNotes.push(l);
  }
  const items = blocks.map((b) => {
    const lines = [...b]; while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
    return [lines[0].replace(stripRe, '').replace(/^[ \t]/, ''), ...lines.slice(1)].join('\n');
  });
  return { raw: rawNotes.join('\n').trim(), items };
}
function hParse(file) {
  const t = fs.readFileSync(file, 'utf8');
  const h = { file, mtime: fs.statSync(file).mtimeMs, title: ((/^#\s*Handoff:\s*(.+)$/m.exec(t)) || [])[1]?.trim() || path.basename(file, '.md'), f: {} };
  for (const k of HF) h.f[k] = ((new RegExp(`^- ${k}:[ \\t]*(.*)$`, 'm')).exec(t) || [])[1]?.trim() || '';
  for (const k of HF_OPT) { const v = ((new RegExp(`^- ${k}:[ \\t]*(.*)$`, 'm')).exec(t) || [])[1]?.trim(); if (v) h.f[k] = v; }
  const sec = (n) => ((new RegExp(`^## ${n}[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm')).exec(t) || [])[1] || '';
  const d = parseListBlocks(sec('Done'), /^- \[[xX]\]/, /^- \[[xX]\]/);
  const td = parseListBlocks(sec('Todo'), /^- \[ \]/, /^- \[ \]/);
  const lg = parseListBlocks(sec('Log'), /^- /, /^- /);
  h.doneRaw = d.raw; h.done = d.items;
  h.todoRaw = td.raw; h.todo = td.items;
  h.logRaw = lg.raw; h.log = lg.items;
  return h;
}
function listLines(raw, items, marker, emptyText) {
  const body = items.map((x) => `${marker}${x}`);
  if (raw && body.length) return [raw, '', ...body];
  if (raw) return [raw];
  return body.length ? body : (emptyText ? [emptyText] : []);
}
function hRender(h) {
  return [`# Handoff: ${h.title}`, '', ...HF.map((k) => `- ${k}: ${h.f[k] || (k === 'blocker' ? 'none' : '')}`),
    ...HF_OPT.filter((k) => h.f[k]).map((k) => `- ${k}: ${h.f[k]}`), '',
    '## Done', ...listLines(h.doneRaw, h.done, '- [x] ', '(none yet)'), '',
    '## Todo', ...listLines(h.todoRaw, h.todo, '- [ ] ', '(none)'), '',
    '## Log (append-only)', ...listLines(h.logRaw, h.log, '- ', ''), ''].join('\n');
}
const hAll = () => (fs.existsSync(P.handoff) ? fs.readdirSync(P.handoff).filter((f) => f.endsWith('.md') && f !== 'README.md' && !f.includes('.sync-conflict-')).map((f) => hParse(path.join(P.handoff, f))) : []);
function hFind(q) {
  if (!q) die('which handoff? (id or part of the title)');
  const hit = hAll().filter((h) => h.f.id === q || h.title.includes(q) || path.basename(h.file).includes(q));
  if (hit.length !== 1) die(hit.length ? `"${q}" matches ${hit.length}: ${hit.map((h) => h.f.id).join(', ')}` : `no handoff "${q}"`);
  return hit[0];
}
// Keep the active handoff small enough to read in one screen: oldest log
// entries move verbatim to handoff/_archive/<file>.md — nothing is deleted.
const HANDOFF_LOG_MAX = 15;
function hSave(h, expect) {
  if (expect !== undefined && fs.statSync(h.file).mtimeMs !== expect) die('someone else changed this handoff after you read it — show it again, then retry', 3);
  const cur = fs.existsSync(h.file) ? fs.readFileSync(h.file, 'utf8') : '';
  // Extra sections written by hand (cross-check notes, context, …) are kept
  // verbatim at the end of the file — an update never drops text it doesn't model.
  const extras = cur.split(/^## /m).slice(1).filter((b) => !/^(Done|Todo|Log)\b/.test(b)).map((b) => `## ${b.replace(/\s+$/, '')}`);
  const render = () => `${[hRender(h).replace(/\s+$/, ''), ...extras].join('\n\n')}\n`;
  if (CRED.test(render())) die('looks like a secret — handoffs are read by many tools, refusing', 3);
  if (h.log.length > HANDOFF_LOG_MAX) {
    const overflow = h.log.slice(0, h.log.length - HANDOFF_LOG_MAX);
    h.log = h.log.slice(-HANDOFF_LOG_MAX);
    const archiveDir = path.join(P.handoff, '_archive');
    fs.mkdirSync(archiveDir, { recursive: true });
    const base = path.basename(h.file);
    fs.appendFileSync(path.join(archiveDir, base), `\n<!-- compacted ${stamp()} — ${overflow.length} log entr${overflow.length === 1 ? 'y' : 'ies'} moved from handoff/${base}, nothing deleted -->\n${overflow.map((x) => `- ${x}`).join('\n')}\n`, 'utf8');
    const pointer = `(earlier log archived — see handoff/_archive/${base})`;
    h.logRaw = h.logRaw && !h.logRaw.includes(pointer) ? `${pointer}\n${h.logRaw}` : pointer;
  }
  atomicWrite(h.file, render());
}

// ───────────────────────────────────────────────────────────── board ─────
// "The chair's desk" — a human-friendly, cross-device status page per
// project, layered on top of the ledger/handoff machinery above. It does
// not replace them: the ledger stays the cross-project append-only memory;
// handoffs stay the single-piece-of-work baton with a history log. `board`
// is the daily surface — open it every morning, see every project at a
// glance, write a new instruction, and any agent that opens the project
// later picks it up from there.
//
// One file per project: board/<slug>.md, four fixed sections:
//   Where things stand   — agent writes; OVERWRITTEN each close (a pointer,
//                           not a log — history lives in handoffs)
//   Next                  — agent writes; owner can edit it directly too
//   Owner's word           — OWNER-ONLY. Agents never write, edit, delete or
//                           "clean up" this section, under any circumstance.
//                           This is the one hard boundary in the whole file.
//   This session's output — agent appends a link per session, newest last
//
// Concurrency: overwriting "Where things stand"/"Next" is correct, not a
// bug — they are current-state pointers. The one real race is two agents
// opening the same project the same day. `board open` prints the file's
// mtime; `board close --expect <mtime>` refuses to overwrite if the file
// changed since, and appends a conflict note under "This session's output"
// instead of clobbering — same shape as the `handoff` lease check above,
// reused rather than reinvented.
const BOARD_SECTIONS = ['Where things stand', 'Next', "Owner's word", "This session's output"];
const boardSlug = (s) => String(s).trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').slice(0, 60);
const boardFile = (name) => path.join(BOARD_DIR, `${boardSlug(name)}.md`);
function boardTemplate(name, dpath) {
  return [`# ${name}`, '', `- dpath: ${dpath || '(not linked yet — set with --dpath "<D: path>")'}`, '- updated: (never)', '- updated-by: —', '',
    `## ${BOARD_SECTIONS[0]}`, '(nothing yet — the next agent to work on this writes here at close)', '',
    `## ${BOARD_SECTIONS[1]}`, '(nothing yet)', '',
    `## ${BOARD_SECTIONS[2]}`, 'Write anything here — new instructions, a prompt, a direction change. Agents only read this section; they never edit, delete, or summarize it. Prefix your own lines with a date.', '',
    `## ${BOARD_SECTIONS[3]}`, '(none yet)', ''].join('\n');
}
function parseBoardSections(text) {
  // Only the four canonical headings in canonical order split the file. A `## …`
  // line the owner writes inside "Owner's word" — even one named like an earlier
  // section such as `## Next` — must stay literal text, never become a boundary.
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^##\\s+(${BOARD_SECTIONS.map(esc).join('|')})\\s*$`, 'gm');
  const all = []; let m;
  while ((m = re.exec(text)) !== null) all.push({ name: m[1].trim(), start: m.index, headEnd: re.lastIndex });
  const marks = [];
  for (const name of BOARD_SECTIONS) {
    const after = marks.length ? marks[marks.length - 1].headEnd : 0;
    const hit = all.find((x) => x.name === name && x.start >= after);
    if (hit) marks.push(hit);
  }
  const out = {};
  if (marks.length) {
    const pre = text.slice(0, marks[0].start).split('\n').filter((l) => !/^#\s+/.test(l) && !/^- (dpath|updated|updated-by):/.test(l)).join('\n').trim();
    if (pre) out.__preamble = pre;
  }
  for (let i = 0; i < marks.length; i += 1) { const end = i + 1 < marks.length ? marks[i + 1].start : text.length; out[marks[i].name] = text.slice(marks[i].headEnd, end).replace(/^\r?\n/, '').replace(/\s+$/, ''); }
  return out;
}
function renderBoard(name, meta, sections) {
  const L = [`# ${name}`, '', `- dpath: ${meta.dpath || '—'}`, `- updated: ${meta.updated || '(never)'}`, `- updated-by: ${meta.by || '—'}`, ''];
  if (sections.__preamble) L.push(sections.__preamble, '');
  for (const s of BOARD_SECTIONS) L.push(`## ${s}`, (sections[s] || '').trim() || '(empty)', '');
  return L.join('\n');
}
function readBoardMeta(text) {
  const f = (k) => ((new RegExp(`^- ${k}:[ \\t]*(.*)$`, 'm')).exec(text) || [])[1]?.trim() || '';
  return { dpath: f('dpath'), updated: f('updated'), by: f('updated-by') };
}
function boardList() { return fs.existsSync(BOARD_DIR) ? fs.readdirSync(BOARD_DIR).filter((f) => f.endsWith('.md') && !f.startsWith('.') && f !== 'README.md' && !f.includes('.sync-conflict-')).map((f) => f.replace(/\.md$/, '')) : []; }

// "This session's output" only ever grows (append-only), so without a cap it
// would eventually dominate the context an agent loads on open/close. Keep the
// most recent N entries inline; move older ones verbatim — nothing is deleted —
// to board/_archive/<slug>.md, which no agent reads unless it asks for history.
const BOARD_LOG_MAX = 20;
function compactBoardLog(slug, sec) {
  // Group each bullet with its continuation lines/sub-bullets. Free-text notes
  // stay inline in the board and are never swept into the archive or dropped.
  const raw = (sec[BOARD_SECTIONS[3]] || '').split('\n').filter((l) => !l.startsWith('(earlier entries archived —'));
  const notes = []; const blocks = [];
  for (const l of raw) {
    if (l.startsWith('- ')) blocks.push([l]);
    else if (blocks.length) blocks[blocks.length - 1].push(l);
    else if (l.trim() && l.trim() !== '(none yet)') notes.push(l);
  }
  const items = blocks.map((b) => { const lines = [...b]; while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop(); return lines.join('\n'); });
  if (items.length <= BOARD_LOG_MAX) return;
  const overflow = items.slice(0, items.length - BOARD_LOG_MAX);
  const kept = items.slice(items.length - BOARD_LOG_MAX);
  const archiveDir = path.join(BOARD_DIR, '_archive');
  fs.mkdirSync(archiveDir, { recursive: true });
  const archiveFile = path.join(archiveDir, `${slug}.md`);
  const header = `<!-- compacted ${stamp()} — ${overflow.length} entr${overflow.length === 1 ? 'y' : 'ies'} moved from board/${slug}.md, nothing deleted -->`;
  fs.appendFileSync(archiveFile, `\n${header}\n${overflow.join('\n')}\n`, 'utf8');
  sec[BOARD_SECTIONS[3]] = [...notes, `(earlier entries archived — see board/_archive/${slug}.md)`, '', ...kept].join('\n');
}

// Concurrency, fixed at the root: a whole-file mtime check treated an
// append-only `--link` by another agent as a conflict, wrote an English
// CONFLICT note into the board and exited non-zero — so callers retried and
// the note duplicated, while `board open` never showed it. Now:
//   · conflict = the two current-state sections (Where/Next) actually changed
//     since the caller's snapshot (tracked by hash in .chairbook/board-state.json);
//   · `--link` always appends, it can never conflict;
//   · a real conflict parks now/next in board/_pending/<slug>.md, surfaced at
//     the top of the next `board open`, consumed into the archive on the next
//     successful state close. No note in the board, no error-code retry loop.
const stateFile = HOME && path.join(HOME, '.chairbook', 'board-state.json');
const boardHash = (sec) => crypto.createHash('sha1').update(`${(sec[BOARD_SECTIONS[0]] || '').trim()}\n${(sec[BOARD_SECTIONS[1]] || '').trim()}`).digest('hex').slice(0, 12);
function stateJournal() { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } }
function recordState(slugName, mtime, hash) {
  const j = stateJournal(); const list = (j[slugName] || []).filter((e) => e.mtime !== mtime);
  list.push({ mtime, hash }); j[slugName] = list.slice(-30);
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  atomicWrite(stateFile, JSON.stringify(j));
}
const pendingFile = (slugName) => path.join(BOARD_DIR, '_pending', `${slugName}.md`);

// ───────────────────────────────────────────────────────────── start card ─
const Q5 = [['Doing', 'What are we doing'], ['Done so far', 'How far along'], ['Blocked on', 'Where are we stuck'], ['Next', "What's next"], ['Not doing', 'Decided not to do']];
function card() {
  const L = [`# Start card (generated ${stamp()} — do not edit)`, 'Read this and you can start. Look things up when needed; do not read whole archives.', ''];
  if (fs.existsSync(P.roadmap)) {
    const r = fs.readFileSync(P.roadmap, 'utf8'); L.push('## Five questions');
    for (const [h, q] of Q5) { const m = new RegExp(`^## ${h}[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(r); if (m) L.push(`**${q}**`, m[1].trim()); }
  } else L.push('(no ROADMAP.md yet)');
  const open = hAll().filter((h) => OPEN.includes(h.f.status)).sort((a, b) => ({ active: 0, waiting: 1, blocked: 2 }[a.f.status] - { active: 0, waiting: 1, blocked: 2 }[b.f.status]) || b.mtime - a.mtime);
  L.push('', '## Work in progress (handoffs)');
  L.push(...(open.length ? open.slice(0, 4).map((h) => `- [${h.f.status}] ${h.title} (${h.f.id}, owner ${h.f.owner || '—'}) → next: ${h.f.next}${h.f.blocker && h.f.blocker !== 'none' ? `; blocked: ${h.f.blocker}` : ''}`) : ['(none)']));
  const pend = pendingProposals(); const n = pend.reduce((a, p) => a + p.items.length - p.decided.size, 0);
  if (n) L.push('', `${n} proposal item(s) waiting for the owner — \`chairbook review\`. Agents never approve.`);
  const boards = boardList().map((slug) => { const t = fs.readFileSync(boardFile(slug), 'utf8'); const meta = readBoardMeta(t); const sec = parseBoardSections(t); const where = flat(sec[BOARD_SECTIONS[0]] || ''); const never = !meta.updated || meta.updated === '(never)'; const empty = never || !where || where.startsWith('(nothing yet'); return `- ${slug}: ${never ? 'never written' : `updated ${meta.updated}${meta.by ? ` by ${meta.by}` : ''}`}${empty ? ' — empty' : ` — ${clip(where, 90)}`}`; });
  if (boards.length) L.push('', '## Boards (per-project status — `chairbook board open --project "<name>"`)', ...boards);
  const lessons = liveLedger().filter((e) => e.kind === 'lesson' && !e.dead).slice(-5).reverse();
  if (lessons.length) L.push('', '## Recent lessons', ...lessons.map((e) => `- ${e.id} ${clip(e.text, 110)}`));
  L.push('', '## Before you stop', '1. Work in progress → `chairbook handoff update <id> --by <tool> --done … --next …` (or edit handoff/*.md by hand)',
    '2. Working on a board project → `chairbook board close --project "<name>" --by <tool> --now "…" --next "…" --link "…"` (pass `--expect <mtime>` from `board open`)',
    '3. Worth keeping (≤5, with source) → `chairbook propose …` — proposals only, the owner approves',
    '4. Never edit memory/ledger.md by hand, touch a board\'s "Owner\'s word", delete files, run git, or write secrets');
  return L.join('\n');
}
const refreshCard = () => { try { fs.writeFileSync(P.card, `${card()}\n`, 'utf8'); } catch { /* best effort */ } };

// ───────────────────────────────────────────────────────────── stdin (sync, Windows-safe) ─
let inBuf = ''; const dec = new StringDecoder('utf8');
function ask(q) {
  process.stdout.write(q);
  for (;;) {
    const nl = inBuf.indexOf('\n'); if (nl >= 0) { const l = inBuf.slice(0, nl).replace(/\r$/, ''); inBuf = inBuf.slice(nl + 1); return l; }
    const b = Buffer.alloc(4096); let n = 0;
    try { n = fs.readSync(0, b, 0, b.length, null); } catch (e) { if (e.code === 'EAGAIN') continue; if (e.code !== 'EOF') throw e; }
    if (!n) { if (inBuf) { const l = inBuf; inBuf = ''; return l; } return null; }
    inBuf += dec.write(b.subarray(0, n));
  }
}

// ───────────────────────────────────────────────────────────── commands ───
const cmd = A._[0];
const by = one(A.by);
const needBy = () => { if (typeof by !== 'string') die('--by <tool> is required (who is writing: claude-code, kiro, qoder…)'); };

async function main() {
  if (!cmd || cmd === 'help' || A.help) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 20).join('\n').replace(/^\/\/ ?/gm, '')); return; }

  if (cmd === 'init') {
    const tplDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'template');
    if (fs.existsSync(path.join(HOME, '.chairbook'))) die(`already a chairbook workspace: ${HOME}`);
    fs.mkdirSync(HOME, { recursive: true });
    const copy = (src, dst) => { for (const e of fs.readdirSync(src, { withFileTypes: true })) { const s = path.join(src, e.name); const d = path.join(dst, e.name); if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); copy(s, d); } else if (!fs.existsSync(d)) fs.copyFileSync(s, d); } };
    if (fs.existsSync(tplDir)) copy(tplDir, HOME);
    for (const d of ['.chairbook', 'memory', 'proposals', 'handoff', 'board']) fs.mkdirSync(path.join(HOME, d), { recursive: true });
    if (!fs.existsSync(path.join(HOME, '.chairbook', 'config.json'))) fs.writeFileSync(path.join(HOME, '.chairbook', 'config.json'), JSON.stringify({ owner: one(A.owner) || 'owner', leaseHours: 2, ollama: { host: 'http://127.0.0.1:11434', model: 'bge-m3' } }, null, 2));
    if (!fs.existsSync(path.join(HOME, 'memory', 'ledger.md'))) fs.writeFileSync(path.join(HOME, 'memory', 'ledger.md'), '# Ledger — append-only. Write with `chairbook add` / `chairbook review`, never by hand.\n', 'utf8');
    // One-page relay card for desktop apps that can read/write files but cannot
    // run a terminal (issues #9, #11). Rendered from the template with this
    // workspace's real path so the copy-paste prompts work out of the box.
    const dcSrc = path.join(tplDir, 'DESKTOP_CARD.md');
    if (fs.existsSync(dcSrc)) {
      const cardText = fs.readFileSync(dcSrc, 'utf8').replace(/\{\{WORKSPACE\}\}/g, HOME).replace(/\{\{OWNER\}\}/g, one(A.owner) || '老板');
      atomicWrite(path.join(HOME, 'DESKTOP_CARD.md'), cardText);
    }
    console.log(`✓ chairbook workspace ready: ${HOME}\n  Next: point every agent at AGENTS.md (most tools read it automatically); desktop apps that cannot run commands read DESKTOP_CARD.md (copy-paste start/stop prompts inside). Then \`chairbook start --write\` and \`chairbook waiting --write\`.`);
    return;
  }

  if (cmd === 'start') { const c = card(); if (A.write) { refreshCard(); console.log(`✓ wrote ${P.card}`); } else console.log(c); return; }

  if (cmd === 'waiting') {
    // Read-only one-page digest of everything waiting on the owner (issue #13).
    // Zero model calls: only reads board/, handoff/, proposals/ and the review log.
    const days = Number(one(A.days)) > 0 ? Number(one(A.days)) : 7;
    const L = [`# 待我拍板（生成 ${stamp()} · 只读摘要，零模型调用）`, ''];
    const counts = { proposals: 0, parked: 0, handoffs: 0, results: 0 };

    // 1) proposals waiting for review
    const pend = pendingProposals();
    if (pend.length) {
      L.push('## 待审提案（等你批准）');
      for (const p of pend) {
        const open = p.items.map((it, i) => ({ it, n: i + 1 })).filter((x) => !p.decided.has(x.n));
        counts.proposals += open.length;
        L.push(`- \`proposals/${p.file}\`（来自 ${p.tool || '—'}，${open.length} 条）`);
        for (const { it, n } of open) L.push(`  - #${n} [${it.kind}] ${clip(flat(it.body), 110)}${it.source ? ` — 出处：${clip(flat(it.source), 60)}` : ''}`);
      }
      L.push('', '  怎么处理：`chairbook review`（逐条 y/n），或 `chairbook review --export` 在任意 Markdown 编辑器里打勾（`[x]` 批准 / `[n]` 拒绝 / `[ ]` 稍后）再 `chairbook review --apply <清单文件>`。', '');
    }

    // 1b) external memory engine: pending proposals live in the external memory
    // system, not in this workspace's proposals/ — the digest must still show them.
    const mc = memCfg();
    if (mc.engine === 'external') {
      let eng = null;
      try { eng = createEngine({ workspace: HOME, config: mc }); } catch (e) {
        L.push('## 外挂记忆库待审提案（等你批准）', `- 读取失败：${clip(flat(String(e.message || e)), 160)}`, '');
      }
      if (eng) {
        const reviewScript = path.join(eng.paths.home, 'review.mjs');
        const r = runNode(reviewScript, ['--list'], { env: eng.env });
        const m = /待审\s*(\d+)\s*份[^\n]*?(\d+)\s*条/.exec(r.stdout || '');
        if (m && Number(m[1]) > 0) {
          counts.proposals += Number(m[2]);
          L.push('## 外挂记忆库待审提案（等你批准）', `- ${m[1]} 份提案单，共 ${m[2]} 条（${eng.paths.proposalDir}）`, '', `  怎么处理：\`node "${reviewScript}"\` 逐条 y/n，或 \`--export\` 导出清单打勾后 \`--apply\`。`, '');
        } else if (r.code !== 0) {
          L.push('## 外挂记忆库待审提案（等你批准）', `- 读取失败：${clip(flat(r.stderr || r.error || r.stdout || ''), 160)}`, '');
        }
      }
    }

    // 2) parked board updates (appended by other agents after a newer close)
    const pendDir = path.join(BOARD_DIR || '', '_pending');
    const parked = BOARD_DIR && fs.existsSync(pendDir) ? fs.readdirSync(pendDir).filter((f) => f.endsWith('.md')) : [];
    if (parked.length) {
      L.push('## 看板停放更新（已暂存，没覆盖别人的进展）');
      for (const f of parked) {
        const slugName = f.replace(/\.md$/, '');
        const raw = fs.readFileSync(path.join(pendDir, f), 'utf8');
        const blocks = raw.split(/^### /m).slice(1);
        if (!blocks.length) { L.push(`- 看板「${slugName}」：${clip(flat(raw), 160)}`); counts.parked += 1; continue; }
        for (const b of blocks) {
          const lines = b.split('\n').map((x) => x.trim()).filter(Boolean);
          const head = lines.shift() || '';
          counts.parked += 1;
          L.push(`- 看板「${slugName}」· ${head}：${clip(flat(lines.join(' · ')), 180)}`);
        }
      }
      L.push('', '  怎么处理：`chairbook board open --project "<项目名>"` 看全文；下次成功收工（带 `--now/--next`）会自动把它合并归档。', '');
    }

    // 3) blocked handoffs and anything with an ask for the owner
    const openH = hAll().filter((h) => OPEN.includes(h.f.status));
    const needs = openH.filter((h) => ['blocked', 'waiting'].includes(h.f.status) || h.f.ask || (h.f.blocker && h.f.blocker !== 'none'));
    if (needs.length) {
      L.push('## 等你拍板 / 被卡住的交接单');
      for (const h of needs) {
        const bits = [`[${h.f.status}] ${h.title}（${h.f.id}，owner ${h.f.owner || '—'}${h.f.board ? `，看板 ${h.f.board}` : ''}）`];
        if (h.f.ask) bits.push(`问：${h.f.ask}`);
        if (h.f.blocker && h.f.blocker !== 'none') bits.push(`卡在：${h.f.blocker}`);
        L.push(`- ${bits.join(' — ')}`);
        L.push(`  next: ${h.f.next || '—'}`);
        counts.handoffs += 1;
      }
      L.push('', '  怎么处理：`chairbook handoff show <id>` 看全文；回答用 `chairbook handoff update <id> --by <你> --status active --ask "" --log "老板答复：…"` 把单子恢复进行中。', '');
    }

    // 4) recent deliverables (handoffs closed within N days), with file existence
    const recent = hAll().map((h) => {
      const t = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(h.f.updated || '');
      const when = t ? new Date(`${t[1]}T${t[2]}:00`).getTime() : NaN;
      return { h, age: Number.isFinite(when) ? (Date.now() - when) / 864e5 : Infinity };
    }).filter((x) => x.h.f.status === 'done' && x.age <= days).sort((a, b) => String(b.h.f.updated).localeCompare(String(a.h.f.updated)));
    if (recent.length) {
      L.push(`## 近 ${days} 天新成果`);
      for (const { h } of recent) {
        const sum = (h.f.next || '').replace(/^done\s*[—-]\s*/i, '');
        const files = (h.f.files || '').split(';').map((s) => s.trim()).filter(Boolean);
        const fdesc = files.length ? files.map((f) => `${f}（${fs.existsSync(f) ? '存在' : '缺失'}）`).join('；') : '未登记成果文件';
        L.push(`- ${h.title}（${h.f.id}，${h.f.owner || '—'}，${h.f.updated}）：${clip(sum || '（无摘要）', 140)}`);
        L.push(`  成果：${fdesc}`);
        counts.results += 1;
      }
      L.push('');
    }

    if (!counts.proposals && !counts.parked && !counts.handoffs && !counts.results) L.push('（现在没有等你拍板的事）', '');
    const summary = `待审提案 ${counts.proposals} 条 · 等拍板/阻塞交接单 ${counts.handoffs} 件 · 看板停放更新 ${counts.parked} 段 · 近 ${days} 天新成果 ${counts.results} 件`;
    if (A.write) {
      atomicWrite(path.join(HOME, 'INBOX.md'), `${L.join('\n').trim()}\n`);
      console.log(`✓ wrote ${path.join(HOME, 'INBOX.md')} — ${summary}`);
    } else { console.log(L.join('\n').trim()); }
    return;
  }

  if (cmd === 'recall') {
    const eng = externalEngine();
    if (eng) { pipeOut(eng.recall(A._.slice(1).join(' '), { lessons: one(A.kind) === 'lesson', all: !!A.all, id: one(A.id), file: one(A.file) })); return; }
    const q = A._.slice(1).join(' ');
    const kind = one(A.kind);
    const res = await recall(q, { kind, all: !!A.all, top: Number(one(A.top)) || 8 });
    if (!res.length) { console.log('nothing found'); return; }
    for (const { e, s, sem } of res) console.log(`${e.id} [${e.kind}]${e.dead ? ' (superseded)' : ''} ${s.toFixed(2)}${sem !== undefined ? ` sem ${sem.toFixed(2)}` : ''}\n  ${clip(e.text, 140)}\n  source: ${clip(e.source, 100)}`);
    return;
  }

  if (cmd === 'add') {
    const eng = externalEngine();
    if (eng) {
      pipeOut(eng.add({
        item: { kind: one(A.kind), body: one(A.body), source: one(A.source), origin: one(A.origin), by: by || cfg().owner, approved: `${cfg().owner} ${today()}`, supersedes: one(A.supersedes) },
        allowDirectWrite: !!A['allow-direct-write'],
      }));
      return;
    }
    const id = append({ kind: one(A.kind), text: one(A.body), source: one(A.source), origin: one(A.origin), by: by || cfg().owner, approved: `${cfg().owner} ${today()}`, supersedes: one(A.supersedes) });
    console.log(`✓ ${id}`); refreshCard(); return;
  }

  if (cmd === 'propose') {
    const who = one(A.tool) || by;
    if (typeof who !== 'string') die('--tool <tool> is required (who is proposing: claude-code, kiro, qoder…)');
    const kinds = many(A.kind), bodies = many(A.body), sources = many(A.source), origins = many(A.origin);
    if (!kinds.length || kinds.length !== bodies.length || kinds.length !== sources.length) die('give --kind --source --body once per item (same count)');
    if (kinds.length > 5) die('at most 5 items per proposal — keep only what is worth keeping');
    const items = kinds.map((k, i) => ({ kind: k, body: bodies[i], source: sources[i], origin: k === 'preference' ? (origins.shift() || 'agent-inferred') : '' }));
    for (const it of items) { if (!KINDS.includes(it.kind)) die(`kind must be ${KINDS.join('/')}`); if (CRED.test(it.body + it.source)) die('looks like a secret — refusing', 3); }
    const eng = externalEngine();
    if (eng) { pipeOut(eng.propose({ tool: who, items })); return; }
    const dups = await Promise.all(items.map(async (it) => (await recall(it.body, { top: 1 })).find((x) => x.sem !== undefined && x.sem >= 0.72)));
    const name = `${today()}-${slug(who)}-${slug(items[0].body.slice(0, 20))}.md`;
    const L = [`# Proposal`, '', `- tool: ${who}`, `- created: ${stamp()}`, ''];
    items.forEach((it, i) => { L.push(`### ${i + 1}. ${clip(it.body, 40)}`, `- kind: ${it.kind}`, `- text: ${flat(it.body)}`, `- source: ${flat(it.source)}`); if (it.origin) L.push(`- origin: ${it.origin}`); if (dups[i]) L.push(`- possible duplicate: ${dups[i].e.id} (${dups[i].sem.toFixed(2)})`); L.push(''); });
    if (A['dry-run']) { console.log(L.join('\n')); return; }
    fs.mkdirSync(P.proposals, { recursive: true });
    const file = path.join(P.proposals, fs.existsSync(path.join(P.proposals, name)) ? name.replace(/\.md$/, `-${Date.now() % 1e5}.md`) : name);
    fs.writeFileSync(file, L.join('\n'), 'utf8');
    console.log(`✓ proposal written: ${path.relative(HOME, file)} (${items.length} item(s)) — the owner approves with \`chairbook review\``);
    refreshCard(); return;
  }

  if (cmd === 'review') {
    const eng = externalEngine();
    if (eng) {
      // The external memory system owns its own review flow — route to it unchanged.
      if (A.list) { pipeOut(runNode(path.join(eng.paths.home, 'review.mjs'), ['--list'], { env: eng.env })); return; }
      if (A.export) { pipeOut(eng.exportChecklist(typeof A.export === 'string' ? A.export : path.join(eng.paths.proposalDir, `审批清单-${today()}.md`))); return; }
      if (typeof A.apply === 'string') { pipeOut(eng.applyChecklist(A.apply, { dryRun: !!A['dry-run'] })); return; }
      console.log('external memory engine — run `chairbook review --list` to see what is waiting, then approve through the external system\'s own flow (`--export` / `--apply` work too).');
      return;
    }
    const DRY = !!A['dry-run']; const owner = cfg().owner;
    const record = (p, idx, it, decision, id) => { if (!DRY) fs.appendFileSync(P.reviewLog, `${JSON.stringify({ at: new Date().toISOString(), file: p.file, item: idx, decision, id: id || null, kind: it.kind, text: clip(it.body, 100) })}\n`); return { item: idx, decision, id, it }; };
    const write = (p, it) => (DRY ? '(dry-run)' : append({ kind: it.kind, text: it.body, source: `${it.source}; proposal ${p.file}`, origin: it.origin, by: 'chairbook review', approved: `${owner} ${today()}` }));
    const receipt = (p, rows) => { if (DRY || !rows.length) return; fs.writeFileSync(path.join(P.proposals, p.file.replace(/\.md$/, '.receipt.md')), [`# Receipt: ${p.file}`, '', `- reviewed by ${owner}, ${today()}`, '', ...rows.map((r) => `- #${r.item} ${r.decision === 'yes' ? `approved → ${r.id}` : r.decision === 'no' ? 'rejected' : 'later'}: ${clip(r.it.body, 80)}`), ''].join('\n')); };
    const pend = pendingProposals();
    if (A.list) { if (!pend.length) console.log('nothing waiting'); for (const p of pend) console.log(`${p.file}  (${p.items.length - p.decided.size} item(s), from ${p.tool})`); return; }
    if (A.export) {
      const out = typeof A.export === 'string' ? A.export : path.join(P.proposals, `checklist-${today()}.md`);
      const L = ['# Review checklist', '', '> Mark `[x]` approve, `[n]` reject, leave `[ ]` for later. You may edit the text after `text:`. Then: `chairbook review --apply <this file>`', ''];
      for (const p of pend) { L.push(`## ${p.file}`, ''); p.items.forEach((it, i) => { if (p.decided.has(i + 1)) return; L.push(`<!-- item:${p.file}#${i + 1} -->`, `- [ ] (${it.kind}) text: ${it.body}`, `  - source: ${it.source}`, ''); }); }
      fs.writeFileSync(out, L.join('\n'), 'utf8'); console.log(`✓ checklist: ${out}`); return;
    }
    if (typeof A.apply === 'string') {
      const lines = fs.readFileSync(A.apply, 'utf8').split(/\r?\n/); const rowsBy = new Map();
      const decidedKeys = new Set(reviewLog().filter((r) => r.decision !== 'skip').map((r) => `${r.file}#${r.item}`));
      for (let i = 0; i < lines.length; i += 1) {
        const m = /^<!-- item:(.+)#(\d+) -->/.exec(lines[i]); if (!m) continue;
        const c = /^- \[( |x|X|n|N)\] \((fact|lesson|preference)\) text: (.+)$/.exec(lines[i + 1] || ''); if (!c || c[1] === ' ') continue;
        const p = parseProposal(m[1]); const idx = Number(m[2]); const dKey = `${m[1]}#${idx}`;
        if (decidedKeys.has(dKey) || !p.items[idx - 1]) { console.log(`· skip ${dKey} (${decidedKeys.has(dKey) ? 'already decided' : 'no such item'})`); continue; }
        decidedKeys.add(dKey);
        const it = { ...p.items[idx - 1], kind: c[2], body: c[3].trim() };
        const yes = c[1].toLowerCase() === 'x';
        const row = record(p, Number(m[2]), it, yes ? 'yes' : 'no', yes ? write(p, it) : null);
        console.log(`${yes ? '✓' : '·'} ${m[1]} #${m[2]} ${yes ? `→ ${row.id}` : 'rejected'}`);
        if (!rowsBy.has(m[1])) rowsBy.set(m[1], { p, rows: [] }); rowsBy.get(m[1]).rows.push(row);
      }
      for (const { p, rows } of rowsBy.values()) receipt(p, rows);
      if (!DRY) refreshCard(); return;
    }
    if (!pend.length) { console.log('nothing waiting'); return; }
    console.log(`${pend.length} proposal(s) waiting.${DRY ? ' [dry-run]' : ''}  y approve · n reject · e edit text · k change kind · s later · q quit`);
    for (const p of pend) {
      console.log(`\n━━ ${p.file} (from ${p.tool})`); const rows = [];
      for (let i = 0; i < p.items.length; i += 1) {
        if (p.decided.has(i + 1)) continue; const it = p.items[i];
        for (;;) {
          console.log(`\n  [${i + 1}] (${it.kind}) ${it.body}\n      source: ${it.source}`);
          const a = ask('  decision [y/n/e/k/s/q]: '); if (a === null || a.trim() === 'q') { receipt(p, rows); if (!DRY) refreshCard(); return; }
          const k = a.trim().toLowerCase();
          if (k === 'e') { const t = ask('  new text: '); if (t && t.trim()) it.body = t.trim(); continue; }
          if (k === 'k') { const t = (ask(`  kind (${KINDS.join('/')}): `) || '').trim(); if (KINDS.includes(t)) it.kind = t; if (it.kind === 'preference' && !it.origin) it.origin = 'agent-inferred'; continue; }
          if (k === 'y') { const id = write(p, it); console.log(`  ✓ ${id}`); rows.push(record(p, i + 1, it, 'yes', id)); break; }
          if (k === 'n') { rows.push(record(p, i + 1, it, 'no')); break; }
          if (k === 's') { rows.push(record(p, i + 1, it, 'skip')); break; }
        }
      }
      receipt(p, rows);
    }
    if (!DRY) refreshCard(); return;
  }

  if (cmd === 'handoff') {
    const sub = A._[1] || 'list'; const c = cfg();
    if (sub === 'list') { const hs = hAll().filter((h) => A.all || OPEN.includes(h.f.status)); if (!hs.length) console.log('no open handoffs'); for (const h of hs) console.log(`${h.f.id} [${h.f.status}] ${h.title}\n   next: ${h.f.next}  (owner ${h.f.owner}, updated ${h.f.updated})`); return; }
    if (sub === 'show') { console.log(fs.readFileSync(hFind(A._[2]).file, 'utf8')); return; }
    needBy();
    const line = (w) => `${stamp().slice(0, 16)} · ${by} · ${w}`;
    if (sub === 'new') {
      const title = one(A.title), goal = one(A.goal), next = one(A.next);
      if (![title, goal, next].every((x) => typeof x === 'string' && x.trim())) die('new needs --title --goal --next');
      fs.mkdirSync(P.handoff, { recursive: true });
      const d = today().replace(/-/g, ''); const n = hAll().filter((h) => h.f.id.startsWith(`H-${d}-`)).reduce((mx, h) => Math.max(mx, Number(h.f.id.split('-').pop()) || 0), 0) + 1;
      const h = { file: path.join(P.handoff, `${slug(title)}.md`), title, f: { id: `H-${d}-${String(n).padStart(2, '0')}`, status: typeof one(A.block) === 'string' ? 'blocked' : 'active', owner: by, updated: stamp(), goal, next, blocker: one(A.block) || 'none', files: one(A.files) || '', accept: one(A.accept) || '' }, done: [], todo: many(A.todo), log: [line(`created: ${goal}`)] };
      for (const k of HF_OPT) { const v = one(A[k]); if (typeof v === 'string' && v.trim()) h.f[k] = v.trim(); }
      if (fs.existsSync(h.file)) die(`exists: ${h.file}`);
      hSave(h); refreshCard(); console.log(`✓ ${h.f.id} ${path.relative(HOME, h.file)}`); return;
    }
    if (['update', 'claim', 'close'].includes(sub)) {
      const h = hFind(A._[2]); const before = h.mtime; const notes = [];
      if (sub === 'claim') {
        if (h.f.owner && h.f.owner !== by && Date.now() - h.mtime < c.leaseHours * 3600e3 && !A.force) die(`${h.f.owner} touched this ${Math.round((Date.now() - h.mtime) / 60000)} min ago and may still be working — confirm it stopped, then add --force`, 3);
        notes.push(`claimed (was ${h.f.owner || '—'})`); h.f.owner = by; if (h.f.status === 'waiting') h.f.status = 'active';
      }
      for (const d of many(A.done)) { const i = h.todo.findIndex((x) => x.includes(d) || d.includes(x)); const it = i >= 0 ? h.todo.splice(i, 1)[0] : d; h.done.push(it); notes.push(`done: ${it}`); }
      for (const t of many(A.todo)) { h.todo.push(t); notes.push(`todo: ${t}`); }
      if (typeof one(A.next) === 'string') { h.f.next = one(A.next); notes.push(`next → ${h.f.next}`); }
      if (typeof one(A.block) === 'string') { h.f.blocker = one(A.block); h.f.status = 'blocked'; notes.push(`blocked: ${h.f.blocker}`); }
      if (A.unblock) { h.f.blocker = 'none'; if (h.f.status === 'blocked') h.f.status = 'active'; notes.push('unblocked'); }
      if (typeof one(A.status) === 'string') { const st = one(A.status); if (!['active', 'waiting', 'blocked', 'done', 'dropped'].includes(st)) die(`status must be active|waiting|blocked|done|dropped (got "${st}")`); h.f.status = st; notes.push(`status → ${h.f.status}`); }
      if (typeof one(A.files) === 'string') { h.f.files = one(A.files); notes.push('files updated'); }
      for (const k of HF_OPT) { const v = one(A[k]); if (typeof v === 'string') { if (v.trim()) { h.f[k] = v.trim(); notes.push(`${k} → ${h.f[k]}`); } else if (h.f[k]) { delete h.f[k]; notes.push(`${k} cleared`); } } }
      if (sub === 'close') { const s = one(A.summary); if (typeof s !== 'string') die('close needs --summary'); h.f.status = A.drop ? 'dropped' : 'done'; h.f.next = `${A.drop ? 'dropped' : 'done'} — ${s}`; delete h.f.ask; notes.push(`${A.drop ? 'dropped' : 'closed'}: ${s}`); }
      for (const l of many(A.log)) notes.push(l);
      if (!notes.length) die('nothing to change');
      h.f.updated = stamp(); h.log.push(line(notes.join('; '))); hSave(h, before); refreshCard();
      console.log(`✓ ${h.f.id}: ${notes.join('; ')}`); return;
    }
    die(`unknown: handoff ${sub}`);
  }

  if (cmd === 'board') {
    const sub = A._[1] || 'list';

    if (sub === 'list') {
      const names = boardList();
      if (!names.length) { console.log('no board projects yet — `chairbook board init --project "<name>"`'); return; }
      for (const slug of names) {
        const text = fs.readFileSync(boardFile(slug), 'utf8');
        const meta = readBoardMeta(text); const sec = parseBoardSections(text);
        const where = (sec[BOARD_SECTIONS[0]] || '').split('\n')[0].slice(0, 80);
        console.log(`${slug}  (updated ${meta.updated || 'never'}${meta.by ? `, by ${meta.by}` : ''})\n   ${where}`);
      }
      return;
    }

    if (sub === 'init') {
      const name = one(A.project);
      if (typeof name !== 'string' || !name.trim()) die('board init needs --project "<name>"');
      fs.mkdirSync(BOARD_DIR, { recursive: true });
      const file = boardFile(name);
      if (fs.existsSync(file)) die(`board project already exists: ${path.relative(HOME, file)}`);
      fs.writeFileSync(file, boardTemplate(name, one(A.dpath) || ''), 'utf8');
      console.log(`✓ board project created: ${path.relative(HOME, file)}`); refreshCard(); return;
    }

    if (sub === 'open') {
      const name = one(A.project);
      if (typeof name !== 'string' || !name.trim()) die('board open needs --project "<name>" — agents must name the project, never guess which one they are in');
      const file = boardFile(name);
      if (!fs.existsSync(file)) die(`no board project named "${name}" — \`chairbook board init --project "${name}"\` first, or \`chairbook board list\` to see what exists`);
      const text = fs.readFileSync(file, 'utf8'); const sec = parseBoardSections(text); const meta = readBoardMeta(text);
      const mtime = fs.statSync(file).mtimeMs;
      // Register the baseline so a later close can tell a real Where/Next change
      // from an external touch (sync software, editors) that left content intact.
      recordState(boardSlug(name), mtime, boardHash(sec));
      console.log(`# Opening: ${name}`);
      console.log(`(last updated ${meta.updated || 'never'}${meta.by ? ` by ${meta.by}` : ''}; snapshot mtime ${mtime} · state ${boardHash(sec)} — pass either to \`board close --expect\` to detect a conflicting write)\n`);
      const pf = pendingFile(boardSlug(name));
      if (fs.existsSync(pf)) console.log(`⚠ Pending board updates from other agents — their Where/Next writes arrived after a newer close and were parked instead of overwriting. Fold them into your own --now/--next; they are archived automatically when you close with now/next:\n\n${fs.readFileSync(pf, 'utf8').trim()}\n`);
      console.log(`## ${BOARD_SECTIONS[0]}\n${(sec[BOARD_SECTIONS[0]] || '(nothing yet)').trim()}\n`);
      console.log(`## ${BOARD_SECTIONS[1]}\n${(sec[BOARD_SECTIONS[1]] || '(nothing yet)').trim()}\n`);
      console.log(`## ${BOARD_SECTIONS[2]} (read-only — do not write here)\n${(sec[BOARD_SECTIONS[2]] || '(nothing yet)').trim()}`);
      if (meta.dpath) console.log(`\n(project files on disk: ${meta.dpath})`);
      return;
    }

    if (sub === 'close') {
      needBy();
      const name = one(A.project);
      if (typeof name !== 'string' || !name.trim()) die('board close needs --project "<name>"');
      const file = boardFile(name);
      if (!fs.existsSync(file)) die(`no board project named "${name}"`);
      const now = one(A.now); const next = one(A.next);
      if (typeof now !== 'string' && typeof next !== 'string' && !many(A.link).length) die('close needs at least one of --now, --next, --link (nothing to write)');
      const expect = one(A.expect);
      const text = fs.readFileSync(file, 'utf8'); const mtime = fs.statSync(file).mtimeMs;
      const sec = parseBoardSections(text); const meta = readBoardMeta(text);
      const slugName = boardSlug(name); const hash = boardHash(sec);
      // Stale only when Where/Next actually changed since the caller's snapshot.
      // A link-only append by another agent changes mtime but not the hash — not a conflict.
      let stale = false;
      if (expect !== undefined && String(mtime) !== String(expect) && String(hash) !== String(expect)) {
        const base = (stateJournal()[slugName] || []).find((e) => String(e.mtime) === String(expect) || e.hash === String(expect));
        stale = !base || base.hash !== hash;
      }
      const wantsState = typeof now === 'string' || typeof next === 'string';
      const pf = pendingFile(slugName);
      if (stale && wantsState) {
        const lines = [typeof now === 'string' ? `- now: ${flat(now)}` : null, typeof next === 'string' ? `- next: ${flat(next)}` : null].filter(Boolean);
        const prev = fs.existsSync(pf) ? fs.readFileSync(pf, 'utf8') : '';
        if (!lines.every((l) => prev.includes(l))) {
          fs.mkdirSync(path.dirname(pf), { recursive: true });
          fs.appendFileSync(pf, `${prev ? '\n' : ''}${[`### ${stamp()} · ${by}`, ...lines].join('\n')}\n`, 'utf8');
        }
      }
      if (!stale) {
        if (typeof now === 'string') sec[BOARD_SECTIONS[0]] = flat(now);
        if (typeof next === 'string') sec[BOARD_SECTIONS[1]] = flat(next);
      }
      for (const link of many(A.link)) { const line = `- ${stamp()} · ${by} · ${flat(link)}`; sec[BOARD_SECTIONS[3]] = `${(sec[BOARD_SECTIONS[3]] || '').replace('(none yet)', '').trim()}\n${line}`.trim(); }
      compactBoardLog(slugName, sec);
      meta.updated = stamp(); meta.by = by;
      atomicWrite(file, renderBoard(name, meta, sec));
      recordState(slugName, fs.statSync(file).mtimeMs, boardHash(sec));
      if (!stale && wantsState && fs.existsSync(pf)) {
        // The closing agent saw the parked updates at open and folded them in;
        // keep them in the archive (nothing deleted), clear the pending slot.
        const archiveDir = path.join(BOARD_DIR, '_archive'); fs.mkdirSync(archiveDir, { recursive: true });
        fs.appendFileSync(path.join(archiveDir, `${slugName}.md`), `\n<!-- pending updates consumed ${stamp()} by ${by} — folded into the close above, nothing deleted -->\n${fs.readFileSync(pf, 'utf8').trim()}\n`, 'utf8');
        fs.unlinkSync(pf);
      }
      if (stale && wantsState) console.log(`✓ links appended; Where/Next changed since your snapshot — your now/next was parked in board/_pending/${slugName}.md and will be shown at the top of the next \`board open\` (fold it into that close). Nothing was overwritten.`);
      else console.log(`✓ board updated: ${path.relative(HOME, file)}`);
      refreshCard(); return;
    }

    die(`unknown: board ${sub} (try: list | init | open | close)`);
  }

  if (cmd === 'memory') {
    const sub = A._[1] || 'engine';
    if (sub === 'mapping') { console.log(renderMappingTable()); return; }
    if (sub === 'engine') {
      const action = A._[2] || 'show'; const c = memCfg();
      if (action === 'show') {
        console.log(`engine: ${c.engine}`);
        console.log(c.engine === 'external' ? `home: ${c.external.home}\nproposal dir: ${c.external.proposalDir || path.join(c.external.home, '待转写提案')}` : '(builtin ledger: memory/ledger.md)');
        return;
      }
      if (action === 'set') {
        const want = A._[3];
        if (!['builtin', 'external'].includes(want)) die('usage: chairbook memory engine set builtin|external [--home "<dir>"]');
        const raw = fs.existsSync(P.cfg) ? JSON.parse(fs.readFileSync(P.cfg, 'utf8')) : {};
        raw.memory = raw.memory || {};
        raw.memory.engine = want;
        if (want === 'external') {
          const home = one(A.home);
          if (typeof home !== 'string') die('external engine needs --home "<记忆库目录>"');
          const abs = path.resolve(home);
          for (const f of ['propose.mjs', 'review.mjs', 'recall.mjs', 'append-entry.mjs']) if (!fs.existsSync(path.join(abs, f))) die(`external home 缺 ${f}：${abs}`);
          raw.memory.external = { ...(raw.memory.external || {}), home: abs, proposalDir: one(A['proposal-dir']) || path.join(abs, '待转写提案') };
          if (typeof one(A['semantic-recall']) === 'string') raw.memory.external.semanticRecall = path.resolve(one(A['semantic-recall']));
          if (typeof one(A.approver) === 'string') raw.memory.external.approver = one(A.approver);
        }
        atomicWrite(P.cfg, `${JSON.stringify(raw, null, 2)}\n`);
        console.log(`✓ memory.engine = ${want}${want === 'external' ? `（home=${raw.memory.external.home}）` : ''}`);
        return;
      }
      die('usage: chairbook memory engine show|set builtin|external [--home "<dir>"]');
    }
    if (sub === 'doctor') {
      const eng = createEngine({ workspace: HOME, config: memCfg() });
      const d = eng.doctor();
      for (const l of d.lines) console.log(l);
      for (const p of d.problems) console.log(`✗ ${p}`);
      console.log(d.ok ? '✓ one ledger, engine healthy' : '✗ problems found — fix the list above');
      process.exitCode = d.ok ? 0 : 1; return;
    }
    die('usage: chairbook memory engine show|set … | doctor | mapping');
  }

  if (cmd === 'cards') {
    const sub = A._[1] || 'list';
    if (sub === 'list') {
      const cs = listCards(CARDS_DIR).map(readCard);
      if (!cs.length) { console.log('no cards yet'); return; }
      for (const c of cs) console.log(`${c.id} [${c.type}/${c.polarity}] ${c.title}\n   ledger ${c.ledger} · project ${c.project || '—'} · ${c.sourcePath}`);
      return;
    }
    if (sub === 'search') {
      const hits = searchCards(CARDS_DIR, A._.slice(2).join(' '));
      if (!hits.length) { console.log('no card matches'); return; }
      for (const { card: c, hits: n } of hits) console.log(`${c.id} (${n} hit(s)) [${c.type}/${c.polarity}] ${c.title}\n   ${c.points.map((p) => `- ${p}`).join('\n   ')}`);
      return;
    }
    if (sub === 'verify') {
      const eng = createEngine({ workspace: HOME, config: memCfg() });
      const v = verifyCards(CARDS_DIR, eng);
      for (const p of v.problems) console.log(`✗ ${p}`);
      console.log(v.ok ? `✓ ${v.cards} card(s) verified — every card points at a real ledger entry` : `✗ ${v.problems.length} problem(s) in ${v.cards} card(s)`);
      process.exitCode = v.ok ? 0 : 1; return;
    }
    if (sub === 'add') {
      const card = {
        title: one(A.title), ledger: one(A.ledger), type: one(A.type), polarity: one(A.polarity),
        project: one(A.project), dpath: one(A.dpath), sourcePath: one(A.source),
        origin: one(A.origin) || 'agent-inferred', points: many(A.point),
      };
      if (!card.title || !card.ledger) die(`usage: chairbook cards add --title "…" --ledger E-0001|MEM-0001 --type ${CARD_TYPES.join('|')} --polarity ${POLARITY.join('|')} --dpath "<项目资料目录>" --source "<来源路径>" [--origin owner-said|agent-inferred] [--project "…"] --point "…" [--point "…"]`);
      const res = writeCard(CARDS_DIR, card, { by: by || 'chairbook' });
      if (!res.ok) { for (const p of res.problems) console.log(`✗ ${p}`); process.exitCode = 2; return; }
      console.log(`✓ ${res.card.id} written: ${res.file}`); return;
    }
    die('usage: chairbook cards list|search <query>|verify|add …');
  }

  if (cmd === 'retro') {
    const sub = A._[1] || 'extract'; const file = A._[2];
    if (sub !== 'extract' || !file) die('usage: chairbook retro extract <复盘文件.md> [--project "…"] [--dpath "<目录>"] [--max 3] [--propose --tool <name>]');
    let ex;
    try { ex = extractLessons({ retroFile: file, project: one(A.project) || '', dpath: one(A.dpath) || '', max: Number(one(A.max)) || 3 }); } catch (e) { die(String(e.message || e)); }
    console.log(`failure: ${ex.failure.text}（${ex.retroFile}#L${ex.failure.line}）`);
    if (!ex.candidates.length) { console.log('no lesson candidate worth keeping (0 is a valid answer)'); return; }
    ex.candidates.forEach((c, i) => console.log(`\n[${i + 1}] ${c.body}\n    from: ${c.sourcePath}（${c.section}）${c.fix ? `\n    fix:  ${c.fix.text}（${c.fix.sourcePath}）` : ''}`));
    if (A.propose) {
      const who = one(A.tool) || by;
      if (typeof who !== 'string') die('--tool <name> is required with --propose (who is proposing)');
      const items = toProposalItems(ex, { project: one(A.project) || '' });
      const eng = externalEngine();
      if (eng) { pipeOut(eng.propose({ tool: who, items })); return; }
      const name = `${today()}-${slug(who)}-${slug(items[0].body.slice(0, 20))}.md`;
      const L = ['# Proposal', '', `- tool: ${who}`, `- created: ${stamp()}`, ''];
      items.forEach((it, i) => { L.push(`### ${i + 1}. ${clip(it.body, 40)}`, `- kind: ${it.kind}`, `- text: ${flat(it.body)}`, `- source: ${flat(it.source)}`, ''); });
      fs.mkdirSync(P.proposals, { recursive: true });
      const out = path.join(P.proposals, fs.existsSync(path.join(P.proposals, name)) ? name.replace(/\.md$/, `-${Date.now() % 1e5}.md`) : name);
      fs.writeFileSync(out, L.join('\n'), 'utf8');
      console.log(`\n✓ proposal written: ${path.relative(HOME, out)} (${items.length} item(s)) — the owner approves with \`chairbook review\``);
      refreshCard();
    }
    return;
  }

  if (cmd === 'checklist') {
    const sub = A._[1]; const file = A._[2];
    if (sub !== 'tick' || !file) die('usage: chairbook checklist tick <清单文件.md> --item <N> --mark x|n [--item <M> --mark n]');
    const items = many(A.item), marks = many(A.mark);
    if (!items.length || items.length !== marks.length) die('give --item <N> --mark <x|n> once per decision (same count)');
    const decisions = {}; items.forEach((n, i) => { decisions[String(n)] = marks[i]; });
    let applied;
    try { applied = tickChecklist(file, decisions); } catch (e) { die(String(e.message || e)); }
    for (const a of applied) console.log(`✓ ${a.key} → [${a.mark}]`);
    if (!applied.length) console.log('no matching item — nothing changed');
    return;
  }

  if (cmd === 'check') {
    const es = readLedger(); let bad = 0;
    es.forEach((e, i) => { const want = `E-${String(i + 1).padStart(4, '0')}`; if (e.id !== want) { console.log(`✗ numbering: expected ${want}, found ${e.id}`); bad += 1; } if (!e.source) { console.log(`✗ ${e.id} has no source`); bad += 1; } if (!KINDS.includes(e.kind)) { console.log(`✗ ${e.id} bad kind`); bad += 1; } if (e.kind === 'preference' && !ORIGINS.includes(e.origin)) { console.log(`✗ ${e.id} preference without origin`); bad += 1; } });
    console.log(bad ? `${bad} problem(s)` : `✓ ledger ok: ${es.length} entries, numbered, sourced`);
    if (fs.existsSync(P.roadmap) && /\((what this workspace is for|3–5 milestones|what is stuck and on whom|the next global step and who does it|decisions not to do)/.test(fs.readFileSync(P.roadmap, 'utf8'))) console.log('⚠ ROADMAP.md still has template placeholders — the five questions are unanswered');
    const names = boardList();
    const never = names.filter((s) => { const m = readBoardMeta(fs.readFileSync(boardFile(s), 'utf8')); return !m.updated || m.updated === '(never)'; });
    if (never.length) console.log(`⚠ board: ${never.length}/${names.length} project page(s) never written: ${never.join(', ')}`);
    const conflictFiles = [...(fs.existsSync(BOARD_DIR) ? fs.readdirSync(BOARD_DIR).filter((f) => f.includes('.sync-conflict-')) : []), ...(fs.existsSync(P.handoff) ? fs.readdirSync(P.handoff).filter((f) => f.includes('.sync-conflict-')) : [])];
    if (conflictFiles.length) console.log(`⚠ sync-conflict copies present (ignored in lists): ${conflictFiles.join(', ')}`);
    const pendDir = path.join(BOARD_DIR, '_pending');
    const pendBoards = fs.existsSync(pendDir) ? fs.readdirSync(pendDir).filter((f) => f.endsWith('.md')) : [];
    if (pendBoards.length) console.log(`⚠ board: parked Where/Next updates waiting to be folded in: ${pendBoards.join(', ')} (shown at \`board open\`)`);
    process.exit(bad ? 3 : 0);
  }
  die(`unknown command: ${cmd} (try \`chairbook help\`)`);
}
main().catch((e) => die(e.message, 1));
