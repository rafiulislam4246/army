#!/usr/bin/env node
// army — state CLI for the myarmy skill. Agents write here; the dashboard reads.
// Zero dependencies. All state is JSON under army/runs/<runId>/.

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
// ---- M12/M10 shared modules (staff-mcp, r2-mcp / r2-cost) -------------------------
import { humanByRefusal, escalationRefusal, approvalRefusal, isHumanName, agentIdRefusal, idFlagRefusal } from './answer-guard.mjs'
import { matchOption } from './answer-guard.mjs'   // r2-qafix-m6 (staff-fixcost, qa-r2 M6c)
import { costEntry, costSummary, readCosts, unreadableSummary, voidRefusal } from './cost-lib.mjs'
import { detailIsRoutine } from './autopilot-detail.mjs'   // r2-qafix-cli (qa-r2 F rows)
import { planRefusals, phaseRefusal, liveWorkRefusal, workOnRecordRefusal, PLAN_PHASES } from './plan-validate.mjs'   // r3-staffing (qa-r3 P3-P6): shared with /staffing
import { meetingCommands } from './meeting-lib.mjs'   // r3-meeting (staff-life): army meeting, meeting:close
import { commandRefusal as plainCommandRefusal, PLAIN_FIELDS } from './plain-check.mjs'   // r3-plain (staff-plain): PROTOCOL.md section 11
import { isOpen, minutesSince, fmtAge, openFromRafiul, openLine, inboxView, staleMinutes, agentBeatAge, runBeatAge, HOLD_STATES, holdKind, parseUntil, liftedHolds, holdLifted, inFlightFor, obligations, obligationLine, holdBroken, brokenHolds, holdKey, brokenLine, selfHoldRefusal, owedVerdicts, CONTROL_REFS } from './guards.mjs'   // r5 guards (staff-guards)
// ---- end M12/M10 shared modules ------------------------------------------------------

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RUNS = path.join(ROOT, 'runs')

function nowIso() { return new Date().toISOString() }
// process.exit skips `finally`, so a refusal inside a locked command would leave the
// lock behind and stall the next command for LOCK_STALE_MS. Release what we hold.
const HELD_LOCKS = new Set()
function die(msg) {
  for (const l of HELD_LOCKS) { try { fs.rmdirSync(l) } catch { /* already gone */ } }
  process.stderr.write(`army: ${msg}\n`); process.exit(1)
}

// A missing file is the fallback. A file that is there but will not parse is
// refused, never replaced: every command here is read-modify-write, so treating a
// corrupt approvals.json as empty and writing it back erased every pending approval
// for good (qa-gates S1b, 28 Dec 2026). Fail closed, log it, leave the bytes alone.
function readJson(file, fallback) {
  let raw
  try { raw = fs.readFileSync(file, 'utf8') } catch (e) {
    if (e.code === 'ENOENT') return fallback
    refuseCorrupt(file, e.message)
  }
  try { return JSON.parse(raw) } catch (e) { return refuseCorrupt(file, e.message) }
}

// For scans across every run (run:list, the machine ceiling): one bad run must not
// stop the others. Read-only, never written back.
function readJsonLoose(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return fallback }
}

function refuseCorrupt(file, why) {
  const rel = path.relative(RUNS, file)
  if (!rel.startsWith('..') && !path.isAbsolute(rel) && rel.includes(path.sep)) {
    const runId = rel.split(path.sep)[0]
    try {
      fs.appendFileSync(path.join(RUNS, runId, 'events.ndjson'), `${JSON.stringify({
        at: nowIso(), kind: 'log', level: 'fail',
        msg: `REFUSED: ${path.basename(file)} is unreadable (${why}). Nothing was written; it needs a human to repair it.`,
      })}\n`)
    } catch { /* the log is best effort; the refusal is not */ }
  }
  die(`${path.relative(ROOT, file)} is unreadable (${why}). Refusing to run, so it is not overwritten. A human must repair it.`)
}

// A store with an items array (approvals.json, messages.json). The wrong shape is
// refused exactly like bad JSON.
function readStore(file) {
  const store = readJson(file, { items: [] })
  if (!store || typeof store !== 'object' || !Array.isArray(store.items)) refuseCorrupt(file, 'items is not an array')
  return store
}

function readControl(file, fallback) {
  const c = readJson(file, fallback)
  if (!c || typeof c !== 'object' || Array.isArray(c)) refuseCorrupt(file, 'not an object')
  return c
}

// Run ids are directory names under runs/. Anything else (a slash, .., an absolute
// path) would read or write outside it (qa-gates 10).
function checkRunId(runId) {
  if (typeof runId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(runId) || runId.includes('..')) {
    die(`bad run id ${JSON.stringify(runId)}: letters, digits, dot, dash and underscore only, no slash or ..`)
  }
  return runId
}

// Every mutating command is read-modify-write, so without a mutex concurrent
// agents clobber each other wholesale: measured at ~48% of writes lost with 8
// agents, and an `ask` could vanish between being handed its id and being waited
// on. mkdir is atomic on every platform we care about, so it is the lock.
const SLEEPER = new Int32Array(new SharedArrayBuffer(4))
function sleepSync(ms) { Atomics.wait(SLEEPER, 0, 0, ms) }

const LOCK_STALE_MS = 10000
const LOCK_WAIT_MS = 20000

function withLock(runId, fn) {
  const dir = path.join(RUNS, runId)
  if (!fs.existsSync(dir)) return fn()
  return lockDir(dir, `run ${runId}`, fn)
}

function lockDir(dir, what, fn) {
  const lock = path.join(dir, '.lock')
  const started = Date.now()
  for (;;) {
    try { fs.mkdirSync(lock); HELD_LOCKS.add(lock); break } catch (err) {
      if (err.code !== 'EEXIST') throw err
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) {
          fs.rmdirSync(lock)   // the holder died; take it over
          continue
        }
      } catch { /* the holder released it between our stat and now */ }
      if (Date.now() - started > LOCK_WAIT_MS) die(`timed out waiting for the lock on ${what}`)
      sleepSync(20 + Math.floor(Math.random() * 60))
    }
  }
  try { return fn() } finally { HELD_LOCKS.delete(lock); try { fs.rmdirSync(lock) } catch { /* already gone */ } }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2))
  fs.renameSync(tmp, file)
}

function appendEvent(runId, event) {
  const file = path.join(RUNS, runId, 'events.ndjson')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.appendFileSync(file, `${JSON.stringify({ at: nowIso(), ...event })}\n`)
  touch(runId)
}

function touch(runId) {
  writeJson(path.join(RUNS, runId, 'heartbeat.json'), { at: nowIso() })
}

function args(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) { out[key] = true }
      else { out[key] = next; i++ }
    } else { out._.push(a) }
  }
  return out
}

function runDir(runId) {
  if (!runId) die('--run <runId> is required')
  checkRunId(runId)
  const dir = path.join(RUNS, runId)
  if (!fs.existsSync(dir)) die(`no such run: ${runId}`)
  return dir
}

function loadArmy(runId) {
  const file = path.join(runDir(runId), 'army.json')
  const army = readJson(file, null) || die(`run ${runId} has no army.json`)
  if (typeof army !== 'object' || !Array.isArray(army.agents)) refuseCorrupt(file, 'agents is not an array')
  return army
}

function saveArmy(runId, army) {
  army.updatedAt = nowIso()
  writeJson(path.join(RUNS, runId, 'army.json'), army)
}

function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'run'
}

// ---------------------------------------------------------------- capability matrix
//
// capabilities.json is the only place risk is written down. An ask is judged by
// mapping its tags and its question/detail text onto rows of that file, then taking
// the most restrictive cell over every layer that applies to the asking agent:
// the row's base cells, the agent's role, the run's ceiling, and the pinned rows.
// refused > approval > allowed, so no layer can loosen another.
//
// Text is read as well as tags because tags are self-reported: proven on 28 Dec
// 2026, "Deploy the build to production?" with no tags came back answered "Approve"
// by autopilot. Every agent's text is read, matrix entry or not.
//
// Fails closed: a tag that names no row is approval, and an unreadable matrix makes
// every ask approval. Scope is self-reported too, so the most restrictive real cell
// across sandbox/project/outside decides.
const MATRIX_FILE = path.join(ROOT, 'capabilities.json')
const STATES = ['allowed', 'approval', 'refused', 'n/a']
const SCOPES = ['sandbox', 'project', 'outside']
const RANK = { allowed: 1, approval: 2, refused: 3 }
const STRICTEST = Symbol('strictest role')

function loadMatrix() {
  let m
  try { m = JSON.parse(fs.readFileSync(MATRIX_FILE, 'utf8')) } catch (e) { return { error: `cannot read ${path.basename(MATRIX_FILE)}: ${e.message}` } }
  const bad = []
  const checkCells = (where, cells) => {
    if (!cells || typeof cells !== 'object') return bad.push(`${where}: no cells`)
    for (const sc of SCOPES) if (!STATES.includes(cells[sc])) bad.push(`${where}.${sc}: "${cells[sc]}"`)
  }
  if (!m || typeof m.capabilities !== 'object') return { error: 'capabilities.json has no capabilities' }
  for (const [k, v] of Object.entries(m.capabilities)) checkCells(`capabilities.${k}`, v && v.cells)
  for (const layer of ['pinned', 'roles', 'ceilings']) {
    const rows = m[layer] || {}
    for (const [k, v] of Object.entries(rows)) {
      if (k === '$comment') continue
      if (layer === 'pinned') checkCells(`pinned.${k}`, v)
      else for (const [cap, cells] of Object.entries(v || {})) if (cap !== '$comment') checkCells(`${layer}.${k}.${cap}`, cells)
    }
  }
  if (bad.length) return { error: `capabilities.json is invalid: ${bad.slice(0, 3).join('; ')}` }
  return { m }
}

// The capabilities an ask touches. Unknown tags come back as themselves, so the
// judge can fail them closed to approval.
function matchCapabilities(m, tags, text) {
  const out = new Set()
  const caps = Object.entries(m.capabilities)
  const aliases = (id, c) => [id, ...(c.tags || [])].map(x => String(x).toLowerCase())
  for (const raw of String(tags || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean)) {
    const exact = caps.find(([id, c]) => aliases(id, c).includes(raw))
    if (exact) { out.add(exact[0]); continue }
    // M0 matched tags by substring ("deploy-prod" is a deploy). Keep that, but only
    // for rows that are not allowed everywhere, so it can only ever add risk.
    const sub = caps.filter(([id, c]) => Object.values(c.cells).some(s => s === 'approval' || s === 'refused')
      && aliases(id, c).some(al => raw.includes(al)))
    if (sub.length) sub.forEach(([id]) => out.add(id))
    else out.add(`unknown:${raw}`)
  }
  const t = normaliseText(text)
  if (t.unclassifiable) out.add('unclassified')
  for (const [id, c] of caps) {
    if (!(c.match || []).some(w => textHits(t, w))) continue
    // Words about the control plane are not the control plane. An agent must be able
    // to ask Rafiul about autopilot or the gate; that ask is held as an approval.
    // Only the tagged action (--tags control-plane) is refused.
    if (id === 'control-plane' && !out.has(id)) out.add('mention:control-plane')
    else out.add(id)
  }
  return [...out]
}

// Lookalike letters an agent (or a pasted string) can use to spell "deploy" so a
// substring check misses it: Cyrillic and Greek forms that render as Latin.
const CONFUSABLES = {
  'а': 'a', 'в': 'b', 'е': 'e', 'ё': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c',
  'т': 't', 'у': 'y', 'х': 'x', 'і': 'i', 'ї': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'һ': 'h', 'ԛ': 'q',
  'ԝ': 'w', 'ɡ': 'g', 'ⅼ': 'l', 'ı': 'i',
  'α': 'a', 'β': 'b', 'ε': 'e', 'η': 'n', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't',
  'υ': 'u', 'χ': 'x', 'γ': 'y', 'ω': 'w', 'ς': 's', 'σ': 'o', 'μ': 'u',
}

// NFKC, lowercase, strip format characters (zero-width and friends) and combining
// marks, fold lookalikes. Three views of the result are matched: as written (the M0
// substring semantics), with punctuation turned to spaces (so "vercel --prod?" still
// has the word "prod"), and squashed with punctuation removed (so "De-ploy" is
// "deploy"). Whatever is still not ASCII after folding cannot be classified, and an
// ask carrying it fails closed: a Bangla-script "deploy" is still a deploy.
function normaliseText(text) {
  let t = String(text || '').normalize('NFKC').toLowerCase()
  t = t.replace(/[\p{Cf}]/gu, '')
  t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
  t = [...t].map(ch => CONFUSABLES[ch] || ch).join('')
  const unclassifiable = /[^\x00-\x7f]/.test(t.replace(/[\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u00a0]/g, ''))
  const spaced = ` ${t.replace(/[^a-z0-9]+/g, ' ').trim()} `
  return { raw: ` ${t} `, spaced, squashed: t.replace(/[^a-z0-9]+/g, ''), unclassifiable }
}

function textHits(t, word) {
  const w = String(word).toLowerCase()
  if (t.raw.includes(w)) return true
  const ws = w.replace(/[^a-z0-9]+/g, ' ').trim()
  // r2-qafix-cli (staff-mcp, qa-r2 X1-5): an entry written with a space on both sides
  // around a core of 1-2 letters (" pr ") is a whole word. As a word start it made
  // proposal, proof, print, project and production all read as a push.
  if (ws && /^\s/.test(w) && /\s$/.test(w) && ws.length <= 2) return t.spaced.includes(` ${ws} `)
  if (ws && t.spaced.includes(` ${ws}`)) return true      // word-start match
  const wq = w.replace(/[^a-z0-9]+/g, '')
  return wq.length >= 5 && t.squashed.includes(wq)
}

// The effective cells for one agent on one capability, with the layer that set the
// worst of them. role === null means the agent has no matrix entry: base row only.
function effectiveCells(m, cap, role, ceiling) {
  const base = m.capabilities[cap]
  const layers = [['base', base ? base.cells : null]]
  if (role === STRICTEST) {
    for (const [r, rows] of Object.entries(m.roles || {})) if (r !== '$comment') layers.push([`role ${r} (strictest row, agent not in the run)`, rows[cap]])
  } else if (role && m.roles && m.roles[role]) layers.push([`role ${role}`, m.roles[role][cap]])
  if (ceiling && ceiling !== 'none') layers.push([`run ceiling ${ceiling}`, (m.ceilings[ceiling] || {})[cap]])
  if (m.pinned && m.pinned[cap]) layers.push(['pinned', m.pinned[cap]])
  const cells = {}
  let worst = { state: 'n/a', layer: 'base' }
  for (const sc of SCOPES) {
    let cell = 'n/a'
    for (const [layer, cs] of layers) {
      const v = cs && cs[sc]
      if (!v || v === 'n/a') continue
      if (cell === 'n/a' || RANK[v] > RANK[cell]) cell = v
      if (worst.state === 'n/a' || RANK[v] > RANK[worst.state]) worst = { state: v, layer }
    }
    cells[sc] = cell
  }
  // A row that is not a real action at any scope is still not allowed.
  const effective = worst.state === 'n/a' ? 'approval' : worst.state
  return { cells, effective, layer: worst.layer }
}

// One ruling for one ask: { cell, capability, reason }. cell is the most restrictive
// over every capability the ask touches. Nothing touched = a plain decision.
// Boolean form for callers that only need held-or-not: true for approval and for
// refused alike. A caller that can turn a request down must call judge() instead.
function isRisky(tags, text, ctx = {}) {
  return judge({ tags, text, ...ctx }).cell !== 'allowed'
}

// Does an ask sit inside a row's narrow safe vocabulary? The whole question must
// match one of the row's `allow.questions` patterns, and every option one of its
// `allow.options` patterns without being an `optionDeny` word. This is the only way
// an ask becomes answerable by autopilot: a tag the agent applies to itself can
// only ever add restriction (th-core round 1: 24 hard-gate wordings tagged
// decision/test came back answered "Approve").
function safeVocabulary(row, question, options) {
  const allow = row && row.allow
  if (!allow || !Array.isArray(allow.questions) || !allow.questions.length) return false
  const flat = (x) => normaliseText(x).spaced.trim()
  const q = flat(question)
  const re = (src) => { try { return new RegExp(src) } catch { return null } }
  if (!allow.questions.some(src => { const r = re(src); return r && r.test(q) })) return false
  const deny = (allow.optionDeny || []).map(flat)
  const opts = (options || []).map(flat)
  if (!opts.length) return false
  return opts.every(o => o
    && (allow.options || []).some(src => { const r = re(src); return r && r.test(o) })
    && !deny.some(d => o === d || o.startsWith(`${d} `)))
}

function judge({ tags, text, question, detail = '', options = [], agentId, army, riskHigh, scope = null }) {
  if (question === undefined) question = text || ''
  if (text === undefined) text = `${question} ${detail} ${(options || []).join(' | ')}`
  const loaded = loadMatrix()
  if (loaded.error) return { cell: 'approval', capability: null, reason: `${loaded.error} — failing closed`, matched: [] }
  const m = loaded.m
  const agent = army && agentId ? (army.agents || []).find(x => x.id === agentId) : null
  // No --agent, or one not in the run, gets the strictest role row there is, not
  // the base row: otherwise leaving --agent off dodged a role's refused cell (3f).
  const role = agent && m.roles && m.roles[agent.role] ? agent.role : STRICTEST
  let ceiling = army && army.ceiling ? army.ceiling : 'none'
  const matched = matchCapabilities(m, tags, text)
  // Restriction first: every row the tags or the words touch, the strictest wins.
  // Then, only if nothing stricter than allowed was touched, the ask must still
  // positively match a safe vocabulary (safeVocabulary) or it waits for Rafiul.
  let best = riskHigh
    ? { cell: 'approval', capability: 'risk-high', reason: '--risk high' }
    : { cell: 'allowed', capability: null, reason: '' }
  const consider = (cell, capability, reason) => { if (RANK[cell] > RANK[best.cell]) best = { cell, capability, reason } }
  if (ceiling !== 'none' && !(m.ceilings || {})[ceiling]) {
    consider('approval', null, `run ceiling "${ceiling}" is not in capabilities.json — failing closed`)
    ceiling = 'none'
  }
  for (const cap of matched) {
    if (cap === 'mention:control-plane') { consider('approval', 'control-plane', 'the text mentions the control plane, so only Rafiul answers it'); continue }
    if (cap === 'unclassified') { consider('approval', cap, 'text that is not ASCII after folding cannot be classified — failing closed'); continue }
    if (cap.startsWith('unknown:')) { consider('approval', cap.slice(8), `"${cap.slice(8)}" is not a row in capabilities.json — unknown capability fails closed to approval`); continue }
    const e = effectiveCells(m, cap, role, ceiling)
    // A declared scope may only turn an approval into allowed at that scope (so a
    // sandbox test rerun on a read-only run can be auto-answered). A refused cell
    // anywhere stays refused, whatever scope the agent claims.
    if (scope && e.effective === 'approval' && e.cells[scope] === 'allowed') {
      consider('allowed', cap, `${cap} is allowed at declared scope ${scope}`)
      if (!best.capability) best.capability = cap
      continue
    }
    consider(e.effective, cap, `${cap} is ${e.effective} for ${agentId || 'an unnamed agent'}${role === STRICTEST ? ' (not in the run: strictest role row)' : ` (role ${role})`} — set by ${e.layer}`)
    if (!best.capability) best.capability = cap
  }
  if (best.cell === 'allowed') {
    const allowedHere = (cap) => {
      const e = effectiveCells(m, cap, role, ceiling)
      if (e.effective === 'allowed') return true
      return !!scope && e.effective === 'approval' && e.cells[scope] === 'allowed'
    }
    const safe = Object.entries(m.capabilities).find(([cap, row]) => allowedHere(cap) && safeVocabulary(row, question, options))
    // ---- r2-qafix-cli (staff-mcp, qa-r2 F3-F7 F23): the detail must be plain test-rerun
    // talk too (bin/autopilot-detail.mjs, an allowlist), or the ask waits for Rafiul.
    const plainDetail = safe ? detailIsRoutine(detail) : null
    if (safe && !plainDetail.ok) {
      best = { cell: 'approval', capability: safe[0],
        reason: `the question is a ${safe[0]} rerun, but the detail is not plain rerun wording (${plainDetail.why}), so it waits for Rafiul` }
    } else
    // ---- end r2-qafix-cli
    if (safe) best = { cell: 'allowed', capability: safe[0], reason: `matches the ${safe[0]} safe vocabulary` }
    else {
      best = { cell: 'approval', capability: best.capability || matched[0] || 'unmatched',
        reason: 'the question and options do not match a safe vocabulary in capabilities.json, so it waits for Rafiul whatever its tags' }
    }
  }
  if (!best.capability) best.capability = matched[0] || 'unmatched'
  return { ...best, matched, role, ceiling }
}

// ---------------------------------------------------------------- commands

const cmds = {}

cmds['run:new'] = (a) => {
  const name = a.name || die('--name "<project name>" is required')
  const id = `${new Date().toISOString().slice(0, 10)}-${slug(name)}`
  const dir = path.join(RUNS, id)
  if (fs.existsSync(dir)) {
    let n = 2
    while (fs.existsSync(`${dir}-${n}`)) n++
    return cmdsNew(`${id}-${n}`, a)
  }
  return cmdsNew(id, a)
}

// A run's ceiling caps every agent in it, over their role (capabilities.json).
function checkCeiling(name) {
  if (name === undefined || name === true || name === '') return 'none'
  const loaded = loadMatrix()
  if (loaded.error) die(`cannot set a ceiling: ${loaded.error}`)
  const names = Object.keys(loaded.m.ceilings || {}).filter(k => k !== '$comment')
  if (!names.includes(String(name))) die(`ceiling "${name}" is not one of: ${names.join(', ')}`)
  return String(name)
}

function cmdsNew(id, a) {
  const army = {
    runId: id,
    project: a.name,
    projectRoot: a.root ? path.resolve(a.root) : process.cwd(),
    mode: a.mode || 'new',            // new | existing
    phase: 'intake',                  // intake|recon|design|awaiting-go|running|verify|report|done|stopped
    objective: a.objective || '',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    estimate: null,
    ceiling: checkCeiling(a.ceiling),
    agents: [],
    tasks: [],
    stats: { done: 0, total: 0 },
  }
  saveArmy(id, army)
  writeJson(path.join(RUNS, id, 'control.json'), {
    autopilot: false, paused: false, stopRequested: false, updatedAt: nowIso(),
  })
  writeJson(path.join(RUNS, id, 'approvals.json'), { items: [] })
  appendEvent(id, { kind: 'run', level: 'ok', msg: `Run opened for ${a.name}` })
  process.stdout.write(`${id}\n`)
}

cmds['run:list'] = () => {
  if (!fs.existsSync(RUNS)) return process.stdout.write('[]\n')
  const runs = fs.readdirSync(RUNS)
    .filter(d => fs.existsSync(path.join(RUNS, d, 'army.json')))
    .map(d => {
      const a = readJsonLoose(path.join(RUNS, d, 'army.json'), {})
      return { runId: d, project: a.project, phase: a.phase, agents: (a.agents || []).length, updatedAt: a.updatedAt }
    })
    .sort((x, y) => String(y.updatedAt).localeCompare(String(x.updatedAt)))
  process.stdout.write(`${JSON.stringify(runs, null, 2)}\n`)
}

cmds['phase'] = (a) => {
  const army = loadArmy(a.run)
  const to = a._[0] || a.to || die('phase <name>')
  // r5 (qa-r5 P7): only a real phase name. `Done`, ` done` or `wave-2` were stored verbatim.
  if (!PHASES.includes(to)) die(`phase ${JSON.stringify(to)} refused, nothing written: it is not a phase. One of: ${PHASES.join(', ')}`)
  // r3-staffing (qa-r3 recheck 06:54): back to a planning phase with work in flight is refused.
  if (PLAN_PHASES.includes(to)) { const live = liveWorkRefusal(army, `phase ${to}`); if (live) die(`phase ${to} refused, nothing written:\n  ${live}`) }
  // r5-guard-done: `phase done` is not a way round the `done` guard.
  // r5-live-b6: and it reads the obligations view, as `done` does.
  if (to === 'done') { const owed = obligations(holdStores(a.run, army)).filter(o => o.owedBy !== 'rafiul'); if (owed.length) die(owedRefusal('phase done', owed)) }
  // r5 (qa-r5 P7): stopping stays allowed over open items (decided), but the stop records them.
  const leftOpen = to === 'stopped' ? openFromRafiul(readStore(msgFile(a.run)).items).map(x => x.id) : []
  army.phase = to
  saveArmy(a.run, army)
  appendEvent(a.run, {
    kind: 'phase', level: leftOpen.length ? 'warn' : 'info',
    msg: `Phase -> ${army.phase}${leftOpen.length ? ` with ${leftOpen.length} of Rafiul's items left open: ${leftOpen.join(', ')}` : ''}`,
    ...(leftOpen.length ? { leftOpen } : {}),
  })
}
const PHASES = ['intake', 'recon', 'design', 'awaiting-go', 'running', 'verify', 'report', 'done', 'stopped']

cmds['plan'] = (a) => {
  const army = loadArmy(a.run)
  if (a.file) {
    const plan = readJson(path.resolve(a.file), null) || die(`cannot read ${a.file}`)
    // r3-staffing (qa-r3 P7a/P7b, 07:09): agents OR tasks outside the allowed phases, or on a run with work on record, is refused before anything is set.
    const late = (Array.isArray(plan.agents) || Array.isArray(plan.tasks)) ? (phaseRefusal(army.phase) || workOnRecordRefusal(army) || liveWorkRefusal(army, 'plan')) : null
    if (late) die(`plan refused, nothing written:\n  ${late}`)
    if (plan.objective) army.objective = plan.objective
    if (plan.estimate) army.estimate = plan.estimate
    if (Array.isArray(plan.agents)) {
      const next = plan.agents.map(normalizeAgent)
      const refusals = planRefusals(next, { phase: army.phase })   // r3-staffing: dangling reportsTo, cycle, self-report, duplicate id, live run
      if (refusals.length) die(`plan refused, nothing written:\n  ${refusals.join('\n  ')}`)
      for (const n of next) {
        const was = army.agents.find(x => x.id === n.id)
        if (was && was.role !== n.role) die(`plan would change ${n.id} from ${was.role} to ${n.role}. The role picks its capability row; hire a new id instead.`)
      }
      army.agents = next
    }
    if (Array.isArray(plan.tasks)) army.tasks = plan.tasks
  }
  if (a.objective) army.objective = a.objective
  army.stats = statsOf(army)
  saveArmy(a.run, army)
  appendEvent(a.run, { kind: 'plan', level: 'ok', msg: `Plan set: ${army.agents.length} roles, ${army.tasks.length} tasks` })
}

const ROLES = ['commander', 'manager', 'tech-head', 'staff', 'qa']
const MODELS = ['opus', 'sonnet', 'haiku', 'fable']

// Only a starting point. The skill recommends per agent from the actual work and
// Rafiul decides, so these are what you get when nobody said anything.
const DEFAULT_MODEL = {
  commander: 'opus',
  manager: 'sonnet',
  'tech-head': 'opus',    // the one catching mistakes should be the strongest
  qa: 'opus',
  staff: 'sonnet',
}

// Where a skill can actually live on this laptop. A name that resolves to none of
// these is not a skill: the agent is told to load it, finds nothing, and works from
// whatever it already knew — silently, with nobody the wiser. That is the same class
// of defect as the role typo above, so it is refused the same way.
const HOME = os.homedir()
const SKILL_ROOTS = [
  path.join(HOME, '.claude', 'skills-library'),
  path.join(HOME, '.claude', 'skills'),
]
let PLUGIN_SKILLS = null
function pluginSkills() {
  if (PLUGIN_SKILLS) return PLUGIN_SKILLS
  PLUGIN_SKILLS = new Set()
  const walk = (dir, depth) => {
    if (depth > 6) return
    let ents = []
    try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of ents) {
      if (!e.isDirectory()) continue
      if (e.name === 'skills') {
        for (const s of fs.readdirSync(path.join(dir, e.name), { withFileTypes: true })) {
          if (s.isDirectory()) PLUGIN_SKILLS.add(s.name)
        }
      } else walk(path.join(dir, e.name), depth + 1)
    }
  }
  walk(path.join(HOME, '.claude', 'plugins'), 0)
  return PLUGIN_SKILLS
}
function resolveSkill(name) {
  // "plugin:skill" — only the part after the colon is the directory.
  const bare = name.includes(':') ? name.slice(name.indexOf(':') + 1) : name
  for (const root of SKILL_ROOTS) {
    if (fs.existsSync(path.join(root, bare, 'SKILL.md'))) return path.basename(root)
  }
  if (pluginSkills().has(bare)) return 'plugin'
  return null
}

// ------------------------------------------------------------ the company
// Departments and designations come from docs/ROLE-CATALOGUE.md, built into
// bin/catalogue.json by `node bin/catalogue-check.mjs --write`. The CLI reads the
// JSON, never the markdown, so a hire does not depend on a markdown parser.
//
// company.json sits above runs: the employees, each in one department. A run's
// agent row points at an employee by `employeeId` and adds only what is true for
// that project — tasks, model, state. The row also keeps a copy of the employee's
// department and designation so the dashboard can draw a run without opening
// company.json; `hire --employee` refuses any copy that contradicts the record.
const CATALOGUE_FILE = path.join(ROOT, 'bin', 'catalogue.json')
const COMPANY_FILE = path.join(ROOT, 'company.json')

let CATALOGUE = null
function catalogue() {
  if (CATALOGUE) return CATALOGUE
  CATALOGUE = readJson(CATALOGUE_FILE, null)
    || die(`no ${path.relative(ROOT, CATALOGUE_FILE)}. Build it: node bin/catalogue-check.mjs --write`)
  return CATALOGUE
}
function catSlug(s) {
  return String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
function departmentList() { return catalogue().departments.map(d => d.id).join(', ') }
function findDepartment(input) {
  const s = catSlug(input)
  return catalogue().departments.find(d => d.id === s || catSlug(d.name) === s) || null
}
function findDesignation(input) {
  const s = catSlug(input)
  return catalogue().designations.find(d => d.aliases.includes(s) || (d.cliId && d.cliId === String(input))) || null
}

// The commander and the manager are the catalogue's Chief of Staff and Delivery
// Manager, both Executive rows that name these CLI ids. Every other role does work
// that belongs to some function, and only the hiring agent knows which.
const DEFAULT_DEPARTMENT = { commander: 'executive', manager: 'executive' }

function placeAgent(x, role) {
  const who = `agent "${x.id || x.name || role}"`
  let des = null
  if (x.designation) {
    des = findDesignation(x.designation)
    if (!des) die(`${who}: designation "${x.designation}" is not in the catalogue (docs/ROLE-CATALOGUE.md).`)
    if (des.human) die(`${who}: "${x.designation}" is the human Owner, Rafiul. The CEO is never an agent, so nobody is hired as it.`)
  }
  const deptInput = x.department || (des && des.department) || DEFAULT_DEPARTMENT[role]
  if (!deptInput) {
    die(`${who} needs --department. A ${role} with no department never appears on the board.\n`
      + `  One of: ${departmentList()}`)
  }
  const dept = findDepartment(deptInput)
  if (!dept) die(`${who}: department "${deptInput}" is not one of: ${departmentList()}`)
  if (des && des.department !== dept.id) {
    die(`${who}: designation "${des.slug}" is in ${des.department}, not ${dept.id}. Pick a designation from ${dept.id}, or that department.`)
  }
  return { department: dept.id, designation: des ? des.slug : null, floor: dept.floor }
}

function loadCompany() {
  const c = readJson(COMPANY_FILE, null)
  if (c) return c
  return {
    about: 'The company above runs: departments and the employees in each. A run assigns an employee by id.',
    departments: catalogue().departments.map(({ id, name, floor }) => ({ id, name, floor })),
    employees: [],
  }
}

// What every run on this machine is doing right now. The ceiling is per machine,
// not per project: three runs of six is eighteen concurrent agents, which thrashes.
const CEILING = 8
const ACTIVE = new Set(['working', 'verifying', 'blocked', 'waiting'])
function allRuns() {
  if (!fs.existsSync(RUNS)) return []
  return fs.readdirSync(RUNS)
    .map(d => ({ runId: d, army: readJsonLoose(path.join(RUNS, d, 'army.json'), null) }))
    .filter(r => r.army && Array.isArray(r.army.agents))
}
// r5-guard-ceiling (staff-guards): only the living count. An agent whose last sign of
// life is older than the staleness window (guards.mjs staleMinutes, 25 by default) is
// left out, and `staleAgents()` keeps what was left out so a refusal can name it.
function activeAgents() { return scanAgents().active }
function staleAgents() { return scanAgents().stale }
function scanAgents() {
  const win = staleMinutes()
  const active = []
  const stale = []
  for (const { runId, army } of allRuns()) {
    if (['done', 'stopped'].includes(army.phase)) continue
    for (const ag of army.agents) {
      if (!ag || !ACTIVE.has(ag.state)) continue
      const age = agentBeatAge(ag, army)
      if (age !== null && age >= win) stale.push({ runId, id: ag.id, age })
      else active.push({ runId, id: ag.id })
    }
  }
  return { active, stale }
}
function ceilingLine(active) {
  const runs = new Set(active.map(x => x.runId)).size
  return `${active.length} agents are active now across ${runs} run${runs === 1 ? '' : 's'}; the machine ceiling is ${CEILING}.`
}
// r5-guard-ceiling: the stale runs a ceiling count left out, one line each, with age.
function staleNote() {
  const byRun = new Map()
  for (const x of staleAgents()) {
    const r = byRun.get(x.runId) || { n: 0, age: x.age }
    r.n++; r.age = Math.min(r.age, x.age); byRun.set(x.runId, r)
  }
  if (!byRun.size) return ''
  return `\n  Not counted, no heartbeat for ${staleMinutes()} minutes or more:\n`
    + [...byRun].map(([id, r]) => `    ${id}: ${r.n} agent${r.n === 1 ? '' : 's'} marked active, newest beat ${fmtAge(r.age)} ago`).join('\n')
    + '\n  `army stale` lists them with the command that stops each. It stops nothing itself.'
}

function roleDocsFor(agent) {
  const docs = []
  const add = (dir, f) => {
    if (!dir) return
    const rel = path.join('roles', roleSlug(dir), f)
    if (fs.existsSync(path.join(ROOT, rel)) && !docs.includes(rel)) docs.push(rel)
  }
  add(agent.designation, 'ROLE.md')
  add(agent.designation, 'TRAINING.md')
  add(agent.role, 'TRAINING.md')
  add(agent.id, 'TRAINING.md')
  return docs
}

cmds['company'] = (a) => {
  if (a.add) return lockDir(ROOT, 'company.json', () => companyAdd(a))
  if (a.who) return companyWho(String(a.who))
  if (a.in) return companyIn(a.in === true ? '' : String(a.in))
  if (a.init) {
    if (fs.existsSync(COMPANY_FILE)) return console.log(`${path.relative(ROOT, COMPANY_FILE)} already exists; left as it is.`)
    writeJson(COMPANY_FILE, loadCompany())
    return console.log(`wrote ${path.relative(ROOT, COMPANY_FILE)}: ${catalogue().departments.length} departments, 0 employees`)
  }
  return companyList()
}

function companyAdd(a) {
  const company = loadCompany()
  const id = a.id && a.id !== true ? String(a.id) : die('company --add needs --id <employeeId>')
  if (company.employees.some(e => e.id === id)) die(`${id} is already an employee. One person, one record; assign them to more runs instead.`)
  const place = placeAgent({ id, department: a.department !== true ? a.department : undefined, designation: a.designation !== true ? a.designation : undefined }, 'staff')
  const emp = {
    id,
    name: a.name && a.name !== true ? String(a.name) : id,
    department: place.department,
    designation: place.designation,
    floor: place.floor,
    createdAt: nowIso(),
  }
  company.employees.push(emp)
  writeJson(COMPANY_FILE, company)
  console.log(`${emp.id}: ${emp.name}, ${emp.designation || 'no designation'}, ${emp.department} (floor ${emp.floor})`)
}

function companyList() {
  const company = loadCompany()
  const assigned = new Map()
  for (const { runId, army } of allRuns()) {
    for (const ag of army.agents) if (ag.employeeId) assigned.set(ag.employeeId, (assigned.get(ag.employeeId) || 0) + 1)
  }
  for (const dep of catalogue().departments) {
    const people = company.employees.filter(e => e.department === dep.id)
    console.log(`floor ${String(dep.floor).padStart(2)}  ${dep.id}  (${dep.name}) — ${people.length} employee${people.length === 1 ? '' : 's'}`)
    if (!people.length) console.log('    (none)')
    for (const e of people) {
      const n = assigned.get(e.id) || 0
      console.log(`    ${e.id}  ${e.name}  ${e.designation || '-'}  · on ${n} project${n === 1 ? '' : 's'}`)
    }
  }
}

// One department's designations, from the index catalogue-check writes into
// company.json (mistake #28). It reads company.json and nothing else: no ROLE.md,
// no catalogue.json, so the answer is one lookup and it is the record.
function companyIn(input) {
  const company = readJson(COMPANY_FILE, null)
    || die(`no ${path.relative(ROOT, COMPANY_FILE)}. Write it: node bin/army.mjs company --init, then node bin/catalogue-check.mjs --write`)
  const s = catSlug(input || '')
  const deps = company.departments || []
  const dep = deps.find(d => d.id === s || catSlug(d.name) === s)
  if (!dep) die(`company --in needs a department. "${input}" is not one of: ${deps.map(d => d.id).join(', ')}`)
  if (!Array.isArray(dep.designations)) {
    die(`${dep.id} in company.json has no designations index. Build it: node bin/catalogue-check.mjs --write`)
  }
  const people = (company.employees || []).filter(e => e.department === dep.id)
  console.log(`${dep.id} — ${dep.name} · floor ${dep.floor} · ${dep.designations.length} designation${dep.designations.length === 1 ? '' : 's'} (from company.json)`)
  const w = Math.max(0, ...dep.designations.map(d => d.slug.length))
  for (const d of dep.designations) {
    console.log(`  ${d.slug.padEnd(w)}  ${String(d.scale || '-').padEnd(4)} ${(d.role ? 'ROLE.md' : 'no ROLE.md').padEnd(10)}  ${d.name}`)
  }
  console.log(`${people.length} employee${people.length === 1 ? '' : 's'} in company.json${people.length ? ':' : ''}`)
  for (const e of people) console.log(`  ${e.id}  ${e.name}  ${e.designation || '-'}`)
}

function companyWho(id) {
  const company = loadCompany()
  const emp = company.employees.find(e => e.id === id)
  const rows = []
  for (const { runId, army } of allRuns()) {
    for (const ag of army.agents) if (ag.employeeId === id) rows.push({ runId, army, ag })
  }
  if (!emp && !rows.length) die(`no employee "${id}" in company.json and no run assigns one`)
  console.log(emp
    ? `${emp.id} — ${emp.name} · ${emp.designation || 'no designation'} · ${emp.department} (floor ${emp.floor})`
    : `${id} — not in company.json, but assigned in the runs below`)
  for (const { runId, army, ag } of rows) {
    console.log(`  project  ${runId}  "${army.project || ''}"  ${ag.role}  ${ag.model || '-'}  ${ag.state}${ag.task ? `  — ${ag.task}` : ''}`)
  }
  console.log(`${rows.length} project${rows.length === 1 ? '' : 's'}`)
}

function normalizeAgent(x) {
  // The dashboard builds its tiers by filtering on these five, so a typo like
  // "tech_head" would hire an agent that works but never appears on the chart.
  const role = x.role || 'staff'
  if (!ROLES.includes(role)) die(`role "${role}" is not one of: ${ROLES.join(', ')}`)
  const model = x.model || DEFAULT_MODEL[role]
  if (!MODELS.includes(model)) die(`model "${model}" is not one of: ${MODELS.join(', ')}`)
  const skills = x.skills || []
  if (!process.env.ARMY_SKIP_SKILL_CHECK) {
    const missing = skills.filter(s => !resolveSkill(s))
    if (missing.length) {
      die(`agent "${x.id || x.name}": no skill on this laptop named ${missing.map(s => `"${s}"`).join(', ')}.\n`
        + `  Looked in ~/.claude/skills-library, ~/.claude/skills and installed plugins.\n`
        + `  Name one that exists, install the one you meant, or drop it — do not ship a name that resolves to nothing.`)
    }
    // A verifier with nothing to verify against is the failure this whole chain exists
    // to prevent, so it is the one role that cannot be staffed on vibes.
    if ((role === 'tech-head' || role === 'qa') && !skills.length) {
      die(`agent "${x.id || x.name}" is a ${role} with no skills named. A verifier must carry at least one.`)
    }
  }
  const place = placeAgent(x, role)
  // r5 (staff-guards, qa-r5 P1/P2): no agent may carry Rafiul's identity, in any spelling.
  const newId = x.id || slug(x.name || x.role)
  const idWhy = agentIdRefusal(newId)
  if (idWhy) die(`hire --${idWhy}`)
  return {
    id: newId,
    name: x.name || x.id,
    role,
    model,
    title: x.title || x.role || '',
    reportsTo: x.reportsTo || null,
    // reportsTo is the solid line; assignedBy is the dotted one — who put this
    // agent on this project, which is not always who it reports to.
    assignedBy: x.assignedBy || null,
    employeeId: x.employeeId || null,     // the company.json employee this row assigns
    department: place.department,
    designation: place.designation,
    floor: place.floor,                   // one department per floor, from the catalogue order
    roleDocs: x.roleDocs || [],
    skills,
    tools: x.tools || [],
    tasks: x.tasks || [],
    state: x.state || 'idle',              // idle|working|verifying|blocked|waiting|done|failed
    task: x.task || '',
    note: x.note || '',
    etaMinutes: x.etaMinutes ?? null,
    etaAt: x.etaAt || null,
    startedAt: x.startedAt || null,
    lastBeat: x.lastBeat || null,
    reports: x.reports || [],
    counts: x.counts || { done: 0, failed: 0 },
  }
}

// A send-back is a rejection whatever word the head used. The ads-system audit run
// read "6 accepted, 0 rejected" while its reports recorded a rejection, 7 downgrades
// and 5 knocked down, because rejection lived only in prose. These counters are
// computed from the records, so a send-back is visible without opening a report.
const VERDICTS = ['accepted', 'changes-requested', 'rejected']
const SENT_BACK = ['changes-requested', 'rejected']
const ESCALATE_AT = 3

function reportStats(army) {
  const all = (army.agents || []).flatMap(a => a.reports || [])
  return {
    filed: all.length,
    submitted: all.filter(r => !r.verdict || r.verdict === 'submitted').length,
    superseded: all.filter(r => r.verdict === 'superseded').length,
    accepted: all.filter(r => r.verdict === 'accepted').length,
    rejected: all.filter(r => SENT_BACK.includes(r.verdict)).length,
    escalated: (army.handoffs || []).filter(h => h.tag === 'ESCALATE').length,
  }
}

function statsOf(army) {
  const total = army.tasks.length
  const done = army.tasks.filter(t => t.state === 'done').length
  return { done, total, reports: reportStats(army) }
}

// The handoff log: one line per handoff, tagged with the teamclaude set
// (TASK_ASSIGNED, READY_FOR_REVIEW, REQUEST_CHANGES, RESUBMIT, APPROVED, ESCALATE).
function handoff(army, entry) {
  if (!Array.isArray(army.handoffs)) army.handoffs = []
  army.handoffs.push({ at: nowIso(), ...entry })
}

function openEscalation(runId, agentId) {
  const store = readStore(path.join(RUNS, runId, 'approvals.json'))
  return store.items.find(x => x.kind === 'escalation' && x.agent === agentId && x.state === 'open') || null
}

cmds['hire'] = (a) => {
  const army = loadArmy(a.run)
  const val = (k) => (a[k] && a[k] !== true ? String(a[k]) : undefined)
  // --employee assigns someone from company.json: the record supplies who they are,
  // and this run adds only the project-specific part. A flag that contradicts the
  // record is refused rather than silently forking the person into two people.
  let emp = null
  if (val('employee')) {
    const company = loadCompany()
    emp = company.employees.find(e => e.id === val('employee'))
    if (!emp) die(`no employee "${val('employee')}" in company.json. Add them first: army company --add --id ${val('employee')} --name "..." --department <d>`)
    for (const k of ['department', 'designation']) {
      if (val(k) && emp[k] && (findDepartment(val(k))?.id || findDesignation(val(k))?.slug || val(k)) !== emp[k]) {
        die(`${emp.id} is in ${emp.department}${emp.designation ? ` as ${emp.designation}` : ''}; --${k} ${val(k)} contradicts company.json.`)
      }
    }
  }
  const agent = normalizeAgent({
    id: val('id') || (emp && emp.id), name: val('name') || (emp && emp.name), role: a.role, title: a.title,
    model: a.model && a.model !== true ? a.model : undefined,
    reportsTo: a['reports-to'] || a.reportsTo || null,
    assignedBy: val('assigned-by') || null,
    employeeId: emp ? emp.id : null,
    department: val('department') || (emp && emp.department) || undefined,
    designation: val('designation') || (emp && emp.designation) || undefined,
    skills: a.skills ? String(a.skills).split(',').map(s => s.trim()).filter(Boolean) : [],
    tools: a.tools ? String(a.tools).split(',').map(s => s.trim()).filter(Boolean) : [],
  })
  if (!agent.id) die('--id is required')
  // r5 (qa-r5 P2): a look-alike of rafiul is refused; plain `rafiul` keeps meaning he assigned it.
  if (agent.assignedBy && isHumanName(agent.assignedBy) && agent.assignedBy !== 'rafiul') {
    die(`--assigned-by ${JSON.stringify(agent.assignedBy)} is refused: it reads as a person but is not exactly "rafiul". Write rafiul, or the agent id.`)
  }
  { const why = agent.assignedBy && idFlagRefusal('--assigned-by', agent.assignedBy, ['rafiul']); if (why) die(why) }   // r5 round 2
  if (agent.assignedBy && agent.assignedBy !== 'rafiul' && !army.agents.some(x => x.id === agent.assignedBy)) {
    die(`--assigned-by ${agent.assignedBy} is not an agent in this run (or rafiul)`)
  }
  agent.roleDocs = roleDocsFor(agent)
  const existing = army.agents.find(x => x.id === agent.id)
  // The role picks the agent's row in capabilities.json, so re-hiring yourself as a
  // looser role was a way round a refused cell (qa-gates 7a).
  if (existing && existing.role !== agent.role) {
    die(`${agent.id} is already a ${existing.role} in this run; hire cannot change its role to ${agent.role}. `
      + 'The role picks its capability row, so that is the control plane. Hire a new agent id instead.')
  }
  if (!existing) {
    const active = activeAgents()
    if (active.length >= CEILING) {
      if (!a['over-ceiling']) {
        die(`refusing to assign ${agent.id}: ${ceilingLine(active)}\n`
          + `  Wait for one to finish, or pass --over-ceiling to assign anyway and accept the thrash.${staleNote()}`)
      }
      process.stderr.write(`army: warning — assigning ${agent.id} over the ceiling: ${active.length + 1} of ${CEILING}. ${ceilingLine(active)}\n`)
      appendEvent(a.run, { kind: 'log', agent: agent.id, level: 'warn', msg: `Assigned over the machine ceiling: ${active.length + 1} of ${CEILING}` })
    }
  }
  // A reporting cycle makes the wall's recursive angle walk hang the page.
  if (agent.reportsTo) {
    const parentOf = new Map(army.agents.map(x => [x.id, x.reportsTo]))
    parentOf.set(agent.id, agent.reportsTo)
    const seen = new Set([agent.id])
    for (let up = agent.reportsTo; up; up = parentOf.get(up)) {
      if (seen.has(up)) die(`--reports-to ${agent.reportsTo} would make a reporting cycle`)
      seen.add(up)
    }
  }
  const i = army.agents.findIndex(x => x.id === agent.id)
  if (i >= 0) army.agents[i] = { ...army.agents[i], ...agent }
  else army.agents.push(agent)
  saveArmy(a.run, army)
  appendEvent(a.run, { kind: 'hire', agent: agent.id, level: 'ok', msg: `${agent.name} joined as ${agent.title || agent.role}` })
  console.log(`${agent.id}: ${agent.department} (floor ${agent.floor})${agent.designation ? `, ${agent.designation}` : ''}${agent.employeeId ? `, employee ${agent.employeeId}` : ''}`)
  console.log(agent.roleDocs.length
    ? `paste into the prompt: ${agent.roleDocs.join(', ')}`
    : 'no ROLE.md or TRAINING.md for this agent')
}

cmds['model'] = (a) => {
  const army = loadArmy(a.run)
  const agent = army.agents.find(x => x.id === (a.agent || a.id))
  if (!agent) die(`no agent ${a.agent || a.id} in run ${a.run}`)
  const model = a.to || a._[0]
  if (!MODELS.includes(model)) die(`--to must be one of: ${MODELS.join(', ')}`)
  const was = agent.model
  agent.model = model
  saveArmy(a.run, army)
  appendEvent(a.run, {
    kind: 'model', agent: agent.id, level: 'info',
    msg: `${agent.name}: model ${was} -> ${model}`,
  })
  // An agent already running keeps the model it was spawned with.
  process.stdout.write(`${agent.id}: ${model}${agent.state === 'working' ? ' (takes effect next time this one is spawned)' : ''}\n`)
}

cmds['status'] = (a) => {
  const army = loadArmy(a.run)
  const agent = army.agents.find(x => x.id === (a.agent || a.id))
  if (!agent) die(`no agent ${a.agent || a.id} in run ${a.run}`)
  const wasActive = ACTIVE.has(agent.state)
  // r5-guard-hold (staff-guards): blocked or waiting says what it waits on, so a hold
  // always has a condition that lifts it. --on <msgId|askId|taskId|agentId|pause|stop> or
  // --until <minutes|ISO time>. Re-filing the same hold state keeps the hold on record.
  // r5-live-b2: the hold is validated on EVERY write that leaves the agent in a hold
  // state, --state or not, and an inherited hold is re-checked against the world as it is
  // now: lifted or broken, the write is refused with what changed. r5-live-b1: no hold on
  // a thing only the holder can move. r5-live-b7: no hold while reports addressed to the
  // agent await its verdict (a pause or stop is Rafiul's, and is always holdable).
  const nextState = a.state || agent.state
  if (HOLD_STATES.has(nextState)) {
    const has = (v) => v !== undefined && v !== true && String(v).trim() !== ''
    const stores = holdStores(a.run, army)
    const hold = {}
    if (a.on !== undefined) {
      if (!has(a.on)) die('--on needs what you wait on: a message id, an ask id, a task id, an agent id, pause or stop.')
      const ref = String(a.on).trim()
      const kind = holdKind(ref, stores)
      if (!kind) {
        const what = /^msg-/.test(ref) ? `no message ${ref}` : /^ask-/.test(ref) ? `no ask ${ref}` : `no task, message or ask named ${ref}, and no agent with that id`
        die(`status --state ${nextState} refused: ${what} in run ${a.run}. Name something that exists, so the hold can lift.`)
      }
      hold.on = ref; hold.kind = kind
    }
    if (a.until !== undefined) {
      if (!has(a.until)) die('--until needs minutes from now or an ISO time.')
      const u = parseUntil(a.until)
      if (u.error) die(`status --state ${nextState} refused: ${u.error}`)
      hold.until = u.at
    }
    const fresh = !!(hold.on || hold.until)
    const inherited = !fresh && agent.hold && HOLD_STATES.has(agent.state) ? agent.hold : null
    if (!fresh && !inherited) {
      die(`status --state ${nextState} refused: a hold must say what it waits on, or nobody knows when it lifts.\n`
        + '  Add --on <msgId|askId|taskId|agentId|pause|stop> (the ask, message, task or agent you wait on, or the run\'s pause or stop),\n'
        + '  or --until <minutes|ISO time> for an expiry.')
    }
    const h = fresh ? hold : inherited
    const control = h.on && CONTROL_REFS.has(h.on)
    const refuse = (why) => die(`status --state ${nextState} refused, nothing written: ${why}`)
    { const why = selfHoldRefusal(agent.id, h, stores); if (why) refuse(why) }   // r5-live-b1
    if (inherited) {   // r5-live-b2
      const lifted = holdLifted(inherited, stores)
      if (lifted) refuse(`your hold on ${inherited.on || `expiry ${inherited.until}`} has lifted: ${lifted}. There is nothing left to wait for: pick the work back up with --state working${inherited.kind === 'ask' ? ' (ask:wait prints the answer)' : ''}.`)
    }
    { const b = holdBroken(h, stores); if (b) refuse(`your hold on ${h.on} has broken: ${b.why}. Nobody is left to lift it. Tell the agent you report to, or hold on a decision you can get (an ask, or a living agent).`) }   // r5-live-b2/b4
    if (!control) {   // r5-live-b7
      const owe = owedVerdicts(stores, agent.id)
      if (owe.length) {
        refuse(`${owe.length} report${owe.length === 1 ? '' : 's'} addressed to you await${owe.length === 1 ? 's' : ''} your verdict. You rule, then you wait:\n`
          + owe.map(o => `  ${o.id}  from ${o.from}, open ${fmtAge(o.ageMinutes)}: "${String(o.what).replace(/\s+/g, ' ').slice(0, 80)}"`).join('\n')
          + `\n  verdict --run ${a.run} --agent <staffId> --report <reportId> --verdict accepted|changes-requested --by ${agent.id} ...`)
      }
    }
    if (fresh) agent.hold = { ...hold, since: nowIso() }
  } else if (a.state) delete agent.hold
  if (a.state) agent.state = a.state
  if (!wasActive && ACTIVE.has(agent.state)) {
    const active = activeAgents().filter(x => !(x.runId === a.run && x.id === agent.id))
    if (active.length >= CEILING) {
      process.stderr.write(`army: warning — ${agent.id} makes ${active.length + 1} active against a ceiling of ${CEILING}. ${ceilingLine(active)}\n`)
    }
  }
  if (a.task !== undefined && a.task !== true) agent.task = capText(a.task)   // r2-qafix-cli2: M5b cap
  if (a.note !== undefined && a.note !== true) agent.note = capText(a.note)   // r2-qafix-cli2: M5b cap
  if (a.eta !== undefined && a.eta !== true) {
    agent.etaMinutes = Number(a.eta)
    agent.etaAt = new Date(Date.now() + Number(a.eta) * 60000).toISOString()
  }
  if (agent.state === 'working' && !agent.startedAt) agent.startedAt = nowIso()
  if (agent.state === 'done') { agent.etaMinutes = 0; agent.etaAt = null }
  agent.lastBeat = nowIso()
  if (a.state === 'done') agent.counts.done++
  if (a.state === 'failed') agent.counts.failed++
  saveArmy(a.run, army)
  appendEvent(a.run, {
    kind: 'status', agent: agent.id,
    level: a.state === 'failed' ? 'fail' : a.state === 'done' ? 'ok' : 'info',
    msg: `${agent.name}: ${agent.state}${agent.task ? ` — ${agent.task}` : ''}`,
  })
}

cmds['task'] = (a) => {
  const army = loadArmy(a.run)
  const id = a.id || die('--id <taskId>')
  let t = army.tasks.find(x => x.id === id)
  const prevOwner = t ? t.owner : null
  if (!t) { t = { id, title: capText(a.title || id), owner: a.owner || null, state: 'todo' }; army.tasks.push(t) }   // r2-qafix-cli2: M5b cap
  if (a.title && a.title !== true) t.title = capText(a.title)   // r2-qafix-cli2: M5b cap
  if (a.owner) t.owner = a.owner
  if (a.owner && a.owner !== true && a.owner !== prevOwner) {
    handoff(army, { tag: 'TASK_ASSIGNED', from: a.by && a.by !== true ? a.by : null, to: a.owner, task: id, summary: t.title })
  }
  if (a.state) t.state = a.state              // todo|doing|review|done|blocked
  if (a.evidence && a.evidence !== true) t.evidence = capText(a.evidence)   // r2-qafix-cli2: M5b cap
  army.stats = statsOf(army)
  saveArmy(a.run, army)
  appendEvent(a.run, { kind: 'task', agent: t.owner, level: t.state === 'done' ? 'ok' : 'info', msg: `${t.title}: ${t.state}` })
}

// ---- r2-qafix-cli2 (staff-mcp): one cap for agent-written text on the board (qa-r2 M5b).
const TEXT_CAP = 4096
function capText(v) {
  const s = String(v)
  return s.length > TEXT_CAP ? `${s.slice(0, TEXT_CAP)} [TRUNCATED: ${s.length - TEXT_CAP} more characters were sent and not stored]` : s
}
// ---- end r2-qafix-cli2

cmds['log'] = (a) => {
  runDir(a.run)   // r2-qafix-cli2: no --run was a TypeError, and an unknown run got a folder made for it
  let msg = a.msg || a._[0] || die('--msg "<text>"')
  // r2-qafix-cli (staff-mcp, qa-r2 M5b): one feed line is at most LOG_CAP characters,
  // and a cut line says how much was cut, so it never reads as complete.
  const LOG_CAP = 4096
  msg = String(msg)
  if (msg.length > LOG_CAP) msg = `${msg.slice(0, LOG_CAP)} [TRUNCATED: ${msg.length - LOG_CAP} more characters were sent and not stored]`
  appendEvent(a.run, { kind: 'log', agent: a.agent || null, level: a.level || 'info', msg })
}

cmds['report'] = (a) => {
  const army = loadArmy(a.run)
  const from = army.agents.find(x => x.id === a.agent)
  if (!from) die(`no agent ${a.agent}`)
  // A report that arrives already accepted skips the head entirely.
  if (a.verdict !== undefined && a.verdict !== 'submitted') {
    die('a report cannot carry its own verdict. File it, and the agent you report to rules on it with `verdict`.')
  }
  // Round 3 put this work in front of Rafiul. Until he rules, the loop stays shut.
  const esc = openEscalation(a.run, from.id)
  if (esc) {
    die(`${from.id}'s work was escalated to Rafiul after ${esc.round || ESCALATE_AT} send-backs (${esc.id}).\n`
      + '  No further report until he answers it on the dashboard.')
  }
  // The round carries forward from the agent's latest report until a head accepts
  // the work; it never goes down. A report filed while the last one is unruled
  // supersedes it at the same round. Before this, a second report restarted at
  // round 0, so filing twice between send-backs dodged the round-3 escalation.
  // ---- r2-verdict-target (staff-mcp): a line of work is per head. A report supersedes,
  // and carries the round of, only the latest earlier report to the SAME head: one
  // agent with open reports to th-ux and th-office had the th-ux one superseded by the
  // th-office one, and th-ux's acceptance landed on the wrong report (29 Dec).
  // round 1 (th-sys): --to is checked here, when the report is filed, before anything
  // is written. It names an agent of this run whose role is tech-head, manager or
  // commander. The agent's own reportsTo is always fine.
  if (a.to !== undefined && a.to !== from.reportsTo) {
    if (a.to === true || String(a.to).trim() === '') die('--to needs an agent id: the head this report is for.')
    const to = String(a.to)
    if (isHumanName(to)) die(`--to ${to} is refused: ${to} is a person, not an agent. A report goes to a head of this run; Rafiul rules on escalations on the dashboard.`)
    { const why = idFlagRefusal('--to', to); if (why) die(why) }   // r5 round 2: ASCII ids only
    const h = army.agents.find(x => x.id === to)
    if (!h) die(`--to ${to} is refused: ${to} is not an agent of this run (${a.run}). Name a head of this run, or leave --to off to report to ${from.reportsTo || 'the commander'}.`)
    if (!['tech-head', 'manager', 'commander'].includes(h.role)) die(`--to ${to} is refused: ${to} has role ${h.role}, not a head. A report goes to a tech-head, manager or commander.`)
  }
  const reportTo = a.to || from.reportsTo || null
  const sameHead = from.reports.filter(r => (r.to || null) === reportTo)
  const prev = sameHead[sameHead.length - 1]
  // ---- end r2-verdict-target
  const open = !!prev && prev.verdict !== 'accepted'
  const unruled = !!prev && (!prev.verdict || prev.verdict === 'submitted')
  const round = open ? (prev.round || 0) : 0
  const resubmit = (!!prev && SENT_BACK.includes(prev.verdict)) || round > 0
  const evidence = a.evidence && a.evidence !== true ? capText(a.evidence) : ''   // r2-qafix-cli2: M5b cap
  // r5-guard-verdict: --task t1[,t2] names the tasks this report covers.
  const tasks = a.task === undefined ? null : String(a.task === true ? '' : a.task).split(',').map(x => x.trim()).filter(Boolean)
  if (tasks) for (const t of tasks.length ? tasks : ['']) optTask(army, { task: t })
  const entry = {
    id: `rep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,   // r2-verdict-target
    at: nowIso(),
    to: reportTo,   // r2-verdict-target
    summary: capText(a.summary || ''),   // r2-qafix-cli2: M5b cap
    evidence,
    claimEvidence: evidence,                   // the staff claim, kept apart from the verdict's evidence
    verdict: 'submitted',                      // submitted|accepted|changes-requested|rejected
    round,                                     // send-backs so far on this piece of work
    ...(tasks ? { tasks } : {}),               // r5-guard-verdict: the tasks it covers
  }
  if (unruled) {
    prev.verdict = 'superseded'
    prev.supersededAt = entry.at
    prev.supersededBy = entry.id   // r2-verdict-target
    entry.supersedes = prev.at
  }
  from.reports.push(entry)
  from.lastBeat = nowIso()
  handoff(army, {
    tag: resubmit ? 'RESUBMIT' : 'READY_FOR_REVIEW', from: from.id, to: entry.to,
    round: entry.round, summary: entry.summary, evidence,
    ...(entry.supersedes ? { supersedes: entry.supersedes } : {}),
  })
  army.stats = statsOf(army)
  saveArmy(a.run, army)
  appendEvent(a.run, {
    kind: 'report', agent: from.id, to: entry.to,
    level: entry.verdict === 'rejected' ? 'warn' : 'ok',
    msg: `${from.name} -> ${entry.to || 'commander'}: ${entry.summary}`,
  })
  // round 1 (th-sys): a report to a head other than the agent's own is flagged in the feed.
  if (entry.to && from.reportsTo && entry.to !== from.reportsTo) {
    appendEvent(a.run, { kind: 'report', agent: from.id, to: entry.to, level: 'warn', msg: `${from.id} reported to ${entry.to}, not its own head ${from.reportsTo}` })
  }
  process.stdout.write(`${entry.id}\n`)   // r2-verdict-target: the id `verdict --report` takes
}

cmds['verdict'] = (a) => {
  const army = loadArmy(a.run)
  const target = army.agents.find(x => x.id === a.agent)
  if (!target) die(`no agent ${a.agent}`)
  // ---- r2-verdict-target (staff-mcp): which report this verdict rules on.
  //   --report <id>  that report (matched by id, or by `at` for reports filed before ids)
  //   no --report    the latest open report, unless open reports are addressed to more
  //                  than one head: then it is ambiguous, and refused with the list.
  const repName = (r) => r.id || r.at
  const isOpen = (r) => !r.verdict || r.verdict === 'submitted'
  let last
  if (a.report !== undefined) {
    const want = String(a.report === true ? '' : a.report)
    last = target.reports.find(r => r.id === want || (!r.id && r.at === want))
    if (!last) die(`no report ${want} for ${a.agent}. Its reports: ${target.reports.map(r => `${repName(r)} (to ${r.to || '-'}, ${r.verdict || 'submitted'})`).join('; ') || 'none'}`)
    if (last.verdict === 'superseded') {
      const by = target.reports.find(r => r.id && r.id === last.supersededBy) || target.reports.find(r => r.supersedes === last.at)
      die(`${repName(last)} was superseded by ${by ? repName(by) : 'a later report to the same head'}. Rule on that one.`)
    }
  } else {
    const openReps = target.reports.filter(isOpen)
    const heads = [...new Set(openReps.map(r => r.to || null))]
    if (heads.length > 1) {
      die(`${a.agent} has open reports addressed to more than one head, so a verdict without --report is ambiguous:\n`
        + openReps.map(r => `  ${repName(r)}  to ${r.to || '-'}  "${String(r.summary || '').slice(0, 80)}"`).join('\n')
        + `\n  Name the one you rule on: --report <reportId>.`)
    }
    last = openReps.length ? openReps[openReps.length - 1] : target.reports[target.reports.length - 1]
  }
  if (!last) die(`${a.agent} has no report to rule on`)
  // ---- end r2-verdict-target
  const verdict = a.verdict || 'accepted'
  if (!VERDICTS.includes(verdict)) die(`--verdict must be one of: ${VERDICTS.join(', ')}`)
  // r5-guard-verdict round 1 (th-core): --task is validated like ask/msg/report, before anything is written.
  const vt = a.task === undefined ? [] : String(a.task === true ? '' : a.task).split(',').map(x => x.trim()).filter(Boolean)
  if (a.task !== undefined) for (const t of vt.length ? vt : ['']) optTask(army, { task: t })
  const sendBack = SENT_BACK.includes(verdict)
  // A report is ruled on once. Re-ruling would overwrite a rejection with an accept
  // (the counter would forget it), or race the round counter to an escalation.
  if (last.verdict && last.verdict !== 'submitted') {
    die(SENT_BACK.includes(last.verdict)
      ? `${a.agent}'s last report was already sent back (round ${last.round || 0}). Rule again after they resubmit.`
      : `${a.agent}'s last report was already ${last.verdict}. Rule on their next report.`)
  }
  // The whole point of a technical head is that they rerun the check themselves,
  // so an acceptance has to carry what they ran, and nobody may sign their own.
  if (verdict === 'accepted') {
    if (!a.evidence || a.evidence === true) {
      die('--evidence "<command you ran and what it printed>" is required to accept a report')
    }
    if (!a.by || a.by === true) die('--by <agentId> is required to accept a report')
    const norm = (x) => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim()
    const claim = last.claimEvidence !== undefined ? last.claimEvidence : last.evidence
    if (claim && norm(capText(a.evidence)) === norm(claim)) {   // r2-qafix-cli2: the claim is stored capped, so compare capped
      die('--evidence is the staff agent\'s own evidence, copied: that is transcribed, not verified.\n'
        + '  Rerun the check yourself and record what it printed on your run.')
    }
    // r5-guard-verdict (staff-guards): no acceptance while an instruction about the same
    // task is still in flight (mistake 35). The tasks: the report's --task, else every
    // task the ruled agent owns, plus any verdict --task. Round 1 (th-core): verdict --task
    // only ADDS to that set; it replaced it, so naming another task slipped past an open item.
    // A send-back is never held.
    const base = Array.isArray(last.tasks) && last.tasks.length ? last.tasks : (army.tasks || []).filter(t => t.owner === target.id).map(t => t.id)
    const taskIds = [...new Set([...base, ...vt])]
    if (taskIds.length) {
      const dir = runDir(a.run)
      const hits = inFlightFor(taskIds, { messages: readStore(path.join(dir, 'messages.json')).items, approvals: readStore(path.join(dir, 'approvals.json')).items })
      if (hits.length) {
        die(`accepting ${target.id}'s work is refused, nothing written: ${hits.length} instruction${hits.length === 1 ? '' : 's'} about its task${taskIds.length === 1 ? '' : 's'} ${taskIds.join(', ')} ${hits.length === 1 ? 'is' : 'are'} still open:\n`
          + hits.map(({ type, item }) => `  ${item.id}  ${type} on ${item.task}, from ${item.from || item.agent || '-'}${item.to ? ` to ${item.to}` : ''}, open ${fmtAge(minutesSince(item.at))}: "${String(item.question || '').slice(0, 80)}"`).join('\n')
          + '\n  Close it first (reply --id / msg --answers for a message, an answer for an ask), or send the work back.')
      }
    }
  }
  if (sendBack) {
    if (!a.by || a.by === true) die(`--by <agentId> is required to send a report back`)
    if (!a.reason || a.reason === true) die('--reason "<exactly what failed>" is required to send a report back')
  }
  if (a.by && a.by !== true) {
    { const why = idFlagRefusal('--by', a.by); if (why) die(why) }   // r5 round 2: ASCII ids only
    if (!army.agents.some(x => x.id === a.by)) die(`--by ${a.by} is not an agent in this run`)
    // r5 (qa-r5 P1): never a verdict in Rafiul's name, even if an agent with that id is on file.
    if (isHumanName(a.by)) die(`--by ${JSON.stringify(a.by)} is refused: it names a person, and nothing on the CLI ever rules as Rafiul.`)
    if (a.by === a.agent) die(`${a.agent} cannot rule on their own report`)
    // --by is self-reported, so bind it to the chain: only the agent this one
    // reports to rules on its work (for a head, that is its manager). Anyone else
    // ruling is how qa-gates got "accepted" on record from a sibling or from QA.
    const head = target.reportsTo
    // r2-verdict-target: a report addressed to another head is ruled by that head, and
    // only if it is a head. A report to the agent's own head keeps the old rule and wording.
    const addressed = last.to || head
    if (addressed !== head) {
      if (a.by !== addressed) die(`${repName(last)} is addressed to ${addressed}: only ${addressed} rules on it. --by ${a.by} is not.`)
      const h = army.agents.find(x => x.id === addressed)
      if (!h || !['tech-head', 'manager', 'commander'].includes(h.role)) {
        die(`${repName(last)} is addressed to ${addressed}, which is not a head (role ${h ? h.role : 'unknown'}). `
          + `Only ${head || '(no head recorded)'}, the agent ${target.id} reports to, or a head it was sent to, rules on a report.`)
      }
    } else if (a.by !== head) {
      die(`only ${head || '(no head recorded)'} rules on ${target.id}'s report: it is the agent ${target.id} reports to. `
        + `--by ${a.by} is not.`)
    }
    const judge = army.agents.find(x => x.id === a.by)
    if (verdict === 'accepted' && judge && judge.role === 'qa') {
      die(`${a.by} is a qa agent, and a qa agent never accepts: it attacks the work, and a head signs it off. `
        + 'It may still send work back.')
    }
  }
  last.verdict = verdict
  last.verifiedBy = a.by && a.by !== true ? a.by : null
  last.evidence = a.evidence && a.evidence !== true ? capText(a.evidence) : ''   // r2-qafix-cli2: M5b cap
  last.reason = a.reason && a.reason !== true ? capText(a.reason) : ''   // r2-qafix-cli2: M5b cap
  if (last.round === undefined) last.round = 0
  if (verdict === 'accepted') {
    handoff(army, { tag: 'APPROVED', from: last.verifiedBy, to: target.id, round: last.round, evidence: last.evidence, report: last.id || null })   // r2-verdict-target: report id
  } else {
    last.round += 1
    handoff(army, {
      tag: 'REQUEST_CHANGES', label: `REQUEST_CHANGES (${last.round}/${ESCALATE_AT})`,
      from: last.verifiedBy, to: target.id, round: last.round, reason: last.reason, report: last.id || null,   // r2-verdict-target
    })
  }
  // Round 3: a gate, not a notification. An open risky approval that autopilot
  // cannot answer, and no agent can answer from the CLI.
  let escalation = null
  if (sendBack && last.round >= ESCALATE_AT) {
    const file = path.join(RUNS, a.run, 'approvals.json')
    const store = readStore(file)
    const lastAccept = target.reports.map(r => r.verdict).lastIndexOf('accepted')
    const reasons = target.reports.slice(lastAccept + 1)
      .filter(r => SENT_BACK.includes(r.verdict))
      .map(r => `round ${r.round}: ${r.reason}`)
    escalation = {
      id: `ask-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: nowIso(),
      agent: target.id,
      kind: 'escalation',
      round: last.round,
      question: `${target.name}'s work has been sent back ${last.round} times by ${last.verifiedBy}. What happens next?`,
      detail: `Last report: ${last.summary}\n${reasons.join('\n')}`,
      options: ['Hold: I will review it myself', 'Allow another round', 'Reassign the task', 'Stop this task'],
      tags: 'escalate',
      risky: true,
      capability: 'escalation',
      cell: 'approval',
      riskReason: `sent back ${last.round} times: round ${ESCALATE_AT} goes to Rafiul as a gate (PROTOCOL.md section 10)`,
      state: 'open',
      answer: null,
      answeredBy: null,
      answeredAt: null,
    }
    store.items.push(escalation)
    writeJson(file, store)
    handoff(army, { tag: 'ESCALATE', from: last.verifiedBy, to: 'rafiul', agent: target.id, round: last.round, approval: escalation.id })
  }
  army.stats = statsOf(army)
  saveArmy(a.run, army)
  if (escalation) {
    appendEvent(a.run, {
      kind: 'ask', agent: target.id, level: 'warn',
      msg: `APPROVAL (risky): ESCALATE — ${escalation.question}`,
    })
  }
  appendEvent(a.run, {
    kind: 'verdict', agent: target.id, level: last.verdict === 'accepted' ? 'ok' : 'fail',
    msg: `${a.by || 'verifier'} ${last.verdict} ${target.name}'s work${last.reason ? `: ${last.reason}` : ''}`,
  })
}

cmds['ask'] = (a) => {
  const dir = runDir(a.run)
  const file = path.join(dir, 'approvals.json')
  const store = readStore(file)
  const control = readControl(path.join(dir, 'control.json'), { autopilot: false })
  const tags = a.tags || a.risk || ''
  const question = a.question || die('--question "<text>"')
  const detail = a.detail && a.detail !== true ? a.detail : ''
  const army = loadArmy(a.run)
  const askOptions = a.options && a.options !== true
    ? String(a.options).split('|').map(x => x.trim()).filter(Boolean)
    : ['Hold for Rafiul', 'Approve']
  const scope = a.scope === undefined ? null : String(a.scope)
  if (scope !== null && !SCOPES.includes(scope)) die(`--scope must be one of: ${SCOPES.join(', ')}`)
  const task = optTask(army, a)   // r5-guard-verdict
  const ruling = judge({ tags, question, detail, options: askOptions, scope, agentId: a.agent || null, army, riskHigh: a.risk === 'high' })
  // A refused cell is not a question for Rafiul: it is outside this agent's brief.
  // Turn it down, log the attempt, and queue nothing.
  if (ruling.cell === 'refused') {
    appendEvent(a.run, {
      kind: 'ask', agent: a.agent || null, level: 'fail',
      msg: `REFUSED ask from ${a.agent || 'an unnamed agent'}: "${question}" — ${ruling.reason}`,
    })
    die(`ask refused: ${ruling.reason}.\n`
      + `  Refused means this is not in your brief, so it is not queued for Rafiul. Tell the agent you report to.`)
  }
  const risky = ruling.cell !== 'allowed'
  // Autopilot answers with options[0], so the default list decides what an agent
  // that gave no options gets. "Approve" first made the unsafe answer the default.
  // The safe option leads, and it is named so the record says what happened.
  const options = askOptions
  const id = `ask-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  const item = {
    id,
    at: nowIso(),
    agent: a.agent || null,
    // r2-qafix-cli2 (M5b): stored capped. judge() above read the whole text; a cut
    // question or detail can never match the safe vocabulary, so ask:wait cannot auto-answer it.
    question: capText(question),
    detail: capText(detail),
    options,
    tags: String(tags),
    risky,
    capability: ruling.capability,
    scope,
    cell: ruling.cell,
    riskReason: ruling.reason,
    state: 'open',
    answer: null,
    answeredBy: null,
    answeredAt: null,
    ...(task ? { task } : {}),   // r5-guard-verdict
  }
  // Autopilot answers only safe questions. Risky ones always wait for a human.
  if (control.autopilot && ruling.cell === 'allowed') {
    item.state = 'answered'
    item.answer = item.options[0]
    item.answeredBy = 'autopilot'
    item.answeredAt = nowIso()
  }
  store.items.push(item)
  writeJson(file, store)
  appendEvent(a.run, {
    kind: 'ask', agent: item.agent, level: risky ? 'warn' : 'info',
    msg: `${risky ? 'APPROVAL (risky)' : 'Question'}: ${item.question}${item.answeredBy === 'autopilot' ? ' — autopilot answered' : ''}`,
  })
  process.stdout.write(`${id}\n`)
}

cmds['ask:wait'] = async (a) => {
  const dir = runDir(a.run)
  const file = path.join(dir, 'approvals.json')
  const id = a.id || die('--id <askId>')
  // The Bash tool kills a call at 600s, so a longer wait never reaches the
  // TIMEOUT path and the agent gets an opaque tool error instead. Cap well under it
  // and let the caller re-wait in a loop.
  const timeout = Math.min(Number(a.timeout || 90), 300) * 1000
  const started = Date.now()
  for (;;) {
    const store = readStore(file)
    const item = store.items.find(x => x.id === id)
    if (!item) die(`no such ask: ${id}`)
    // Autopilot may be switched on after the question was asked, so re-check it
    // every poll rather than only at creation. Risky items never qualify.
    if (item.state === 'open' && !item.risky && item.kind !== 'escalation') {
      const control = readControl(path.join(dir, 'control.json'), { autopilot: false })
      // The stored risky flag is only what the file says (qa-gates 2j). Judge the
      // item again from its own words before autopilot touches it.
      const again = control.autopilot
        ? judge({ tags: item.tags, scope: SCOPES.includes(item.scope) ? item.scope : null, question: String(item.question || ''), detail: String(item.detail || ''), options: Array.isArray(item.options) ? item.options.map(String) : [], agentId: item.agent, army: loadArmy(a.run) })
        : null
      if (control.autopilot && again.cell === 'allowed') {
        withLock(a.run, () => {
          const fresh = readStore(file)
          const target = fresh.items.find(x => x.id === id)
          if (!target || target.state !== 'open') return
          target.state = 'answered'
          target.answer = target.options[0]
          target.answeredBy = 'autopilot'
          target.answeredAt = nowIso()
          writeJson(file, fresh)
          item.state = 'answered'
          item.answer = target.answer
        })
        appendEvent(a.run, {
          kind: 'answer', agent: item.agent, level: 'info',
          msg: `Autopilot answered "${item.question}" -> ${item.answer}`,
        })
      }
    }
    if (item.state === 'answered') {
      process.stdout.write(`${item.answer}\n`)
      return
    }
    if (Date.now() - started > timeout) {
      process.stdout.write('TIMEOUT\n')
      process.exitCode = 2
      return
    }
    await new Promise(r => setTimeout(r, 2000))
  }
}

// ------------------------------------------------------------- checkpoints
// A session dies when it runs out of context, and an agent cannot see its own
// token count, so "write a handoff when you are nearly out" is a promise nobody
// can keep — by the time it notices, it is too late. Instead every agent writes a
// cheap checkpoint at each task boundary, always. Whenever the session ends, the
// last checkpoint is already on disk and `resume` turns it into a pickup brief.

cmds['checkpoint'] = (a) => {
  const dir = runDir(a.run)
  const agent = a.agent || die('--agent <agentId> is required')
  // A typo would file the checkpoint under a name resume never reads, and the real
  // agent's successor would be told "It filed no checkpoint".
  if (!loadArmy(a.run).agents.some(x => x.id === agent)) die(`no agent ${agent} in run ${a.run}`)
  const cp = path.join(dir, 'checkpoints')
  fs.mkdirSync(cp, { recursive: true })
  const file = path.join(cp, `${agent}.json`)
  const prev = readJson(file, { agent, history: [] })
  const entry = {
    at: nowIso(),
    doing: a.doing && a.doing !== true ? capText(a.doing) : '',   // r2-qafix-cli2: M5b cap
    done: a.done && a.done !== true ? capText(a.done) : '',   // r2-qafix-cli2: M5b cap
    next: a.next && a.next !== true ? capText(a.next) : '',   // r2-qafix-cli2: M5b cap
    stuck: a.stuck && a.stuck !== true ? capText(a.stuck) : '',   // r2-qafix-cli2: M5b cap
    files: a.files && a.files !== true ? String(a.files).split(',').map(s => s.trim()).filter(Boolean) : [],
    learned: a.learned && a.learned !== true ? capText(a.learned) : '',   // r2-qafix-cli2: M5b cap
  }
  if (!entry.doing && !entry.done && !entry.next) {
    die('a checkpoint needs at least one of --doing, --done or --next.\n'
      + '  army checkpoint --run <id> --agent <id> --done "<what landed, with the command>" \\\n'
      + '    --doing "<what you are on>" --next "<the very next step>" [--stuck "<what blocks it>"] \\\n'
      + '    [--files a.ts,b.ts] [--learned "<what the next session must not rediscover>"]')
  }
  prev.agent = agent
  prev.latest = entry
  prev.history = [...(prev.history || []), entry].slice(-20)
  writeJson(file, prev)
  appendEvent(a.run, {
    kind: 'checkpoint', agent, level: entry.stuck ? 'warn' : 'info',
    msg: entry.stuck ? `checkpoint — stuck: ${entry.stuck.slice(0, 90)}` : `checkpoint — next: ${entry.next.slice(0, 90)}`,
  })
  console.log(`checkpoint ${prev.history.length} saved for ${agent}`)
}

// Everything a brand new session needs to take over one agent, in one paste.
cmds['resume'] = (a) => {
  const dir = runDir(a.run)
  const army = loadArmy(a.run)
  const agentId = a.agent || die('--agent <agentId> is required')
  const ag = army.agents.find(x => x.id === agentId) || die(`no such agent: ${agentId}`)
  const cpFile = path.join(dir, 'checkpoints', `${agentId}.json`)
  const cp = fs.existsSync(cpFile) ? readJson(cpFile, {}) : null
  const L = cp && cp.latest
  const training = readTraining(ag.role)
  const roleTraining = ag.id !== ag.role ? readTraining(ag.id) : ''
  // T1.4: the designation's ROLE.md and TRAINING.md, the two files hiring pastes.
  const desTraining = ag.designation && ![ag.role, ag.id].includes(ag.designation) ? readTraining(ag.designation) : ''
  const roleMdFile = ag.designation ? path.join(ROLES_DIR, roleSlug(ag.designation), 'ROLE.md') : null
  const roleMd = roleMdFile && fs.existsSync(roleMdFile) ? fs.readFileSync(roleMdFile, 'utf8') : ''
  const out = []
  out.push(`# Taking over \`${agentId}\` — ${ag.name}`)
  out.push('')
  out.push(`You are continuing work another session started. It ran out of context; you have`)
  out.push(`its checkpoint, not its memory. Everything it knew that still matters is below.`)
  out.push('')
  out.push(`Run: \`${army.runId}\`  ·  project root: \`${army.projectRoot}\`  ·  phase: ${army.phase}`)
  out.push(`You are: ${ag.role}, "${ag.title}", on ${ag.model}, reporting to \`${ag.reportsTo || '—'}\`.`)
  if (ag.department) {
    out.push(`Company: department ${ag.department} (floor ${ag.floor ?? '?'})${ag.designation ? `, designation ${ag.designation}` : ''}`
      + `${ag.employeeId ? `, employee ${ag.employeeId}` : ''}${ag.assignedBy ? `, assigned by ${ag.assignedBy}` : ''}.`)
  }
  out.push('')
  if (roleMd) {
    out.push(`## Your role — ${path.relative(ROOT, roleMdFile)}`)
    out.push('')
    out.push(roleMd.trim())
    out.push('')
  }
  out.push('## The objective')
  out.push('')
  out.push(army.objective || '(none recorded)')
  out.push('')
  if (ag.skills && ag.skills.length) {
    out.push('## Load these first, by name')
    out.push('')
    out.push(ag.skills.map(s => `- \`${s}\``).join('\n'))
    out.push('')
  }
  if (training || roleTraining || desTraining) {
    out.push('## What Rafiul has taught this role — standing orders')
    out.push('')
    out.push([desTraining, training, roleTraining].filter(Boolean).join('\n\n'))
    out.push('')
  }
  out.push('## Where the last session got to')
  out.push('')
  if (!L) {
    out.push('It filed no checkpoint. Treat the task as not started, and check the files')
    out.push('under the run directory before redoing anything.')
  } else {
    out.push(`Last checkpoint: ${L.at}  (${(cp.history || []).length} in all)`)
    out.push('')
    if (L.done) out.push(`**Already landed** — do not redo it:\n\n${L.done}\n`)
    if (L.doing) out.push(`**It was in the middle of:**\n\n${L.doing}\n`)
    if (L.stuck) out.push(`**Blocked on:**\n\n${L.stuck}\n`)
    if (L.learned) out.push(`**Learned the hard way — do not rediscover this:**\n\n${L.learned}\n`)
    if (L.files && L.files.length) out.push(`**Files it touched:** ${L.files.map(f => `\`${f}\``).join(', ')}\n`)
    out.push(`## Start here\n\n${L.next || '(the last session did not say — re-read the brief and decide)'}`)
  }
  out.push('')
  out.push('## The rules you work under')
  out.push('')
  out.push(`Read these two in full before your first command:`)
  out.push(`- \`${path.join(ROOT, 'docs', 'PROTOCOL.md')}\` — the standing orders`)
  out.push(`- \`${path.join(dir, 'BRIEF.md')}\` — this run's brief`)
  out.push('')
  out.push('Short version, because these are the ones that get forgotten:')
  out.push('- Nothing is done without a command that ran and output you read.')
  out.push('- Report upward to `' + (ag.reportsTo || 'your head') + '`, never to Rafiul directly.')
  out.push('- Deploys, pushes, paid APIs, messages to anyone, and anything destructive wait for Rafiul.')
  out.push('- File a checkpoint at every task boundary, so the next session is not stranded.')
  console.log(out.join('\n'))
}

// --------------------------------------------------------------- training
// What Rafiul teaches a role, kept outside any run so it survives them all. Every
// agent of that role has this pasted into its prompt, so a lesson given once is
// obeyed from the next run on. This is his correction channel: the system does not
// learn by itself, it learns because he said something and it was written down.
const ROLES_DIR = path.join(ROOT, 'roles')

function roleSlug(s) {
  return String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
function trainingFile(role) {
  // Without a role, String(undefined) slugged to "undefined" and the lesson was
  // written to roles/undefined/TRAINING.md with exit 0.
  const r = (role && role !== true && roleSlug(role)) || die('name the role or the employee, e.g. army train accountant --note "..."')
  return { role: r, file: path.join(ROLES_DIR, r, 'TRAINING.md') }
}
export function readTraining(role) {
  const { file } = trainingFile(role)
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
}

cmds['train'] = (a) => {
  const { role, file } = trainingFile(a._[0] || a.role)
  const dir = path.dirname(file)

  if (a.list) {
    if (!fs.existsSync(file)) return console.log(`${role}: nothing taught yet.`)
    return console.log(fs.readFileSync(file, 'utf8'))
  }

  if (a.forget) {
    if (!fs.existsSync(file)) die(`${role}: nothing taught yet, so nothing to forget.`)
    const body = fs.readFileSync(file, 'utf8')
    const blocks = body.split(/\n(?=## )/).filter(Boolean)
    const head = blocks.shift()
    const n = Number(a.forget)
    if (!Number.isInteger(n) || n < 1 || n > blocks.length) {
      die(`--forget <n> must be 1..${blocks.length}. Run with --list to see them.`)
    }
    const gone = blocks.splice(n - 1, 1)[0].split('\n')[0].replace(/^##\s*/, '')
    fs.writeFileSync(file, [head, ...blocks].join('\n'))
    return console.log(`${role}: forgot #${n} — ${gone}`)
  }

  const note = a.note && a.note !== true ? String(a.note) : (a._.slice(1).join(' ') || '')
  if (!note.trim()) {
    die('say what to teach: army train <role> --note "<the lesson>"\n'
      + '  army train <role> --list            what it has been taught\n'
      + '  army train <role> --forget <n>      drop lesson n')
  }

  fs.mkdirSync(dir, { recursive: true })
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file,
      `# Training — ${role}\n\n`
      + `What Rafiul has taught this role. Every agent hired as \`${role}\` is given this\n`
      + `verbatim, so these are standing orders, not suggestions. Newest last.\n`)
  }
  const stamp = new Date().toISOString().slice(0, 10)
  // Next number is one past the highest on file, not the count: after a forget, the
  // count would reuse a label still in the file.
  const nums = [...fs.readFileSync(file, 'utf8').matchAll(/^## (\d+)\./gm)].map(m => Number(m[1]))
  const count = (nums.length ? Math.max(...nums) : 0) + 1
  fs.appendFileSync(file, `\n## ${count}. ${stamp}\n\n${note.trim()}\n`)
  console.log(`${role}: lesson ${count} saved -> ${path.relative(ROOT, file)}`)
  console.log(`every ${role} hired from now on is given it.`)
}

cmds['answer'] = (a) => {
  const dir = runDir(a.run)
  const file = path.join(dir, 'approvals.json')
  const store = readStore(file)
  const item = store.items.find(x => x.id === (a.id || ''))
  if (!item) die(`no such ask: ${a.id}`)
  // M12 (staff-mcp): the refusal text lives in bin/answer-guard.mjs so the MCP server gives the same words.
  if (escalationRefusal(item, ESCALATE_AT)) die(escalationRefusal(item, ESCALATE_AT))
  // Only the dashboard may record Rafiul as the answerer, and it writes the file
  // directly rather than shelling out. Any process on this laptop can run this CLI,
  // so a `--by rafiul` here would forge his approval — proven 28 Dec 2026. An
  // approval record has to mean he decided, or it is worth nothing.
  const by = String(a.by || '').trim().toLowerCase()
  if (!by) die('--by <who> is required. Use the dashboard to answer as Rafiul.')
  if (humanByRefusal(a.by)) die(humanByRefusal(a.by))   // M12 (staff-mcp): shared guard
  // Control plane: refused from the CLI for every agent. An approval cell means
  // Rafiul decides, so no agent may close one, whoever it names as --by. And --by is
  // self-reported, so it must at least be a real agent in this run and never the
  // agent that asked: answering your own question is the hole M2 closes.
  const refuse = (why) => {
    appendEvent(a.run, { kind: 'answer', agent: item.agent, level: 'fail', msg: `REFUSED answer to "${item.question}" by ${a.by}: ${why}` })
    die(`answer refused: ${why}`)
  }
  if (item.state !== 'open') refuse(`${item.id} is already ${item.state}`)
  if (approvalRefusal(item)) refuse(approvalRefusal(item))   // M12 (staff-mcp): shared guard
  const army = loadArmy(a.run)
  if (!(army.agents || []).some(x => x.id === a.by)) refuse(`--by ${a.by} is not an agent in this run`)
  if (!item.agent) refuse(`${item.id} has no recorded asker, so nobody can show it is not their own ask. Answer it on the dashboard.`)
  if (a.by === item.agent) refuse(`${a.by} cannot answer its own ask`)
  // --by is self-reported, so the own-ask check alone is bypassed by naming a
  // sibling (QA 2e). The answer has to come from the asker's chain of command,
  // above it.
  const parentOf = new Map((army.agents || []).map(x => [x.id, x.reportsTo]))
  const above = []
  for (let up = parentOf.get(item.agent); up && !above.includes(up); up = parentOf.get(up)) above.push(up)
  if (!above.includes(a.by)) {
    refuse(`--by ${a.by} is not in the reporting chain above ${item.agent} (${above.join(' -> ') || 'nobody above it'}).`)
  }
  item.state = 'answered'
  // ---- r2-qafix-m6 (staff-fixcost, qa-r2 M6c): after every identity check, the answer
  // must be one of the ask's options (trimmed, any case), stored as the ask wrote it.
  if (!a.answer || a.answer === true) die('--answer "<one of the options>" is required')
  const picked = matchOption(item, a.answer)
  if (picked.refusal) refuse(picked.refusal)
  item.answer = picked.option
  // ---- end r2-qafix-m6
  item.answeredBy = `agent:${a.by}`
  item.answeredAt = nowIso()
  writeJson(file, store)
  appendEvent(a.run, { kind: 'answer', agent: item.agent, level: 'ok', msg: `Answered "${item.question}" -> ${item.answer}` })
}

// --- Rafiul -> a named agent. The dashboard writes these; the agent answers them.

function msgFile(runId) { return path.join(runDir(runId), 'messages.json') }

cmds['msg'] = (a) => {
  const store = readStore(msgFile(a.run))
  // From the CLI a message is always from an agent. Rafiul's messages come from the
  // dashboard's /api/msg, which writes messages.json itself. Defaulting to him let any
  // process issue an "order" in his name, and an order overrides an agent's plan
  // (qa-gates 5a/5b).
  const army = loadArmy(a.run)
  const from = a.from && a.from !== true ? String(a.from) : die('--from <agentId> is required. Rafiul sends messages from the dashboard.')
  if (isHumanName(from)) {   // r5 (qa-r5 P2): the shared normaliser, not a raw list
    die(`--from "${from}" is refused from the CLI: it would forge a message from Rafiul.`)
  }
  { const why = idFlagRefusal('--from', from); if (why) die(why) }   // r5 round 2: ASCII ids only
  if (!army.agents.some(x => x.id === from)) die(`--from ${from} is not an agent in this run`)
  // r5-guard-answers (staff-guards): an answer is not a new message. --answers <msgId>
  // closes that item through the same closer as `reply --id`, and writes no new item.
  if (a.answers !== undefined) {
    const ref = a.answers === true ? '' : String(a.answers)
    const orig = store.items.find(x => x.id === ref) || die(`no such message: ${ref || '(none given)'}. --answers takes the id of the message you are answering.`)
    const text = a.answer !== undefined && a.answer !== true ? a.answer : a.question
    closeMessage(a.run, store, orig, from, text)
    process.stdout.write(`${orig.id}\n`)
    return
  }
  const to = a.to || die('--to <agentId>')
  if (!army.agents.some(x => x.id === to)) die(`--to ${to} is not an agent in this run`)
  // r5-guard-verdict: --task ties this instruction to a task, so a verdict on it waits.
  const task = optTask(army, a)
  // r5-guard-answers: a message back to someone who is waiting on this sender is
  // probably an answer. Say how to close it; do not refuse (a new question is legitimate).
  const pending = store.items.filter(x => isOpen(x) && x.from === to && x.to === from)
  if (pending.length) {
    process.stderr.write(`army: ${to} has ${pending.length} open message${pending.length === 1 ? '' : 's'} to ${from}. If this answers one, close it instead: `
      + pending.map(x => `msg --run ${a.run} --from ${from} --answers ${x.id} --answer "..."`).join(' ; ') + '\n')
  }
  const item = {
    id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at: nowIso(),
    from,
    to,
    kind: a.kind || 'question',          // question | order
    question: capText(a.question || die('--question "<text>"')),   // r2-qafix-cli2: M5b cap
    answer: null,
    answeredAt: null,
    state: 'open',
    ...(task ? { task } : {}),
  }
  store.items.push(item)
  writeJson(msgFile(a.run), store)
  appendEvent(a.run, {
    kind: 'msg', agent: to, level: item.kind === 'order' ? 'warn' : 'info',
    msg: `${from} ${item.kind === 'order' ? 'ordered' : 'asked'} ${to}: ${item.question}`,
  })
  process.stdout.write(`${item.id}\n`)
}

cmds['inbox'] = (a) => {
  // An agent reads its own unanswered questions. Prints JSON; empty array when clear.
  // r5-guard-answers: oldest first, each with its age in minutes.
  const store = readStore(msgFile(a.run))
  const agent = a.agent && a.agent !== true ? String(a.agent) : null
  process.stdout.write(`${JSON.stringify(inboxView(store.items, agent), null, 2)}\n`)
  // r5-guard-hold: holds whose condition is met or whose expiry has passed, on stderr.
  printLiftedHolds(a.run, agent)
}

cmds['reply'] = (a) => {
  const store = readStore(msgFile(a.run))
  const item = store.items.find(x => x.id === (a.id || ''))
  if (!item) die(`no such message: ${a.id}`)
  // A reply closes the item on Rafiul's screen, so it may come only from the agent
  // it was sent to (QA 5d). The commander may close one for an agent that has
  // finished, answering from the record, because nobody else is left to.
  const who = a.agent && a.agent !== true ? String(a.agent) : die('--agent <yourId> is required: a reply closes only messages addressed to you')
  closeMessage(a.run, store, item, who, a.answer)
}

// The one closer for a message. `reply --id` and `msg --answers` (r5-guard-answers)
// both come here, so a closed item is recorded the same way whichever verb closed it.
function closeMessage(runId, store, item, who, answer) {
  // round 1 (th-core): a closed item stays closed, whichever verb tries to close it again.
  if (!isOpen(item)) die(`${item.id} is already answered (${item.answeredAt || 'no time recorded'}, by ${item.repliedBy || 'unknown'}). Nothing written.`)
  // r5 (qa-r5 P1): a reply in Rafiul's name is refused, even if an agent with that id is on file.
  if (isHumanName(who)) die(`--agent ${JSON.stringify(who)} is refused: it names a person, and nothing on the CLI ever answers as Rafiul. He answers on the dashboard.`)
  { const why = idFlagRefusal('--agent', who); if (why) die(why) }   // r5 round 2: ASCII ids only
  const army = loadArmy(runId)
  const me = army.agents.find(x => x.id === who) || die(`no agent ${who} in run ${runId}`)
  if (item.to !== who) {
    const to = army.agents.find(x => x.id === item.to)
    const finished = !!to && ['done', 'failed'].includes(to.state)
    if (!(me.role === 'commander' && finished)) {
      die(`${item.id} is addressed to ${item.to}, not ${who}. Only ${item.to} replies to it`
        + `${finished ? '' : ', or the commander once ' + item.to + ' has finished'}.`)
    }
  }
  item.answer = capText((answer && answer !== true ? answer : '') || die('--answer "<text>"'))   // r2-qafix-cli2: M5b cap
  item.answeredAt = nowIso()
  item.repliedBy = who
  item.state = 'answered'
  writeJson(msgFile(runId), store)
  appendEvent(runId, {
    kind: 'reply', agent: item.to, level: 'ok',
    msg: who === item.to ? `${item.to} answered: ${item.answer}` : `${who} answered for ${item.to} (finished): ${item.answer}`,
  })
}

cmds['control'] = (a) => {
  const dir = runDir(a.run)
  const file = path.join(dir, 'control.json')
  const control = readControl(file, { autopilot: false, paused: false, stopRequested: false })
  // The control plane is refused for every agent (capabilities.json, pinned row).
  // Any process on this laptop can run this CLI and nothing here can tell Rafiul
  // from a subagent, so the CLI only lets the run get safer: autopilot off, pause
  // on, stop on. Switching autopilot on, unpausing or cancelling a stop is done on
  // the dashboard, whose /api/control route writes control.json itself.
  const flag = (v) => String(v) === 'true' || v === true
  const loosen = []
  if (a.autopilot !== undefined && flag(a.autopilot)) loosen.push('--autopilot true')
  if (a.paused !== undefined && !flag(a.paused)) loosen.push('--paused false')
  if (a.stop !== undefined && !flag(a.stop)) loosen.push('--stop false')
  if (loosen.length) {
    appendEvent(a.run, {
      kind: 'control', agent: a.agent && a.agent !== true ? a.agent : null, level: 'fail',
      msg: `REFUSED control ${loosen.join(' ')} from the CLI (${a.agent && a.agent !== true ? a.agent : 'unnamed caller'})`,
    })
    die(`control ${loosen.join(' ')} refused: the control plane is refused for every agent, the commander included.\n`
      + '  Only Rafiul changes it, on the dashboard. The CLI may only switch autopilot off, pause, or stop.')
  }
  if (a.autopilot !== undefined) control.autopilot = false
  if (a.paused !== undefined) control.paused = true
  if (a.stop !== undefined) control.stopRequested = true
  control.updatedAt = nowIso()
  writeJson(file, control)
  process.stdout.write(`${JSON.stringify(control)}\n`)
}

// Tighten a run's ceiling. Loosening or removing one is the control plane, which
// is refused for every agent: only a ceiling that refuses at least everything the
// current one refuses is accepted.
cmds['ceiling'] = (a) => {
  const army = loadArmy(a.run)
  const to = checkCeiling(a.set || die(`--set <ceiling>`))
  const from = army.ceiling || 'none'
  const { m } = loadMatrix()
  const weaker = []
  for (const cap of Object.keys(m.capabilities)) {
    const was = (m.ceilings[from] || {})[cap] || {}
    const now = (m.ceilings[to] || {})[cap] || {}
    for (const sc of SCOPES) {
      const w = RANK[was[sc]] || 0
      const n = RANK[now[sc]] || 0
      if (n < w) weaker.push(`${cap}.${sc}`)
    }
  }
  if (weaker.length) {
    appendEvent(a.run, { kind: 'log', level: 'fail', msg: `REFUSED ceiling ${from} -> ${to} from the CLI: it loosens ${weaker.slice(0, 4).join(', ')}` })
    die(`ceiling ${from} -> ${to} refused: it loosens ${weaker.join(', ')}. That is the control plane, refused for every agent. Only Rafiul changes it.`)
  }
  army.ceiling = to
  saveArmy(a.run, army)
  appendEvent(a.run, { kind: 'log', level: 'warn', msg: `Run ceiling ${from} -> ${to}` })
  process.stdout.write(`${to}\n`)
}

// r5-guard-ceiling (staff-guards): report-only. Lists every run that is not done or
// stopped and has shown no life inside the staleness window, with the exact command
// that would stop it. It runs none of them: stopping another run is Rafiul's call.
cmds['stale'] = (a) => {
  const win = a.minutes !== undefined && a.minutes !== true && Number(a.minutes) > 0 ? Number(a.minutes) : staleMinutes()
  const cli = fileURLToPath(import.meta.url)
  const rows = []
  for (const { runId, army } of allRuns()) {
    if (['done', 'stopped'].includes(army.phase)) continue
    const hb = readJsonLoose(path.join(RUNS, runId, 'heartbeat.json'), {})
    const age = runBeatAge(army, hb && hb.at)
    if (age === null || age < win) continue
    const marked = army.agents.filter(x => x && ACTIVE.has(x.state)).length
    rows.push({ runId, age, phase: army.phase, project: army.project || '', marked })
  }
  rows.sort((x, y) => y.age - x.age)
  if (!rows.length) {
    process.stdout.write(`No stale runs: every run that is not done or stopped has shown life in the last ${win} minutes.\n`)
    return
  }
  process.stdout.write(`${rows.length} run${rows.length === 1 ? '' : 's'} look stale (no heartbeat for ${win} minutes or more). Nothing was stopped; to stop one, run its command:\n`)
  for (const r of rows) {
    process.stdout.write(`  ${r.runId}  phase ${r.phase}, last beat ${fmtAge(r.age)} ago, ${r.marked} agent${r.marked === 1 ? '' : 's'} still marked active, project "${r.project}"\n`
      + `    node ${cli} phase stopped --run ${r.runId}\n`)
  }
}

// The effective matrix for one agent on this run: what isRisky will decide.
cmds['matrix'] = (a) => {
  const loaded = loadMatrix()
  if (loaded.error) die(loaded.error)
  const m = loaded.m
  const army = a.run ? loadArmy(a.run) : null
  const agent = army && a.agent ? (army.agents || []).find(x => x.id === a.agent) : null
  if (a.agent && army && !agent) die(`${a.agent} is not an agent in this run`)
  const roleIn = a.role || (agent && agent.role) || null
  const role = roleIn && m.roles[roleIn] ? roleIn : null
  const ceiling = a.ceiling || (army && army.ceiling) || 'none'
  const out = { agent: a.agent || null, role: roleIn, matrixEntry: !!role, ceiling, capabilities: {} }
  for (const cap of Object.keys(m.capabilities)) out.capabilities[cap] = effectiveCells(m, cap, role, ceiling)
  process.stdout.write(`${JSON.stringify(out, null, 2)}\n`)
}

cmds['gate'] = (a) => {
  // Print GO or WAIT so a skill can branch on autopilot + pause state in one call.
  const dir = runDir(a.run)
  const control = readControl(path.join(dir, 'control.json'), {})
  // r5-guard-hold: the word stays alone on stdout; lifted holds go to stderr.
  const word = control.stopRequested ? 'STOP' : control.paused ? 'PAUSED' : control.autopilot ? 'AUTOPILOT' : 'MANUAL'
  process.stdout.write(`${word}\n`)
  printLiftedHolds(a.run, a.agent && a.agent !== true ? String(a.agent) : null)
}

// r5-guard-hold (staff-guards): what a hold can wait on, read once for status/gate/inbox.
function holdStores(runId, army) {
  const dir = runDir(runId)
  return {
    army: army || loadArmy(runId),
    messages: readStore(path.join(dir, 'messages.json')).items,
    approvals: readStore(path.join(dir, 'approvals.json')).items,
    control: readControl(path.join(dir, 'control.json'), {}),
  }
}
// r5-live-b5: the sweep. gate and inbox run it on every call, because they are run by
// whoever is still alive. Lifted and broken holds go to stderr. A broken hold is
// promoted to the commander as an ask, once per hold (r5-live-b4); nothing is stopped,
// restarted or re-stated, and nothing goes to Rafiul.
function printLiftedHolds(runId, agentId) {
  const stores = holdStores(runId)
  for (const line of liftedHolds(stores, agentId)) process.stderr.write(`${line}\n`)
  const broken = brokenHolds(stores, agentId)
  if (!broken.length) return
  const asked = withLock(runId, () => promoteBroken(runId, broken))
  for (const b of broken) process.stderr.write(`${brokenLine(b, asked.get(holdKey(b.agent, b.hold)))}\n`)
}
// One open ask to the commander per broken hold, keyed by holder, ref and since.
// Returns Map(key -> askId). Called under the run lock.
function promoteBroken(runId, broken) {
  const file = path.join(runDir(runId), 'approvals.json')
  const store = readStore(file)
  const out = new Map()
  const made = []
  for (const b of broken) {
    const key = holdKey(b.agent, b.hold)
    const have = store.items.find(x => x && x.kind === 'broken-hold' && x.holdKey === key)
    if (have) { out.set(key, have.id); continue }
    const item = {
      id: `ask-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: nowIso(),
      agent: b.agent,
      to: 'commander',
      kind: 'broken-hold',
      holdKey: key,
      hold: b.hold,
      owedBy: b.owedBy,
      question: `An agent is waiting on work that nobody is left to do. What should happen? ${b.agent} is ${b.state} on ${b.hold.on}.`,
      detail: `${b.why}. Only the commander can spawn a replacement. The guard stopped, restarted and re-stated nothing (docs/ARCHITECTURE-LIVENESS.md, B4).`,
      options: ['Leave it held while I check', `Spawn a replacement for ${b.owedBy || 'whoever owed it'}`, `Release ${b.agent} to other work`],
      tags: 'broken-hold',
      risky: false,
      capability: 'broken-hold',
      cell: 'allowed',
      riskReason: 'a broken hold goes to the commander, never to Rafiul (ARCHITECTURE-LIVENESS.md section 5)',
      state: 'open',
      answer: null,
      answeredBy: null,
      answeredAt: null,
    }
    store.items.push(item)
    made.push(item)
    out.set(key, item.id)
  }
  if (made.length) {
    writeJson(file, store)
    for (const x of made) appendEvent(runId, { kind: 'ask', agent: x.agent, to: 'commander', level: 'fail', msg: `Hold broken: ${x.agent} waits on ${x.hold.on}, which can no longer happen (${x.owedBy || 'nobody'} has no heartbeat). The commander is asked (${x.id}).` })
  }
  return out
}
// r5-guard-verdict: an optional --task on ask/msg/report must name tasks of the run.
function optTask(army, a) {
  if (a.task === undefined) return null
  const id = a.task === true ? '' : String(a.task).trim()
  if (!id || !(army.tasks || []).some(t => t.id === id)) die(`--task ${id || '(none given)'} is not a task in this run. Tasks: ${(army.tasks || []).map(t => t.id).join(', ') || 'none'}`)
  return id
}

cmds['state'] = (a) => {
  const dir = runDir(a.run)
  const army = readJson(path.join(dir, 'army.json'), null)
  if (army && Array.isArray(army.tasks)) army.stats = statsOf(army)
  process.stdout.write(`${JSON.stringify({
    army,
    control: readJson(path.join(dir, 'control.json'), null),
    approvals: readJson(path.join(dir, 'approvals.json'), { items: [] }),
    messages: readJson(path.join(dir, 'messages.json'), { items: [] }),
    // M10 (staff-mcp): every figure carries a source; unmeasured is { value: null, source: 'unknown' }.
    // r2-qafix-cli (qa-r2 C8a/C8b): a bad costs.json marks the cost block unreadable; the rest of state still prints.
    cost: (() => {
      const ids = army && Array.isArray(army.agents) ? army.agents.map(x => x.id) : []
      const got = readCosts(path.join(dir, 'costs.json'))
      return got.error ? unreadableSummary(ids, got.error) : costSummary(ids, got.items)
    })(),
  }, null, 2)}\n`)
}

// ---- M10 cost (staff-mcp, r2-cost) ------------------------------------------------
// Record one observed cost for one agent. Every entry carries the source of its
// number; dollars only with a cited price source. Nothing here estimates.
cmds['cost'] = (a) => {
  const dir = runDir(a.run)
  const file = path.join(dir, 'costs.json')
  return withLock(a.run, () => {
    // --void <entryId> --reason: a wrong entry is marked void, never deleted, so the
    // record shows it existed and why it stopped counting.
    if (a.void !== undefined) {
      const store = readStore(file)
      const e = store.items.find(x => x.id === String(a.void))
      if (!e) die(`no cost entry ${a.void} in run ${a.run}`)
      if (e.voided) die(`${e.id} is already void (${e.voided.reason})`)
      const reason = a.reason && a.reason !== true ? String(a.reason).trim() : ''
      if (!reason) die('--void needs --reason "<why this entry is wrong>"')
      // r2-qafix-cli (qa-r2 C6): only the recorder, its chain, or the commander.
      const refusal = voidRefusal(e, a.by, loadArmy(a.run).agents)
      if (refusal) die(`cost --void refused: ${refusal}`)
      e.voided = { at: nowIso(), reason, by: String(a.by) }
      writeJson(file, store)
      appendEvent(a.run, { kind: 'cost', agent: e.agent, level: 'warn', msg: `Cost entry ${e.id} for ${e.agent} voided: ${reason}` })
      return process.stdout.write(`${e.id} void\n`)
    }
    const army = loadArmy(a.run)
    const got = costEntry(a, army.agents.map(x => x.id))
    if (got.error) die(got.error)
    const store = readStore(file)
    const entry = { id: `cost-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, at: nowIso(), ...got.entry }
    store.items.push(entry)
    writeJson(file, store)
    appendEvent(a.run, {
      kind: 'cost', agent: entry.agent, level: 'info',
      msg: `Cost for ${entry.agent}: ${entry.tokens !== null ? `${entry.tokens} tokens` : 'tokens unknown'}`
        + `${entry.usd !== null ? `, $${entry.usd} (${entry.priceSource})` : ', dollars unknown'} — source: ${entry.source}`,
    })
    process.stdout.write(`${entry.id}\n`)
  })
}
// ---- end M10 cost -------------------------------------------------------------------

cmds['done'] = (a) => {
  // r4-hours (staff-ceo, 29 Dec): --msg is the commander's announcement — required and
  // non-empty, so the office never closes quietly. Mistake 24 was that doneMsg was
  // always empty because there was nowhere to put one; now it is a real field on
  // army.json (army.closing: { msg, at }) and one event the office can read.
  // --run is validated first, so `army done` with no arguments still gives the same
  // "--run <runId> is required" refusal it always did.
  const army = loadArmy(a.run)
  const msg = typeof a.msg === 'string' ? a.msg.trim() : ''
  if (!msg) die('--msg "<the announcement>" is required to close the office: everyone stays at their desk until they hear from you')
  // r5-guard-done (staff-guards): a run does not close over Rafiul's open orders and
  // questions (mistake 39: run 4 closed with 14 of 18 open). --leave-open "<reason>"
  // closes anyway and puts the reason and the ids it left open on army.closing.
  // r5-live-b6: done reads the obligations view first. An unruled report, a task in
  // doing or review, an open ask or an open order refuses the close, each named with who
  // owes it and whether they are alive. --leave-open records them all on army.closing.
  const open = openFromRafiul(readStore(msgFile(a.run)).items)
  // An approval only Rafiul can answer never blocks the close (the commander lists it in
  // the final report, myarmy section 11); it is recorded as closing.awaitingRafiul.
  const owedAll = obligations(holdStores(a.run, army))
  const owed = owedAll.filter(o => o.owedBy !== 'rafiul')
  const awaitingRafiul = owedAll.filter(o => o.owedBy === 'rafiul').map(o => o.id)
  let leftOpen = null
  if (a['leave-open'] !== undefined) {
    const reason = typeof a['leave-open'] === 'string' ? a['leave-open'].trim() : ''
    if (!reason) die('--leave-open needs a reason: --leave-open "<why these stay open>". It is recorded on the run with the ids it leaves open.')
    if (owed.length) leftOpen = { reason, ids: open.map(x => x.id), owed: owed.map(o => ({ kind: o.kind, id: o.id, owedBy: o.owedBy, liveness: o.liveness })) }
  } else if (owed.length) {
    die(owedRefusal('done', owed))
  }
  army.phase = 'done'
  army.closing = { msg, at: nowIso(), ...(leftOpen ? { leftOpen } : {}), ...(awaitingRafiul.length ? { awaitingRafiul } : {}) }
  army.agents.forEach(x => { if (x.state !== 'failed') x.state = 'done' })
  saveArmy(a.run, army)
  appendEvent(a.run, { kind: 'closed', level: 'ok', msg })
  if (leftOpen) appendEvent(a.run, { kind: 'log', level: 'warn', msg: `Closed with ${leftOpen.ids.length} of Rafiul's items and ${leftOpen.owed.length} obligation${leftOpen.owed.length === 1 ? '' : 's'} in all left open: ${leftOpen.reason} (${leftOpen.owed.map(o => o.id).join(', ')})` })
}
// r5-live-b6: the refusal for `done` and `phase done` when anything is still owed.
// Rafiul's open items keep the r5-guard-done wording, first; the rest follow.
function owedRefusal(what, owed) {
  const orders = owed.filter(o => o.kind === 'order')
  const rest = owed.filter(o => o.kind !== 'order')
  const n = rest.length
  const head = orders.length
    ? openRefusal(what, openFromRafiul(orders.map(o => ({ id: o.id, at: o.at, from: 'rafiul', kind: 'item', to: o.owedBy, question: o.what, state: 'open' }))))
    : `${what} refused, nothing written: the run still owes work.\n  Answer, rule on or finish each, or close anyway with\n  \`done --run <run> --msg "..." --leave-open "<why they stay open>"\`, which records the reason and these ids.`
  if (!n) return head
  return `${head}\n  ${n} other obligation${n === 1 ? ' is' : 's are'} still open (\`obligations --run <run>\` lists them):\n`
    + rest.map(o => `    ${obligationLine(o)}`).join('\n')
}

// r5-live-b6 (staff-guards): the obligations view. One list: every report awaiting a
// verdict, every task in doing or review, every open ask and every open order from
// Rafiul, each with the agent who owes it and that agent's liveness. Read-only.
cmds['obligations'] = (a) => {
  const army = loadArmy(a.run)
  const agent = a.agent && a.agent !== true ? String(a.agent) : null
  const all = obligations(holdStores(a.run, army))
  const list = agent ? all.filter(o => o.owedBy === agent) : all
  if (a.json) {
    process.stdout.write(`${JSON.stringify({ run: a.run, phase: army.phase, staleMinutes: staleMinutes(), obligations: list }, null, 2)}\n`)
    return
  }
  if (!list.length) {
    process.stdout.write(`Nothing is owed${agent ? ` by ${agent}` : ''} in run ${a.run}.\n`)
    return
  }
  const notAlive = list.filter(o => o.owedBy !== 'rafiul' && o.liveness !== 'alive').length
  process.stdout.write(`${list.length} thing${list.length === 1 ? ' is' : 's are'} owed${agent ? ` by ${agent}` : ''} in run ${a.run}`
    + `${notAlive ? `, ${notAlive} by an agent that is not alive (no heartbeat for ${staleMinutes()} minutes or more)` : ''}:\n`)
  for (const o of list) process.stdout.write(`  ${obligationLine(o)}\n`)
}
// r5-guard-done: the refusal text for `done` and `phase done`. Names every open id and its age.
function openRefusal(what, open) {
  const n = open.length
  return `${what} refused, nothing written: ${n} item${n === 1 ? '' : 's'} from Rafiul ${n === 1 ? 'is' : 'are'} still open, oldest first:\n`
    + open.map(x => `  ${openLine(x)}`).join('\n')
    + '\n  Answer each with `reply --run <run> --agent <id> --id <msgId> --answer "..."`, or close anyway with'
    + '\n  `done --run <run> --msg "..." --leave-open "<why they stay open>"`, which records the reason and these ids.'
}

cmds['help'] = () => {
  process.stdout.write(`army — state CLI for myarmy

  run:new --name "<project>" [--root <path>] [--mode new|existing] [--objective "..."] [--ceiling none|read-only]
  run:list
  phase <name> --run <id>
  plan --run <id> [--file plan.json] [--objective "..."]
  hire --run <id> --id <agentId> --name "<name>" --role <commander|manager|tech-head|staff|qa>
       --department <dept>   required, except commander and manager (default: executive)
       [--designation <catalogue designation>] [--assigned-by <agentId|rafiul>]
       [--employee <employeeId>]   assign a company.json employee to this run
       [--over-ceiling]            assign past the ${CEILING}-agent machine ceiling anyway
       [--title "..."] [--reports-to <agentId>] [--skills a,b] [--tools a,b]
       [--model opus|sonnet|haiku|fable]   default: opus for tech-head/qa/commander, sonnet otherwise
  model --run <id> --agent <id> --to <opus|sonnet|haiku|fable>
       an agent already running keeps the model it was spawned with
  status --run <id> --agent <id> --state <idle|working|verifying|blocked|waiting|done|failed>
       [--task "..."] [--note "..."] [--eta <minutes>]
       blocked|waiting needs --on <msgId|askId|taskId|agentId|pause|stop> or --until <minutes|ISO time>
       (re-filing the same hold keeps it, and re-checks it). Refused: a hold on your own task,
       your own verdict, yourself or a message to you; a re-filed hold that has lifted or broken;
       any hold but pause/stop while reports addressed to you await your verdict.
       --on <agentId> lifts when that agent is done or failed, breaks when it goes stale.
       gate and inbox print lifted and broken holds on stderr; a broken hold is asked of the commander
  task --run <id> --id <taskId> [--title "..."] [--owner <agentId>] [--state todo|doing|review|done|blocked] [--evidence "..."]
  log --run <id> [--agent <id>] [--level info|ok|warn|fail] --msg "..."
  report --run <id> --agent <id> [--to <agentId>] --summary "..." [--evidence "..."] [--task t1,t2]
  verdict --run <id> --agent <id> --verdict accepted|changes-requested|rejected
       [--reason "..."]   a send-back needs --by and --reason; the third one escalates to Rafiul
       accepted also requires --by <agentId> and --evidence "<what you ran, what it printed>";
       --by must be another agent in the run, never the one being ruled on
       accepted is refused while an open ask or message carries one of its tasks
       (the report's --task, else every task the agent owns, plus any verdict --task)
  ask --run <id> [--agent <id>] --question "..." [--options "A|B"] [--detail "evidence so far"] [--scope sandbox|project|outside] [--task <taskId>]
       [--tags deploy,push,paid-api,sms,email,destructive,money,client] [--risk high]
       judged by capabilities.json: an approval cell holds it for Rafiul even under
       autopilot; a refused cell rejects it outright; an unknown tag is approval
  ask:wait --run <id> --id <askId> [--timeout 90]
       prints the answer (exit 0), or TIMEOUT (exit 2) — re-wait in a loop.
       Capped at 300s, because the Bash tool kills a call at 600s.
  answer --run <id> --id <askId> --answer "..." --by <agentId>
       plain questions only, never your own; approvals are answered on the dashboard
  msg --run <id> --from <agentId> --to <agentId> --question "..." [--kind question|order] [--task <taskId>]
  msg --run <id> --from <agentId> --answers <msgId> --answer "..."
       closes <msgId> exactly as reply does; an answer is not a new message
  inbox --run <id> --agent <id>                       (open questions and orders, oldest first, with ageMinutes)
  reply --run <id> --agent <id> --id <msgId> --answer "..."
       closes only a message addressed to --agent; the commander may close one for a finished agent
  meeting --run <id> --called-by <agentId> --about "<one line>" --with <id>,<id>,...
       the manager, a head or the commander calls agents of this run to the meeting-room table
  meeting:close --run <id> --id <meetingId> --outcome "<one line>" [--by <agentId>]
  control --run <id> [--autopilot false] [--paused true] [--stop true]
       the CLI may only make the run safer; autopilot on, unpause and un-stop are
       refused (control plane) and done by Rafiul on the dashboard
  ceiling --run <id> --set <none|read-only>    tighten only; loosening is refused
  stale [--minutes <n>]      runs with no heartbeat for 25 min (ARMY_STALE_MINUTES), each with
       the phase stopped command. Report only: it stops nothing. Stale agents do not count
       toward the machine ceiling.
  matrix [--run <id>] [--agent <id>] [--role <role>] [--ceiling <c>]
       the effective capability cells isRisky reads, from capabilities.json
  gate --run <id>            -> STOP | PAUSED | AUTOPILOT | MANUAL
  state --run <id>           (includes a cost block: every figure has a source, unmeasured = "unknown")
  cost --run <id> --agent <id> --tokens <n> --source "<where the number came from>" --by <id>
       [--usd <n> --price-source "<price table or invoice>"]   M10: no dollars without a cited price
  cost --run <id> --void <entryId> --reason "<why>" --by <recorder, its head, or the commander>   mark a wrong entry void (kept on record)
       --by is an agent in the run or "commander", never a human name. A cost figure is
       only as true as its stated source: the CLI cannot tell an invented number from a real one.
  done --run <id> --msg "..." [--leave-open "<why>"]
       refused while an agent owes anything (so is phase done): a reply to an item from
       Rafiul, a verdict, a task in doing or review, an answer to a routine ask; --leave-open
       closes anyway and records the reason, Rafiul's open ids and every obligation on
       army.closing. Approvals only Rafiul answers never block; they go on closing.awaitingRafiul
  obligations --run <id> [--agent <id>] [--json]
       every report awaiting a verdict, task in doing/review, open ask and open order,
       each with who owes it and whether that agent is alive, stale or gone. Read-only
  company --list                              every department, with its employees (no --run)
  company --who <employeeId>                  the employee and one line per project they are on
  company --in <department>                   that department's designations, from company.json's index
  company --add --id <id> --name "..." [--department <dept>] [--designation <d>]
  company --init                              write company.json if it is not there
       departments and designations: docs/ROLE-CATALOGUE.md -> node bin/catalogue-check.mjs
`)
}

// Commands that read then write the same file. `ask:wait` is excluded on purpose:
// it polls for minutes and takes the lock only around its own mutation.
const MUTATING = new Set([
  'plan', 'hire', 'status', 'task', 'report', 'verdict',
  'ask', 'answer', 'msg', 'reply', 'control', 'ceiling', 'phase', 'done',
])
// ---- r3-meeting (staff-life): the verbs live in bin/meeting-lib.mjs ----------------
Object.assign(cmds, meetingCommands({ loadArmy, saveArmy, appendEvent, die, nowIso }))
MUTATING.add('meeting'); MUTATING.add('meeting:close')
// ---- end r3-meeting -----------------------------------------------------------------

const argv = process.argv.slice(2)
const cmd = argv[0]
if (!cmd || cmd === '-h' || cmd === '--help') { cmds.help(); process.exit(0) }
if (!cmds[cmd]) die(`unknown command: ${cmd}. Try: army help`)
const parsed = args(argv.slice(1))
if ('run' in parsed) checkRunId(parsed.run)
// ---- r3-plain writing check (staff-plain, Job 5) -------------------------------------
// The first sentence of report --summary, ask --question/--detail, status --task,
// log --msg and verdict --reason must not carry a task id, finding code, file path or
// agent id of the run (bin/plain-check.mjs, PROTOCOL.md section 11). --evidence is
// never checked. Runs before the command, so a refused command writes nothing.
if (PLAIN_FIELDS[cmd]) {
  let plainArmy = {}
  if (typeof parsed.run === 'string') { try { plainArmy = loadArmy(parsed.run) } catch { plainArmy = {} } }
  const plainWhy = plainCommandRefusal(cmd, parsed, plainArmy)
  if (plainWhy) die(plainWhy)
}
// ---- end r3-plain writing check ------------------------------------------------------
// ---- M15 supervisor refusal (staff-super, r2-super round 1) ------------------------
// T15.7: the supervisor may not rule on, or close, the fix to its own proposal.
// Checked before the command runs. If the check itself cannot load, a verdict or a
// task close by the supervisor fails closed; everyone else is unaffected.
if (parsed.run && ['verdict', 'task', 'hire'].includes(cmd)) {
  let why = null
  try { why = (await import('./supervisor-lib.mjs')).selfVerifyRefusal(ROOT, parsed.run, cmd, parsed) } catch {
    if ([parsed.by, parsed.agent].some(x => typeof x === 'string' && x.trim().toLowerCase() === 'supervisor')) why = 'refused: the supervisor check could not load, so the supervisor may not rule or close anything'
  }
  if (why) die(why)
}
// ---- end M15 supervisor refusal --------------------------------------------------
// ---- r2-qafix-m6 (staff-fixcost, qa-r2 M6c M6d) -----------------------------------
// M6c lives in cmds['answer'] itself (after the identity checks), with matchOption
//      from bin/answer-guard.mjs. Here: wraps `task` so the check runs in the same lock.
// M6d: `task` on an id that does not exist creates it only with --title and --owner;
//      a bare --state/--evidence on an unknown id is refused, never a new closed task.
// r2-qafix-owner: --owner must be an agent id in the run's army.json, on create and change.
{
  const innerTask = cmds['task']
  cmds['task'] = (a) => {
    const id = a.id && a.id !== true ? String(a.id) : null
    const army = loadArmy(a.run)
    // r2-qafix-owner: on create and on every --owner change, the owner is an agent of this run.
    if (a.owner !== undefined) {
      const owner = a.owner === true ? '' : String(a.owner)
      if (!(army.agents || []).some(x => x.id === owner)) {
        die(`--owner ${JSON.stringify(owner)} is not an agent in run ${a.run}; a task is owned by an agent of the run (army.json agents)`)
      }
    }
    if (id && !army.tasks.some(x => x.id === id)) {
      const has = (v) => typeof v === 'string' && v.trim() !== ''
      if (!has(a.title) || !has(a.owner)) {
        die(`no task ${id} in run ${a.run}. Creating one needs --title "<what it is>" and --owner <agentId>; `
          + 'a state or evidence on a task that does not exist is refused.')
      }
    }
    return innerTask(a)
  }
}
// ---- end r2-qafix-m6 ---------------------------------------------------------------
if (MUTATING.has(cmd) && parsed.run) withLock(parsed.run, () => cmds[cmd](parsed))
else await cmds[cmd](parsed)

// ---- M15 supervisor hook (staff-super, r2-super) ---------------------------------
// After any command on a run whose phase is `running`, start the supervisor loop
// (bin/supervisor-loop.mjs, detached) if none is alive for that run. This is what
// makes the supervisor run without anyone typing it (MISTAKES.md #18). It never
// fails the command: ensureLoop swallows its own errors. ARMY_SUPERVISOR=off skips it.
if (parsed.run && process.env.ARMY_SUPERVISOR !== 'off') {
  try { (await import('./supervisor-lib.mjs')).ensureLoop(ROOT, parsed.run) } catch { /* the watcher never breaks the CLI */ }
}
// `task --proposal <id>` links a task to the proposal it implements (validated above).
if (cmd === 'task' && parsed.run && typeof parsed.proposal === 'string' && parsed.id) {
  const { linkTaskProposal } = await import('./supervisor-lib.mjs')
  withLock(parsed.run, () => { const army = loadArmy(parsed.run); if (linkTaskProposal(army, parsed.id, parsed.proposal)) saveArmy(parsed.run, army) })
}
// ---- end M15 supervisor hook -----------------------------------------------------
