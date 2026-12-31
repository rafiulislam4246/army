// r2-verdict-target round 1 (staff-mcp): sandboxes left supervisor-loop.mjs running.
// A CLI command on a run in phase running starts the loop (bin/supervisor-lib.mjs
// ensureLoop). sandbox().cleanup() now stops every loop under that sandbox.
//
// Run: node --test test/sandbox-teardown.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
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

// 30 Dec 2026: cleanup() signalled the loop and removed the folder in the same breath. A
// loop still writing at that moment made rmSync throw ENOTEMPTY, which failed whichever
// test was tearing down: 2 of 12 runs of plan-validate.test.js on an unchanged tree.
// This stand-in loop takes 400 ms to die and writes the whole time, so the race is certain.
test('cleanup() waits for a loop that is still writing before it removes the folder', async () => {
  const sb = sandbox()
  const loop = path.join(sb.root, 'bin', 'supervisor-loop.mjs')
  fs.writeFileSync(loop, `
import fs from 'node:fs'
import path from 'node:path'
const dir = path.join(process.argv[2], 'runs', 'busy')
let n = 0
const write = () => { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, String(n++)), 'x') } catch { /* being removed */ } }
process.on('SIGTERM', () => setTimeout(() => process.exit(0), 400))
setInterval(() => { for (let i = 0; i < 50; i++) write() }, 1)
`)
  // Through a shell, so the loop is not this process's child, as the real detached one is not.
  spawnSync('/bin/sh', ['-c', '"$0" "$1" "$2" >/dev/null 2>&1 &', process.execPath, loop, sb.root])
  const busy = path.join(sb.root, 'runs', 'busy')
  for (let i = 0; i < 50 && !fs.existsSync(busy); i++) await sleep(100)
  assert.ok(fs.existsSync(busy), 'the stand-in loop never wrote: the test proves nothing')
  const pids = loops(sb.root)
  try {
    sb.cleanup()
    assert.deepEqual(pids.filter(alive), [], 'cleanup() returned while the loop was still alive')
    await sleep(500)
    assert.equal(fs.existsSync(sb.root), false, 'the folder came back after cleanup()')
  } finally {
    for (const p of pids.filter(alive)) try { process.kill(p, 'SIGKILL') } catch { /* gone */ }
    fs.rmSync(sb.root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
  }
})
