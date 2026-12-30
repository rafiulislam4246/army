// r2-observe — /reports shaping (dashboard/components/sections/reports/shape.ts).
//
// Run: node --test test/observe-reports.test.js   (or the whole suite: node --test test/*.test.js)
//
// The page shows every report on the run with its real status, its round, the staff
// claim (claimEvidence) apart from the head's own rerun (evidence after a verdict),
// and who ruled. Each test below would go red if the shaping collapsed two of those
// into one, which is the shape-B failure MISTAKES.md #13 recorded.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { reportStatus, reportRows, reportCounts } from '../dashboard/components/sections/reports/shape.ts'

const agent = (id, reports, extra = {}) => ({ id, name: id.toUpperCase(), reportsTo: 'th-x', reports, ...extra })

test('reportStatus maps every CLI verdict to one of four words, and an unknown one to waiting', () => {
  assert.equal(reportStatus('submitted'), 'waiting')
  assert.equal(reportStatus(undefined), 'waiting')
  assert.equal(reportStatus('accepted'), 'accepted')
  assert.equal(reportStatus('changes-requested'), 'sent-back')
  assert.equal(reportStatus('rejected'), 'sent-back')
  assert.equal(reportStatus('superseded'), 'superseded')
})

test('reportRows: newest first across agents, staff claim kept apart from the head evidence', () => {
  const run = {
    agents: [
      agent('staff-a', [
        { at: '2026-12-29T01:00:00Z', to: 'th-x', summary: 'first', evidence: 'head reran: 3 pass', claimEvidence: 'staff: 3 pass', verdict: 'changes-requested', round: 1, verifiedBy: 'th-x', reason: 'contrast 2.9:1' },
        { at: '2026-12-29T03:00:00Z', to: 'th-x', summary: 'second', evidence: 'staff: fixed', claimEvidence: 'staff: fixed', verdict: 'submitted', round: 1 },
      ]),
      agent('staff-b', [
        { at: '2026-12-29T02:00:00Z', to: 'th-x', summary: 'b work', evidence: 'th-x: npm test -> 9 pass', claimEvidence: 'b: 9 pass', verdict: 'accepted', round: 0, verifiedBy: 'th-x' },
      ]),
    ],
  }
  const rows = reportRows(run)
  assert.deepEqual(rows.map((r) => r.summary), ['second', 'b work', 'first'])

  const [waiting, accepted, sentBack] = rows
  assert.equal(waiting.status, 'waiting')
  assert.equal(waiting.head, null, 'nobody has ruled, so there is no head evidence')
  assert.equal(waiting.claim, 'staff: fixed')
  assert.equal(waiting.claimMissing, null)
  assert.equal(waiting.verifiedBy, null)

  assert.equal(accepted.status, 'accepted')
  assert.equal(accepted.claim, 'b: 9 pass')
  assert.equal(accepted.head, 'th-x: npm test -> 9 pass')
  assert.notEqual(accepted.claim, accepted.head)
  assert.equal(accepted.verifiedBy, 'th-x')
  assert.equal(accepted.agentName, 'STAFF-B')

  assert.equal(sentBack.status, 'sent-back')
  assert.equal(sentBack.round, 1)
  assert.equal(sentBack.roundLabel, 'round 1 of 3')
  assert.equal(sentBack.reason, 'contrast 2.9:1')
  assert.equal(sentBack.head, 'head reran: 3 pass')
})

test('reportRows: a ruled report from before claimEvidence existed says the claim was not kept, never shows the head line as the claim', () => {
  const run = { agents: [agent('old', [{ at: '2026-12-28T01:00:00Z', summary: 'old', evidence: 'head line', verdict: 'accepted', verifiedBy: 'th-x' }])] }
  const [row] = reportRows(run)
  assert.equal(row.claim, null)
  assert.equal(row.claimMissing, 'not-kept')
  assert.equal(row.head, 'head line')
  assert.equal(row.round, 0)
  assert.equal(row.roundLabel, 'round 0')
})

test('reportRows: an unruled report with no claimEvidence still shows its own evidence as the claim', () => {
  const run = { agents: [agent('old', [{ at: '2026-12-28T01:00:00Z', summary: 'old', evidence: 'my line', verdict: 'submitted' }])] }
  const [row] = reportRows(run)
  assert.equal(row.claim, 'my line')
  assert.equal(row.head, null)
})

test('reportRows: empty evidence strings become null, not an empty box', () => {
  const run = { agents: [agent('s', [{ at: '2026-12-28T01:00:00Z', summary: 's', evidence: '', claimEvidence: '', verdict: 'changes-requested', round: 2, verifiedBy: 'th-x', reason: 'r' }])] }
  const [row] = reportRows(run)
  assert.equal(row.claim, null)
  assert.equal(row.claimMissing, 'none-filed')
  assert.equal(row.head, null)
  assert.equal(row.roundLabel, 'round 2 of 3')
})

test('reportRows: no run or no agents gives an empty list', () => {
  assert.deepEqual(reportRows(null), [])
  assert.deepEqual(reportRows({ agents: [] }), [])
  assert.deepEqual(reportRows({ agents: [agent('a', undefined)] }), [])
})

test('reportCounts counts each status, and the total is their sum', () => {
  const rows = [{ status: 'waiting' }, { status: 'accepted' }, { status: 'accepted' }, { status: 'sent-back' }, { status: 'superseded' }]
  assert.deepEqual(reportCounts(rows), { waiting: 1, accepted: 2, 'sent-back': 1, superseded: 1, total: 5 })
  assert.deepEqual(reportCounts([]), { waiting: 0, accepted: 0, 'sent-back': 0, superseded: 0, total: 0 })
})
