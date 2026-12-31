// docs/MISTAKES.md row 30: Rafiul's order stood open for 35 minutes while the commander went
// on filing `status`, `log` and `task`. New work now waits for the answer; answering, asking,
// checkpointing, reporting a block and stopping do not.
//
// Run: node --test test/mistake-30.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())
const ago = (m) => new Date(Date.now() - m * 60000).toISOString()

// What the dashboard's /api/msg writes when Rafiul sends something.
let n = 0
function rafiul(id, to, minutes, kind = 'order') {
  const f = path.join(sb.root, 'runs', id, 'messages.json')
  const st = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { items: [] }
  const m = { id: `msg-raf${++n}-test`, at: ago(minutes), from: 'rafiul', to, kind, question: 'Stop the third build.', answer: null, answeredAt: null, state: 'open' }
  st.items.push(m)
  fs.writeFileSync(f, JSON.stringify(st))
  return m.id
}
const status = (id, agent, ...more) => sb.run('status', '--run', id, '--agent', agent, '--task', 'Building', ...more)
const board = (id, agent) => sb.readRun(id, 'army.json').agents.find(a => a.id === agent)

test('row 30: the way out works: ask, checkpoint, log, report, blocked, waiting, failed and done are all taken', () => {
  const id = sb.newRun()
  rafiul(id, 'staff-a', 35)
  const ask = sb.run('ask', '--run', id, '--agent', 'staff-a', '--question', 'May I finish the third build first?')
  assert.equal(ask.code, 0, ask.err)
  for (const c of [
    ['checkpoint', '--agent', 'staff-a', '--next', 'answer him'],
    ['log', '--agent', 'staff-a', '--msg', 'Reading the order'],
    ['report', '--agent', 'staff-a', '--summary', 'The first part works.', '--evidence', 'node --test, 3 pass'],
    ['status', '--agent', 'staff-a', '--state', 'blocked', '--until', '20', '--note', 'cannot reach the build'],
    ['status', '--agent', 'staff-a', '--state', 'waiting', '--on', ask.out.trim()],
    ['status', '--agent', 'staff-a', '--state', 'failed'],
    ['status', '--agent', 'staff-a', '--state', 'done'],
  ]) {
    const r = sb.run(...c, '--run', id)
    assert.equal(r.code, 0, `${c.join(' ')} is refused:\n${r.err}`)
  }
})

test('row 30: a new order, a question, and an order to somebody else hold nobody up', () => {
  const id = sb.newRun()
  rafiul(id, 'staff-a', 9)
  rafiul(id, 'staff-a', 60, 'question')
  rafiul(id, 'th-test', 60)
  assert.equal(status(id, 'staff-a', '--state', 'working').code, 0)
})

test('row 30: with an order 35 minutes old, new work is refused, nothing is written, and the printed command lifts it', () => {
  const id = sb.newRun()
  assert.equal(status(id, 'staff-a', '--state', 'working').code, 0)
  const was = JSON.stringify(board(id, 'staff-a'))
  const m = rafiul(id, 'staff-a', 35)
  for (const more of [['--state', 'working'], ['--state', 'verifying'], []]) {   // the last is a plain heartbeat
    const r = status(id, 'staff-a', ...more)
    assert.equal(r.code, 1, `taken: ${more.join(' ')}`)
    assert.match(r.err, new RegExp(`${m}.*35 min`))
    assert.match(r.err, new RegExp(`reply --run ${id} --agent staff-a --id ${m} --answer`))
    assert.match(r.err, new RegExp(`ask --run ${id} --agent staff-a --question`))
  }
  assert.equal(JSON.stringify(board(id, 'staff-a')), was)
  assert.equal(sb.run('reply', '--run', id, '--agent', 'staff-a', '--id', m, '--answer', 'Stopped.').code, 0)
  assert.equal(status(id, 'staff-a', '--state', 'working').code, 0)
})

test('row 30: it waits from 10 minutes, names every old order, and one answer is not enough for two', () => {
  const id = sb.newRun()
  const a = rafiul(id, 'staff-a', 10), b = rafiul(id, 'staff-a', 20)
  const r = status(id, 'staff-a', '--state', 'working')
  assert.equal(r.code, 1)
  assert.ok(r.err.includes(a) && r.err.indexOf(b) < r.err.indexOf(a), 'oldest first, both named')
  sb.run('reply', '--run', id, '--agent', 'staff-a', '--id', b, '--answer', 'Done.')
  assert.equal(status(id, 'staff-a', '--state', 'working').code, 1)
})

test('row 30: the old commands that are still taken leave a warning on the record, once', () => {
  const id = sb.newRun()
  const m = rafiul(id, 'staff-a', 35)
  for (const c of [['log', '--agent', 'staff-a', '--msg', 'Carrying on'], ['task', '--id', 't1', '--state', 'doing'], ['log', '--agent', 'staff-a', '--msg', 'Still here']]) {
    const r = sb.run(...c, '--run', id)
    assert.equal(r.code, 0, r.err)
    assert.match(r.err, new RegExp(`Rafiul's order.*${m}`), `${c[0]} passes in silence`)
  }
  const kept = sb.events(id).filter(e => e.notice === m)
  assert.equal(kept.length, 1)
  assert.equal(kept[0].level, 'warn')
  assert.equal(kept[0].agent, null, 'it must not read as a sign of life from the agent')
})

test('row 30: an order whose date nobody can read counts as late: it is shown, and holds new work', () => {
  for (const at of ['yesterday', null, undefined]) {
    const id = sb.newRun()
    const m = rafiul(id, 'staff-a', 0)
    const f = path.join(sb.root, 'runs', id, 'messages.json')
    const st = JSON.parse(fs.readFileSync(f, 'utf8'))
    st.items[0].at = at
    fs.writeFileSync(f, JSON.stringify(st))
    assert.match(sb.run('log', '--run', id, '--agent', 'staff-a', '--msg', 'Carrying on').err, new RegExp(`has waited an unknown time.*${m}`))
    const r = status(id, 'staff-a', '--state', 'working')
    assert.equal(r.code, 1, `an order dated ${at} holds nothing`)
    assert.match(r.err, new RegExp(`reply --run ${id} --agent staff-a --id ${m}`))
  }
})
