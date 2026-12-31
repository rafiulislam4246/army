// s-sup-questions (docs/proposals/2026-12-31-1.md and -2.md): Rafiul's questions stood open for
// up to six hours. One open five minutes or more is now printed by the commands people run, and
// a successor reads it before anything else.
//
// Run: node --test test/sup-questions.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())
const ago = (m) => new Date(Date.now() - m * 60000).toISOString()
const AGENTS = [
  { id: 'commander', name: 'Commander', role: 'commander', title: 'Commander', model: 'opus', reportsTo: null, designation: 'architect', skills: ['x'] },
  { id: 'th-test', name: 'Head', role: 'tech-head', title: 'Head', model: 'opus', reportsTo: 'commander', designation: 'architect', skills: ['x'] },
  { id: 'staff-a', name: 'A', role: 'staff', title: 'A', model: 'opus', reportsTo: 'th-test', designation: 'software-developer', skills: ['x'] },
  { id: 'staff-b', name: 'B', role: 'staff', title: 'B', model: 'opus', reportsTo: 'th-test', designation: 'software-developer', skills: ['x'] },
]
const run = () => sb.newRun({ agents: AGENTS })
let n = 0
function put(id, m) {
  const f = path.join(sb.root, 'runs', id, 'messages.json')
  const st = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { items: [] }
  const item = { id: `msg-q${++n}-test`, from: 'rafiul', to: 'staff-a', kind: 'question', question: 'Why is the migration still open', answer: null, answeredAt: null, state: 'open', ...m, at: ago(m.min) }
  st.items.push(item)
  fs.writeFileSync(f, JSON.stringify(st))
  return item.id
}
const log = (id, agent) => sb.run('log', '--run', id, '--agent', agent, '--msg', 'Working on it')

test('questions: nothing is printed while it is under five minutes old, or once it is answered', () => {
  const id = run()
  const q = put(id, { min: 4 })
  assert.equal(log(id, 'staff-a').err, '')
  assert.equal(sb.run('gate', '--run', id).err, '')
  const old = put(id, { min: 60 })
  for (const m of [q, old]) assert.equal(sb.run('reply', '--run', id, '--agent', 'staff-a', '--id', m, '--answer', 'It is closed now.').code, 0)
  assert.equal(log(id, 'staff-a').err, '')
})

test('questions: open five minutes, the one it is for sees it on every command with the reply to type, and work goes on', () => {
  const id = run()
  const q = put(id, { min: 5 })
  for (const c of [['status', '--agent', 'staff-a', '--state', 'working', '--task', 'Building'], ['log', '--agent', 'staff-a', '--msg', 'Here'], ['checkpoint', '--agent', 'staff-a', '--next', 'go on']]) {
    const r = sb.run(...c, '--run', id)
    assert.equal(r.code, 0, r.err)
    assert.match(r.err, /Rafiul's question.*5 min.*Why is the migration still open/)
    assert.match(r.err, new RegExp(`reply --run ${id} --agent staff-a --id ${q} --answer`))
  }
})

test('questions: the commander and `gate` see it too, a colleague does not', () => {
  const id = run()
  const q = put(id, { min: 30 })
  assert.match(log(id, 'commander').err, new RegExp(q))
  const g = sb.run('gate', '--run', id)
  assert.match(g.err, new RegExp(q))
  assert.equal(g.out.trim(), 'MANUAL', 'gate still prints one word')
  assert.equal(log(id, 'staff-b').err, '')
})

test('questions: for an agent that has finished, the commander gets the reply only the commander may file', () => {
  const id = run()
  assert.equal(sb.run('status', '--run', id, '--agent', 'staff-a', '--state', 'done').code, 0)
  const q = put(id, { min: 30 })
  assert.match(log(id, 'commander').err, new RegExp(`reply --run ${id} --agent commander --id ${q} --answer`))
  assert.equal(sb.run('reply', '--run', id, '--agent', 'commander', '--id', q, '--answer', 'It landed at noon.').code, 0)
})

test('questions: a long queue prints five and says how many more, his before the agents\' orders', () => {
  const id = run()
  put(id, { min: 90, from: 'th-test', kind: 'order' })
  for (let i = 0; i < 6; i++) put(id, { min: 30 + i })
  const lines = log(id, 'staff-a').err.trim().split('\n')
  assert.equal(lines.length, 6)
  assert.ok(lines.slice(0, 5).every(l => /Rafiul's question/.test(l)))
  assert.match(lines[5], /2 more.*inbox --run/)
})

test('questions: `resume` puts his open items before the role, the objective and the checkpoint, whatever their age', () => {
  const id = run()
  fs.mkdirSync(path.join(sb.root, 'roles', 'software-developer'), { recursive: true })
  fs.writeFileSync(path.join(sb.root, 'roles', 'software-developer', 'ROLE.md'), '# Software Developer\n')
  assert.doesNotMatch(sb.run('resume', '--run', id, '--agent', 'staff-a').out, /Answer these first/)
  const order = put(id, { min: 90, from: 'th-test', kind: 'order', question: 'Rerun the attacks' })
  const q = put(id, { min: 1 })
  put(id, { min: 30, to: 'staff-b', question: 'For somebody else' })
  const out = sb.run('resume', '--run', id, '--agent', 'staff-a').out
  const at = (s) => { const i = out.indexOf(s); assert.ok(i > 0, `missing: ${s}`); return i }
  assert.ok(at('## Answer these first') < at(q) && at(q) < at(order) && at(order) < at('## The objective') && at(order) < at('## Your role'))
  assert.match(out, new RegExp(`reply --run ${id} --agent staff-a --id ${q} --answer`))
  assert.doesNotMatch(out, /For somebody else/)
})

test('questions: a damaged message file stops neither work nor a successor', () => {
  const id = run()
  fs.writeFileSync(path.join(sb.root, 'runs', id, 'messages.json'), '{broken')
  assert.equal(sb.run('status', '--run', id, '--agent', 'staff-a', '--state', 'working', '--task', 'Building').code, 0)
  assert.equal(sb.run('resume', '--run', id, '--agent', 'staff-a').code, 0)
  assert.notEqual(sb.run('inbox', '--run', id, '--agent', 'staff-a').code, 0, 'the damage is still reported')
})
