// docs/MISTAKES.md rows 21 and 6: the board follows the work. Accepted tasks sat at review and
// the board read 0/9; an agent was done while its task was still in doing or todo.
//
// Run: node --test test/mistake-21.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())

function run() {
  const id = sb.newRun()
  const ok = (...argv) => { const r = sb.run(...argv); assert.equal(r.code, 0, r.err); return r }
  const army = () => sb.readRun(id, 'army.json')
  return {
    id, ok, army,
    task: (t = 't1') => army().tasks.find(x => x.id === t),
    move: (state, t = 't1') => ok('task', '--run', id, '--id', t, '--title', `Task ${t}`, '--owner', 'staff-a', '--state', state),
    report: (...more) => ok('report', '--run', id, '--agent', 'staff-a', '--summary', 'The work is ready.', '--evidence', 'staff: 5 pass', ...more),
    rule: (verdict, ...more) => ok('verdict', '--run', id, '--agent', 'staff-a', '--verdict', verdict, '--by', 'th-test',
      ...(verdict === 'accepted' ? ['--evidence', 'head rerun: 5 pass'] : ['--reason', 'The page is blank.']), ...more),
    done: () => sb.run('status', '--run', id, '--agent', 'staff-a', '--state', 'done', '--task', 'Finished'),
  }
}

test('row 21: accepting the report finishes its task on the board, with the evidence of the head', () => {
  const r = run()
  r.move('review'); r.move('review', 't2')
  r.report('--task', 't1'); r.rule('accepted')
  assert.equal(r.task().state, 'done')
  assert.equal(r.task().evidence, 'head rerun: 5 pass')
  assert.equal(r.task('t2').state, 'review', 'a task the report does not name was moved')
  assert.equal(r.army().stats.done, 1)
  assert.ok(sb.events(r.id).some(e => e.kind === 'task' && e.level === 'ok' && /: done$/.test(e.msg)), 'the feed does not show it')
})

test('row 21: a send-back moves the task to doing, also one marked done too early', () => {
  for (const state of ['review', 'done']) {
    const r = run()
    r.report('--task', 't1'); r.move(state)
    r.rule('changes-requested')
    assert.equal(r.task().state, 'doing')
  }
})

test('row 21: handing in moves the task to review, but not a blocked one or one of somebody else', () => {
  const r = run()
  r.move('doing'); r.move('blocked', 't2')
  r.ok('task', '--run', r.id, '--id', 't3', '--title', 'Task t3', '--owner', 'th-test', '--state', 'doing')
  r.report('--task', 't1,t2,t3')
  assert.deepEqual(['t1', 't2', 't3'].map(t => r.task(t).state), ['review', 'blocked', 'doing'])
  const v = r.rule('accepted')
  assert.deepEqual(['t1', 't2', 't3'].map(t => r.task(t).state), ['done', 'blocked', 'doing'])
  assert.match(v.err, /t2 is still in blocked.*--state done/)
})

test('row 21: accepting a report that names no task moves nothing, and says which task still waits', () => {
  const r = run()
  r.move('review'); r.report()
  const v = r.rule('accepted')
  assert.equal(r.task().state, 'review')
  assert.match(v.err, /t1 is still in review, because the report names no task.*task --run .* --id t1 --state done/)
  const s = run()
  s.move('review'); s.report()
  assert.equal(s.rule('accepted', '--task', 't1').err, '')
  assert.equal(s.task().state, 'done')
})

test('row 6: an agent ends its turn after handing in, and while later tasks still wait', () => {
  const r = run()
  r.move('doing'); r.move('todo', 't2')
  r.report('--task', 't1')
  assert.equal(r.done().code, 0)
})

test('row 6: done over a task in doing is refused and names the way out', () => {
  const r = run()
  r.move('doing')
  const no = r.done()
  assert.equal(no.code, 1)
  assert.match(no.err, /t1 .*"Task t1"/)
  assert.match(no.err, /task --run \S+ --id t1 --state review/)
  assert.match(no.err, /ask --run/)
  assert.notEqual(r.army().agents.find(a => a.id === 'staff-a').state, 'done')
  // It can still say it is stuck, ask, checkpoint, and end the turn once the task says so.
  r.ok('status', '--run', r.id, '--agent', 'staff-a', '--state', 'blocked', '--until', '30', '--note', 'stuck')
  r.ok('checkpoint', '--run', r.id, '--agent', 'staff-a', '--next', 'go on')
  r.move('todo')
  assert.equal(r.done().code, 0)
})

test('row 6: a run does not close over a task nobody began, unless that is said', () => {
  const r = run()
  const close = (...more) => sb.run('done', '--run', r.id, '--msg', 'All finished.', ...more)
  const no = close()
  assert.equal(no.code, 1)
  assert.match(no.err, /task\s+t1 .*task todo/)
  assert.match(sb.run('obligations', '--run', r.id).out, /t1/)
  assert.equal(close('--leave-open', 'Rafiul moved it to the next run').code, 0)
  assert.equal(r.army().closing.leftOpen.owed[0].id, 't1')
  const s = run()
  s.move('done')
  assert.equal(sb.run('done', '--run', s.id, '--msg', 'All finished.').code, 0)
})
