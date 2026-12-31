#!/usr/bin/env node
// supervise — read a run and flag the ways an agent team quietly goes wrong.
// Read-only, except the --readonly baseline it keeps inside the run folder.
// Exits 1 when anything is flagged high, so it can gate a report.
//
//   node army/bin/supervise.mjs <runId> [--project <abs path>] [--readonly] [--json]
//
// `analyse()` is exported so bin/supervisor-loop.mjs (M15) can run the same checks
// on a timer and across every run. Every flag carries a stable `kind`, which is
// what the cross-run read compares: the same kind in two runs is a repeat.

import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { brokenHolds, holdKey, dashboardDown, SUPERVISOR_ID } from './guards.mjs'   // r5-live-b5 (staff-guards)
import { runPath } from './org-lib.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Which of the five MISTAKES.md shapes each kind belongs to.
export const KIND_SHAPE = {
  'never-spoke': 'E', 'silent-working': 'E', 'eta-passed': 'E', 'no-checkpoint': 'E', 'stale-checkpoint': 'E',
  'failed': 'E', 'blocked': 'E', 'approval-open': 'E', 'order-unanswered': 'E', 'question-unanswered': 'E',
  'agent-order-unanswered': 'E', 'agent-question-unanswered': 'E', 'unattributed-order-unanswered': 'E', 'unattributed-question-unanswered': 'E',
  'accepted-no-evidence': 'A', 'evidence-restates-claim': 'A', 'self-signed': 'A', 'verifier-not-in-roster': 'A',
  'task-done-no-evidence': 'A', 'report-past-head': 'C', 'task-owner-unknown': 'C', 'task-unowned': 'C',
  'readonly-changed': 'C', 'no-skills': 'B',
  'broken-hold': 'E',   // r5-live-b5
  'dashboard-down': 'E',   // row 17
}

export function analyse(dir, { now = Date.now(), project: projectFlag = null, readonly = false, runId = path.basename(dir) } = {}) {
const read = (f, fb) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) } catch { return fb } }
const army = read('army.json', null)
if (!army || !Array.isArray(army.agents)) return { error: `run ${runId} has no army.json` }
const approvals = read('approvals.json', { items: [] }).items || []
const messages = read('messages.json', { items: [] }).items || []

const events = (() => {
  const f = path.join(dir, 'events.ndjson')
  if (!fs.existsSync(f)) return []
  return fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean)
    .map(l => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
})()

const mins = (iso) => iso ? Math.round((now - new Date(iso).getTime()) / 60000) : null
const issues = []
const notes = []
const flagIt = (sev, who, msg, kind) => issues.push({ sev, who, msg, kind, shape: KIND_SHAPE[kind] || null })
const has = (n) => n === '--readonly' ? readonly : false

// --- is anyone actually working -------------------------------------------

const spawned = army.agents.filter(a => a.role !== 'commander')
const runAge = mins(army.createdAt) ?? 0
// Row 36: the supervisor is the program doing this check, so it never files a status.
const neverSpoke = spawned.filter(a => !a.lastBeat && a.id !== SUPERVISOR_ID)
if (army.phase === 'running' && neverSpoke.length) {
  // A head or QA agent is normally spawned in a later wave, so early silence is
  // expected. It only means something once the run has had time to reach them.
  flagIt(runAge >= 25 ? 'high' : 'note', neverSpoke.map(a => a.id).join(', '),
    runAge >= 25
      ? `${neverSpoke.length} agent(s) still silent ${runAge}m in — they may never have been spawned`
      : `${neverSpoke.length} agent(s) not started yet (normal if they are a later wave)`, 'never-spoke')
}

for (const a of spawned) {
  const quiet = mins(a.lastBeat)
  if (a.state === 'working' && quiet !== null && quiet >= 10) {
    flagIt(quiet >= 25 ? 'high' : 'warn', a.id, `says working but silent for ${quiet}m`, 'silent-working')
  }
  if (a.etaAt && new Date(a.etaAt).getTime() < now && a.state !== 'done') {
    flagIt('warn', a.id, `ETA passed ${mins(a.etaAt)}m ago and it is still ${a.state}`, 'eta-passed')
  }
  // PROTOCOL.md requires a checkpoint at every task boundary. Twenty minutes of
  // work with none on disk means a session that dies now strands its successor.
  if (a.state === 'working' && a.startedAt) {
    const working = mins(a.startedAt)
    const cp = read(path.join('checkpoints', `${a.id}.json`), null)
    const last = cp && cp.latest ? mins(cp.latest.at) : null
    if (last === null && working >= 20) {
      flagIt('warn', a.id, `working ${working}m with no checkpoint — a session that dies now leaves nothing to resume`, 'no-checkpoint')
    } else if (last !== null && last >= 20) {
      flagIt('warn', a.id, `last checkpoint ${last}m ago while working — file one at the next task boundary`, 'stale-checkpoint')
    }
  }
  if (a.state === 'failed') flagIt('high', a.id, `failed: ${a.note || a.task || 'no reason filed'}`, 'failed')
  if (a.state === 'blocked') flagIt('warn', a.id, `blocked: ${a.note || a.task || 'no reason filed'}`, 'blocked')
}

// --- the evidence chain, which is the point of the whole thing ------------

const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()

for (const a of army.agents) {
  for (const r of a.reports || []) {
    if (r.verdict === 'accepted') {
      if (!r.evidence) {
        flagIt('high', a.id, `a report was accepted with no evidence from the verifier: "${r.summary}"`, 'accepted-no-evidence')
      } else if (norm(r.evidence) === norm(r.summary)) {
        flagIt('high', a.id, `the verifier's evidence is just the claim restated: "${r.summary}"`, 'evidence-restates-claim')
      }
      if (r.verifiedBy === a.id) flagIt('high', a.id, 'signed off its own report', 'self-signed')
      if (r.verifiedBy && !army.agents.some(x => x.id === r.verifiedBy)) {
        flagIt('high', a.id, `verified by "${r.verifiedBy}", who is not in the roster`, 'verifier-not-in-roster')
      }
    }
  }
}

// A staff agent reporting straight past its head breaks the chain.
for (const a of army.agents.filter(x => x.role === 'staff')) {
  for (const r of a.reports || []) {
    if (r.to && r.to !== a.reportsTo) {
      flagIt('warn', a.id, `reported to ${r.to} instead of its head ${a.reportsTo}`, 'report-past-head')
    }
  }
}

// --- tasks ----------------------------------------------------------------

for (const t of army.tasks || []) {
  if (t.state === 'done' && !t.evidence) flagIt('warn', t.owner || '?', `task "${t.title}" is done with no evidence recorded`, 'task-done-no-evidence')
  if (t.owner && !army.agents.some(x => x.id === t.owner)) flagIt('high', t.owner, `task "${t.title}" is owned by an agent not in the roster`, 'task-owner-unknown')
}
const unowned = (army.tasks || []).filter(t => !t.owner)
if (unowned.length) flagIt('warn', '-', `${unowned.length} task(s) have no owner`, 'task-unowned')

// --- things waiting on a human --------------------------------------------

for (const q of approvals.filter(x => x.state === 'open')) {
  const age = mins(q.at)
  flagIt(age >= 20 ? 'high' : 'note', q.agent || '-', `approval open ${age}m: "${q.question}"`, 'approval-open')
}
for (const m of messages.filter(x => x.state === 'open')) {
  const age = mins(m.at)
  if (age < 5) continue
  // Attribute by the actual sender (qa-r2 S5c): only a message from Rafiul is his.
  // The CLI refuses --from rafiul, so his come from the dashboard.
  const word = m.kind || 'question'
  const isOrder = m.kind === 'order'
  const from = m.from == null ? '' : String(m.from).trim()
  if (from.toLowerCase() === 'rafiul') flagIt('warn', m.to, `Rafiul's ${word} unanswered for ${age}m: "${m.question}"`, isOrder ? 'order-unanswered' : 'question-unanswered')
  else if (from) flagIt('warn', m.to, `${from}'s ${word} to ${m.to} unanswered for ${age}m: "${m.question}"`, isOrder ? 'agent-order-unanswered' : 'agent-question-unanswered')
  else flagIt('warn', m.to, `a ${word} with no recorded sender unanswered for ${age}m: "${m.question}"`, isOrder ? 'unattributed-order-unanswered' : 'unattributed-question-unanswered')
}

// --- holds nobody is left to lift (r5-live-b5, ARCHITECTURE-LIVENESS.md B4) ----
// The message carries no minutes, so the feed gets one line per broken hold, not one a tick.
{
  const control = read('control.json', {})
  for (const b of brokenHolds({ army, messages, approvals, control }, null, now)) {
    flagIt('high', b.agent, `${b.state} on ${b.hold.on}, which can no longer happen: ${b.owedBy || 'nobody'} is not alive to do it`, 'broken-hold')
    issues[issues.length - 1].holdKey = holdKey(b.agent, b.hold)
  }
}

// --- row 17: is the dashboard there to answer an approval on ---------------
{
  const down = dashboardDown(read(path.join('supervisor', 'dashboard.json'), null), now)
  if (down && !['done', 'stopped'].includes(army.phase)) flagIt('high', 'dashboard', down, 'dashboard-down')
}

// --- did anyone touch the code on a read-only run -------------------------

const project = projectFlag || army.projectRoot
if (has('--readonly') && project && fs.existsSync(project)) {
  // A working tree can be dirty for months before a run starts — this project had
  // 132 files modified since October. Only a change *since the baseline* is the
  // team's doing, so snapshot once and compare deltas after that.
  try {
    const out = execSync('git status --porcelain', { cwd: project, encoding: 'utf8' }).trim()
    const seen = new Set(out ? out.split('\n').map(l => l.slice(3)) : [])
    const baseFile = path.join(dir, 'readonly-baseline.json')
    if (!fs.existsSync(baseFile)) {
      fs.writeFileSync(baseFile, JSON.stringify({ at: new Date().toISOString(), files: [...seen] }, null, 2))
      notes.push(`read-only baseline taken: ${seen.size} file(s) were already dirty before this check`)
    } else {
      const base = new Set(JSON.parse(fs.readFileSync(baseFile, 'utf8')).files)
      const fresh = [...seen].filter(f => !base.has(f))
      if (fresh.length) {
        flagIt('high', '-', `read-only run, but ${fresh.length} file(s) changed since the baseline: ${fresh.slice(0, 8).join('; ')}`, 'readonly-changed')
      } else {
        notes.push(`read-only held: nothing changed beyond the ${base.size} file(s) already dirty at baseline`)
      }
    }
  } catch {
    notes.push('could not run git status in the project (not a repo?)')
  }
}

// --- are the agents using what they were told to use ----------------------

const skilless = spawned.filter(a => !(a.skills || []).length)
if (skilless.length) {
  flagIt('note', skilless.map(a => a.id).join(', '), 'hired with no skills named — "use the right skill" means none gets loaded', 'no-skills')
}

// --- summary --------------------------------------------------------------

const byState = {}
for (const a of spawned) byState[a.state] = (byState[a.state] || 0) + 1
const reports = army.agents.reduce((n, a) => n + (a.reports || []).length, 0)
// A send-back is a rejection whatever word the head used. Counting only
// 'rejected' is how the ads-audit run read "0 rejected" over real send-backs.
const SENT_BACK = new Set(['rejected', 'changes-requested'])
const accepted = army.agents.reduce((n, a) => n + (a.reports || []).filter(r => r.verdict === 'accepted').length, 0)
const rejected = army.agents.reduce((n, a) => n + (a.reports || []).filter(r => SENT_BACK.has(r.verdict)).length, 0)
const counted = army.agents.flatMap(a => (a.reports || []).map(r => r.findings).filter(Boolean))   // row 5
const findings = (k) => counted.reduce((n, f) => n + (f[k] || 0), 0)
const escalated = approvals.filter(x => x.kind === 'escalation').length

const out = []
out.push(`run        ${runId}`)
out.push(`phase      ${army.phase}   elapsed ${mins(army.createdAt)}m`)
out.push(`agents     ${spawned.length} spawned — ${Object.entries(byState).map(([k, v]) => `${v} ${k}`).join(', ') || 'none active'}`)
out.push(`tasks      ${(army.tasks || []).filter(t => t.state === 'done').length}/${(army.tasks || []).length} done`)
out.push(`reports    ${reports} filed, ${accepted} accepted, ${rejected} rejected${escalated ? `, ${escalated} escalated to Rafiul` : ''}`)
if (counted.length) out.push(`findings   ${findings('confirmed')} confirmed, ${findings('downgraded')} downgraded, ${findings('rejected')} rejected`)
out.push(`events     ${events.length}, last ${events.length ? mins(events[events.length - 1].at) + 'm ago' : 'none'}`)

if (rejected === 0 && accepted >= 3 && !findings('rejected') && !findings('downgraded')) {
  out.push('')
  out.push('note       nothing has been rejected yet. A verifier that accepts everything')
  out.push('           is indistinguishable from no verifier — worth a look.')
}

out.push('')
if (!issues.length) {
  out.push('No problems found.')
} else {
  const order = { high: 0, warn: 1, note: 2 }
  issues.sort((a, b) => order[a.sev] - order[b.sev])
  out.push(`${issues.length} thing(s) to look at:`)
  out.push('')
  for (const i of issues) out.push(`  [${i.sev.padEnd(4)}] ${String(i.who).padEnd(16)} ${i.msg}`)
}
for (const n of notes) out.push(`\n  ok         ${n}`)

return { runId, phase: army.phase, issues, notes, text: out.join('\n') + '\n' }
}

// ------------------------------------------------------------------- the CLI

// Compare real paths: /var and /private/var are the same folder on macOS.
const realOf = (p) => { try { return fs.realpathSync(p) } catch { return path.resolve(p) } }
const isMain = !!process.argv[1] && realOf(process.argv[1]) === realOf(fileURLToPath(import.meta.url))
if (isMain) {
  const argv = process.argv.slice(2)
  const runId = argv.find(a => !a.startsWith('--') && argv[argv.indexOf(a) - 1] !== '--project')
  if (!runId) { process.stderr.write('usage: supervise <runId> [--project <path>] [--readonly] [--json]\n'); process.exit(2) }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(runId) || runId.includes('..')) { process.stderr.write(`bad run id: ${runId}\n`); process.exit(2) }
  const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null }
  let dir
  try { dir = runPath(ROOT, runId) } catch (e) { process.stderr.write(`${e.message}\n`); process.exit(2) }
  if (!fs.existsSync(dir)) { process.stderr.write(`no such run: ${runId}\n`); process.exit(2) }
  const res = analyse(dir, { runId, project: flag('--project'), readonly: argv.includes('--readonly') })
  if (res.error) { process.stderr.write(`${res.error}\n`); process.exit(2) }
  if (argv.includes('--json')) process.stdout.write(`${JSON.stringify({ runId, phase: res.phase, issues: res.issues, notes: res.notes }, null, 2)}\n`)
  else process.stdout.write(res.text)
  process.exit(res.issues.some(i => i.sev === 'high') ? 1 : 0)
}
