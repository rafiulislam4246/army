// r2-verdict-target round 1 (staff-mcp): sandboxes left supervisor-loop.mjs running.
// A CLI command on a run in phase running starts the loop (bin/supervisor-lib.mjs
// ensureLoop). sandbox().cleanup() now stops every loop under that sandbox.
//
// Run: node --test test/sandbox-teardown.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const loops = (root) => (spawnSync('pgrep', ['-f', path.join(root, 'bin', 'supervisor-loop.mjs')], { encoding: 'utf8' }).stdout || '')
  .split('\n').map(Number).filter(n => n > 0)

test('cleanup() stops the supervisor loop a test started', async () => {
  const realBefore = realTreeSnapshot()
  const outer = process.env.ARMY_SUPERVISOR
  delete process.env.ARMY_SUPERVISOR   // the loop must really start for this test to mean anything
  const sb = sandbox()
  let pids = []
  try {
    const runId = sb.newRun()
    const r = sb.run('phase', 'running', '--run', runId)
    assert.equal(r.code, 0, r.err)
    for (let i = 0; i < 20 && pids.length === 0; i++) { await sleep(100); pids = loops(sb.root) }
    assert.ok(pids.length > 0, 'no loop started: the test proves nothing')
  } finally {
    sb.cleanup()
    if (outer !== undefined) process.env.ARMY_SUPERVISOR = outer
  }
  for (let i = 0; i < 20 && pids.some(alive); i++) await sleep(100)
  const left = pids.filter(alive)
  for (const p of left) try { process.kill(p) } catch { /* gone */ }
  assert.deepEqual(left, [], 'cleanup() left a supervisor loop running')
  assert.deepEqual(realTreeSnapshot(), realBefore)
})
