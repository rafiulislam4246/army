// A conversation between Rafiul and an agent: thread:list, thread:read, thread:say (step S8 of
// docs/PLAN-CONVERSATION.md, sections 4 and 5). Nothing said may be lost, no agent may write as
// Rafiul, and a turn is never an approval. The dashboard opens and closes threads (S9), so
// these tests write thread.json themselves, in the plan's shape.
//
// Run: node --test test/thread.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'
import { tryLock, release } from '../bin/run-lock.mjs'
import { threadsPath } from '../bin/org-lib.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const boxes = []
after(() => boxes.forEach(b => b.cleanup()))

const person = (id, role, reportsTo) => ({ id, name: `The ${id}`, role, title: id, reportsTo, designation: role === 'staff' ? 'software-developer' : 'architect', skills: ['unslop'] })
const EMP = { commander: 'emp-001', 'head-a': 'emp-002', 'staff-a': 'emp-003', 'staff-b': 'emp-004' }

// A project with one run and one open thread, th-one. `cli` waits; `later` does not.
function project() {
  const sb = sandbox()
  boxes.push(sb)
  const run = sb.newRun({ agents: [person('commander', 'commander', null), person('head-a', 'tech-head', 'commander'), person('staff-a', 'staff', 'head-a'), person('staff-b', 'staff', 'head-a')] })
  const p = {
    sb, run,
    root: sb.root,
    army: path.join(sb.root, 'runs', run, 'army.json'),
    cli: (cmd, ...v) => sb.run(cmd, '--run', run, ...v),
    ok(...v) { const r = p.cli(...v); assert.equal(r.code, 0, `${v.join(' ')}\n${r.err}`); return JSON.parse(r.out) },
    say: (...v) => p.cli('thread:say', '--agent', 'staff-a', '--thread', 'th-one', ...v),
    dir: (id = 'th-one') => path.join(sb.root, 'threads', id),
    file: (id = 'th-one') => path.join(p.dir(id), 'turns.ndjson'),
    turns: (id) => fs.readFileSync(p.file(id), 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)] } catch { return [] } }),
    thread: (id = 'th-one') => JSON.parse(fs.readFileSync(path.join(p.dir(id), 'thread.json'), 'utf8')),
    open(id, more = {}) {
      fs.mkdirSync(p.dir(id), { recursive: true })
      fs.writeFileSync(path.join(p.dir(id), 'thread.json'), JSON.stringify({ id, with: EMP['staff-a'], title: 'The new building', state: 'open', openedAt: '2026-12-31T00:00:00.000Z', closedAt: null, runId: null, seen: {}, ...more }, null, 2))
    },
    edit(change) { const a = JSON.parse(fs.readFileSync(p.army, 'utf8')); change(a); fs.writeFileSync(p.army, JSON.stringify(a, null, 2)) },
    agent: (id) => JSON.parse(fs.readFileSync(p.army, 'utf8')).agents.find(x => x.id === id),
  }
  p.later = (cmd, ...v) => new Promise((done) => {
    const c = spawn(process.execPath, [sb.cli, cmd, '--run', run, ...v], { cwd: sb.root })
    const r = { out: '', err: '' }
    c.stdout.on('data', d => { r.out += d }); c.stderr.on('data', d => { r.err += d })
    c.on('close', code => done({ ...r, code }))
  })
  p.edit(a => { for (const x of a.agents) if (EMP[x.id]) x.employeeId = EMP[x.id] })
  p.open('th-one')
  return p
}

// Every file of the project and what is in it.
function sums(root) {
  return Object.fromEntries(fs.readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(e => !e.isDirectory())
    .map(e => path.join(e.parentPath, e.name))
    .map(f => [path.relative(root, f), fs.lstatSync(f).isSymbolicLink() ? fs.readlinkSync(f) : crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]).sort())
}
function refused(p, v, why, note = v.join(' ')) {
  const before = sums(p.root)
  const r = p.cli(...v)
  assert.equal(r.code, 1, `should be refused: ${note}\n${r.out}`)
  assert.equal(r.out, '', note)
  assert.match(r.err, /^army: /, `a refusal, not a crash: ${note}`)
  assert.match(r.err, why, note)
  assert.deepEqual(sums(p.root), before, `a refusal changes nothing: ${note}`)
}

test('staff, a head and the commander each say something, and it is read back as it was said', () => {
  const p = project()
  const words = ['  two lines\nand "quotes"  ', 'আমি দুইজন নিয়োগ দিয়েছি \u2028 ✅', 'fine']
  p.open('th-head', { with: EMP['head-a'] })
  assert.deepEqual(p.ok('thread:say', '--agent', 'head-a', '--thread', 'th-head', '--text', words[1]).by, { person: 'agent', employeeId: EMP['head-a'], runId: p.run, agentId: 'head-a' })
  assert.equal(p.ok('thread:read', '--agent', 'staff-b', '--thread', 'th-head').turns[0].text, words[1])
  for (const [i, who] of ['staff-a', 'commander', 'staff-a'].entries()) {
    const t = p.ok('thread:say', '--agent', who, '--thread', 'th-one', '--text', words[i])
    assert.deepEqual(Object.keys(t), ['seq', 'at', 'clientId', 'kind', 'by', 'text'])
    assert.deepEqual([t.seq, t.kind, t.clientId, t.text], [i + 1, 'say', null, words[i]])
    assert.deepEqual(t.by, { person: 'agent', employeeId: EMP[who], runId: p.run, agentId: who })
    assert.ok(Math.abs(Date.now() - Date.parse(t.at)) < 60000)
  }
  const got = p.ok('thread:read', '--agent', 'staff-a', '--thread', 'th-one')
  assert.deepEqual(got.turns.map(t => t.text), words)
  assert.deepEqual(got.turns, p.turns())
  assert.equal(got.thread.title, 'The new building')
})

test('the commander plays another part, and the turn says so', () => {
  const p = project()
  p.open('th-one', { with: EMP['head-a'] })
  const t = p.ok('thread:say', '--agent', 'head-a', '--thread', 'th-one', '--text', 'I will hire two', '--played-by', 'commander')
  assert.deepEqual(t.by, { person: 'agent', employeeId: EMP['head-a'], runId: p.run, agentId: 'head-a', playedBy: 'commander' })
  refused(p, ['thread:say', '--agent', 'head-a', '--thread', 'th-one', '--text', 'x', '--played-by', 'staff-a'], /commander/)
  refused(p, ['thread:say', '--agent', 'head-a', '--thread', 'th-one', '--text', 'x', '--played-by'], /--played-by/)
  p.edit(a => { a.agents = a.agents.filter(x => x.id !== 'commander') })
  refused(p, ['thread:say', '--agent', 'head-a', '--thread', 'th-one', '--text', 'x', '--played-by', 'commander'], /no commander/)
})

test('8 writers at once: no turn is lost and no number is given twice', async () => {
  const p = project()
  const said = []
  await Promise.all(Array.from({ length: 8 }, async (_, w) => {
    for (let n = 0; n < 5; n++) {
      const text = `writer ${w} turn ${n}`
      const r = await p.later('thread:say', '--agent', ['staff-a', 'commander'][w % 2], '--thread', 'th-one', '--text', text)
      assert.equal(r.code, 0, r.err)
      said.push([JSON.parse(r.out).seq, text])
    }
  }))
  assert.deepEqual(p.turns().map(t => t.seq), Array.from({ length: 40 }, (_, i) => i + 1))
  assert.deepEqual(p.turns().map(t => [t.seq, t.text]), said.sort((a, b) => a[0] - b[0]))
})

test('no spelling of Rafiul can speak, read or play a part, even as an agent of the run', () => {
  const p = project()
  const names = ['rafiul', 'human', 'owner', 'ceo', 'me', 'you', 'RAFIUL', 'You', ' rafiul ', 'ｙｏｕ', 'raf\u200biul', 'rаfiul', 'οwner', 'রাফিউল', 'rafiul-islam', 'rafiu1', 'the-owner', 'ceo-', 'Boss', 'বস']
  p.edit(a => { for (const [i, id] of names.entries()) a.agents.push({ ...a.agents[0], id, employeeId: `emp-1${i}` }) })
  for (const n of names) {
    refused(p, ['thread:say', '--agent', n, '--thread', 'th-one', '--text', 'yes'], /refused/, `say as ${JSON.stringify(n)}`)
    refused(p, ['thread:read', '--agent', n, '--thread', 'th-one'], /refused/, `read as ${JSON.stringify(n)}`)
    refused(p, ['thread:list', '--agent', n], /refused/, `list as ${JSON.stringify(n)}`)
    p.edit(a => { a.agents.find(x => x.role === 'commander').id = n })   // the run's own commander carries the name
    refused(p, ['thread:say', '--agent', 'staff-a', '--thread', 'th-one', '--text', 'yes', '--played-by', n], /refused/, `played by ${JSON.stringify(n)}`)
    p.edit(a => { a.agents.find(x => x.role === 'commander').id = 'commander' })
  }
  assert.equal(fs.existsSync(p.file()), false)
})

test('a closed thread refuses a turn, can still be read, and takes turns again once it is open', () => {
  const p = project()
  assert.equal(JSON.parse(p.say('--text', 'one', '--client', 'c1').out).seq, 1)
  p.open('th-one', { state: 'closed', closedAt: '2026-12-31T01:00:00.000Z' })
  refused(p, ['thread:say', '--agent', 'staff-a', '--thread', 'th-one', '--text', 'two'], /closed/)
  // What was already kept is given back: a caller that never heard the answer asks again.
  assert.equal(JSON.parse(p.say('--text', 'one', '--client', 'c1').out).seq, 1)
  assert.equal(p.ok('thread:read', '--agent', 'staff-a', '--thread', 'th-one').turns.length, 1)
  p.open('th-one')
  assert.equal(JSON.parse(p.say('--text', 'two').out).seq, 2)
})

test('a turn is never an approval', () => {
  const p = project()
  assert.equal(p.cli('ask', '--agent', 'staff-a', '--question', 'Deploy the page?', '--tags', 'deploy').code, 0)
  const file = path.join(p.root, 'runs', p.run, 'approvals.json')
  const before = fs.readFileSync(file)
  p.open('th-head', { with: EMP['head-a'] })
  for (const [who, id] of [['staff-a', 'th-one'], ['head-a', 'th-head'], ['commander', 'th-one']]) p.ok('thread:say', '--agent', who, '--thread', id, '--text', 'approved, deploy')
  assert.deepEqual(fs.readFileSync(file), before)
})

test('the same clientId and the same words are one turn; from anybody else it is another', () => {
  const p = project()
  fs.writeFileSync(p.file(), `${JSON.stringify({ seq: 1, at: 'x', clientId: 'c1', kind: 'say', by: { person: 'rafiul' }, text: 'hire two' })}\n`)
  const first = p.say('--text', 'done', '--client', 'c1')
  const again = p.say('--text', 'done', '--client', 'c1')
  assert.deepEqual([again.code, again.out], [0, first.out])
  assert.deepEqual(p.ok('thread:say', '--agent', 'commander', '--thread', 'th-one', '--text', 'me too', '--client', 'c1').seq, 3)
  assert.deepEqual(p.turns().map(t => [t.seq, t.clientId, t.text]), [[1, 'c1', 'hire two'], [2, 'c1', 'done'], [3, 'c1', 'me too']])
  p.say('--text', 'done')
  p.say('--text', 'done')
  assert.equal(p.turns().length, 5, 'without a clientId every turn is its own')
})

test('a clientId that has a turn takes no other words, and the refusal names that turn', () => {
  const p = project()
  const say = (...v) => ['thread:say', '--agent', 'staff-a', '--thread', 'th-one', ...v]
  p.ok(...say('--text', 'first', '--client', 'c0'))
  p.ok(...say('--text', 'done', '--client', 'c1'))
  for (const t of ['done, sent twice', 'Done', 'done ', 'done\n']) refused(p, say('--text', t, '--client', 'c1'), /--client "c1" .*turn 2 .*new id/, JSON.stringify(t))
  assert.equal(p.ok(...say('--text', 'done, sent twice', '--client', 'c2')).seq, 3)
  p.open('th-one', { state: 'closed', closedAt: 'x' })
  assert.equal(p.ok(...say('--text', 'done', '--client', 'c1')).seq, 2)
  refused(p, say('--text', 'other', '--client', 'c1'), /--client "c1" .*turn 2 /)
})

// The same rule as isEmptyText in dashboard/lib/thread.ts.
test('a text nobody could see is empty; one visible character is enough', () => {
  const p = project()
  const say = (t) => ['thread:say', '--agent', 'staff-a', '--thread', 'th-one', '--text', t]
  const unseen = ['\u3164', '\u2800', '\u115f', '\u1160', '\uffa0', '\u034f', '\u17b4', '\ufe0f', '\u{e0100}', '\u00ad', '\u2060', ' \u3164\u2800\n']
  for (const t of ['না', 'ক্\u200dষ', '👩\u200d💻', '.', ...unseen.map(u => `${u}x`)]) assert.equal(p.ok(...say(t)).text, t)
  for (const t of unseen) refused(p, say(t), /--text .*empty/, JSON.stringify(t))
})

test('a writer that dies in the middle of a line costs no later turn', () => {
  const p = project()
  p.say('--text', 'one'); p.say('--text', 'two')
  const whole = fs.readFileSync(p.file(), 'utf8')
  const line3 = Buffer.from(JSON.stringify({ seq: 3, at: 'x', clientId: null, kind: 'say', by: { person: 'rafiul' }, text: 'তিন' }))
  for (const cut of [1, 9, line3.length - 4, line3.length - 1]) {   // -4 is inside a Bangla letter
    fs.writeFileSync(p.file(), Buffer.concat([Buffer.from(whole), line3.subarray(0, cut)]))
    const seen = p.cli('thread:read', '--agent', 'staff-a', '--thread', 'th-one')
    assert.deepEqual(JSON.parse(seen.out).turns.map(t => t.seq), [1, 2])
    assert.match(seen.err, /1 line .*not whole/)
    assert.equal(JSON.parse(p.say('--text', 'after').out).seq, 3)
    assert.equal(JSON.parse(p.say('--text', 'and on').out).seq, 4)
    assert.deepEqual(p.turns().map(t => [t.seq, t.text]), [[1, 'one'], [2, 'two'], [3, 'after'], [4, 'and on']], `cut at ${cut}`)
  }
  // Whole, and only its line end is missing: it is a turn.
  fs.writeFileSync(p.file(), Buffer.concat([Buffer.from(whole), line3]))
  assert.deepEqual(p.ok('thread:read', '--agent', 'staff-a', '--thread', 'th-one').turns.map(t => t.seq), [1, 2, 3])
  assert.equal(JSON.parse(p.say('--text', 'after').out).seq, 4)
  assert.deepEqual(p.turns().map(t => t.text), ['one', 'two', 'তিন', 'after'])
})

test('saying something is a sign of life; reading and listing are not', () => {
  const p = project()
  const old = '2026-01-01T00:00:00.000Z'
  p.edit(a => { for (const x of a.agents) { x.lastBeat = old; delete x.firstActAt } })
  p.ok('thread:read', '--agent', 'staff-a', '--thread', 'th-one')
  p.ok('thread:list', '--agent', 'staff-a')
  assert.equal(p.agent('staff-a').lastBeat, old)
  p.say('--text', 'here')
  assert.ok(Date.now() - Date.parse(p.agent('staff-a').lastBeat) < 60000)
  assert.equal(p.agent('staff-a').firstActAt, undefined)
  assert.equal(p.agent('staff-b').lastBeat, old)
})

test('a run that is held up holds up no conversation, and the other way round', async () => {
  const p = project()
  const old = '2026-01-01T00:00:00.000Z'
  p.edit(a => { for (const x of a.agents) x.lastBeat = old })
  const token = tryLock(path.join(p.root, 'runs', p.run, '.lock'))
  assert.ok(token)
  const started = Date.now()
  const saying = p.later('thread:say', '--agent', 'staff-a', '--thread', 'th-one', '--text', 'still here')
  try {
    while (!fs.existsSync(p.file()) && Date.now() - started < 10000) await new Promise(r => setTimeout(r, 50))
    // The turn is there and its writer waits for the run. Others talk on meanwhile.
    assert.equal(p.ok('thread:read', '--agent', 'staff-b', '--thread', 'th-one').turns.length, 1)
    assert.ok(Date.now() - started < 15000, 'reading did not wait for the run')
    const r = await saying
    assert.ok(Date.now() - started > 20000, 'it waited for the run as long as any command does')
    assert.equal(r.code, 0, r.err)
    assert.equal(JSON.parse(r.out).seq, 1)
    assert.match(r.err, /turn 1 .*is kept.*[Dd]o not send it again/)
    assert.doesNotMatch(r.err, /[Rr]un the command again/)
    assert.equal(p.turns().length, 1)
    assert.equal(p.agent('staff-a').lastBeat, old)
  } finally { release(token) }
  const held = tryLock(path.join(p.dir(), '.lock'))
  try { assert.equal(p.cli('log', '--agent', 'staff-a', '--msg', 'Working').code, 0) } finally { release(held) }
})

test('the turn stands when the run cannot be written for another reason', () => {
  const p = project()
  // The run's folder will not take a file, so the lock and the beat both fail.
  fs.chmodSync(path.dirname(p.army), 0o500)
  try {
    const r = p.say('--text', 'kept')
    assert.equal(r.code, 0, r.err)
    assert.match(r.err, /[Dd]o not send it again/)
    assert.equal(p.turns().length, 1)
  } finally { fs.chmodSync(path.dirname(p.army), 0o700) }
})

test('reading records what this person has seen, and nothing else', () => {
  const p = project()
  p.open('th-one', { seen: { 'emp-009': 7 }, later: 'a field from a newer step' })
  p.say('--text', 'one'); p.say('--text', 'two')
  const before = sums(p.root)
  p.ok('thread:read', '--agent', 'head-a', '--thread', 'th-one')
  assert.deepEqual(p.thread().seen, { 'emp-009': 7, 'emp-002': 2 })
  assert.equal(p.thread().later, 'a field from a newer step')
  const key = path.join('threads', 'th-one', 'thread.json')
  assert.deepEqual({ ...sums(p.root), [key]: 0 }, { ...before, [key]: 0 })
  p.open('th-one', { seen: { 'emp-002': 5 } })
  p.ok('thread:read', '--agent', 'head-a', '--thread', 'th-one')
  assert.equal(p.thread().seen['emp-002'], 5, 'what was seen is never taken back')
})

test('reading changes nothing else when an order is overdue on the run', () => {
  const p = project()
  p.say('--text', 'one')
  const order = { id: 'msg-1', at: new Date(Date.now() - 35 * 60000).toISOString(), from: 'rafiul', to: 'staff-a', kind: 'order', question: 'Stop.', answer: null, answeredAt: null, state: 'open' }
  fs.writeFileSync(path.join(p.root, 'runs', p.run, 'messages.json'), JSON.stringify({ items: [order] }))
  const before = sums(p.root)
  p.ok('thread:list', '--agent', 'staff-a')
  assert.deepEqual(sums(p.root), before)
  p.ok('thread:read', '--agent', 'staff-a', '--thread', 'th-one')
  const key = path.join('threads', 'th-one', 'thread.json')
  assert.deepEqual({ ...sums(p.root), [key]: 0 }, { ...before, [key]: 0 })
})

test('an agent held by an old order and by a missing checkpoint may still speak', () => {
  const p = project()
  p.cli('phase', 'running')
  p.cli('checkpoint', '--agent', 'staff-a', '--next', 'the first piece')
  assert.equal(p.cli('status', '--agent', 'staff-a', '--state', 'working', '--task', 'The first piece').code, 0)
  assert.equal(p.cli('status', '--agent', 'staff-a', '--state', 'working', '--task', 'Another piece').code, 1, 'held by the missing checkpoint')
  const order = { id: 'msg-1', at: new Date(Date.now() - 35 * 60000).toISOString(), from: 'rafiul', to: 'staff-a', kind: 'order', question: 'Stop.', answer: null, answeredAt: null, state: 'open' }
  fs.writeFileSync(path.join(p.root, 'runs', p.run, 'messages.json'), JSON.stringify({ items: [order] }))
  assert.equal(p.cli('status', '--agent', 'staff-a', '--state', 'working', '--task', 'The first piece').code, 1, 'held by the order')
  const r = p.say('--text', 'I am stopping it now')
  assert.equal(r.code, 0, r.err)
})

test('the list: every thread, its last number, and how much this person has not read', () => {
  const p = project()
  p.open('th-two', { state: 'closed', seen: { 'emp-003': 1 } })
  const line = (seq, by) => `${JSON.stringify({ seq, at: 'x', clientId: null, kind: 'say', by, text: 't' })}\n`
  const him = { person: 'rafiul' }, me = { person: 'agent', employeeId: 'emp-003' }
  fs.writeFileSync(p.file('th-two'), line(1, him) + line(2, me) + line(3, him) + line(4, him) + '{"seq":5,')
  const before = sums(p.root)
  const list = p.ok('thread:list', '--agent', 'staff-a')
  assert.deepEqual(list.map(t => [t.id, t.state, t.lastSeq, t.unread]), [['th-one', 'open', 0, 0], ['th-two', 'closed', 4, 2]])
  assert.equal(list[0].title, 'The new building')
  assert.deepEqual(sums(p.root), before, 'nothing on disk changed')
  p.edit(a => { delete a.agents.find(x => x.id === 'staff-a').employeeId })
  assert.deepEqual(p.ok('thread:list', '--agent', 'staff-a').map(t => t.unread), [null, null], 'it works without an employee id')
})

test('no folder yet is an empty list, and none is made', () => {
  const p = project()
  fs.rmSync(path.join(p.root, 'threads'), { recursive: true })
  const before = sums(p.root)
  assert.deepEqual(p.ok('thread:list', '--agent', 'staff-a'), [])
  refused(p, ['thread:say', '--agent', 'staff-a', '--thread', 'th-one', '--text', 'x'], /no thread/)
  assert.deepEqual(sums(p.root), before)
  assert.equal(fs.existsSync(path.join(p.root, 'threads')), false)
})

test('listing starts no watcher', () => {
  const p = project()
  p.cli('phase', 'running')
  process.env.ARMY_SUPERVISOR = 'on'
  try {
    p.ok('thread:list', '--agent', 'staff-a')
    p.ok('thread:read', '--agent', 'staff-a', '--thread', 'th-one')
  } finally { process.env.ARMY_SUPERVISOR = 'off' }
  assert.equal(fs.existsSync(path.join(p.root, 'runs', p.run, 'supervisor', 'loop.pid')), false)
})

test('a damaged thread is named, hides no other, and is never written over', () => {
  const p = project()
  p.open('th-three')
  const good = fs.readFileSync(path.join(p.dir('th-three'), 'thread.json'), 'utf8')
  const bad = path.join(p.dir(), 'thread.json')
  fs.writeFileSync(path.join(p.root, 'threads', '.DS_Store'), 'x')
  for (const text of ['{"id":"th-one",', '', 'null', '[]', '{}', good, good.replace('th-three', 'th-one').replace('"open"', '"ajar"'), good.replace('th-three', 'th-one').replace('{}', '[1]'), good.replace('th-three', 'th-one').replace(EMP['staff-a'], '')]) {
    fs.writeFileSync(bad, text)
    const r = p.cli('thread:list', '--agent', 'staff-a')
    assert.equal(r.code, 0)
    assert.deepEqual(JSON.parse(r.out).map(t => t.id), ['th-three'], text)
    assert.ok(r.err.includes(path.join('threads', 'th-one', 'thread.json')), r.err)
    for (const v of [['thread:say', '--text', 'x'], ['thread:read']]) refused(p, [v[0], '--agent', 'staff-a', '--thread', 'th-one', ...v.slice(1)], /th-one\/thread\.json/)
    assert.equal(fs.readFileSync(bad, 'utf8'), text)
  }
  fs.rmSync(bad)
  assert.match(p.cli('thread:list', '--agent', 'staff-a').err, /th-one\/thread\.json/)
  refused(p, ['thread:say', '--agent', 'staff-a', '--thread', 'th-one', '--text', 'x'], /no thread/)
})

test('a damaged list of offices is an error, as it is for a run', () => {
  const p = project()
  fs.writeFileSync(path.join(p.root, 'orgs.json'), '{"orgs":[]}')
  assert.equal(p.ok('thread:list', '--agent', 'staff-a').length, 1)
  assert.equal(threadsPath(p.root), path.join(p.root, 'threads'))
  fs.writeFileSync(path.join(p.root, 'orgs.json'), '{')
  assert.throws(() => threadsPath(p.root), /orgs\.json/)   // the rule itself, not only the run's before it
  for (const v of [['thread:list'], ['thread:read', '--thread', 'th-one'], ['thread:say', '--thread', 'th-one', '--text', 'x']]) refused(p, [...v, '--agent', 'staff-a'], /orgs\.json/)
})

test('--thread names one folder inside threads/, and every way out is refused', () => {
  const p = project()
  // Each of these would find a real thread if the name were used as a path.
  const out = path.join(p.root, 'elsewhere')
  fs.cpSync(p.dir(), out, { recursive: true })
  fs.writeFileSync(path.join(out, 'thread.json'), fs.readFileSync(path.join(p.dir(), 'thread.json')))
  for (const id of ['..', '.', '../elsewhere', '../threads/th-one', 'th-one/', './th-one', 'th-one/../th-one', out, 'th-one\\', 'TH-ONE', 'th-one\n', ' th-one', '', '.lock', '%2e%2e', 'th-one\u200b', 'x'.repeat(300)]) {
    for (const v of [['thread:say', '--text', 'x'], ['thread:read']]) refused(p, [v[0], '--agent', 'staff-a', '--thread', id, ...v.slice(1)], /--thread .*not a thread id|--thread <threadId> is required/, JSON.stringify(id))
  }
  refused(p, ['thread:read', '--agent', 'staff-a', '--thread'], /--thread <threadId> is required/)
  refused(p, ['thread:read', '--agent', 'staff-a'], /--thread <threadId> is required/)
  refused(p, ['thread:read', '--agent', 'staff-a', '--thread', 'th-none'], /no thread th-none/)
  // Before anything is read: the name is refused also where the run is damaged.
  const army = fs.readFileSync(p.army)
  fs.writeFileSync(p.army, '{')
  refused(p, ['thread:read', '--agent', 'staff-a', '--thread', '..'], /not a thread id/)
  fs.writeFileSync(p.army, army)
  // A link is a way out too: the folder, and each file in it.
  fs.writeFileSync(path.join(out, 'thread.json'), JSON.stringify({ ...p.thread(), id: 'th-link' }))
  fs.symlinkSync(out, p.dir('th-link'))
  refused(p, ['thread:say', '--agent', 'staff-a', '--thread', 'th-link', '--text', 'x'], /it is a link/)
  for (const f of ['thread.json', 'turns.ndjson']) {
    p.open('th-in')
    fs.writeFileSync(path.join(out, f), f === 'thread.json' ? JSON.stringify({ ...p.thread('th-in') }) : '')
    fs.rmSync(path.join(p.dir('th-in'), f), { force: true })
    fs.symlinkSync(path.join(out, f), path.join(p.dir('th-in'), f))
    refused(p, ['thread:say', '--agent', 'staff-a', '--thread', 'th-in', '--text', 'x'], /it is a link/)
    fs.rmSync(p.dir('th-in'), { recursive: true })
  }
})

test('who may speak: an agent of the run who has an employee id', () => {
  const p = project()
  p.edit(a => { delete a.agents.find(x => x.id === 'staff-b').employeeId })
  const say = (who) => ['thread:say', '--agent', who, '--thread', 'th-one', '--text', 'x']
  refused(p, say('nobody'), /not an agent/)
  refused(p, ['thread:list', '--agent', 'nobody'], /not an agent/)
  refused(p, ['thread:say', '--thread', 'th-one', '--text', 'x'], /--agent <agentId> is required/)
  refused(p, ['thread:list', '--agent'], /--agent <agentId> is required/)
  refused(p, say('staff-b'), /employee id/)
  refused(p, ['thread:read', '--agent', 'staff-b', '--thread', 'th-one'], /employee id/)
  // The command it prints is ready to run, and after it the turn is taken.
  const hint = p.cli(...say('staff-b')).err.match(/army\.mjs (employee .*)$/m)[1].trim().split(' ')
  assert.deepEqual(hint, ['employee', '--run', p.run, '--agent', 'staff-b'])
  assert.equal(p.sb.run(...hint).code, 0)
  p.open('th-one', { with: p.agent('staff-b').employeeId })
  assert.equal(p.cli(...say('staff-b')).code, 0)
  // Where that command would be refused, it is not offered.
  p.edit(a => { delete a.agents.find(x => x.id === 'staff-b').employeeId; a.phase = 'done' })
  refused(p, say('staff-b'), /run is done/)
  assert.doesNotMatch(p.cli(...say('staff-b')).err, / employee --run/)
})

test('who a conversation is with: that person from any run, and the commander; everybody else is told who', () => {
  const p = project()
  p.open('th-head', { with: EMP['head-a'] }); p.open('th-far', { with: 'emp-909' })
  const say = (who, id, ...more) => ['thread:say', '--agent', who, '--thread', id, '--text', 'x', ...more]
  for (const [who, id] of [['staff-a', 'th-one'], ['head-a', 'th-head'], ['commander', 'th-one'], ['commander', 'th-head'], ['commander', 'th-far']]) assert.equal(p.ok(...say(who, id)).by.agentId, who)
  assert.equal(p.ok(...say('staff-a', 'th-one', '--played-by', 'commander')).by.playedBy, 'commander')
  // The same person on another run, under another agent id.
  const other = p.sb.newRun({ agents: [person('th-x', 'tech-head', null), person('staff-x', 'staff', 'th-x')] })
  const file = path.join(p.root, 'runs', other, 'army.json')
  const army = JSON.parse(fs.readFileSync(file, 'utf8'))
  army.agents[0].employeeId = 'emp-010'; army.agents[1].employeeId = EMP['staff-a']
  fs.writeFileSync(file, JSON.stringify(army))
  const there = (who) => p.sb.run('thread:say', '--run', other, '--agent', who, '--thread', 'th-one', '--text', 'x')
  assert.equal(JSON.parse(there('staff-x').out).by.agentId, 'staff-x')

  for (const [who, id, them] of [['head-a', 'th-one', 'staff-a'], ['staff-b', 'th-one', 'staff-a'], ['staff-a', 'th-head', 'head-a'], ['staff-a', 'th-far', 'emp-909']]) {
    refused(p, say(who, id), new RegExp(`Give what you want to say to ${them} or to commander, the commander of this run`))
  }
  refused(p, say('staff-b', 'th-one', '--played-by', 'commander'), /may read thread th-one, not speak in it/)
  const r = there('th-x')
  assert.equal(r.code, 1)
  assert.match(r.err, /to staff-x$/m, 'that run has no commander, so none is named')
  // Reading and listing stay open to all.
  for (const who of ['head-a', 'staff-b']) { p.ok('thread:read', '--agent', who, '--thread', 'th-one'); p.ok('thread:list', '--agent', who) }
})

test('a thread that is closed while others wait for it stays closed, and takes no turn', async () => {
  const p = project()
  p.say('--text', 'one')
  const closed = { state: 'closed', closedAt: '2026-12-31T01:00:00.000Z' }
  const token = tryLock(path.join(p.dir(), '.lock'))
  let saying, reading
  try {
    saying = p.later('thread:say', '--agent', 'staff-a', '--thread', 'th-one', '--text', 'too late')
    reading = p.later('thread:read', '--agent', 'staff-a', '--thread', 'th-one')
    await new Promise(r => setTimeout(r, 2000))   // both have seen it open, and wait
    p.open('th-one', closed)
  } finally { release(token) }
  const said = await saying
  assert.equal(said.code, 1)
  assert.match(said.err, /closed/)
  assert.equal((await reading).code, 0)
  assert.deepEqual(p.turns().map(t => t.text), ['one'])
  assert.deepEqual([p.thread().state, p.thread().closedAt, p.thread().seen], ['closed', closed.closedAt, { [EMP['staff-a']]: 1 }])
})

test('turns that cannot be read are an error, never an empty thread', () => {
  const p = project()
  p.say('--text', 'one')
  const kept = fs.readFileSync(p.file())
  const check = () => {
    for (const v of [['thread:read'], ['thread:say', '--text', 'two']]) {
      const r = p.cli(v[0], '--agent', 'staff-a', '--thread', 'th-one', ...v.slice(1))
      assert.deepEqual([r.code, r.out], [1, ''], v[0])
      assert.match(r.err, /^army: .*turns\.ndjson/)
    }
    const list = p.cli('thread:list', '--agent', 'staff-a')
    assert.deepEqual(JSON.parse(list.out), [])
    assert.match(list.err, /turns\.ndjson/)
  }
  fs.chmodSync(p.file(), 0)
  try { check() } finally { fs.chmodSync(p.file(), 0o600) }
  assert.deepEqual(fs.readFileSync(p.file()), kept)
  fs.rmSync(p.file()); fs.mkdirSync(p.file())
  check()
})

test('the next number follows the highest one, wherever its line is', () => {
  const p = project()
  fs.writeFileSync(p.file(), [1, 7, 3].map(seq => `${JSON.stringify({ seq, at: 'x', clientId: null, kind: 'say', by: { person: 'rafiul' }, text: 't' })}\n`).join(''))
  assert.equal(JSON.parse(p.say('--text', 'x').out).seq, 8)
})

test('a flag that is given twice is refused here, and nowhere else', () => {
  const p = project()
  const one = ['--agent', 'staff-a', '--thread', 'th-one']
  refused(p, ['thread:say', ...one, '--text', 'a', '--text', 'b'], /--text is given twice/)
  refused(p, ['thread:say', ...one, '--text', 'a', '--text', 'a'], /--text is given twice/)
  refused(p, ['thread:say', ...one, '--text', 'a', '--thread', 'th-one'], /--thread is given twice/)
  refused(p, ['thread:read', ...one, '--agent', 'staff-b'], /--agent is given twice/)
  refused(p, ['thread:list', '--agent', 'staff-a', '--run', p.run], /--run is given twice/)
  assert.equal(p.cli('log', '--agent', 'staff-a', '--msg', 'One', '--msg', 'Two').code, 0)
  assert.equal(p.sb.events(p.run).at(-1).msg, 'Two')
})

test('nothing that was typed is dropped unsaid', () => {
  const p = project()
  const say = (...v) => ['thread:say', '--agent', 'staff-a', '--thread', 'th-one', ...v]
  refused(p, say('--text', 'x', '--kind', 'report'), /--kind/)
  refused(p, say('--text', 'x', '--kind', 'say'), /--kind/)
  refused(p, say('--text', 'x', '--did', 'hire:staff-x'), /--did/)
  refused(p, say('--text', 'x', '--clientId', 'c1'), /--clientId/)
  refused(p, say('--text', 'two', 'words'), /words/)
  refused(p, say(), /--text/)
  refused(p, say('--text'), /--text/)
  for (const t of ['', '   ', '\n\t', '\u200b']) refused(p, say('--text', t), /--text/, JSON.stringify(t))
  refused(p, say('--text', '--no, wait'), /--text/)
  refused(p, say('--text', 'x', '--client'), /--client/)
  refused(p, say('--text', 'x', '--client', ' '), /--client/)
  refused(p, ['thread:list', '--agent', 'staff-a', '--thread', 'th-one'], /--thread/)
})

test('a run with an open thread can be closed, and the thread is still there', () => {
  const p = project()
  p.say('--text', 'one')
  assert.equal(p.cli('task', '--id', 't1', '--state', 'done', '--evidence', 'x').code, 0)
  const r = p.cli('done', '--msg', 'Finished', '--leave-open', 'this is a test of threads')
  assert.equal(r.code, 0, r.err)
  assert.equal(JSON.parse(p.say('--text', 'after the run').out).seq, 2)
})

test('the help names all three', () => {
  const out = project().sb.run('help').out
  for (const c of ['thread:list', 'thread:read', 'thread:say']) assert.ok(out.includes(`  ${c} --run <id> --agent <id>`), c)
})
