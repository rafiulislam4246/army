// r5-live (staff-guards, run 2026-12-29-army-the-guards-close-what-is-open-count).
// docs/ARCHITECTURE-LIVENESS.md: a row says what an agent intends; nothing said whether
// it can still act. These tests cover B6 (the obligations view), B4/B3 (broken holds,
// --on <agentId>), B1/B2/B7 (write-time refusals) and B5 (the sweep in gate and inbox).
// Every guard is tested in both directions, the legitimate case first.
//
// Every run here lives in a temp sandbox (test/helpers.mjs), never the real runs/.
//
// Run: node --test test/liveness.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox, REPO } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'

const REAL_RUNS = path.join(REPO, 'runs')
const realRunNames = () => (fs.existsSync(REAL_RUNS) ? fs.readdirSync(REAL_RUNS) : [])
let realBefore
let sb
before(() => { realBefore = new Set(realRunNames()); sb = sandbox() })
after(() => {
  sb.cleanup()
  const leaked = realRunNames().filter(n => !realBefore.has(n) && /test-project/.test(n))
  assert.deepEqual(leaked, [], 'liveness tests leaked a run into the real runs/')
})

const ROSTER = [
  { id: 'commander', name: 'Commander', role: 'commander', department: 'executive', designation: 'chief-of-staff', title: 'Commander', model: 'opus', reportsTo: null, skills: [] },
  { id: 'mgr', name: 'Manager', role: 'manager', department: 'executive', designation: 'delivery-manager', title: 'Manager', model: 'opus', reportsTo: 'commander', skills: [] },
  { id: 'th-test', name: 'Test head', role: 'tech-head', designation: 'architect', title: 'Verifier', model: 'opus', reportsTo: 'mgr', skills: ['code-review-and-quality'] },
  { id: 'staff-a', name: 'Staff A', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-test', skills: ['test-driven-development'] },
  { id: 'staff-b', name: 'Staff B', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-test', skills: ['test-driven-development'] },
]
const R = ROSTER.map(x => x.id)
const newRun = () => {
  const runId = sb.newRun({ agents: ROSTER })
  // every agent alive by default; tests age the ones they need stale
  editArmy(runId, a => { for (const g of a.agents) g.lastBeat = ago(1) })
  return runId
}
const file = (runId, f) => path.join(sb.root, 'runs', runId, f)
const readJ = (p, fb) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fb)
const army = (runId) => readJ(file(runId, 'army.json'))
const approvals = (runId) => readJ(file(runId, 'approvals.json'), { items: [] }).items
const ago = (min) => new Date(Date.now() - min * 60000).toISOString()
const agentOf = (runId, id) => army(runId).agents.find(x => x.id === id)
function editArmy(runId, fn) { const a = army(runId); fn(a); fs.writeFileSync(file(runId, 'army.json'), JSON.stringify(a, null, 2)) }
function editStore(runId, f, fn) { const p = file(runId, f); const st = readJ(p, { items: [] }); fn(st); fs.writeFileSync(p, JSON.stringify(st, null, 2)) }
const stale = (runId, id, min = 40) => editArmy(runId, a => { a.agents.find(x => x.id === id).lastBeat = ago(min) })
let seq = 0
function rafiulSays(runId, { to = 'staff-b', kind = 'order', question = 'Please finish the work.', minutesAgo = 0 } = {}) {
  const id = `msg-live${++seq}-test`
  editStore(runId, 'messages.json', st => st.items.push({ id, at: ago(minutesAgo), from: 'rafiul', to, kind, question, answer: null, answeredAt: null, state: 'open' }))
  return id
}
const report = (runId, agent = 'staff-a', ...extra) => {
  const r = sb.run('report', '--run', runId, '--agent', agent, '--summary', 'The build works now.', '--evidence', 'node --test -> 5 pass', ...extra)
  assert.equal(r.code, 0, r.err); return r.out.trim()
}
const owed = (runId, ...extra) => {
  const r = sb.run('obligations', '--run', runId, '--json', ...extra)
  assert.equal(r.code, 0, r.err)
  return JSON.parse(r.out)
}

// =====================================================================================
// B6: the obligations view
// =====================================================================================

test('B6: a run that owes nothing says so, in text and in JSON', () => {
  const runId = newRun()
  sb.run('task', '--run', runId, '--id', 't1', '--state', 'done')   // row 6: a task in todo is owed too
  const t = sb.run('obligations', '--run', runId)
  assert.equal(t.code, 0, t.err)
  assert.match(t.out, /Nothing is owed/)
  const j = owed(runId)
  assert.deepEqual(j.obligations, [])
  assert.equal(j.run, runId)
})

test('B6: every unruled report, task in doing or review, open ask and open order is listed with who owes it and that agent\'s liveness', () => {
  const runId = newRun()
  const rep = report(runId, 'staff-a', '--task', 't1')
  assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', 'review').code, 0)
  assert.equal(sb.run('task', '--run', runId, '--id', 't2', '--title', 'task two', '--owner', 'staff-b', '--state', 'doing').code, 0)
  const ask = sb.run('ask', '--run', runId, '--agent', 'staff-b', '--question', 'Deploy the dashboard to Vercel?', '--tags', 'deploy').out.trim()
  const ord = rafiulSays(runId, { to: 'staff-b', minutesAgo: 12 })
  stale(runId, 'th-test', 40)
  const { obligations: o } = owed(runId)
  const by = (k) => o.filter(x => x.kind === k)
  assert.equal(o.length, 5, JSON.stringify(o, null, 2))
  const v = by('verdict')[0]
  assert.equal(v.id, rep); assert.equal(v.from, 'staff-a'); assert.equal(v.owedBy, 'th-test'); assert.equal(v.liveness, 'stale')
  const tr = by('task').find(x => x.id === 't1')
  assert.equal(tr.state, 'review'); assert.equal(tr.owedBy, 'th-test', 'a task in review is owed by the head that rules on it'); assert.equal(tr.report, rep)
  const td = by('task').find(x => x.id === 't2')
  assert.equal(td.state, 'doing'); assert.equal(td.owedBy, 'staff-b'); assert.equal(td.liveness, 'alive')
  const q = by('ask')[0]
  assert.equal(q.id, ask); assert.equal(q.owedBy, 'rafiul', 'an approval is owed by Rafiul'); assert.equal(q.liveness, null)
  const m = by('order')[0]
  assert.equal(m.id, ord); assert.equal(m.owedBy, 'staff-b'); assert.equal(m.liveness, 'alive'); assert.equal(m.ageMinutes, 12)
})

test('B6: a routine ask is owed by the head above the asker; a ruled report and a done task are not listed', () => {
  const runId = newRun()
  report(runId)
  assert.equal(sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'my rerun -> 5 pass').code, 0)
  assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', 'done', '--evidence', 'x -> y').code, 0)
  const ask = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Retry the failed unit test?', '--tags', 'test', '--options', 'Retry|Skip')
  assert.equal(ask.code, 0, ask.err)
  const { obligations: o } = owed(runId)
  assert.equal(o.length, 1, JSON.stringify(o))
  assert.equal(o[0].kind, 'ask'); assert.equal(o[0].owedBy, 'th-test')
})

test('B6: liveness is alive inside the window, stale outside it, gone once the agent finished or the run closed', () => {
  const runId = newRun()
  sb.run('task', '--run', runId, '--id', 't1', '--state', 'done')   // row 6: a task in todo is owed too
  report(runId, 'staff-a')
  report(runId, 'th-test')   // owed by mgr
  report(runId, 'mgr')       // owed by commander
  stale(runId, 'th-test', 40)
  editArmy(runId, a => { const m = a.agents.find(x => x.id === 'mgr'); m.lastBeat = ago(1) })
  editArmy(runId, a => { const c = a.agents.find(x => x.id === 'commander'); c.lastBeat = ago(90); c.state = 'done' })
  const { obligations: o } = owed(runId)
  const lv = Object.fromEntries(o.map(x => [x.owedBy, x.liveness]))
  assert.deepEqual(lv, { 'th-test': 'stale', mgr: 'alive', commander: 'gone' })
  const t = sb.run('obligations', '--run', runId)
  assert.match(t.out, /owed by th-test \(stale, last beat 40 min ago\)/)
  assert.match(t.out, /owed by commander \(gone/)
})

test('B6: --agent shows only what that agent owes', () => {
  const runId = newRun()
  report(runId, 'staff-a')
  rafiulSays(runId, { to: 'staff-b' })
  const { obligations: o } = owed(runId, '--agent', 'staff-b')
  assert.equal(o.length, 1); assert.equal(o[0].kind, 'order')
})

test('B6: done with nothing owed still closes (legitimate use)', () => {
  const runId = newRun()
  sb.run('task', '--run', runId, '--id', 't1', '--state', 'done')   // row 6: a task in todo is owed too
  report(runId)
  assert.equal(sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'my rerun -> 5 pass').code, 0)
  const r = sb.run('done', '--run', runId, '--msg', 'Office closed.')
  assert.equal(r.code, 0, r.err)
  assert.equal(army(runId).phase, 'done')
})

test('B6: done reads the obligations: an unruled report, a task in doing or an open ask refuses the close and names each, with who owes it and whether they are alive', () => {
  const runId = newRun()
  const rep = report(runId)
  stale(runId, 'th-test', 40)
  const before = fs.readFileSync(file(runId, 'army.json'), 'utf8')
  let r = sb.run('done', '--run', runId, '--msg', 'Office closed.')
  assert.equal(r.code, 1, r.out + r.err)
  assert.match(r.err, new RegExp(`${rep}.*owed by th-test \\(stale`))
  assert.match(r.err, /--leave-open/)
  assert.equal(fs.readFileSync(file(runId, 'army.json'), 'utf8'), before, 'nothing written')
  r = sb.run('phase', 'done', '--run', runId)
  assert.equal(r.code, 1, 'phase done is not a way round it'); assert.match(r.err, new RegExp(rep))
})

test('B6: done --leave-open records every obligation it left open on army.closing', () => {
  const runId = newRun()
  sb.run('task', '--run', runId, '--id', 't1', '--state', 'done')   // row 6: a task in todo is owed too
  const rep = report(runId)
  const ord = rafiulSays(runId, { to: 'staff-b' })
  const r = sb.run('done', '--run', runId, '--msg', 'Office closed.', '--leave-open', 'Carried to run 6 by Rafiul')
  assert.equal(r.code, 0, r.err)
  const c = army(runId).closing
  assert.deepEqual(c.leftOpen.ids, [ord], 'ids stays Rafiul\'s items, as before')
  assert.deepEqual(c.leftOpen.owed.map(x => `${x.kind}:${x.id}:${x.owedBy}`).sort(), [`order:${ord}:staff-b`, `verdict:${rep}:th-test`].sort())
})

// =====================================================================================
// B3: --on <agentId>      B4: a hold is held, lifted or broken
// =====================================================================================

const hold = (runId, agent, on, state = 'waiting') => sb.run('status', '--run', runId, '--agent', agent, '--state', state, '--on', on, '--task', 'Waiting for the head to rule.')
const brokenAsks = (runId) => approvals(runId).filter(x => x.kind === 'broken-hold')

test('B3: waiting --on <agentId> is accepted and recorded as a hold on that agent', () => {
  const runId = newRun()
  const r = hold(runId, 'mgr', 'th-test')
  assert.equal(r.code, 0, r.err)
  assert.deepEqual({ on: agentOf(runId, 'mgr').hold.on, kind: agentOf(runId, 'mgr').hold.kind }, { on: 'th-test', kind: 'agent' })
  const g = sb.run('gate', '--run', runId)
  assert.equal(g.out, 'MANUAL\n'); assert.equal(g.err, '', 'a hold on a living agent is held: nothing to print')
})

test('B3: a hold on an agent lifts when that agent is done or failed', () => {
  for (const end of ['done', 'failed']) {
    const runId = newRun()
    assert.equal(hold(runId, 'mgr', 'th-test').code, 0)
    assert.equal(sb.run('status', '--run', runId, '--agent', 'th-test', '--state', end, '--task', 'Finished.').code, 0)
    const g = sb.run('gate', '--run', runId)
    assert.equal(g.out, 'MANUAL\n')
    assert.match(g.err, new RegExp(`hold lifted: mgr .*th-test.*${end}`))
    assert.equal(brokenAsks(runId).length, 0, 'a lifted hold is not a broken one')
  }
})

test('B4: a hold on an agent breaks when its heartbeat goes stale, and the commander is asked (not Rafiul), once', () => {
  const runId = newRun()
  assert.equal(hold(runId, 'mgr', 'th-test').code, 0)
  stale(runId, 'th-test', 40)
  let g = sb.run('gate', '--run', runId)
  assert.equal(g.out, 'MANUAL\n', 'stdout stays exactly one word')
  assert.match(g.err, /hold broken: mgr is waiting on th-test/)
  assert.match(g.err, /th-test is stale, no heartbeat for 40 min/)
  const asks = brokenAsks(runId)
  assert.equal(asks.length, 1)
  const q = asks[0]
  assert.equal(q.to, 'commander'); assert.equal(q.agent, 'mgr'); assert.equal(q.owedBy, 'th-test')
  assert.equal(q.risky, false, 'not an approval for Rafiul'); assert.equal(q.state, 'open')
  assert.match(g.err, new RegExp(q.id))
  assert.ok(!(army(runId).handoffs || []).some(h => h.tag === 'ESCALATE'), 'nothing escalated to Rafiul')
  g = sb.run('gate', '--run', runId)
  assert.match(g.err, /hold broken/, 'still printed while broken')
  assert.equal(brokenAsks(runId).length, 1, 'never a second ask for the same hold')
  assert.equal(agentOf(runId, 'mgr').state, 'waiting', 'the guard changes nobody\'s state')
  assert.equal(agentOf(runId, 'th-test').state, army(runId).agents.find(x => x.id === 'th-test').state)
  // the commander can answer it from the CLI, and the obligations view shows it owed by the commander
  const { obligations: o } = owed(runId)
  assert.ok(o.some(x => x.kind === 'ask' && x.id === q.id && x.owedBy === 'commander'), JSON.stringify(o))
  const ans = sb.run('answer', '--run', runId, '--id', q.id, '--by', 'commander', '--answer', q.options[0])
  assert.equal(ans.code, 0, ans.err)
})

test('B4: a hold on a task breaks when whoever has its next move is stale; on a message, when its addressee is', () => {
  const runId = newRun()
  assert.equal(hold(runId, 'staff-b', 't1', 'blocked').code, 0)          // t1 is staff-a's, in todo
  const m = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Did the tests pass?').out.trim()
  assert.equal(hold(runId, 'th-test', m).code, 0)
  assert.equal(sb.run('gate', '--run', runId).err, '', 'held while staff-a is alive')
  stale(runId, 'staff-a', 30)
  const g = sb.run('gate', '--run', runId)
  assert.match(g.err, /hold broken: staff-b is blocked on t1.*staff-a is stale/)
  assert.match(g.err, new RegExp(`hold broken: th-test is waiting on ${m}.*staff-a is stale`))
  assert.equal(brokenAsks(runId).length, 2)
})

test('B4: holds on Rafiul\'s approval, on a pause, or on an expiry never break, whoever is stale', () => {
  const runId = newRun()
  const ask = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Deploy the dashboard to Vercel?', '--tags', 'deploy').out.trim()
  assert.equal(hold(runId, 'staff-a', ask).code, 0)
  assert.equal(sb.run('control', '--run', runId, '--paused', 'true').code, 0)
  assert.equal(hold(runId, 'staff-b', 'pause').code, 0)
  assert.equal(sb.run('status', '--run', runId, '--agent', 'mgr', '--state', 'blocked', '--until', '30').code, 0)
  for (const id of R) stale(runId, id, 60)
  const g = sb.run('gate', '--run', runId)
  assert.equal(g.out, 'PAUSED\n')
  assert.doesNotMatch(g.err, /broken/)
  assert.equal(brokenAsks(runId).length, 0)
})

// =====================================================================================
// B1: no hold on a thing only the holder can move
// =====================================================================================

test('B1 (allowed): a hold on another agent\'s task, on a head, or on a message the holder sent is still accepted', () => {
  const runId = newRun()
  assert.equal(hold(runId, 'staff-b', 't1', 'blocked').code, 0, 'staff-b waits on staff-a\'s task')
  assert.equal(hold(runId, 'staff-a', 'th-test').code, 0, 'staff waits on its head')
  const m = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Did the tests pass?').out.trim()
  assert.equal(hold(runId, 'th-test', m).code, 0, 'a head waits on the answer to its own question')
})

test('B1: a hold on a task the holder owns is refused, and says who would have to move it', () => {
  const runId = newRun()
  let r = hold(runId, 'staff-a', 't1')
  assert.equal(r.code, 1, r.err)
  assert.match(r.err, /task t1 is yours: only staff-a moves it/)
  report(runId, 'staff-a', '--task', 't1')
  assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', 'review').code, 0)
  r = hold(runId, 'staff-a', 't1')
  assert.equal(r.code, 1)
  assert.match(r.err, /its next move is th-test's verdict.*--on th-test/)
  assert.notEqual(agentOf(runId, 'staff-a').state, 'waiting')
})

test('B1: a hold on a task whose only pending move is the holder\'s own verdict is refused, naming the report', () => {
  const runId = newRun()
  const rep = report(runId, 'staff-a', '--task', 't1')
  for (const st of ['doing', 'review']) {
    assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', st).code, 0)
    const r = hold(runId, 'th-test', 't1')
    assert.equal(r.code, 1, `${st}: ${r.err}`)
    assert.match(r.err, new RegExp(`task t1 waits on your own verdict on staff-a's report ${rep}: only th-test moves it`))
  }
})

test('B1: a hold on yourself, or on a message addressed to you, is refused', () => {
  const runId = newRun()
  let r = hold(runId, 'th-test', 'th-test')
  assert.equal(r.code, 1); assert.match(r.err, /a hold on yourself never lifts/)
  const m = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Did the tests pass?').out.trim()
  r = hold(runId, 'staff-a', m)
  assert.equal(r.code, 1); assert.match(r.err, new RegExp(`message ${m} is addressed to you: only staff-a closes it`))
})

// =====================================================================================
// B2: the hold is re-validated on every write
// =====================================================================================

test('B2 (allowed): re-filing, or writing a note, on a hold that still holds is accepted and keeps the hold', () => {
  const runId = newRun()
  assert.equal(hold(runId, 'staff-a', 'th-test').code, 0)
  let r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'waiting', '--task', 'Still waiting for the head.')
  assert.equal(r.code, 0, r.err)
  r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--note', 'still here', '--eta', '5')
  assert.equal(r.code, 0, r.err)
  assert.equal(agentOf(runId, 'staff-a').hold.on, 'th-test')
})

test('B2: re-filing a hold that has lifted is refused with what changed, and the agent is told to carry on', () => {
  const runId = newRun()
  const ask = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Deploy the dashboard to Vercel?', '--tags', 'deploy').out.trim()
  assert.equal(hold(runId, 'staff-a', ask).code, 0)
  editStore(runId, 'approvals.json', st => { Object.assign(st.items.find(i => i.id === ask), { state: 'answered', answer: 'Hold', answeredBy: 'rafiul', answeredAt: ago(0) }) })
  const r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'waiting', '--task', 'Still waiting.')
  assert.equal(r.code, 1)
  assert.match(r.err, new RegExp(`hold on ${ask} has lifted: ${ask}, which is now answered`))
  assert.match(r.err, /--state working/)
})

test('B2: re-filing a hold that has broken is refused with what changed', () => {
  const runId = newRun()
  assert.equal(hold(runId, 'mgr', 'th-test').code, 0)
  stale(runId, 'th-test', 40)
  const r = sb.run('status', '--run', runId, '--agent', 'mgr', '--state', 'waiting', '--task', 'Still waiting.')
  assert.equal(r.code, 1)
  assert.match(r.err, /hold on th-test has broken: th-test is stale, no heartbeat for 40 min/)
})

test('B2: an agent left in waiting with no hold on record cannot write any status but a way out of it', () => {
  const runId = newRun()
  editArmy(runId, a => { const m = a.agents.find(x => x.id === 'mgr'); m.state = 'waiting'; delete m.hold })
  for (const extra of [['--state', 'waiting'], ['--task', 'Waiting for the core head to sign off.']]) {
    const r = sb.run('status', '--run', runId, '--agent', 'mgr', ...extra)
    assert.equal(r.code, 1, `${extra.join(' ')} must be refused`)
    assert.match(r.err, /a hold must say what it waits on/)
  }
  assert.equal(sb.run('status', '--run', runId, '--agent', 'mgr', '--state', 'waiting', '--on', 'th-test').code, 0, 'naming the hold fixes it')
  editArmy(runId, a => { const m = a.agents.find(x => x.id === 'mgr'); delete m.hold })
  assert.equal(sb.run('status', '--run', runId, '--agent', 'mgr', '--state', 'working', '--task', 'Back on it.').code, 0, 'leaving the hold state is always allowed')
})

test('B2: a re-filed hold whose ref no longer exists is refused', () => {
  const runId = newRun()
  assert.equal(hold(runId, 'staff-b', 't1', 'blocked').code, 0)
  editArmy(runId, a => { a.tasks = a.tasks.filter(t => t.id !== 't1') })
  const r = sb.run('status', '--run', runId, '--agent', 'staff-b', '--state', 'blocked', '--note', 'still blocked')
  assert.equal(r.code, 1); assert.match(r.err, /hold on t1 has lifted: task t1 is gone/)
})

// =====================================================================================
// B7: no hold while the agent owes a verdict
// =====================================================================================

test('B7 (allowed): a head with nothing to rule on may wait; once it has ruled it may wait again', () => {
  const runId = newRun()
  assert.equal(hold(runId, 'th-test', 'mgr').code, 0)
  assert.equal(sb.run('status', '--run', runId, '--agent', 'th-test', '--state', 'working', '--task', 'Checking.').code, 0)
  report(runId, 'staff-a')
  assert.equal(sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'my rerun -> 5 pass').code, 0)
  assert.equal(hold(runId, 'th-test', 'mgr').code, 0)
})

test('B7: waiting or blocked is refused while reports addressed to the agent await its verdict, and lists them', () => {
  const runId = newRun()
  const a1 = report(runId, 'staff-a')
  const b1 = report(runId, 'staff-b')
  for (const args of [['--state', 'waiting', '--on', 'mgr'], ['--state', 'blocked', '--until', '30']]) {
    const r = sb.run('status', '--run', runId, '--agent', 'th-test', ...args)
    assert.equal(r.code, 1, args.join(' '))
    assert.match(r.err, /2 reports addressed to you await your verdict/)
    assert.ok(r.err.includes(a1) && r.err.includes(b1), r.err)
    assert.match(r.err, /You rule, then you wait/)
  }
  assert.notEqual(agentOf(runId, 'th-test').state, 'waiting')
})

test('B7 (allowed): a pause or a stop is still held over unruled reports, because it is Rafiul\'s', () => {
  const runId = newRun()
  report(runId, 'staff-a')
  assert.equal(sb.run('control', '--run', runId, '--paused', 'true').code, 0)
  assert.equal(hold(runId, 'th-test', 'pause').code, 0)
  assert.equal(sb.run('control', '--run', runId, '--stop', 'true').code, 0)
  assert.equal(hold(runId, 'th-test', 'stop', 'blocked').code, 0)
})

// =====================================================================================
// The regression case: section 2's timeline
// =====================================================================================

test('regression (section 2): a head that holds on its own verdict and then goes stale is reported, not waited on', () => {
  const runId = newRun()
  // 10:37:47Z: the staff report is filed and the task is in review; the head holds on it.
  assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', 'doing').code, 0)
  const rep = report(runId, 'staff-a', '--task', 't1')
  assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', 'review').code, 0)
  // Today the CLI refuses that hold outright (B1, and B7 because a report awaits it) ...
  const refused = hold(runId, 'th-test', 't1')
  assert.equal(refused.code, 1)
  assert.match(refused.err, /your own verdict/)
  // ... but a row written by an older CLI can still carry it. Load the run as it stood.
  editArmy(runId, a => {
    const h = a.agents.find(x => x.id === 'th-test')
    h.state = 'waiting'; h.hold = { on: 't1', kind: 'task', since: ago(17) }; h.lastBeat = ago(17)
    a.agents.find(x => x.id === 'mgr').state = 'waiting'
    a.agents.find(x => x.id === 'mgr').hold = { on: 'th-test', kind: 'agent', since: ago(10) }
  })
  stale(runId, 'th-test', 30)
  // Anyone alive runs gate: the system says so, rather than waiting.
  const g = sb.run('gate', '--run', runId)
  assert.equal(g.out, 'MANUAL\n')
  assert.match(g.err, /hold broken: th-test is waiting on t1.*th-test is stale/)
  assert.match(g.err, /hold broken: mgr is waiting on th-test.*th-test is stale/)
  const asks = brokenAsks(runId)
  assert.equal(asks.length, 2); assert.ok(asks.every(q => q.to === 'commander' && !q.risky))
  // The obligations view shows the stalled verdict, owed by a stale head.
  const { obligations: o } = owed(runId)
  const v = o.find(x => x.kind === 'verdict')
  assert.deepEqual([v.id, v.owedBy, v.liveness], [rep, 'th-test', 'stale'])
  // The head's next write in that hold is refused, so it cannot inherit it either.
  const re = sb.run('status', '--run', runId, '--agent', 'th-test', '--state', 'waiting', '--task', 'Waiting.')
  assert.equal(re.code, 1)
  // And the run cannot quietly close over it.
  assert.equal(sb.run('done', '--run', runId, '--msg', 'Closed.').code, 1)
})

// =====================================================================================
// B5: the sweep runs in gate and inbox, and the supervisor escalates a broken hold it saw twice
// =====================================================================================

test('B5: inbox runs the sweep too: a broken hold is printed on stderr and stdout stays the JSON array', () => {
  const runId = newRun()
  assert.equal(hold(runId, 'staff-a', 'th-test').code, 0)
  let r = sb.run('inbox', '--run', runId, '--agent', 'staff-a')
  assert.equal(r.err, ''); assert.deepEqual(JSON.parse(r.out), [])
  stale(runId, 'th-test', 40)
  r = sb.run('inbox', '--run', runId, '--agent', 'staff-a')
  assert.deepEqual(JSON.parse(r.out), [], 'stdout unchanged')
  assert.match(r.err, /hold broken: staff-a is waiting on th-test/)
  assert.equal(brokenAsks(runId).length, 1)
  assert.equal(sb.run('inbox', '--run', runId, '--agent', 'staff-b').err, '', 'inbox --agent sweeps only that agent\'s holds')
})

test('B5: the supervisor flags a broken hold, and escalates it to the commander the second time it sees it, once', async () => {
  const prevSkip = process.env.ARMY_SKIP_SKILL_CHECK
  process.env.ARMY_SKIP_SKILL_CHECK = '1'
  try {
    const lib = await import(path.join(sb.root, 'bin', 'supervisor-lib.mjs'))
    const sup = await import(path.join(sb.root, 'bin', 'supervise.mjs'))
    const runId = newRun()
    const esc = () => sb.events(runId).filter(e => /broken hold/.test(e.msg || '') && /escalated to the commander/.test(e.msg || ''))
    // allowed: a hold on a living agent is not flagged and never escalated
    assert.equal(hold(runId, 'mgr', 'th-test').code, 0)
    lib.tick({ root: sb.root, runId, fileAsk: () => null }); lib.tick({ root: sb.root, runId, fileAsk: () => null })
    assert.ok(!sup.analyse(path.join(sb.root, 'runs', runId)).issues.some(i => i.kind === 'broken-hold'))
    assert.equal(esc().length, 0)
    // broken: flagged high, escalated on the second sighting, once
    stale(runId, 'th-test', 40)
    const issues = sup.analyse(path.join(sb.root, 'runs', runId)).issues.filter(i => i.kind === 'broken-hold')
    assert.equal(issues.length, 1); assert.equal(issues[0].sev, 'high'); assert.equal(issues[0].who, 'mgr')
    lib.tick({ root: sb.root, runId, fileAsk: () => null })
    assert.equal(esc().length, 0, 'seen once: flagged, not yet escalated')
    lib.tick({ root: sb.root, runId, fileAsk: () => null })
    assert.equal(esc().length, 1, 'seen twice: escalated')
    const asks = brokenAsks(runId)
    assert.equal(asks.length, 1); assert.equal(asks[0].to, 'commander'); assert.equal(asks[0].risky, false)
    assert.match(esc()[0].msg, new RegExp(asks[0].id))
    lib.tick({ root: sb.root, runId, fileAsk: () => null })
    assert.equal(esc().length, 1, 'never escalated twice'); assert.equal(brokenAsks(runId).length, 1)
    assert.equal(agentOf(runId, 'mgr').state, 'waiting', 'the supervisor changes nobody\'s state')
  } finally {
    if (prevSkip === undefined) delete process.env.ARMY_SKIP_SKILL_CHECK; else process.env.ARMY_SKIP_SKILL_CHECK = prevSkip
  }
})

test('B6 (allowed): done still closes over an approval only Rafiul can answer, and records it; a routine ask an agent owes still refuses', () => {
  const runId = newRun()
  sb.run('task', '--run', runId, '--id', 't1', '--state', 'done')   // row 6: a task in todo is owed too
  const appr = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Deploy the dashboard to Vercel?', '--tags', 'deploy').out.trim()
  const clear = sb.run('done', '--run', runId, '--msg', 'Office closed. The deploy waits for Rafiul.')
  assert.equal(clear.code, 0, clear.err)
  assert.deepEqual(army(runId).closing.awaitingRafiul, [appr])
  const run2 = newRun()
  const q = sb.run('ask', '--run', run2, '--agent', 'staff-a', '--question', 'Retry the failed unit test?', '--tags', 'test', '--options', 'Retry|Skip').out.trim()
  const r = sb.run('done', '--run', run2, '--msg', 'Office closed.')
  assert.equal(r.code, 1); assert.match(r.err, new RegExp(`${q}.*owed by th-test`))
})

test('PROTOCOL section 4 (allowed): under autopilot an ask answered the moment it is filed can still be held on, and the sweep reports it lifted', () => {
  const runId = newRun()
  fs.writeFileSync(file(runId, 'control.json'), JSON.stringify({ autopilot: true, paused: false, stopRequested: false }))
  const ask = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Retry the failed unit test?', '--tags', 'test', '--options', 'Retry|Skip').out.trim()
  assert.equal(approvals(runId).find(x => x.id === ask).state, 'answered', 'autopilot answered it at once')
  const r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'waiting', '--on', ask, '--task', 'Waiting on a decision.')
  assert.equal(r.code, 0, r.err)
  assert.match(sb.run('gate', '--run', runId).err, /hold lifted: staff-a/)
})
