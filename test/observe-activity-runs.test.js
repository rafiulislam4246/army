// r2-observe — /activity and /runs shaping
// (dashboard/components/sections/activity/shape.ts, dashboard/components/sections/runs/shape.ts).
//
// Run: node --test test/observe-activity-runs.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { activityRows, LEVEL_WORD, agentsIn } from '../dashboard/components/sections/activity/shape.ts'
import { runRows, phaseWord } from '../dashboard/components/sections/runs/shape.ts'

test('activityRows: newest first; equal timestamps keep the later-logged line on top', () => {
  const ev = [
    { at: '2026-12-29T01:00:00Z', kind: 'log', agent: 'a', level: 'info', msg: 'one' },
    { at: '2026-12-29T03:00:00Z', kind: 'log', agent: 'b', level: 'warn', msg: 'three' },
    { at: '2026-12-29T02:00:00Z', kind: 'log', agent: 'a', level: 'ok', msg: 'two' },
    { at: '2026-12-29T03:00:00Z', kind: 'report', agent: 'c', level: 'ok', msg: 'three-b' },
  ]
  assert.deepEqual(activityRows(ev).map((r) => r.msg), ['three-b', 'three', 'two', 'one'])
})

test('activityRows: every row carries its level as a word, an unknown level reads info', () => {
  const rows = activityRows([
    { at: 'x', kind: 'log', level: 'fail', msg: 'f' },
    { at: 'y', kind: 'log', msg: 'none' },
    { at: 'z', kind: 'log', level: 'weird', msg: 'w' },
  ])
  const by = Object.fromEntries(rows.map((r) => [r.msg, r]))
  assert.equal(by.f.levelWord, LEVEL_WORD.fail)
  assert.equal(by.none.level, 'info')
  assert.equal(by.w.level, 'info')
  assert.equal(by.none.agent, null)
  assert.ok(rows.every((r) => typeof r.key === 'string' && r.key.length > 0))
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length, 'keys are unique')
})

test('activityRows: filter by agent and by level', () => {
  const ev = [
    { at: '1', kind: 'log', agent: 'a', level: 'info', msg: 'a1' },
    { at: '2', kind: 'log', agent: 'b', level: 'fail', msg: 'b1' },
    { at: '3', kind: 'log', agent: 'a', level: 'fail', msg: 'a2' },
  ]
  assert.deepEqual(activityRows(ev, { agent: 'a' }).map((r) => r.msg), ['a2', 'a1'])
  assert.deepEqual(activityRows(ev, { level: 'fail' }).map((r) => r.msg), ['a2', 'b1'])
  assert.deepEqual(activityRows(ev, { agent: 'a', level: 'fail' }).map((r) => r.msg), ['a2'])
  assert.deepEqual(activityRows(ev, { agent: null, level: null }).length, 3)
})

test('agentsIn: distinct agents with counts, busiest first', () => {
  const ev = [{ agent: 'a' }, { agent: 'b' }, { agent: 'a' }, { agent: null }].map((e, i) => ({ at: String(i), kind: 'log', msg: 'm', ...e }))
  assert.deepEqual(agentsIn(ev), [{ agent: 'a', n: 2 }, { agent: 'b', n: 1 }])
})

const run = (runId, createdAt, phase, extra = {}) => ({ runId, project: `P ${runId}`, createdAt, updatedAt: createdAt, phase, agents: [{}, {}], stats: { done: 1, total: 4 }, ...extra })

test('runRows: newest created first, the picked run marked, counts from the run', () => {
  const rows = runRows([run('old', '2026-12-27T00:00:00Z', 'done'), run('new', '2026-12-29T00:00:00Z', 'running'), run('mid', '2026-12-28T00:00:00Z', 'awaiting-go')], 'mid')
  assert.deepEqual(rows.map((r) => r.runId), ['new', 'mid', 'old'])
  assert.equal(rows[1].selected, true)
  assert.equal(rows[0].selected, false)
  assert.equal(rows[0].agents, 2)
  assert.equal(rows[0].tasks, '1 of 4 tasks done')
  assert.equal(rows[1].phaseWord, 'awaiting go')
  assert.equal(rows[2].ended, true)
  assert.equal(rows[0].ended, false)
})

test('runRows: a run with no project, no stats, no createdAt still lists honestly', () => {
  const [r] = runRows([{ runId: 'bare', phase: 'intake', agents: [] }], null)
  assert.equal(r.project, 'bare')
  assert.equal(r.createdAt, null)
  assert.equal(r.tasks, 'no tasks yet')
})

test('phaseWord: known phases in words, unknown passes through, missing says unknown', () => {
  assert.equal(phaseWord('running'), 'running')
  assert.equal(phaseWord('stopped'), 'stopped')
  assert.equal(phaseWord('awaiting-go'), 'awaiting go')
  assert.equal(phaseWord(undefined), 'unknown')
})
