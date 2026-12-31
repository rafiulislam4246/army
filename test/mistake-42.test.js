// docs/MISTAKES.md row 42. A second report wiped out an open report about different work, and
// the round count came with it. The third send-back of one task must still reach Rafiul.
//
// Run: node --test test/mistake-42.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'
import { selfVerifyRefusal } from '../bin/supervisor-lib.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())

function run(tasks = ['t1', 't2', 't3'], roster = undefined) {
  const id = sb.newRun({ agents: roster })
  const ok = (...argv) => { const r = sb.run(...argv); assert.equal(r.code, 0, `${argv.join(' ')}\n${r.err}`); return r }
  for (const t of tasks) ok('task', '--run', id, '--id', t, '--title', `Task ${t}`, '--owner', 'staff-a', '--state', 'doing')
  const reports = () => sb.readRun(id, 'army.json').agents.find(a => a.id === 'staff-a').reports
  return {
    id, ok, reports,
    rep: (rid) => reports().find(r => r.id === rid),
    file: (task) => ok('report', '--run', id, '--agent', 'staff-a', '--summary', 'The work is ready.', ...(task ? ['--task', task] : [])).out.trim(),
    back: (rid, ...more) => ok('verdict', '--run', id, '--agent', 'staff-a', '--report', rid, '--verdict', 'changes-requested', '--by', 'th-test', '--reason', `Still wrong in ${rid}.`, ...more),
    accept: (rid, ...more) => ok('verdict', '--run', id, '--agent', 'staff-a', '--report', rid, '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'head rerun: 5 pass', ...more),
    escalations: () => sb.readRun(id, 'approvals.json').items.filter(x => x.kind === 'escalation'),
  }
}

test('a second version of the same work replaces the first, as before', () => {
  const r = run()
  const [a, b] = [r.file('t1'), r.file('t1')]
  assert.equal(r.rep(a).verdict, 'superseded')
  assert.equal(r.rep(a).supersededBy, b)
  assert.equal(r.rep(b).verdict, 'submitted')
})

test('a report on other work leaves the open one with the head, and starts at round 0', () => {
  const r = run()
  r.back(r.file('t1')); r.back(r.file('t1'))
  const [a, b] = [r.file('t1'), r.file('t2')]
  assert.equal(r.rep(a).verdict, 'submitted')
  assert.deepEqual([r.rep(a).round, r.rep(b).round], [2, 0])
  const tag = sb.readRun(r.id, 'army.json').handoffs.at(-1).tag
  assert.equal(tag, 'READY_FOR_REVIEW')
  // Both can be ruled on, in either order.
  r.accept(b); r.accept(a)
})

test('a report that covers part of an open one leaves the rest of it open', () => {
  const r = run()
  r.back(r.file('t1'))
  const both = r.file('t1,t2')
  assert.equal(r.rep(both).round, 1)
  const one = r.file('t1')
  assert.equal(r.rep(both).verdict, 'submitted')
  assert.deepEqual(r.rep(both).tasks, ['t2'])
  assert.deepEqual(r.rep(both).moved, [{ tasks: ['t1'], to: one }])
  assert.deepEqual([r.rep(both).round, r.rep(one).round], [0, 1])
  // And one that covers both open reports replaces both.
  const all = r.file('t1,t2')
  assert.deepEqual([r.rep(both).supersededBy, r.rep(one).supersededBy], [all, all])
})

test('a report without --task replaces the latest open one, as before, and says so', () => {
  const r = run()
  const a = r.file('t1')
  const out = r.ok('report', '--run', r.id, '--agent', 'staff-a', '--summary', 'The work is ready.')
  assert.match(out.err, new RegExp(`replaced your open report ${a} on t1, because this one names no task.*--task t1`))
  assert.equal(r.rep(a).verdict, 'superseded')
  // The other way round too: the agent files again and names the task this time.
  const b = r.ok('report', '--run', r.id, '--agent', 'staff-a', '--summary', 'The work is ready.', '--task', 't1')
  assert.match(b.err, /replaced your open report \S+, which names no task/)
  assert.equal(r.rep(out.out.trim()).verdict, 'superseded')
  // Two versions that both name the task need no note.
  assert.equal(r.ok('report', '--run', r.id, '--agent', 'staff-a', '--summary', 'The work is ready.', '--task', 't1').err, '')
})

test('a named report leaves one without --task open when it cannot be about the same work', () => {
  const r = run(['t1'])
  const a = r.file()
  r.ok('task', '--run', r.id, '--id', 't2', '--title', 'Task t2', '--owner', 'staff-a')
  r.file('t2')
  assert.equal(r.rep(a).verdict, 'submitted')
})

test('a verdict that could mean two open reports is refused, and names them', () => {
  const r = run()
  const [a, b] = [r.file('t1'), r.file('t2')]
  const v = ['verdict', '--run', r.id, '--agent', 'staff-a', '--verdict', 'accepted', '--by', 'th-test', '--evidence', 'head rerun: 5 pass']
  const no = sb.run(...v)
  assert.equal(no.code, 1)
  for (const x of [a, b, 't1', 't2', '--report <reportId>']) assert.ok(no.err.includes(x), no.err)
  assert.deepEqual(r.reports().map(x => x.verdict), ['submitted', 'submitted'])
  r.accept(b)
  // One left: no --report needed.
  r.ok(...v)
  assert.equal(r.rep(a).verdict, 'accepted')
})

test('an accepted task starts again at round 0', () => {
  const r = run()
  r.back(r.file('t1')); r.back(r.file('t1')); r.accept(r.file('t1'))
  assert.equal(r.rep(r.file('t1')).round, 0)
})

// Each line is the path of t1. "x" sends back, "ok" accepts, "open" leaves it unruled.
for (const [name, steps] of [
  ['nothing in between', [['t1', 'x'], ['t1', 'x'], ['t1', 'x']]],
  ['filed twice each time', [['t1', 'open'], ['t1', 'x'], ['t1', 'open'], ['t1', 'x'], ['t1', 'open'], ['t1', 'x']]],
  ['other work open in between', [['t1', 'x'], ['t2', 'open'], ['t1', 'x'], ['t3', 'open'], ['t1', 'x']]],
  ['other work accepted in between', [['t1', 'x'], ['t2', 'ok'], ['t1', 'x'], ['t3', 'ok'], ['t1', 'x']]],
  ['one report carries several tasks', [['t1,t2', 'x'], ['t1', 'x'], ['t3,t1', 'x']]],
  ['the other half is accepted', [['t1,t2', 'x'], ['t2', 'ok'], ['t1', 'x'], ['t1', 'x']]],
  ['no task named at all', [[null, 'x'], [null, 'x'], [null, 'x']]],
  ['no task named the first time', [[null, 'x'], ['t1', 'x'], ['t1', 'x']]],
  ['no task named the last time', [['t1', 'x'], ['t1', 'x'], [null, 'x']]],
  ['no task named in the middle, other work accepted', [['t1', 'x'], ['t2', 'ok'], [null, 'x'], ['t3', 'ok'], ['t1', 'x']]],
  ['no task named the last time, after other work was accepted', [['t1', 'x'], ['t1', 'x'], ['t2', 'ok'], [null, 'x']]],
  ['other work sent back in between', [['t1', 'x'], ['t1', 'x'], ['t2', 'x'], ['t1', 'x']]],
  ['no task named and accepted in between', [['t1', 'x'], ['t1', 'x'], [null, 'ok'], ['t1', 'x']]],
]) {
  test(`the third send-back reaches Rafiul: ${name}`, () => {
    const r = run()
    const mine = []
    steps.forEach(([task, what], i) => {
      assert.equal(r.escalations().length, 0, `escalated before step ${i + 1}`)
      const id = r.file(task)
      if (what === 'x') { r.back(id); if (task !== 't2') mine.push(id) }
      if (what === 'ok') r.accept(id)
    })
    const e = r.escalations()
    assert.equal(e.length, 1, 'three send-backs and Rafiul was not asked')
    assert.equal(e[0].round, 3)
    assert.deepEqual(e[0].detail.match(/rep-[\w-]+/g), mine, 'he does not see the three reasons of this work')
    const again = sb.run('report', '--run', r.id, '--agent', 'staff-a', '--task', 't1', '--summary', 'The work is ready.')
    assert.equal(again.code, 1)
  })
}

test('send-backs of three different tasks do not add up', () => {
  const r = run()
  for (const t of ['t1', 't2', 't3']) r.back(r.file(t))
  assert.equal(r.escalations().length, 0)
  assert.deepEqual(r.reports().map(x => x.round), [1, 1, 1])
})

test('cycle times the rework to the next report on that work, not to other work', () => {
  const r = run()
  r.back(r.file('t1')); r.file('t2')
  assert.match(sb.run('cycle', '--run', r.id).out, /1 still out/)
  r.file('t1')
  assert.doesNotMatch(sb.run('cycle', '--run', r.id).out, /still out/)
})

// From the ruling on s-repeat-1 (31 Dec): six ways to break the count that no test noticed.
// Edits the record itself, for what an older CLI wrote and for Rafiul's answers.
const edit = (r, file, fn) => {
  const f = path.join(sb.root, 'runs', r.id, file), d = JSON.parse(fs.readFileSync(f, 'utf8'))
  fn(d); fs.writeFileSync(f, JSON.stringify(d))
}
const makeOld = (r, which = () => true) => edit(r, 'army.json', d => { for (const x of d.agents.find(a => a.id === 'staff-a').reports.filter(which)) { delete x.tasks; delete x.about; delete x.ruledTasks } })

test('old records: send-backs that name no task and carry no `about` count for a later named report', () => {
  const r = run()
  r.back(r.file('t1')); r.back(r.file('t1'))
  makeOld(r)
  const c = r.file('t1')
  assert.equal(r.rep(c).round, 2)
  r.back(c)
  assert.equal(r.escalations().length, 1)
})

test('old records: an acceptance that names no task ends the count', () => {
  const r = run()
  r.back(r.file('t1')); r.back(r.file('t1')); r.accept(r.file('t1'))
  makeOld(r, x => x.verdict === 'accepted')
  assert.equal(r.rep(r.file('t1')).round, 0)
})

test('a report that names no task, accepted with verdict --task t1, ends the count of t1 only', () => {
  const r = run()
  r.back(r.file('t1')); r.back(r.file('t1')); r.back(r.file('t2'))
  r.accept(r.file(), '--task', 't1')
  const next = r.rep(r.file())
  assert.ok(!next.about.includes('t1') && next.about.includes('t2'), 't1 was accepted by name, so a report that names nothing is not about it')
  assert.equal(r.rep(r.file('t1')).round, 0)
  assert.equal(r.rep(r.file('t2')).round, 1)
})

test('two reports that name no task: when the head says which work it accepted, the other keeps its count', () => {
  const r = run(['t1', 't2'])
  r.back(r.file()); r.back(r.file())
  r.accept(r.file(), '--task', 't2')
  const c = r.file('t1')
  assert.equal(r.rep(c).round, 2)
  r.back(c)
  assert.equal(r.escalations().length, 1)
  // Not said: the count ends, as it always did, or honest work would add up for ever.
  const s = run(['t1', 't2'])
  s.back(s.file()); s.back(s.file()); s.accept(s.file())
  assert.equal(s.rep(s.file()).round, 0)
})

test('a fourth send-back, after Rafiul allowed another round, asks him again', () => {
  const r = run()
  for (let i = 0; i < 3; i++) r.back(r.file('t1'))
  edit(r, 'approvals.json', d => Object.assign(d.items.find(x => x.kind === 'escalation'), { state: 'answered', answer: 'Allow another round', answeredBy: 'rafiul', answeredAt: new Date().toISOString() }))
  r.back(r.file('t1'))
  assert.deepEqual(r.escalations().map(x => [x.round, x.state]), [[3, 'answered'], [4, 'open']])
})

test('send-backs by another head are not added', () => {
  const head = (id) => ({ id, name: id, role: 'tech-head', title: id, model: 'opus', reportsTo: null, designation: 'architect', skills: ['x'] })
  const r = run(['t1'], [head('th-test'), head('th-b'), { id: 'staff-a', name: 'A', role: 'staff', title: 'A', model: 'opus', reportsTo: 'th-test', designation: 'software-developer', skills: ['x'] }])
  r.back(r.file('t1')); r.back(r.file('t1'))
  const id = r.ok('report', '--run', r.id, '--agent', 'staff-a', '--to', 'th-b', '--task', 't1', '--summary', 'The work is ready.').out.trim()
  assert.equal(r.rep(id).round, 0)
  r.ok('verdict', '--run', r.id, '--agent', 'staff-a', '--report', id, '--by', 'th-b', '--verdict', 'changes-requested', '--reason', 'Still wrong.')
  assert.equal(r.escalations().length, 0)
  assert.equal(r.rep(r.file('t1')).round, 2, 'the first head still has its own count')
})

test('the supervisor may not rule on the fix to its own proposal, also when another report was filed after it', () => {
  const r = run()
  fs.mkdirSync(path.join(sb.root, 'docs', 'proposals'), { recursive: true })
  fs.writeFileSync(path.join(sb.root, 'docs', 'proposals', '2026-12-31-1.md'), 'x')
  const a = r.ok('report', '--run', r.id, '--agent', 'staff-a', '--task', 't1', '--summary', 'The fix works. Proposal 2026-12-31-1.').out.trim()
  const b = r.file('t2')
  const why = (more = {}) => selfVerifyRefusal(sb.root, r.id, 'verdict', { by: 'supervisor', agent: 'staff-a', ...more })
  assert.equal(why({ report: b }), null, 'the other report is not about a proposal')
  assert.match(why({ report: a }), /2026-12-31-1/)
  assert.match(why(), /2026-12-31-1/)
  assert.equal(why({ by: 'th-test' }), null)
})
