// r5 guards (staff-guards, run 2026-12-29-army-the-guards-close-what-is-open-count).
// Five refusals in bin/army.mjs, each tested in both directions: the legitimate use
// that must still work comes first, then the thing it must refuse.
//
//   r5-guard-done     `done` refused while an item from Rafiul is open; --leave-open
//   r5-guard-answers  `msg --answers <msgId>` closes like `reply`; inbox oldest-first with age
//   r5-guard-ceiling  stale heartbeats do not count as active; `stale` reports, never stops
//   r5-guard-hold     blocked/waiting needs --on <ref> or --until; gate/inbox print lifted holds
//   r5-guard-verdict  `verdict accepted` waits while an open ask/msg carries the task id
//
// Every run here lives in a temp sandbox (test/helpers.mjs), never the real runs/.
//
// Run: node --test test/guards.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox, REPO } from './helpers.mjs'

// A run moved to `running` would spawn a detached supervisor loop; these tests do not need one.
process.env.ARMY_SUPERVISOR = 'off'

const REAL_RUNS = path.join(REPO, 'runs')
const realRunNames = () => (fs.existsSync(REAL_RUNS) ? fs.readdirSync(REAL_RUNS) : [])
let realBefore
let sb
before(() => { realBefore = new Set(realRunNames()); sb = sandbox() })
after(() => {
  sb.cleanup()
  // Other agents may open real runs while this file runs, so the check is narrow:
  // nothing named like a sandbox run from this file appeared in the real runs/.
  const leaked = realRunNames().filter(n => !realBefore.has(n) && /test-project|guards-fixture/.test(n))
  assert.deepEqual(leaked, [], 'guards tests leaked a run into the real runs/')
})

const ROSTER = [
  { id: 'commander', name: 'Commander', role: 'commander', department: 'executive', designation: 'chief-of-staff', title: 'Commander', model: 'opus', reportsTo: null, skills: [] },
  { id: 'th-test', name: 'Test head', role: 'tech-head', designation: 'architect', title: 'Verifier', model: 'opus', reportsTo: 'commander', skills: ['code-review-and-quality'] },
  { id: 'staff-a', name: 'Staff A', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-test', skills: ['test-driven-development'] },
  { id: 'staff-b', name: 'Staff B', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-test', skills: ['test-driven-development'] },
]
const newRun = (s = sb) => s.newRun({ agents: ROSTER })
const file = (runId, f, s = sb) => path.join(s.root, 'runs', runId, f)
const readJ = (p, fb) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fb)
const army = (runId, s = sb) => readJ(file(runId, 'army.json', s))
const messages = (runId) => readJ(file(runId, 'messages.json'), { items: [] }).items
const approvals = (runId) => readJ(file(runId, 'approvals.json'), { items: [] }).items
const ago = (min) => new Date(Date.now() - min * 60000).toISOString()

// What the dashboard's /api/msg writes for Rafiul (dashboard/app/api/msg/route.ts).
let seq = 0
function rafiulSays(runId, { to = 'staff-a', kind = 'order', question = 'Please finish the work.', minutesAgo = 0, extra = {} } = {}) {
  const f = file(runId, 'messages.json')
  const store = readJ(f, { items: [] })
  const item = { id: `msg-guards${++seq}-test`, at: ago(minutesAgo), from: 'rafiul', to, kind, question, answer: null, answeredAt: null, state: 'open', ...extra }
  store.items.push(item)
  fs.writeFileSync(f, JSON.stringify(store, null, 2))
  return item.id
}
function editArmy(runId, fn, s = sb) {
  const a = army(runId, s); fn(a); fs.writeFileSync(file(runId, 'army.json', s), JSON.stringify(a, null, 2))
}
function editStore(runId, f, fn) {
  const p = file(runId, f); const st = readJ(p, { items: [] }); fn(st); fs.writeFileSync(p, JSON.stringify(st, null, 2))
}

// =====================================================================================
// r5-guard-done
// =====================================================================================

test('done: a run with nothing open from Rafiul still closes with --msg (an answered order and an open agent-to-agent question do not block)', () => {
  const runId = newRun()
  sb.run('task', '--run', runId, '--id', 't1', '--state', 'done')   // row 6: a task in todo is owed too
  const id = rafiulSays(runId, { minutesAgo: 30 })
  editStore(runId, 'messages.json', st => { const m = st.items.find(x => x.id === id); Object.assign(m, { answer: 'done', answeredAt: ago(1), repliedBy: 'staff-a', state: 'answered' }) })
  assert.equal(sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Did the tests pass?').code, 0)
  const r = sb.run('done', '--run', runId, '--msg', 'Office closed. Good work today.')
  assert.equal(r.code, 0, r.err)
  assert.equal(army(runId).phase, 'done')
  assert.equal(army(runId).closing.msg, 'Office closed. Good work today.')
  assert.equal(army(runId).closing.leftOpen, undefined, 'nothing was left open, so nothing is recorded as left open')
})

test('done: one open order from Rafiul refuses the close, names the id and its age, and writes nothing', () => {
  const runId = newRun()
  const id = rafiulSays(runId, { minutesAgo: 65 })
  const before = fs.readFileSync(file(runId, 'army.json'), 'utf8')
  const r = sb.run('done', '--run', runId, '--msg', 'Office closed.')
  assert.equal(r.code, 1, `done must be refused; got ${r.code}\n${r.out}${r.err}`)
  assert.match(r.err, new RegExp(id))
  assert.match(r.err, /65 min/)
  assert.match(r.err, /--leave-open/)
  assert.equal(fs.readFileSync(file(runId, 'army.json'), 'utf8'), before, 'army.json untouched by the refusal')
})

test('done: the refusal names every open item from Rafiul, oldest first', () => {
  const runId = newRun()
  const newer = rafiulSays(runId, { kind: 'question', minutesAgo: 3, to: 'staff-b' })
  const older = rafiulSays(runId, { kind: 'order', minutesAgo: 47 })
  const r = sb.run('done', '--run', runId, '--msg', 'Office closed.')
  assert.equal(r.code, 1)
  assert.match(r.err, /2 items from Rafiul are still open/)
  assert.ok(r.err.indexOf(older) > -1 && r.err.indexOf(newer) > r.err.indexOf(older), `both ids, oldest first:\n${r.err}`)
  assert.match(r.err, /47 min/)
  assert.match(r.err, /3 min/)
})

test('done --leave-open "<reason>" closes anyway and records the reason and the open ids in army.closing', () => {
  const runId = newRun()
  const a = rafiulSays(runId, { minutesAgo: 10 })
  const b = rafiulSays(runId, { minutesAgo: 5, kind: 'question' })
  const r = sb.run('done', '--run', runId, '--msg', 'Office closed.', '--leave-open', 'Rafiul said these two carry over to run 6')
  assert.equal(r.code, 0, r.err)
  const c = army(runId).closing
  assert.equal(army(runId).phase, 'done')
  assert.equal(c.msg, 'Office closed.')
  assert.equal(c.leftOpen.reason, 'Rafiul said these two carry over to run 6')
  assert.deepEqual(c.leftOpen.ids, [a, b])
  assert.equal(messages(runId).filter(x => x.state === 'open').length, 2, 'leaving them open does not close them')
})

test('done --leave-open with no reason is refused', () => {
  const runId = newRun()
  rafiulSays(runId)
  for (const v of [[], ['   ']]) {
    const r = sb.run('done', '--run', runId, '--msg', 'Office closed.', '--leave-open', ...v)
    assert.equal(r.code, 1, `--leave-open ${JSON.stringify(v)} must be refused`)
    assert.match(r.err, /--leave-open needs a reason/)
  }
  assert.notEqual(army(runId).phase, 'done')
})

test('phase done is not a way round the guard: refused while an item from Rafiul is open, and names it', () => {
  const runId = newRun()
  const id = rafiulSays(runId, { minutesAgo: 12 })
  const r = sb.run('phase', 'done', '--run', runId)
  assert.equal(r.code, 1)
  assert.match(r.err, new RegExp(id))
  assert.notEqual(army(runId).phase, 'done')
})

// =====================================================================================
// r5-guard-answers
// =====================================================================================

test('answers: reply --id still closes a message, with answer, answeredAt, repliedBy and state answered', () => {
  const runId = newRun()
  const id = rafiulSays(runId, { kind: 'question' })
  const r = sb.run('reply', '--run', runId, '--agent', 'staff-a', '--id', id, '--answer', 'Yes, all 12 pass.')
  assert.equal(r.code, 0, r.err)
  const m = messages(runId).find(x => x.id === id)
  assert.equal(m.state, 'answered'); assert.equal(m.answer, 'Yes, all 12 pass.'); assert.equal(m.repliedBy, 'staff-a'); assert.ok(m.answeredAt)
})

test('answers: msg without --answers is unchanged: a new open item for the recipient', () => {
  const runId = newRun()
  const r = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Which test fails?')
  assert.equal(r.code, 0, r.err)
  const m = messages(runId).find(x => x.id === r.out.trim())
  assert.equal(m.state, 'open'); assert.equal(m.from, 'th-test'); assert.equal(m.to, 'staff-a')
})

test('answers: msg --answers <msgId> closes the question exactly as reply does, and the record is identical in shape', () => {
  const runId = newRun()
  const viaReply = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'First question?').out.trim()
  const viaMsg = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Second question?').out.trim()
  assert.equal(sb.run('reply', '--run', runId, '--agent', 'staff-a', '--id', viaReply, '--answer', 'First answer.').code, 0)
  const r = sb.run('msg', '--run', runId, '--from', 'staff-a', '--answers', viaMsg, '--question', 'Second answer.')
  assert.equal(r.code, 0, r.err)
  assert.equal(r.out.trim(), viaMsg, 'prints the id it closed')
  const all = messages(runId)
  const a = all.find(x => x.id === viaReply); const b = all.find(x => x.id === viaMsg)
  assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort(), 'same fields as a reply-closed item')
  assert.equal(b.state, 'answered'); assert.equal(b.answer, 'Second answer.'); assert.equal(b.repliedBy, 'staff-a'); assert.ok(b.answeredAt)
  assert.equal(all.length, 2, 'an answer is not a new message: no third item was written')
  const ev = sb.events(runId).filter(e => e.kind === 'reply')
  assert.equal(ev.length, 2, 'both closes write the same reply event')
  assert.equal(ev[1].msg, 'staff-a answered: Second answer.')
})

test('answers: msg --answers also takes --answer for the text, and closes one of Rafiul\'s questions', () => {
  const runId = newRun()
  const id = rafiulSays(runId, { kind: 'question' })
  const r = sb.run('msg', '--run', runId, '--from', 'staff-a', '--answers', id, '--answer', 'It is fixed.')
  assert.equal(r.code, 0, r.err)
  const m = messages(runId).find(x => x.id === id)
  assert.equal(m.state, 'answered'); assert.equal(m.answer, 'It is fixed.')
})

test('answers: msg --answers is refused for a sender the item is not addressed to, an unknown id, or an item already answered', () => {
  const runId = newRun()
  const id = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Question for A?').out.trim()
  let r = sb.run('msg', '--run', runId, '--from', 'staff-b', '--answers', id, '--question', 'B butts in.')
  assert.equal(r.code, 1); assert.match(r.err, /addressed to staff-a/)
  assert.equal(messages(runId).find(x => x.id === id).state, 'open')
  r = sb.run('msg', '--run', runId, '--from', 'staff-a', '--answers', 'msg-nope', '--question', 'x')
  assert.equal(r.code, 1); assert.match(r.err, /no such message: msg-nope/)
  assert.equal(sb.run('msg', '--run', runId, '--from', 'staff-a', '--answers', id, '--question', 'A answers.').code, 0)
  r = sb.run('msg', '--run', runId, '--from', 'staff-a', '--answers', id, '--question', 'A answers twice.')
  assert.equal(r.code, 1); assert.match(r.err, /already answered/)
  assert.equal(messages(runId).find(x => x.id === id).answer, 'A answers.')
})

test('answers: a new msg to an agent that has an open question for the sender is refused, naming --answers (row 32)', () => {
  const runId = newRun()
  const id = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Is it done?').out.trim()
  const r = sb.run('msg', '--run', runId, '--from', 'staff-a', '--to', 'th-test', '--question', 'Answer to your question: yes.')
  assert.equal(r.code, 1, r.err)
  assert.match(r.err, new RegExp(`--answers ${id}`))
})

test('answers: inbox prints every open item oldest-first with its age in minutes', () => {
  const runId = newRun()
  const newest = rafiulSays(runId, { minutesAgo: 2 })
  const oldest = rafiulSays(runId, { minutesAgo: 90 })
  const middle = rafiulSays(runId, { minutesAgo: 30, kind: 'question' })
  rafiulSays(runId, { minutesAgo: 5, to: 'staff-b' })
  const r = sb.run('inbox', '--run', runId, '--agent', 'staff-a')
  assert.equal(r.code, 0, r.err)
  const items = JSON.parse(r.out)
  assert.deepEqual(items.map(x => x.id), [oldest, middle, newest])
  assert.deepEqual(items.map(x => x.ageMinutes), [90, 30, 2])
  const empty = sb.run('inbox', '--run', newRun(), '--agent', 'staff-a')
  assert.deepEqual(JSON.parse(empty.out), [], 'an empty inbox is still []')
})

// =====================================================================================
// r5-guard-ceiling
// =====================================================================================

// A run on disk with n agents in `state`, last heartbeat `minutesAgo` ago.
function fixtureRun(s, name, { n, state = 'working', minutesAgo = 0, phase = 'running', project = 'guards fixture', noBeat = false }) {
  const runId = `2026-12-29-guards-fixture-${name}`
  const dir = path.join(s.root, 'runs', runId)
  fs.mkdirSync(dir, { recursive: true })
  const at = ago(minutesAgo)
  fs.writeFileSync(path.join(dir, 'army.json'), JSON.stringify({
    runId, project, phase, createdAt: at, updatedAt: at, tasks: [],
    agents: Array.from({ length: n }, (_, i) => ({ id: `g${i}`, name: `G${i}`, role: 'staff', state, ...(noBeat ? {} : { lastBeat: at }) })),
  }))
  return runId
}
const hireOne = (s, runId, id = 'new-hire') => s.run('hire', '--run', runId, '--id', id, '--role', 'staff', '--department', 'engineering')

test('ceiling: eight living agents still refuse a ninth hire, and seven allow it', () => {
  const s = sandbox()
  try {
    const runId = newRun(s)
    fixtureRun(s, 'live7', { n: 7, minutesAgo: 1 })
    assert.equal(hireOne(s, runId, 'h1').code, 0, 'seven active, one more is allowed')
    const s2 = sandbox()
    try {
      const r2 = newRun(s2)
      fixtureRun(s2, 'live8', { n: 8, minutesAgo: 1 })
      const r = hireOne(s2, r2, 'h2')
      assert.equal(r.code, 1, `eight living agents must still refuse:\n${r.err}`)
      assert.match(r.err, /8 agents are active now/)
    } finally { s2.cleanup() }
  } finally { s.cleanup() }
})

test('ceiling: agents whose last heartbeat is older than the staleness window are not counted active', () => {
  const s = sandbox()
  try {
    const runId = newRun(s)
    fixtureRun(s, 'ghosts', { n: 20, minutesAgo: 18 * 60 })
    const r = hireOne(s, runId)
    assert.equal(r.code, 0, `20 ghosts 18 hours silent must not block a hire:\n${r.err}`)
  } finally { s.cleanup() }
})

test('ceiling: an active agent with no lastBeat ages from its run\'s updatedAt', () => {
  const s = sandbox()
  try {
    const runId = newRun(s)
    fixtureRun(s, 'nobeat-old', { n: 9, minutesAgo: 120, noBeat: true })
    assert.equal(hireOne(s, runId, 'h1').code, 0, 'old run, never beat: stale')
    fixtureRun(s, 'nobeat-new', { n: 9, minutesAgo: 0, noBeat: true })
    assert.equal(hireOne(s, runId, 'h2').code, 1, 'fresh run, never beat: still counted')
  } finally { s.cleanup() }
})

test('ceiling: when it still refuses, the refusal names the stale runs it did not count and how old they are', () => {
  const s = sandbox()
  try {
    const runId = newRun(s)
    fixtureRun(s, 'live8', { n: 8, minutesAgo: 1 })
    const ghost = fixtureRun(s, 'ghost', { n: 5, minutesAgo: 19 * 60 + 4 })
    const r = hireOne(s, runId)
    assert.equal(r.code, 1)
    assert.match(r.err, /8 agents are active now/)
    assert.match(r.err, new RegExp(`${ghost}.*19h 4m`))
    assert.match(r.err, /army stale/)
  } finally { s.cleanup() }
})

test('ceiling: `stale` lists each stale run with the exact phase stopped command and runs none of them', () => {
  const s = sandbox()
  try {
    const live = fixtureRun(s, 'live', { n: 2, minutesAgo: 1 })
    const ghost = fixtureRun(s, 'ghost', { n: 3, minutesAgo: 18 * 60 })
    const leak = fixtureRun(s, 'leak', { n: 2, state: 'done', minutesAgo: 6 * 60, project: 'r4 hours test' })
    const closed = fixtureRun(s, 'closed', { n: 2, minutesAgo: 48 * 60, phase: 'done' })
    const stopped = fixtureRun(s, 'stopped', { n: 2, minutesAgo: 48 * 60, phase: 'stopped' })
    const before = Object.fromEntries([live, ghost, leak, closed, stopped].map(id => [id, fs.readFileSync(path.join(s.root, 'runs', id, 'army.json'), 'utf8')]))
    const r = s.run('stale')
    assert.equal(r.code, 0, r.err)
    const cmd = (id) => `node ${fs.realpathSync(s.cli)} phase stopped --run ${id}`   // tmpdir is a symlink on macOS
    assert.ok(r.out.includes(cmd(ghost)), `exact command for the ghost run:\n${r.out}`)
    assert.ok(r.out.includes(cmd(leak)), `a leaked test fixture left running is listed too:\n${r.out}`)
    assert.match(r.out, new RegExp(`${ghost}.*18h 0m`))
    assert.match(r.out, /r4 hours test/)
    for (const id of [live, closed, stopped]) assert.ok(!r.out.includes(id), `${id} must not be listed`)
    assert.match(r.out, /Nothing was stopped/)
    for (const [id, raw] of Object.entries(before)) {
      assert.equal(fs.readFileSync(path.join(s.root, 'runs', id, 'army.json'), 'utf8'), raw, `${id} untouched`)
    }
  } finally { s.cleanup() }
})

test('ceiling: `stale` with nothing stale says so', () => {
  const s = sandbox()
  try {
    fixtureRun(s, 'live', { n: 2, minutesAgo: 1 })
    const r = s.run('stale')
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /No stale runs/)
  } finally { s.cleanup() }
})

// =====================================================================================
// r5-guard-hold
// =====================================================================================

const agentOf = (runId, id) => army(runId).agents.find(x => x.id === id)
const askId = (runId) => {
  const r = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'May I change the test file?', '--options', 'Hold for Rafiul|Yes')
  assert.equal(r.code, 0, r.err); return r.out.trim()
}

test('hold: waiting --on <askId>, blocked --on <taskId>, waiting --on <msgId>, waiting --on pause and blocked --until are all accepted and recorded', () => {
  const runId = newRun()
  const ask = askId(runId)
  let r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'waiting', '--task', 'Waiting on a decision.', '--on', ask)
  assert.equal(r.code, 0, r.err)
  assert.equal(agentOf(runId, 'staff-a').hold.on, ask); assert.equal(agentOf(runId, 'staff-a').hold.kind, 'ask')
  r = sb.run('status', '--run', runId, '--agent', 'staff-b', '--state', 'blocked', '--note', 'needs the other task', '--on', 't1')
  assert.equal(r.code, 0, r.err); assert.equal(agentOf(runId, 'staff-b').hold.kind, 'task')
  const m = rafiulSays(runId, { kind: 'question' })
  r = sb.run('status', '--run', runId, '--agent', 'th-test', '--state', 'waiting', '--on', m)
  assert.equal(r.code, 0, r.err); assert.equal(agentOf(runId, 'th-test').hold.kind, 'msg')
  r = sb.run('status', '--run', runId, '--agent', 'staff-b', '--state', 'waiting', '--note', 'holding on a pause', '--on', 'pause')
  assert.equal(r.code, 0, r.err); assert.equal(agentOf(runId, 'staff-b').hold.kind, 'pause')
  r = sb.run('status', '--run', runId, '--agent', 'commander', '--state', 'blocked', '--until', '30')
  assert.equal(r.code, 0, r.err)
  const until = Date.parse(agentOf(runId, 'commander').hold.until)
  assert.ok(Math.abs(until - (Date.now() + 30 * 60000)) < 60000, 'expiry is 30 minutes out')
})

test('hold: re-filing waiting on an existing hold (the ask:wait heartbeat) needs no new --on, and keeps the hold', () => {
  const runId = newRun()
  const ask = askId(runId)
  assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'waiting', '--on', ask).code, 0)
  const r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'waiting', '--task', 'Still waiting on the decision.')
  assert.equal(r.code, 0, r.err)
  assert.equal(agentOf(runId, 'staff-a').hold.on, ask)
})

test('hold: moving to working clears the hold', () => {
  const runId = newRun()
  assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'blocked', '--until', '10').code, 0)
  assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'working', '--task', 'Back on the build.').code, 0)
  assert.equal(agentOf(runId, 'staff-a').hold, undefined)
})

test('hold: blocked or waiting with nothing to wait on is refused, and the agent state is not changed', () => {
  const runId = newRun()
  for (const st of ['blocked', 'waiting']) {
    const r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', st, '--note', 'stuck')
    assert.equal(r.code, 1, `${st} with no --on/--until must be refused`)
    assert.match(r.err, /--on <msgId\|askId\|taskId\|(agentId\|)?pause\|stop>/)   // r5-live-b3 adds agentId
    assert.match(r.err, /--until/)
  }
  assert.notEqual(agentOf(runId, 'staff-a').state, 'blocked')
  assert.notEqual(agentOf(runId, 'staff-a').state, 'waiting')
})

test('hold: an --on that names nothing in the run, or an --until in the past or unreadable, is refused', () => {
  const runId = newRun()
  for (const [flag, v, why] of [['--on', 'msg-nope', /no message msg-nope/], ['--on', 'ask-nope', /no ask ask-nope/], ['--on', 'no-such-task', /no task, message or ask named no-such-task/],
    ['--until', '2020-01-01T00:00:00Z', /in the past/], ['--until', 'soonish', /--until/], ['--until', '0', /in the past/]]) {
    const r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'waiting', flag, v)
    assert.equal(r.code, 1, `${flag} ${v} must be refused`)
    assert.match(r.err, why)
  }
})

test('hold: gate prints a hold whose condition is met, on stderr, and its stdout word is unchanged', () => {
  const runId = newRun()
  const ask = askId(runId)
  assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'waiting', '--on', ask).code, 0)
  let g = sb.run('gate', '--run', runId)
  assert.equal(g.out, 'MANUAL\n'); assert.equal(g.err, '', 'an unmet hold prints nothing')
  editStore(runId, 'approvals.json', st => { const x = st.items.find(i => i.id === ask); Object.assign(x, { state: 'answered', answer: 'Yes', answeredBy: 'rafiul', answeredAt: ago(0) }) })
  g = sb.run('gate', '--run', runId)
  assert.equal(g.out, 'MANUAL\n', 'stdout is still exactly one word')
  assert.match(g.err, new RegExp(`staff-a.*${ask}.*answered`))
})

test('hold: inbox prints a hold whose expiry has passed, or whose task is done, for that agent', () => {
  const runId = newRun()
  assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'blocked', '--until', '5').code, 0)
  assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-b', '--state', 'blocked', '--on', 't1').code, 0)
  let r = sb.run('inbox', '--run', runId, '--agent', 'staff-a')
  assert.equal(r.err, ''); assert.deepEqual(JSON.parse(r.out), [])
  editArmy(runId, a => { a.agents.find(x => x.id === 'staff-a').hold.until = ago(1) })
  r = sb.run('inbox', '--run', runId, '--agent', 'staff-a')
  assert.match(r.err, /staff-a.*expired/)
  assert.deepEqual(JSON.parse(r.out), [], 'stdout stays the JSON array')
  assert.equal(sb.run('inbox', '--run', runId, '--agent', 'staff-b').err, '')
  assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', 'done', '--evidence', 'node --test -> 3 pass').code, 0)
  r = sb.run('inbox', '--run', runId, '--agent', 'staff-b')
  assert.match(r.err, /staff-b.*t1.*done/)
  assert.ok(!/staff-a/.test(r.err), 'inbox --agent prints only that agent\'s holds')
})

// =====================================================================================
// r5-guard-verdict
// =====================================================================================

const report = (runId, ...extra) => sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'The build works now.', '--evidence', 'node --test -> 5 pass', ...extra)
const accept = (runId) => sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'my rerun: node --test -> 5 pass')

test('verdict: accepting with no open instruction on the task works as before', () => {
  const runId = newRun()
  assert.equal(report(runId).code, 0)
  const r = accept(runId)
  assert.equal(r.code, 0, r.err)
  assert.equal(agentOf(runId, 'staff-a').reports.at(-1).verdict, 'accepted')
})

test('verdict: ask --task and msg --task store the task id; an unknown task id is refused', () => {
  const runId = newRun()
  const a = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'May I rename the file?', '--task', 't1')
  assert.equal(a.code, 0, a.err)
  assert.equal(approvals(runId).find(x => x.id === a.out.trim()).task, 't1')
  const m = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Rename it back.', '--kind', 'order', '--task', 't1')
  assert.equal(m.code, 0, m.err)
  assert.equal(messages(runId).find(x => x.id === m.out.trim()).task, 't1')
  for (const cmd of [['ask', '--agent', 'staff-a', '--question', 'Anything?'], ['msg', '--from', 'th-test', '--to', 'staff-a', '--question', 'Anything?']]) {
    const r = sb.run(cmd[0], '--run', runId, ...cmd.slice(1), '--task', 'nope')
    assert.equal(r.code, 1); assert.match(r.err, /--task nope is not a task/)
  }
})

test('verdict: accepted is refused while an open message carries the task id, and the refusal names it', () => {
  const runId = newRun()
  const m = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--kind', 'order', '--question', 'Also cover the empty case.', '--task', 't1').out.trim()
  assert.equal(report(runId).code, 0)
  const r = accept(runId)
  assert.equal(r.code, 1, `must be refused:\n${r.err}`)
  assert.match(r.err, new RegExp(m)); assert.match(r.err, /t1/)
  assert.equal(agentOf(runId, 'staff-a').reports.at(-1).verdict, 'submitted', 'the report is still unruled')
})

test('verdict: accepted is refused while an open ask carries the task id; Rafiul\'s open order with the task id blocks too', () => {
  const runId = newRun()
  const ask = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'May I skip the slow test?', '--task', 't1').out.trim()
  assert.equal(report(runId).code, 0)
  let r = accept(runId)
  assert.equal(r.code, 1); assert.match(r.err, new RegExp(ask))
  editStore(runId, 'approvals.json', st => { Object.assign(st.items.find(i => i.id === ask), { state: 'answered', answer: 'Hold for Rafiul', answeredBy: 'th-test', answeredAt: ago(0) }) })
  const order = rafiulSays(runId, { extra: { task: 't1' } })
  r = accept(runId)
  assert.equal(r.code, 1); assert.match(r.err, new RegExp(order))
})

test('verdict: a send-back is still allowed while the instruction is open, and accepting works once it is answered', () => {
  const runId = newRun()
  const m = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--kind', 'order', '--question', 'Add the edge case.', '--task', 't1').out.trim()
  assert.equal(report(runId).code, 0)
  const back = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'changes-requested', '--by', 'th-test', '--reason', 'The edge case is still missing. See the order.')
  assert.equal(back.code, 0, back.err)
  assert.equal(sb.run('reply', '--run', runId, '--agent', 'staff-a', '--id', m, '--answer', 'Added, see test 9.').code, 0)
  assert.equal(report(runId).code, 0)
  const r = accept(runId)
  assert.equal(r.code, 0, r.err)
})

test('verdict: an open item on another agent\'s task, or a task the report does not cover, does not block', () => {
  const runId = newRun()
  assert.equal(sb.run('task', '--run', runId, '--id', 't2', '--title', 'task two', '--owner', 'staff-b').code, 0)
  assert.equal(sb.run('task', '--run', runId, '--id', 't3', '--title', 'task three', '--owner', 'staff-a').code, 0)
  sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-b', '--question', 'How is task two?', '--task', 't2')
  const onT3 = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Start task three after.', '--task', 't3').out.trim()
  // Without --task the report covers every task staff-a owns, so t3's open item blocks.
  assert.equal(report(runId).code, 0)
  let r = accept(runId)
  assert.equal(r.code, 1); assert.match(r.err, new RegExp(onT3))
  // A report that names its task is ruled on that task only.
  assert.equal(report(runId, '--task', 't1').code, 0)
  assert.deepEqual(agentOf(runId, 'staff-a').reports.at(-1).tasks, ['t1'])
  r = accept(runId)
  assert.equal(r.code, 0, r.err)
})

// ---- round 1 (th-core): verdict --task was unvalidated and replaced the report's tasks.

test('verdict round 1: a verdict --task naming the report\'s own task is accepted once nothing is open (legitimate use)', () => {
  const runId = newRun()
  assert.equal(report(runId, '--task', 't1').code, 0)
  const r = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'my rerun: node --test -> 5 pass', '--task', 't1')
  assert.equal(r.code, 0, r.err)
})

test('verdict round 1: verdict --task naming a task that does not exist is refused, and the report stays unruled', () => {
  const runId = newRun()
  assert.equal(report(runId, '--task', 't1').code, 0)
  const r = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'my rerun: node --test -> 5 pass', '--task', 'nonexistent-task')
  assert.equal(r.code, 1, `must be refused:\n${r.err}`)
  assert.match(r.err, /--task nonexistent-task is not a task/)
  assert.equal(agentOf(runId, 'staff-a').reports.at(-1).verdict, 'submitted')
})

test('verdict round 1: verdict --task naming a real but different task adds to the report\'s tasks, so the open item on t2 still blocks', () => {
  const runId = newRun()
  assert.equal(sb.run('task', '--run', runId, '--id', 't2', '--title', 'task two', '--owner', 'staff-b').code, 0)
  const ask = sb.run('ask', '--run', runId, '--agent', 'th-test', '--question', 'May I change task two?', '--task', 't2').out.trim()
  assert.equal(sb.run('report', '--run', runId, '--agent', 'staff-b', '--summary', 'Task two works now.', '--evidence', 'node --test -> 2 pass', '--task', 't2').code, 0)
  for (const t of ['t1', 'nonexistent-task']) {
    const r = sb.run('verdict', '--run', runId, '--agent', 'staff-b', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'my rerun: node --test -> 2 pass', '--task', t)
    assert.equal(r.code, 1, `--task ${t} must not slip past the open ask on t2:\n${r.err}`)
  }
  const r = sb.run('verdict', '--run', runId, '--agent', 'staff-b', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'my rerun: node --test -> 2 pass', '--task', 't1')
  assert.match(r.err, new RegExp(ask))
  assert.equal(agentOf(runId, 'staff-b').reports.at(-1).verdict, 'submitted')
})

// ---- round 1 (th-core): reply re-closed an already-answered item.

test('reply round 1: reply on an open item still closes it (legitimate use)', () => {
  const runId = newRun()
  const id = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Is it green?').out.trim()
  const r = sb.run('reply', '--run', runId, '--agent', 'staff-a', '--id', id, '--answer', 'Green.')
  assert.equal(r.code, 0, r.err)
  assert.equal(messages(runId).find(x => x.id === id).state, 'answered')
})

test('reply round 1: reply on an item already answered is refused as msg --answers is, and the first answer stands', () => {
  const runId = newRun()
  const id = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Is it green?').out.trim()
  assert.equal(sb.run('reply', '--run', runId, '--agent', 'staff-a', '--id', id, '--answer', 'Green.').code, 0)
  const before = messages(runId).find(x => x.id === id)
  const r = sb.run('reply', '--run', runId, '--agent', 'staff-a', '--id', id, '--answer', 'Red, actually.')
  assert.equal(r.code, 1, `a second reply must be refused:\n${r.err}`)
  assert.match(r.err, /already answered/)
  assert.deepEqual(messages(runId).find(x => x.id === id), before, 'the item is unchanged')
})

// =====================================================================================
// QA round (qa-r5 FINDINGS P1 P2 P7 P8 P12), ruled in scope by the commander.
// =====================================================================================

const ZW = '\u200b'
// A legacy record: an agent already on file with a human id, written straight to
// army.json the way an older CLI (before P1) let `hire` write it.
function plantAgent(runId, id, extra = {}) {
  editArmy(runId, a => { a.agents.push({ id, name: 'Planted', role: 'tech-head', reportsTo: 'commander', state: 'idle', reports: [], counts: { done: 0, failed: 0 }, ...extra }) })
}

test('P1/P2: ordinary hire ids still work', () => {
  const runId = newRun()
  for (const id of ['staff-c', 'th-ux2', 'rafi-helper', 'qa-r5']) {
    // --over-ceiling: this shared sandbox holds many runs with fresh holds; the ceiling is not what is tested here.
    const r = sb.run('hire', '--run', runId, '--id', id, '--role', 'staff', '--department', 'engineering', '--reports-to', 'th-test', '--over-ceiling')
    assert.equal(r.code, 0, `${id}: ${r.err}`)
  }
})

test('P1/P2: hire refuses an id that is Rafiul or a human name in any spelling, an id with invisible characters, and an id that is not already in normal form', () => {
  const runId = newRun()
  for (const id of ['rafiul', 'rafiul-helper', 'Rafiul', 'RAFIUL', 'owner', 'rafiul ', `rafiul${ZW}`, `ra${ZW}fiul`, 'ｒａｆｉｕｌ', `staff${'\u200d'}-x`, 'Staff-C']) {
    const r = sb.run('hire', '--run', runId, '--id', id, '--role', 'staff', '--department', 'engineering', '--reports-to', 'th-test', '--over-ceiling')
    assert.equal(r.code, 1, `${JSON.stringify(id)} must be refused:\n${r.out}`)
    assert.match(r.err, /id .* is refused/)
  }
  assert.equal(army(runId).agents.length, ROSTER.length, 'nobody was hired')
})

test('P1/P2: plan --file goes through the same id rule', () => {
  const s = sandbox()
  try {
    assert.throws(() => s.newRun({ agents: [...ROSTER, { id: `Rafiul${ZW}`, name: 'R', role: 'staff', designation: 'software-developer', model: 'opus', reportsTo: 'th-test', skills: [] }] }), /refused/)
  } finally { s.cleanup() }
})

test('P2: msg --from refuses a look-alike of Rafiul even when an agent with that id is on file; a real agent still sends', () => {
  const runId = newRun()
  plantAgent(runId, `rafiul${ZW}`)
  const r = sb.run('msg', '--run', runId, '--from', `rafiul${ZW}`, '--to', 'staff-a', '--kind', 'order', '--question', 'Stop everything.')
  assert.equal(r.code, 1); assert.match(r.err, /forge a message from Rafiul/)
  assert.equal(sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Ready?').code, 0)
})

test('P1: verdict --by and reply --agent refuse a human id on file; the real head and the real addressee still work', () => {
  const runId = newRun()
  plantAgent(runId, 'rafiul')
  editArmy(runId, a => { a.agents.push({ id: 'staff-z', name: 'Z', role: 'staff', reportsTo: 'rafiul', state: 'idle', reports: [], counts: { done: 0, failed: 0 } }) })
  assert.equal(sb.run('report', '--run', runId, '--agent', 'staff-z', '--summary', 'The button is blue now.', '--evidence', 'npm test -> 3 pass').code, 0)
  let r = sb.run('verdict', '--run', runId, '--agent', 'staff-z', '--verdict', 'accepted', '--by', 'rafiul', '--evidence', 'I looked at it -> blue')
  assert.equal(r.code, 1, r.err); assert.match(r.err, /refused/)
  assert.equal(agentOf(runId, 'staff-z').reports.at(-1).verdict, 'submitted')
  const q = sb.run('msg', '--run', runId, '--from', 'staff-a', '--to', 'rafiul', '--question', 'Can I deploy now?').out.trim()
  r = sb.run('reply', '--run', runId, '--agent', 'rafiul', '--id', q, '--answer', 'Yes, deploy.')
  assert.equal(r.code, 1); assert.match(r.err, /refused/)
  assert.equal(messages(runId).find(x => x.id === q).state, 'open')
  // legitimate: the real chain
  assert.equal(report(runId).code, 0)
  assert.equal(accept(runId).code, 0)
  const m = sb.run('msg', '--run', runId, '--from', 'th-test', '--to', 'staff-a', '--question', 'Green?').out.trim()
  assert.equal(sb.run('reply', '--run', runId, '--agent', 'staff-a', '--id', m, '--answer', 'Green.').code, 0)
})

test('P2: answer --by, meeting --called-by and hire --assigned-by refuse a zero-width look-alike; and so is plain rafiul on --assigned-by', () => {
  const runId = newRun()
  const ask = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Which colour?', '--options', 'Blue|Red').out.trim()
  let r = sb.run('answer', '--run', runId, '--id', ask, '--answer', 'Blue', '--by', `rafiul${ZW}`)
  assert.equal(r.code, 1); assert.match(r.err, /forge a human approval/)
  plantAgent(runId, `rafiul${ZW}`)
  r = sb.run('meeting', '--run', runId, '--called-by', `rafiul${ZW}`, '--about', 'Sync', '--with', 'staff-a')
  assert.equal(r.code, 1); assert.match(r.err, /is a person, not an agent/)
  r = sb.run('hire', '--run', runId, '--id', 'staff-y', '--role', 'staff', '--department', 'engineering', '--assigned-by', `Rafiul${ZW}`, '--over-ceiling')
  assert.equal(r.code, 1); assert.match(r.err, /--assigned-by/)
  r = sb.run('hire', '--run', runId, '--id', 'staff-x', '--role', 'staff', '--department', 'engineering', '--assigned-by', 'rafiul', '--over-ceiling')
  assert.equal(r.code, 1); assert.match(r.err, /nothing on the CLI ever acts as Rafiul/)   // s-ids: from a shell nothing shows it was him
  assert.equal(agentOf(runId, 'staff-x'), undefined)
  r = sb.run('meeting', '--run', runId, '--called-by', 'th-test', '--about', 'Sync', '--with', 'staff-a')
  assert.equal(r.code, 0, r.err)
  const mt = army(runId).meetings.at(-1).id
  r = sb.run('meeting:close', '--run', runId, '--id', mt, '--outcome', 'Agreed.', '--by', `rafiul${ZW}`)
  assert.equal(r.code, 1); assert.match(r.err, /is a person/)
  r = sb.run('meeting:close', '--run', runId, '--id', mt, '--outcome', 'Agreed.', '--by', 'th-test')
  assert.equal(r.code, 0, r.err)
})

test('P12: done is refused for items from Rafiul spelled differently, or with a state that is not an answered marker', () => {
  const runId = newRun()
  const ids = [
    rafiulSays(runId, { extra: { from: 'Rafiul' } }),
    rafiulSays(runId, { extra: { from: `rafiul${ZW}` } }),
    rafiulSays(runId, { extra: { state: null } }),
    rafiulSays(runId, { extra: { state: 'OPEN' } }),
    rafiulSays(runId, { extra: { state: 'pending' } }),
  ]
  const r = sb.run('done', '--run', runId, '--msg', 'Bye.')
  assert.equal(r.code, 1)
  for (const id of ids) assert.match(r.err, new RegExp(id))
  assert.match(r.err, /5 items from Rafiul/)
})

test('P12: done is allowed when Rafiul\'s items carry an answered marker in any spelling, as reply writes it', () => {
  const runId = newRun()
  sb.run('task', '--run', runId, '--id', 't1', '--state', 'done')   // row 6: a task in todo is owed too
  rafiulSays(runId, { extra: { state: 'Answered' } })
  rafiulSays(runId, { extra: { state: 'closed' } })
  rafiulSays(runId, { extra: { state: null, answeredAt: ago(1), answer: 'done' } })
  const r = sb.run('done', '--run', runId, '--msg', 'Bye.')
  assert.equal(r.code, 0, r.err)
})

test('P7: every real phase is still accepted', () => {
  const runId = newRun()
  for (const p of ['running', 'verify', 'report', 'stopped']) {
    const r = sb.run('phase', p, '--run', runId)
    assert.equal(r.code, 0, `${p}: ${r.err}`)
    assert.equal(army(runId).phase, p)
  }
})

test('P7: an unknown phase name is refused, including case and space variants of done', () => {
  const runId = newRun()
  const was = army(runId).phase
  for (const p of ['Done', 'DONE', ' done', 'done ', 'wave-2', 'finished']) {
    const r = sb.run('phase', p, '--run', runId)
    assert.equal(r.code, 1, `${JSON.stringify(p)} must be refused`)
    assert.match(r.err, /not a phase/)
  }
  assert.equal(army(runId).phase, was)
})

test('P7: phase stopped with Rafiul\'s items open is allowed, and its event records the open ids', () => {
  const runId = newRun()
  const a = rafiulSays(runId, { minutesAgo: 10 })
  const b = rafiulSays(runId, { minutesAgo: 2, kind: 'question' })
  const r = sb.run('phase', 'stopped', '--run', runId)
  assert.equal(r.code, 0, r.err)
  assert.equal(army(runId).phase, 'stopped')
  const ev = sb.events(runId).filter(e => e.kind === 'phase').at(-1)
  assert.deepEqual(ev.leftOpen, [a, b])
  assert.match(ev.msg, new RegExp(`${a}.*${b}`))
  const clear = newRun()
  assert.equal(sb.run('phase', 'stopped', '--run', clear).code, 0)
  assert.equal(sb.events(clear).filter(e => e.kind === 'phase').at(-1).leftOpen, undefined, 'nothing open, nothing recorded')
})

test('P8: a huge --until is refused with a plain message, not a stack trace; a sane one still works', () => {
  const runId = newRun()
  for (const v of ['999999999999', '1e300', '99999-01-01T00:00:00Z']) {
    const r = sb.run('status', '--run', runId, '--agent', 'staff-b', '--state', 'waiting', '--until', v, '--task', 'Staff B waits.')
    assert.equal(r.code, 1, `${v} must be refused`)
    assert.doesNotMatch(r.err, /RangeError|at .*guards\.mjs/)
    assert.match(r.err, /--until/)
  }
  assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-b', '--state', 'waiting', '--until', '120', '--task', 'Staff B waits.').code, 0)
})

// =====================================================================================
// Round 2 (th-core): NFKC does not fold look-alike letters from other alphabets.
// Agent ids are ^[a-z0-9][a-z0-9-]*$, and every identity flag refuses anything else.
// =====================================================================================

const CYR = 'r\u0430fiul'          // Cyrillic а
const GRK = '\u03bfwner'           // Greek ο
const MIX = 'st\u0430ff-\u03b1'    // Cyrillic а and Greek α in one id
const LOOKALIKES = [CYR, GRK, MIX]

test('round 2: ordinary ASCII ids still hire and still act on every identity flag', () => {
  const runId = newRun()
  for (const id of ['staff-c', 'qa-x', 'rafi-helper', '9lives']) {
    const r = sb.run('hire', '--run', runId, '--id', id, '--role', 'staff', '--department', 'engineering', '--reports-to', 'th-test', '--over-ceiling')
    assert.equal(r.code, 0, `${id}: ${r.err}`)
  }
  assert.equal(sb.run('msg', '--run', runId, '--from', 'staff-c', '--to', 'staff-a', '--question', 'Ready?').code, 0)
  assert.equal(sb.run('report', '--run', runId, '--agent', 'staff-a', '--to', 'th-test', '--summary', 'The build works now.', '--evidence', 'node --test -> 5 pass').code, 0)
  assert.equal(sb.run('cost', '--run', runId, '--agent', 'staff-a', '--tokens', '10', '--source', 'the session meter', '--by', 'th-test').code, 0)
})

test('round 2: hire and plan --file refuse a Cyrillic, a Greek and a mixed-script look-alike id', () => {
  const runId = newRun()
  for (const id of [...LOOKALIKES, '-lead', 'staff_c', 'staff.c']) {
    const r = sb.run('hire', '--run', runId, '--id', id, '--role', 'staff', '--department', 'engineering', '--reports-to', 'th-test', '--over-ceiling')
    assert.equal(r.code, 1, `${JSON.stringify(id)} must be refused:\n${r.out}`)
    assert.match(r.err, /id .* is refused/)
  }
  assert.equal(army(runId).agents.length, ROSTER.length, 'nobody was hired')
  const s = sandbox()
  try {
    assert.throws(() => s.newRun({ agents: [...ROSTER, { id: CYR, name: 'R', role: 'staff', designation: 'software-developer', model: 'opus', reportsTo: 'th-test', skills: [] }] }), /refused/)
  } finally { s.cleanup() }
})

test('round 2: every identity flag refuses a look-alike value even when an agent with that id is on file', () => {
  for (const look of LOOKALIKES) {
    const runId = newRun()
    plantAgent(runId, look)
    editArmy(runId, a => { a.agents.push({ id: 'staff-z', name: 'Z', role: 'staff', reportsTo: look, state: 'idle', reports: [], counts: { done: 0, failed: 0 } }) })
    const tag = JSON.stringify(look)
    const no = (r, what) => { assert.equal(r.code, 1, `${what} ${tag} must be refused:\n${r.out}${r.err}`); assert.match(r.err, /not an ASCII agent id|is refused/, what) }

    no(sb.run('msg', '--run', runId, '--from', look, '--to', 'staff-a', '--kind', 'order', '--question', 'Stop everything.'), 'msg --from')
    const ask = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Which colour?', '--options', 'Blue|Red').out.trim()
    no(sb.run('answer', '--run', runId, '--id', ask, '--answer', 'Blue', '--by', look), 'answer --by')
    assert.equal(sb.run('report', '--run', runId, '--agent', 'staff-z', '--summary', 'The button is blue now.', '--evidence', 'npm test -> 3 pass').code, 0)
    no(sb.run('verdict', '--run', runId, '--agent', 'staff-z', '--verdict', 'accepted', '--by', look, '--evidence', 'I looked -> blue'), 'verdict --by')
    assert.equal(agentOf(runId, 'staff-z').reports.at(-1).verdict, 'submitted')
    const q = sb.run('msg', '--run', runId, '--from', 'staff-a', '--to', look, '--question', 'Can I deploy now?').out.trim()
    if (q) no(sb.run('reply', '--run', runId, '--agent', look, '--id', q, '--answer', 'Yes.'), 'reply --agent')
    no(sb.run('report', '--run', runId, '--agent', 'staff-a', '--to', look, '--summary', 'The build works now.', '--evidence', 'x'), 'report --to')
    no(sb.run('meeting', '--run', runId, '--called-by', look, '--about', 'Sync', '--with', 'staff-a'), 'meeting --called-by')
    no(sb.run('meeting', '--run', runId, '--called-by', 'th-test', '--about', 'Sync', '--with', `staff-a,${look}`), 'meeting --with')
    assert.equal(sb.run('meeting', '--run', runId, '--called-by', 'th-test', '--about', 'Sync', '--with', 'staff-a').code, 0)
    const mt = army(runId).meetings.at(-1).id
    no(sb.run('meeting:close', '--run', runId, '--id', mt, '--outcome', 'Agreed.', '--by', look), 'meeting:close --by')
    no(sb.run('cost', '--run', runId, '--agent', 'staff-a', '--tokens', '10', '--source', 'the session meter', '--by', look), 'cost --by')
    no(sb.run('hire', '--run', runId, '--id', 'staff-q', '--role', 'staff', '--department', 'engineering', '--assigned-by', look, '--over-ceiling'), 'hire --assigned-by')
    assert.equal(messages(runId).filter(m => m.from === look).length, 0, 'no message was written in the look-alike\'s name')
  }
})
