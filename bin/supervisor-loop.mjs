#!/usr/bin/env node
// supervisor-loop — M15. Runs the supervisor on a timer for one run while it is live.
//
//   node bin/supervisor-loop.mjs <runId>
//
// Nobody types this. bin/army.mjs starts it (detached) after any command on a run
// whose phase is `running`, when no loop for that run is alive. It ticks at once,
// then every ARMY_SUPERVISOR_INTERVAL_MS (default 180000 = 3 minutes), and stops by
// itself when the run reaches `done` or `stopped`, or its folder disappears.
//
// Everything it writes goes through supervisor-lib's guard: docs/proposals/ and the
// run's own folder only. Its own record is supervisor/log.ndjson in there.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { tick, pidAlive, loopPid, writePid, clearPid, appendGuarded, codeSignature, spawnLoop, mayWatch, dashboardUrl, askDashboard, HANDOVER_MS, SUPERVISOR_ID } from './supervisor-lib.mjs'
import { runPath } from './org-lib.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const runId = process.argv[2]
if (!runId || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(runId) || runId.includes('..')) {
  process.stderr.write('usage: supervisor-loop <runId>\n'); process.exit(2)
}
const dir = runPath(ROOT, runId)
const logFile = path.join(dir, 'supervisor', 'log.ndjson')
const INTERVAL = Math.max(200, Number(process.env.ARMY_SUPERVISOR_INTERVAL_MS) || 180000)
const HANDOVER = Math.max(200, Number(process.env.ARMY_SUPERVISOR_HANDOVER_MS) || HANDOVER_MS)
const STARTED = new Date()
const STOP_PHASES = new Set(['done', 'stopped'])

const ti = process.argv.indexOf('--takeover')
const takeover = ti > 0 ? Number(process.argv[ti + 1]) : null
const other = loopPid(ROOT, runId)
// One loop per run. The one exception: a loop started to replace a loop running
// older code takes the pid file; the old one exits when the new one has stayed alive in there.
if (other && other !== process.pid && pidAlive(other) && other !== takeover) process.exit(0)
if (!fs.existsSync(path.join(dir, 'army.json'))) process.exit(0)
// s-nag: a run that was only copied into this folder is watched by its own project.
if (!mayWatch(ROOT, runId, { takeover: takeover !== null })) process.exit(0)
writePid(ROOT, runId, process.pid)

const log = (o) => { try { appendGuarded(ROOT, runId, logFile, `${JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...o })}\n`) } catch { /* run folder gone */ } }
log({ msg: takeover ? `supervisor loop took over from stale loop ${takeover} (older code), every ${Math.round(INTERVAL / 1000)}s` : `supervisor loop started, every ${Math.round(INTERVAL / 1000)}s` })
const SIGNATURE = codeSignature()

function phase() {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'army.json'), 'utf8')).phase } catch { return null }
}

function stop(why) {
  log({ msg: why })
  try { if (loopPid(ROOT, runId) === process.pid) clearPid(ROOT, runId) } catch { /* gone */ }
  process.exit(0)
}

const wait = (ms) => new Promise(r => setTimeout(r, ms))
// Is another live loop in the pid file? A file that names nobody alive, or that is being
// written at this moment, is not one: leaving on that would leave the run unwatched.
function replaced() { const p = loopPid(ROOT, runId); return p !== process.pid && pidAlive(p) }

// One look at a live new loop is not enough to leave: new code can take the file and break a
// moment later. While the file names another, this loop does not look at the run. It leaves when
// the other one is still alive and still in the file after PROVEN_MS, and else takes the file back.
const PROVEN_MS = 3000
let giving = null   // one watch at a time, whoever asks
function giveWay() { return giving ??= watchTheOther().finally(() => { giving = null }) }
async function watchTheOther() {
  if (loopPid(ROOT, runId) === process.pid) return
  if (!replaced()) await wait(100)   // it may be in the middle of writing its number
  while (replaced()) {
    const other = loopPid(ROOT, runId)
    const until = Date.now() + PROVEN_MS
    let there = true
    while (there && Date.now() < until) { await wait(100); there = loopPid(ROOT, runId) === other && pidAlive(other) }
    if (there) process.exit(0)
  }
  stopIfClosed()
  if (loopPid(ROOT, runId) === process.pid) return
  writePid(ROOT, runId, process.pid, STARTED)
  log({ msg: 'the pid file named no live loop, taken back' })
  if (codeSignature() !== SIGNATURE) sayStuck()
}

function stopIfClosed() {
  if (!fs.existsSync(dir)) process.exit(0)
  const p = phase()
  if (p === null) stop('army.json unreadable, supervisor loop stopping')
  if (STOP_PHASES.has(p)) stop(`phase ${p}, supervisor loop stopping`)
}

// Once for each version of the code that did not hold.
let said = null
function sayStuck() {
  if (said === codeSignature()) return
  said = codeSignature()
  appendGuarded(ROOT, runId, path.join(dir, 'events.ndjson'), `${JSON.stringify({
    at: new Date().toISOString(), kind: 'log', level: 'warn', agent: SUPERVISOR_ID,
    msg: `The watcher of this run could not restart on the changed program, so it goes on with the old one and tries again at the next change. To see why: node ${fileURLToPath(import.meta.url)} ${runId}`,
  })}\n`)
}

async function stillMine() {
  if (!fs.existsSync(dir)) process.exit(0)
  await giveWay()
  stopIfClosed()
  // The code this process loaded has changed on disk: hand over to a fresh loop on the
  // new code, so a tightened guard or cap applies to live runs at once.
  if (codeSignature() !== SIGNATURE) {
    if (codeSignature() !== tried) { await handOver(); return stillMine() }
  } else tried = SIGNATURE
}

// Leaves only when the new loop has the run (giveWay). One that cannot start, because a file
// it needs has not landed yet, used to leave the run with no watcher and nobody told.
let tried = SIGNATURE   // the newest code a replacement was started on
async function handOver() {
  const until = Date.now() + HANDOVER
  let child = null
  let running = false
  const start = () => {
    tried = codeSignature()
    log({ msg: 'code changed, restarting' })
    try {
      child = spawnLoop(ROOT, runId, process.pid)
      running = true
      for (const end of ['exit', 'error']) child.once(end, () => { running = false })
    } catch { running = false }
  }
  start()
  while (Date.now() < until) {
    await wait(100)
    await giveWay()
    if (!running && codeSignature() === SIGNATURE) return   // the change was taken back
    if (!running && codeSignature() !== tried) start()      // the rest of it has landed
  }
  // It may take the file at this very moment, so it is ended first and looked for after.
  if (running) child.kill('SIGKILL')
  while (running) await wait(20)
  await giveWay()
  log({ msg: `the new code did not take over in ${Math.round(HANDOVER / 1000)}s, staying on the old code` })
  sayStuck()
}

let busy = false
async function once() {
  if (busy) return
  busy = true
  try {
    await stillMine()
    // Row 17. Asking can take 30 seconds, so look again whether this loop still owns the run.
    const url = dashboardUrl(ROOT)
    const dashboard = url ? { url, ok: await askDashboard(url) } : null
    if (url) await stillMine()
    tick({ root: ROOT, runId, now: Date.now(), dashboard })
  } catch (e) { log({ msg: 'tick failed', error: String(e && e.message || e) }) } finally { busy = false }
}

once()
setInterval(once, INTERVAL)
// Two loops started in the same moment both take the file; the one it does not name leaves here.
setInterval(() => { giveWay().catch(() => { /* the next look says why */ }) }, 1000)
// s-nag: a loop started from a test ends with the test, even one that was killed before its
// cleanup. test/helpers.mjs sets this to its own pid; nothing else does.
const owner = Number(process.env.ARMY_SUPERVISOR_OWNER)
if (owner) setInterval(() => { if (!pidAlive(owner)) stop(`the test that started this loop (pid ${owner}) is gone, supervisor loop stopping`) }, 500)
