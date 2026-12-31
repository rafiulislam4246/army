// How the working window hears Rafiul in a conversation, and what it needs to answer him:
// thread:wait and thread:brief (step S11 of docs/PLAN-CONVERSATION.md, docs/CONVERSATION-DESK.md).
// The dashboard writes his turns (S9), so these tests write them themselves, in the plan's shape.
//
// Run: node --test test/thread-desk.test.js

import { test, describe, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'
import { tryLock, release } from '../bin/run-lock.mjs'

process.env.ARMY_SUPERVISOR = 'off'
delete process.env.CLAUDE_PID   // the window of whoever runs these tests is not the window of a wait in them
const boxes = []
const waits = new Set()
const strays = new Set()   // processes that a killed window leaves behind
after(() => { for (const c of waits) c.kill('SIGKILL'); for (const n of strays) { try { process.kill(n, 'SIGKILL') } catch { /* it ended */ } } boxes.forEach(b => b.cleanup()) })

const person = (id, role, reportsTo) => ({ id, name: `The ${id}`, role, title: id, reportsTo, designation: role === 'staff' ? 'software-developer' : 'architect', skills: ['unslop'] })
const EMP = { commander: 'emp-001', mgr: 'emp-002', 'staff-a': 'emp-003', 'staff-b': 'emp-004' }
const HIM = { person: 'rafiul' }
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const ago = (seconds) => new Date(Date.now() - seconds * 1000).toISOString()
// On a machine under load a program alone can take 15 seconds to start.
async function until(what, fn, ms = 45000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(30)) { const v = fn(); if (v) return v }
  assert.fail(`never happened: ${what}`)
}

// One run, and one open thread, th-one, with staff-a. Everybody was alive just now.
function project() {
  const sb = sandbox()
  boxes.push(sb)
  const run = sb.newRun({ agents: [person('commander', 'commander', null), person('mgr', 'manager', 'commander'), person('staff-a', 'staff', 'mgr'), person('staff-b', 'staff', 'mgr')] })
  const p = {
    sb, run,
    root: sb.root,
    army: path.join(sb.root, 'runs', run, 'army.json'),
    // A wait that should have been refused would run for hours: 20 seconds, then it is ended.
    cli(cmd, ...v) {
      const r = spawnSync(process.execPath, [sb.cli, cmd, '--run', run, ...v], { cwd: sb.root, encoding: 'utf8', timeout: 20000, env: { ...process.env, ARMY_SKIP_SKILL_CHECK: '1' } })
      return { code: r.status, out: r.stdout, err: r.stderr }
    },
    ok(...v) { const r = p.cli(...v); assert.equal(r.code, 0, `${v.join(' ')}\n${r.err}`); return JSON.parse(r.out) },
    dir: (id = 'th-one') => path.join(sb.root, 'threads', id),
    file: (id = 'th-one') => path.join(p.dir(id), 'turns.ndjson'),
    open(id, more = {}) {
      fs.mkdirSync(p.dir(id), { recursive: true })
      fs.writeFileSync(path.join(p.dir(id), 'thread.json'), JSON.stringify({ id, with: EMP['staff-a'], title: 'The new building', state: 'open', openedAt: '2026-12-31T00:00:00.000Z', closedAt: null, runId: null, seen: {}, ...more }, null, 2))
    },
    line: (seq, text = `turn ${seq}`, by = HIM) => `${JSON.stringify({ seq, at: ago(0), clientId: `c${seq}`, kind: 'say', by, text })}\n`,
    he: (seq, id, text) => fs.appendFileSync(p.file(id), p.line(seq, text)),
    read: (who, id = 'th-one') => p.ok('thread:read', '--agent', who, '--thread', id),
    edit(change) { const a = JSON.parse(fs.readFileSync(p.army, 'utf8')); change(a); fs.writeFileSync(p.army, JSON.stringify(a, null, 2)) },
    deskFile: (who) => path.join(sb.root, 'threads', '.desk', `${EMP[who]}.json`),
    desk(who) { try { return JSON.parse(fs.readFileSync(p.deskFile(who), 'utf8')) } catch { return null } },
    signed(who, more) {
      fs.mkdirSync(path.dirname(p.deskFile(who)), { recursive: true })
      fs.writeFileSync(p.deskFile(who), JSON.stringify({ employeeId: EMP[who], runId: run, agentId: who, pid: process.pid, state: 'here', since: ago(60), at: ago(0), ...more }))
    },
  }
  // A wait that is running. `ended` is its outcome.
  p.wait = (who, seconds = 40, ...more) => {
    const c = spawn(process.execPath, [sb.cli, 'thread:wait', '--run', run, '--agent', who, '--timeout', String(seconds), ...more], { cwd: sb.root })
    waits.add(c)
    const r = { out: '', err: '' }
    c.stdout.on('data', d => { r.out += d }); c.stderr.on('data', d => { r.err += d })
    c.soFar = r
    // A wait that never ends fails its test, and does not hold up the suite.
    const late = setTimeout(() => c.kill('SIGKILL'), Math.min(seconds, 40) * 1000 + 20000)
    c.ended = new Promise(done => c.on('close', (code, signal) => { clearTimeout(late); waits.delete(c); done({ ...r, code, signal }) }))
    c.here = () => until(`${who} signs in`, () => (p.desk(who) || {}).pid === c.pid)
    return c
  }
  // A wait as the working window starts one: window, shell, wait. The shell outlives the window,
  // and keeps what the wait printed and how it ended. `unreaped`: the window's own parent never
  // asks how it ended, so a killed window stays in the process table as a zombie. That parent is
  // `terminal`. `named`: the window tells its shell its own number, as Claude Code does.
  p.window = async (who, seconds, { unreaped = false, named = false } = {}) => {
    const at = fs.mkdtempSync(path.join(sb.root, 'window-'))
    const file = (f) => { try { return fs.readFileSync(path.join(at, f), 'utf8') } catch { return '' } }
    const inShell = 'echo $$ > shell; "$NODE" "$CLI" thread:wait --run "$RUN" --agent "$WHO" --timeout "$SECONDS_" > out 2> err; echo $? > code'
    const window = `require('fs').writeFileSync('window', String(process.pid)); require('child_process').spawn('/bin/sh', ['-c', ${JSON.stringify(inShell)}], { stdio: 'ignore', env: { ...process.env, ${named ? 'CLAUDE_PID: process.pid' : ''} } }); setInterval(() => {}, 1000)`
    const env = { ...process.env, NODE: process.execPath, CLI: sb.cli, RUN: run, WHO: who, SECONDS_: String(seconds), WINDOW: window }
    const c = unreaped
      ? spawn('/bin/sh', ['-c', '"$NODE" -e "$WINDOW" & exec sleep 60'], { cwd: at, env, stdio: 'ignore' })
      : spawn(process.execPath, ['-e', window], { cwd: at, env, stdio: 'ignore' })
    waits.add(c)
    await until(`${who} signs in`, () => p.desk(who))
    const w = { wait: p.desk(who).pid, window: Number(file('window')), shell: Number(file('shell')) }
    for (const n of Object.values(w)) { assert.ok(n > 1); strays.add(n) }
    return { ...w, terminal: c.pid, out: () => file('out'), err: () => file('err'), code: () => file('code').trim() }
  }
  p.edit(a => { for (const x of a.agents) { x.employeeId = EMP[x.id]; x.lastBeat = ago(5) } })
  p.open('th-one')
  return p
}

function sums(root) {
  return Object.fromEntries(fs.readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(e => !e.isDirectory())
    .map(e => path.join(e.parentPath, e.name))
    .map(f => [path.relative(root, f), crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]).sort())
}
const outsideDesk = (all) => Object.fromEntries(Object.entries(all).filter(([f]) => !f.startsWith(path.join('threads', '.desk'))))
function refused(p, v, why, note = v.join(' ')) {
  const before = sums(p.root)
  const r = p.cli(...v)
  assert.equal(r.code, 1, `should be refused: ${note}\n${r.out}`)
  assert.equal(r.out, '', note)
  assert.match(r.err, /^army: /, `a refusal, not a crash: ${note}`)
  assert.match(r.err, why, note)
  assert.deepEqual(sums(p.root), before, `a refusal changes nothing: ${note}`)
}
const runs = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
const heard = (r) => { assert.equal(r.code, 0, r.err); const o = JSON.parse(r.out); assert.equal(o.ended, 'turn'); return o.threads }
const seqs = (r) => heard(r).map(t => [t.id, ...t.turns.map(x => x.seq)])

describe('thread:wait', { concurrency: 5 }, () => {
  test('a turn by Rafiul ends the wait, and is printed whole', async () => {
    const p = project()
    p.he(1); p.read('staff-a')
    const before = sums(p.root)
    const w = p.wait('staff-a')
    await w.here()
    await sleep(1200)
    assert.equal(w.exitCode, null, 'a turn that was read ends nothing')
    const started = Date.now()
    p.he(2, 'th-one', 'দুইজন নাও\n"now"')
    const r = await w.ended
    assert.ok(Date.now() - started < 4000, 'it looks about once a second')
    const turns = fs.readFileSync(p.file(), 'utf8').trim().split('\n').map(l => JSON.parse(l))
    assert.deepEqual(heard(r), [{ id: 'th-one', title: 'The new building', with: EMP['staff-a'], state: 'open', turns: [turns[1]] }])
    // It marked nothing as seen, and wrote nothing on the run.
    const key = path.join('threads', 'th-one', 'turns.ndjson')
    assert.deepEqual({ ...outsideDesk(sums(p.root)), [key]: 0 }, { ...outsideDesk(before), [key]: 0 })
  })

  test('two turns, one after the other, each end a wait, and one between two waits is not missed', async () => {
    const p = project()
    const first = p.wait('staff-a')
    await first.here()
    p.he(1)
    assert.deepEqual(seqs(await first.ended), [['th-one', 1]])
    p.read('staff-a')
    const second = p.wait('staff-a')
    await second.here()
    p.he(2)
    assert.deepEqual(seqs(await second.ended), [['th-one', 2]])
    p.read('staff-a')
    p.he(3); p.he(4)   // nobody waits now
    assert.deepEqual(seqs(await p.wait('staff-a').ended), [['th-one', 3, 4]])
    assert.deepEqual(seqs(await p.wait('staff-a').ended), [['th-one', 3, 4]], 'not read yet, so not over')
    p.read('staff-a')
    assert.equal((await p.wait('staff-a', 2).ended).out, 'TIMEOUT\n')
  })

  test('silence prints TIMEOUT and exits 2, and what agents say is silence', async () => {
    const p = project()
    const started = Date.now()
    const w = p.wait('staff-a', 4)
    await w.here()
    p.ok('thread:say', '--agent', 'staff-a', '--thread', 'th-one', '--text', 'by myself')
    p.ok('thread:say', '--agent', 'commander', '--thread', 'th-one', '--text', 'by another')
    fs.appendFileSync(p.file(), p.line(3, 'by nobody', null) + p.line(4, 'a name, not him', 'rafiul'))
    const r = await w.ended
    assert.deepEqual([r.code, r.out, r.err], [2, 'TIMEOUT\n', ''])
    assert.ok(Date.now() - started >= 4000)
    assert.equal(fs.existsSync(p.deskFile('staff-a')), false)
  })

  test('a line half written does not end it, and the finished one does', async () => {
    const p = project()
    const w = p.wait('staff-a')
    await w.here()
    const line = p.line(1)
    fs.appendFileSync(p.file(), line.slice(0, 40))
    await sleep(2500)
    assert.equal(w.exitCode, null)
    fs.appendFileSync(p.file(), line.slice(40))
    assert.deepEqual(seqs(await w.ended), [['th-one', 1]])
  })

  test('a turn in a thread he has closed since is still heard, and says so', async () => {
    const p = project()
    p.he(1)
    p.open('th-one', { state: 'closed', closedAt: ago(1) })
    assert.deepEqual(heard(await p.wait('staff-a').ended).map(t => t.state), ['closed'])
  })

  test('everybody hears their own threads; the commander hears those nobody else is there for', async () => {
    const p = project()
    p.open('th-two', { with: EMP.mgr })
    p.open('th-far', { with: 'emp-909' })
    p.he(1, 'th-far')
    const mgr = p.wait('mgr', 3)
    assert.equal((await mgr.ended).out, 'TIMEOUT\n', 'somebody else\'s thread is not theirs')
    assert.deepEqual(seqs(await p.wait('commander').ended), [['th-far', 1]])
    p.read('commander', 'th-far')
    // staff-a is listening: the commander leaves the turn to them.
    const own = p.wait('staff-a')
    const all = p.wait('commander')
    await own.here(); await all.here()
    p.he(1, 'th-one')
    assert.deepEqual(seqs(await own.ended), [['th-one', 1]])
    await sleep(2500)
    assert.equal(all.exitCode, null, 'staff-a is working on it')
    // staff-a's session dies without a word: once the desk and the run are both silent, it is the commander's.
    p.signed('staff-a', { state: 'busy', at: ago(26 * 60) })
    await sleep(2500)
    assert.equal(all.exitCode, null, 'the run still shows staff-a alive')
    p.edit(a => { a.agents.find(x => x.id === 'staff-a').lastBeat = ago(26 * 60) })
    assert.deepEqual(seqs(await all.ended), [['th-one', 1]])
  })

  test('somebody who listened for an hour and has just heard him is at work, not gone', async () => {
    const p = project()
    p.edit(a => { a.agents.find(x => x.id === 'staff-a').lastBeat = ago(3600) })
    p.signed('staff-a', { state: 'busy' })
    p.he(1)
    assert.equal((await p.wait('commander', 3).ended).out, 'TIMEOUT\n')
    // A sign-in that is not kept up any more stands for nobody.
    p.signed('staff-a', { state: 'here', at: ago(31) })
    assert.deepEqual(seqs(await p.wait('commander').ended), [['th-one', 1]])
    fs.writeFileSync(p.deskFile('staff-a'), '{"state":"he')
    assert.deepEqual(seqs(await p.wait('commander').ended), [['th-one', 1]])
  })

  test('the sign-in: there while it waits, written again, gone after a timeout', async () => {
    const p = project()
    const w = p.wait('staff-a', 13)
    await w.here()
    const first = p.desk('staff-a')
    assert.deepEqual(Object.keys(first), ['employeeId', 'runId', 'agentId', 'pid', 'state', 'since', 'at'])
    assert.deepEqual([first.employeeId, first.runId, first.agentId, first.pid, first.state], [EMP['staff-a'], p.run, 'staff-a', w.pid, 'here'])
    assert.deepEqual(p.ok('thread:list', '--agent', 'staff-a').map(t => t.id), ['th-one'], 'no list shows it')
    const moved = await until('at moves', () => { const s = p.desk('staff-a'); return s && s.at !== first.at && s }, 12500)
    assert.deepEqual({ ...moved, at: 0 }, { ...first, at: 0 })
    assert.ok(Date.parse(moved.at) - Date.parse(first.at) >= 9500)
    assert.equal((await w.ended).code, 2)
    assert.deepEqual(fs.readdirSync(path.dirname(p.deskFile('staff-a'))), [])
  })

  test('the sign-in is gone after a stop, and says busy after a turn', async () => {
    const p = project()
    for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130], ['SIGHUP', 129]]) {
      const w = p.wait('staff-a')
      await w.here()
      w.kill(signal)
      assert.equal((await w.ended).code, code, signal)
      assert.equal(fs.existsSync(p.deskFile('staff-a')), false, signal)
    }
    const w = p.wait('staff-a')
    await w.here()
    const here = p.desk('staff-a')
    await sleep(50)
    p.he(1)
    await w.ended
    const busy = p.desk('staff-a')
    assert.deepEqual({ ...busy, at: 0 }, { ...here, state: 'busy', at: 0 })
    assert.ok(busy.at > here.at)
  })

  test('one wait per person: a second is refused while the first lives, and takes over when it does not', async () => {
    const p = project()
    const w = p.wait('staff-a')
    await w.here()
    const other = p.wait('staff-b')   // another person has their own
    await other.here()
    const second = await p.wait('staff-a').ended
    assert.equal(second.code, 1)
    assert.ok(second.err.includes(p.run) && second.err.includes(`process ${w.pid}`), second.err)
    assert.equal(p.desk('staff-a').pid, w.pid)
    w.kill('SIGKILL')
    await w.ended
    assert.equal(p.desk('staff-a').pid, w.pid, 'killed outright, it leaves its file')
    const next = p.wait('staff-a')
    await next.here()
    other.kill(); next.kill()
    await Promise.all([other.ended, next.ended])
    // The process runs, but has not signed in for more than 30 seconds.
    p.signed('staff-a', { at: ago(31) })
    const third = p.wait('staff-a')
    await third.here()
    third.kill(); await third.ended
    // Busy: that wait has ended, whoever has its process number now.
    p.signed('staff-a', { state: 'busy' })
    const fourth = p.wait('staff-a')
    await fourth.here()
    fourth.kill(); await fourth.ended
    p.signed('staff-a', { at: ago(29) })
    assert.equal((await p.wait('staff-a').ended).code, 1)
  })

  test('a wait whose window lives runs on to its timeout', async () => {
    const p = project()
    const w = await p.window('staff-a', 23)   // longer than two looks at what is above it
    await until('it ends', w.code, 40000)
    assert.deepEqual([w.code(), w.out(), w.err()], ['2', 'TIMEOUT\n', ''])
    assert.ok(runs(w.window))
  })

  test('a wait whose window is killed ends by itself, though the shell between them lives on', async () => {
    const p = project()
    const w = await p.window('staff-a', 300)
    process.kill(w.window, 'SIGKILL')
    await sleep(500)
    assert.ok(!runs(w.window) && runs(w.shell), 'only the window is gone')
    await until('its sign-in is gone', () => !p.desk('staff-a'), 30000)
    await until('it ends', w.code)
    assert.deepEqual([w.code(), w.out()], ['1', ''])
    assert.match(w.err(), new RegExp(`^army: this wait has ended: .*process ${w.window}\\b`))
    const next = p.wait('staff-a')
    await next.here()
  })

  test('a killed window that nobody has cleared away counts as gone', async () => {
    const p = project()
    const w = await p.window('staff-a', 300, { unreaped: true })
    process.kill(w.window, 'SIGKILL')
    await sleep(500)
    assert.ok(runs(w.window), 'a zombie still answers to its number')
    await until('its sign-in is gone', () => !p.desk('staff-a'), 30000)
    await until('it ends', w.code)
    assert.equal(w.code(), '1')
  })

  test('a wait whose shell is killed ends by itself, though the window lives', async () => {
    const p = project()
    const w = await p.window('staff-a', 300)
    process.kill(w.shell, 'SIGKILL')
    await until('its sign-in is gone', () => !p.desk('staff-a'), 30000)
    await until('the process ends', () => !runs(w.wait))
    assert.ok(runs(w.window))
    assert.match(w.err(), new RegExp(`^army: this wait has ended: .*process ${w.shell}\\b`))
  })

  test('what he says after the window was killed is not taken by its wait: the next one hears it', async () => {
    const p = project()
    const w = await p.window('staff-a', 300)
    process.kill(w.window, 'SIGKILL')
    await until('it is gone', () => !runs(w.window))
    p.he(1)
    await until('it ends', w.code, 30000)
    assert.deepEqual([w.code(), w.out(), p.desk('staff-a')], ['1', '', null], 'nobody is at work on it')
    assert.deepEqual(seqs(await p.wait('staff-a').ended), [['th-one', 1]])
  })

  test('a wait whose starter exits at once ends too, and says how to start one', async () => {
    const p = project()
    const err = path.join(p.root, 'err')
    const r = spawnSync('/bin/sh', ['-c', '"$0" "$1" thread:wait --run "$2" --agent staff-a --timeout 300 > /dev/null 2> "$3" & echo $!', process.execPath, p.sb.cli, p.run, err], { cwd: p.root, encoding: 'utf8' })
    const pid = Number(r.stdout)
    assert.ok(pid > 1); strays.add(pid)
    await until('it ends', () => !runs(pid), 30000)
    assert.match(fs.readFileSync(err, 'utf8'), /^army: this wait has ended: .*without a trailing &/)
    assert.equal(p.desk('staff-a'), null)
  })

  test('CLAUDE_PID names the window: when that one is gone already, nobody is signed in', async () => {
    const p = project()
    const wait = (claude, seconds) => {
      const r = spawnSync(process.execPath, [p.sb.cli, 'thread:wait', '--run', p.run, '--agent', 'staff-a', '--timeout', String(seconds)], { cwd: p.root, encoding: 'utf8', timeout: 20000, env: { ...process.env, CLAUDE_PID: claude } })
      return [r.status, r.stdout, r.stderr]
    }
    assert.deepEqual(wait(String(process.pid), 1), [2, 'TIMEOUT\n', ''])
    // What is no process number says nothing, as if it were not there.
    for (const v of ['', 'claude', '12x', '-5', '0', '1.5', ' ']) assert.deepEqual(wait(v, 1), [2, 'TIMEOUT\n', ''], JSON.stringify(v))
    const gone = spawnSync(process.execPath, ['-e', '']).pid
    const [code, out, err] = wait(String(gone), 300)
    assert.deepEqual([code, out], [1, ''])
    assert.match(err, new RegExp(`^army: this wait has ended: .*process ${gone}\\b.*gone`))
    assert.deepEqual(fs.existsSync(path.dirname(p.deskFile('staff-a'))) ? fs.readdirSync(path.dirname(p.deskFile('staff-a'))) : [], [])
  })

  test('the window that CLAUDE_PID names is watched, also where it is not above the wait', async () => {
    const p = project()
    const far = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
    waits.add(far)
    const c = spawn(process.execPath, [p.sb.cli, 'thread:wait', '--run', p.run, '--agent', 'staff-a', '--timeout', '60'], { cwd: p.root, env: { ...process.env, CLAUDE_PID: String(far.pid) } })
    waits.add(c)
    let err = ''
    c.stderr.on('data', d => { err += d })
    const ended = new Promise(done => c.on('close', done))
    await until('it signs in', () => p.desk('staff-a'))
    far.kill('SIGKILL')
    await until('its sign-in is gone', () => !p.desk('staff-a'), 15000)
    assert.equal(await ended, 1)
    assert.match(err, new RegExp(`^army: this wait has ended: .*process ${far.pid}\\b`))
  })

  test('a window killed before its wait has looked up leaves nobody signed in', async () => {
    const p = project()
    const file = (n, f) => { try { return fs.readFileSync(path.join(p.root, `${f}${n}`), 'utf8') } catch { return '' } }
    // The shell stands still first, so the window is surely gone before the wait begins.
    const inShell = 'echo $$ > "shell$N"; sleep 1; "$NODE" "$CLI" thread:wait --run "$RUN" --agent staff-a --timeout 300 > /dev/null 2> "err$N"; echo $? > "code$N"'
    const window = `require('child_process').spawn('/bin/sh', ['-c', ${JSON.stringify(inShell)}], { stdio: 'ignore', env: { ...process.env, CLAUDE_PID: process.pid } }); setInterval(() => {}, 1000)`
    const c = spawn(process.execPath, ['-e', window], { cwd: p.root, stdio: 'ignore', env: { ...process.env, NODE: process.execPath, CLI: p.sb.cli, RUN: p.run, N: '1' } })
    waits.add(c)
    const shell = Number(await until('the shell runs', () => file(1, 'shell').trim()))
    strays.add(shell)
    c.kill('SIGKILL')
    await until('it ends', () => file(1, 'code').trim() || p.desk('staff-a'))
    if (p.desk('staff-a')) strays.add(p.desk('staff-a').pid)
    assert.deepEqual([p.desk('staff-a'), file(1, 'code').trim()], [null, '1'])
    assert.match(file(1, 'err'), new RegExp(`^army: this wait has ended: .*process ${c.pid}\\b`))
  })

  test('a window that is named outlives what it runs in, and so does its wait', async () => {
    const p = project()
    const w = await p.window('staff-a', 13, { unreaped: true, named: true })
    process.kill(w.terminal, 'SIGKILL')
    await until('it ends', w.code, 40000)
    assert.deepEqual([w.code(), w.out(), w.err()], ['2', 'TIMEOUT\n', ''])
  })

  test('a named window whose shell is killed: the wait ends, though the window lives', async () => {
    const p = project()
    const w = await p.window('staff-a', 300, { named: true })
    process.kill(w.shell, 'SIGKILL')
    await until('its sign-in is gone', () => !p.desk('staff-a'), 30000)
    assert.ok(runs(w.window))
  })

  test('while the list of processes cannot be had, nobody is said to be here, and the wait goes on', async () => {
    const p = project()
    const bin = path.join(p.root, 'fake'), broken = path.join(p.root, 'broken')
    fs.mkdirSync(bin)
    fs.writeFileSync(path.join(bin, 'ps'), `#!/bin/sh\n[ -e '${broken}' ] && exit 1\nexec /bin/ps "$@"\n`, { mode: 0o755 })
    const wait = () => {
      const c = spawn(process.execPath, [p.sb.cli, 'thread:wait', '--run', p.run, '--agent', 'staff-a', '--timeout', '25'], { cwd: p.root, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } })
      waits.add(c)
      const r = { out: '', err: '' }
      c.stdout.on('data', d => { r.out += d }); c.stderr.on('data', d => { r.err += d })
      return new Promise(done => c.on('close', code => { waits.delete(c); done({ ...r, code }) }))
    }
    const good = wait()
    const first = await until('it signs in', () => p.desk('staff-a'))
    fs.writeFileSync(broken, '')
    await sleep(13500)
    assert.deepEqual(p.desk('staff-a'), first, 'not known is not "here"')
    fs.rmSync(broken)
    const again = await until('it signs again at the next look', () => p.desk('staff-a').at !== first.at && p.desk('staff-a'), 6000)
    assert.deepEqual({ ...again, at: 0 }, { ...first, at: 0 })
    assert.deepEqual(await good, { out: 'TIMEOUT\n', err: '', code: 2 })
    fs.writeFileSync(broken, '')
    const r = await wait()
    assert.deepEqual([r.code, r.out, p.desk('staff-a')], [1, '', null])
    assert.match(r.err, /^army: this wait did not start: `ps`/)
  })

  test('a sign-in from the future, or with another person\'s id in it, stands for nobody', async () => {
    const p = project()
    p.he(1)
    p.signed('staff-a')
    assert.equal((await p.wait('commander', 2).ended).out, 'TIMEOUT\n', 'a good one counts')
    assert.match((await p.wait('staff-a').ended).err, /already waiting/)
    p.read('staff-a')
    for (const bad of [{ at: ago(-3600) }, { at: ago(-3600), state: 'busy' }, { employeeId: EMP.mgr }]) {
      p.edit(a => { a.agents.find(x => x.id === 'staff-a').lastBeat = ago(3600) })
      p.signed('staff-a', bad)
      assert.deepEqual(seqs(await p.wait('commander', 3).ended), [['th-one', 1]], JSON.stringify(bad))
      const w = p.wait('staff-a')
      await w.here()
      w.kill(); await w.ended
    }
  })

  test('a wait that ends on an error takes its sign-in with it', async () => {
    const p = project()
    const w = p.wait('staff-a')
    await w.here()
    const root = path.join(p.root, 'threads')
    fs.chmodSync(root, 0o300)   // what is in it can be reached, and not listed
    const r = await w.ended
    fs.chmodSync(root, 0o755)
    assert.deepEqual([r.code, r.out], [1, ''])
    assert.match(r.err, /EACCES/)
    assert.equal(fs.existsSync(p.deskFile('staff-a')), false)
  })

  test('it signs in only while it holds the lock on the list of who is listening', async () => {
    const p = project()
    const desk = path.dirname(p.deskFile('staff-a'))
    fs.mkdirSync(desk, { recursive: true })
    const token = tryLock(path.join(desk, '.lock'))
    assert.ok(token)
    const w = p.wait('staff-a')
    await sleep(2000)
    assert.deepEqual([w.exitCode, p.desk('staff-a')], [null, null])
    release(token)
    await w.here()
  })

  test('of 6 started at once for one person, one stays', async () => {
    const p = project()
    fs.rmSync(path.join(p.root, 'threads'), { recursive: true })
    const all = Array.from({ length: 6 }, () => p.wait('staff-a', 12))
    const ends = await Promise.all(all.map(w => w.ended))
    assert.deepEqual(ends.map(r => r.code).sort(), [1, 1, 1, 1, 1, 2])
    for (const r of ends.filter(x => x.code === 1)) assert.match(r.err, /already waiting/)
  })

  test('a wait whose place was taken ends, and leaves the other\'s file alone', async () => {
    const p = project()
    const quiet = p.wait('staff-a', 40)
    await quiet.here()
    p.signed('staff-a', { agentId: 'elsewhere' })
    const taken = fs.readFileSync(p.deskFile('staff-a'), 'utf8')
    const r = await quiet.ended
    assert.deepEqual([r.code, r.out], [1, ''])
    assert.match(r.err, /elsewhere/)
    assert.equal(fs.readFileSync(p.deskFile('staff-a'), 'utf8'), taken)
    // The same when it hears a turn, runs out of time or is stopped.
    for (const how of ['turn', 'time', 'stop']) {
      fs.rmSync(p.deskFile('staff-a'))
      const w = p.wait('staff-a', how === 'time' ? 3 : 40)
      await w.here()
      p.signed('staff-a', { agentId: 'elsewhere' })
      const theirs = fs.readFileSync(p.deskFile('staff-a'), 'utf8')
      if (how === 'turn') p.he(1)
      if (how === 'stop') w.kill()
      const end = await w.ended
      if (how === 'turn') { assert.deepEqual([end.code, end.out], [1, ''], 'the other one tells it'); p.read('staff-a') }
      assert.equal(fs.readFileSync(p.deskFile('staff-a'), 'utf8'), theirs, how)
    }
  })

  test('it makes the folder it signs in to, and hears a thread that is opened later', async () => {
    const p = project()
    fs.rmSync(path.join(p.root, 'threads'), { recursive: true })
    const w = p.wait('staff-a')
    await w.here()
    p.open('th-new'); p.he(1, 'th-new')
    assert.deepEqual(seqs(await w.ended), [['th-new', 1]])
  })

  test('a damaged thread is named once, hides no other, and is heard once it is repaired', async () => {
    const p = project()
    p.open('th-bad'); p.he(1, 'th-bad')
    const file = path.join(p.dir('th-bad'), 'thread.json')
    const good = fs.readFileSync(file, 'utf8')
    fs.writeFileSync(file, '{"id":')
    fs.writeFileSync(path.join(p.root, 'threads', '.DS_Store'), 'x')
    const w = p.wait('staff-a')
    await w.here()
    await sleep(2500)
    assert.equal(w.exitCode, null)
    p.he(1)
    const r = await w.ended
    assert.deepEqual(seqs(r), [['th-one', 1]])
    assert.equal(r.err.split('th-bad/thread.json').length, 2, r.err)
    assert.doesNotMatch(r.err, /DS_Store/)
    p.read('staff-a')
    const again = p.wait('staff-a')
    await until('it is named', () => again.soFar.err.includes('th-bad'))
    fs.writeFileSync(file, good)
    assert.deepEqual(seqs(await again.ended), [['th-bad', 1]])
    // Refused as a link, then the same files are in place, not one of them changed.
    p.read('staff-a', 'th-bad')
    p.open('th-link'); p.he(1, 'th-link')
    const away = path.join(p.root, 'away')
    fs.renameSync(p.dir('th-link'), away)
    fs.symlinkSync(away, p.dir('th-link'))
    const third = p.wait('staff-a')
    await until('it is named', () => third.soFar.err.includes('it is a link'))
    fs.rmSync(p.dir('th-link'))
    fs.renameSync(away, p.dir('th-link'))
    assert.deepEqual(seqs(await third.ended), [['th-link', 1]])
  })

  test('it holds nobody up, and is no sign of life on the run', async () => {
    const p = project()
    p.cli('phase', 'running')
    p.edit(a => { a.agents.find(x => x.id === 'staff-a').lastBeat = ago(600) })
    const run = () => Object.fromEntries(Object.entries(sums(p.root)).filter(([f]) => f.startsWith('runs')))
    const before = run()
    const c = spawn(process.execPath, [p.sb.cli, 'thread:wait', '--run', p.run, '--agent', 'staff-a', '--timeout', '4'], { cwd: p.root, env: { ...process.env, ARMY_SUPERVISOR: 'on' } })
    const ended = new Promise(done => c.on('close', done))
    await until('it signs in', () => p.desk('staff-a'))
    for (const dir of [path.dirname(p.army), p.dir(), path.join(p.root, 'threads', '.desk')]) {
      const token = tryLock(path.join(dir, '.lock'))
      assert.ok(token, `${dir} is free while it waits`)
      release(token)
    }
    assert.equal(await ended, 2)
    await sleep(2000)   // a watcher is its own process, and writes only once it runs
    assert.deepEqual(run(), before)
  })

  test('what it refuses', async () => {
    const p = project()
    const wait = (...v) => ['thread:wait', '--agent', 'staff-a', ...v]
    for (const t of ['0', '-5', '1.5', '1e3', 'ten', '', ' 5', '٣', '43201', '99999999999999999999']) refused(p, wait('--timeout', t), /--timeout/, JSON.stringify(t))
    refused(p, wait('--timeout'), /--timeout needs a value/)
    refused(p, wait('--timeout', '2', '--timeout', '3'), /--timeout is given twice/)
    refused(p, wait('--thread', 'th-one'), /--thread/)
    refused(p, wait('now'), /now/)
    refused(p, ['thread:wait'], /--agent <agentId> is required/)
    refused(p, ['thread:wait', '--agent', 'nobody'], /not an agent/)
    p.edit(a => { delete a.agents.find(x => x.id === 'staff-b').employeeId })
    refused(p, ['thread:wait', '--agent', 'staff-b'], /no employee id/)
    // It would be a file name: each of these leads out of the folder, or is another person's on this disk.
    for (const id of ['../emp-003', '..', 'a/b', 'EMP-003', 'emp-003\u200b', '.lock', 'x'.repeat(300)]) {
      p.edit(a => { a.agents.find(x => x.id === 'staff-b').employeeId = id })
      refused(p, ['thread:wait', '--agent', 'staff-b'], /not a plain id/, JSON.stringify(id))
    }
    assert.equal(fs.existsSync(path.join(p.root, 'threads', '.desk')), false)
    // The most that is allowed is allowed.
    const w = p.wait('staff-a', 43200)
    await w.here()
  })

  test('no spelling of Rafiul can wait or ask for the brief', () => {
    const p = project()
    const names = ['rafiul', 'human', 'owner', 'ceo', 'me', 'you', 'RAFIUL', 'You', ' rafiul ', 'ｙｏｕ', 'raf\u200biul', 'rаfiul', 'οwner', 'রাফিউল', 'rafiul-islam', 'rafiu1', 'the-owner', 'ceo-', 'Boss', 'বস']
    p.edit(a => { for (const [i, id] of names.entries()) a.agents.push({ ...a.agents[0], id, employeeId: `emp-1${i}` }) })
    for (const n of names) {
      refused(p, ['thread:wait', '--agent', n, '--timeout', '1'], /refused/, `wait as ${JSON.stringify(n)}`)
      refused(p, ['thread:brief', '--agent', n], /refused/, `brief as ${JSON.stringify(n)}`)
    }
  })
})

describe('thread:brief', { concurrency: 3 }, () => {
  test('the last turn is the one with the highest number, wherever its line is', () => {
    const p = project()
    const agent = { person: 'agent', employeeId: EMP['staff-a'], runId: p.run, agentId: 'staff-a' }
    fs.writeFileSync(p.file(), p.line(2, 'his') + p.line(1, 'before it', agent))
    p.open('th-two')
    fs.writeFileSync(p.file('th-two'), p.line(2, 'the answer', agent) + p.line(1, 'his'))
    assert.deepEqual(p.ok('thread:brief', '--agent', 'commander').unanswered.map(t => [t.id, t.turn.seq, t.turn.text]), [['th-one', 2, 'his']])
  })

  test('its figures are those of state, cycle and gate, and it changes nothing', () => {
    const p = project()
    p.cli('phase', 'running')
    assert.equal(p.cli('status', '--agent', 'staff-a', '--state', 'working', '--task', 'The first piece', '--eta', '50').code, 0)
    assert.equal(p.cli('cost', '--agent', 'staff-a', '--tokens', '1200', '--source', 'the usage page', '--by', 'commander').code, 0)
    p.edit(a => {
      const x = a.agents.find(y => y.id === 'staff-a')
      x.reports = [
        { id: 'r1', at: '2026-12-31T01:00:00.000Z', to: 'mgr', tasks: ['t1'], round: 0, verdict: 'changes-requested', verdictAt: '2026-12-31T01:10:00.000Z' },
        { id: 'r2', at: '2026-12-31T01:40:00.000Z', to: 'mgr', tasks: ['t1'], round: 1, verdict: 'accepted', verdictAt: '2026-12-31T01:50:00.000Z' },
        { id: 'r3', at: '2026-12-31T02:00:00.000Z', to: 'mgr', tasks: ['t1'], round: 0, verdict: 'submitted' },
      ]
      a.estimate = { agents: 3, wallClockMinutes: 90 }
      const b = a.agents.find(y => y.id === 'staff-b')
      delete b.lastBeat; delete b.startedAt
    })
    p.cli('control', '--paused', 'true')
    p.he(1)
    const before = sums(p.root)
    const b = p.ok('thread:brief', '--agent', 'commander')
    assert.deepEqual(sums(p.root), before)
    const { army, cost } = p.ok('state')
    assert.deepEqual(b.cost, cost)
    assert.deepEqual([b.cost.agents['staff-a'].tokens.value, b.cost.agents.mgr.tokens], [1200, { value: null, source: 'unknown' }])
    assert.deepEqual(b.cost.agents['staff-a'].usd, { value: null, source: 'unknown' })
    assert.deepEqual(b.run, { id: p.run, objective: army.objective, phase: 'running', ceiling: army.ceiling, estimate: { agents: 3, wallClockMinutes: 90 }, gate: 'PAUSED' })
    assert.equal(p.cli('gate').out, 'PAUSED\n')
    assert.deepEqual(b.people.map(x => x.id), army.agents.map(x => x.id))
    for (const x of b.people) {
      const { started, ...same } = x
      const row = army.agents.find(y => y.id === x.id)
      assert.deepEqual(Object.keys(same), ['id', 'name', 'role', 'designation', 'employeeId', 'reportsTo', 'state', 'task', 'etaMinutes', 'etaAt', 'lastBeat'])
      for (const k of Object.keys(same)) assert.deepEqual(same[k], row[k] ?? null, `${x.id} ${k}`)
      assert.equal(started, x.id !== 'staff-b', x.id)
    }
    assert.ok(b.people.find(x => x.id === 'staff-a').etaAt)
    // Every number of the table that `cycle` prints.
    const table = p.cli('cycle').out.split('\n')
    for (const r of [...b.cycle.agents, b.cycle.total]) {
      const cells = table.find(l => l.trim().startsWith(`${r.id} `)).trim().split(/ {2,}/)
      assert.deepEqual(cells, [r.id, r.filed, r.ruled, r.sentBack, r.rate, r.rounds, r.rework].map(String))
    }
    assert.deepEqual([b.cycle.total.filed, b.cycle.total.rate, b.cycle.total.rework, b.cycle.superseded, b.cycle.awaitingRuling], [3, '50.0%', '30.0 min', 0, 1])
    assert.deepEqual(b.cycle.rulingTimes, { report: 2, handoff: 0, unknown: 0 })
    assert.ok(Math.abs(Date.now() - Date.parse(b.at)) < 60000)
  })

  test('the machine: who is active on every run, what still fits, and who is silent', () => {
    const p = project()
    const far = p.sb.newRun()
    const file = path.join(p.root, 'runs', far, 'army.json')
    const other = (n, beat) => { const a = JSON.parse(fs.readFileSync(file, 'utf8')); a.agents = Array.from({ length: n }, (_, i) => ({ ...a.agents[0], id: `far-${i}`, state: 'working', lastBeat: beat })); fs.writeFileSync(file, JSON.stringify(a)) }
    p.cli('status', '--agent', 'staff-a', '--state', 'working', '--task', 'The first piece')
    other(3, ago(1))
    assert.deepEqual(p.ok('thread:brief', '--agent', 'commander').machine, { active: 4, ceiling: 8, free: 4, silent: [] })
    other(9, ago(1))
    const full = p.ok('thread:brief', '--agent', 'commander').machine
    assert.deepEqual([full.active, full.free], [10, 0], 'never less than none')
    other(1, ago(40 * 60))
    assert.deepEqual(p.ok('thread:brief', '--agent', 'commander').machine, { active: 1, ceiling: 8, free: 7, silent: [{ runId: far, id: 'far-0', ageMinutes: 40 }] })
  })

  test('a run with nothing on record says so, and never 0 for a cost', () => {
    const p = project()
    const b = p.ok('thread:brief', '--agent', 'staff-a')
    assert.deepEqual([b.cycle.agents, b.cycle.total], [[], null])
    assert.deepEqual(b.cost.total.tokens, { value: null, source: 'unknown' })
    assert.deepEqual(b.unanswered, [])
    fs.writeFileSync(path.join(p.root, 'runs', p.run, 'costs.json'), '{')
    assert.equal(p.ok('thread:brief', '--agent', 'staff-a').cost.unreadable, true)
  })

  test('the role documents of the person he is talking to', () => {
    const p = project()
    const write = (role, f, text) => { fs.mkdirSync(path.join(p.root, 'roles', role), { recursive: true }); fs.writeFileSync(path.join(p.root, 'roles', role, f), text) }
    write('architect', 'ROLE.md', 'draws\n'); write('software-developer', 'ROLE.md', 'builds\n'); write('software-developer', 'TRAINING.md', 'learned\n')
    const at = (role, f) => path.join(p.root, 'roles', role, f)
    const same = (x) => ({ ...x, documents: x.documents.map(d => ({ ...d, path: fs.realpathSync(d.path) })) })
    const real = (role, f) => fs.realpathSync(at(role, f))
    // No employee id is needed. Without --thread it is --agent's own.
    p.edit(a => { delete a.agents.find(x => x.id === 'mgr').employeeId })
    assert.deepEqual(same(p.ok('thread:brief', '--agent', 'mgr').role), { employeeId: null, agentId: 'mgr', name: 'The mgr', designation: 'architect', onThisRun: true, documents: [{ path: real('architect', 'ROLE.md'), text: 'draws\n' }], note: null })
    const his = p.ok('thread:brief', '--agent', 'commander', '--thread', 'th-one').role
    assert.deepEqual(same(his), { employeeId: EMP['staff-a'], agentId: 'staff-a', name: 'The staff-a', designation: 'software-developer', onThisRun: true, documents: [{ path: real('software-developer', 'ROLE.md'), text: 'builds\n' }, { path: real('software-developer', 'TRAINING.md'), text: 'learned\n' }], note: null })
    assert.ok(his.documents.every(d => path.isAbsolute(d.path)))
    assert.deepEqual(p.ok('thread:brief', '--agent', 'commander', '--thread', 'th-one', '--figures').role.documents, his.documents.map(d => ({ path: d.path })))
    // Not on this run: company.json knows who they are.
    const company = JSON.parse(fs.readFileSync(path.join(p.root, 'company.json'), 'utf8'))
    company.employees = [{ id: 'emp-808', name: 'Far', department: 'engineering', designation: 'architect' }, { id: 'emp-809', name: 'Bare', department: 'engineering', designation: 'qa-analyst-and-tester' }]
    fs.writeFileSync(path.join(p.root, 'company.json'), JSON.stringify(company))
    const role = (emp) => { p.open('th-far', { with: emp }); return p.ok('thread:brief', '--agent', 'commander', '--thread', 'th-far').role }
    assert.deepEqual(same(role('emp-808')), { employeeId: 'emp-808', agentId: null, name: 'Far', designation: 'architect', onThisRun: false, documents: [{ path: real('architect', 'ROLE.md'), text: 'draws\n' }], note: null })
    assert.match(role('emp-809').note, /no role document for emp-809 \(qa-analyst-and-tester\)/)
    const nobody = role('emp-810')
    assert.deepEqual([nobody.name, nobody.designation, nobody.onThisRun, nobody.documents], [null, null, false, []])
    assert.match(nobody.note, /no designation on record/)
  })

  test('what he said last and nobody answered, seen or not', () => {
    const p = project()
    p.he(1); p.read('staff-a'); p.read('commander')
    p.open('th-two', { with: EMP.mgr }); p.he(1, 'th-two')
    p.open('th-shut', { state: 'closed' }); p.he(1, 'th-shut')
    p.open('th-new')
    p.open('th-bad'); fs.writeFileSync(path.join(p.dir('th-bad'), 'thread.json'), '{')
    p.ok('thread:say', '--agent', 'commander', '--thread', 'th-two', '--text', 'answered')
    const r = p.cli('thread:brief', '--agent', 'staff-b')
    const turn = JSON.parse(fs.readFileSync(p.file(), 'utf8'))
    assert.deepEqual(JSON.parse(r.out).unanswered, [{ id: 'th-one', title: 'The new building', with: EMP['staff-a'], turn }])
    assert.match(r.err, /th-bad\/thread\.json/)
    p.ok('thread:say', '--agent', 'staff-a', '--thread', 'th-one', '--text', 'here')
    assert.deepEqual(p.ok('thread:brief', '--agent', 'staff-b').unanswered, [])
    p.he(3)
    assert.equal(p.ok('thread:brief', '--agent', 'staff-b').unanswered[0].turn.seq, 3)
  })

  test('it makes no folder and starts no watcher', async () => {
    const p = project()
    p.cli('phase', 'running')
    fs.rmSync(path.join(p.root, 'threads'), { recursive: true })
    process.env.ARMY_SUPERVISOR = 'on'
    let b
    const before = sums(p.root)
    try { b = p.ok('thread:brief', '--agent', 'commander') } finally { process.env.ARMY_SUPERVISOR = 'off' }
    assert.deepEqual(b.unanswered, [])
    await sleep(2000)   // a watcher is its own process, and writes only once it runs
    assert.deepEqual(sums(p.root), before)
    assert.equal(fs.existsSync(path.join(p.root, 'threads')), false)
  })

  test('what it refuses, and the help', () => {
    const p = project()
    const brief = (...v) => ['thread:brief', '--agent', 'staff-a', ...v]
    refused(p, brief('--figures', 'yes'), /--figures takes no value/)
    refused(p, brief('--figures', '--figures'), /--figures is given twice/)
    refused(p, brief('--thread', '..'), /not a thread id/)
    refused(p, brief('--thread'), /--thread <threadId> is required/)
    refused(p, brief('--thread', 'th-none'), /no thread th-none/)
    refused(p, brief('--timeout', '5'), /--timeout/)
    refused(p, ['thread:brief', '--agent', 'nobody'], /not an agent/)
    const out = p.sb.run('help').out
    for (const c of ['thread:wait', 'thread:brief']) assert.ok(out.includes(`  ${c} --run <id> --agent <id>`), c)
  })
})
