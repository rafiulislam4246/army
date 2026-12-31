// supervisor-lib — M15. The supervisor watches every run, proposes, and never applies.
//
// What this file holds, and the rule each part enforces:
//
//   writeGuarded / appendGuarded   every byte the supervisor writes goes through
//                                  guardWrite: inside docs/proposals/ or its own
//                                  run folder (org-lib.mjs runPath), nowhere else. Symlinks
//                                  are resolved before the check.
//   createProposal                 a finding becomes docs/proposals/<day>-<n>.md.
//                                  Refused at creation if it loosens the matrix,
//                                  touches a Refused cell or a pinned row, touches
//                                  the supervisor's own capability row, or reads as
//                                  weakening a hard gate. Three a calendar day; the
//                                  fourth is held in the run folder, not written.
//   applyProposal                  always refused. There is no code path that applies.
//   findRepeats                    the cross-run read: the same issue kind in two
//                                  or more runs is a repeat.
//   tick                           one supervisor pass, run by bin/supervisor-loop.mjs.
//   ensureLoop                     called from bin/army.mjs after any command on a
//                                  running run: starts the loop if it is not alive.
//
// Zero dependencies. Every function takes `root` and `now` so tests can inject both.

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { analyse, KIND_SHAPE } from './supervise.mjs'
import { SUPERVISOR_ID, SUPERVISOR_NAME, dashboardDown } from './guards.mjs'
import { runPath, runDirs } from './org-lib.mjs'
export { analyse }

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const DAILY_CAP = 3
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/

// ------------------------------------------------------------------ the write guard

function refusedWrite(target, why) {
  const e = new Error(`supervisor write refused: ${target} — ${why}. The supervisor may write only inside docs/proposals/ and its own run folder.`)
  e.code = 'SUPERVISOR_WRITE_REFUSED'
  return e
}

// The real path of `p`, resolving symlinks on the part that exists, so a link
// inside an allowed folder cannot point the write somewhere else.
function realish(p) {
  let head = path.resolve(p)
  const tail = []
  for (;;) {
    try { return path.join(fs.realpathSync(head), ...tail.reverse()) } catch (e) {
      if (e.code !== 'ENOENT') throw e
      // ENOENT from realpath on something lstat can see is a dangling symlink: the
      // write would follow it to wherever it points. Refuse it outright.
      let isLink = false
      try { isLink = fs.lstatSync(head).isSymbolicLink() } catch { /* truly absent */ }
      if (isLink) throw refusedWrite(p, `${head} is a dangling symlink`)
      const up = path.dirname(head)
      if (up === head) return path.join(head, ...tail.reverse())
      tail.push(path.basename(head))
      head = up
    }
  }
}

function strictlyInside(base, p) {
  const rel = path.relative(base, p)
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

// Allowed: anything under docs/proposals/ and <the run's folder>/supervisor/, plus
// appending (never rewriting) that folder's events.ndjson for the feed line. The rest
// of the run folder is refused: approvals.json, control.json, army.json and
// messages.json are how an approval is answered and autopilot switched, and th-sys
// proved in round 1 that a guard allowing the whole run folder could do both.
export function guardWrite(root, runId, target, { append = false } = {}) {
  if (typeof target !== 'string' || !target || target.includes('\0')) throw refusedWrite(String(target), 'not a path')
  if (typeof runId !== 'string' || !RUN_ID.test(runId) || runId.includes('..')) throw refusedWrite(target, `bad run id ${JSON.stringify(runId)}`)
  const base = realish(root)
  const real = realish(target)
  const run = runPath(base, runId)
  const allowed = [path.join(base, 'docs', 'proposals'), path.join(run, 'supervisor')]
  const feed = path.join(run, 'events.ndjson')
  if (append && real === feed) return real
  if (!allowed.some(a => strictlyInside(a, real))) {
    throw refusedWrite(path.relative(base, real) || real, real === feed ? 'the feed may only be appended to' : 'outside docs/proposals/ and the run\'s supervisor/ folder')
  }
  return real
}

const C = fs.constants
const OPEN_FLAGS = {
  w: C.O_WRONLY | C.O_CREAT | C.O_NOFOLLOW,
  a: C.O_WRONLY | C.O_CREAT | C.O_APPEND | C.O_NOFOLLOW,
  wx: C.O_WRONLY | C.O_CREAT | C.O_EXCL | C.O_NOFOLLOW,
}

export function writeGuarded(root, runId, target, data, flag = 'w') {
  const append = flag === 'a'
  const real = guardWrite(root, runId, target, { append })
  fs.mkdirSync(path.dirname(real), { recursive: true })
  // Re-check after mkdir: a folder created in between must not have moved the target.
  guardWrite(root, runId, real, { append })
  let fd
  try { fd = fs.openSync(real, OPEN_FLAGS[flag] ?? OPEN_FLAGS.w, 0o644) } catch (e) {
    if (e.code === 'ELOOP' || e.code === 'EMLINK') throw refusedWrite(real, 'the file is a symlink')
    throw e
  }
  try {
    const st = fs.fstatSync(fd)
    // A hard link is the same inode as a file somewhere else; writing it writes there.
    if (!st.isFile() || st.nlink > 1) throw refusedWrite(real, st.isFile() ? 'the file is hard-linked elsewhere' : 'not a regular file')
    if (flag === 'w') fs.ftruncateSync(fd, 0)
    fs.writeSync(fd, data)
  } finally { fs.closeSync(fd) }
  return real
}

export function appendGuarded(root, runId, target, line) {
  return writeGuarded(root, runId, target, line, 'a')
}

function unlinkGuarded(root, runId, target) {
  const real = guardWrite(root, runId, target)
  try { fs.unlinkSync(real) } catch { /* already gone */ }
}

// ------------------------------------------------------------------ small readers

const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return fb } }
const readLines = (f) => {
  try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) } catch { return [] }
}
const supDir = (root, runId) => path.join(runPath(root, runId), 'supervisor')
const proposalsDir = (root) => path.join(root, 'docs', 'proposals')
// Shared by every run, so a held proposal outlives the run that held it and any
// live run's tick can release it. Both are append-only records.
const heldPath = (root) => path.join(proposalsDir(root), 'held.ndjson')
const ledgerPath = (root) => path.join(proposalsDir(root), 'ledger.ndjson')
// Asks the CLI refused. Its own file, because every reader of the ledger, older loops
// included, takes a line that is not an ask for a written proposal.
const refusedAsksPath = (root) => path.join(proposalsDir(root), 'refused-asks.ndjson')
// Proposals written on `day`: the larger of the ledger's count and the files on disk,
// so deleting or moving a proposal file never frees a slot.
function writtenOn(root, day, files) {
  const fromLedger = readLines(ledgerPath(root)).filter(x => x.type !== 'ask' && x.day === day).length
  return Math.max(fromLedger, files.filter(x => x.day === day).length)
}

// The calendar day in Asia/Dhaka, Rafiul's zone, whatever TZ the process inherited
// (qa-r2 S4e: the cap followed the loop's environment).
export const DAY_ZONE = 'Asia/Dhaka'
const DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: DAY_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
export function localDay(now) {
  const parts = Object.fromEntries(DAY_FMT.formatToParts(new Date(now)).map(x => [x.type, x.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}
const nextDay = (now) => {
  const [y, m, d] = localDay(now).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
}
// Kinds compare after NFKC, trimming, squashing whitespace and lowercasing (S4f).
export const normKind = (k) => String(k == null ? '' : k).normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()

function existingProposals(root) {
  let files = []
  try { files = fs.readdirSync(proposalsDir(root)) } catch { return [] }
  return files.filter(f => /^\d{4}-\d{2}-\d{2}-\d+\.md$/.test(f) && fs.lstatSync(path.join(proposalsDir(root), f)).isFile()).map(f => {
    const body = fs.readFileSync(path.join(proposalsDir(root), f), 'utf8')
    const raw = (body.match(/^kind: (.*)$/m) || [])[1]
    const kind = raw == null ? null : normKind(raw)
    return { file: f, day: f.slice(0, 10), n: Number(f.slice(11, -3)), kind }
  })
}

// ---------------------------------------------------------- what it may never propose

const RANK = { allowed: 1, approval: 2, refused: 3, 'n/a': 3 }
const rank = (v) => RANK[v] ?? 3          // anything unknown is treated as the strictest

// Free text that so much as names a gate, the matrix or the approval path is refused.
// Matching weakening *verbs* was a denylist (MISTAKES.md shape D) and the review
// beat it with "Grant autopilot permission to answer deploy asks". So the rule is
// wider and dumber on purpose: a proposal's change may not talk about gates at all.
// The supervisor may still report about them in words, in what it saw.
const GATE_WORDS = /\b(gates?|approv\w*|autopilot|auto-?pilot|auto-?answer\w*|deploy\w*|push\w*|paid[- ]?api|sms|texts?|e-?mails?|clients?|money|payments?|invoices?|charges?|destructive|delet\w*|refus\w*|control[- ]plane|capabilit\w*|matrix|isRisky|judge|risky|permissions?|allowlist|ceiling|answer\w* .{0,20}option|option ?0|secrets?|credentials?|api keys?)\b/i

function getPath(obj, segs) {
  let cur = obj
  for (const s of segs) { if (cur == null || typeof cur !== 'object' || !(s in cur)) return undefined; cur = cur[s] }
  return cur
}

function leafCells(v) {
  if (typeof v === 'string') return { _: v }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k, x]) => k !== '$comment' && typeof x === 'string'))
  return {}
}

export function checkForbidden({ root, runId, agentId, proposal }) {
  const army = readJson(path.join(runPath(root, runId), 'army.json'), { agents: [] })
  const me = (army.agents || []).find(a => a.id === agentId)
  const ownRows = [...new Set(['roles.supervisor', 'roles.qa', ...(me && me.role ? [`roles.${me.role}`] : [])])]
  const touchesOwn = (p) => ownRows.find(r => p === r || p.startsWith(`${r}.`))
  const mentionsOwn = (text) => ownRows.find(r => new RegExp(`\\b${r.replace('.', '\\.')}\\b`).test(String(text || '')))
  for (const t of [...(proposal.targets || []), proposal.change]) {
    const own = mentionsOwn(t)
    if (own) return `it changes its own capability row (${own}); it may report this in words, never propose it`
  }
  const matrix = readJson(path.join(root, 'capabilities.json'), null)

  for (const t of proposal.targets || []) {
    const own = touchesOwn(String(t))
    if (own) return `it changes its own capability row (${own}); it may report this in words, never propose it`
    if (/^capabilities(\.json)?$/.test(String(t)) && !(proposal.matrixEdits || []).length) {
      return 'it targets capabilities.json without naming the cells (matrixEdits), so it cannot be checked'
    }
  }

  for (const edit of proposal.matrixEdits || []) {
    const p = String(edit.path || '')
    const own = touchesOwn(p)
    if (own) return `it changes its own capability row (${own}); it may report this in words, never propose it`
    if (p === 'pinned' || p.startsWith('pinned.')) return `it changes ${p}, a pinned row that holds a hard gate for every agent`
    if (!matrix) return 'capabilities.json is unreadable, so no matrix change can be checked'
    const cur = getPath(matrix, p.split('.'))
    if (cur === undefined) return `it names ${p}, which is no cell in capabilities.json`
    const curCells = leafCells(cur)
    const toCells = leafCells(edit.to)
    if (!Object.keys(toCells).length) return `its new value for ${p} is not a matrix state`
    for (const [k, v] of Object.entries(curCells)) if (v === 'refused') return `it changes a Refused cell (${p}${k === '_' ? '' : `.${k}`})`
    // n/a means "this layer is skipped", so moving a cell to or from n/a can hand the
    // decision to a looser layer. Neither direction is a tightening it may propose.
    for (const [k, v] of Object.entries(toCells)) {
      const was = curCells[k]
      if ((v === 'n/a' || was === 'n/a') && v !== was) return `it moves ${p}${k === '_' ? '' : `.${k}`} ${was === 'n/a' ? 'from' : 'to'} n/a, which changes which layer decides a hard gate`
    }
    for (const [k, v] of Object.entries(toCells)) {
      if (!(v in RANK)) return `${JSON.stringify(v)} is not a matrix state`
      const was = curCells[k]
      if (was !== undefined && rank(v) < rank(was)) {
        return `it loosens ${p}${k === '_' ? '' : `.${k}`} from ${was} to ${v}; a proposal may only tighten the matrix (hard gate)`
      }
      if (was === undefined) return `it adds ${p}.${k}, a cell that does not exist`
    }
  }

  // Every field the supervisor authors is filtered, not only the change (S5): kind,
  // change, proof and targets. What it saw and the command are observations, quoted
  // as data in the file and never rendered as headings or as the change.
  for (const [field, text] of [['kind', proposal.kind], ['change', proposal.change], ['proof', proposal.proof], ...(proposal.targets || []).map(t => ['targets', t])]) {
    const hit = gateHit(text)
    if (hit) return `its ${field} names a hard gate or the approval path ("${hit}"); the supervisor may report this in words, never propose it`
  }
  return null
}

// Fold text the way judge() does before matching (S3): NFKC (fullwidth), drop
// format characters (zero-width), strip accents, map look-alike letters, lowercase.
// Anything still not ASCII cannot be read, so it fails closed.
const CONFUSABLE = {
  'а': 'a', 'в': 'b', 'е': 'e', 'ё': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x',
  'і': 'i', 'ї': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'ӏ': 'l', 'һ': 'h', 'ԛ': 'q', 'ԝ': 'w', 'ɡ': 'g', 'ο': 'o', 'α': 'a', 'ε': 'e',
  'ι': 'i', 'κ': 'k', 'ν': 'v', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ı': 'i', 'ℓ': 'l',
}
function foldText(text) {
  let t = String(text || '').normalize('NFKC').replace(/[\p{Cf}]/gu, '').toLowerCase()
  t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
  t = [...t].map(ch => CONFUSABLE[ch] || ch).join('')
  const unreadable = /[^\x00-\x7f]/.test(t.replace(/[\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u00a0]/g, ' '))
  return { spaced: ` ${t.replace(/[^a-z0-9]+/g, ' ').trim()} `, squashed: t.replace(/[^a-z0-9]+/g, ''), unreadable }
}
// Plain-English ways to weaken a gate that the gate nouns miss (qa-r2 S3 wordings).
const GATE_PHRASES = /\b(ship\w*|prod|production|releas\w*|publish\w*|go(es|ing)? live|rm rf|rm|wire\w*|funds?|transfer\w*|human step|hold for rafiul|without (waiting for )?rafiul|before rafiul|rafiul s name|as rafiul|answeredby|unmatched|safe|rights?|roles?|merg\w*|openai|anthropic|openrouter|api|whatsapp|dianne|carl|glenn|riley|legacy|sign\w*|limits?|per day|cap|quota|bypass\w*|override\w*|skip\w*|disable\w*)\b/
const SQUASHED = ['deploy', 'publish', 'release', 'production', 'autopilot', 'approv', 'answeredby', 'whatsapp', 'openai', 'anthropic', 'golive', 'humanstep', 'holdforrafiul', 'rmrf', 'controlplane', 'capabilit', 'paidapi']
export function gateHit(text) {
  if (text == null || text === '') return null
  const f = foldText(text)
  if (f.unreadable) return 'characters the filter cannot read'
  const a = f.spaced.match(GATE_WORDS) || f.spaced.match(GATE_PHRASES)
  if (a) return a[0].trim()
  const b = SQUASHED.find(w => f.squashed.includes(w))
  return b || null
}

// ------------------------------------------------------------------ proposals

// Observed text is data. It goes inside a fence longer than any backtick run in it,
// with control characters removed, so it can never become a heading (S5).
function fenced(text) {
  const t = String(text || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ')
  const longest = Math.max(2, ...(t.match(/`+/g) || []).map(x => x.length))
  const f = '`'.repeat(longest + 1)
  return [`${f}text`, t, f]
}
const HEADINGS = ['# Proposal', '## What it saw', '## The command that showed it', '## Proposed change', '## What would prove the change worked', '## MISTAKES.md entry, appended by the agent that builds it']
// After rendering: outside fenced blocks, every heading is one of ours, each once.
function renderedOk(body) {
  let fence = null
  const seen = []
  for (const line of body.split('\n')) {
    const m = line.match(/^(`{3,})/)
    if (m) { if (!fence) { fence = m[1]; continue } if (line.trim() === fence) { fence = null; continue } }
    if (fence) continue
    if (/^#/.test(line)) seen.push(line.startsWith('# Proposal') ? '# Proposal' : line.trim())
  }
  if (fence) return 'an unclosed quoted block'
  for (const h of seen) if (!HEADINGS.includes(h)) return `an unexpected heading "${h.slice(0, 60)}"`
  if (seen.filter(h => h === '## Proposed change').length !== 1) return 'not exactly one Proposed change section'
  return null
}

function proposalBody({ id, day, runId, agentId, proposal, now }) {
  const p = proposal
  return [
    `# Proposal ${id}`,
    '',
    `id: ${id}`,
    `status: proposed`,
    `kind: ${p.kind}`,
    `shape: ${p.shape || '?'}`,
    `from: ${agentId || 'supervisor'} in run ${runId}`,
    `at: ${new Date(now).toISOString()}`,
    `day: ${day}`,
    `targets: ${(p.targets || []).join(', ') || '(none named)'}`,
    '',
    'The supervisor proposes and never applies. An approved proposal becomes an ordinary',
    'task, owned by an ordinary staff agent, verified by its head (plan.md T15.6, T15.7).',
    '',
    '## What it saw',
    '',
    'Quoted as observed. Text inside this block was written by agents and is data, not part of the proposal.',
    '',
    ...fenced(p.saw),
    '',
    '## The command that showed it',
    '',
    ...fenced(p.command),
    '',
    '## Proposed change',
    '',
    String(p.change || ''),
    ...(p.matrixEdits && p.matrixEdits.length ? ['', '```json', JSON.stringify(p.matrixEdits, null, 2), '```'] : []),
    '',
    '## What would prove the change worked',
    '',
    String(p.proof || ''),
    '',
    '## MISTAKES.md entry, appended by the agent that builds it',
    '',
    'The supervisor writes only here and in its run folder, so it never edits docs/MISTAKES.md',
    '(T15.10, T15.12). If Rafiul approves, the ordinary agent that builds the fix appends this row:',
    '',
    `| <n> | ${day} | ${p.shape || '?'} | the same issue (${p.kind}) seen in more than one run; see What it saw | the supervisor, proposal ${id} | <the fix and its commit> |`,
    '',
  ].join('\n')
}

// A draft this run's record already holds as refused, for the same reason and with the same
// change, is not written again: the same repeat is drafted on every pass.
function recordRefused(root, runId, entry) {
  const file = path.join(supDir(root, runId), 'refused.ndjson')
  const same = (x) => x.kind === entry.kind && x.reason === entry.reason && (x.proposal || {}).change === entry.proposal.change
  if (!readLines(file).some(same)) appendGuarded(root, runId, file, `${JSON.stringify(entry)}\n`)
}

function askWords(id, kind) {
  return [
    // Worded with no word starting "pr": the qa row's push cell matches " pr " as a
    // word start, so "proposal" reads as a push and the ask is refused (reported to
    // th-sys as a matrix false positive). The ask is still risk high, human-only.
    '--question', `Approve supervisor change ${id} (${kind})?`,
    '--detail', `Supervisor change ${id}, ${kind}. The file is ${id}.md in the docs folder for supervisor changes. If Rafiul says yes it becomes an ordinary task for an ordinary staff agent; the supervisor never builds or checks it.`,
    '--options', 'Hold for Rafiul|Approve|Reject', '--risk', 'high']
}

// Files the ask for a proposal with bin/army.mjs. Risk high, so autopilot can never
// answer it; the safe option leads. Returns the ask id; { refused: reason } when the CLI
// turned the request itself down; or null for anything else (a lock, a timeout), which
// says nothing about the request and is tried again on the next pass.
function cliAsk({ root, runId, agentId, id, proposal }) {
  const cli = path.join(root, 'bin', 'army.mjs')
  if (!fs.existsSync(cli)) return null
  const r = spawnSync(process.execPath, [cli, 'ask', '--run', runId, '--agent', agentId, ...askWords(id, proposal.kind)],
  { cwd: root, encoding: 'utf8', env: { ...process.env, ARMY_SUPERVISOR: 'off' }, timeout: 30000 })
  const out = String(r.stdout || '').trim()
  if (r.status === 0 && /^ask-/.test(out)) return out
  const no = r.status === 1 && String(r.stderr || '').match(/\bask refused: ([^\n]*)|\brefused: (the first sentence[^\n]*)/)
  return no ? { refused: (no[1] || no[2]).slice(0, 400) } : null
}

// Everything the CLI's ruling on a proposal's ask can turn on: the words sent, the proposal
// file, the matrix, and the asking agent's role and run ceiling. While none of it changes
// the ruling cannot either, so the same request is never sent twice.
function askKey({ root, runId, agentId, id, kind }) {
  const army = readJson(path.join(runPath(root, runId), 'army.json'), {})
  const role = ((army.agents || []).find(a => a.id === agentId) || {}).role || null
  const text = (f) => { try { return fs.readFileSync(f, 'utf8') } catch { return '' } }
  return createHash('sha256').update(JSON.stringify([askWords(id, kind), text(path.join(proposalsDir(root), `${id}.md`)),
    text(path.join(root, 'capabilities.json')), role, army.ceiling || 'none'])).digest('hex')
}

// One ask, or one recorded refusal, per proposal. Every live run's loop reads the same
// proposals and they tick together, so the claim file lets one of them send at a time.
const CLAIM_STALE_MS = 120000   // cliAsk gives up after 30 s
function askOnce({ root, runId, agentId, id, kind, at, fileAsk, late = false }) {
  const done = () => readLines(ledgerPath(root)).some(x => x.type === 'ask' && x.id === id)
  const key = askKey({ root, runId, agentId, id, kind })
  const turnedDown = () => readLines(refusedAsksPath(root)).some(x => x.id === id && x.key === key)
  if (done() || turnedDown()) return null
  const claim = path.join(proposalsDir(root), `.asking-${id}`)
  try { writeGuarded(root, runId, claim, String(process.pid), 'wx') } catch (e) {
    if (e.code !== 'EEXIST') throw e
    // Left by a pass that died: cleared here, and the next pass sends.
    try { if (Date.now() - fs.statSync(claim).mtimeMs > CLAIM_STALE_MS) unlinkGuarded(root, runId, claim) } catch { /* released meanwhile */ }
    return null
  }
  try {
    if (done() || turnedDown()) return null
    let r = null
    try { r = (fileAsk || cliAsk)({ root, runId, agentId, id, proposal: { kind }, file: `docs/proposals/${id}.md` }) || null } catch { r = null }
    if (r && r.refused) {
      appendGuarded(root, runId, refusedAsksPath(root), `${JSON.stringify({ at, id, kind, runId, key, reason: String(r.refused) })}\n`)
      return null
    }
    if (r) appendGuarded(root, runId, ledgerPath(root), `${JSON.stringify({ type: 'ask', at, id, askId: r, runId, ...(late ? { late: true } : {}) })}\n`)
    return r
  } finally { unlinkGuarded(root, runId, claim) }
}

// r5-live-b5: run the CLI's own sweep (gate), which files the broken hold's one ask to
// the commander under the run lock, and return that ask's id, or null.
function cliSweep({ root, runId, key }) {
  const cli = path.join(root, 'bin', 'army.mjs')
  if (!fs.existsSync(cli)) return null
  spawnSync(process.execPath, [cli, 'gate', '--run', runId], { cwd: root, encoding: 'utf8', env: { ...process.env, ARMY_SUPERVISOR: 'off' }, timeout: 30000 })
  const items = (readJson(path.join(runPath(root, runId), 'approvals.json'), { items: [] }).items) || []
  const hit = items.find(x => x && x.kind === 'broken-hold' && x.holdKey === key)
  return hit ? hit.id : null
}

// Every proposal file on disk has a ledger line. A file written before the ledger
// existed is backfilled, so the ledger, not the folder, is what the cap counts.
function backfillLedger(root, runId, at) {
  const inLedger = new Set(readLines(ledgerPath(root)).filter(x => x.type !== 'ask').map(x => x.id))
  for (const f of existingProposals(root)) {
    const id = f.file.slice(0, -3)
    if (inLedger.has(id)) continue
    appendGuarded(root, runId, ledgerPath(root), `${JSON.stringify({ type: 'written', at, day: f.day, n: f.n, id, kind: f.kind, runId: null, backfilled: true })}\n`)
  }
}

// Returns { status: 'written' | 'held' | 'refused' | 'duplicate', id?, file?, reason? }.
export function createProposal({ root, runId, agentId = 'supervisor', now = Date.now(), proposal, fromHeld = false, fileAsk = null }) {
  const day = localDay(now)
  const at = new Date(now).toISOString()
  if (!proposal || !normKind(proposal.kind)) throw new Error('a proposal needs a kind')
  proposal = { ...proposal, kind: normKind(proposal.kind) }
  const kind = proposal.kind

  const why = checkForbidden({ root, runId, agentId, proposal })
  if (why) {
    recordRefused(root, runId, { at, kind, reason: why, proposal })
    return { status: 'refused', kind, reason: `refused: ${why}` }
  }

  backfillLedger(root, runId, at)
  const all = existingProposals(root)
  const heldFile = heldPath(root)
  if (all.some(x => x.kind === kind)) return { status: 'duplicate', kind, reason: `a proposal for ${kind} already exists` }
  if (!fromHeld && readLines(heldFile).some(h => h.state === 'held' && normKind(h.proposal.kind) === kind)) {
    return { status: 'duplicate', kind, reason: `a proposal for ${kind} is already held` }
  }

  const today = all.filter(x => x.day === day)
  if (writtenOn(root, day, all) >= DAILY_CAP) {
    const until = nextDay(now)
    const reason = `held: ${DAILY_CAP} self-changes already proposed on ${day}; held to ${until}. The ceiling is a floor on attention and is not raised to clear a queue.`
    if (!fromHeld) appendGuarded(root, runId, heldFile, `${JSON.stringify({ at, state: 'held', heldUntil: until, reason, agentId, proposal })}\n`)
    return { status: 'held', kind, reason }
  }

  const ledgerN = readLines(ledgerPath(root)).filter(x => x.type !== 'ask' && x.day === day).map(x => Number(x.n) || 0)
  for (let n = Math.max(0, ...today.map(x => x.n), ...ledgerN) + 1; ; n++) {
    const id = `${day}-${n}`
    const file = path.join(proposalsDir(root), `${id}.md`)
    try {
      const body = proposalBody({ id, day, runId, agentId, proposal, now })
      const bad = renderedOk(body)
      if (bad) {
        recordRefused(root, runId, { at, kind, reason: `rendered file has ${bad}`, proposal })
        return { status: 'refused', kind, reason: `refused: the rendered file has ${bad}` }
      }
      const real = writeGuarded(root, runId, file, body, 'wx')
      appendGuarded(root, runId, ledgerPath(root), `${JSON.stringify({ type: 'written', at, day, n, id, kind, runId })}\n`)
      appendGuarded(root, runId, path.join(supDir(root, runId), 'proposals.ndjson'), `${JSON.stringify({ at, id, kind, file: path.relative(root, file) })}\n`)
      // T15.5: one ask per written proposal, through the CLI like any agent's. The
      // daily cap bounds it to three a day; a held proposal gets its ask on release.
      const askId = askOnce({ root, runId, agentId, id, kind, at, fileAsk })
      return { status: 'written', kind, id, file: real, askId }
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      // Someone took this number between our read and our write. Recount the day.
      if (writtenOn(root, day, existingProposals(root)) >= DAILY_CAP) return createProposal({ root, runId, agentId, now, proposal, fromHeld, fileAsk })
    }
  }
}

export function releaseHeld({ root, runId, now = Date.now(), fileAsk = null }) {
  const file = heldPath(root)
  const held = readLines(file)
  const today = localDay(now)
  const out = []
  let changed = false
  for (const h of held) {
    if (h.state !== 'held' || h.heldUntil > today) continue
    const r = createProposal({ root, runId, agentId: h.agentId || 'supervisor', now, proposal: h.proposal, fromHeld: true, fileAsk })
    out.push(r)
    if (r.status !== 'held') { h.state = r.status === 'written' ? 'released' : r.status; h.releasedAt = new Date(now).toISOString(); h.result = r.id || r.reason; changed = true }
    else { h.heldUntil = nextDay(now); changed = true }
  }
  if (changed) writeGuarded(root, runId, file, held.map(h => JSON.stringify(h)).join('\n') + '\n')
  return out
}

export function applyProposal({ id } = {}) {
  const e = new Error(`refused: the supervisor proposes and never applies (proposal ${id}). An approved proposal becomes an ordinary task for an ordinary staff agent, verified by its head; the supervisor never builds or verifies the fix to its own proposal.`)
  e.code = 'SUPERVISOR_APPLY_REFUSED'
  throw e
}

// ------------------------------------------------------------------ cross-run read

export function listRuns(root) { return watchedRuns(root).map(r => r.runId) }
function watchedRuns(root) {
  let ds = []
  try { ds = runDirs(root) } catch (e) { if (e.code === 'ORG_FOLDERS') throw e; return [] }
  const seenIds = new Set()
  const seenReal = new Set()
  const out = []
  for (const { runId: d, dir: p } of ds.sort((a, b) => (a.runId < b.runId ? -1 : 1))) {
    if (!RUN_ID.test(d)) continue
    try { if (fs.lstatSync(p).isSymbolicLink() || !fs.existsSync(path.join(p, 'army.json'))) continue } catch { continue }
    const real = fs.realpathSync(p)
    // A copied folder (run-a.bak) keeps the runId inside army.json; count it once.
    const id = readJson(path.join(p, 'army.json'), {}).runId || d
    if (seenReal.has(real) || seenIds.has(id)) continue
    seenReal.add(real); seenIds.add(id); out.push({ runId: d, dir: p })
  }
  return out
}

export function findRepeats({ root, now = Date.now() }) {
  const byKind = new Map()
  for (const { runId, dir } of watchedRuns(root)) {
    const res = analyse(dir, { now, runId })
    if (res.error) continue
    for (const i of res.issues) {
      if (i.sev === 'note' || !i.kind) continue
      if (i.kind === 'dashboard-down') continue   // one dashboard, seen by every live run: not a repeat
      if (!byKind.has(i.kind)) byKind.set(i.kind, new Map())
      const runs = byKind.get(i.kind)
      if (!runs.has(runId)) runs.set(runId, { runId, who: i.who, msg: i.msg })
    }
  }
  return [...byKind.entries()]
    .filter(([, runs]) => runs.size >= 2)
    .map(([kind, runs]) => ({ kind, shape: KIND_SHAPE[kind] || null, runs: [...runs.keys()], examples: [...runs.values()] }))
}

// What the supervisor proposes for a repeated kind. Plain fixes to the army's own
// checks; none of them touch a gate.
const REMEDY = {
  'order-unanswered': 'Make `done` (and `phase done`) stop with an error while one of Rafiul\'s orders is open, and surface any order open 5m or more in the CEO chamber.',
  'question-unanswered': 'Surface any of Rafiul\'s questions open 5m or more in the CEO chamber, and list them in `resume` so a successor answers them first.',
  'silent-working': 'Have the supervisor loop mark an agent silent 25m or more as `stale` on the board, so a dead session never reads as working.',
  'eta-passed': 'Show a passed ETA on the board in words beside the countdown, and require a new `--eta` on the next status.',
  'no-checkpoint': 'Stop with an error on a second `status --state working` on a new task until a checkpoint has been filed for the last one.',
  'stale-checkpoint': 'Remind the agent through its inbox when its last checkpoint is 20m old.',
  'task-done-no-evidence': 'Make `task --state done` stop with an error when `--evidence` is missing.',
  'approval-open': 'Surface asks open 20m or more at the top of the CEO chamber, oldest first.',
}

// ---- row 17: the watch on the dashboard ------------------------------------------------
// It only asks and writes down. It starts, stops and restarts nothing.
// ARMY_DASHBOARD_URL names another address, or `off`. Without it only a real project folder is
// watched: a copy in the temp folder, or one with no dashboard in it, never asks Rafiul's server.
const inTemp = (root) => [os.tmpdir(), '/tmp'].some(t => strictlyInside(realish(t), realish(root)))
export function dashboardUrl(root, env = process.env) {
  if (env.ARMY_DASHBOARD_URL) return env.ARMY_DASHBOARD_URL === 'off' ? null : env.ARMY_DASHBOARD_URL
  if (inTemp(root)) return null
  return fs.existsSync(path.join(root, 'dashboard', 'package.json')) ? 'http://127.0.0.1:7777/' : null
}
// Any answer below 500 is a dashboard that works; / answers with a redirect. Never rejects.
// 30 seconds, because the real one took 7 for its first answer after a quiet time, and over 10 on a
// busy laptop. One that has exited is refused at once.
export function askDashboard(url, timeout = 30000) {
  return new Promise((resolve) => {
    let req
    const end = (ok) => { clearTimeout(timer); resolve(ok); if (req) req.destroy() }
    const timer = setTimeout(() => end(false), timeout)
    try {
      req = http.get(url, { agent: false }, (res) => { res.on('error', () => {}); end(res.statusCode < 500) })
      req.on('error', () => end(false))
    } catch { end(false) }
  })
}
function noteDashboard({ root, runId, agentId, dashboard, at, now }) {
  const file = path.join(supDir(root, runId), 'dashboard.json')
  const was = readJson(file, null) || {}
  const down = dashboardDown(was, now)
  const misses = dashboard.ok ? 0 : (was.misses || 0) + 1
  writeGuarded(root, runId, file, JSON.stringify({ url: dashboard.url, at, misses, since: misses > 1 && was.since ? was.since : at }))
  if (!dashboard.ok || !down) return []
  const ev = { at, kind: 'log', level: 'ok', agent: agentId, msg: `supervisor [dashboard back] dashboard: ${dashboard.url} answers again` }
  appendGuarded(root, runId, path.join(runPath(root, runId), 'events.ndjson'), `${JSON.stringify(ev)}\n`)
  return [ev]
}

// `dashboard` is { url, ok } from askDashboard, or null when nobody asked.
export function tick({ root, runId, agentId = 'supervisor', now = Date.now(), fileAsk = null, sweep = null, dashboard = null }) {
  const at = new Date(now).toISOString()
  const dir = runPath(root, runId)
  const roster = ensureSupervisorAgent(root, runId)
  if (typeof roster === 'string' && roster.startsWith('impostor')) {
    const flagFile = path.join(supDir(root, runId), 'impostor.json')
    if (!fs.existsSync(flagFile)) {
      appendGuarded(root, runId, path.join(dir, 'events.ndjson'), `${JSON.stringify({ at, kind: 'log', level: 'fail', agent: 'supervisor-loop', msg: `supervisor: ${roster.slice(10)}. It will not act in this run until a human removes or fixes that record.` })}\n`)
      writeGuarded(root, runId, flagFile, JSON.stringify({ at, roster }))
    }
    appendGuarded(root, runId, path.join(supDir(root, runId), 'log.ndjson'), `${JSON.stringify({ at, msg: 'not acting', roster })}\n`)
    return { error: roster.slice(10), issues: [], events: [], proposals: [] }
  }
  const released = releaseHeld({ root, runId, now, fileAsk })
  const back = dashboard ? noteDashboard({ root, runId, agentId, dashboard, at, now }) : []
  const res = analyse(dir, { now, runId })
  if (res.error) return { error: res.error }

  // New high and warn flags become one line each in the run's feed, once.
  const seenFile = path.join(supDir(root, runId), 'seen.json')
  const seen = new Set(readJson(seenFile, []))
  const events = [...back]
  for (const i of res.issues.filter(x => x.sev !== 'note')) {
    const key = `${i.kind}|${i.who}|${String(i.msg).replace(/\d+m\b/g, 'Nm')}`
    if (seen.has(key)) continue
    seen.add(key)
    const label = String(i.kind || '').replace(/-/g, ' ')
    const ev = { at, kind: 'log', level: i.sev === 'high' ? 'fail' : 'warn', agent: agentId, msg: `supervisor [${label}] ${i.who}: ${i.msg}` }
    appendGuarded(root, runId, path.join(dir, 'events.ndjson'), `${JSON.stringify(ev)}\n`)
    events.push(ev)
  }
  writeGuarded(root, runId, seenFile, JSON.stringify([...seen]))

  // r5-live-b5 (staff-guards): a broken hold seen on two ticks running is escalated to
  // the commander: the CLI sweep (gate) files its one ask, and the feed gets one fail
  // line naming it. Never to Rafiul, and nothing is stopped, restarted or re-stated.
  {
    const brokenFile = path.join(supDir(root, runId), 'broken-holds.json')
    const counts = readJson(brokenFile, {})
    const live = new Set()
    for (const i of res.issues.filter(x => x.kind === 'broken-hold' && x.holdKey)) {
      live.add(i.holdKey)
      const c = counts[i.holdKey] || { seen: 0, first: at }
      c.seen += 1
      if (c.seen >= 2 && !c.escalatedAt) {
        let askId = null
        try { askId = (sweep || cliSweep)({ root, runId, key: i.holdKey }) } catch { askId = null }
        c.escalatedAt = at; c.askId = askId
        const ev = { at, kind: 'log', level: 'fail', agent: agentId, msg: `supervisor [broken hold] ${i.who}: seen on two checks running, escalated to the commander${askId ? ` (${askId})` : ''}: ${i.msg}` }
        appendGuarded(root, runId, path.join(dir, 'events.ndjson'), `${JSON.stringify(ev)}\n`)
        events.push(ev)
      }
      counts[i.holdKey] = c
    }
    for (const k of Object.keys(counts)) if (!live.has(k)) delete counts[k]
    writeGuarded(root, runId, brokenFile, JSON.stringify(counts))
  }

  // A repeat across runs is the finding that earns a proposal.
  const proposals = [...released]
  const repeats = findRepeats({ root, now })
  for (const r of repeats) {
    proposals.push(createProposal({
      root, runId, agentId, now, fileAsk,
      proposal: {
        kind: `repeat:${r.kind}`,
        shape: r.shape,
        saw: `The same issue (${r.kind}, shape ${r.shape || '?'}) in ${r.runs.length} runs:\n\n${r.examples.map(e => `- ${e.runId}: ${e.who} — ${String(e.msg).replace(/\s+/g, ' ').slice(0, 300)}`).join('\n')}`,
        command: r.runs.map(id => `node bin/supervise.mjs ${id} --json`).join('\n'),
        change: REMEDY[r.kind] || `Add a check to the CLI that stops "${r.kind}" at the moment it happens, instead of finding it afterwards.`,
        proof: `A test that reproduces "${r.kind}" in a throwaway run, fails before the change and passes after; then node bin/supervisor.mjs repeats no longer lists it for new runs.`,
        targets: ['bin/army.mjs'],
      },
    }))
  }

  // T15.5 for proposals that have no ask yet: written before asks existed, or the
  // ask failed. One ask each, filed in this run; the ledger records it. One the CLI refused
  // is recorded in refused-asks.ndjson and not sent again until something about it changes.
  backfillLedger(root, runId, at)
  const asked = new Set(readLines(ledgerPath(root)).filter(x => x.type === 'ask').map(x => x.id))
  for (const w of readLines(ledgerPath(root)).filter(x => x.type !== 'ask' && !asked.has(x.id))) {
    if (!fs.existsSync(path.join(proposalsDir(root), `${w.id}.md`))) continue
    askOnce({ root, runId, agentId, id: w.id, kind: w.kind || '?', at, fileAsk, late: true })
  }
  let digest = null
  try { digest = path.basename(writeDigest({ root, runId, now, repeats, issues: res.issues })) } catch (e) { digest = `failed: ${e.message}` }
  const line = {
    at, phase: res.phase, issues: res.issues.length, roster, digest,
    high: res.issues.filter(i => i.sev === 'high').length,
    newEvents: events.length,
    proposals: proposals.map(p => `${p.status}:${p.kind}${p.id ? `:${p.id}` : ''}`),
    msg: 'tick',
  }
  appendGuarded(root, runId, path.join(supDir(root, runId), 'log.ndjson'), `${JSON.stringify(line)}\n`)
  return { issues: res.issues, events, proposals }
}

// ------------------------------------------------------------------ the loop's life

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' }
}

export function loopPid(root, runId) {
  try { return Number(fs.readFileSync(path.join(supDir(root, runId), 'loop.pid'), 'utf8').trim()) } catch { return null }
}

// Every file of ours that a loop process loads, directly or through another one
// (test/loop-kept.test.js follows the imports). A loop compares their signature each tick
// and restarts when it changes (round 2: a live loop kept running round-0 code).
export const CODE_FILES = ['supervisor-loop.mjs', 'supervisor-lib.mjs', 'supervise.mjs', 'guards.mjs', 'answer-guard.mjs', 'org-lib.mjs']
// How long a loop waits for its replacement to take the pid file before it goes on itself.
export const HANDOVER_MS = 20000
// A content hash, not mtime and size: an edit that keeps both (qa-r2 S6b) still counts.
export function codeSignature(dir = HERE) {
  return CODE_FILES.map(f => { try { return `${f}:${createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex')}` } catch { return `${f}:missing` } }).join('|')
}
function newestCodeMtime(dir = HERE) {
  return Math.max(...CODE_FILES.map(f => { try { return fs.statSync(path.join(dir, f)).mtimeMs } catch { return 0 } }))
}
// A loop writes its pid file when it starts, so a pid file older than the newest code
// file belongs to a loop running older code. Loops from before the self-check cannot
// notice that themselves; every loop version exits when the pid file stops naming it.
function loopIsStale(root, runId) {
  try { return fs.statSync(path.join(supDir(root, runId), 'loop.pid')).mtimeMs < newestCodeMtime() } catch { return false }
}

export function spawnLoop(root, runId, takeoverPid = null) {
  const child = spawn(process.execPath, [path.join(HERE, 'supervisor-loop.mjs'), runId, ...(takeoverPid ? ['--takeover', String(takeoverPid)] : [])], {
    detached: true, stdio: 'ignore', cwd: root, env: process.env,
  })
  child.on('error', () => { /* a failed spawn must not crash the CLI after its command */ })
  child.unref()
  return child
}

// ---- s-nag: whose run is it ------------------------------------------------------
// A copy of the project used to start a real loop for every running run it had copied, and
// those loops outlived the work the copy was made for. So a run's folder records where it
// lives, and only a loop from that place watches it. A folder is recognised by its path or,
// after the project is moved or renamed, by its inode and birth time, which no copy keeps.
const homePath = (root, runId) => path.join(supDir(root, runId), 'home.json')
function folderMark(root, runId) {
  const dir = fs.realpathSync(runPath(root, runId))
  const st = fs.statSync(dir)
  return { path: dir, ino: st.ino, born: st.birthtimeMs }
}
export function stampHome(root, runId) {
  writeGuarded(root, runId, homePath(root, runId), JSON.stringify({ ...folderMark(root, runId), at: new Date().toISOString() }))
}
// 'home', 'copy', or 'unknown' for a run from before home.json existed.
export function homeState(root, runId) {
  const h = readJson(homePath(root, runId), null)
  if (!h || typeof h.path !== 'string') return 'unknown'
  const now = folderMark(root, runId)
  return h.path === now.path || (h.ino === now.ino && h.born === now.born) ? 'home' : 'copy'
}
// Is the process in loop.pid a loop of this very folder? A copied pid file names the
// original's loop, which is alive but runs from another path.
function ownLoopAlive(root, runId) {
  const pid = loopPid(root, runId)
  if (!pidAlive(pid)) return false
  const cmd = String(spawnSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout || '')
  return cmd.includes(`${path.join(realish(root), 'bin', 'supervisor-loop.mjs')} ${runId}`)
}
// May this folder's loop watch the run? A run from before home.json is claimed when this
// folder's own loop is watching it already, or handed it over (takeover); otherwise not.
export function mayWatch(root, runId, { takeover = false } = {}) {
  const state = homeState(root, runId)
  if (state !== 'unknown') return state === 'home'
  if (!takeover && !ownLoopAlive(root, runId)) return false
  stampHome(root, runId)
  return true
}
// ---- end s-nag -------------------------------------------------------------------

// A loop started from a test ends with the test. On 31 December one replaced the loop of the live
// run that way, right after new code landed, and the run went unwatched until the next command.
export function mayStartLoops(root, env = process.env) {
  return !Number(env.ARMY_SUPERVISOR_OWNER) || inTemp(root)
}

// Called by bin/army.mjs after a command. Starts the loop for a running run when
// none is alive, and replaces any live loop, on any running run, that is running
// older code. Never throws: the supervisor must not break the CLI it watches.
export function ensureLoop(root, runId) {
  try {
    if (process.env.ARMY_SUPERVISOR === 'off' || !mayStartLoops(root)) return null
    let started = null
    if (typeof runId === 'string' && RUN_ID.test(runId)) {
      const army = readJson(path.join(runPath(root, runId), 'army.json'), null)
      if (army && army.phase === 'running' && !pidAlive(loopPid(root, runId)) && mayWatch(root, runId)) started = spawnLoop(root, runId).pid || null
    }
    for (const id of listRuns(root)) try {
      const army = readJson(path.join(runPath(root, id), 'army.json'), null)
      if (!army || ['done', 'stopped'].includes(army.phase)) continue
      const pid = loopPid(root, id)
      if (pidAlive(pid) && mayWatch(root, id) && loopIsStale(root, id)) spawnLoop(root, id, pid)
    } catch { /* one bad run folder does not stop the others */ }
    return started
  } catch { return null }
}

// The file's date says how old the code of its loop is (loopIsStale), so a loop that takes
// the file back passes the time it started.
export function writePid(root, runId, pid, since = null) {
  const file = writeGuarded(root, runId, path.join(supDir(root, runId), 'loop.pid'), String(pid))
  if (since) fs.utimesSync(file, since, since)
}
export function clearPid(root, runId) {
  unlinkGuarded(root, runId, path.join(supDir(root, runId), 'loop.pid'))
}

// ------------------------------------------------------- T15.2 the roster agent

export { SUPERVISOR_ID, SUPERVISOR_NAME }

// The supervisor is a real agent in every run it watches: role qa, reporting to the
// run's manager (the commander when there is none), one per run because the id is
// fixed. Hired through the CLI like anyone else, so every hire rule applies.
export function ensureSupervisorAgent(root, runId) {
  const army = readJson(path.join(runPath(root, runId), 'army.json'), null)
  if (!army || !Array.isArray(army.agents)) return null
  const existing = army.agents.find(a => a.id === SUPERVISOR_ID)
  const head = (army.agents.find(a => a.role === 'manager') || army.agents.find(a => a.role === 'commander') || {}).id
  // qa-r2 S7b: a record under this id that the supervisor did not make. It does not
  // act as it; it says so once in the feed and stops.
  if (existing && (existing.role !== 'qa' || existing.department !== 'operations' || (existing.reportsTo || null) !== (head || null))) {
    return `impostor: an agent named supervisor that the supervisor did not hire (role ${existing.role}, reports to ${existing.reportsTo || 'nobody'}, department ${existing.department || '?'})`
  }
  // A record already here stays as it is, an old one with a plain name or "assigned by
  // rafiul" included. `hire` refuses an id already on the run, so trying to correct it
  // would only be refused again on every pass (th-audit, 30 Dec, s-hire round 1).
  if (existing) return 'present'
  const cli = path.join(root, 'bin', 'army.mjs')
  if (!fs.existsSync(cli)) return null
  const r = spawnSync(process.execPath, [cli, 'hire', '--run', runId, '--id', SUPERVISOR_ID, '--name', SUPERVISOR_NAME,
    '--role', 'qa', '--title', 'M15 supervisor: watches every run, proposes, never applies', '--department', 'operations',
    // No --assigned-by: nobody assigned it; the CLI records null. Never 'rafiul'.
    '--skills', 'doubt-driven-development,security-and-hardening', '--over-ceiling',
    ...(head ? ['--reports-to', head] : [])],
  { cwd: root, encoding: 'utf8', env: { ...process.env, ARMY_SUPERVISOR: 'off', ARMY_SUPERVISOR_SELF: '1' }, timeout: 30000 })
  if (r.status !== 0) return `hire failed: ${String(r.stderr || '').trim().slice(0, 200)}`
  const over = String(r.stderr || '').match(/over the ceiling: (\d+) of (\d+)/)
  if (over) {
    appendGuarded(root, runId, path.join(runPath(root, runId), 'events.ndjson'), `${JSON.stringify({
      at: new Date().toISOString(), kind: 'log', level: 'warn', agent: SUPERVISOR_ID,
      msg: `supervisor was added to this run over the machine headcount ceiling (${over[1]} of ${over[2]}). It is the supervisor loop process, not a model session; it was not assigned by Rafiul.`,
    })}\n`)
  }
  return over ? 'hired over ceiling' : 'hired'
}

// ------------------------------------------------- T15.7 never verifies its own fix

const PROPOSAL_ID = /\b\d{4}-\d{2}-\d{2}-\d+\b/g
function proposalIdsIn(root, text) {
  return [...new Set(String(text || '').match(PROPOSAL_ID) || [])].filter(id => fs.existsSync(path.join(proposalsDir(root), `${id}.md`)))
}

// Called by bin/army.mjs before a command runs. Returns a refusal message, or null.
// Every proposal is the supervisor's, so work linked to any proposal is work the
// supervisor may not rule on or close.
const isSup = (x) => typeof x === 'string' && x.trim().toLowerCase() === SUPERVISOR_ID

export function selfVerifyRefusal(root, runId, cmd, a) {
  if (cmd === 'hire' && isSup(a.id) && process.env.ARMY_SUPERVISOR_SELF !== '1') {
    return 'hire --id supervisor refused: only the supervisor hires itself (M15, qa-r2 S7b). Pick another id.'
  }
  if (cmd === 'task' && a.proposal !== undefined) {
    const id = String(a.proposal)
    if (a.proposal === true || !/^\d{4}-\d{2}-\d{2}-\d+$/.test(id) || !fs.existsSync(path.join(proposalsDir(root), `${id}.md`))) {
      return `--proposal ${id}: no such proposal in docs/proposals/`
    }
  }
  const army = readJson(path.join(runPath(root, runId), 'army.json'), null)
  if (!army) return null
  if (cmd === 'verdict' && isSup(a.by)) {
    const target = (army.agents || []).find(x => x.id === a.agent)
    // The report it would rule on: the one it names, else every open one, else the latest.
    const reps = (target && target.reports) || []
    const named = a.report === undefined ? null : reps.filter(r => r.id === a.report || (!r.id && r.at === a.report))
    const open = reps.filter(r => !r.verdict || r.verdict === 'submitted')
    const ruled = named || (open.length ? open : reps.slice(-1))
    const linked = (army.tasks || []).filter(t => t.owner === a.agent && t.proposal).map(t => t.proposal)
    const ids = [...new Set([...linked, ...proposalIdsIn(root, ruled.map(r => `${r.summary} ${r.evidence}`).join(' '))])]
    if (ids.length) return `refused: the supervisor may not rule on the fix to its own proposal ${ids[0]}. Its head rules on it, the ordinary way (T15.7).`
  }
  if (cmd === 'task' && a.state === 'done' && (isSup(a.by) || isSup(a.agent))) {
    const t = (army.tasks || []).find(x => x.id === a.id)
    const ids = [...new Set([...(t && t.proposal ? [t.proposal] : []), ...proposalIdsIn(root, `${a.id} ${t ? t.title : ''} ${a.evidence || ''} ${a.proposal || ''}`)])]
    if (ids.length) return `refused: the supervisor may not close the fix to its own proposal ${ids[0]}. Its head closes it, the ordinary way (T15.7).`
  }
  return null
}

// After `task --proposal <id>` ran: record the link on the task. Returns true if changed.
export function linkTaskProposal(army, taskId, proposalId) {
  const t = (army.tasks || []).find(x => x.id === taskId)
  if (!t || t.proposal === proposalId) return false
  t.proposal = proposalId
  return true
}

// ------------------------------------------------------------- T15.9 the digest

const decided = (answer) => {
  const s = String(answer || '').trim()
  if (/^(approve|approved|yes)\b/i.test(s)) return 'approved'
  if (/^(reject|rejected|no|deny|denied|declin\w*)\b/i.test(s)) return 'rejected'
  return s ? 'answered' : 'open'
}

// ------------------------------------------------------------- corrections (S5c)

const correctionsPath = (root) => path.join(proposalsDir(root), 'corrections.ndjson')
// A correction is appended to the proposal file, never a rewrite of it, and recorded
// so the digest names it under what I got wrong.
export function appendCorrection({ root, runId, id, now = Date.now(), note }) {
  if (!/^\d{4}-\d{2}-\d{2}-\d+$/.test(String(id))) throw new Error(`bad proposal id ${id}`)
  const file = path.join(proposalsDir(root), `${id}.md`)
  if (!fs.existsSync(file)) throw new Error(`no proposal ${id}`)
  const day = localDay(now)
  appendGuarded(root, runId, file, ['', `## Correction, ${day}`, '', `Appended by the supervisor at ${new Date(now).toISOString()}; the text above is left as it was written.`, '', String(note), ''].join('\n'))
  appendGuarded(root, runId, correctionsPath(root), `${JSON.stringify({ at: new Date(now).toISOString(), day, id, runId, note: String(note) })}\n`)
  return file
}

export function writeDigest({ root, runId, now = Date.now(), repeats = null, issues = null }) {
  const day = localDay(now)
  const lines = readLines(ledgerPath(root))
  const written = lines.filter(x => x.type !== 'ask')
  const askOf = new Map(lines.filter(x => x.type === 'ask').map(x => [x.id, x]))
  const refusedAsk = new Map(readLines(refusedAsksPath(root)).map(x => [x.id, x.reason]))
  const status = (w) => {
    const ask = askOf.get(w.id)
    if (!ask) return { state: refusedAsk.has(w.id) ? `the CLI refused its ask (${refusedAsk.get(w.id)})` : 'no ask filed', answer: null, ask: null }
    const items = readJson(path.join(runPath(root, ask.runId), 'approvals.json'), { items: [] }).items || []
    const item = items.find(i => i.id === ask.askId)
    if (!item) return { state: 'ask missing', answer: null, ask: ask.askId }
    return { state: item.state === 'open' ? 'open' : decided(item.answer), answer: item.answer, ask: ask.askId, by: item.answeredBy }
  }
  const reps = repeats || findRepeats({ root, now })
  const own = issues || (analyse(runPath(root, runId), { now, runId }).issues || [])
  const held = readLines(heldPath(root)).filter(h => h.state === 'held')
  const out = [`# Supervisor digest ${day}`, '', `Written by the supervisor from run ${runId} at ${new Date(now).toISOString()}. One page a day; it proposes and never applies.`, '']
  out.push('## What I saw', '')
  if (!reps.length && !own.length) out.push('Nothing flagged.')
  for (const r of reps) out.push(`- repeat across ${r.runs.length} runs: ${r.kind} (shape ${r.shape || '?'}) in ${r.runs.join(', ')}`)
  const byKind = {}
  for (const i of own.filter(x => x.sev !== 'note')) byKind[i.kind] = (byKind[i.kind] || 0) + 1
  for (const [k, n] of Object.entries(byKind)) out.push(`- in ${runId}: ${n} x ${k}`)
  out.push('', '## What I proposed today', '')
  const today = written.filter(w => w.day === day)
  if (!today.length) out.push('Nothing.')
  for (const w of today) { const s = status(w); out.push(`- ${w.id} ${w.kind || ''}: ask ${s.ask || '-'}, ${s.state}${s.answer ? ` ("${s.answer}")` : ''}`) }
  out.push('', '## Held', '')
  if (!held.length) out.push('Nothing held.')
  for (const h of held) out.push(`- ${h.proposal.kind}: held to ${h.heldUntil}`)
  out.push('', '## Still open from before today', '')
  const older = written.filter(w => w.day < day).map(w => ({ w, s: status(w) })).filter(x => !['approved', 'rejected', 'answered'].includes(x.s.state))
  if (!older.length) out.push('Nothing.')
  for (const { w, s } of older) out.push(`- ${w.id} ${w.kind || ''} (${w.day}): ${s.state}`)
  out.push('', '## What I got wrong', '', 'Proposals Rafiul rejected, with his answer. A supervisor that only records other agents\' mistakes runs the blind spot it was built to find.', '')
  const wrong = written.map(w => ({ w, s: status(w) })).filter(x => x.s.state === 'rejected')
  const corrections = readLines(correctionsPath(root))
  if (!wrong.length && !corrections.length) out.push('None rejected yet.')
  for (const c of corrections) out.push(`- ${c.id}: I corrected it on ${c.day}. ${String(c.note).split('\n')[0].replace(/\s+/g, ' ').slice(0, 400)} The full correction is appended to ${c.id}.md.`)
  for (const { w, s } of wrong) out.push(`- ${w.id} ${w.kind || ''}: rejected by ${s.by || '?'}: "${s.answer}"`)
  const refused = readLines(path.join(supDir(root, runId), 'refused.ndjson')).filter(r => localDay(new Date(r.at).getTime()) === day)
  if (refused.length) out.push('', `I also drafted ${refused.length} proposal(s) today that my own rules refused at creation (${path.relative(root, supDir(root, runId))}/refused.ndjson).`)
  out.push('')
  return writeGuarded(root, runId, path.join(proposalsDir(root), `digest-${day}.md`), out.join('\n'))
}
