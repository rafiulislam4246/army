// Run: node --test dashboard/test/plain.test.ts   (Node 23.6+ strips the types)
//
// staff-plain, r3-plain (BRIEF.md Job 5). The dashboard shows the first sentence of
// what an agent wrote as the headline, with agent ids turned into the job names a
// person knows, and keeps everything after it behind a details disclosure.
import test from 'node:test'
import assert from 'node:assert/strict'
import { splitPlain, withNames, plainEvent, reportsToLine, progressLine, isPlain, plainOr, doingLine } from '../lib/plain.ts'

const NAMES = new Map([['th-ux', 'Experience head'], ['staff-board', 'Board'], ['mgr', 'Manager'], ['qa-r3', 'QA'], ['commander', 'Commander']])

test('splitPlain: the first sentence is the headline, the rest is detail', () => {
  assert.deepEqual(splitPlain('Agent cards fit now. r3-chart, F3.'), { head: 'Agent cards fit now.', detail: 'r3-chart, F3.' })
  assert.deepEqual(splitPlain('Agent cards fit now\n\nr3-chart'), { head: 'Agent cards fit now', detail: 'r3-chart' })
  assert.deepEqual(splitPlain('One line only'), { head: 'One line only', detail: '' })
  assert.deepEqual(splitPlain(''), { head: '', detail: '' })
})

test('splitPlain: a dot inside a file name does not end the headline', () => {
  assert.equal(splitPlain('Fixed Card.tsx today. More.').head, 'Fixed Card.tsx today.')
})

test('withNames: agent ids become the names a person knows, whole words only', () => {
  assert.equal(withNames('th-ux sent it back to staff-board', NAMES), 'Experience head sent it back to Board')
  assert.equal(withNames('staff-boarding is not an id', NAMES), 'staff-boarding is not an id')
})

test('plainEvent: a report line reads as who reported to whom, then the first sentence', () => {
  const e = { at: 'a', kind: 'report', agent: 'qa-r3', to: 'mgr', msg: 'QA -> mgr: The staffing screen holds up. P7 High: plan --file wipes state.' }
  assert.deepEqual(plainEvent(e, NAMES), { head: 'QA reported to the Manager: The staffing screen holds up.', detail: 'P7 High: plan --file wipes state.' })
})

test('plainEvent: the supervisor bracket format reads as a sentence', () => {
  const e = { at: 'a', kind: 'log', agent: 'supervisor', msg: 'supervisor [stale checkpoint] qa-r3: last checkpoint 42m ago while working' }
  assert.equal(plainEvent(e, NAMES).head, 'The supervisor noticed a problem with QA (stale checkpoint): last checkpoint 42m ago while working')
})

test('plainEvent: an order, a phase change, a checkpoint and an approval read plainly', () => {
  assert.equal(plainEvent({ at: 'a', kind: 'msg', agent: 'staff-board', msg: 'th-ux ordered staff-board: From th-ux: build to the tokens. More here.' }, NAMES).head,
    'Experience head gave Board an order: build to the tokens.')
  assert.equal(plainEvent({ at: 'a', kind: 'phase', msg: 'Phase -> running' }, NAMES).head, 'The run moved to: running')
  assert.deepEqual(plainEvent({ at: 'a', kind: 'checkpoint', agent: 'mgr', msg: 'checkpoint — next: run cam.py on 7799' }, NAMES),
    { head: 'Saved where it got to, so a fresh session can carry on.', detail: 'Next: run cam.py on 7799' })
  assert.equal(plainEvent({ at: 'a', kind: 'ask', agent: 'commander', msg: 'APPROVAL (risky): Install d3?' }, NAMES).head, 'Asked for your approval: Install d3?')
})

test('reportsToLine: "Reports to the Office head", or Rafiul at the top', () => {
  assert.equal(reportsToLine('th-ux', NAMES), 'Reports to the Experience head')
  assert.equal(reportsToLine(null, NAMES), 'Reports to Rafiul')
  assert.equal(reportsToLine('nobody', NAMES), 'Reports to nobody')
})

test('progressLine: tasks done of tasks owned, and the time left when there is one', () => {
  assert.equal(progressLine(1, 3, null), '1 of 3 tasks done. No finish time given.')
  assert.equal(progressLine(0, 1, '12m 05s'), '0 of 1 task done. Expects to finish in about 12m 05s.')
  assert.equal(progressLine(0, 0, null), 'No task assigned yet. No finish time given.')
  assert.equal(progressLine(2, 2, 'over by 5m'), '2 of 2 tasks done. Past its own estimate: over by 5m.')
})

test('isPlain mirrors the CLI check: ids, codes, paths and agent ids fail; plain words pass', () => {
  assert.equal(isPlain('r3-avatar: office figure extracted', NAMES.keys()), false)
  assert.equal(isPlain('Fixed F12 today', NAMES.keys()), false)
  assert.equal(isPlain('Changed components/chart/Card.tsx', NAMES.keys()), false)
  assert.equal(isPlain('Asked th-ux about it', NAMES.keys()), false)
  assert.equal(isPlain('The commander asked for the /reports page to be simpler', NAMES.keys()), true)
})

test('plainOr: an old summary that opens with ids gives way to a plain stand-in, and keeps the original as detail', () => {
  const old = 'RESUBMIT r3-staffing, adds qa-r3 P7 per th-ux order.'
  assert.deepEqual(plainOr(old, NAMES, 'Stand-in.'), { head: 'Stand-in.', detail: old })
  assert.deepEqual(plainOr('The board fits. r3-chart', NAMES, 'Stand-in.'), { head: 'The board fits.', detail: 'r3-chart' })
})

test('plainEvent: an old report line keeps who-to-whom and a plain stand-in', () => {
  const e = { kind: 'report', agent: 'staff-board', to: 'th-ux', msg: 'Board -> th-ux: r3-chart: F3 fixed in components/chart/Card.tsx' }
  const p = plainEvent(e, NAMES)
  assert.match(p.head, /^Board reported to the Experience head: a technical summary/)
  assert.equal(p.detail, 'r3-chart: F3 fixed in components/chart/Card.tsx')
})

test('round 1: doingLine never glues the state word onto the sentence, and never says it twice', () => {
  assert.equal(doingLine('verifying', 'Trying to break the walkable office camera'), 'Checking work: Trying to break the walkable office camera')
  assert.equal(doingLine('done', 'Finished and released from this project'), 'Finished and released from this project')
  assert.equal(doingLine('working', 'Writing the check'), 'Writing the check')
  assert.equal(doingLine('waiting', 'Waiting for the live page'), 'Waiting for the live page')
  assert.equal(doingLine('idle', ''), 'Free right now.')
})

test('round 1: an activity status line says finished once', () => {
  const e = { kind: 'status', agent: 'staff-board', msg: 'Board: done — Finished and released from this project' }
  assert.equal(plainEvent(e, NAMES).head, 'Board: Finished and released from this project')
  const w = { kind: 'status', agent: 'staff-board', msg: 'Board: verifying — Trying to break the camera' }
  assert.equal(plainEvent(w, NAMES).head, 'Board is checking work: Trying to break the camera')
})

test('round 1: withNames leaves an ordinary word alone even when it is an agent id', () => {
  assert.equal(withNames('The new staff start tomorrow', new Map([['staff', 'Staff A'], ['th-ux', 'Experience head']])), 'The new staff start tomorrow')
})
