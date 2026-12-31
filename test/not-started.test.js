// Step S21 of docs/PLAN-CONVERSATION.md: somebody hired and never started is owed by the commander,
// who starts them or logs why not. A run does not close over a person nobody ever started.
//
// Run: node --test test/not-started.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())
const guards = await import(path.join(sb.root, 'bin', 'guards.mjs'))

const person = (id, role, reportsTo) => ({ id, name: `Name of ${id}`, role, title: `Title of ${id}`, reportsTo, designation: role === 'staff' ? 'software-developer' : 'architect', skills: ['test-driven-development'] })
const team = () => [person('boss', 'commander', null), person('head-a', 'tech-head', 'boss'), person('head-b', 'tech-head', 'boss'), person('staff-a', 'staff', 'head-a')]
function make({ agents = team(), running = true } = {}) {
  const id = sb.newRun({ agents })
  const cli = (cmd, ...v) => sb.run(cmd, '--run', id, ...v)
  const must = (...v) => { const r = cli(...v); assert.equal(r.code, 0, `${v.join(' ')}\n${r.err}`); return r.out }
  if (running) must('phase', 'running')
  const file = path.join(sb.root, 'runs', id, 'army.json')
  return {
    id, cli, must, file,
    army: () => JSON.parse(fs.readFileSync(file, 'utf8')),
    edit: (fn) => { const a = JSON.parse(fs.readFileSync(file, 'utf8')); fn(a); fs.writeFileSync(file, JSON.stringify(a)) },
    owed: () => JSON.parse(must('obligations', '--json')).obligations.filter(o => o.kind === 'start'),
    ids() { return this.owed().map(o => o.id).sort() },
    start: (...who) => { for (const w of who) must('status', '--agent', w, '--state', 'working', '--task', 'The first piece') },
    finishTask: () => must('task', '--id', 't1', '--state', 'done', '--evidence', '3 pass'),
  }
}
// The commands a refusal prints, as a person would paste them, with the <blanks> filled in.
const printed = (text, rx) => text.split('\n').map(l => l.trim()).filter(l => rx.test(l))
const words = (line) => [...line.slice(line.indexOf('army.mjs') + 9).matchAll(/"([^"]*)"|(\S+)/g)].map(m => (m[1] ?? m[2]).replace(/<[^>]*>/, 'The work moved to another team'))

test('a run where everybody started closes as before, and nothing new is printed', () => {
  const r = make()
  r.start('head-a', 'head-b', 'staff-a')
  r.finishTask()
  assert.deepEqual(r.ids(), [])
  const x = r.cli('done', '--msg', 'All finished.')
  assert.equal(x.code, 0, x.err)
  assert.equal(x.err, '')
})

test('each hire is owed by the commander until its own first status, whatever that status says', () => {
  const r = make()
  r.finishTask()
  assert.deepEqual(r.ids(), ['head-a', 'head-b', 'staff-a'])
  for (const o of r.owed()) assert.equal(o.owedBy, 'boss')
  r.must('status', '--agent', 'staff-a', '--state', 'working', '--task', 'The first piece')
  assert.deepEqual(r.ids(), ['head-a', 'head-b'])
  r.must('status', '--agent', 'head-a', '--state', 'blocked', '--until', '20')
  assert.deepEqual(r.ids(), ['head-b'])
  r.must('hire', '--id', 'staff-c', '--name', 'C', '--role', 'staff', '--department', 'engineering', '--designation', 'software-developer', '--reports-to', 'head-a', '--over-ceiling')
  assert.deepEqual(r.ids(), ['head-b', 'staff-c'])
  assert.match(r.must('obligations', '--agent', 'boss'), /staff-c/)
})

test('a report, or a ruling on somebody else, is a start too', () => {
  const r = make()
  r.must('report', '--agent', 'staff-a', '--task', 't1', '--summary', 'The piece works.', '--evidence', '3 pass')
  r.edit(a => { a.handoffs = []; for (const x of a.agents) { x.lastBeat = null; x.startedAt = null } })
  assert.deepEqual(r.ids(), ['head-a', 'head-b'], 'a report on record is a start, with no heartbeat and no handoff beside it')
  r.must('verdict', '--agent', 'staff-a', '--by', 'head-a', '--verdict', 'accepted', '--evidence', 'the head ran it: 3 pass')
  assert.deepEqual(r.ids(), ['head-b'])
  const at = new Date().toISOString()
  for (const k of ['lastBeat', 'startedAt']) {
    r.edit(a => { a.agents.find(x => x.id === 'head-b')[k] = at })
    assert.deepEqual(r.ids(), [], `${k} alone is a start`)
    r.edit(a => { a.agents.find(x => x.id === 'head-b')[k] = null })
  }
})

// What each command leaves is one field of its own: startedAt and lastBeat feed other checks.
const send = (r, from, to) => r.must('msg', '--from', from, '--to', to, '--question', 'Which build does he mean?').trim()
const acts = {
  ask: (r) => () => r.must('ask', '--agent', 'staff-a', '--question', 'Which build comes first?'),
  'msg --from': (r) => () => send(r, 'staff-a', 'head-a'),
  reply: (r) => { const id = send(r, 'boss', 'staff-a'); return () => r.must('reply', '--agent', 'staff-a', '--id', id, '--answer', 'The third one') },
  'msg --answers': (r) => { const id = send(r, 'boss', 'staff-a'); return () => r.must('msg', '--from', 'staff-a', '--answers', id, '--answer', 'The third one') },
  checkpoint: (r) => () => r.must('checkpoint', '--agent', 'staff-a', '--next', 'The second piece'),
}
for (const [name, prepare] of Object.entries(acts)) {
  test(`${name}: the first one is a start, kept once and in its own field`, () => {
    const r = make()
    const act = prepare(r)
    assert.deepEqual(r.ids(), ['head-a', 'head-b', 'staff-a'], 'being written to is not a start')
    const row = () => r.army().agents.find(a => a.id === 'staff-a')
    const was = row()
    act()
    assert.deepEqual(r.ids(), ['head-a', 'head-b'])
    const { firstActAt, ...rest } = row()
    assert.ok(Math.abs(Date.now() - Date.parse(firstActAt)) < 60000)
    assert.deepEqual(rest, was, 'something else on their row changed')
    r.must('checkpoint', '--agent', 'staff-a', '--next', 'The third piece')
    assert.equal(row().firstActAt, firstActAt)
  })
}

test('somebody who has started gets no such field later, and an ask by nobody or a stranger marks nobody', () => {
  const r = make()
  r.start('staff-a')
  r.must('checkpoint', '--agent', 'staff-a', '--next', 'The second piece')
  r.must('ask', '--question', 'Which build comes first?')
  r.must('ask', '--agent', 'stranger', '--question', 'Which build comes first?')
  assert.deepEqual(r.army().agents.filter(a => a.firstActAt), [])
})

test('ten first checkpoints at the same moment: every one is kept', async () => {
  const many = Array.from({ length: 10 }, (_, i) => person(`staff-${i}`, 'staff', 'head-a'))
  const r = make({ agents: [...team(), ...many] })
  const { spawn } = await import('node:child_process')
  const one = (who) => new Promise(ok => spawn(process.execPath, [sb.cli, 'checkpoint', '--run', r.id, '--agent', who, '--next', 'The next piece'], { stdio: 'ignore' }).on('exit', ok))
  assert.deepEqual(await Promise.all(many.map(m => one(m.id))), many.map(() => 0))
  assert.deepEqual(r.ids(), ['head-a', 'head-b', 'staff-a'])
})

test('being given work or a log line about you is not a start', () => {
  const r = make()
  r.must('task', '--id', 't2', '--title', 'The second piece', '--owner', 'head-b', '--by', 'boss')
  r.must('log', '--agent', 'boss', '--msg', 'The second head begins later')
  assert.ok(r.ids().includes('head-b'))
})

test('nobody is owed before the run begins running', () => {
  const r = make({ running: false })
  assert.deepEqual(r.ids(), [])
  r.must('phase', 'running')
  assert.equal(r.ids().length, 3)
})

test('the supervisor, the commander, and an agent that failed or finished are never listed', () => {
  const r = make()
  process.env.ARMY_SUPERVISOR_SELF = '1'
  try { r.must('hire', '--id', 'supervisor', '--role', 'staff', '--department', 'operations', '--over-ceiling') } finally { delete process.env.ARMY_SUPERVISOR_SELF }
  assert.ok(r.army().agents.find(a => a.id === 'supervisor').hiredAt)
  assert.deepEqual(r.ids(), ['head-a', 'head-b', 'staff-a'])
  r.edit(a => { a.agents.find(x => x.id === 'head-b').state = 'failed'; a.agents.find(x => x.id === 'staff-a').state = 'done' })
  assert.deepEqual(r.ids(), ['head-a'])
})

test('an agent hired before the hiring time was kept is not listed, nor anybody on a run without a running time', () => {
  const r = make()
  r.edit(a => { delete a.agents.find(x => x.id === 'head-b').hiredAt })
  assert.deepEqual(r.ids(), ['head-a', 'staff-a'])
  r.edit(a => { delete a.runningAt; delete a.handoffs })
  assert.deepEqual(r.ids(), [])
  r.finishTask()
  assert.equal(r.cli('done', '--msg', 'Closed.').code, 0)
})

test('both ways of closing are refused and change nothing; stopping is not', () => {
  const r = make()
  r.start('head-a', 'staff-a')
  r.finishTask()
  const before = fs.readFileSync(r.file, 'utf8')
  for (const c of [['done', '--msg', 'Closed.'], ['phase', 'done']]) {
    const x = r.cli(...c)
    assert.equal(x.code, 1, `${c.join(' ')} is taken over somebody nobody started`)
    assert.match(x.err, /head-b/)
    assert.match(x.err, /never started/)
    assert.doesNotMatch(x.err, /order from Rafiul/)
    assert.doesNotMatch(x.err, /head-a|staff-a/)
    assert.equal(fs.readFileSync(r.file, 'utf8'), before)
  }
  r.must('phase', 'stopped')
})

test('the first way out: the printed first command of the person themselves', () => {
  const r = make()
  r.start('head-a', 'staff-a')
  r.finishTask()
  const no = r.cli('done', '--msg', 'Closed.').err
  const [line, ...more] = printed(no, /army\.mjs status /)
  assert.equal(more.length, 0, no)
  assert.equal(sb.run(...words(line)).code, 0, line)
  assert.deepEqual(r.ids(), [])
  assert.equal(r.cli('done', '--msg', 'Closed.').code, 0)
})

test('the second way out: the printed log line keeps the reason, who gave it and when, on that row', () => {
  const r = make()
  r.start('head-a', 'staff-a')
  r.finishTask()
  const [line] = printed(r.cli('phase', 'done').err, /army\.mjs log /)
  const x = sb.run(...words(line))
  assert.equal(x.code, 0, `${line}\n${x.err}`)
  const row = r.army().agents.find(a => a.id === 'head-b')
  assert.equal(row.notStarting.reason, 'The work moved to another team')
  assert.equal(row.notStarting.by, 'boss')
  assert.ok(Math.abs(Date.now() - Date.parse(row.notStarting.at)) < 60000)
  assert.equal(row.lastBeat, null, 'a reason is not a sign of life')
  assert.deepEqual(r.ids(), [])
  const line2 = sb.events(r.id).at(-1)
  assert.match(line2.msg, /The work moved to another team/)
  assert.equal(line2.notStarting, 'head-b', 'the feed line does not say whom it is about')
  assert.equal(r.cli('done', '--msg', 'Closed.').code, 0)
})

test('the obligations list prints both ways out for each person, and other lists do not', () => {
  const r = make()
  const text = r.must('obligations')
  assert.equal(printed(text, /army\.mjs status /).length, 3)
  assert.equal(printed(text, /army\.mjs log .*--not-starting /).length, 3)
  assert.equal(printed(r.must('obligations', '--agent', 'staff-a'), /army\.mjs /).length, 0)
})

test('an agent above them may give the reason; words in the feed never count as one', () => {
  const r = make()
  r.must('log', '--agent', 'boss', '--msg', 'A change. Not starting staff-a or head-b after all, the work moved.')
  assert.equal(r.ids().length, 3)
  r.must('log', '--agent', 'head-a', '--not-starting', 'staff-a', '--msg', 'The piece is no longer needed')
  assert.deepEqual(r.ids(), ['head-a', 'head-b'])
  assert.equal(r.army().agents.find(a => a.id === 'staff-a').notStarting.by, 'head-a')
  r.edit(a => { a.agents.find(x => x.id === 'staff-a').notStarting = {} })
  assert.ok(r.ids().includes('staff-a'), 'an entry without a reason counts as a reason')
})

test('a reason from anybody else, for the wrong person or without words is refused and changes nothing', () => {
  const r = make()
  r.start('head-a')
  const before = fs.readFileSync(r.file, 'utf8'), feed = sb.events(r.id).length
  const why = ['--msg', 'The piece is no longer needed']
  for (const c of [
    ['--agent', 'head-b', '--not-starting', 'staff-a', ...why],     // a head of somebody else
    ['--agent', 'staff-a', '--not-starting', 'staff-a', ...why],    // the person themselves
    ['--agent', 'staff-a', '--not-starting', 'head-b', ...why],     // from below
    ['--agent', 'rafiul', '--not-starting', 'staff-a', ...why],
    ['--agent', 'commander', '--not-starting', 'staff-a', ...why],  // this run's commander is called boss
    ['--not-starting', 'staff-a', ...why],                          // nobody
    ['--agent', '--not-starting', 'staff-a', ...why],
    ['--agent', 'boss', '--not-starting', 'nobody-here', ...why],
    ['--agent', 'boss', '--not-starting', ...why],
    ['--agent', 'boss', '--not-starting', 'head-a', ...why],        // has started
    ['--agent', 'boss', '--not-starting', 'boss', ...why],
    ['--agent', 'boss', '--not-starting', 'staff-a', '--msg', '  '],
    ['--agent', 'boss', '--not-starting', 'staff-a', '--msg'],
    ['--agent', 'boss', '--not-starting', 'staff-a'],
  ]) {
    const x = r.cli('log', ...c)
    assert.equal(x.code, 1, `taken: log ${c.join(' ')}`)
    assert.doesNotMatch(x.err, /at .*army\.mjs:\d+/, 'a crash, not a refusal')
    assert.equal(fs.readFileSync(r.file, 'utf8'), before)
  }
  assert.equal(sb.events(r.id).length, feed)
})

test('a run with no commander on it: the printed line still works', () => {
  const r = make({ agents: [person('head-a', 'tech-head', null), person('staff-a', 'staff', 'head-a')] })
  r.start('staff-a')
  r.finishTask()
  assert.equal(r.owed()[0].owedBy, 'commander')
  const [line] = printed(r.cli('done', '--msg', 'Closed.').err, /army\.mjs log /)
  assert.equal(sb.run(...words(line)).code, 0, line)
  assert.equal(r.cli('done', '--msg', 'Closed.').code, 0)
})

test('--leave-open still closes, and records who was never started', () => {
  const r = make()
  r.start('head-a', 'staff-a')
  r.finishTask()
  r.must('done', '--msg', 'Closed.', '--leave-open', 'The client stopped the work')
  assert.deepEqual(r.army().closing.leftOpen.owed.map(o => [o.kind, o.id, o.owedBy]), [['start', 'head-b', 'boss']])
})

test('every kind of entry has its own words in the list', () => {
  const at = new Date().toISOString()
  const army = { phase: 'running', runningAt: at, updatedAt: at, tasks: [], agents: [{ id: 'boss', role: 'commander', lastBeat: at }, { id: 'x-1', role: 'staff', name: 'X', state: 'idle', hiredAt: at }] }
  const [o] = guards.obligations({ army, messages: [], approvals: [] })
  assert.match(guards.obligationLine(o), /^start +x-1 +hired and never started, open .*owed by boss \(alive/)
  assert.equal(o.at, at)
  // The wait counts from the hire, or from the start of the run when they were hired before it.
  const now = Date.parse('2026-12-31T10:00:00Z')
  const age = (hiredAt, runningAt) => guards.obligations({ army: { ...army, runningAt, agents: [army.agents[0], { ...army.agents[1], hiredAt }] }, messages: [], approvals: [] }, now)[0].ageMinutes
  assert.equal(age('2026-12-31T09:50:00Z', '2026-12-31T09:00:00Z'), 10)
  assert.equal(age('2026-12-31T08:00:00Z', '2026-12-31T09:00:00Z'), 60)
})

test('two reasons given at the same moment are both kept', async () => {
  const r = make()
  const { spawn } = await import('node:child_process')
  const one = (who) => new Promise(ok => spawn(process.execPath, [sb.cli, 'log', '--run', r.id, '--agent', 'boss', '--not-starting', who, '--msg', 'No longer needed here']).on('exit', ok))
  assert.deepEqual(await Promise.all(['head-a', 'head-b', 'staff-a'].map(one)), [0, 0, 0])
  assert.equal(r.army().agents.filter(a => a.notStarting?.reason === 'No longer needed here').length, 3)
})

// The refusal names one step. While somebody has not been started, every other command stays open.
const everyone = (me) => [
  ['status', '--agent', me, '--state', 'working', '--task', 'The first piece'],
  ['gate'], ['inbox', '--agent', me], ['state'], ['obligations'], ['resume', '--agent', me], ['cycle'], ['prompt:show'],
  ['log', '--agent', me, '--msg', 'Half way'],
  ['checkpoint', '--agent', me, '--done', 'the first piece', '--next', 'the second'],
  ['ask', '--agent', me, '--question', 'May I finish the third build first?'],
  ['msg', '--from', me, '--to', me === 'head-a' ? 'boss' : 'head-a', '--question', 'Which build does he mean?'],
  ['status', '--agent', me, '--state', 'waiting', '--on', 'pause'],
  ['status', '--agent', me, '--state', 'verifying'],
  ['report', '--agent', me, '--summary', 'The first piece works.', '--evidence', '3 pass', '--used', 'test-driven-development=the test came first'],
]
const byRole = {
  staff: ['staff-a', [['task', '--id', 't1', '--state', 'review'], ['status', '--agent', 'staff-a', '--state', 'done']]],
  head: ['head-a', [
    ['verdict', '--agent', 'staff-b', '--by', 'head-a', '--verdict', 'accepted', '--evidence', 'the head ran it: 3 pass'],
    ['meeting', '--called-by', 'head-a', '--about', 'The third build', '--with', 'staff-b'],
    ['status', '--agent', 'head-a', '--state', 'done'],
  ]],
  commander: ['boss', [
    ['task', '--id', 't3', '--title', 'The third piece', '--owner', 'staff-b'],
    ['hire', '--id', 'staff-c', '--name', 'C', '--role', 'staff', '--department', 'engineering', '--designation', 'software-developer', '--reports-to', 'head-a', '--over-ceiling'],
    ['model', '--agent', 'staff-b', '--to', 'opus'], ['control', '--paused', 'true'], ['ceiling', '--set', 'read-only'],
    ['phase', 'verify'], ['phase', 'report'], ['phase', 'stopped'],
  ]],
}
for (const [role, [me, own]] of Object.entries(byRole)) {
  test(`while somebody was never started, a ${role} can still use each of these`, () => {
    const r = make({ agents: [...team(), person('staff-b', 'staff', 'head-a')] })
    r.must('report', '--agent', 'staff-b', '--summary', 'The other piece works.', '--evidence', '3 pass')
    assert.ok(r.ids().includes('head-b'))
    for (const c of [...everyone(me), ...own]) {
      const x = r.cli(...c)
      assert.equal(x.code, 0, `${c.join(' ')} is refused:\n${x.err}`)
    }
    assert.ok(r.ids().includes('head-b'))
  })
}
