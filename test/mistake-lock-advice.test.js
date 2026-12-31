// From the ruling on s-stale (31 Dec). The lock error told its reader to end the process that
// holds the lock, and the reader is an agent, which may not end a process it did not start.
//
// Run: node --test test/mistake-lock-advice.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'
import { tryLock, release } from '../bin/run-lock.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())

test('a lock that is free is taken; one that stays held says to tell the commander, not to end the process', () => {
  const runId = sb.newRun()
  const log = () => sb.run('task', '--run', runId, '--id', 't1', '--state', 'doing')
  assert.equal(log().code, 0)
  // The real wait is 20 s; the copy in this sandbox waits 0.3 s.
  const src = fs.readFileSync(sb.cli, 'utf8')
  assert.ok(src.includes('LOCK_WAIT_MS = 20000'))
  fs.writeFileSync(sb.cli, src.replace('LOCK_WAIT_MS = 20000', 'LOCK_WAIT_MS = 300'))
  const token = tryLock(path.join(sb.root, 'runs', runId, '.lock'))
  assert.ok(token)
  try {
    const r = log()
    assert.equal(r.code, 1)
    assert.match(r.err, new RegExp(`process ${process.pid} holds it.*report process ${process.pid} to the commander`))
    assert.doesNotMatch(r.err, /, end it/)
  } finally { release(token) }
  assert.equal(log().code, 0)
})
