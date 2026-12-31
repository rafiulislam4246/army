// s-stale (30 Dec 2026). Two waiters that found the same dead lock at the same moment could
// both take it, and one update was lost: 3 of 60 trials with four waiters. And a holder that
// slept through its own lock wrote old data over new.
//
// Run: node --test test/lock-stress.test.js
// Long: ARMY_LOCK_TRIALS=600 node --test --test-name-pattern="four waiters" test/lock-stress.test.js
// ARMY_LOCK_KINDS=old,old,old,old runs the code from before the fix, which fails.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fork, spawn, spawnSync } from 'node:child_process'
import { tryLock, holds, release, LOCK_STALE_MS } from '../bin/run-lock.mjs'
import { sandbox, REPO } from './helpers.mjs'

const outer = process.env.ARMY_SUPERVISOR
process.env.ARMY_SUPERVISOR = 'off'
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'army-lock-'))
after(() => { fs.rmSync(base, { recursive: true, force: true }); if (outer === undefined) delete process.env.ARMY_SUPERVISOR; else process.env.ARMY_SUPERVISOR = outer })
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
let seq = 0
const freshDir = () => { const d = path.join(base, `t${++seq}`); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'count'), '0'); return d }
const DEAD_PID = spawnSync(process.execPath, ['-e', '']).pid
const age = (lock, ms) => { const t = new Date(Date.now() - ms); fs.utimesSync(lock, t, t) }
// What is there when the waiters arrive: nothing, a dead lock of the older code, a dead lock
// of this code, or one whose process died between making the directory and its token.
const LEFT = {
  nothing: () => {},
  'older code': (l) => { fs.mkdirSync(l); age(l, 60000) },
  'this code': (l) => { fs.mkdirSync(l, 0o700); fs.writeFileSync(path.join(l, `${DEAD_PID}-1-aa`), ''); age(l, 60000) },
  'half made': (l) => { fs.mkdirSync(l, 0o700); fs.writeFileSync(path.join(l, 'claim'), ''); age(l, 60000) },
}

async function lane(kinds, count, left) {
  const workers = kinds.map(k => fork(path.join(REPO, 'test', 'lock-worker.mjs'), [k], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }))
  const answer = (w) => new Promise((resolve, reject) => { const gone = (c) => reject(new Error(`worker ended ${c}`)); w.once('exit', gone); w.once('message', m => { w.off('exit', gone); resolve(m) }) })
  const bad = []
  try {
    await Promise.all(workers.map(answer))
    // A broken lock can cost 20 seconds a trial, so a group gives up after five bad ones.
    for (let i = 0; i < count && bad.length < 5; i++) {
      const dir = freshDir()
      const was = left[i % left.length]
      LEFT[was](path.join(dir, '.lock'))
      const all = Promise.all(workers.map(answer))
      const at = Date.now() + 8
      for (const w of workers) w.send({ dir, at })
      const got = await all
      const n = Number(fs.readFileSync(path.join(dir, 'count'), 'utf8'))
      if (got.some(g => g.met || g.error) || n !== kinds.length || fs.existsSync(path.join(dir, '.lock'))) {
        bad.push(`trial ${i} (${was}): counted ${n} of ${kinds.length}${got.some(g => g.met) ? ', two inside at once' : ''}${got.map(g => g.error ? `, ${g.error}` : '').join('')}`)
      }
      fs.rmSync(dir, { recursive: true, force: true })
    }
  } finally { for (const w of workers) w.kill() }
  return bad
}

// Waiters mostly sleep, so a few groups of four run side by side.
const LANES = 3
async function trials(kinds, count, left = Object.keys(LEFT)) {
  return (await Promise.all(Array.from({ length: LANES }, () => lane(kinds, Math.ceil(count / LANES), left)))).flat()
}

const TRIALS = Number(process.env.ARMY_LOCK_TRIALS) || 150
const MIXES = process.env.ARMY_LOCK_KINDS ? [process.env.ARMY_LOCK_KINDS.split(',')]
  // One waiter on the older code at most: two of those can still collide with each other.
  : [['new', 'new', 'new', 'new'], ['new', 'new', 'dash', 'dash'], ['old', 'new', 'new', 'dash']]
for (const kinds of MIXES) {
  test(`four waiters at one instant, ${TRIALS} times (${kinds.join(', ')}): one at a time, nothing lost, no lock left`, async () => {
    // The older code cannot remove a lock with a token in it, so alone it is given its own kind.
    const bad = await trials(kinds, TRIALS, kinds.every(k => k === 'old') ? ['nothing', 'older code'] : undefined)
    assert.deepEqual(bad.slice(0, 10), [], `${bad.length} trials went wrong, of ${TRIALS} at most`)
  })
}

test('a dead holder\'s lock is taken over, a young one and a living holder\'s are not, however old', () => {
  const lock = path.join(freshDir(), '.lock')
  const first = tryLock(lock)
  assert.ok(first && holds(first))
  assert.equal(tryLock(lock), null)
  release(first)
  assert.equal(fs.existsSync(lock), false)

  LEFT['this code'](lock)
  age(lock, LOCK_STALE_MS - 2000)
  assert.equal(tryLock(lock), null, 'a young lock was taken')
  age(lock, LOCK_STALE_MS + 2000)
  const t = tryLock(lock)
  assert.ok(t, 'a dead one was not taken over')
  release(t)

  const living = tryLock(lock)
  age(lock, 800000)
  assert.equal(tryLock(lock), null, 'a living holder lost its lock')
  release(living)
  // A token from an hour before this process started: the number was given out again.
  fs.mkdirSync(lock, 0o700)
  fs.writeFileSync(path.join(lock, `${process.pid}-${Math.round(performance.timeOrigin - 3600000)}-aa`), '')
  age(lock, 60000)
  const again = tryLock(lock)
  assert.ok(again, 'a reused process number kept a dead lock for ever')
  release(again)
})

// The same race, step by step: something happens in the instant before the waiter's first
// change to the lock, after it has judged the lock dead (or free).
function interrupted(lock, what) {
  const real = { renameSync: fs.renameSync, writeFileSync: fs.writeFileSync }
  const back = () => Object.assign(fs, real)
  for (const k of Object.keys(real)) fs[k] = (...a) => { back(); what(); return real[k](...a) }
  try { return tryLock(lock) } finally { back() }
}
for (const was of Object.keys(LEFT)) {
  test(`a waiter that is overtaken at the last moment gives way (left there: ${was})`, () => {
    const lock = path.join(freshDir(), '.lock')
    LEFT[was](lock)
    if (was !== 'nothing') {
      let other
      assert.equal(interrupted(lock, () => { other = tryLock(lock) }), null, 'both took it')
      assert.equal(holds(other), true)
      assert.deepEqual(fs.readdirSync(lock), [path.basename(other)])
      release(other)
      // Overtaken by one that has finished, and a third that holds it now.
      LEFT[was](lock)
      assert.equal(interrupted(lock, () => { release(tryLock(lock)); other = tryLock(lock) }), null, 'took a third one\'s lock')
      assert.equal(holds(other), true)
      release(other)
      LEFT[was](lock)
    }
    // Overtaken by a process on the older code, whose lock is an empty directory.
    if (was === 'nothing' || was === 'older code') {
      assert.equal(interrupted(lock, () => { fs.rmdirSync(lock); fs.mkdirSync(lock) }), null, 'took a lock the older code had just made')
      assert.deepEqual(fs.readdirSync(lock), [])
    }
  })
}

test('a holder that lost its lock does not remove the next one\'s', () => {
  const lock = path.join(freshDir(), '.lock')
  const mine = tryLock(lock)
  fs.rmSync(lock, { recursive: true })
  const theirs = tryLock(lock)
  assert.equal(holds(mine), false)
  release(mine)
  assert.equal(holds(theirs), true)
  release(theirs)
})

// ------------------------------------------------------------------ a sleeping laptop
// The command stops itself just before it writes messages.json, with the lock held.
const PRELOAD = path.join(base, 'pause.mjs')
fs.writeFileSync(PRELOAD, `import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
const real = fs[process.env.PAUSE_AT]
fs[process.env.PAUSE_AT] = function (f, ...r) {
  if (/messages\\.json\\./.test(String(f)) && !fs.existsSync(process.env.PAUSE)) { fs.mkdirSync(process.env.PAUSE); process.kill(process.pid, 'SIGSTOP') }
  return real.call(fs, f, ...r)
}
syncBuiltinESMExports()
`)
function command(sb, runId, question, extra = [], env = {}) {
  const c = spawn(process.execPath, [...extra, sb.cli, 'msg', '--run', runId, '--from', 'staff-a', '--to', 'th-test', '--question', question],
    { env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1', ...env } })
  const r = { pid: c.pid, out: '', err: '' }
  c.stdout.on('data', d => { r.out += d }); c.stderr.on('data', d => { r.err += d })
  r.ended = new Promise(res => c.on('exit', code => res(code)))
  return r
}
async function asleep(sb, runId, at) {
  const mark = path.join(sb.root, `asleep-${at}`)
  const h = command(sb, runId, 'holder', ['--import', PRELOAD], { PAUSE: mark, PAUSE_AT: at })
  while (!fs.existsSync(mark)) await sleep(10)
  await sleep(100)
  return h
}
const said = (sb, runId) => sb.readRun(runId, 'messages.json').items.map(x => x.question)

test('a command that slept 13 minutes with the lock keeps it, and what the one that waited wrote is kept too', async () => {
  const sb = sandbox()
  try {
    const runId = sb.newRun()
    const h = await asleep(sb, runId, 'writeFileSync')
    age(path.join(sb.root, 'runs', runId, '.lock'), 800000)
    const w = command(sb, runId, 'waiter')
    await sleep(1200)
    process.kill(h.pid, 'SIGCONT')
    assert.deepEqual([await h.ended, await w.ended], [0, 0], h.err + w.err)
    assert.deepEqual(said(sb, runId), ['holder', 'waiter'])
  } finally { sb.cleanup() }
})

for (const at of ['writeFileSync', 'renameSync']) {
  test(`a command whose lock was taken all the same (asleep at ${at}) says so, and leaves the new lock alone`, async () => {
    const sb = sandbox()
    try {
      const runId = sb.newRun()
      const file = path.join(sb.root, 'runs', runId, 'messages.json')
      const lock = path.join(sb.root, 'runs', runId, '.lock')
      const h = await asleep(sb, runId, at)
      fs.rmSync(lock, { recursive: true })
      const theirs = tryLock(lock)
      const newer = JSON.stringify({ items: [{ id: 'newer', question: 'newer' }] })
      fs.writeFileSync(file, newer)
      process.kill(h.pid, 'SIGCONT')
      assert.equal(await h.ended, 1, 'it reported success')
      assert.equal(h.out, '')
      assert.match(h.err, /the lock was lost while this command was working/)
      assert.equal(holds(theirs), true, 'it removed the new lock')
      // Asleep between the check and the rename itself, a write cannot be called back: the
      // command then says that it may be gone.
      if (at === 'writeFileSync') assert.equal(fs.readFileSync(file, 'utf8'), newer, 'it wrote over newer data')
      else assert.match(h.err, /may be gone/)
      assert.deepEqual(fs.readdirSync(path.dirname(file)).filter(f => f.endsWith('.tmp')), [])
      release(theirs)
    } finally { sb.cleanup() }
  })
}
