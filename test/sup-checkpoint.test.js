// docs/proposals/2026-12-30-3.md, approved by Rafiul on 30 December 2026: a second
// `status --state working` on a new task waits until a checkpoint was filed for the last one.
//
// Run: node --test test/sup-checkpoint.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())

function run() {
  const id = sb.newRun()
  const cli = (cmd, ...v) => sb.run(cmd, '--run', id, ...v)
  const work = (task, ...more) => cli('status', '--agent', 'staff-a', '--state', 'working', ...(task ? ['--task', task] : []), ...more)
  const ok = (r, why = '') => assert.equal(r.code, 0, `${why}\n${r.err}`)
  const save = () => ok(cli('checkpoint', '--agent', 'staff-a', '--done', 'the last one', '--next', 'the new one'))
  const file = path.join(sb.root, 'runs', id, 'army.json')
  const edit = (f) => { const a = JSON.parse(fs.readFileSync(file, 'utf8')); f(a, a.agents.find(x => x.id === 'staff-a')); fs.writeFileSync(file, JSON.stringify(a)) }
  const order = (oid, to = 'staff-a', from = 'rafiul', kind = 'order') => {
    const f = path.join(sb.root, 'runs', id, 'messages.json')
    const s = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { items: [] }
    s.items.push({ id: oid, at: new Date().toISOString(), from, to, kind, question: 'Do this now.', answer: 'Started.', answeredAt: new Date().toISOString(), state: 'answered' })
    fs.writeFileSync(f, JSON.stringify(s))
  }
  return { id, cli, work, ok, save, edit, order }
}

test('checkpoint: the first task, the same task, its progress and a bare heartbeat all pass', () => {
  const r = run()
  r.ok(r.work('Building the login page'))
  r.ok(r.work('Building the login page', '--eta', '10'))
  r.ok(r.work('building the login page.'))
  r.ok(r.work('Building the login page; 3 of 5 tests pass'))
  r.ok(r.work('Building the login page. The last test is running'))
  r.ok(r.work(null))
  r.ok(r.cli('status', '--agent', 'staff-a', '--state', 'verifying'))
  r.ok(r.work('Building the login page'))
})

test('checkpoint: new work without one is refused, nothing is written, and the printed command lifts it', () => {
  const r = run()
  r.ok(r.work('Building the login page'))
  const before = JSON.stringify(sb.readRun(r.id, 'army.json'))
  const no = r.work('Building the report page')
  assert.equal(no.code, 1, 'the second task was taken')
  assert.equal(JSON.stringify(sb.readRun(r.id, 'army.json')), before)
  const cmd = new RegExp(`checkpoint --run ${r.id} --agent staff-a --done "([^"]+)" --next "([^"]+)"`).exec(no.err)
  assert.ok(cmd, no.err)
  r.ok(r.cli('checkpoint', '--agent', 'staff-a', '--done', cmd[1], '--next', cmd[2]))
  r.ok(r.work('Building the report page'))
  assert.equal(r.work('Building the profile page').code, 1, 'a checkpoint covers one change of task, not all that follow')
})

test('checkpoint: no way round it by leaving out --state, or by ending the turn in between', () => {
  const r = run()
  r.ok(r.work('Building the login page'))
  assert.equal(r.cli('status', '--agent', 'staff-a', '--task', 'Building the report page').code, 1)
  r.ok(r.cli('status', '--agent', 'staff-a', '--state', 'done'))
  assert.equal(r.work('Building the report page').code, 1)
})

test('checkpoint: blocked, waiting, failed, done, report, ask and log are not held up', () => {
  const r = run()
  r.ok(r.work('Building the login page'))
  r.ok(r.cli('status', '--agent', 'staff-a', '--state', 'blocked', '--until', '20', '--task', 'Waiting for the key'))
  r.ok(r.cli('status', '--agent', 'staff-a', '--state', 'waiting', '--until', '20'))
  r.ok(r.cli('log', '--agent', 'staff-a', '--msg', 'Still waiting'))
  r.ok(r.cli('ask', '--agent', 'staff-a', '--question', 'Which key is it?'))
  r.ok(r.cli('report', '--agent', 'staff-a', '--summary', 'The page works.', '--evidence', '3 pass'))
  r.ok(r.cli('status', '--agent', 'staff-a', '--state', 'failed'))
  r.ok(r.cli('status', '--agent', 'staff-a', '--state', 'done'))
})

test('checkpoint: a fresh session starts its first task after resume, and one resume covers one task', () => {
  const r = run()
  r.ok(r.work('Building the login page'))
  r.ok(r.cli('resume', '--agent', 'th-test'))
  assert.equal(r.work('Building the report page').code, 1, 'somebody else took over, not this one')
  r.ok(r.cli('resume', '--agent', 'staff-a'))
  r.ok(r.work('Building the report page'))
  assert.equal(r.work('Building the profile page').code, 1)
})

test('checkpoint: work Rafiul ordered passes once for each order; an order from an agent, or his question, does not', () => {
  const r = run()
  r.ok(r.work('Building the login page'))
  r.order('msg-a', 'staff-a', 'th-test'); r.order('msg-q', 'staff-a', 'rafiul', 'question')
  assert.equal(r.work('Building the report page').code, 1)
  r.order('msg-1')
  r.ok(r.work('Building the report page'))
  assert.equal(r.work('Building the profile page').code, 1, 'one order opened two tasks')
  r.order('msg-2', 'th-test')
  assert.equal(r.work('Building the profile page').code, 1)
  for (const bad of ['msg-a', 'msg-q', 'msg-none', '']) assert.equal(r.work('Building the profile page', '--order', bad).code, 1, `--order ${bad}`)
  r.ok(r.work('Building the profile page', '--order', 'msg-2'))
  assert.equal(r.work('Building the last page', '--order', 'msg-2').code, 1)
})

test('checkpoint: the board decides where it can: another task in doing is new work, new words over the same one are not', () => {
  const r = run()
  r.ok(r.cli('task', '--id', 't2', '--title', 'task two', '--owner', 'staff-a'))
  r.ok(r.work('Building'))
  r.ok(r.cli('task', '--id', 't1', '--state', 'doing'))
  r.ok(r.work('Building'), 'the task moved to doing after the first status')
  r.ok(r.work('Running the tests'), 'the same task, in other words')
  r.ok(r.cli('task', '--id', 't1', '--state', 'review'))
  r.ok(r.cli('task', '--id', 't2', '--state', 'doing'))
  assert.equal(r.work('Running the tests').code, 1, 'another task in the same words')
  r.save()
  r.ok(r.work('Running the tests'))
  r.edit((a, me) => { me.workingOn.at = new Date(Date.now() - 21 * 60000).toISOString() })
  const cp = path.join(sb.root, 'runs', r.id, 'checkpoints', 'staff-a.json')
  const c = JSON.parse(fs.readFileSync(cp, 'utf8')); c.latest.at = new Date(Date.now() - 22 * 60000).toISOString(); fs.writeFileSync(cp, JSON.stringify(c))
  assert.equal(r.work('Something else').code, 1, 'after 20 minutes the board alone no longer covers new words')
})

test('checkpoint: an agent whose record is from before this rule starts its next task as always', () => {
  const r = run()
  r.edit((a, me) => { Object.assign(me, { state: 'working', task: 'Old work', startedAt: '2026-12-30T00:00:00.000Z' }) })
  r.ok(r.work('New work'))
  r.ok(r.cli('checkpoint', '--agent', 'staff-a', '--next', 'go on'))
  fs.writeFileSync(path.join(sb.root, 'runs', r.id, 'checkpoints', 'staff-a.json'), '{ broken')
  assert.equal(r.work('More work').code, 1, 'a checkpoint nobody can read is none')
})
