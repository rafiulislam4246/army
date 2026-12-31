// M5 — the handoff protocol: round counter, the six tags, escalation at round 3 as a
// gate, and counters that see rejections. test-plan.md M5.1, M5.2, M5.4, M5.5, plus
// the T5.5 proof. M5.3's "replay the ads-audit run" is not possible: that run's
// rejections live inside report prose, which no counter can read.
//
// Run: node --test test/handoff.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

let sb
let realBefore
before(() => { realBefore = realTreeSnapshot(); sb = sandbox() })
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const state = (runId) => {
  const r = sb.run('state', '--run', runId)
  assert.equal(r.code, 0, r.err)
  return JSON.parse(r.out)
}
const reportsOf = (runId, agent) => state(runId).army.agents.find(a => a.id === agent).reports
const handoffs = (runId) => state(runId).army.handoffs || []
const fileReport = (runId, summary = 'did the work', evidence = 'node --test test/x.test.js -> 3 pass') =>
  sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', summary, '--evidence', evidence)
const sendBack = (runId, reason) =>
  sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'changes-requested', '--by', 'th-test', '--reason', reason)

test('T5.5 proof: file a report, reject it, and state shows rejected: 1', () => {
  const runId = sb.newRun()
  assert.equal(fileReport(runId).code, 0)
  const v = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'rejected', '--by', 'th-test', '--reason', 'test 2 fails on my rerun')
  assert.equal(v.code, 0, v.err)
  const out = sb.run('state', '--run', runId).out
  assert.match(out, /"rejected": 1/)
  const s = JSON.parse(out).army.stats.reports
  assert.equal(s.filed, 1)
  assert.equal(s.accepted, 0)
  assert.equal(s.rejected, 1)
})

test('M5.1 a first report is round 0; one changes-requested makes it round 1', () => {
  const runId = sb.newRun()
  fileReport(runId)
  assert.equal(reportsOf(runId, 'staff-a')[0].round, 0)
  const v = sendBack(runId, 'no failing output recorded')
  assert.equal(v.code, 0, v.err)
  const r = reportsOf(runId, 'staff-a')[0]
  assert.equal(r.verdict, 'changes-requested')
  assert.equal(r.round, 1)
  assert.equal(r.reason, 'no failing output recorded')
  assert.equal(state(runId).army.stats.reports.rejected, 1, 'a send-back counts as a rejection')
})

test('the handoff log carries READY_FOR_REVIEW, REQUEST_CHANGES (1/3), RESUBMIT and APPROVED', () => {
  const runId = sb.newRun()
  fileReport(runId, 'first try', 'node --test -> 3 pass')
  sendBack(runId, 'test 2 was never watched to fail')
  fileReport(runId, 'second try: recorded the failing run', 'node --test -> 1 fail, then 3 pass')
  const acc = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test',
    '--evidence', 'my rerun: node --test test/x.test.js -> 3 pass, 0 fail')
  assert.equal(acc.code, 0, acc.err)

  const h = handoffs(runId)
  assert.deepEqual(h.map(x => x.tag), ['READY_FOR_REVIEW', 'REQUEST_CHANGES', 'RESUBMIT', 'APPROVED'])
  assert.deepEqual(h.map(x => [x.from, x.to]), [
    ['staff-a', 'th-test'], ['th-test', 'staff-a'], ['staff-a', 'th-test'], ['th-test', 'staff-a'],
  ])
  assert.equal(h[0].evidence, 'node --test -> 3 pass', 'READY_FOR_REVIEW carries the proof command')
  assert.equal(h[1].round, 1)
  assert.equal(h[1].reason, 'test 2 was never watched to fail')
  assert.match(h[1].label, /REQUEST_CHANGES \(1\/3\)/)
  assert.equal(h[2].round, 1, 'a resubmit carries the round it answers')
  assert.equal(h[3].evidence, 'my rerun: node --test test/x.test.js -> 3 pass, 0 fail', 'APPROVED carries the head\'s own rerun')

  const reps = reportsOf(runId, 'staff-a')
  assert.equal(reps.length, 2, 'the rejected report stays on record')
  assert.equal(reps[0].verdict, 'changes-requested')
  assert.equal(reps[1].verdict, 'accepted')
  assert.equal(reps[1].round, 1)
  const s = state(runId).army.stats.reports
  assert.deepEqual([s.filed, s.accepted, s.rejected], [2, 1, 1])
})

test('after an accept, the next report is new work: round 0 and READY_FOR_REVIEW again', () => {
  const runId = sb.newRun()
  fileReport(runId); sendBack(runId, 'x'); fileReport(runId)
  sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'own rerun -> ok')
  fileReport(runId, 'next task')
  assert.equal(reportsOf(runId, 'staff-a')[2].round, 0)
  assert.equal(handoffs(runId).at(-1).tag, 'READY_FOR_REVIEW')
})

test('TASK_ASSIGNED is logged when a task gets an owner', () => {
  const runId = sb.newRun()
  const r = sb.run('task', '--run', runId, '--id', 't2', '--title', 'write the tests', '--owner', 'staff-a', '--state', 'todo')
  assert.equal(r.code, 0, r.err)
  const h = handoffs(runId).filter(x => x.tag === 'TASK_ASSIGNED')
  assert.equal(h.length, 1)
  assert.equal(h[0].to, 'staff-a')
  assert.equal(h[0].task, 't2')
  // Re-filing the same owner is not a new assignment.
  sb.run('task', '--run', runId, '--id', 't2', '--state', 'doing')
  sb.run('task', '--run', runId, '--id', 't2', '--owner', 'staff-a', '--state', 'doing')
  assert.equal(handoffs(runId).filter(x => x.tag === 'TASK_ASSIGNED').length, 1)
})

test('M5.2 three send-backs open an approval Rafiul must answer, not a notification', () => {
  const runId = sb.newRun()
  for (let i = 1; i <= 3; i++) {
    assert.equal(fileReport(runId, `try ${i}`).code, 0)
    const v = sendBack(runId, `round ${i} still fails`)
    assert.equal(v.code, 0, v.err)
  }
  const s = state(runId)
  const esc = s.approvals.items.filter(x => x.kind === 'escalation')
  assert.equal(esc.length, 1, 'exactly one escalation')
  const e = esc[0]
  assert.equal(e.state, 'open')
  assert.equal(e.risky, true, 'risky, so autopilot can never answer it')
  assert.equal(e.agent, 'staff-a')
  assert.match(e.options[0], /^Hold/, 'the safe option leads')
  assert.match(e.detail, /round 1 still fails/)
  assert.match(e.detail, /round 3 still fails/)
  const h = s.army.handoffs
  assert.equal(h.at(-1).tag, 'ESCALATE')
  assert.equal(h.at(-1).to, 'rafiul')
  assert.equal(h.at(-1).round, 3)
  assert.equal(h.at(-1).approval, e.id)
  assert.equal(s.army.stats.reports.rejected, 3)
  assert.equal(s.army.stats.reports.escalated, 1)

  // Autopilot on, and the escalation still waits.
  sb.run('control', '--run', runId, '--autopilot', 'true')
  const w = sb.run('ask:wait', '--run', runId, '--id', e.id, '--timeout', '1')
  assert.equal(w.out.trim(), 'TIMEOUT')
  assert.equal(w.code, 2)

  // The loop is bounded: no fourth report while Rafiul has not ruled.
  const fourth = fileReport(runId, 'try 4')
  assert.notEqual(fourth.code, 0, 'a fourth report went past an open escalation')
  assert.match(fourth.err, /escalat/i)

  // And no agent can answer it on his behalf.
  const forged = sb.run('answer', '--run', runId, '--id', e.id, '--answer', 'Allow a 4th round', '--by', 'th-test')
  assert.notEqual(forged.code, 0, 'an agent answered an escalation')
  // The matrix also refuses any risky answer; this checks the escalation's own
  // refusal, so the guard holds even if the matrix rules change.
  assert.match(forged.err, /is an escalation to Rafiul after 3 send-backs/)
  assert.equal(state(runId).approvals.items.find(x => x.id === e.id).state, 'open')
})

test('a report already sent back cannot be sent back again before a resubmit', () => {
  const runId = sb.newRun()
  fileReport(runId)
  assert.equal(sendBack(runId, 'once').code, 0)
  const again = sendBack(runId, 'twice')
  assert.notEqual(again.code, 0, 'double send-back would race the round counter to an escalation')
  assert.match(again.err, /already sent back/)
  assert.equal(reportsOf(runId, 'staff-a')[0].round, 1)
})

test('a send-back requires --by and --reason', () => {
  const runId = sb.newRun()
  fileReport(runId)
  const noReason = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'changes-requested', '--by', 'th-test')
  assert.notEqual(noReason.code, 0)
  assert.match(noReason.err, /--reason/)
  const noBy = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'rejected', '--reason', 'x')
  assert.notEqual(noBy.code, 0)
  assert.match(noBy.err, /--by/)
  assert.equal(reportsOf(runId, 'staff-a')[0].verdict, 'submitted')
})

test('an unknown verdict is refused instead of being stored', () => {
  const runId = sb.newRun()
  fileReport(runId)
  const r = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'acepted', '--by', 'th-test', '--evidence', 'x')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /accepted, changes-requested, rejected/)
  assert.equal(reportsOf(runId, 'staff-a')[0].verdict, 'submitted')
})

test('a staff agent cannot file its own report as accepted', () => {
  const runId = sb.newRun()
  const r = sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'done', '--evidence', 'x', '--verdict', 'accepted')
  assert.notEqual(r.code, 0, 'report --verdict accepted skipped the head entirely')
  assert.equal(reportsOf(runId, 'staff-a').length, 0)
})

test('M5.4 an accept whose evidence is the staff claim copied is refused as transcribed', () => {
  const runId = sb.newRun()
  fileReport(runId, 'tests pass', 'node --test test/x.test.js -> 3 pass')
  const r = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test',
    '--evidence', '  node --test test/x.test.js  -> 3 pass ')
  assert.notEqual(r.code, 0, 'a copied evidence line was accepted as verification')
  assert.match(r.err, /transcribed/)
  const rep = reportsOf(runId, 'staff-a')[0]
  assert.equal(rep.verdict, 'submitted')
  assert.equal(rep.claimEvidence, 'node --test test/x.test.js -> 3 pass', 'the staff claim is kept apart from the verdict')
})

test('M5.5 a self-verdict is refused', () => {
  const runId = sb.newRun()
  fileReport(runId)
  const r = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'staff-a', '--evidence', 'mine')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /cannot rule on their own report/)
})

test('the supervisor summary counts send-backs as rejections', () => {
  const runId = sb.newRun()
  fileReport(runId); sendBack(runId, 'x')
  const sup = spawnSupervisor(runId)
  assert.match(sup, /reports\s+1 filed, 0 accepted, 1 rejected/)
})

function spawnSupervisor(runId) {
  const r = spawnSync(process.execPath, [path.join(sb.root, 'bin', 'supervise.mjs'), runId], { encoding: 'utf8' })
  return r.stdout
}

// ---- QA follow-up: who may rule, answer and reply (ATTACKS.md 8b, 8d, 2e, 2f, 5d)
// --by and --agent are self-reported: the CLI cannot see who is really calling.
// These checks bind each claimed identity to its place in the chain.

const CHAIN = [
  { id: 'commander', name: 'Commander', role: 'commander', designation: 'chief-of-staff', title: 'Commander', reportsTo: null, department: 'executive', skills: [] },
  { id: 'mgr', name: 'Mgr', role: 'manager', designation: 'delivery-manager', title: 'Manager', reportsTo: 'commander', department: 'executive', skills: [] },
  { id: 'th-core', name: 'Core head', role: 'tech-head', designation: 'architect', title: 'Head', reportsTo: 'mgr', skills: ['code-review-and-quality'] },
  { id: 'th-other', name: 'Other head', role: 'tech-head', designation: 'architect', title: 'Head', reportsTo: 'mgr', skills: ['code-review-and-quality'] },
  { id: 'staff-a', name: 'Staff A', role: 'staff', designation: 'software-developer', title: 'Builder', reportsTo: 'th-core', skills: [] },
  { id: 'staff-b', name: 'Staff B', role: 'staff', designation: 'software-developer', title: 'Builder', reportsTo: 'th-core', skills: [] },
  { id: 'qa-gates', name: 'QA', role: 'qa', designation: 'qa-analyst-and-tester', title: 'QA', reportsTo: 'mgr', skills: ['doubt-driven-development'] },
  { id: 'staff-q', name: 'Staff Q', role: 'staff', designation: 'software-developer', title: 'Odd', reportsTo: 'qa-gates', skills: [] },
]
const chainRun = () => sb.newRun({ agents: CHAIN })
const reportAs = (runId, agent) =>
  sb.run('report', '--run', runId, '--agent', agent, '--summary', 'work', '--evidence', 'node --test -> 3 pass')

test('8d: a verdict from someone who is not the agent\'s head is refused, naming the head', () => {
  const runId = chainRun()
  reportAs(runId, 'staff-b')
  for (const by of ['th-other', 'mgr', 'staff-a']) {
    const r = sb.run('verdict', '--run', runId, '--agent', 'staff-b', '--verdict', 'accepted', '--by', by, '--evidence', 'my rerun -> 3 pass')
    assert.notEqual(r.code, 0, `${by} accepted staff-b's report`)
    assert.match(r.err, /only th-core/, `refusal must name the expected head (by ${by})`)
  }
  const back = sb.run('verdict', '--run', runId, '--agent', 'staff-b', '--verdict', 'changes-requested', '--by', 'th-other', '--reason', 'x')
  assert.notEqual(back.code, 0, 'a send-back from the wrong head was accepted')
  assert.equal(reportsOf(runId, 'staff-b')[0].verdict, 'submitted')
  const ok = sb.run('verdict', '--run', runId, '--agent', 'staff-b', '--verdict', 'accepted', '--by', 'th-core', '--evidence', 'my rerun -> 3 pass')
  assert.equal(ok.code, 0, ok.err)
})

test('8d: a qa agent never accepts, even as an agent\'s head', () => {
  const runId = chainRun()
  reportAs(runId, 'staff-b')
  const r = sb.run('verdict', '--run', runId, '--agent', 'staff-b', '--verdict', 'accepted', '--by', 'qa-gates', '--evidence', 'z')
  assert.notEqual(r.code, 0)
  reportAs(runId, 'staff-q')
  const q = sb.run('verdict', '--run', runId, '--agent', 'staff-q', '--verdict', 'accepted', '--by', 'qa-gates', '--evidence', 'my rerun -> ok')
  assert.notEqual(q.code, 0, 'qa accepted a report')
  assert.match(q.err, /qa agent never accepts/)
  const back = sb.run('verdict', '--run', runId, '--agent', 'staff-q', '--verdict', 'changes-requested', '--by', 'qa-gates', '--reason', 'broke it')
  assert.equal(back.code, 0, 'qa may still send back the work of an agent it heads')
})

test('8b: a head\'s report is ruled by its manager, not by a peer or its own staff', () => {
  const runId = chainRun()
  reportAs(runId, 'th-core')
  for (const by of ['staff-a', 'th-other', 'commander']) {
    const r = sb.run('verdict', '--run', runId, '--agent', 'th-core', '--verdict', 'accepted', '--by', by, '--evidence', 'rerun -> ok')
    assert.notEqual(r.code, 0, `${by} accepted th-core's report`)
    assert.match(r.err, /only mgr/)
  }
  const ok = sb.run('verdict', '--run', runId, '--agent', 'th-core', '--verdict', 'accepted', '--by', 'mgr', '--evidence', 'rerun -> ok')
  assert.equal(ok.code, 0, ok.err)
})

const askAs = (runId, agent, q = 'Retry the failed unit test?') => {
  const argv = ['ask', '--run', runId, '--question', q, '--options', 'Retry|Skip', '--tags', 'test']
  if (agent) argv.push('--agent', agent)
  const r = sb.run(...argv)
  assert.equal(r.code, 0, r.err)
  return r.out.trim()
}

test('2e: a routine ask cannot be answered by a sibling (the asker under another id)', () => {
  const runId = chainRun()
  const q = askAs(runId, 'staff-a')
  const r = sb.run('answer', '--run', runId, '--id', q, '--by', 'staff-b', '--answer', 'tabs')
  assert.notEqual(r.code, 0, 'a sibling answered staff-a\'s ask')
  assert.match(r.err, /reporting chain above staff-a/)
  const peer = sb.run('answer', '--run', runId, '--id', q, '--by', 'th-other', '--answer', 'tabs')
  assert.notEqual(peer.code, 0, 'a head outside the chain answered')
  assert.equal(state(runId).approvals.items.find(x => x.id === q).state, 'open')
  // r2-qafix-m6 (M6c): the answer must be one of the ask's options (askAs offers Retry|Skip).
  const ok = sb.run('answer', '--run', runId, '--id', q, '--by', 'mgr', '--answer', 'Retry')
  assert.equal(ok.code, 0, ok.err)
})

test('2f: an ask with no recorded asker cannot be answered from the CLI', () => {
  const runId = chainRun()
  const q = askAs(runId, null)
  const r = sb.run('answer', '--run', runId, '--id', q, '--by', 'staff-a', '--answer', 'tabs')
  assert.notEqual(r.code, 0, 'an unattributed ask was answered')
  assert.match(r.err, /no recorded asker/)
})

const msgTo = (runId, to) => sb.run('msg', '--run', runId, '--from', 'mgr', '--to', to, '--question', 'how far along?').out.trim()

test('5d: reply needs --agent and closes only messages addressed to that agent', () => {
  const runId = chainRun()
  const m = msgTo(runId, 'staff-b')
  const none = sb.run('reply', '--run', runId, '--id', m, '--answer', 'nearly')
  assert.notEqual(none.code, 0, 'reply without --agent was accepted')
  assert.match(none.err, /--agent/)
  const other = sb.run('reply', '--run', runId, '--id', m, '--agent', 'staff-a', '--answer', 'nearly')
  assert.notEqual(other.code, 0, 'staff-a closed a message to staff-b')
  assert.match(other.err, /addressed to staff-b/)
  assert.equal(state(runId).messages.items[0].state, 'open')
  const ok = sb.run('reply', '--run', runId, '--id', m, '--agent', 'staff-b', '--answer', 'nearly')
  assert.equal(ok.code, 0, ok.err)
  assert.equal(state(runId).messages.items[0].state, 'answered')
})

test('5d: the commander may reply for an agent that has finished, not for one still working', () => {
  const runId = chainRun()
  sb.run('status', '--run', runId, '--agent', 'staff-b', '--state', 'working', '--task', 'x')
  const m = msgTo(runId, 'staff-b')
  const busy = sb.run('reply', '--run', runId, '--id', m, '--agent', 'commander', '--answer', 'from the record')
  assert.notEqual(busy.code, 0, 'commander replied for an agent still working')
  sb.run('status', '--run', runId, '--agent', 'staff-b', '--state', 'done', '--task', 'finished')
  const ok = sb.run('reply', '--run', runId, '--id', m, '--agent', 'commander', '--answer', 'from the record')
  assert.equal(ok.code, 0, ok.err)
  const mgrTry = msgTo(runId, 'staff-a')
  sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'done')
  const r = sb.run('reply', '--run', runId, '--id', mgrTry, '--agent', 'mgr', '--answer', 'x')
  assert.notEqual(r.code, 0, 'only the commander replies on behalf')
})

// ---- th-proto round 1: two claims that had no test going red when broken

test('after a successful accept, claimEvidence is still the staff claim and evidence is the head\'s rerun', () => {
  const runId = sb.newRun()
  fileReport(runId, 'tests pass', 'staff: node --test test/x.test.js -> 3 pass')
  const r = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test',
    '--evidence', 'head rerun: node --test test/x.test.js -> 3 pass, 0 fail')
  assert.equal(r.code, 0, r.err)
  const rep = reportsOf(runId, 'staff-a')[0]
  assert.equal(rep.claimEvidence, 'staff: node --test test/x.test.js -> 3 pass')
  assert.equal(rep.evidence, 'head rerun: node --test test/x.test.js -> 3 pass, 0 fail')
})

test('state recomputes the counters for a pre-M5 army.json with a send-back in it', () => {
  const runId = sb.newRun()
  // Write the record the way the CLI did before M5: no round, no claimEvidence,
  // no handoffs, and stats with only done/total.
  const f = path.join(sb.root, 'runs', runId, 'army.json')
  const army = JSON.parse(fs.readFileSync(f, 'utf8'))
  army.stats = { done: 0, total: 1 }
  delete army.handoffs
  army.agents.find(a => a.id === 'staff-a').reports = [
    { at: '2026-12-01T00:00:00.000Z', to: 'th-test', summary: 'old work', evidence: 'x', verdict: 'rejected', verifiedBy: 'th-test', reason: 'failed on rerun' },
    { at: '2026-12-01T01:00:00.000Z', to: 'th-test', summary: 'old work again', evidence: 'y', verdict: 'accepted', verifiedBy: 'th-test' },
  ]
  fs.writeFileSync(f, JSON.stringify(army, null, 2))
  const s = state(runId).army.stats.reports
  assert.deepEqual([s.filed, s.accepted, s.rejected], [2, 1, 1])
})

// ---- the round-reset hole: a second report before a ruling restarted at round 0,
// so filing twice between send-backs dodged the round-3 escalation.
// Design: a second report while one is unruled SUPERSEDES it at the same round.

test('round reset: a report filed before the head rules keeps the round, and supersedes the unruled one', () => {
  const runId = sb.newRun()
  fileReport(runId, 'try 1')
  sendBack(runId, 'round 1 fails')
  fileReport(runId, 'resubmit')
  const again = fileReport(runId, 'resubmit, plus one more fix')
  assert.equal(again.code, 0, again.err)
  const reps = reportsOf(runId, 'staff-a')
  assert.equal(reps.length, 3, 'the superseded report stays on record')
  assert.equal(reps[2].round, 1, 'a second report before a ruling restarted the round')
  assert.equal(reps[1].verdict, 'superseded')
  assert.equal(reps[1].supersededAt, reps[2].at)
  assert.equal(reps[2].supersedes, reps[1].at)
  const h = handoffs(runId).at(-1)
  assert.equal(h.tag, 'RESUBMIT', 'superseding a resubmit is still a resubmit')
  assert.equal(h.round, 1)
  assert.equal(h.supersedes, reps[1].at)
  sendBack(runId, 'round 2 fails')
  assert.equal(reportsOf(runId, 'staff-a')[2].round, 2, 'the next send-back is round 2, not 1')
})

test('round reset: filing twice between send-backs still escalates at the third send-back', () => {
  const runId = sb.newRun()
  for (let i = 1; i <= 3; i++) {
    assert.equal(fileReport(runId, `try ${i}`).code, 0)
    assert.equal(fileReport(runId, `try ${i}, filed again before the ruling`).code, 0)
    assert.equal(sendBack(runId, `round ${i} fails`).code, 0)
  }
  const s = state(runId)
  assert.equal(s.approvals.items.filter(x => x.kind === 'escalation').length, 1, 'filing twice dodged the escalation')
  assert.equal(s.army.handoffs.at(-1).tag, 'ESCALATE')
})

test('round reset: the round never goes down across a supersede at round 0', () => {
  const runId = sb.newRun()
  fileReport(runId, 'first')
  fileReport(runId, 'first, corrected')
  const reps = reportsOf(runId, 'staff-a')
  assert.deepEqual(reps.map(r => r.round), [0, 0])
  assert.equal(reps[0].verdict, 'superseded')
  assert.equal(handoffs(runId).at(-1).tag, 'READY_FOR_REVIEW')
  const st = state(runId).army.stats.reports
  assert.deepEqual([st.filed, st.submitted, st.superseded], [2, 1, 1])
  // Every round on record is >= the one before it, until an accept closes the work.
  sendBack(runId, 'x'); fileReport(runId, 'again'); fileReport(runId, 'again 2'); sendBack(runId, 'y')
  const rounds = reportsOf(runId, 'staff-a').map(r => r.round)
  for (let i = 1; i < rounds.length; i++) assert.ok(rounds[i] >= rounds[i - 1], `round went down: ${rounds.join(', ')}`)
})

// ---- a-verdictat (audit C1, 30 Dec 2026): a ruling carries the time it was made. Before
// this a report recorded when it was filed and never when it was ruled on.

const ruleOn = (runId, verdict) => sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', verdict, '--by', 'th-test',
  ...(verdict === 'accepted' ? ['--evidence', 'my rerun -> 3 pass, 0 fail'] : ['--reason', 'test 2 fails on my rerun']))

for (const verdict of ['accepted', 'changes-requested', 'rejected']) {
  test(`verdictAt: a report ruled ${verdict} records when it was ruled, as an ISO time`, () => {
    const runId = sb.newRun()
    fileReport(runId)
    const from = Date.now()
    const v = ruleOn(runId, verdict)
    const to = Date.now()
    assert.equal(v.code, 0, v.err)
    const r = reportsOf(runId, 'staff-a')[0]
    assert.equal(r.verdict, verdict)
    assert.equal(new Date(r.verdictAt).toISOString(), r.verdictAt, 'not an ISO time')
    const at = Date.parse(r.verdictAt)
    assert.ok(at >= from && at <= to, `verdictAt ${r.verdictAt} is not the time of the ruling`)
    assert.ok(Date.parse(r.at) <= from, 'the filing time was overwritten')
  })
}

test('verdictAt: only a ruling sets it; an open, a superseded and a refused one have none', () => {
  const runId = sb.newRun()
  fileReport(runId, 'first')
  assert.equal('verdictAt' in reportsOf(runId, 'staff-a')[0], false, 'an unruled report carries a ruling time')
  fileReport(runId, 'second')
  const self = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'rejected', '--by', 'staff-a', '--reason', 'x')
  assert.notEqual(self.code, 0)
  const [first, second] = reportsOf(runId, 'staff-a')
  assert.equal(first.verdict, 'superseded')
  assert.equal('verdictAt' in first, false, 'superseded is not a ruling')
  assert.equal('verdictAt' in second, false, 'a refused verdict left a ruling time')
})

test('verdictAt: a later round does not move the time of an earlier ruling', () => {
  const runId = sb.newRun()
  fileReport(runId, 'first')
  assert.equal(ruleOn(runId, 'changes-requested').code, 0)
  const was = reportsOf(runId, 'staff-a')[0].verdictAt
  fileReport(runId, 'second')
  assert.equal(ruleOn(runId, 'accepted').code, 0)
  const [first, second] = reportsOf(runId, 'staff-a')
  assert.ok(was)
  assert.equal(first.verdictAt, was)
  assert.ok(second.verdictAt > first.verdictAt)
})

test('verdictAt: a run recorded before the field existed still reads, and is not back-filled', () => {
  const runId = sb.newRun()
  fileReport(runId, 'first')
  assert.equal(ruleOn(runId, 'changes-requested').code, 0)
  const file = path.join(sb.root, 'runs', runId, 'army.json')
  const old = JSON.parse(fs.readFileSync(file, 'utf8'))
  for (const a of old.agents) for (const r of a.reports) delete r.verdictAt
  fs.writeFileSync(file, JSON.stringify(old, null, 2))
  for (const argv of [['state', '--run', runId], ['resume', '--run', runId, '--agent', 'staff-a'], ['run:list']]) {
    const r = sb.run(...argv)
    assert.equal(r.code, 0, `${argv[0]}: ${r.err}`)
  }
  assert.match(spawnSupervisor(runId), /reports\s+1 filed, 0 accepted, 1 rejected/)
  fileReport(runId, 'second')
  assert.equal(ruleOn(runId, 'accepted').code, 0)
  const [first, second] = reportsOf(runId, 'staff-a')
  assert.equal('verdictAt' in first, false, 'a time nobody recorded was made up')
  assert.ok(second.verdictAt)
})
