// A run's watcher must not be lost while code lands (o-paths, 31 December 2026).
//
// Measured before this: when one of the loop's files changed to something that does not
// start, the old loop started its replacement and left at once, the replacement died, and
// nobody watched the run or said so. The loops here are the real ones, in a sandbox.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { sandbox, REPO } from './helpers.mjs'
import * as lib from '../bin/supervisor-lib.mjs'

const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const until = async (ok, ms = 20000) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await sleep(50); return ok() }
const loops = (root, runId = '') => (spawnSync('pgrep', ['-f', `${path.join(root, 'bin', 'supervisor-loop.mjs')} ${runId ? `${runId}( |$)` : ''}`], { encoding: 'utf8' }).stdout || '')
  .split('\n').map(Number).filter(n => n > 0)
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const pidFile = (sb, id) => path.join(sb.root, 'runs', id, 'supervisor', 'loop.pid')
const pidOf = (sb, id) => { try { return Number(fs.readFileSync(pidFile(sb, id), 'utf8')) } catch { return 0 } }
const ticks = (sb, id) => { try { return fs.readFileSync(path.join(sb.root, 'runs', id, 'supervisor', 'log.ndjson'), 'utf8').split('\n').filter(l => l.includes('"msg":"tick"')).length } catch { return 0 } }
const warnings = (sb, id) => sb.events(id).filter(e => /watcher of this run could not restart/.test(e.msg || ''))

// A sandbox with `n` running runs, each with its loop ticking every 300 ms.
async function withRuns(n, handover, body) {
  const env = { ARMY_SUPERVISOR: undefined, ARMY_SUPERVISOR_INTERVAL_MS: '300', ARMY_SUPERVISOR_HANDOVER_MS: String(handover) }
  const was = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]))
  const put = (o) => { for (const [k, v] of Object.entries(o)) if (v === undefined) delete process.env[k]; else process.env[k] = v }
  put(env)
  const sb = sandbox()
  try {
    const ids = Array.from({ length: n }, (_, i) => sb.newRun({ objective: `run ${i}` }))
    for (const id of ids) assert.equal(sb.run('phase', 'running', '--run', id).code, 0)
    assert.equal(await until(() => ids.every(id => ticks(sb, id) > 0)), true, 'the loops never started: the test proves nothing')
    await body(sb, ids)
  } finally { put(was); sb.cleanup() }
}
const edit = (sb, file, change) => { const f = path.join(sb.root, 'bin', file); const good = fs.readFileSync(f, 'utf8'); fs.writeFileSync(f, change(good)); return () => fs.writeFileSync(f, good) }
// After the first line, which is the #! one.
const slowBy = (ms) => (s) => s.replace('\n', `\nawait new Promise(r => setTimeout(r, ${ms}))\n`)
const oneEach = (sb, ids) => { for (const id of ids) assert.deepEqual(loops(sb.root, id), [pidOf(sb, id)], `run ${id} has not exactly the one loop its pid file names`) }

test('a change that starts: every run gets one new loop and nothing is said', async () => {
  await withRuns(2, 20000, async (sb, ids) => {
    const old = ids.map(id => pidOf(sb, id))
    // guards.mjs is reached only through another file, and its change used to go unnoticed.
    edit(sb, 'guards.mjs', s => `${s}\n// changed by the test\n`)
    assert.equal(await until(() => ids.every((id, i) => pidOf(sb, id) !== old[i] && alive(pidOf(sb, id)) && !alive(old[i]))), true, 'the loops did not change over')
    oneEach(sb, ids)
    for (const id of ids) assert.deepEqual(warnings(sb, id), [])
  })
})

test('a change that does not start: the old loops stay, say so once, and hand over when it is put right', async () => {
  await withRuns(2, 1500, async (sb, ids) => {
    const old = ids.map(id => pidOf(sb, id))
    edit(sb, 'supervisor-loop.mjs', s => `${s}\nimport './not-there-yet.mjs'\n`)
    assert.equal(await until(() => ids.every(id => warnings(sb, id).length > 0)), true, 'nobody said that the watcher could not restart')
    // They go on watching, and a command in one run, which tries a replacement too, changes nothing.
    const seen = ids.map(id => ticks(sb, id))
    assert.equal(sb.run('log', '--run', ids[0], '--msg', 'hello').code, 0)
    assert.equal(await until(() => ids.every((id, i) => ticks(sb, id) >= seen[i] + 4)), true, 'a loop that stayed does not look at its run')
    assert.deepEqual(ids.map(id => pidOf(sb, id)), old)
    oneEach(sb, ids)
    for (const id of ids) {
      assert.equal(warnings(sb, id).length, 1, 'said more than once')
      assert.equal(warnings(sb, id)[0].level, 'warn')
    }
    fs.writeFileSync(path.join(sb.root, 'bin', 'not-there-yet.mjs'), '')   // the file lands
    edit(sb, 'supervisor-loop.mjs', s => `${s}// and the change after it\n`)
    assert.equal(await until(() => ids.every((id, i) => pidOf(sb, id) !== old[i] && alive(pidOf(sb, id)) && !alive(old[i]))), true, 'the loops did not try again')
    oneEach(sb, ids)
  })
})

// It starts, takes the pid file and breaks after that, which a missing import never does.
test('a change that starts and dies 700 ms later: the old loops stay, say so once, and hand over when it is put right', async () => {
  await withRuns(2, 5000, async (sb, ids) => {
    const old = ids.map(id => pidOf(sb, id))
    const back = edit(sb, 'supervisor-loop.mjs', s => `${s}\nsetTimeout(() => notDefinedAnywhere(), 700)\n`)
    // The new one did take the file, or this proves nothing.
    assert.equal(await until(() => ids.some((id, i) => pidOf(sb, id) !== old[i] && alive(pidOf(sb, id)))), true, 'no new loop took the pid file')
    assert.equal(await until(() => ids.every(id => warnings(sb, id).length > 0)), true, 'nobody said that the watcher could not restart')
    await sleep(5000)   // past the wait for a replacement, and a few looks more
    const seen = ids.map(id => ticks(sb, id))
    assert.equal(await until(() => ids.every((id, i) => ticks(sb, id) >= seen[i] + 3)), true, 'a loop that stayed does not look at its run')
    assert.deepEqual(ids.map(id => alive(pidOf(sb, id)) && pidOf(sb, id)), old)
    oneEach(sb, ids)
    for (const id of ids) assert.equal(warnings(sb, id).length, 1)
    back(); edit(sb, 'supervisor-loop.mjs', s => `${s}\n// put right\n`)
    assert.equal(await until(() => ids.every((id, i) => pidOf(sb, id) !== old[i] && alive(pidOf(sb, id)) && !alive(old[i]))), true, 'the loops did not try again')
    oneEach(sb, ids)
  })
})

// The same, for a replacement that somebody's command started, and while the next look is far away.
test('another loop takes the pid file and dies: the one that was there does not look meanwhile, and stays', async () => {
  await withRuns(1, 20000, async (sb, [id]) => {
    const pid = pidOf(sb, id)
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 2500)'], { stdio: 'ignore' })
    const ended = new Promise(r => other.on('exit', r))
    fs.writeFileSync(pidFile(sb, id), String(other.pid))
    await sleep(500)
    const seen = ticks(sb, id)
    await sleep(1200)
    assert.equal(alive(other.pid), true, 'the other one ended too soon: the test proves nothing')
    assert.equal(ticks(sb, id), seen, 'two loops look at one run')
    await ended
    assert.equal(await until(() => pidOf(sb, id) === pid && ticks(sb, id) > seen), true, 'the run was left with nobody watching')
    oneEach(sb, [id])
    assert.deepEqual(warnings(sb, id), [], 'the program did not change, so nothing is said about it')
  })
})

test('a replacement that a command started dies: the loop says so then, not at its next look', async () => {
  await withRuns(1, 20000, async (sb, [id]) => {
    const first = pidOf(sb, id)
    process.kill(first)
    assert.equal(await until(() => !alive(first)), true)
    process.env.ARMY_SUPERVISOR_INTERVAL_MS = '60000'
    const seen = ticks(sb, id)
    assert.equal(sb.run('log', '--run', id, '--msg', 'hello').code, 0)
    assert.equal(await until(() => ticks(sb, id) > seen), true)
    const pid = pidOf(sb, id)
    edit(sb, 'supervisor-loop.mjs', s => `${s}\nsetTimeout(() => notDefinedAnywhere(), 1500)\n`)
    assert.equal(sb.run('log', '--run', id, '--msg', 'hello again').code, 0)
    assert.equal(await until(() => pidOf(sb, id) !== pid && alive(pidOf(sb, id))), true, 'the command started no replacement')
    assert.equal(await until(() => warnings(sb, id).length === 1), true, 'nobody said that the watcher could not restart')
    assert.equal(pidOf(sb, id), pid)
    oneEach(sb, [id])
  })
})

test('a file that lands a moment later: the change over still happens, and nothing is said', async () => {
  await withRuns(1, 20000, async (sb, [id]) => {
    const old = pidOf(sb, id)
    const back = edit(sb, 'supervise.mjs', s => `${s}\nimport './not-there-yet.mjs'\n`)
    await sleep(1500)
    assert.equal(alive(old), true, 'the old loop left before a new one had the run')
    back(); edit(sb, 'supervise.mjs', s => `${s}\n// landed\n`)
    assert.equal(await until(() => pidOf(sb, id) !== old && alive(pidOf(sb, id)) && !alive(old)), true)
    oneEach(sb, [id])
    assert.deepEqual(warnings(sb, id), [])
  })
})

test('a slow start: the old loop watches until the new one has the run', async () => {
  await withRuns(1, 20000, async (sb, [id]) => {
    const old = pidOf(sb, id)
    edit(sb, 'supervisor-loop.mjs', slowBy(2500))
    assert.equal(await until(() => loops(sb.root, id).length === 2), true, 'no replacement was started')
    await sleep(1000)
    assert.equal(alive(old) && pidOf(sb, id) === old, true, 'the old loop left while the new one was still starting')
    assert.equal(await until(() => pidOf(sb, id) !== old && !alive(old)), true, 'the slow one never took over')
    oneEach(sb, [id])
    assert.deepEqual(warnings(sb, id), [])
  })
})

test('a start slower than the wait: the replacement is ended, so there is still one loop', async () => {
  await withRuns(1, 1000, async (sb, [id]) => {
    const old = pidOf(sb, id)
    edit(sb, 'supervisor-loop.mjs', slowBy(6000))
    assert.equal(await until(() => loops(sb.root, id).length === 2), true, 'no replacement was started')
    assert.equal(await until(() => warnings(sb, id).length === 1), true)
    assert.equal(pidOf(sb, id), old)
    oneEach(sb, [id])
  })
})

test('loops started for one run in the same moment: one is left', async () => {
  await withRuns(1, 20000, async (sb, [id]) => {
    const old = pidOf(sb, id)
    process.kill(old)
    assert.equal(await until(() => !alive(old)), true)
    process.env.ARMY_SUPERVISOR_INTERVAL_MS = '60000'   // the ones too many leave without waiting for their next look at the run
    const seen = ticks(sb, id)
    for (let i = 0; i < 5; i++) spawn(process.execPath, [path.join(sb.root, 'bin', 'supervisor-loop.mjs'), id], { detached: true, stdio: 'ignore' }).unref()
    assert.equal(await until(() => ticks(sb, id) > seen && loops(sb.root, id).length === 1), true, `${loops(sb.root, id).length} loops watch one run`)
    await sleep(1500)
    oneEach(sb, [id])
  })
})

test('a loop that another one has replaced leaves in seconds, however long it is until its next look', async () => {
  await withRuns(1, 20000, async (sb, [id]) => {
    const first = pidOf(sb, id)
    process.kill(first)
    assert.equal(await until(() => !alive(first)), true)
    process.env.ARMY_SUPERVISOR_INTERVAL_MS = '60000'
    const seen = ticks(sb, id)
    assert.equal(sb.run('log', '--run', id, '--msg', 'hello').code, 0)
    assert.equal(await until(() => ticks(sb, id) > seen), true)
    const pid = pidOf(sb, id)
    fs.writeFileSync(pidFile(sb, id), String(process.pid))   // any other live process
    assert.equal(await until(() => !alive(pid), 9000), true, 'it stayed beside the one that replaced it')
  })
})

// A replacement that takes the file and dies before the old loop has looked.
test('a pid file that names a dead process: the loop takes it back, and still counts as an old one', async () => {
  await withRuns(1, 20000, async (sb, [id]) => {
    const pid = pidOf(sb, id)
    const born = fs.statSync(pidFile(sb, id)).mtimeMs
    const gone = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' }).stdout.trim()
    await sleep(1000)
    fs.writeFileSync(pidFile(sb, id), gone)
    assert.equal(await until(() => pidOf(sb, id) === pid), true, 'the run was left with nobody watching')
    assert.equal(await until(() => fs.statSync(pidFile(sb, id)).mtimeMs < born + 900), true, 'an old loop looks like one on the newest code')
    oneEach(sb, [id])
  })
})

test('a damaged list of offices for a moment: the loop waits it out', async () => {
  await withRuns(1, 20000, async (sb, [id]) => {
    const pid = pidOf(sb, id)
    const file = path.join(sb.root, 'orgs.json')
    fs.writeFileSync(file, '{"orgs": [')
    await sleep(1500)
    fs.rmSync(file)
    const seen = ticks(sb, id)
    assert.equal(await until(() => ticks(sb, id) > seen + 1), true, 'the run was left with nobody watching')
    assert.equal(pidOf(sb, id), pid)
    oneEach(sb, [id])
  })
})

test('the wait is 20 seconds unless a test says otherwise', () => {
  assert.equal(lib.HANDOVER_MS, 20000)
})

// ------------------------------------------------------------- what the loop loads

test('CODE_FILES names every file of ours that the loop loads, found by following the imports', () => {
  const bin = path.join(REPO, 'bin')
  const found = new Set()
  const follow = (file) => {
    const name = path.relative(bin, file)
    if (found.has(name)) return
    found.add(name)
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) follow(path.resolve(path.dirname(file), m[1]))
  }
  follow(path.join(bin, 'supervisor-loop.mjs'))
  assert.ok(found.size >= 5, 'the imports were not followed: the test proves nothing')
  assert.deepEqual([...lib.CODE_FILES].sort(), [...found].sort())
})

// ------------------------------------------------------- a test starts no real loop

// On 31 December a test replaced the loops of three real runs. A folder counts as a sandbox
// when it is inside the temp folder; a child with another TMPDIR sees this one outside it.
const underTmp = !path.relative('/tmp', os.tmpdir()).startsWith('..') || !path.relative('/private/tmp', fs.realpathSync(os.tmpdir())).startsWith('..')
test('a command run by a test starts a loop in its sandbox, and none in a folder outside temp', { skip: underTmp && 'the temp folder is /tmp itself, which always counts as temp' }, async () => {
  await withRuns(1, 20000, async (sb, [id]) => {   // the allowed case: withRuns saw the loop tick
    process.kill(pidOf(sb, id))
    assert.equal(await until(() => loops(sb.root).length === 0), true)
    const elsewhere = path.join(sb.root, 'elsewhere')
    fs.mkdirSync(elsewhere)
    const say = (env) => spawnSync(process.execPath, [sb.cli, 'log', '--run', id, '--msg', 'hello'], { cwd: sb.root, encoding: 'utf8', env: { ...process.env, ...env } })
    assert.equal(say({ TMPDIR: elsewhere }).status, 0)
    await sleep(1500)
    assert.deepEqual(loops(sb.root), [], 'a test started the loop of a folder outside temp')
    assert.equal(say({}).status, 0)
    assert.equal(await until(() => loops(sb.root).length === 1), true, 'the same command inside temp starts it')
  })
})
