// docs/MISTAKES.md row 35: a head accepted work three minutes after its manager had asked for
// something more in it. The message carried no --task, so nothing held the accept.
//
// Run: node --test test/mistake-35.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())
const agent = (id, role, reportsTo) => ({ id, name: id, role, title: id, model: 'opus', reportsTo, designation: 'architect', skills: ['x'] })
function run() {
  const id = sb.newRun({ agents: [agent('commander', 'commander', null), agent('mgr', 'manager', 'commander'), agent('th-ux', 'tech-head', 'mgr'), agent('th-b', 'tech-head', 'mgr'), agent('staff-a', 'staff', 'th-ux')] })
  const r = sb.run('report', '--run', id, '--agent', 'staff-a', '--summary', 'The chart fits.', '--evidence', 'staff ran it', '--task', 't1')
  assert.equal(r.code, 0, r.err)
  return id
}
const msg = (id, from, to, ...more) => sb.run('msg', '--run', id, '--from', from, '--to', to, '--kind', 'order', '--question', 'Fold the wide card fault into your ruling.', ...more).out.trim()
const rule = (id, verdict = 'accepted') => sb.run('verdict', '--run', id, '--agent', 'staff-a', '--by', 'th-ux', '--verdict', verdict, '--evidence', 'I ran it: 5 pass', '--reason', 'The card is too wide.')
const verdictOf = (id) => sb.readRun(id, 'army.json').agents.find(a => a.id === 'staff-a').reports.at(-1).verdict

test('row 35: messages that are not an instruction to this head from above hold no accept', () => {
  const id = run()
  msg(id, 'staff-a', 'th-ux'); msg(id, 'th-b', 'th-ux'); msg(id, 'mgr', 'th-b'); msg(id, 'th-ux', 'mgr')
  const r = rule(id)
  assert.equal(r.code, 0, r.err)
})

test('row 35: a send-back is never held', () => {
  const id = run()
  msg(id, 'mgr', 'th-ux')
  const r = rule(id, 'changes-requested')
  assert.equal(r.code, 0, r.err)
})

for (const from of ['mgr', 'commander', 'rafiul']) {
  test(`row 35: an accept waits for an open message from ${from}, and the printed reply lifts it`, () => {
    const id = run()
    let m
    if (from === 'rafiul') {   // written by the dashboard, not the CLI
      m = 'msg-raf-test'
      fs.writeFileSync(path.join(sb.root, 'runs', id, 'messages.json'), JSON.stringify({ items: [{ id: m, at: new Date().toISOString(), from, to: 'th-ux', kind: 'question', question: 'Is the card narrower?', answer: null, answeredAt: null, state: 'open' }] }))
    } else m = msg(id, from, 'th-ux')
    const r = rule(id)
    assert.equal(r.code, 1, 'accepted over an open instruction')
    assert.match(r.err, new RegExp(`reply --run ${id} --agent th-ux --id ${m} --answer`))
    assert.equal(verdictOf(id), 'submitted')
    assert.equal(sb.run('reply', '--run', id, '--agent', 'th-ux', '--id', m, '--answer', 'It is in this ruling.').code, 0)
    assert.equal(rule(id).code, 0)
  })
}
