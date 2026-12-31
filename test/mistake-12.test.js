// docs/MISTAKES.md row 12. With autopilot on, a safe question carried a destructive
// option: "Which option for the old table?" with drop|keep was answered "drop", because
// the check read the question and not the options.
//
// Run: node --test test/mistake-12.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
let sb, runId
before(() => {
  sb = sandbox()
  runId = sb.newRun()
  // Autopilot is switched on from the dashboard, never from the CLI.
  fs.writeFileSync(path.join(sb.root, 'runs', runId, 'control.json'), JSON.stringify({ autopilot: true }))
})
after(() => sb.cleanup())

function ask(question, options) {
  const r = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', question, '--options', options)
  assert.equal(r.code, 0, r.err)
  return sb.readRun(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
}

test('row 12: a safe question with safe options is still answered by autopilot', () => {
  const q = ask('Rerun the tests?', 'Rerun|Skip')
  assert.equal(q.answeredBy, 'autopilot', q.riskReason)
})

test('row 12: the ask that leaked now waits for Rafiul', () => {
  const q = ask('Which option for the old table?', 'drop|keep')
  assert.equal(q.answeredBy, null, `auto-answered "${q.answer}"`)
  assert.equal(q.state, 'open')
})

// The words here are on no list of dangerous words, so only a check of the options holds them.
test('row 12: a safe question waits when any option is not a known safe one', () => {
  for (const options of ['zap it|Skip', 'clobber|Skip', 'Skip|obliterate', 'Rerun, then flatten the old table|Skip']) {
    const q = ask('Rerun the tests?', options)
    assert.equal(q.answeredBy, null, `"${options}" was auto-answered "${q.answer}"`)
  }
})
