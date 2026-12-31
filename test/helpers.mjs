// Test harness for the army CLI. Zero dependencies, `node --test` only.
//
// The CLI derives every path (runs/, roles/) from its own file location, so the
// harness copies bin/ into a fresh temp directory and runs the copy. Nothing a test
// does can reach the real runs/ or roles/ under this repo. `realTreeSnapshot()` lets
// each test file prove that after the fact.
//
// ARMY_CLI=<path> swaps the CLI that gets copied, ARMY_SUPERVISE=<path> the
// supervisor. test/mutants.mjs uses them to run the same tests against a
// deliberately broken copy and show that they fail.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE_CLI = process.env.ARMY_CLI ? path.resolve(process.env.ARMY_CLI) : path.join(REPO, 'bin', 'army.mjs')

// Files at the repo root the CLI may read (added by other modules). Copied when present.
const ROOT_FILES = ['company.json', 'capabilities.json']

// s-nag (staff-cli, 30 Dec): cleanup() stops a sandbox's loops, but a test process that is
// killed never reaches it, and its loop ran on for ever. Every loop started from this process
// carries its pid and ends within a second of it (bin/supervisor-loop.mjs).
process.env.ARMY_SUPERVISOR_OWNER = String(process.pid)
// Row 17: no sandbox may ask Rafiul's dashboard on port 7777 whether it is up.
process.env.ARMY_DASHBOARD_URL = 'off'

export function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'army-test-'))
  fs.mkdirSync(path.join(root, 'bin'), { recursive: true })
  for (const f of fs.readdirSync(path.join(REPO, 'bin'))) {
    if (f.endsWith('.mjs') || f.endsWith('.json')) fs.copyFileSync(path.join(REPO, 'bin', f), path.join(root, 'bin', f))
  }
  fs.copyFileSync(SOURCE_CLI, path.join(root, 'bin', 'army.mjs'))
  if (process.env.ARMY_SUPERVISE) fs.copyFileSync(path.resolve(process.env.ARMY_SUPERVISE), path.join(root, 'bin', 'supervise.mjs'))
  for (const f of ROOT_FILES) {
    if (fs.existsSync(path.join(REPO, f))) fs.copyFileSync(path.join(REPO, f), path.join(root, f))
  }
  fs.mkdirSync(path.join(root, 'runs'))
  fs.mkdirSync(path.join(root, 'docs'))
  const cli = path.join(root, 'bin', 'army.mjs')

  function run(...argv) {
    const r = spawnSync(process.execPath, [cli, ...argv], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1' },
    })
    return { code: r.status, out: r.stdout, err: r.stderr }
  }

  // A run with a small roster, set through `plan --file` so the test does not
  // depend on hire's flags. `extra` merges into each agent (e.g. a department).
  function newRun({ objective = 'Prove the continuity commands', agents, extra = {} } = {}) {
    const r = run('run:new', '--name', 'test project', '--root', root, '--mode', 'existing', '--objective', objective)
    if (r.code !== 0) throw new Error(`run:new failed: ${r.err}`)
    const runId = r.out.trim()
    const roster = agents || [
      { id: 'th-test', name: 'Test head', role: 'tech-head', title: 'Verifier', model: 'opus', reportsTo: null, designation: 'architect', skills: ['code-review-and-quality'] },
      { id: 'staff-a', name: 'Staff A', role: 'staff', title: 'Builder', model: 'opus', reportsTo: 'th-test', designation: 'software-developer', skills: ['test-driven-development', 'mp-handoff'] },
    ]
    const planFile = path.join(root, `plan-${runId}.json`)
    fs.writeFileSync(planFile, JSON.stringify({
      objective,
      agents: roster.map(a => ({ department: 'engineering', ...extra, ...a })),
      tasks: [{ id: 't1', title: 'task one', owner: 'staff-a', state: 'todo' }],
    }))
    const p = run('plan', '--run', runId, '--file', planFile)
    if (p.code !== 0) throw new Error(`plan failed: ${p.err}`)
    return runId
  }

  function readRun(runId, file) {
    return JSON.parse(fs.readFileSync(path.join(root, 'runs', runId, file), 'utf8'))
  }

  function events(runId) {
    return fs.readFileSync(path.join(root, 'runs', runId, 'events.ndjson'), 'utf8')
      .trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
  }

  // r2-verdict-target round 1 (staff-mcp): a test that moved a sandbox run to
  // phase running left its supervisor-loop.mjs alive after the temp dir was gone.
  // Stop every loop whose script lives under this sandbox before removing it.
  // The match is on this sandbox's unique mkdtemp path, so no other loop is hit.
  function stopLoops() {
    const r = spawnSync('pgrep', ['-f', path.join(root, 'bin', 'supervisor-loop.mjs')], { encoding: 'utf8' })
    const pids = (r.stdout || '').split('\n').map(l => Number(l.trim())).filter(pid => pid > 0 && pid !== process.pid)
    for (const pid of pids) try { process.kill(pid) } catch { /* already gone */ }
    // A signalled loop can still be writing, and removing the folder under it threw
    // ENOTEMPTY. Wait for each to be gone; one that ignores the signal is killed after 3 s.
    const isAlive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
    const until = Date.now() + 3000
    while (pids.some(isAlive) && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
    for (const pid of pids.filter(isAlive)) try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ }
  }
  // The retries cover a CLI call the loop had started itself (`hire`, `ask`), which outlives it briefly.
  function cleanup() { stopLoops(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }) }
  // end r2-verdict-target round 1

  return { root, cli, run, newRun, readRun, events, cleanup }
}

// Names and mtimes of everything under the real runs/ and roles/. Compare before
// and after a test file to prove the tests wrote nothing there.
export function realTreeSnapshot() {
  const out = {}
  const walk = (dir) => {
    let ents = []
    try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of ents) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) { if (e.name !== '.lock') walk(p) }
      else out[path.relative(REPO, p)] = fs.statSync(p).mtimeMs
    }
  }
  walk(path.join(REPO, 'roles'))
  // runs/ is written by live agents during a real run, so only roles/ mtimes are
  // compared exactly; for runs/ the check is that no test-named run appeared.
  const runs = fs.existsSync(path.join(REPO, 'runs')) ? fs.readdirSync(path.join(REPO, 'runs')) : []
  return { roles: out, testRuns: runs.filter(r => r.includes('test-project')) }
}
