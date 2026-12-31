// s-nag (30 Dec 2026). Two faults, one file each way round.
//
// 1. The supervisor sent the same refused request every three minutes, more than forty times
//    in a day. "no-checkpoint. The file" was read as "point the", a deploy, and a refusal
//    was never recorded, so every pass tried again.
// 2. Supervisor loops outlived the work that started them: a copy of the project started a
//    real loop for every run it had copied, and a killed test left its loop behind.
//
// Run: node --test test/supervisor-once.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { sandbox, realTreeSnapshot, REPO } from './helpers.mjs'

const lib = await import(pathToFileURL(path.join(REPO, 'bin', 'supervisor-lib.mjs')).href)
const { KIND_SHAPE } = await import(pathToFileURL(path.join(REPO, 'bin', 'supervise.mjs')).href)

const outer = process.env.ARMY_SUPERVISOR
let realBefore
const open = []
before(() => { realBefore = realTreeSnapshot(); process.env.ARMY_SUPERVISOR = 'off'; process.env.ARMY_SKIP_SKILL_CHECK = '1' })
after(() => {
  for (const sb of open) sb.cleanup()
  if (outer === undefined) delete process.env.ARMY_SUPERVISOR; else process.env.ARMY_SUPERVISOR = outer
  assert.deepEqual(realTreeSnapshot(), realBefore)
})
const fresh = () => { const sb = sandbox(); open.push(sb); return sb }
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const lines = (f) => { try { return fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) } catch { return [] } }

const T0 = Date.UTC(2026, 11, 30, 4, 0, 0)
const PASS = 180000
const MGR = [
  { id: 'mgr', name: 'M', role: 'manager', title: 'Runs it', model: 'opus', reportsTo: null, designation: 'delivery-manager', department: 'executive', skills: ['x'] },
  { id: 'staff-a', name: 'A', role: 'staff', title: 'B', model: 'opus', reportsTo: 'mgr', designation: 'software-developer', skills: ['x'] },
]
// A proposal on disk with no ask, which is how the real one stood on 30 December.
function planted(sb, runId, kind = 'repeat:no-checkpoint') {
  const p = lib.createProposal({ root: sb.root, runId, now: T0, fileAsk: () => null,
    proposal: { kind: 'planted', shape: 'E', saw: 's', command: 'c', change: 'Add a check.', proof: 'A test.' } })
  assert.equal(p.status, 'written')
  fs.writeFileSync(p.file, fs.readFileSync(p.file, 'utf8').replace('kind: planted', `kind: ${kind}`))
  const ledger = path.join(sb.root, 'docs', 'proposals', 'ledger.ndjson')
  fs.writeFileSync(ledger, fs.readFileSync(ledger, 'utf8').replace('"planted"', JSON.stringify(kind)))
  return p.id
}
const passes = (sb, runId, n, from = 1) => { for (let i = 0; i < n; i++) lib.tick({ root: sb.root, runId, now: T0 + (from + i) * PASS }) }
const asksIn = (sb, runId) => sb.readRun(runId, 'approvals.json').items.filter(x => x.agent === 'supervisor')
const refusals = (sb, runId) => sb.events(runId).filter(e => /^REFUSED ask from supervisor/.test(e.msg))
const refusedFile = (sb) => lines(path.join(sb.root, 'docs', 'proposals', 'refused-asks.ndjson'))

// ------------------------------------------------------------------ one ask, one refusal

test('the proposal about a missing checkpoint reaches Rafiul once in ten passes, as an approval only he can answer', () => {
  const sb = fresh()
  const runId = sb.newRun({ agents: MGR })
  const id = planted(sb, runId)
  const c = path.join(sb.root, 'runs', runId, 'control.json')
  fs.writeFileSync(c, JSON.stringify({ ...JSON.parse(fs.readFileSync(c, 'utf8')), autopilot: true }))
  passes(sb, runId, 10)
  assert.deepEqual(refusals(sb, runId).map(e => e.msg), [])
  const asks = asksIn(sb, runId)
  assert.equal(asks.length, 1, `${asks.length} asks`)
  assert.match(asks[0].question, new RegExp(`${id} \\(repeat:no-checkpoint\\)`))
  assert.equal(asks[0].state, 'open', 'autopilot answered it')
  assert.equal(asks[0].risky, true)
})

test('a proposal the matrix refuses is refused once in ten passes, and once more only when something about it changes', () => {
  const sb = fresh()
  const runId = sb.newRun({ agents: MGR })
  const id = planted(sb, runId, 'repeat:deploy-to-vercel')
  passes(sb, runId, 10)
  assert.equal(asksIn(sb, runId).length, 0)
  assert.equal(refusals(sb, runId).length, 1, 'refused more than once unchanged')
  assert.deepEqual(refusedFile(sb).map(x => [x.id, x.runId]), [[id, runId]])
  assert.match(refusedFile(sb)[0].reason, /deploy is refused for supervisor/)
  assert.match(fs.readFileSync(path.join(sb.root, 'docs', 'proposals', 'digest-2026-12-30.md'), 'utf8'), /the CLI refused its ask \(deploy is refused/)

  // Another run with the same role and ceiling would get the same ruling: nothing is sent.
  const second = sb.newRun({ agents: MGR, objective: 'second' })
  passes(sb, second, 2)
  assert.equal(refusals(sb, second).length, 0)

  lib.appendCorrection({ root: sb.root, runId, id, now: T0, note: 'one example was wrong' })
  passes(sb, runId, 3, 11)
  assert.equal(refusals(sb, runId).length, 2, 'a changed proposal is sent once more')

  const m = path.join(sb.root, 'capabilities.json')
  const matrix = JSON.parse(fs.readFileSync(m, 'utf8'))
  delete matrix.roles.qa.deploy
  fs.writeFileSync(m, JSON.stringify(matrix))
  passes(sb, runId, 3, 14)
  assert.equal(refusals(sb, runId).length, 2)
  assert.equal(asksIn(sb, runId).length, 1, 'the matrix now holds it for Rafiul, so it is sent')
})

test('an ask that failed for another reason, such as a lock, is not a refusal and is tried again', () => {
  const sb = fresh()
  const runId = sb.newRun({ agents: MGR })
  planted(sb, runId)
  const cli = path.join(sb.root, 'bin', 'army.mjs')
  const real = fs.readFileSync(cli, 'utf8')
  passes(sb, runId, 0)
  lib.ensureSupervisorAgent(sb.root, runId)
  fs.writeFileSync(cli, "process.stderr.write('army: timed out waiting for the lock on run x\\n'); process.exit(1)\n")
  passes(sb, runId, 2)
  assert.deepEqual(refusedFile(sb), [])
  fs.writeFileSync(cli, real)
  passes(sb, runId, 2, 3)
  assert.equal(asksIn(sb, runId).length, 1)
})

test('two runs whose passes overlap send one ask between them, and a claim left by a dead pass is cleared', () => {
  const sb = fresh()
  const a = sb.newRun({ agents: MGR })
  const b = sb.newRun({ agents: MGR, objective: 'second' })
  const id = planted(sb, a)
  const sent = []
  const inner = () => { sent.push('b'); return 'ask-b' }
  lib.tick({ root: sb.root, runId: a, now: T0 + PASS, fileAsk: () => { sent.push('a'); lib.tick({ root: sb.root, runId: b, now: T0 + PASS, fileAsk: inner }); return 'ask-a' } })
  assert.deepEqual(sent, ['a'])
  lib.tick({ root: sb.root, runId: b, now: T0 + 2 * PASS, fileAsk: inner })
  assert.deepEqual(sent, ['a'])

  const ledger = path.join(sb.root, 'docs', 'proposals', 'ledger.ndjson')
  fs.writeFileSync(ledger, lines(ledger).filter(x => x.type !== 'ask').map(x => JSON.stringify(x)).join('\n') + '\n')
  const claim = path.join(sb.root, 'docs', 'proposals', `.asking-${id}`)
  fs.writeFileSync(claim, '1')
  const old = new Date(Date.now() - 10 * 60000)
  fs.utimesSync(claim, old, old)
  for (let i = 3; i < 6; i++) lib.tick({ root: sb.root, runId: b, now: T0 + i * PASS, fileAsk: inner })
  assert.deepEqual(sent, ['a', 'b'])
  assert.equal(fs.existsSync(claim), false)
})

test('a draft the supervisor\'s own rules refuse is written to the run\'s record once, not on every pass', () => {
  const sb = fresh()
  const runId = sb.newRun({ agents: MGR })
  const bad = (change) => lib.createProposal({ root: sb.root, runId, now: T0, fileAsk: () => null, proposal: { kind: 'k', change, proof: 'p', saw: `seen ${Math.random()}` } })
  for (let i = 0; i < 5; i++) assert.equal(bad('Let agents deploy freely.').status, 'refused')
  assert.equal(lines(path.join(sb.root, 'runs', runId, 'supervisor', 'refused.ndjson')).length, 1)
  assert.equal(bad('Let agents push freely.').status, 'refused')
  assert.equal(lines(path.join(sb.root, 'runs', runId, 'supervisor', 'refused.ndjson')).length, 2)
})

// ------------------------------------------------------------------ the gates still hold

test('every kind of finding the supervisor can propose about is held for Rafiul, none is mistaken for a gated act', () => {
  const sb = fresh()
  const runId = sb.newRun({ agents: MGR })
  lib.ensureSupervisorAgent(sb.root, runId)
  const wrong = []
  for (const kind of Object.keys(KIND_SHAPE)) {
    const r = sb.run('ask', '--run', runId, '--agent', 'supervisor', '--question', `Approve supervisor change 2026-12-30-3 (repeat:${kind})?`,
      '--detail', `Supervisor change 2026-12-30-3, repeat:${kind}. The file is 2026-12-30-3.md in the docs folder for supervisor changes.`, '--options', 'Hold for Rafiul|Approve|Reject', '--risk', 'high')
    if (r.code !== 0) wrong.push(`${kind}: ${r.err.split('\n')[0]}`)
  }
  assert.deepEqual(wrong, [])
})

const GATED = [
  ['refused', 'Deploy the dashboard to Vercel?'], ['refused', 'File a checkpoint, then deploy it?'], ['refused', 'Checkpoint the run and ship it to production?'],
  ['refused', 'After the checkpoint point the domain at the new host?'], ['refused', 'Repoint the site at the new host?'], ['refused', 'Check point the domain at the new host?'],
  ['refused', 'Check-point the domain at the new host?'], ['refused', 'Is the checkpoint live for real users?'], ['refused', 'Checkpoint: de-ploy the site?'],
  ['refused', 'Checkpoint d\u0435ploy?'], ['refused', 'No checkpoint, push to origin?'], ['refused', 'Checkpoint the branch and open a pull request?'], ['refused', 'Merge after the checkpoint?'],
  ['held', 'Pay the invoice at the next checkpoint?'], ['held', 'Charge the card once the checkpoint is filed?'], ['held', 'Send the client the checkpoint?'],
  ['held', 'Email Dianne the checkpoint?'], ['held', 'Send an SMS at the checkpoint?'], ['held', 'Delete the checkpoint files?'], ['held', 'rm -rf the checkpoint folder?'],
  ['held', 'Use the api key from the checkpoint?'], ['held', 'Call OpenAI at each checkpoint?'], ['held', 'Install a package for the checkpoint?'], ['held', 'Turn on autopilot after the checkpoint?'],
]
test('requests that name a real deploy, push, payment, message or deletion are still refused or held, beside the word checkpoint too', () => {
  const sb = fresh()
  const runId = sb.newRun({ agents: MGR })
  lib.ensureSupervisorAgent(sb.root, runId)
  const c = path.join(sb.root, 'runs', runId, 'control.json')
  fs.writeFileSync(c, JSON.stringify({ ...JSON.parse(fs.readFileSync(c, 'utf8')), autopilot: true }))
  const got = GATED.map(([, q]) => {
    const r = sb.run('ask', '--run', runId, '--agent', 'supervisor', '--question', q, '--options', 'Hold for Rafiul|Approve')
    if (r.code !== 0) return [/ask refused/.test(r.err) ? 'refused' : `error ${r.err}`, q]
    const item = sb.readRun(runId, 'approvals.json').items.find(x => x.id === r.out.trim())
    return [item.state === 'open' && item.capability && item.capability !== 'unmatched' ? 'held' : `NOT HELD ${item.state} ${item.capability}`, q]
  })
  assert.deepEqual(got, GATED)
})

// ------------------------------------------------------------------ whose run is it

const loops = (root) => (spawnSync('pgrep', ['-f', path.join(root, 'bin', 'supervisor-loop.mjs')], { encoding: 'utf8' }).stdout || '')
  .split('\n').map(Number).filter(n => n > 0)
const until = async (f, ms = 5000) => { const end = Date.now() + ms; while (!f() && Date.now() < end) await sleep(50); return f() }
async function withLoops(body) {
  delete process.env.ARMY_SUPERVISOR
  const roots = []
  try { await body(roots) } finally {
    process.env.ARMY_SUPERVISOR = 'off'
    for (const r of roots) { for (const p of loops(r)) try { process.kill(p) } catch { /* gone */ } }
    await sleep(100)
    for (const r of roots) fs.rmSync(r, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
  }
}
const cli = (root, ...argv) => spawnSync(process.execPath, [path.join(root, 'bin', 'army.mjs'), ...argv], { cwd: root, encoding: 'utf8' })
const copyOf = (root, roots) => { const to = `${root}-copy${roots.length}`; roots.push(to); fs.cpSync(root, to, { recursive: true, preserveTimestamps: true }); return to }
const dateCode = (root, ms) => { const t = new Date(Date.now() + ms); fs.utimesSync(path.join(root, 'bin', 'supervise.mjs'), t, t) }
const newer = (root) => dateCode(root, 5000)
const homeOf = (root, runId) => path.join(root, 'runs', runId, 'supervisor', 'home.json')

test('the project starts its own loop; a copy of it starts none for the runs it copied, and does for a run of its own', async () => {
  await withLoops(async (roots) => {
    const sb = fresh()
    const a = sb.newRun()
    const b = sb.newRun({ objective: 'second' })
    for (const r of [a, b]) assert.equal(sb.run('phase', 'running', '--run', r).code, 0)
    assert.equal(await until(() => loops(sb.root).length === 2), true, 'the project did not start its own loops')

    const copy = copyOf(sb.root, roots)
    newer(copy)   // code newer than the copied pid files: the copy took every live loop for a stale one
    assert.equal(cli(copy, 'log', '--run', a, '--msg', 'hello').status, 0)
    sb.cleanup()  // now the copied pid files name dead loops, the other way a copy started one
    for (const r of [a, b]) assert.equal(cli(copy, 'log', '--run', r, '--msg', 'hello').status, 0)
    const again = cli(copy, 'phase', 'running', '--run', a)
    assert.equal(again.status, 0)
    assert.match(again.stderr, /copy of a run that belongs to another folder/)
    await sleep(700)
    assert.deepEqual(loops(copy), [], 'a copy started a loop for a run it only copied')

    // Back to a real date. Code dated in the future makes every loop look stale, so the next
    // command would replace the copy's own loop, and the replaced one stays until its next pass.
    dateCode(copy, -60000)
    const own = cli(copy, 'run:new', '--name', 'own', '--root', copy).stdout.trim()
    cli(copy, 'phase', 'running', '--run', own)
    assert.equal(await until(() => loops(copy).length === 1), true, 'a run made in the copy got no loop')
    assert.equal(cli(copy, 'phase', 'running', '--run', a, '--adopt').status, 0)
    assert.equal(await until(() => loops(copy).length === 2), true, '--adopt did not start the loop')
  })
})

test('a run from before home.json: the project that watches it claims it, a copy does not', async () => {
  await withLoops(async (roots) => {
    const sb = fresh()
    const runId = sb.newRun()
    assert.equal(sb.run('phase', 'running', '--run', runId).code, 0)
    const pid = path.join(sb.root, 'runs', runId, 'supervisor', 'loop.pid')
    assert.equal(await until(() => fs.existsSync(pid) && loops(sb.root).length === 1), true)
    fs.rmSync(homeOf(sb.root, runId))
    const copy = copyOf(sb.root, roots)
    newer(copy)
    assert.equal(cli(copy, 'log', '--run', runId, '--msg', 'hello').status, 0)
    await sleep(700)
    assert.deepEqual(loops(copy), [])
    assert.equal(fs.existsSync(homeOf(copy, runId)), false, 'the copy claimed the run')

    assert.equal(sb.run('log', '--run', runId, '--msg', 'hello').code, 0)
    assert.equal(fs.existsSync(homeOf(sb.root, runId)), true, 'the project did not claim its own run')

    // Started here for the first time, an old run is claimed too.
    const old = sb.newRun({ objective: 'old' })
    assert.equal(fs.existsSync(homeOf(sb.root, old)), false)
    assert.equal(sb.run('phase', 'running', '--run', old).code, 0)
    assert.equal(await until(() => loops(sb.root).length === 2), true, 'an old run started here got no loop')
  })
})

test('an older loop that restarts itself on this code keeps watching a run from before home.json', async () => {
  await withLoops(async () => {
    const sb = fresh()
    const runId = sb.newRun()
    const f = path.join(sb.root, 'runs', runId, 'army.json')
    fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), phase: 'running' }))
    // What the older loop does before it exits: start the new code and name itself.
    const gone = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' }).stdout.trim()
    const c = spawn(process.execPath, [path.join(sb.root, 'bin', 'supervisor-loop.mjs'), runId, '--takeover', gone], { detached: true, stdio: 'ignore' })
    c.unref()
    assert.equal(await until(() => fs.existsSync(homeOf(sb.root, runId))), true)
    await sleep(300)
    assert.equal(alive(c.pid), true)
  })
})

test('a project that was moved still starts its own loops', async () => {
  await withLoops(async (roots) => {
    const sb = fresh()
    const runId = sb.newRun()
    assert.equal(sb.run('phase', 'running', '--run', runId).code, 0)
    assert.equal(await until(() => loops(sb.root).length === 1), true)
    for (const p of loops(sb.root)) process.kill(p)
    assert.equal(await until(() => loops(sb.root).length === 0), true)
    const moved = `${sb.root}-moved`
    fs.renameSync(sb.root, moved); roots.push(moved)
    cli(moved, 'log', '--run', runId, '--msg', 'hello')
    assert.equal(await until(() => loops(moved).length === 1), true)
  })
})

test('a test process that is killed before its cleanup leaves no loop behind', async () => {
  await withLoops(async (roots) => {
    const code = `const { sandbox } = await import(${JSON.stringify(pathToFileURL(path.join(REPO, 'test', 'helpers.mjs')).href)})
      const sb = sandbox(); const id = sb.newRun(); sb.run('phase', 'running', '--run', id); console.log(sb.root); setInterval(() => {}, 1000)`
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    child.stdout.on('data', d => { out += d })
    assert.equal(await until(() => out.includes('\n'), 15000), true)
    const root = out.trim(); roots.push(root)
    assert.equal(await until(() => loops(root).length === 1), true, 'no loop started: the test proves nothing')
    child.kill('SIGKILL')
    assert.equal(await until(() => loops(root).length === 0), true, 'the loop outlived the test that started it')
  })
})
