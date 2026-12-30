// r2-observe — /flags shaping (dashboard/components/sections/flags/shape.ts).
//
// Run: node --test test/observe-flags.test.js
//
// What the supervisor caught, from its own records: runs/<run>/supervisor/log.ndjson
// (latest tick), its feed lines in events.ndjson, docs/proposals/*.md, the shared
// held queue and ledger, and the ask state of each proposal in approvals.json.
// The supervisor proposes and never applies; this shaping only reads.

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { latestScan, parseCaught, parseProposal, askState, flagsView } from '../dashboard/components/sections/flags/shape.ts'

test('latestScan: the newest tick line, skipping loop lines that carry no count', () => {
  const log = [
    { at: 't1', msg: 'tick', issues: 5, high: 2 },
    { at: 't2', msg: 'tick', issues: 3, high: 1 },
    { at: 't3', pid: 9, msg: 'supervisor loop took over from stale loop 1' },
  ]
  assert.deepEqual(latestScan(log), { at: 't2', issues: 3, high: 1, ticks: 2 })
  assert.equal(latestScan([]), null)
  assert.equal(latestScan([{ at: 'x', msg: 'loop started' }]), null)
  // only a tick line counts, even if some other line ever carries a number
  assert.equal(latestScan([...log, { at: 't4', msg: 'repeats', issues: 99 }]).issues, 3)
})

test('parseCaught: supervisor feed lines split into kind, who and message; other agents ignored', () => {
  const events = [
    { at: 'a', kind: 'log', agent: 'supervisor', level: 'fail', msg: 'supervisor [order unanswered] th-core: Rafiul\'s order unanswered for 19m' },
    { at: 'b', kind: 'log', agent: 'staff-x', level: 'warn', msg: 'supervisor [fake] me: not the supervisor' },
    { at: 'c', kind: 'log', agent: 'supervisor', level: 'info', msg: 'supervisor joined the roster' },
  ]
  const c = parseCaught(events)
  assert.equal(c.length, 2)
  assert.deepEqual(c[0], { at: 'c', level: 'info', levelWord: 'note', kind: null, who: null, msg: 'supervisor joined the roster' })
  assert.deepEqual(c[1], { at: 'a', level: 'fail', levelWord: 'high', kind: 'order unanswered', who: 'th-core', msg: "Rafiul's order unanswered for 19m" })
})

const md = `# Proposal 2026-12-29-1

id: 2026-12-29-1
status: proposed
kind: repeat:order-unanswered
shape: E
from: supervisor in run r1
at: 2026-12-28T19:35:14.976Z
day: 2026-12-29
targets: bin/army.mjs

The supervisor proposes and never applies.

## What it saw

The same issue in 3 runs.

## The command that showed it

\`\`\`
node bin/supervise.mjs r1 --json
\`\`\`

## Proposed change

Make done refuse while an order is open.

## What would prove the change worked

A test that fails before and passes after.
`

test('parseProposal: header fields and the four sections', () => {
  const p = parseProposal('docs/proposals/2026-12-29-1.md', md)
  assert.equal(p.id, '2026-12-29-1')
  assert.equal(p.kind, 'repeat:order-unanswered')
  assert.equal(p.shape, 'E')
  assert.equal(p.day, '2026-12-29')
  assert.equal(p.fileStatus, 'proposed')
  assert.equal(p.saw, 'The same issue in 3 runs.')
  assert.equal(p.change, 'Make done refuse while an order is open.')
  assert.equal(p.proof, 'A test that fails before and passes after.')
  assert.match(p.command, /supervise\.mjs r1 --json/)
})

test('askState: open, approved, rejected, answered, missing and never filed are all distinct words', () => {
  const ledger = [
    { type: 'ask', id: 'p1', askId: 'a1', runId: 'r1' },
    { type: 'ask', id: 'p2', askId: 'a2', runId: 'r1' },
    { type: 'ask', id: 'p3', askId: 'a3', runId: 'r1' },
    { type: 'ask', id: 'p4', askId: 'a4', runId: 'r1' },
    { type: 'ask', id: 'p5', askId: 'gone', runId: 'r1' },
  ]
  const approvals = { r1: [
    { id: 'a1', state: 'open', answer: null },
    { id: 'a2', state: 'answered', answer: 'Approve', answeredBy: 'rafiul' },
    { id: 'a3', state: 'answered', answer: 'Reject', answeredBy: 'rafiul' },
    { id: 'a4', state: 'answered', answer: 'Hold for Rafiul', answeredBy: 'rafiul' },
  ] }
  assert.equal(askState('p1', ledger, approvals).state, 'open')
  const ok = askState('p2', ledger, approvals)
  assert.equal(ok.state, 'approved')
  assert.equal(ok.by, 'rafiul')
  assert.equal(ok.askId, 'a2')
  assert.equal(askState('p3', ledger, approvals).state, 'rejected')
  assert.equal(askState('p4', ledger, approvals).state, 'answered')
  assert.equal(askState('p5', ledger, approvals).state, 'ask missing')
  assert.equal(askState('p6', ledger, approvals).state, 'no ask filed')
  // the newest ask line for an id wins
  const twice = [...ledger, { type: 'ask', id: 'p1', askId: 'a2', runId: 'r1' }]
  assert.equal(askState('p1', twice, approvals).state, 'approved')
})

test('flagsView: count is the latest scan, proposals carry their ask, held queue split by state', () => {
  const v = flagsView({
    runId: 'r1',
    log: [{ at: 't', msg: 'tick', issues: 3, high: 1 }],
    events: [{ at: 'a', kind: 'log', agent: 'supervisor', level: 'warn', msg: 'supervisor [eta passed] s: late' }],
    proposals: [{ file: 'docs/proposals/2026-12-29-1.md', text: md }],
    ledger: [{ type: 'written', id: '2026-12-29-1', day: '2026-12-29' }, { type: 'ask', id: '2026-12-29-1', askId: 'a1', runId: 'r1' }],
    approvals: { r1: [{ id: 'a1', state: 'answered', answer: 'Approve', answeredBy: 'rafiul' }] },
    held: [
      { at: 'h', state: 'held', heldUntil: '2026-12-30', reason: 'cap', proposal: { kind: 'repeat:blocked' } },
      { at: 'h2', state: 'released', heldUntil: '2026-12-29', reason: 'cap', result: '2026-12-29-1', proposal: { kind: 'repeat:x' } },
    ],
    digest: { file: 'docs/proposals/digest-2026-12-29.md', day: '2026-12-29', today: true, text: '# d' },
  })
  assert.equal(v.count, 3)
  assert.equal(v.scan.high, 1)
  assert.equal(v.caught.length, 1)
  assert.equal(v.proposals.length, 1)
  assert.equal(v.proposals[0].ask.state, 'approved')
  assert.equal(v.held.waiting.length, 1)
  assert.equal(v.held.waiting[0].kind, 'repeat:blocked')
  assert.equal(v.held.done.length, 1)
  assert.equal(v.held.done[0].result, '2026-12-29-1')
  assert.equal(v.digest.today, true)
})

test('flagsView: no supervisor records at all gives a null count, not zero', () => {
  const v = flagsView({ runId: 'r', log: [], events: [], proposals: [], ledger: [], approvals: {}, held: [], digest: null })
  assert.equal(v.count, null)
  assert.equal(v.scan, null)
  assert.deepEqual(v.proposals, [])
})

test('flagsView: proposals newest first by id day and number', () => {
  const mk = (id) => ({ file: `docs/proposals/${id}.md`, text: md.replaceAll('2026-12-29-1', id) })
  const v = flagsView({ runId: 'r', log: [], events: [], proposals: [mk('2026-12-29-2'), mk('2026-12-29-10'), mk('2026-12-28-3')], ledger: [], approvals: {}, held: [], digest: null })
  assert.deepEqual(v.proposals.map((p) => p.id), ['2026-12-29-10', '2026-12-29-2', '2026-12-28-3'])
})
