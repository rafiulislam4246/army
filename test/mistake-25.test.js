// docs/MISTAKES.md row 25. A run reached `phase done` with all 9 tasks still at `review`
// and every report accepted, so the board read 0/9 on finished work.
//
// Run: node --test test/mistake-25.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())

// The run as it stood: the report is accepted and the task is at review. Accepting now moves
// the task to done (row 21), so it is put back by hand.
function acceptedRun(taskState) {
  const runId = sb.newRun()
  const ok = (...argv) => { const r = sb.run(...argv); assert.equal(r.code, 0, r.err); return r }
  ok('phase', 'running', '--run', runId)
  ok('task', '--run', runId, '--id', 't1', '--state', 'review')
  ok('report', '--run', runId, '--agent', 'staff-a', '--task', 't1', '--summary', 'The build works now.', '--evidence', 'staff: 5 pass')
  ok('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'head rerun: 5 pass, 0 fail')
  ok('task', '--run', runId, '--id', 't1', '--state', taskState, '--evidence', 'head rerun: 5 pass')
  return runId
}

test('row 25: once the accepted task is moved to done, the run closes', () => {
  const runId = acceptedRun('done')
  const r = sb.run('done', '--run', runId, '--msg', 'Office closed.')
  assert.equal(r.code, 0, r.err)
  assert.equal(sb.readRun(runId, 'army.json').phase, 'done')
})

for (const [name, argv] of [['done', ['done', '--msg', 'Office closed.']], ['phase done', ['phase', 'done']]]) {
  test(`row 25: ${name} is refused while an accepted task still sits at review, and names the task`, () => {
    const runId = acceptedRun('review')
    const r = sb.run(...argv, '--run', runId)
    assert.equal(r.code, 1, `${name} closed the run over a task at review`)
    assert.match(r.err, /task\s+t1 .*task review/)
    assert.equal(sb.readRun(runId, 'army.json').phase, 'running')
  })
}
