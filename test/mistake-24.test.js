// docs/MISTAKES.md row 24. A run closed with no final report: `phase done` closed it without a
// word on record.
//
// Run: node --test test/mistake-24.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())

test('row 24: a run that owes nothing closes with the command the refusal prints, never in silence', () => {
  const runId = sb.newRun()
  assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', 'done').code, 0)
  for (const argv of [['phase', 'done'], ['phase', '--to', 'done']]) {
    const no = sb.run(...argv, '--run', runId)
    assert.equal(no.code, 1)
    assert.ok(no.err.includes(`done --run ${runId} --msg "`), no.err)
    assert.notEqual(sb.readRun(runId, 'army.json').phase, 'done')
  }
  assert.equal(sb.run('done', '--run', runId, '--msg', 'The page is live.').code, 0)
  assert.equal(sb.readRun(runId, 'army.json').closing.msg, 'The page is live.')
  // The other phases move as before.
  assert.equal(sb.run('phase', 'report', '--run', sb.newRun()).code, 0)
})
