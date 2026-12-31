#!/usr/bin/env node
// supervisor — M15 commands a human or the head can run. None of them applies anything.
//
//   node bin/supervisor.mjs tick --run <runId>          one pass now (what the loop does)
//   node bin/supervisor.mjs repeats                     the cross-run read: kinds seen in 2+ runs
//   node bin/supervisor.mjs status --run <runId>        is the loop alive, and its last firings
//   node bin/supervisor.mjs apply <proposalId> --run <runId>   always refused
//
// --root <path> points at another army root (tests use it).

import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { tick, findRepeats, applyProposal, loopPid, pidAlive } from './supervisor-lib.mjs'
import { offices, runPath } from './org-lib.mjs'

const argv = process.argv.slice(2)
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null }
const ROOT = flag('--root') ? path.resolve(flag('--root')) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cmd = argv[0]
const runId = flag('--run')
const die = (m, code = 1) => { process.stderr.write(`supervisor: ${m}\n`); process.exit(code) }
try { if (runId) runPath(ROOT, runId); else offices(ROOT) } catch (e) { die(e.message, 2) }

if (cmd === 'apply') {
  try { applyProposal({ id: argv[1] }) } catch (e) { die(e.message) }
} else if (cmd === 'tick') {
  if (!runId) die('--run <runId> is required', 2)
  const r = tick({ root: ROOT, runId, now: Date.now() })
  if (r.error) die(r.error, 2)
  process.stdout.write(`${JSON.stringify({ issues: r.issues.length, events: r.events.length, proposals: r.proposals }, null, 2)}\n`)
} else if (cmd === 'repeats') {
  process.stdout.write(`${JSON.stringify(findRepeats({ root: ROOT, now: Date.now() }), null, 2)}\n`)
} else if (cmd === 'status') {
  if (!runId) die('--run <runId> is required', 2)
  const pid = loopPid(ROOT, runId)
  const f = path.join(runPath(ROOT, runId), 'supervisor', 'log.ndjson')
  const lines = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').slice(-5) : []
  process.stdout.write(`loop pid ${pid || '-'} ${pidAlive(pid) ? 'alive' : 'not running'}\n${lines.join('\n')}\n`)
} else {
  die('usage: supervisor tick --run <id> | repeats | status --run <id> | apply <id> (refused)', 2)
}
