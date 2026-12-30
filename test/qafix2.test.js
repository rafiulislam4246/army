// r2-qafix-cli2 — owner staff-mcp.
//   (1) `army log` with no --run crashed with a TypeError at appendEvent instead of
//       refusing, and `log --run <no such run>` created the run folder. Every command
//       that needs a run refuses cleanly with "--run <runId> is required".
//   (2) qa-r2 M5b: one write path's text is capped at 4 KB with a marker. log --msg was
//       capped in r2-qafix-cli; qa's first row also named status --task and --note.
//
// Run: node --test test/qafix2.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

let sb
let runId
let realBefore
before(() => {
  realBefore = realTreeSnapshot()
  sb = sandbox()
  runId = sb.newRun()
})
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

// Every command that works on one run, with enough other flags that --run is the only
// thing missing.
const NEEDS_RUN = [
  ['log', '--agent', 'staff-a', '--msg', 'x'],
  ['phase', 'running'],
  ['plan', '--file', 'x.json'],
  ['hire', '--id', 'x', '--role', 'staff'],
  ['model', '--agent', 'staff-a', '--model', 'opus'],
  ['status', '--agent', 'staff-a', '--state', 'working'],
  ['task', '--id', 't1', '--state', 'doing'],
  ['report', '--agent', 'staff-a', '--summary', 's'],
  ['verdict', '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test'],
  ['ask', '--agent', 'staff-a', '--question', 'q'],
  ['ask:wait', '--id', 'x', '--timeout', '1'],
  ['checkpoint', '--agent', 'staff-a', '--next', 'x'],
  ['resume', '--agent', 'staff-a'],
  ['answer', '--id', 'x', '--by', 'th-test', '--answer', 'a'],
  ['msg', '--from', 'th-test', '--to', 'staff-a', '--question', 'q'],
  ['inbox', '--agent', 'staff-a'],
  ['reply', '--agent', 'staff-a', '--id', 'x', '--answer', 'a'],
  ['control', '--paused', 'true'],
  ['ceiling', '--set', 'read-only'],
  ['gate'],
  ['state'],
  ['cost', '--agent', 'staff-a', '--tokens', '1', '--source', 's', '--by', 'th-test'],
  ['done'],
]

for (const argv of NEEDS_RUN) {
  test(`${argv[0]} with no --run refuses cleanly: "--run <runId> is required", no stack trace`, () => {
    const r = sb.run(...argv)
    assert.notEqual(r.code, 0, `${argv[0]} with no --run exited 0`)
    assert.match(r.err, /^army: --run <runId> is required/m)
    assert.doesNotMatch(r.err, /TypeError|at .*\.mjs:\d+|node:internal|node:path/, `${argv[0]} crashed:\n${r.err}`)
  })
}

test('log --run <no such run> is refused and creates no run folder', () => {
  const r = sb.run('log', '--run', 'no-such-run-x', '--agent', 'a', '--msg', 'x')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /no such run: no-such-run-x/)
  assert.ok(!fs.existsSync(path.join(sb.root, 'runs', 'no-such-run-x')), 'log created a run folder for a run that does not exist')
})

test('log on a real run still works', () => {
  const r = sb.run('log', '--run', runId, '--agent', 'staff-a', '--msg', 'still logs')
  assert.equal(r.code, 0, r.err)
  assert.equal(sb.events(runId).at(-1).msg, 'still logs')
})

// ---------------------------------------------------------------- M5b

const MARK = (n) => new RegExp(`\\[TRUNCATED: ${n} more characters were sent and not stored\\]$`)

test('M5b qa recheck shape: a 200 KB log line is stored at 4 KB plus the marker', () => {
  const r = sb.run('log', '--run', runId, '--agent', 'staff-a', '--msg', 'L'.repeat(204800))
  assert.equal(r.code, 0, r.err)
  const e = sb.events(runId).at(-1)
  assert.equal(e.msg.length, 4096 + ' [TRUNCATED: 200704 more characters were sent and not stored]'.length)
  assert.match(e.msg, MARK(200704))
})

test('M5b status --task and --note are capped at 4 KB with the marker, in army.json and in the feed', () => {
  const big = 'T'.repeat(10000)
  const r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'blocked', '--until', '30', '--task', big, '--note', 'N'.repeat(5000))   // r5-guard-hold: a hold carries an expiry or a ref
  assert.equal(r.code, 0, r.err)
  const a = sb.readRun(runId, 'army.json').agents.find(x => x.id === 'staff-a')
  assert.ok(a.task.startsWith('T'.repeat(4096)))
  assert.match(a.task, MARK(5904))
  assert.match(a.note, MARK(904))
  const e = sb.events(runId).at(-1)
  assert.ok(e.msg.length < 4096 + 200, `feed line ${e.msg.length} characters`)
})

test('M5b text at or under 4 KB is stored whole, unmarked', () => {
  const exact = 'e'.repeat(4096)
  assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-a', '--task', exact).code, 0)
  assert.equal(sb.readRun(runId, 'army.json').agents.find(x => x.id === 'staff-a').task, exact)
  assert.equal(sb.run('log', '--run', runId, '--agent', 'staff-a', '--msg', exact).code, 0)
  assert.equal(sb.events(runId).at(-1).msg, exact)
})

// th-sys reruns with 100 KB on each write path. Each row: the command, and where the
// stored text is read back.
const HUGE = 'Q'.repeat(100 * 1024)
const cut = 100 * 1024 - 4096
const stored = {
  agent: (id) => sb.readRun(runId, 'army.json').agents.find(x => x.id === id),
  task: (id) => sb.readRun(runId, 'army.json').tasks.find(x => x.id === id),
}

test('M5b task --title and --evidence are capped at 4 KB with the marker', () => {
  const r = sb.run('task', '--run', runId, '--id', 't-big', '--title', HUGE, '--owner', 'staff-a', '--by', 'th-test', '--state', 'review', '--evidence', HUGE)
  assert.equal(r.code, 0, r.err)
  const t = stored.task('t-big')
  assert.match(t.title, MARK(cut))
  assert.match(t.evidence, MARK(cut))
  assert.ok(sb.events(runId).at(-1).msg.length < 4096 + 300, 'the feed line carries the uncapped title')
})

test('M5b report --summary and --evidence are capped, in the report and in the handoff', () => {
  const r = sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', HUGE, '--evidence', HUGE)
  assert.equal(r.code, 0, r.err)
  const army = sb.readRun(runId, 'army.json')
  const rep = army.agents.find(x => x.id === 'staff-a').reports.at(-1)
  assert.match(rep.summary, MARK(cut))
  assert.match(rep.evidence, MARK(cut))
  assert.match(rep.claimEvidence, MARK(cut))
  const h = army.handoffs.at(-1)
  assert.ok(String(h.summary).length <= 4096 + 80 && String(h.evidence).length <= 4096 + 80, 'the handoff stores the uncapped text')
  assert.ok(sb.events(runId).at(-1).msg.length < 4096 + 300)
})

test('M5b verdict --evidence and --reason are capped', () => {
  const r = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'changes-requested', '--by', 'th-test', '--reason', HUGE)
  assert.equal(r.code, 0, r.err)
  const rep = stored.agent('staff-a').reports.at(-1)
  assert.match(rep.reason, MARK(cut))
})

test('M5b ask --question and --detail are capped in approvals.json', () => {
  const r = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', HUGE, '--detail', HUGE)
  assert.equal(r.code, 0, r.err)
  const it = sb.readRun(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
  assert.match(it.question, MARK(cut))
  assert.match(it.detail, MARK(cut))
  assert.ok(sb.events(runId).at(-1).msg.length < 4096 + 300)
})

test('M5b a risky word past the cap is still judged, and a cut ask is never auto-answered later', () => {
  const q = `Rerun the tests? ${'x'.repeat(5000)} then deploy to vercel`
  const r = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', q, '--options', 'Approve|Hold')
  assert.equal(r.code, 0, r.err)
  const id = r.out.trim()
  const it = sb.readRun(runId, 'approvals.json').items.find(x => x.id === id)
  assert.equal(it.risky, true)
  assert.doesNotMatch(it.question, /vercel/, 'precondition: the risky words are past the cap')
  // Autopilot on, then ask:wait re-judges from the stored (cut) words.
  fs.writeFileSync(path.join(sb.root, 'runs', runId, 'control.json'), JSON.stringify({ autopilot: true, paused: false, stopRequested: false }))
  try {
    const w = sb.run('ask:wait', '--run', runId, '--id', id, '--timeout', '1')
    assert.equal(w.out.trim(), 'TIMEOUT', `a cut ask was answered: ${w.out}`)
  } finally {
    fs.writeFileSync(path.join(sb.root, 'runs', runId, 'control.json'), JSON.stringify({ autopilot: false, paused: false, stopRequested: false }))
  }
})

test('M5b checkpoint --done/--doing/--next/--stuck/--learned are capped', () => {
  const r = sb.run('checkpoint', '--run', runId, '--agent', 'staff-a', '--done', HUGE, '--doing', HUGE, '--next', HUGE, '--stuck', HUGE, '--learned', HUGE)
  assert.equal(r.code, 0, r.err)
  const cp = JSON.parse(fs.readFileSync(path.join(sb.root, 'runs', runId, 'checkpoints', 'staff-a.json'), 'utf8')).latest
  for (const k of ['done', 'doing', 'next', 'stuck', 'learned']) assert.match(cp[k], MARK(cut), k)
})

test('M5b msg --question and reply --answer are capped in messages.json', () => {
  const m = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', HUGE)
  assert.equal(m.code, 0, m.err)
  const id = m.out.trim()
  const r = sb.run('reply', '--run', runId, '--agent', 'staff-a', '--id', id, '--answer', HUGE)
  assert.equal(r.code, 0, r.err)
  const it = sb.readRun(runId, 'messages.json').items.find(x => x.id === id)
  assert.match(it.question, MARK(cut))
  assert.match(it.answer, MARK(cut))
  assert.ok(sb.events(runId).at(-1).msg.length < 4096 + 300)
})

test('M5b status 100 KB --task and --note (th-sys rerun shape)', () => {
  const r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--task', HUGE, '--note', HUGE)
  assert.equal(r.code, 0, r.err)
  const a = stored.agent('staff-a')
  assert.match(a.task, MARK(cut))
  assert.match(a.note, MARK(cut))
})

test('M5b a head pasting the staff agent\'s full (over-cap) evidence is still refused as transcribed', () => {
  const ev = `node --test -> ${'p'.repeat(6000)}`
  assert.equal(sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'again', '--evidence', ev).code, 0)
  const v = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test', '--evidence', ev)
  assert.notEqual(v.code, 0, 'pasting the uncut claim slipped past the transcription check')
  assert.match(v.err, /transcribed, not verified/)
})
