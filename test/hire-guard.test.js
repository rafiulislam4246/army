// s-hire (docs/PLAN-CONVERSATION.md section 7, S5; Rafiul's order msg-my8hc7ks-c22n):
// `army hire` adds somebody new to a run that is still going. On an id already on the run it
// used to exit 0 and wipe that agent's reports, task, note and ETA; on a finished run it
// added somebody nobody would start. Both are refused, and a refusal writes nothing at all.
//
// Run: node --test test/hire-guard.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

let sb
let realBefore
before(() => { realBefore = realTreeSnapshot(); sb = sandbox() })
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const ok = (r) => { assert.equal(r.code, 0, r.err); return r }
const hire = (runId, id, ...extra) => sb.run('hire', '--run', runId, '--id', id, '--name', 'Someone', '--role', 'staff',
  '--department', 'engineering', '--designation', 'software-developer', '--reports-to', 'th-test', ...extra)
const agent = (runId, id) => sb.readRun(runId, 'army.json').agents.find(x => x.id === id)

// Every file of the run, by name and content.
function bytes(runId) {
  const dir = path.join(sb.root, 'runs', runId)
  return fs.readdirSync(dir, { recursive: true }).sort()
    .filter(f => fs.statSync(path.join(dir, f)).isFile())
    .map(f => [f, fs.readFileSync(path.join(dir, f)).toString('base64')])
}
function refusedUnchanged(runId, act, ...patterns) {
  const was = bytes(runId)
  assert.ok(was.some(([f]) => f === 'army.json') && was.some(([f]) => f === 'events.ndjson'))
  const r = act()
  assert.equal(r.code, 1, `expected a refusal, got: ${r.out}`)
  for (const re of patterns) assert.match(r.err, re)
  assert.equal(r.out, '')
  assert.deepEqual(bytes(runId), was, 'a refused hire changed a file of the run')
}
function setPhase(runId, phase) {
  const f = path.join(sb.root, 'runs', runId, 'army.json')
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), phase }, null, 2))
}

// A run where staff-a has everything the old hire wiped.
function busyRun() {
  const runId = sb.newRun()
  ok(sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'The page loads now.', '--evidence', 'node --test -> 3 pass'))
  ok(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'working', '--task', 'Fixing the page', '--note', 'half way', '--eta', '30'))
  return runId
}

test('an ordinary hire still works, and touches nobody else', () => {
  const runId = busyRun()
  const was = agent(runId, 'staff-a')
  const r = ok(hire(runId, 'staff-new'))
  assert.match(r.out, /^staff-new: engineering/)
  const n = agent(runId, 'staff-new')
  assert.equal(n.state, 'idle')
  assert.equal(n.reportsTo, 'th-test')
  assert.deepEqual(agent(runId, 'staff-a'), was)
  assert.equal(sb.events(runId).filter(e => e.kind === 'hire' && e.agent === 'staff-new').length, 1)
})

test('an ordinary hire works in every phase that is not finished', () => {
  for (const phase of ['intake', 'recon', 'design', 'awaiting-go', 'running', 'verify', 'report']) {
    const runId = sb.newRun()
    setPhase(runId, phase)
    ok(hire(runId, 'staff-new', '--over-ceiling'))
    assert.ok(agent(runId, 'staff-new'), phase)
  }
})

test('hiring an id already on the run is refused, and every file stays byte for byte the same', () => {
  const runId = busyRun()
  refusedUnchanged(runId, () => hire(runId, 'staff-a'),
    /staff-a is already on this run/, /Nothing was changed/, /new id/, /army model|model --run/)
  const a = agent(runId, 'staff-a')
  assert.deepEqual([a.reports.length, a.state, a.task, a.note, a.etaMinutes], [1, 'working', 'Fixing the page', 'half way', 30])
})

// A finished agent is the likeliest one to be hired over, and has the most to lose.
test('it is refused whatever state the agent is in, finished included', () => {
  for (const state of ['idle', 'working', 'verifying', 'waiting', 'blocked', 'done', 'failed']) {
    const runId = busyRun()
    const f = path.join(sb.root, 'runs', runId, 'army.json')
    const army = JSON.parse(fs.readFileSync(f, 'utf8'))
    army.agents.find(x => x.id === 'staff-a').state = state
    fs.writeFileSync(f, JSON.stringify(army, null, 2))
    refusedUnchanged(runId, () => hire(runId, 'staff-a'), /staff-a is already on this run/)
    assert.equal(agent(runId, 'staff-a').reports.length, 1, state)
  }
})

test('no way of naming an existing agent gets round it', () => {
  const runId = busyRun()
  const re = /already on this run/
  // every flag set, past the ceiling, another role, another name, and an id made from the name
  refusedUnchanged(runId, () => hire(runId, 'staff-a', '--over-ceiling', '--title', 'T', '--model', 'opus', '--skills', 'x'), re)
  refusedUnchanged(runId, () => sb.run('hire', '--run', runId, '--id', 'staff-a', '--name', 'A', '--role', 'manager'), re)
  refusedUnchanged(runId, () => sb.run('hire', '--run', runId, '--name', 'Staff A', '--role', 'staff', '--department', 'engineering'), re)
  // through the company record
  ok(sb.run('company', '--add', '--id', 'staff-a', '--name', 'Staff A', '--department', 'engineering'))
  refusedUnchanged(runId, () => sb.run('hire', '--run', runId, '--employee', 'staff-a', '--role', 'staff'), re)
})

test('somebody hired a moment ago cannot be hired twice', () => {
  const runId = sb.newRun()
  ok(hire(runId, 'staff-new'))
  refusedUnchanged(runId, () => hire(runId, 'staff-new'), /already on this run/)
})

test('hiring on a finished run is refused, and every file stays byte for byte the same', () => {
  for (const phase of ['done', 'stopped']) {
    const runId = busyRun()
    setPhase(runId, phase)
    refusedUnchanged(runId, () => hire(runId, 'staff-new'), new RegExp(`this run is ${phase}`), /Nothing was changed/, /run:new/)
    refusedUnchanged(runId, () => hire(runId, 'staff-a'), new RegExp(`this run is ${phase}`))
    refusedUnchanged(runId, () => hire(runId, 'staff-new', '--over-ceiling'), new RegExp(`this run is ${phase}`))
  }
})

test('a run closed with `done` or `phase stopped` refuses too', () => {
  const a = sb.newRun()
  ok(sb.run('task', '--run', a, '--id', 't1', '--state', 'done'))   // row 6: a task in todo is owed too
  ok(sb.run('done', '--run', a, '--msg', 'finished'))
  refusedUnchanged(a, () => hire(a, 'staff-new'), /this run is done/)
  const b = sb.newRun()
  ok(sb.run('phase', 'stopped', '--run', b))
  refusedUnchanged(b, () => hire(b, 'staff-new'), /this run is stopped/)
})

test('a refusal on a live run does not start the supervisor, which would write to the run', () => {
  const runId = busyRun()
  setPhase(runId, 'running')
  const outer = process.env.ARMY_SUPERVISOR
  delete process.env.ARMY_SUPERVISOR
  try {
    const was = bytes(runId)
    assert.equal(hire(runId, 'staff-a').code, 1)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600)
    assert.deepEqual(bytes(runId), was)
  } finally { if (outer !== undefined) process.env.ARMY_SUPERVISOR = outer }
})

// The supervisor used to repair its own old record by hiring itself again. All that guarded
// it was ARMY_SUPERVISOR_SELF=1, which any shell can set, and it copied the name and
// --assigned-by it was given: a way to sign a record in Rafiul's name. It is gone.
const asSupervisor = (runId, ...extra) => {
  const r = spawnSync(process.execPath, [sb.cli, 'hire', '--run', runId, '--id', 'supervisor', '--role', 'qa',
    '--department', 'operations', '--skills', 'doubt-driven-development', ...extra],
  { cwd: sb.root, encoding: 'utf8', env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1', ARMY_SUPERVISOR: 'off', ARMY_SUPERVISOR_SELF: '1' } })
  return { code: r.status, out: r.stdout, err: r.stderr }
}
function withSupervisor(fields) {
  const runId = busyRun()
  const f = path.join(sb.root, 'runs', runId, 'army.json')
  const army = JSON.parse(fs.readFileSync(f, 'utf8'))
  army.agents.push({ ...army.agents.find(x => x.id === 'staff-a'), id: 'supervisor', role: 'qa', department: 'operations', ...fields })
  fs.writeFileSync(f, JSON.stringify(army, null, 2))
  return runId
}

test('nobody can sign the supervisor\'s record in Rafiul\'s name by hiring it again, marker or not', () => {
  for (const fields of [{ name: 'Supervisor (watcher)', assignedBy: null }, { name: 'Supervisor', assignedBy: 'rafiul' }]) {
    const runId = withSupervisor(fields)
    refusedUnchanged(runId, () => asSupervisor(runId, '--name', 'Rafiul', '--assigned-by', 'rafiul'), /supervisor is already on this run/, /Nothing was changed/)
    refusedUnchanged(runId, () => asSupervisor(runId, '--name', 'Supervisor (watcher)', '--reports-to', 'th-test', '--over-ceiling'), /supervisor is already on this run/)
  }
})

test('the supervisor marker opens nothing else: no other id, no finished run, and without it the id is refused', () => {
  const runId = withSupervisor({ name: 'Supervisor', assignedBy: null })
  refusedUnchanged(runId, () => sb.run('hire', '--run', runId, '--id', 'supervisor', '--name', 'X', '--role', 'qa', '--department', 'operations'), /only the supervisor hires itself/)
  process.env.ARMY_SUPERVISOR_SELF = '1'
  try { refusedUnchanged(runId, () => hire(runId, 'staff-a'), /already on this run/) } finally { delete process.env.ARMY_SUPERVISOR_SELF }
  setPhase(runId, 'done')
  refusedUnchanged(runId, () => asSupervisor(runId, '--name', 'Supervisor (watcher)'), /this run is done/)
})

test('help says what hire refuses', () => {
  const out = sb.run('help').out
  const body = out.slice(out.indexOf('  hire --run'), out.indexOf('  model --run'))
  assert.match(body, /refused/)
  assert.match(body, /already on the run/)
  assert.match(body, /done or stopped/)
})

// From the ruling on s-stale (31 Dec): a head nobody on the run answers to leaves the new
// person's reports with no one to rule on them.
test('hire takes a head who is on the run, and refuses one who is not, naming who is', () => {
  const runId = sb.newRun()
  ok(hire(runId, 'dev-1', '--over-ceiling'))
  ok(hire(runId, 'dev-2', '--reports-to', 'dev-1', '--over-ceiling'))
  refusedUnchanged(runId, () => hire(runId, 'dev-3', '--reports-to', 'th-gone', '--over-ceiling'),
    /--reports-to th-gone is refused/, /th-test, staff-a, dev-1, dev-2/, /hire th-gone first/)
})
