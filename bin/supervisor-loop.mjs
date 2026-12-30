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
// Everything it writes goes through supervisor-lib's guard: docs/proposals/ and
// runs/<runId>/ only. Its own record is runs/<runId>/supervisor/log.ndjson.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { tick, pidAlive, loopPid, writePid, clearPid, appendGuarded, codeSignature, spawnLoop } from './supervisor-lib.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const runId = process.argv[2]
if (!runId || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(runId) || runId.includes('..')) {
  process.stderr.write('usage: supervisor-loop <runId>\n'); process.exit(2)
}
const dir = path.join(ROOT, 'runs', runId)
const logFile = path.join(dir, 'supervisor', 'log.ndjson')
const INTERVAL = Math.max(200, Number(process.env.ARMY_SUPERVISOR_INTERVAL_MS) || 180000)
const STOP_PHASES = new Set(['done', 'stopped'])

const ti = process.argv.indexOf('--takeover')
const takeover = ti > 0 ? Number(process.argv[ti + 1]) : null
const other = loopPid(ROOT, runId)
// One loop per run. The one exception: a loop started to replace a loop running
// older code takes the pid file; the old one exits when it no longer sees itself.
if (other && other !== process.pid && pidAlive(other) && other !== takeover) process.exit(0)
if (!fs.existsSync(path.join(dir, 'army.json'))) process.exit(0)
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

function once() {
  if (!fs.existsSync(dir)) process.exit(0)
  if (loopPid(ROOT, runId) !== process.pid) process.exit(0)           // replaced by another loop
  // The code this process loaded has changed on disk: start a fresh loop on the new
  // code and exit, so a tightened guard or cap applies to live runs at once.
  if (codeSignature() !== SIGNATURE) {
    log({ msg: 'code changed, restarting' })
    try { spawnLoop(ROOT, runId, process.pid) } catch { /* the next CLI call starts one */ }
    process.exit(0)
  }
  const p = phase()
  if (p === null) stop('army.json unreadable, supervisor loop stopping')
  if (STOP_PHASES.has(p)) stop(`phase ${p}, supervisor loop stopping`)
  try { tick({ root: ROOT, runId, now: Date.now() }) } catch (e) { log({ msg: 'tick failed', error: String(e && e.message || e) }) }
}

once()
setInterval(once, INTERVAL)
