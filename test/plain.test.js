// Job 5 (r3-plain): the first sentence of anything a person reads is plain.
//
// The CLI refuses a report summary, an ask question or detail, a status task, a log
// message or a verdict reason whose FIRST sentence carries a task id, a finding code,
// a file path or an agent id of the run. Everything after that sentence, and the
// --evidence field, is never checked.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sandbox } from './helpers.mjs'
import { firstSentence, plainRefusal } from '../bin/plain-check.mjs'

const ARMY = {
  agents: [{ id: 'commander' }, { id: 'th-ux' }, { id: 'staff-board' }, { id: 'mgr' }, { id: 'supervisor' }],
  tasks: [{ id: 'r3-chart' }, { id: 'cam-fix' }, { id: 'polish' }],
}

// ---- the first sentence ---------------------------------------------------------

test('first sentence ends at the first full stop followed by a space', () => {
  assert.equal(firstSentence('The cards fit now. r3-chart, F3.'), 'The cards fit now.')
})

test('first sentence ends at a blank line', () => {
  assert.equal(firstSentence('The cards fit now\n\nr3-chart F3'), 'The cards fit now')
})

test('a dot inside a file name does not end the sentence', () => {
  assert.equal(firstSentence('fixed in Card.tsx today'), 'fixed in Card.tsx today')
})

// ---- the four refusals, one each -------------------------------------------------

test('refuses a task id in the first sentence', () => {
  const why = plainRefusal('r3-chart is finished and the board shows it', ARMY)
  assert.match(why, /task id "r3-chart"/)
})

test('refuses a task id of the run even without the rN- shape', () => {
  assert.match(plainRefusal('Finished cam-fix on the board', ARMY), /task id "cam-fix"/)
})

test('a run task id that is an ordinary word does not refuse the word', () => {
  assert.equal(plainRefusal('Finished the polish on the board', ARMY), null)
})

test('refuses a task id of an earlier run (rN-name shape)', () => {
  assert.match(plainRefusal('Closed r2-qafix-cli for good', ARMY), /task id "r2-qafix-cli"/)
})

test('refuses a finding code: F12, M5b and X1-5', () => {
  assert.match(plainRefusal('Fixed F12 on the board', ARMY), /finding code "F12"/)
  assert.match(plainRefusal('Fixed M5b on the board', ARMY), /finding code "M5b"/)
  assert.match(plainRefusal('Fixed X1-5 on the board', ARMY), /finding code "X1-5"/)
})

test('refuses a file path', () => {
  assert.match(plainRefusal('Changed components/chart/Card.tsx so cards fit', ARMY), /file path "components\/chart\/Card\.tsx"/)
  assert.match(plainRefusal('Changed army.mjs so it refuses', ARMY), /file path "army\.mjs"/)
})

test('refuses an agent id of the run', () => {
  assert.match(plainRefusal('Waiting on th-ux before the board ships', ARMY), /agent id "th-ux"/)
  assert.match(plainRefusal('Asked mgr about the order', ARMY), /agent id "mgr"/)
})

test('the refusal says why and what to do', () => {
  const why = plainRefusal('r3-chart: F3 fixed in components/chart/Card.tsx', ARMY)
  assert.match(why, /first sentence/)
  assert.match(why, /PROTOCOL\.md section 11/)
  assert.match(why, /after the first sentence/)
})

// ---- what passes -----------------------------------------------------------------

// Round 1, from the Experience head's own runs: plain words that happen to be agent ids,
// one-letter ids, and quarter names must pass; real ids and codes still refuse.
const WORDY = {
  agents: [{ id: 'commander' }, { id: 'th-build' }, { id: 'staff' }, { id: 'staff-2' }, { id: 's' }, { id: 'mgr' }],
  tasks: [{ id: 'r3-chart' }],
}

test('round 1: an agent id that is an ordinary word does not refuse the word', () => {
  assert.equal(plainRefusal('The new staff can start on the login page tomorrow.', WORDY), null)
})

test("round 1: a one-letter agent id does not catch the s in board's", () => {
  assert.equal(plainRefusal("The board's cards show every name now.", WORDY), null)
})

test('round 1: Q4 is a quarter, not a finding code', () => {
  assert.equal(plainRefusal('Sales figures for Q4 are on the costs page now.', WORDY), null)
})

test('round 1: real agent ids, codes and the brief example still refuse on the same roster', () => {
  assert.match(plainRefusal('Waiting on th-build to rule.', WORDY), /agent id "th-build"/)
  assert.match(plainRefusal('staff-2 fixed it.', WORDY), /agent id "staff-2"/)
  assert.match(plainRefusal('Fixed M5b and X1-5 today.', WORDY), /finding code "M5b".*finding code "X1-5"/)
  assert.match(plainRefusal('r3-chart: F3 fixed in components/chart/Card.tsx', WORDY), /task id "r3-chart"/)
  assert.match(plainRefusal('Asked mgr about the order', WORDY), /agent id "mgr"/)
})


test('accepts one plain sentence', () => {
  assert.equal(plainRefusal('The cost figures were being counted twice; they are right now.', ARMY), null)
})

test('accepts ids, codes and paths after the first sentence', () => {
  assert.equal(plainRefusal('Agent cards no longer cut off long job titles. r3-chart, F3, in components/chart/Card.tsx, th-ux.', ARMY), null)
  assert.equal(plainRefusal('Agent cards no longer cut off long job titles\n\nr3-chart F3 components/chart/Card.tsx', ARMY), null)
})

test('accepts the ordinary words commander and supervisor, and page names', () => {
  assert.equal(plainRefusal('The commander asked for the /reports page to be simpler', ARMY), null)
  assert.equal(plainRefusal('The supervisor found nobody stuck', ARMY), null)
})

test('accepts and/or, 3D and a time like 42m', () => {
  assert.equal(plainRefusal('The 3D office and/or the board updated after 42m', ARMY), null)
})

// ---- the CLI, end to end ----------------------------------------------------------

function setup() {
  const sb = sandbox()
  const runId = sb.newRun()
  return { sb, runId }
}

test('CLI: refuses the brief\'s example report and accepts it rewritten', () => {
  const { sb, runId } = setup()
  try {
    const bad = sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'r3-chart: F3 fixed in components/chart/Card.tsx', '--evidence', 'node --test -> 3 pass')
    assert.notEqual(bad.code, 0)
    assert.match(bad.err, /first sentence/)
    assert.match(bad.err, /--summary/)
    const good = sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'Agent cards no longer cut off long job titles. r3-chart, F3, components/chart/Card.tsx.', '--evidence', 'node --test test/chart.test.js -> 3 pass, components/chart/Card.tsx')
    assert.equal(good.code, 0, good.err)
  } finally { sb.cleanup() }
})

test('CLI: status --task, log --msg, ask --question and --detail are checked', () => {
  const { sb, runId } = setup()
  try {
    let r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'working', '--task', 'Working on t1')
    assert.notEqual(r.code, 0); assert.match(r.err, /--task/)
    r = sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'working', '--task', 'Making the board readable. t1')
    assert.equal(r.code, 0, r.err)

    r = sb.run('log', '--run', runId, '--agent', 'staff-a', '--msg', 'th-test sent it back')
    assert.notEqual(r.code, 0); assert.match(r.err, /--msg/)
    r = sb.run('log', '--run', runId, '--agent', 'staff-a', '--msg', 'The head sent the board back for one more fix. th-test')
    assert.equal(r.code, 0, r.err)

    r = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Can I delete bin/old.mjs?', '--options', 'No|Yes')
    assert.notEqual(r.code, 0); assert.match(r.err, /--question/)
    r = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Can I remove the old script?', '--detail', 'F7 says it is unused', '--options', 'No|Yes')
    assert.notEqual(r.code, 0); assert.match(r.err, /--detail/)
    r = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Can I remove the old script?', '--detail', 'Nothing uses it any more. bin/old.mjs, F7.', '--options', 'No|Yes')
    assert.equal(r.code, 0, r.err)
    // --detail is also the evidence autopilot reads, so a command or file may lead it.
    r = sb.run('ask', '--run', runId, '--agent', 'staff-a', '--question', 'Rerun the tests?', '--detail', 'node --test test/cost.test.js -> 2 failing, flaky timing', '--options', 'Rerun|Hold')
    assert.equal(r.code, 0, r.err)
  } finally { sb.cleanup() }
})

test('CLI: verdict --reason is checked; --evidence never is', () => {
  const { sb, runId } = setup()
  try {
    const rep = sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'The board shows every agent now.', '--evidence', 'grep -n t1 bin/army.mjs -> 1 line, th-test, F3')
    assert.equal(rep.code, 0, rep.err)
    let r = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'changes-requested', '--by', 'th-test', '--reason', 'F3 still fails')
    assert.notEqual(r.code, 0); assert.match(r.err, /--reason/)
    r = sb.run('verdict', '--run', runId, '--agent', 'staff-a', '--verdict', 'changes-requested', '--by', 'th-test', '--reason', 'One card still cuts off its title. F3, Card.tsx line 40.')
    assert.equal(r.code, 0, r.err)
  } finally { sb.cleanup() }
})
