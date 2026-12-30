#!/usr/bin/env node
// Scratch dashboard: a second Next dev server that cannot break the live one on 7777.
//
//   cd /Users/rafiulislam/Work/n8n/army/dashboard
//   node scripts/scratch-dev.mjs --port 7799 --runs <dir> [--dist-dir .next-<name>] [--dry-run]
//
// Why this exists (docs/MISTAKES.md row 37): two `next dev` servers in this folder
// share `.next/`. Next's dev hot reloader empties its distDir on start (everything
// but cache/), so the second server wiped the live server's manifests and Rafiul's
// dashboard went 404, then 500, then 000.
//
// What it isolates, and how:
//   build folder  ARMY_DIST_DIR=.next-scratch-<port>  read by next.config.mjs. The name
//                 must be `.next-<name>`: the leading dot keeps it out of tsc's `**/*.ts`
//                 glob, and the `.next` prefix matches Next's own webpack watch-ignore
//                 regex, so neither server watches the other's output.
//   tsconfig      ARMY_TSCONFIG=.tsconfig.scratch-<port>.json, written here with
//                 `extends: ./tsconfig.json`. With a custom distDir, Next rewrites the
//                 tsconfig it is given to add `<distDir>/types/**/*.ts`; the live server
//                 watches tsconfig.json and restarts on any change. This file already
//                 carries that include, so Next has nothing to write.
//   next-env.d.ts Next always rewrites it to point at its own distDir. It is types-only
//                 (the live server never reads it at runtime), but it is shared, so this
//                 script saves it before start and puts it back once the scratch server
//                 is ready, and again when it exits.
//   runs          ARMY_RUNS=<dir>, read by lib/state.ts. Required, and never the live
//                 runs/ folder: the dashboard writes orders and answers into it.
//   port          required, never 7777, and refused if anything already listens on it.
//
// It never deletes a build folder. Clearing one is a destructive step that asks first.

import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const LIVE_PORT = 7777
const HOST = '127.0.0.1'
const MAX_DASHBOARDS = 2 // machine cap, BRIEF gotcha 6

const DASH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LIVE_RUNS = path.resolve(DASH, '..', 'runs')
const NEXT_BIN = path.join(DASH, 'node_modules', 'next', 'dist', 'bin', 'next')

function refuse(msg) {
  process.stderr.write(`scratch-dev: refused. ${msg}\n`)
  process.exit(2)
}

// ---------------------------------------------------------------- args

const FLAGS = new Set(['--port', '--runs', '--dist-dir'])
const SWITCHES = new Set(['--dry-run', '--help'])

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const eq = a.indexOf('=')
    const key = eq > 0 ? a.slice(0, eq) : a
    if (SWITCHES.has(key) && eq < 0) { out[key] = true; continue }
    if (!FLAGS.has(key)) refuse(`unknown argument "${a}". Flags: --port, --runs, --dist-dir, --dry-run.`)
    let val
    if (eq > 0) val = a.slice(eq + 1)
    else {
      val = argv[i + 1]
      if (val === undefined || val.startsWith('--')) refuse(`${key} needs a value.`)
      i++
    }
    out[key] = val
  }
  return out
}

const USAGE = 'usage: node scripts/scratch-dev.mjs --port <n, not 7777> --runs <dir, not the live runs/> [--dist-dir .next-<name>] [--dry-run]'

const args = parseArgs(process.argv.slice(2))
if (args['--help']) { process.stdout.write(USAGE + '\n'); process.exit(0) }

// port
if (args['--port'] === undefined) refuse(`--port is required, and it may not be ${LIVE_PORT}. ${USAGE}`)
if (!/^\d+$/.test(args['--port'])) refuse(`--port must be a whole number, got "${args['--port']}".`)
const port = Number(args['--port'])
if (port === LIVE_PORT) refuse(`port ${LIVE_PORT} is the live dashboard. Pick another port, e.g. 7799.`)
if (port < 1 || port > 65535) refuse(`--port must be between 1 and 65535, got ${port}.`)

// runs
if (args['--runs'] === undefined) refuse(`--runs is required: a folder of scratch runs, never the live runs/. ${USAGE}`)
const runs = path.resolve(args['--runs'])
let runsReal
try { runsReal = fs.realpathSync(runs) } catch { refuse(`--runs folder does not exist: ${runs}`) }
if (!fs.statSync(runsReal).isDirectory()) refuse(`--runs is not a folder: ${runs}`)
// P6 (qa-r5): compare folders by device + inode, never by string. A string compare let
// `army/RUNS` through on the case-insensitive macOS disk, and let any folder inside or
// above runs/ through. Refuse equal, inside (live is an ancestor of --runs) and above
// (--runs is an ancestor of live).
function idOf(p) {
  const s = fs.statSync(p)
  return `${s.dev}:${s.ino}`
}
function chainIds(p) {
  const ids = new Set()
  for (let d = p; ; d = path.dirname(d)) {
    ids.add(idOf(d))
    if (path.dirname(d) === d) return ids
  }
}
let liveReal = null
try { liveReal = fs.realpathSync(LIVE_RUNS) } catch {}
if (liveReal) {
  const liveId = idOf(liveReal)
  const runsId = idOf(runsReal)
  const why = `A scratch dashboard writes into its runs folder; give it a copy outside ${LIVE_RUNS}.`
  if (runsId === liveId) refuse(`--runs is the live runs folder (${LIVE_RUNS}), spelled ${runs}. ${why}`)
  if (chainIds(runsReal).has(liveId)) refuse(`--runs is inside the live runs folder (${LIVE_RUNS}). ${why}`)
  if (chainIds(liveReal).has(runsId)) refuse(`--runs is a folder above the live runs folder (${LIVE_RUNS}). ${why}`)
}

// dist dir
const distDir = args['--dist-dir'] ?? `.next-scratch-${port}`
if (distDir === '.next' || distDir === '.next/') refuse(`dist dir ".next" is the live dashboard's build folder.`)
if (!/^\.next-[A-Za-z0-9_-]+$/.test(distDir)) refuse(`dist dir must look like ".next-<name>" (letters, digits, - or _), inside dashboard/. Got "${distDir}".`)
const distAbs = path.join(DASH, distDir)
const tsconfigName = `.tsconfig.scratch-${port}.json`
const tsconfigAbs = path.join(DASH, tsconfigName)

// ---------------------------------------------------------------- checks that look at the machine

function portInUse(p) {
  return new Promise((resolve) => {
    const sock = net.connect({ port: p, host: HOST })
    sock.once('connect', () => { sock.destroy(); resolve(true) })
    sock.once('error', () => resolve(false))
    sock.setTimeout(1500, () => { sock.destroy(); resolve(false) })
  })
}

function countNextServers() {
  const r = spawnSync('ps', ['-axo', 'command='], { encoding: 'utf8' })
  if (r.status !== 0) return null
  return r.stdout.split('\n').filter((l) => l.startsWith('next-server')).length
}

if (await portInUse(port)) refuse(`port ${port} is already in use on ${HOST}. Pick a free one.`)

const running = countNextServers()

function plan(stream) {
  stream.write([
    'scratch-dev: using',
    `  port       ${port}  (http://${HOST}:${port})`,
    `  dist dir   ${distAbs}`,
    `  tsconfig   ${tsconfigAbs}`,
    `  runs       ${runsReal}`,
    `  protects   live dashboard on ${LIVE_PORT}, its build folder ${path.join(DASH, '.next')}, live runs ${LIVE_RUNS}`,
    `  next dev   ${running ?? '?'} already running, cap ${MAX_DASHBOARDS}`,
    '',
  ].join('\n'))
}

if (args['--dry-run']) {
  plan(process.stdout)
  process.stdout.write('scratch-dev: dry run, nothing started and nothing written.\n')
  process.exit(0)
}

if (running !== null && running >= MAX_DASHBOARDS) refuse(`${running} Next dev servers are already running; the machine cap is ${MAX_DASHBOARDS}.`)
if (!fs.existsSync(NEXT_BIN)) refuse(`Next is not installed at ${NEXT_BIN}. Installing it is a gated step; ask first.`)

// ---------------------------------------------------------------- start

plan(process.stdout)

const base = JSON.parse(fs.readFileSync(path.join(DASH, 'tsconfig.json'), 'utf8'))
const include = [...(base.include ?? ['next-env.d.ts', '**/*.ts', '**/*.tsx'])]
const scratchTypes = `${distDir}/types/**/*.ts`
if (!include.includes(scratchTypes)) include.push(scratchTypes)
fs.writeFileSync(tsconfigAbs, JSON.stringify({
  extends: './tsconfig.json',
  include,
  exclude: base.exclude ?? ['node_modules'],
}, null, 2) + '\n')

const nextEnvPath = path.join(DASH, 'next-env.d.ts')
const nextEnvSaved = fs.existsSync(nextEnvPath) ? fs.readFileSync(nextEnvPath, 'utf8') : null
function restoreNextEnv() {
  if (nextEnvSaved === null) return
  try {
    if (fs.readFileSync(nextEnvPath, 'utf8') !== nextEnvSaved) {
      fs.writeFileSync(nextEnvPath, nextEnvSaved)
      process.stdout.write('scratch-dev: next-env.d.ts put back to the live server\'s version.\n')
    }
  } catch {}
}

const child = spawn(process.execPath, [NEXT_BIN, 'dev', '-H', HOST, '-p', String(port)], {
  cwd: DASH,
  env: { ...process.env, ARMY_DIST_DIR: distDir, ARMY_TSCONFIG: tsconfigName, ARMY_RUNS: runsReal },
  stdio: ['ignore', 'pipe', 'pipe'],
})
process.stdout.write(`scratch-dev: started next dev, pid ${child.pid} (this script is pid ${process.pid}). Stop with: kill ${process.pid}\n`)

let ready = false
child.stdout.on('data', (buf) => {
  process.stdout.write(buf)
  if (!ready && /Ready in/.test(String(buf))) { ready = true; restoreNextEnv() }
})
child.stderr.on('data', (buf) => process.stderr.write(buf))

let stopping = false
function stop(sig) {
  if (stopping) return
  stopping = true
  child.kill(sig)
  setTimeout(() => { try { child.kill('SIGKILL') } catch {} }, 5000).unref()
}
process.on('SIGINT', () => stop('SIGINT'))
process.on('SIGTERM', () => stop('SIGTERM'))
child.on('exit', (code, signal) => {
  restoreNextEnv()
  process.stdout.write(`scratch-dev: next dev exited (${signal ?? code}). Build folder kept at ${distAbs}.\n`)
  process.exit(code ?? 0)
})
