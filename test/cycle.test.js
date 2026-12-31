// a-cycle (docs/AUDIT-2026-12-30.md Wave 3, C1 and C2): `army cycle --run <id>` prints, per
// agent, how often its work came back and how long the rework took. The audit needed a
// one-off script for those numbers. A time nobody recorded prints as unknown: never 0, and
// never an estimate shown as a measurement.
//
// Run: node --test test/cycle.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

let sb
let realBefore
before(() => { realBefore = realTreeSnapshot(); sb = sandbox() })
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const T0 = Date.parse('2026-12-29T10:00:00.000Z')
const min = (m) => new Date(T0 + m * 60000).toISOString()
const rep = (id, at, verdict, extra = {}) => ({ id, at: min(at), to: 'th-test', summary: 's', evidence: 'e', verdict, round: 0, ...extra })

// A run whose record is written by hand, so every minute in it is known.
function recorded(byAgent, { handoffs = [], phase } = {}) {
  const runId = sb.newRun()
  const file = path.join(sb.root, 'runs', runId, 'army.json')
  const army = JSON.parse(fs.readFileSync(file, 'utf8'))
  for (const [id, reports] of Object.entries(byAgent)) {
    const a = army.agents.find(x => x.id === id)
    if (reports === undefined) delete a.reports; else a.reports = reports
  }
  army.handoffs = handoffs
  if (phase) army.phase = phase
  fs.writeFileSync(file, JSON.stringify(army, null, 2))
  return runId
}
const cycle = (runId) => {
  const r = sb.run('cycle', '--run', runId)
  assert.equal(r.code, 0, r.err)
  return r.out
}
// The cells of one row: agent, filed, ruled, sent back, rate, rounds, rework.
const row = (out, who) => {
  const line = out.split('\n').find(l => l.trim().startsWith(`${who} `))
  assert.ok(line, `no row for ${who} in:\n${out}`)
  return line.trim().split(/\s{2,}/)
}

test('cycle: rounds, send-back rate and rework minutes per agent, and a total', () => {
  const runId = recorded({
    'staff-a': [
      rep('r1', 0, 'changes-requested', { round: 1, verdictAt: min(5) }),
      rep('r2', 25, 'changes-requested', { round: 2, verdictAt: min(30) }),
      rep('r3', 40.5, 'accepted', { round: 2, verdictAt: min(45) }),
      rep('r4', 50, 'accepted', { verdictAt: min(55) }),
    ],
    'th-test': [rep('h1', 60, 'accepted', { to: 'mgr', verdictAt: min(61) })],
  })
  const out = cycle(runId)
  assert.deepEqual(row(out, 'staff-a'), ['staff-a', '4', '4', '2', '50.0%', '2', '30.5 min'])
  assert.deepEqual(row(out, 'th-test'), ['th-test', '1', '1', '0', '0.0%', '0', 'none'])
  assert.deepEqual(row(out, 'total'), ['total', '5', '5', '2', '40.0%', '2', '30.5 min'])
})

test('cycle: superseded and unruled reports are filed but not ruled, so they do not dilute the rate', () => {
  const runId = recorded({ 'staff-a': [
    rep('r1', 0, 'superseded', { supersededAt: min(1) }),
    rep('r2', 1, 'rejected', { round: 1, verdictAt: min(3) }),
    rep('r3', 10, 'submitted', { round: 1 }),
  ] })
  const out = cycle(runId)
  assert.deepEqual(row(out, 'staff-a'), ['staff-a', '3', '1', '1', '100.0%', '1', '7.0 min'])
  assert.match(out, /1 superseded, 1 awaiting a ruling/)
})

test('cycle: rework runs to the next report to the same head, not to another head', () => {
  const runId = recorded({ 'staff-a': [
    rep('r1', 0, 'changes-requested', { round: 1, verdictAt: min(5) }),
    rep('x1', 7, 'accepted', { to: 'th-other', verdictAt: min(8) }),
    rep('r2', 25, 'accepted', { round: 1, verdictAt: min(30) }),
  ] })
  assert.equal(row(cycle(runId), 'staff-a').at(-1), '20.0 min')
})

test('cycle: a run from before verdictAt is timed from its handoff log, and says so', () => {
  const runId = recorded({ 'staff-a': [
    rep('r1', 0, 'changes-requested', { round: 1 }),
    rep('r2', 25, 'accepted', { round: 1 }),
  ] }, { handoffs: [
    { at: min(5), tag: 'REQUEST_CHANGES', from: 'th-test', to: 'staff-a', round: 1, report: 'r1' },
    { at: min(30), tag: 'APPROVED', from: 'th-test', to: 'staff-a', round: 1, report: 'r2' },
  ] })
  const out = cycle(runId)
  assert.equal(row(out, 'staff-a').at(-1), '20.0 min')
  assert.match(out, /0 from the report, 2 from the handoff log, 0 unknown/)
})

test('cycle: a ruling nobody timed prints unknown, never 0 and never a guess', () => {
  const runId = recorded({ 'staff-a': [
    rep('r1', 0, 'changes-requested', { round: 1 }),
    rep('r2', 25, 'accepted', { round: 1 }),
  ] }, { handoffs: [
    // The oldest runs logged a ruling with no report id. Which report it was is a guess.
    { at: min(5), tag: 'REQUEST_CHANGES', from: 'th-test', to: 'staff-a', round: 1 },
  ] })
  const out = cycle(runId)
  assert.deepEqual(row(out, 'staff-a'), ['staff-a', '2', '2', '1', '50.0%', '1', 'unknown'])
  assert.equal(row(out, 'total').at(-1), 'unknown')
  assert.match(out, /0 from the report, 0 from the handoff log, 2 unknown/)
})

test('cycle: only the ruling entry of the same verdict times a report, whatever else the log says about it', () => {
  const back = { at: min(5), tag: 'REQUEST_CHANGES', from: 'th-test', to: 'staff-a', round: 1, report: 'r1' }
  const reports = { 'staff-a': [rep('r1', 0, 'rejected', { round: 1 }), rep('r2', 25, 'accepted', { round: 1 })] }
  const noise = [
    { at: min(1), tag: 'READY_FOR_REVIEW', from: 'staff-a', to: 'th-test', round: 0, report: 'r1' },
    { at: min(2), tag: 'APPROVED', from: 'th-test', to: 'staff-a', round: 0, report: 'r1' },
    { at: min(3), tag: 'REQUEST_CHANGES', from: 'th-test', to: 'staff-a', round: 1, report: 'r2' },
  ]
  const out = cycle(recorded(reports, { handoffs: [...noise, back] }))
  assert.equal(row(out, 'staff-a').at(-1), '20.0 min')
  assert.match(out, /0 from the report, 1 from the handoff log, 1 unknown/)
  // The noise alone times nothing.
  const none = cycle(recorded(reports, { handoffs: noise }))
  assert.equal(row(none, 'staff-a').at(-1), 'unknown')
  assert.match(none, /0 from the handoff log, 2 unknown/)
})

test('cycle: two ruling entries for one report disagree, so its time is unknown', () => {
  const back = (m) => ({ at: min(m), tag: 'REQUEST_CHANGES', from: 'th-test', to: 'staff-a', round: 1, report: 'r1' })
  const out = cycle(recorded({ 'staff-a': [rep('r1', 0, 'changes-requested', { round: 1 }), rep('r2', 25, 'submitted', { round: 1 })] }, { handoffs: [back(5), back(9)] }))
  assert.equal(row(out, 'staff-a').at(-1), 'unknown')
  assert.match(out, /0 from the handoff log, 1 unknown/)
})

test('cycle: a report with no id is never paired with a ruling entry that names no report', () => {
  const out = cycle(recorded({ 'staff-a': [rep(undefined, 0, 'changes-requested', { round: 1 }), rep('r2', 25, 'submitted', { round: 1 })] }, { handoffs: [
    { at: min(5), tag: 'REQUEST_CHANGES', from: 'th-test', to: 'staff-a', round: 1 },
  ] }))
  assert.equal(row(out, 'staff-a').at(-1), 'unknown')
})

test('cycle: the report\'s own time wins over the log, and a damaged one falls back to the log', () => {
  const back = (at) => [{ at, tag: 'REQUEST_CHANGES', from: 'th-test', to: 'staff-a', round: 1, report: 'r1' }]
  const reports = (verdictAt) => ({ 'staff-a': [rep('r1', 0, 'changes-requested', { round: 1, verdictAt }), rep('r2', 25, 'submitted', { round: 1 })] })
  const own = cycle(recorded(reports(min(10)), { handoffs: back(min(5)) }))
  assert.equal(row(own, 'staff-a').at(-1), '15.0 min')
  assert.match(own, /1 from the report, 0 from the handoff log, 0 unknown/)
  assert.equal(row(cycle(recorded(reports('yesterday'), { handoffs: back(min(5)) })), 'staff-a').at(-1), '20.0 min')
  const damaged = cycle(recorded(reports(undefined), { handoffs: back('yesterday') }))
  assert.equal(row(damaged, 'staff-a').at(-1), 'unknown')
  assert.match(damaged, /0 from the handoff log, 1 unknown/)
})

test('cycle: a part-known sum says how many send-backs it leaves out', () => {
  const runId = recorded({ 'staff-a': [
    rep('r1', 0, 'changes-requested', { round: 1 }),
    rep('r2', 25, 'changes-requested', { round: 2, verdictAt: min(30) }),
    rep('r3', 42, 'accepted', { round: 2, verdictAt: min(45) }),
  ] })
  const out = cycle(runId)
  assert.equal(row(out, 'staff-a').at(-1), '12.0 min + 1 unknown')
  assert.equal(row(out, 'total').at(-1), '12.0 min + 1 unknown')
})

test('cycle: work sent back and not resubmitted is still out, not zero minutes', () => {
  const runId = recorded({ 'staff-a': [rep('r1', 0, 'changes-requested', { round: 1, verdictAt: min(5) })] })
  assert.equal(row(cycle(runId), 'staff-a').at(-1), '1 still out')
})

test('cycle: a damaged or backwards time is unknown, and a tiny one is not shown as 0', () => {
  const runId = recorded({
    'staff-a': [rep('r1', 0, 'changes-requested', { round: 1, verdictAt: 'yesterday' }), rep('r2', 9, 'changes-requested', { round: 2, verdictAt: min(20) }), rep('r3', 10, 'accepted', { round: 2, verdictAt: min(21) })],
    'th-test': [rep('h1', 0, 'rejected', { round: 1, verdictAt: min(1) }), rep('h2', 1.01, 'accepted', { round: 1, verdictAt: min(2) })],
  })
  const out = cycle(runId)
  assert.equal(row(out, 'staff-a').at(-1), 'unknown')
  assert.equal(row(out, 'th-test').at(-1), '<0.1 min')
})

test('cycle: a run with no reports, or a record with no reports list, still exits 0', () => {
  const out = cycle(recorded({ 'staff-a': undefined }))
  assert.match(out, /No reports/)
  const bare = sb.run('run:new', '--name', 'bare', '--root', sb.root, '--mode', 'existing').out.trim()
  assert.match(cycle(bare), /No reports/)
})

test('cycle: works end to end on reports and verdicts the CLI itself recorded', () => {
  const runId = sb.newRun()
  const file = () => sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'did the work', '--evidence', 'node --test -> 3 pass')
  assert.equal(file().code, 0)
  assert.equal(sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'changes-requested', '--by', 'th-test', '--reason', 'one test is missing').code, 0)
  assert.equal(file().code, 0)
  const out = cycle(runId)
  assert.deepEqual(row(out, 'staff-a').slice(0, 6), ['staff-a', '2', '1', '1', '100.0%', '1'])
  assert.match(row(out, 'staff-a').at(-1), /^(<0\.1|\d+\.\d) min$/)
  assert.match(out, /1 from the report, 0 from the handoff log, 0 unknown/)
})

test('cycle: is read-only, even on a live run, and starts no supervisor loop', () => {
  const runId = recorded({ 'staff-a': [rep('r1', 0, 'accepted', { verdictAt: min(5) })] }, { phase: 'running' })
  const dir = path.join(sb.root, 'runs')
  const snap = () => fs.readdirSync(dir, { recursive: true }).sort().map(f => {
    const p = path.join(dir, f); const s = fs.statSync(p)
    return s.isFile() ? [f, s.mtimeMs, fs.readFileSync(p, 'utf8')] : [f]
  })
  const outer = process.env.ARMY_SUPERVISOR
  delete process.env.ARMY_SUPERVISOR   // with it off the loop never starts and this would prove nothing
  try {
    const was = snap()
    cycle(runId)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600)   // a loop writes its pid file within this
    assert.deepEqual(snap(), was)
  } finally { if (outer !== undefined) process.env.ARMY_SUPERVISOR = outer }
})

test('cycle: refuses a missing run by name', () => {
  assert.match(sb.run('cycle').err, /--run <runId> is required/)
  assert.notEqual(sb.run('cycle', '--run', 'no-such-run').code, 0)
})

test('help documents cycle and what each number means, and checkpoint and resume', () => {
  const out = sb.run('help').out
  assert.match(out, /^ {2}cycle --run <id>/m)
  const body = out.slice(out.indexOf('  cycle --run'))
  for (const word of ['filed', 'ruled', 'sent back', 'rate', 'rounds', 'rework', 'unknown', 'still out']) assert.ok(body.includes(word), `help does not define ${word}`)
  assert.match(out, /^ {2}checkpoint --run <id> --agent <id>/m)
  assert.match(out, /^ {2}resume --run <id> --agent <id>/m)
})
