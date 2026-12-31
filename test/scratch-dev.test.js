// r5-tool-distdir — dashboard/scripts/scratch-dev.mjs starts a second dashboard that
// cannot touch Rafiul's live one: its own port (never 7777), its own build folder
// (never .next), its own runs folder (never the live runs/). These tests run the
// script's refusals and its dry run. No test here starts a Next server.
//
// Run: node --test test/scratch-dev.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DASH = path.join(REPO, 'dashboard')
const SCRIPT = path.join(DASH, 'scripts', 'scratch-dev.mjs')

const temps = []
after(() => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })))
function temp(name) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), name)))
  temps.push(d)
  return d
}

const RUNS = temp('scratch-dev-test-runs-')

function run(args, script = SCRIPT) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: path.dirname(path.dirname(script)) })
}

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer()
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })
}

function refused(r, pattern) {
  assert.notEqual(r.status, 0, `expected a refusal, got exit 0:\n${r.stdout}`)
  assert.match(r.stderr, pattern)
}

// ---------------------------------------------------------------- allowed

test('a free port, a scratch runs folder and --dry-run: prints the plan and writes nothing', async () => {
  const port = await freePort()
  const tsconfig = path.join(DASH, `.tsconfig.scratch-${port}.json`)
  const r = run(['--port', String(port), '--runs', RUNS, '--dry-run'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, new RegExp(`port\\s+${port}`))
  assert.match(r.stdout, new RegExp(`dist dir\\s+.*\\.next-scratch-${port}`))
  assert.match(r.stdout, new RegExp(`runs\\s+${RUNS.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
  assert.match(r.stdout, /dry run/i)
  assert.equal(fs.existsSync(tsconfig), false, 'dry run must not write the scratch tsconfig')
  assert.equal(fs.existsSync(path.join(DASH, `.next-scratch-${port}`)), false, 'dry run must not create the dist dir')
})

test('--key=value form is accepted, and a custom .next-<name> dist dir is used as given', async () => {
  const port = await freePort()
  const r = run([`--port=${port}`, `--runs=${RUNS}`, '--dist-dir=.next-qa', '--dry-run'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /dist dir\s+.*\.next-qa\b/)
})

// ---------------------------------------------------------------- refused

test('port 7777 is refused: it is the live dashboard', () => {
  refused(run(['--port', '7777', '--runs', RUNS, '--dry-run']), /7777/)
})

test('port 7777 written another way is still refused', () => {
  refused(run(['--port', '07777', '--runs', RUNS, '--dry-run']), /7777/)
  refused(run(['--port=7777', `--runs=${RUNS}`, '--dry-run']), /7777/)
})

test('a missing --port is refused', () => {
  refused(run(['--runs', RUNS, '--dry-run']), /--port/)
})

test('a port that is not a whole number in range is refused', () => {
  refused(run(['--port', 'abc', '--runs', RUNS, '--dry-run']), /--port/)
  refused(run(['--port', '70000', '--runs', RUNS, '--dry-run']), /--port/)
  refused(run(['--port', '--runs', RUNS, '--dry-run']), /--port/)
})

test('a missing --runs is refused', async () => {
  refused(run(['--port', String(await freePort()), '--dry-run']), /--runs/)
})

test('a --runs folder that does not exist is refused', async () => {
  refused(run(['--port', String(await freePort()), '--runs', path.join(RUNS, 'nope'), '--dry-run']), /--runs/)
})

test('the live runs folder is refused', async () => {
  const port = String(await freePort())
  refused(run(['--port', port, '--runs', path.join(REPO, 'runs'), '--dry-run']), /live runs/)
  refused(run(['--port', port, '--runs', path.join(DASH, '..', 'runs') + '/', '--dry-run']), /live runs/)
})

// P6 (qa-r5): the live-runs check compared strings, so another spelling of the same
// folder, a folder inside it, or a folder above it all passed. These compare the
// folder itself (device + inode), and refuse inside and above as well as equal.

test('P6: the live runs folder spelled in another case is refused (case-insensitive disk)', async () => {
  const port = String(await freePort())
  const upper = path.join(REPO, 'RUNS')
  // only meaningful where the disk is case-insensitive; elsewhere the folder does not exist
  if (!fs.existsSync(upper)) return
  refused(run(['--port', port, '--runs', upper, '--dry-run']), /live runs/)
  refused(run(['--port', port, '--runs', path.join(REPO, 'Runs'), '--dry-run']), /live runs/)
})

test('P6: a run folder inside the live runs folder is refused', async () => {
  const port = String(await freePort())
  // The script takes the runs/ two folders above itself as the live one, so a copy of it in
  // a temp tree has a live runs/ of its own, and the real one may be empty.
  const root = temp('scratch-dev-live-')
  const script = path.join(root, 'dashboard', 'scripts', 'scratch-dev.mjs')
  const one = path.join(root, 'runs', '2026-12-30-one-run')
  fs.mkdirSync(path.dirname(script), { recursive: true })
  fs.mkdirSync(one, { recursive: true })
  fs.copyFileSync(SCRIPT, script)
  refused(run(['--port', port, '--runs', one, '--dry-run'], script), /is inside the live runs folder/)
  // The copy does work: a folder outside its runs/ passes.
  const ok = run(['--port', port, '--runs', RUNS, '--dry-run'], script)
  assert.equal(ok.status, 0, ok.stderr)
})

test('P6: a folder above the live runs folder is refused', async () => {
  const port = String(await freePort())
  refused(run(['--port', port, '--runs', REPO, '--dry-run']), /live runs/)
  refused(run(['--port', port, '--runs', path.dirname(REPO), '--dry-run']), /live runs/)
  refused(run(['--port', port, '--runs', '/', '--dry-run']), /live runs/)
})

test('P6: a symlink that points at the live runs folder is refused', async () => {
  const port = String(await freePort())
  const link = path.join(temp('scratch-dev-link-'), 'runs')
  fs.symlinkSync(path.join(REPO, 'runs'), link)
  refused(run(['--port', port, '--runs', link, '--dry-run']), /live runs/)
})

test('P6: a fresh temp runs folder, and one nested in it, still pass', async () => {
  const port = String(await freePort())
  const nested = path.join(RUNS, 'nested')
  fs.mkdirSync(nested, { recursive: true })
  for (const dir of [RUNS, nested]) {
    const r = run(['--port', port, '--runs', dir, '--dry-run'])
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /dry run/i)
  }
})

test('the live build folder .next is refused as a dist dir', async () => {
  const port = String(await freePort())
  refused(run(['--port', port, '--runs', RUNS, '--dist-dir', '.next', '--dry-run']), /\.next/)
  refused(run(['--port', port, '--runs', RUNS, '--dist-dir', '.next/', '--dry-run']), /dist/)
})

test('a dist dir outside the .next-<name> shape is refused', async () => {
  const port = String(await freePort())
  for (const bad of ['scratch', '../x', '.next-a/b', '/tmp/x', '.next-', '.next/x']) {
    refused(run(['--port', port, '--runs', RUNS, '--dist-dir', bad, '--dry-run']), /dist/)
  }
})

test('a port something already listens on is refused', async () => {
  const s = net.createServer()
  await new Promise((r) => s.listen(0, '127.0.0.1', r))
  const { port } = s.address()
  try {
    refused(run(['--port', String(port), '--runs', RUNS, '--dry-run']), /in use/)
  } finally {
    await new Promise((r) => s.close(r))
  }
})

test('an unknown flag is refused rather than ignored', async () => {
  refused(run(['--port', String(await freePort()), '--runs', RUNS, '--prot', '1', '--dry-run']), /unknown/i)
})
