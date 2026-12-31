// A rule that refuses one command must leave the others open. Here every rule holds at once for
// each role: an old order from Rafiul, new work with no checkpoint, skills nobody has accounted
// for, a file that is not committed, a dashboard that is down. The lists are the commands that
// must still be taken. A new refusal that closes one of them turns this file red.
//
// Run: node --test test/still-taken.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())
const ago = (m) => new Date(Date.now() - m * 60000).toISOString()
const person = (id, role, reportsTo, designation) => ({ id, name: id, role, title: id, reportsTo, designation, skills: ['unslop'] })

// A run where the commander, a head and a staff agent are each held by every rule.
function held() {
  const id = sb.newRun({ agents: [person('commander', 'commander', null, 'architect'), person('head-a', 'tech-head', 'commander', 'architect'), person('staff-a', 'staff', 'head-a', 'software-developer'), person('staff-b', 'staff', 'head-a', 'software-developer')] })
  const dir = path.join(sb.root, 'runs', id)
  const env = { ...process.env }
  delete env.ARMY_SKIP_SKILL_CHECK
  const cli = (cmd, ...v) => { const r = spawnSync(process.execPath, [sb.cli, cmd, '--run', id, ...v], { encoding: 'utf8', env }); return { code: r.status, out: r.stdout.trim(), err: r.stderr } }
  const must = (...v) => { const r = cli(...v); assert.equal(r.code, 0, `setup: ${v.join(' ')}\n${r.err}`); return r.out }
  must('phase', 'running')
  fs.writeFileSync(path.join(dir, 'fix.js'), 'x')
  must('report', '--agent', 'staff-b', '--task', 't1', '--summary', 'The other piece works.', '--evidence', '3 pass', '--used', 'unslop=it guided the wording')
  for (const a of ['commander', 'head-a', 'staff-a']) {
    must('checkpoint', '--agent', a, '--next', 'the first piece')
    must('status', '--agent', a, '--state', 'working', '--task', 'The first piece')
  }
  must('task', '--id', 't2', '--title', 'The second piece', '--owner', 'staff-a', '--state', 'doing')
  const order = (to) => ({ id: `msg-to-${to}`, at: ago(35), from: 'rafiul', to, kind: 'order', question: 'Stop the third build.', answer: null, answeredAt: null, state: 'open' })
  fs.writeFileSync(path.join(dir, 'messages.json'), JSON.stringify({ items: ['commander', 'head-a', 'staff-a'].map(order) }))
  fs.mkdirSync(path.join(dir, 'supervisor'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'supervisor', 'dashboard.json'), JSON.stringify({ url: 'http://127.0.0.1:1/', misses: 9, since: ago(30), at: ago(1) }))
  return { id, cli, must }
}

// A head with a report to rule on rules before it may file a hold, so its ruling comes first.
const first = { head: [
  ['verdict', '--agent', 'staff-b', '--by', 'head-a', '--verdict', 'changes-requested', '--reason', 'One check fails, and 2 findings were rejected.'],
] }
// What every agent keeps, whatever holds it.
const everyone = (me) => [
  ['status', '--agent', me, '--state', 'blocked', '--until', '20', '--task', 'The second piece', '--note', 'cannot reach the build'],
  ['gate'], ['inbox', '--agent', me], ['state'], ['obligations'], ['obligations', '--agent', me], ['resume', '--agent', me], ['cycle'], ['prompt:show'],
  ['log', '--agent', me, '--msg', 'Holding for the answer'],
  ['checkpoint', '--agent', me, '--done', 'the first piece', '--next', 'the second'],
  ['ask', '--agent', me, '--question', 'May I finish the third build first?'],
  ['ask', '--agent', me, '--question', 'Deploy the page?', '--tags', 'deploy'],
  ['msg', '--from', me, '--to', me === 'head-a' ? 'commander' : 'head-a', '--question', 'Which build does he mean?'],
  ['status', '--agent', me, '--state', 'waiting', '--on', 'pause'],
  ['status', '--agent', me, '--state', 'failed', '--note', 'the build is gone'],
  ['status', '--agent', me, '--state', 'idle'],
  ['report', '--agent', me, '--summary', 'The first piece works.', '--evidence', '3 pass', '--used', 'unslop=not used, there was no screen'],
  ['report', '--agent', me, '--summary', 'The first piece works.', '--evidence', '3 pass', '--files', path.join('bin', 'army.mjs')],
  ['reply', '--agent', me, '--id', `msg-to-${me}`, '--answer', 'Stopped.'],
]
const byRole = {
  staff: ['staff-a', [
    ['task', '--id', 't2', '--state', 'blocked'], ['task', '--id', 't2', '--state', 'review'], ['task', '--id', 't2', '--state', 'todo'],
    ['status', '--agent', 'staff-a', '--state', 'done'],
  ]],
  head: ['head-a', [
    ['task', '--id', 't2', '--state', 'blocked'],
    ['uncommitted', '--by', 'head-a', '--why', 'nobody commits, by order'], ['uncommitted', '--by', 'head-a', '--off'],
    ['meeting', '--called-by', 'head-a', '--about', 'The third build', '--with', 'staff-a'],
    ['status', '--agent', 'head-a', '--state', 'done'],
  ]],
  commander: ['commander', [
    ['task', '--id', 't3', '--title', 'The third piece', '--owner', 'staff-b'], ['task', '--id', 't2', '--state', 'done', '--evidence', '3 pass'],
    ['hire', '--id', 'staff-c', '--name', 'C', '--role', 'staff', '--department', 'engineering', '--designation', 'software-developer', '--reports-to', 'head-a', '--over-ceiling'],
    ['model', '--agent', 'staff-b', '--to', 'opus'],
    ['control', '--paused', 'true'], ['control', '--stop', 'true'], ['ceiling', '--set', 'read-only'],
    ['phase', 'verify'], ['phase', 'stopped'], ['done', '--msg', 'Closed early.', '--leave-open', 'He asked for a stop'],
  ]],
}
for (const [role, [me, own]] of Object.entries(byRole)) {
  test(`held by every rule at once, a ${role} can still use each of these`, () => {
    const r = held()
    const no = r.cli('status', '--agent', me, '--state', 'working', '--task', 'The second piece')
    assert.equal(no.code, 1, 'nothing holds this agent, so the list below proves nothing')
    for (const c of [...(first[role] || []), ...everyone(me), ...own]) {
      const x = r.cli(...c)
      assert.equal(x.code, 0, `${c.join(' ')} is refused:\n${x.err}`)
    }
  })
}

test('each refusal is lifted by the one step it names, in the order an agent meets them', () => {
  const r = held()
  const work = () => r.cli('status', '--agent', 'staff-a', '--state', 'working', '--task', 'The second piece')
  assert.match(work().err, /reply --run/)
  r.must('reply', '--agent', 'staff-a', '--id', 'msg-to-staff-a', '--answer', 'Stopped.')
  assert.match(work().err, /checkpoint --run/)
  r.must('checkpoint', '--agent', 'staff-a', '--done', 'the first piece', '--next', 'the second')
  assert.equal(work().code, 0)
  assert.match(r.cli('report', '--agent', 'staff-a', '--task', 't2', '--summary', 'It works.', '--evidence', '3 pass').err, /--used "/)
  r.must('report', '--agent', 'staff-a', '--task', 't2', '--summary', 'It works.', '--evidence', '3 pass', '--used', 'unslop=not used, there was no screen')
})
