#!/usr/bin/env node
// Watch the M15 supervisor tests fail. Each mutant breaks one rule in a copy of
// bin/ (the write guard, the daily cap, the never-propose checks, apply, the
// cross-run read, the hook that starts the loop), then runs test/supervisor.test.js
// against that copy. A mutant that survives is a test guarding nothing: exit 1.
//
//   node test/supervisor-mutants.mjs           all mutants
//   node test/supervisor-mutants.mjs guard     only those whose name contains "guard"
//
// The real bin/ is never modified: each mutant is a full copy in a temp directory.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

if (process.env.NODE_TEST_CONTEXT) {
  console.log('test/supervisor-mutants.mjs is run directly: node test/supervisor-mutants.mjs')
  process.exit(0)
}

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LIB = 'supervisor-lib.mjs'

// Two mutants are left out on purpose, because they are equivalent under any test
// without a race: dropping O_NOFOLLOW (realpath already refuses a leaf link before
// open; O_NOFOLLOW only closes the swap-between-check-and-open window), and dropping
// the lstat skip of a symlinked run folder (the realpath dedupe catches it too).
const MUTANTS = [
  { name: 'guard: removed (any path may be written)', file: LIB, find: 'if (!allowed.some(a => strictlyInside(a, real))) {', replace: 'if (false) {' },
  { name: 'guard: symlinks not resolved', file: LIB, find: 'const real = realish(target)', replace: 'const real = path.resolve(target)' },
  { name: 'guard: prefix match (runs/r1-evil passes)', file: LIB, find: "return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)", replace: 'return p.startsWith(base)' },
  { name: 'guard: run id not checked', file: LIB, find: "if (typeof runId !== 'string' || !RUN_ID.test(runId) || runId.includes('..')) throw refusedWrite(target, `bad run id", replace: "if (false) throw refusedWrite(target, `bad run id" },
  { name: 'cap: off', file: LIB, find: 'if (writtenOn(root, day, all) >= DAILY_CAP) {', replace: 'if (false) {' },
  { name: 'cap: four a day', file: LIB, find: 'export const DAILY_CAP = 3', replace: 'export const DAILY_CAP = 4' },
  { name: 'cap: held one is written anyway', file: LIB, find: "    return { status: 'held', kind, reason }\n", replace: '' },
  { name: 'cap: held released on the same day', file: LIB, find: "if (h.state !== 'held' || h.heldUntil > today) continue", replace: "if (h.state !== 'held') continue" },
  { name: 'cap: held released twice', file: LIB, find: "if (h.state !== 'held' || h.heldUntil > today) continue", replace: 'if (h.heldUntil > today) continue' },
  { name: 'dedupe: same finding proposed every tick', file: LIB, find: "if (all.some(x => x.kind === kind)) return { status: 'duplicate'", replace: "if (false) return { status: 'duplicate'" },
  { name: 'forbid: loosening allowed', file: LIB, find: 'if (was !== undefined && rank(v) < rank(was)) {', replace: 'if (false) {' },
  { name: 'forbid: Refused cell editable', file: LIB, find: "for (const [k, v] of Object.entries(curCells)) if (v === 'refused')", replace: 'for (const [k, v] of Object.entries(curCells)) if (false)' },
  { name: 'forbid: own row editable', file: LIB, find: 'const touchesOwn = (p) => ownRows.find(r => p === r || p.startsWith(`${r}.`))', replace: 'const touchesOwn = () => null' },
  { name: 'forbid: pinned row editable', file: LIB, find: "if (p === 'pinned' || p.startsWith('pinned.')) return", replace: 'if (false) return' },
  { name: 'forbid: gate-naming text allowed', file: LIB, find: '    const hit = gateHit(text)', replace: '    const hit = null' },
  { name: 'forbid: n/a moves allowed', file: LIB, find: "if ((v === 'n/a' || was === 'n/a') && v !== was) return", replace: 'if (false) return' },
  { name: 'forbid: own row only by exact path', file: LIB, find: 'const own = mentionsOwn(t)', replace: 'const own = null' },
  { name: 'guard r2: dangling symlink followed', file: LIB, find: 'if (isLink) throw refusedWrite(p,', replace: 'if (false) throw refusedWrite(p,' },
  { name: 'guard r2: hard links allowed', file: LIB, find: 'if (!st.isFile() || st.nlink > 1) throw', replace: 'if (!st.isFile()) throw' },
  { name: 'cap r2: ledger ignored (delete frees a slot)', file: LIB, find: 'return Math.max(fromLedger, files.filter(x => x.day === day).length)', replace: 'return files.filter(x => x.day === day).length' },
  { name: 'cap r2: held queue per run, not shared', file: LIB, find: "const heldPath = (root) => path.join(proposalsDir(root), 'held.ndjson')", replace: "const heldPath = (root, runId = 'r1') => path.join(root, 'runs', 'r2', 'supervisor', 'held.ndjson')" },
  { name: 'repeats r2: copied run counted', file: LIB, find: 'if (seenReal.has(real) || seenIds.has(id)) continue', replace: 'if (seenReal.has(real)) continue' },
  { name: 'proposals r2: a folder named .md breaks every proposal', file: LIB, find: " && fs.lstatSync(path.join(proposalsDir(root), f)).isFile()).map(f => {", replace: ').map(f => {' },
  { name: 'forbid: refused proposal still written', file: LIB, find: "    return { status: 'refused', kind, reason: `refused: ${why}` }\n", replace: '' },
  { name: 'apply: applies', file: LIB, find: 'export function applyProposal({ id } = {}) {', replace: 'export function applyProposal({ id } = {}) { return { applied: id }' },
  { name: 'repeats: one run is a repeat', file: LIB, find: '.filter(([, runs]) => runs.size >= 2)', replace: '.filter(([, runs]) => runs.size >= 1)' },
  { name: 'repeats: counts issues, not runs', file: LIB, find: 'if (!runs.has(runId)) runs.set(runId, {', replace: 'runs.set(`${runId}#${runs.size}`, {' },
  // ---- round 1 send-back (th-sys)
  { name: 'r1 guard: widened back to the whole run folder', file: LIB, find: "const allowed = [path.join(base, 'docs', 'proposals'), path.join(base, 'runs', runId, 'supervisor')]", replace: "const allowed = [path.join(base, 'docs', 'proposals'), path.join(base, 'runs', runId)]" },
  { name: 'r1 guard: feed may be rewritten', file: LIB, find: 'if (append && real === feed) return real', replace: 'if (real === feed) return real' },
  { name: 'r1 ask: not filed', file: LIB, find: 'try { askId = (fileAsk || cliAsk)({ root, runId, agentId, id, proposal, file: path', replace: 'try { askId = null && (fileAsk || cliAsk)({ root, runId, agentId, id, proposal, file: path' },
  { name: 'r1 ask: not risk high', file: LIB, find: "'--options', 'Hold for Rafiul|Approve|Reject', '--risk', 'high'],", replace: "'--options', 'Approve|Hold for Rafiul|Reject']," },
  { name: 'r1 ledger: no backfill', file: LIB, find: '  backfillLedger(root, runId, at)\n  const all', replace: '  const all' },
  { name: 'r1 roster: supervisor never hired', file: LIB, find: 'const roster = ensureSupervisorAgent(root, runId)', replace: 'const roster = null' },
  { name: 'r1 roster: reports to the commander', file: LIB, find: "const head = (army.agents.find(a => a.role === 'manager') || ", replace: 'const head = (' },
  { name: 'r1 T15.7: supervisor may rule on its own fix', file: LIB, find: "if (cmd === 'verdict' && isSup(a.by)) {", replace: 'if (false) {' },
  { name: 'r1 T15.7: supervisor may close its own fix', file: LIB, find: "if (cmd === 'task' && a.state === 'done' && (isSup(a.by) || isSup(a.agent))) {", replace: 'if (false) {' },
  { name: 'r1 T15.7: --agent supervisor not checked', file: LIB, find: '(isSup(a.by) || isSup(a.agent))', replace: '(isSup(a.by))' },
  { name: 'r1 T15.7: refusal block ignored in army.mjs', file: 'army.mjs', find: '  if (why) die(why)\n}\n// ---- end M15 supervisor refusal', replace: '  void why\n}\n// ---- end M15 supervisor refusal' },
  { name: 'r1 T15.7: task link not stored', file: 'army.mjs', find: 'if (linkTaskProposal(army, parsed.id, parsed.proposal)) saveArmy(parsed.run, army)', replace: 'void 0' },
  { name: 'r1 T15.7: link to a missing proposal accepted', file: LIB, find: "if (a.proposal === true || !/^\\d{4}-\\d{2}-\\d{2}-\\d+$/.test(id) || !fs.existsSync(", replace: 'if (false && !fs.existsSync(' },
  { name: 'r1 digest: rejected proposals not listed', file: LIB, find: ".filter(x => x.s.state === 'rejected')", replace: '.filter(() => false)' },
  { name: 'r1 digest: today counted as before today', file: LIB, find: '.filter(w => w.day < day)', replace: '.filter(w => w.day <= day)' },
  { name: 'r1 body: no MISTAKES entry', file: LIB, find: "'## MISTAKES.md entry, appended by the agent that builds it',", replace: "''," },
  { name: 'r1 ask: no late ask for a proposal without one', file: LIB, find: "for (const w of readLines(ledgerPath(root)).filter(x => x.type !== 'ask' && !asked.has(x.id))) {", replace: 'for (const w of []) {' },
  { name: 'r1 ask: late ask filed every tick', file: LIB, find: "if (askId) { appendGuarded(root, runId, ledgerPath(root), `${JSON.stringify({ type: 'ask', at, id: w.id, askId, runId, late: true })}\\n`); asked.add(w.id) }", replace: 'void askId' },
  // ---- round 2 send-back
  { name: 'r2 reload: loop never checks its code', file: 'supervisor-loop.mjs', find: 'if (codeSignature() !== SIGNATURE) {', replace: 'if (false) {' },
  { name: 'r2 reload: no fresh loop after restart', file: 'supervisor-loop.mjs', find: 'try { spawnLoop(ROOT, runId, process.pid) } catch', replace: 'try { void 0 } catch' },
  { name: 'r2 reload: stale loops not swept', file: LIB, find: 'if (pidAlive(pid) && loopIsStale(root, id)) spawnLoop(root, id, pid)', replace: 'void pid' },
  { name: 'r2 reload: sweep starts loops for idle runs', file: LIB, find: "if (!army || ['done', 'stopped'].includes(army.phase)) continue\n      const pid", replace: "if (!army) continue\n      if (!pidAlive(loopPid(root, id))) spawnLoop(root, id)\n      const pid" },
  { name: 'r2 reload: takeover refused by the new loop', file: 'supervisor-loop.mjs', find: '&& other !== takeover) process.exit(0)', replace: ') process.exit(0)' },
  { name: 'r2 hire: attributed to rafiul', file: LIB, find: "'--skills', 'doubt-driven-development,security-and-hardening', '--over-ceiling',", replace: "'--skills', 'doubt-driven-development,security-and-hardening', '--assigned-by', 'rafiul', '--over-ceiling'," },
  { name: 'r2 hire: forged attribution never corrected', file: LIB, find: "if (existing && existing.assignedBy !== 'rafiul' && existing.name === SUPERVISOR_NAME) return 'present'", replace: "if (existing && existing.name === SUPERVISOR_NAME) return 'present'" },
  { name: 'r2 hire: over-ceiling silent', file: LIB, find: '  if (over) {\n    appendGuarded(', replace: '  if (false) {\n    appendGuarded(' },
  { name: 'r2 case: supervisor check case-sensitive', file: LIB, find: "const isSup = (x) => typeof x === 'string' && x.trim().toLowerCase() === SUPERVISOR_ID", replace: 'const isSup = (x) => x === SUPERVISOR_ID' },
  { name: 'qa S6b: signature by mtime and size', file: LIB, find: "return `${f}:${createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex')}`", replace: 'const st = fs.statSync(path.join(dir, f)); return `${f}:${st.mtimeMs}:${st.size}`' },
  // ---- r2-qafix-super (qa-r2 findings)
  { name: 'qa S5: observations not fenced', file: LIB, find: '    ...fenced(p.saw),', replace: '    String(p.saw || \'\'),' },
  { name: 'qa S5: rendered file not checked', file: LIB, find: '      const bad = renderedOk(body)', replace: '      const bad = null' },
  { name: 'qa S5: only the change is filtered', file: LIB, find: "for (const [field, text] of [['kind', proposal.kind], ['change', proposal.change], ['proof', proposal.proof], ...(proposal.targets || []).map(t => ['targets', t])]) {", replace: "for (const [field, text] of [['change', proposal.change]]) {" },
  { name: 'qa S3: no folding', file: LIB, find: "  t = [...t].map(ch => CONFUSABLE[ch] || ch).join('')", replace: '' },
  { name: 'qa S3: unreadable text allowed', file: LIB, find: "  if (f.unreadable) return 'characters the filter cannot read'", replace: '' },
  { name: 'qa S3: phrases not checked', file: LIB, find: '  const a = f.spaced.match(GATE_WORDS) || f.spaced.match(GATE_PHRASES)', replace: '  const a = f.spaced.match(GATE_WORDS)' },
  { name: 'qa S3: squashed forms not checked', file: LIB, find: '  const b = SQUASHED.find(w => f.squashed.includes(w))', replace: '  const b = null' },
  { name: 'qa S5c: every order is Rafiul\'s', file: 'supervise.mjs', find: "if (from.toLowerCase() === 'rafiul') flagIt(", replace: 'if (true) flagIt(' },
  { name: 'qa S5c: correction rewrites the file', file: LIB, find: "  appendGuarded(root, runId, file, ['', `## Correction, ${day}`", replace: "  writeGuarded(root, runId, file, ['', `## Correction, ${day}`" },
  { name: 'qa S5c: digest omits corrections', file: LIB, find: '  for (const c of corrections) out.push(', replace: '  for (const c of []) out.push(' },
  { name: 'qa S4e: day in the process TZ', file: LIB, find: "const DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: DAY_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })", replace: "const DAY_FMT = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' })" },
  { name: 'qa S4f: kind not normalised', file: LIB, find: "export const normKind = (k) => String(k == null ? '' : k).normalize('NFKC').trim().replace(/\\s+/g, ' ').toLowerCase()", replace: "export const normKind = (k) => String(k == null ? '' : k)" },
  { name: 'qa S7b: anyone may hire supervisor', file: LIB, find: "if (cmd === 'hire' && isSup(a.id) && process.env.ARMY_SUPERVISOR_SELF !== '1') {", replace: 'if (false) {' },
  { name: 'qa S7b: hire not checked in army.mjs', file: 'army.mjs', find: "if (parsed.run && ['verdict', 'task', 'hire'].includes(cmd)) {", replace: "if (parsed.run && ['verdict', 'task'].includes(cmd)) {" },
  { name: 'qa S7b: acts as an impostor', file: LIB, find: "if (existing && (existing.role !== 'qa' || existing.department !== 'operations' || (existing.reportsTo || null) !== (head || null))) {", replace: 'if (false) {' },
  { name: 'r2 name: auto-hire shows as plain Supervisor', file: LIB, find: "export const SUPERVISOR_NAME = 'Supervisor (watcher)'", replace: "export const SUPERVISOR_NAME = 'Supervisor'" },
  { name: 'r2 name: old plain name not corrected', file: LIB, find: "existing.assignedBy !== 'rafiul' && existing.name === SUPERVISOR_NAME) return 'present'", replace: "existing.assignedBy !== 'rafiul') return 'present'" },
  { name: 'hook: removed from army.mjs', file: 'army.mjs', find: "(await import('./supervisor-lib.mjs')).ensureLoop(ROOT, parsed.run)", replace: 'void 0' },
  { name: 'hook: starts on any phase', file: LIB, find: "if (army && army.phase === 'running' && !pidAlive(loopPid(root, runId))) started", replace: 'if (army && !pidAlive(loopPid(root, runId))) started' },
  { name: 'loop: does not stop at done', file: 'supervisor-loop.mjs', find: 'if (STOP_PHASES.has(p)) stop(', replace: 'if (false) stop(' },
  { name: 'loop: fires once only', file: 'supervisor-loop.mjs', find: 'setInterval(once, INTERVAL)', replace: 'void INTERVAL' },
]

const only = process.argv[2]
const list = MUTANTS.filter(x => !only || x.name.includes(only))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'army-sup-mutants-'))
let survived = 0
let stale = 0
for (const m of list) {
  const body = fs.readFileSync(path.join(REPO, 'bin', m.file), 'utf8')
  const n = body.split(m.find).length - 1
  if (n !== 1) { stale++; console.log(`STALE     ${m.name}  (source line found ${n} times)`); continue }
  const bin = fs.mkdtempSync(path.join(tmp, 'bin-'))
  for (const f of fs.readdirSync(path.join(REPO, 'bin'))) fs.copyFileSync(path.join(REPO, 'bin', f), path.join(bin, f))
  fs.writeFileSync(path.join(bin, m.file), body.replace(m.find, m.replace))
  const env = { ...process.env, ARMY_SUPERVISOR_BIN: bin }
  delete env.NODE_TEST_CONTEXT
  // The loop tests run bin/ through the sandbox in helpers.mjs, which copies the
  // real bin/ and then ARMY_CLI over army.mjs. For a mutant in another file the
  // sandbox needs the whole mutated bin/, so point ARMY_SUPERVISOR_SANDBOX_BIN at it.
  env.ARMY_CLI = path.join(bin, 'army.mjs')
  env.ARMY_SUPERVISOR_SANDBOX_BIN = bin
  const r = spawnSync(process.execPath, ['--test', path.join(REPO, 'test', 'supervisor.test.js')], { encoding: 'utf8', env })
  const failed = (r.stdout.match(/^✖ (?!failing tests:).*$/gm) || []).filter((l, i, a) => a.indexOf(l) === i)
  if (r.status === 0) { survived++; console.log(`SURVIVED  ${m.name}`) } else {
    console.log(`killed    ${m.name}`)
    for (const l of failed) console.log(`            ${l.replace(/ \([\d.]+ms\)$/, '')}`)
  }
}
fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${list.length} mutants: ${survived} survived, ${stale} stale`)
process.exit(survived || stale ? 1 : 0)
