// What Rafiul sent that nobody answered in time (s-dash-ceo, docs/MISTAKES.md row 43).
//
// Run (from dashboard/): node --test test/late.test.ts

import test from 'node:test'
import assert from 'node:assert/strict'
import { answerHref, isOpenMessage, lateAnswers, missingFor, NOTICE_MINUTES, overdueFromHim, waitedMinutes, waitWords } from '../lib/late.ts'
import * as cli from '../../bin/guards.mjs'
import { isHumanName } from '../../bin/answer-guard.mjs'

const NOW = Date.parse('2026-12-31T00:00:00Z')
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString()
type Runs = Parameters<typeof lateAnswers>[0]
const msg = (min: number, more: object = {}) =>
  ({ id: `msg-${min}`, at: ago(min), from: 'rafiul', to: 's', kind: 'question', question: `Asked ${min} ago`, answer: null, answeredAt: null, state: 'open', ...more })
const run = (messages: object[], more: object = {}) => ({
  runId: 'r', project: 'Shop', phase: 'running', control: { autopilot: false, paused: false, stopRequested: false }, messages,
  agents: [{ id: 'c', name: 'Commander', role: 'commander', state: 'working' }, { id: 's', name: 'Sam', role: 'staff', state: 'working' }, { id: 'd', name: 'Dee', role: 'staff', state: 'done' }],
  ...more,
})
const view = (...runs: object[]) => lateAnswers(runs as Runs, NOW)
const texts = (...runs: object[]) => view(...runs).late.map((x) => x.text)

test('4 minutes is not late, 5 and 6 are', () => {
  assert.deepEqual(texts(run([msg(4)])), [])
  assert.deepEqual(texts(run([msg(5)])), ['Asked 5 ago'])
  assert.deepEqual(texts(run([msg(6)])), ['Asked 6 ago'])
})

test('it says who owes the answer, how long it waited, what he asked, and leads to the line on Orders', () => {
  const [q, o] = view(run([msg(65, { kind: 'order', to: 'c' }), msg(6)])).late.reverse()
  assert.deepEqual([q.who, q.waited, q.text, q.kind, q.project, q.instead], ['Sam', '6 minutes', 'Asked 6 ago', 'question', 'Shop', null])
  assert.deepEqual([o.who, o.waited, o.kind], ['Commander', '1 hour 5 minutes', 'order'])
  assert.equal(answerHref(q.runId, q.messageId), '/orders?run=r#sent-msg-6')
})

test('an answered item is not late, however it was marked', () => {
  assert.deepEqual(texts(run([msg(30, { state: 'answered', answeredAt: ago(2), answer: 'Yes' }), msg(31, { state: 'Answered' }), msg(32, { state: 'closed' }), msg(33, { answeredAt: ago(1) })])), [])
})

test('nothing is late in a run that is done or stopped', () => {
  for (const phase of ['done', 'stopped']) assert.deepEqual(view(run([msg(30)], { phase })), { late: [], paused: [] })
  for (const phase of ['intake', 'design', 'verify', 'report']) assert.equal(texts(run([msg(30)], { phase })).length, 1, phase)
})

test('a paused run is named as paused, with what is open on it, and nothing there is late', () => {
  const control = { autopilot: false, paused: true, stopRequested: false }
  assert.deepEqual(view(run([msg(30), msg(2), msg(40, { state: 'answered' })], { control })), { late: [], paused: [{ runId: 'r', project: 'Shop', open: 2 }] })
  assert.deepEqual(view(run([msg(40, { state: 'answered' })], { control })).paused, [], 'nothing of his is open there')
  assert.deepEqual(view(run([msg(30)], { control, phase: 'stopped' })).paused, [], 'a run that ended is not paused')
})

test('old records without the newer fields still show', () => {
  const old = { from: 'rafiul', to: 's', question: 'From before' }
  const { late } = view(run([old, { ...old, at: 'yesterday', to: 'gone' }, { ...old, at: ago(9), question: undefined, to: undefined }], { control: undefined, phase: undefined }))
  assert.equal(late.length, 3)
  assert.deepEqual([late[0].text, late[0].waited, late[0].kind, late[0].messageId], ['From before', null, 'question', null])
  assert.ok(late.some((x) => x.who === 'gone' && x.waited === null))
  assert.ok(late.some((x) => x.who === 'nobody by name' && x.text === '' && x.waited === '9 minutes'))
  assert.equal(new Set(late.map((x) => x.key)).size, 3)
  assert.equal(answerHref('r', null), '/orders?run=r')
  assert.equal(view({ runId: 'x', messages: [msg(9)] }).late[0].project, 'x')
  assert.deepEqual(view({ runId: 'x' }), { late: [], paused: [] })
})

test('the oldest comes first, over every run', () => {
  assert.deepEqual(texts(run([msg(6), msg(50)]), run([msg(20), msg(90)], { runId: 'q' })), ['Asked 90 ago', 'Asked 50 ago', 'Asked 20 ago', 'Asked 6 ago'])
})

test('a project that cannot be read: from 5 minutes on, how long it has been', () => {
  assert.deepEqual([0, 4, 4.99, 5, 6, 65].map((m) => missingFor(ago(m), NOW)), [null, null, null, '5 minutes', '6 minutes', '1 hour 5 minutes'])
  assert.deepEqual([missingFor(null, NOW), missingFor('nonsense', NOW), missingFor(ago(9), 0)], [null, null, null])
})

test('for someone who has finished, it names who can answer instead', () => {
  assert.equal(view(run([msg(9, { to: 'd' })])).late[0].instead, 'Commander')
  assert.equal(view(run([msg(9)])).late[0].instead, null)
  // Failed is finished too: they will not answer either.
  const failed = run([msg(9)])
  failed.agents[1].state = 'failed'
  assert.equal(view(failed).late[0].instead, 'Commander')
})

test('only his own messages count, and nothing before the clock runs', () => {
  assert.deepEqual(texts(run([msg(60, { from: 'c', kind: 'order' })])), [])
  assert.deepEqual(lateAnswers([run([msg(60)])] as Runs, 0), { late: [], paused: [] })
})

test('a long message is cut at a whole word', () => {
  const [x] = view(run([msg(9, { question: 'please '.repeat(60) })])).late
  assert.match(x.text, /^(please )+please…$/)
  assert.ok(x.text.length <= 161)
  assert.match(view(run([msg(9, { question: 'Yes. '.repeat(60) })])).late[0].text, /Yes…$/)
})

test('waiting time in words', () => {
  assert.deepEqual([1, 6, 60, 61, 125, 1440, 1500, 3353].map(waitWords), ['1 minute', '6 minutes', '1 hour', '1 hour 1 minute', '2 hours 5 minutes', '1 day', '1 day 1 hour', '2 days 7 hours'])
})

test('the rule is the CLI\'s own: the same limit, and the same items in the same order over every mix of fields', () => {
  assert.equal(NOTICE_MINUTES, cli.NOTICE_MINUTES)
  const all: Record<string, unknown>[] = []
  for (const from of ['rafiul', ' Rafiul ', 'RAFIUL\u200b', 'ceo', 'owner', 'me', 'human', 'c', undefined, null])
    for (const at of [ago(0), ago(4), ago(4.99), ago(5), ago(6), ago(600), ago(-10), 'nonsense', '', undefined, null])
      for (const state of ['open', 'OPEN', undefined, null, 'answered', ' Answered', 'closed', 'waiting'])
        for (const answeredAt of [null, ago(1)])
          for (const kind of ['question', 'order', undefined]) all.push({ id: `m${all.length}`, from, to: 's', at, state, answeredAt, kind })
  const items = [...all, null, undefined] as never[]
  const theirs = cli.overdueFor({ army: { agents: [] }, messages: items }, null, NOW).filter((m: { from: unknown }) => isHumanName(m.from))
  assert.ok(theirs.length > 500 && theirs.length < all.length)
  assert.deepEqual(overdueFromHim(items, NOW).map((m) => m.id), theirs.map((m: { id: string }) => m.id))
  for (const m of items) assert.equal(isOpenMessage(m), cli.isOpen(m))
  for (const m of all) assert.equal(waitedMinutes(m as never, NOW), cli.minutesSince(m.at, NOW))
})
