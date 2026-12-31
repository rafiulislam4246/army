// s-sup-orders (docs/proposals/2026-12-31-3.md): a manager's order to a head stood open for five
// hours, because the head's turn had ended and nobody else could see it. The one who sent it, the
// one it is for, the commander and `gate` now all print it from 15 minutes on. Nothing is refused.
//
// Run: node --test test/sup-orders.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())
const person = (id, role, reportsTo) => ({ id, name: id, role, title: id, model: 'opus', reportsTo, designation: 'architect', skills: ['x'] })
const run = () => sb.newRun({ agents: [person('commander', 'commander', null), person('mgr', 'manager', 'commander'), person('th-core', 'tech-head', 'mgr'), person('staff-a', 'staff', 'th-core')] })
function send(id, minutes, kind = 'order') {
  const m = sb.run('msg', '--run', id, '--from', 'mgr', '--to', 'th-core', '--kind', kind, '--question', 'Rerun the attacks, then rule.').out.trim()
  const f = path.join(sb.root, 'runs', id, 'messages.json')
  const st = JSON.parse(fs.readFileSync(f, 'utf8'))
  st.items.find(x => x.id === m).at = new Date(Date.now() - minutes * 60000).toISOString()
  fs.writeFileSync(f, JSON.stringify(st))
  return m
}
const log = (id, agent) => sb.run('log', '--run', id, '--agent', agent, '--msg', 'Working on it')

test('orders: a fresh or answered order, and a plain question between agents, print nothing', () => {
  const id = run()
  const m = send(id, 14); send(id, 60, 'question')
  for (const a of ['mgr', 'th-core', 'commander']) assert.equal(log(id, a).err, '')
  assert.equal(sb.run('reply', '--run', id, '--agent', 'th-core', '--id', m, '--answer', 'Ruled.').code, 0)
  assert.equal(log(id, 'mgr').err, '')
})

test('orders: the one who sent it sees it, with whether the other can still act; so do the commander and `gate`', () => {
  const id = run()
  const m = send(id, 317)
  for (const err of [log(id, 'mgr').err, log(id, 'commander').err, sb.run('gate', '--run', id).err]) {
    assert.match(err, new RegExp(`mgr's order to th-core.*317|mgr's order to th-core.*5h 17m`))
    assert.match(err, new RegExp(m))
    assert.match(err, /th-core is (alive|stale|gone), last beat/)
  }
  assert.equal(log(id, 'staff-a').err, '')
})

test('orders: from 15 minutes on it is shown', () => {
  const id = run()
  const m = send(id, 15)
  assert.match(log(id, 'mgr').err, new RegExp(m))
})

test('orders: the one it is for gets the reply to type, and nothing they do is refused', () => {
  const id = run()
  const m = send(id, 60)
  const r = sb.run('status', '--run', id, '--agent', 'th-core', '--state', 'working', '--task', 'Rerunning the attacks')
  assert.equal(r.code, 0, r.err)
  assert.match(r.err, new RegExp(`reply --run ${id} --agent th-core --id ${m} --answer`))
})

test('orders: it goes on the record once, and reading commands write nothing', () => {
  const id = run()
  const m = send(id, 60)
  const kept = () => sb.events(id).filter(e => e.notice === m).length
  sb.run('gate', '--run', id); sb.run('state', '--run', id); sb.run('inbox', '--run', id, '--agent', 'th-core')
  assert.equal(kept(), 0)
  log(id, 'mgr'); log(id, 'th-core')
  assert.equal(kept(), 1)
})

test('orders: the run closes as before', () => {
  const id = run()
  send(id, 60)
  assert.equal(sb.run('task', '--run', id, '--id', 't1', '--state', 'done', '--evidence', 'ran it').code, 0)
  const r = sb.run('done', '--run', id, '--msg', 'Office closed.')
  assert.equal(r.code, 0, r.err)
})
