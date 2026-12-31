// Somebody hired whom nobody has started (S6 of docs/PLAN-CONVERSATION.md).
//
// Run (from dashboard/): node --test test/not-started.test.ts

import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { isUnstarted, NOT_STARTED, notStarted, notStartedReason, shownState, startsOwed, startTile, unstartedWords } from '../lib/started.ts'
import { doingLine, workSentence } from '../lib/plain.ts'
import * as cli from '../../bin/guards.mjs'
import { sandbox } from '../../test/helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())

type R = Parameters<typeof startsOwed>[0]
type A = Parameters<typeof isUnstarted>[1]
const AT = '2026-12-31T00:00:00.000Z'
const entries = (run: object) => cli.obligations({ army: run, messages: [], approvals: [] }, Date.parse(AT)).filter((o: { kind: string }) => o.kind === 'start').map((o: { id: string }) => o.id)

test('in a real run: 1 after a hire, 0 after that person starts, 0 with a written reason, as the CLI counts it', () => {
  const person = (id: string, role: string, reportsTo: string | null) => ({ id, name: id, role, title: id, reportsTo, designation: role === 'staff' ? 'software-developer' : 'architect', skills: ['test-driven-development'] })
  const id = sb.newRun({ agents: [person('boss', 'commander', null), person('head', 'tech-head', 'boss')] })
  const must = (cmd: string, ...v: string[]) => { const r = sb.run(cmd, '--run', id, ...v); assert.equal(r.code, 0, r.err); return r.out }
  const run = () => JSON.parse(fs.readFileSync(path.join(sb.root, 'runs', id, 'army.json'), 'utf8')) as R
  const both = (want: string[], what: string) => {
    const theirs = JSON.parse(must('obligations', '--json')).obligations.filter((o: { kind: string }) => o.kind === 'start').map((o: { id: string }) => o.id)
    assert.deepEqual([startsOwed(run()).map((a) => a.id), theirs], [want, want], what)
  }
  const hire = (who: string) => must('hire', '--id', who, '--name', who, '--role', 'staff', '--department', 'engineering', '--designation', 'software-developer', '--reports-to', 'head', '--over-ceiling')
  const start = (who: string) => must('status', '--agent', who, '--state', 'working', '--task', 'The first piece')
  start('head')
  hire('sam')
  both([], 'the run has not begun')
  assert.equal(startTile(run()), null, 'and the overview shows no number yet')
  assert.equal(shownState(run(), run().agents.find((a) => a.id === 'sam')!), 'not-started', 'but the words are there in any phase')
  must('phase', 'running')
  both(['sam'], 'one was hired')
  assert.equal(startTile(run())!.value, '1')
  hire('ana')
  both(['sam', 'ana'], 'two were hired')
  start('sam')
  both(['ana'], 'one of them started')
  assert.equal(shownState(run(), run().agents.find((a) => a.id === 'sam')!), 'working')
  must('log', '--agent', 'boss', '--not-starting', 'ana', '--msg', 'The work moved to another team.')
  both([], 'the other has a written reason')
  assert.equal(startTile(run())!.value, '0')
  const ana = run().agents.find((a) => a.id === 'ana')!
  assert.equal(notStartedReason(run(), ana), 'The work moved to another team.')
  assert.equal(shownState(run(), ana), 'not-started', 'and still nobody works: the words stay')
})

test('the rule is the CLI\'s, over every mix of the fields it reads', () => {
  const who = [{ id: 'x', role: 'staff' }, { id: 'x', role: 'commander' }, { id: cli.SUPERVISOR_ID, role: 'staff' }]
  const states = ['idle', 'working', 'verifying', 'blocked', 'waiting', 'done', 'failed']
  const on = [null, AT], reasons = [undefined, null, {}, { reason: '' }, { reason: 'why' }]
  const reports = [undefined, [], [{ verdict: 'submitted' }]], handoffs = [undefined, [{ from: 'y' }], [{ from: 'x' }]]
  let n = 0, yes = 0, owed = 0
  for (const w of who) for (const state of states) for (const startedAt of on) for (const lastBeat of on) for (const firstActAt of on) for (const hiredAt of on)
    for (const runningAt of on) for (const notStarting of reasons) for (const rep of reports) for (const h of handoffs) {
      const ag = { ...w, state, startedAt, lastBeat, firstActAt, hiredAt, notStarting, reports: rep } as unknown as A
      const run = { runningAt, handoffs: h, agents: [ag] } as unknown as R
      const mix = () => JSON.stringify(run)
      const theirs = cli.isUnstarted(run, ag)
      if (isUnstarted(run, ag) !== theirs) assert.fail(`isUnstarted differs on ${mix()}`)
      if (notStarted(run, ag) !== (theirs && !!hiredAt)) assert.fail(`the words differ on ${mix()}`)
      const count = entries(run).length
      if (startsOwed(run).length !== count) assert.fail(`the count differs on ${mix()}`)
      n++; yes += theirs ? 1 : 0; owed += count
    }
  assert.ok(n === 30240 && yes > 0 && owed > 0, `${n} ${yes} ${owed}`)
})

test('every run on disk: the same people as the CLI', () => {
  const dir = path.resolve(import.meta.dirname, '../../runs')
  for (const r of fs.readdirSync(dir)) {
    const file = path.join(dir, r, 'army.json')
    if (!fs.existsSync(file)) continue
    const run = JSON.parse(fs.readFileSync(file, 'utf8')) as R
    assert.deepEqual(startsOwed(run).map((a) => a.id), entries(run), r)
  }
})

test('the words are never "Idle" or "Free", and name what is written down for them', () => {
  assert.equal(NOT_STARTED, 'Hired, not started yet')
  assert.equal(doingLine('not-started', ''), 'Hired, not started yet.')
  assert.equal(doingLine('not-started', 'Build the form.'), 'Hired, not started yet. Written down for them: Build the form.')
  assert.equal(workSentence('not-started', 'Build the form.', 'Hana'), 'Hired, not started yet, reporting to Hana.')
  assert.equal(doingLine('idle', ''), 'Free right now.', 'a started person who is idle reads as today')
  assert.equal(workSentence('idle', '', 'Hana'), 'They are free right now, reporting to Hana.')
})

test('without a hire date, as on every record before 31 December, a person shows as today', () => {
  const ag = { id: 'x', role: 'staff', state: 'idle', startedAt: null, lastBeat: null, reports: [] } as unknown as A
  assert.equal(shownState({ agents: [ag] } as unknown as R, ag), 'idle')
})

test('the tile says why the number is what it is', () => {
  const p = (id: string, more: object = {}) => ({ id, role: 'staff', state: 'idle', startedAt: null, lastBeat: null, reports: [], hiredAt: AT, ...more })
  const tile = (...agents: object[]) => startTile({ runningAt: AT, agents } as unknown as R)
  assert.deepEqual(tile(p('a', { lastBeat: AT })), { value: '0', note: 'everybody hired on this run has started' })
  assert.deepEqual(tile(p('a')), { value: '1', note: 'on this run, waiting for the commander to start them' })
  assert.deepEqual(tile(p('a'), p('b', { notStarting: { reason: 'why' } })), { value: '1', note: 'on this run, waiting for the commander to start them; 1 more has a written reason' })
  assert.deepEqual(tile(p('b', { notStarting: { reason: 'why' } }), p('c', { notStarting: { reason: 'why' } })), { value: '0', note: 'on this run, waiting for the commander to start them; 2 more have a written reason' })
})

test('the tile never says that everybody has started when that is not known', () => {
  const p = (id: string, more: object = {}) => ({ id, role: 'staff', state: 'idle', startedAt: null, lastBeat: null, reports: [], hiredAt: AT, ...more })
  const tile = (...agents: object[]) => startTile({ runningAt: AT, agents } as unknown as R)
  const undated = (id: string, more: object = {}) => p(id, { hiredAt: undefined, ...more })
  const UNKNOWN = 'has no hire date, so it is not known here whether they were ever started'
  assert.deepEqual(tile(p('a', { lastBeat: AT }), undated('o')), { value: '0', note: `nobody is known to be waiting; 1 person ${UNKNOWN}` })
  assert.deepEqual(tile(undated('o'), undated('q')), { value: '0', note: `nobody is known to be waiting; 2 people ${UNKNOWN.replace('has', 'have')}` })
  assert.deepEqual(tile(p('a'), undated('o')), { value: '1', note: `on this run, waiting for the commander to start them; 1 more ${UNKNOWN}` })
  assert.deepEqual(tile(p('a'), p('b', { notStarting: { reason: 'why' } }), undated('o')), { value: '1', note: `on this run, waiting for the commander to start them; 1 more has a written reason; 1 more ${UNKNOWN}` })
  for (const started of [undated('o', { startedAt: AT }), undated('o', { state: 'done' }), undated('o', { role: 'commander' }), undated('supervisor')]) assert.equal(tile(started)!.note, 'everybody hired on this run has started')
})

test('the count on the chart, a department and a project explains itself: less those with a reason, it is the tile\'s', () => {
  const p = (id: string, more: object = {}) => ({ id, role: 'staff', state: 'idle', startedAt: null, lastBeat: null, reports: [], hiredAt: AT, ...more }) as unknown as A
  const why = { notStarting: { reason: 'why' } }
  assert.equal(unstartedWords({}, [p('a', { lastBeat: AT }), p('o', { hiredAt: undefined })]), '')
  assert.equal(unstartedWords({}, [p('a')]), '1 hired, not started yet')
  assert.equal(unstartedWords({}, [p('a'), p('b', why)]), '2 hired, not started yet (1 with a written reason)')
  assert.equal(unstartedWords({}, [p('b', why), p('c', why)]), '2 hired, not started yet (2 with a written reason)')
})
