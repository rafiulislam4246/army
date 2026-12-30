// staff-drill — which run the shell puts in front (components/shell/pickRun.ts).
//
// Run: node --test test/shell-run-picker.test.js
//
// A fresh session opens on the newest run that is running and is not a throwaway
// (name ends in -throwaway), else the newest run. A drill-down URL
// /board/<dept>/<runId> puts that run in front.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultRunId, runIdFromPath } from '../dashboard/components/shell/pickRun.ts'

const r = (runId, phase, updatedAt) => ({ runId, phase, updatedAt })

test('fresh session: newest running run that is not a throwaway', () => {
  const runs = [
    r('2026-12-28-rooms-proof-throwaway', 'intake', '2026-12-28T23:00:00Z'),
    r('2026-12-29-office-freeze-throwaway', 'running', '2026-12-28T22:59:00Z'),
    r('2026-12-28-army-command-center-complete-it', 'running', '2026-12-28T22:00:00Z'),
    r('2026-12-28-smoke-test', 'running', '2026-12-28T20:00:00Z'),
    r('2026-12-28-army-command-center', 'done', '2026-12-28T23:30:00Z'),
  ]
  assert.equal(defaultRunId(runs), '2026-12-28-army-command-center-complete-it')
})

test('fresh session: no running real run falls back to the newest run', () => {
  const runs = [
    r('a-throwaway', 'running', '2026-12-28T10:00:00Z'),
    r('b', 'done', '2026-12-28T12:00:00Z'),
    r('c', 'stopped', '2026-12-28T11:00:00Z'),
  ]
  assert.equal(defaultRunId(runs), 'b')
})

test('fresh session: no runs at all gives no run', () => {
  assert.equal(defaultRunId([]), null)
})

test('a drill-down URL names its run', () => {
  assert.equal(runIdFromPath('/board/design/2026-12-28-army-command-center-complete-it'), '2026-12-28-army-command-center-complete-it')
  assert.equal(runIdFromPath('/board/design/run%20x'), 'run x')
  assert.equal(runIdFromPath('/board/design'), null)
  assert.equal(runIdFromPath('/overview'), null)
})
