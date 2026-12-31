// The run in front stays in front until Rafiul picks another (s-dash-run). Every control
// writes to it, so if it moved by itself his order would go to another project.
//
// Run (from dashboard/): node --test test/front-run.test.ts

import test from 'node:test'
import assert from 'node:assert/strict'
import { frontRun, offerInstead } from '../components/shell/pickRun.ts'

const r = (runId: string, minute: number, phase = 'running') => ({ runId, phase, updatedAt: `2026-12-31T04:${String(minute).padStart(2, '0')}:00Z` })
/** The shell, one snapshot after the other: what is shown becomes the pick (ShellContext). */
const watch = (snaps: ReturnType<typeof r>[][], picked: string | null = null) => {
  let front: ReturnType<typeof r> | null = null
  return snaps.map((runs) => { front = frontRun(runs, picked, front); picked = front?.runId ?? picked; return front?.runId ?? null })
}

test('a fresh tab starts on the running run updated last', () => {
  assert.equal(frontRun([r('a', 5), r('b', 9), r('c', 11, 'done')], null, null)?.runId, 'b')
  assert.equal(frontRun([], null, null), null)
})

test('another run that is updated later does not take its place', () => {
  assert.deepEqual(watch([[r('a', 5), r('b', 3)], [r('a', 5), r('b', 9)], [r('b', 12), r('a', 5), r('new', 13)]]), ['a', 'a', 'a'])
})

test('a run that ends stays in front', () => {
  for (const phase of ['done', 'stopped']) assert.deepEqual(watch([[r('a', 5), r('b', 3)], [r('a', 6, phase), r('b', 9)]]), ['a', 'a'])
})

test('a snapshot without it, or an empty one, moves nothing: the last copy stays, and the fresh one replaces it', () => {
  assert.deepEqual(watch([[r('a', 5), r('b', 3)], [r('b', 9)], [], [r('b', 10), r('a', 11)]]), ['a', 'a', 'a', 'a'])
  assert.deepEqual(watch([[r('a', 5), r('b', 3)], [r('b', 9)]], 'a'), ['a', 'a'], 'also when he picked it himself')
  const held = r('a', 5)
  assert.equal(frontRun([r('b', 9)], 'a', held), held)
  assert.equal(frontRun([r('a', 7)], null, held)?.updatedAt, r('a', 7).updatedAt)
})

test('his pick moves it, at any time', () => {
  assert.equal(frontRun([r('a', 5), r('b', 3)], 'b', r('a', 5))?.runId, 'b')
  assert.equal(frontRun([r('a', 5), r('b', 3, 'done')], 'b', null)?.runId, 'b')
})

test('a pick that is not there leaves the run in front where it is, and never takes over later', () => {
  assert.deepEqual(watch([[r('a', 5)], [r('a', 5), r('late', 9)]], 'late'), ['a', 'a'])
})

test('a running run is offered only once the one in front has ended', () => {
  const runs = [r('a', 5), r('b', 9)]
  assert.equal(offerInstead(runs, r('a', 5)), null)
  assert.equal(offerInstead(runs, r('a', 5, 'done'))?.runId, 'b')
  assert.equal(offerInstead(runs, r('a', 5, 'stopped'))?.runId, 'b')
  assert.equal(offerInstead([r('a', 5, 'done'), r('b', 9, 'done')], r('a', 5, 'done')), null, 'nothing is running')
  assert.equal(offerInstead(runs, null), null)
})
