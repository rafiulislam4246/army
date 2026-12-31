// r3-staffing (staff-staffing), on qa-r3 rep-my88k1c3-0mta, qa/ATTACKS.md P3-P6.
// `plan --file` took a dangling reportsTo, a cycle, a self-report and a duplicate id.
// bin/plan-validate.mjs is the one check; the plan command calls it, and /staffing's
// save runs that same command. One test per refusal, each through the real CLI, each
// proving nothing was written (army.json unchanged).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'
import { planRefusals, phaseRefusal } from '../bin/plan-validate.mjs'

const good = () => [
  { id: 'commander', name: 'Commander', role: 'commander', department: 'executive', designation: 'chief-of-staff', model: 'opus', reportsTo: null },
  { id: 'th-a', name: 'Head', role: 'tech-head', designation: 'architect', model: 'opus', reportsTo: 'commander', skills: ['test-driven-development'] },
  { id: 'staff-a', name: 'A', role: 'staff', designation: 'software-developer', model: 'sonnet', reportsTo: 'th-a' },
  { id: 'staff-b', name: 'B', role: 'staff', designation: 'software-developer', model: 'sonnet', reportsTo: 'th-a' },
]

function refusedByCli(name, mutate, re) {
  test(`plan --file refuses ${name}, and writes nothing`, () => {
    const sb = sandbox()
    try {
      const runId = sb.newRun()
      const before = fs.readFileSync(path.join(sb.root, 'runs', runId, 'army.json'), 'utf8')
      const agents = good().map(a => ({ department: 'engineering', ...a }))
      mutate(agents)
      const file = path.join(sb.root, 'bad-plan.json')
      fs.writeFileSync(file, JSON.stringify({ agents }))
      const r = sb.run('plan', '--run', runId, '--file', file)
      assert.equal(r.code, 1, `CLI took it: ${r.out}${r.err}`)
      assert.match(r.err, re)
      assert.equal(fs.readFileSync(path.join(sb.root, 'runs', runId, 'army.json'), 'utf8'), before, 'army.json changed')
    } finally {
      sb.cleanup()
    }
  })
}

refusedByCli('a dangling reportsTo', a => { a[2].reportsTo = 'nobody' }, /staff-a" reports to "nobody", which is not in the plan/)
refusedByCli('a reporting cycle', a => { a[1].reportsTo = 'staff-a'; a[2].reportsTo = 'th-a' }, /reporting cycle: (th-a -> staff-a -> th-a|staff-a -> th-a -> staff-a)/)
refusedByCli('an agent reporting to itself', a => { a[3].reportsTo = 'staff-b' }, /staff-b" reports to itself/)
refusedByCli('a duplicate id', a => { a[3].id = 'staff-a' }, /agent id "staff-a" appears twice/)
refusedByCli('an unknown role', a => { a[2].role = 'tech_head' }, /role "tech_head" is not one of/)
refusedByCli('an unknown model', a => { a[2].model = 'gpt-4' }, /model "gpt-4" is not one of/)

test('a well-formed plan still loads', () => {
  const sb = sandbox()
  try {
    const runId = sb.newRun()
    const file = path.join(sb.root, 'ok-plan.json')
    fs.writeFileSync(file, JSON.stringify({ agents: good().map(a => ({ department: 'engineering', ...a })) }))
    const r = sb.run('plan', '--run', runId, '--file', file)
    assert.equal(r.code, 0, r.err)
    assert.equal(sb.readRun(runId, 'army.json').agents.length, 4)
  } finally {
    sb.cleanup()
  }
})

test('planRefusals, the module itself: one sentence per refusal, none for a good roster', () => {
  assert.deepEqual(planRefusals(good()), [])
  const g = good(); g[2].reportsTo = 'ghost'; g[3].reportsTo = 'staff-b'
  const r = planRefusals(g)
  assert.ok(r.some(x => /reports to "ghost"/.test(x)))
  assert.ok(r.some(x => /staff-b" reports to itself/.test(x)))
  const c = good(); c[0].reportsTo = 'staff-a'
  assert.deepEqual(planRefusals(c).filter(x => /cycle/.test(x)).length, 1, 'one cycle reported once')
  const d = good(); d.push({ ...d[3] })
  assert.ok(planRefusals(d).some(x => /appears twice/.test(x)))
  const m = good(); m[1].role = 'boss'; m[1].model = 'gpt'
  assert.equal(planRefusals(m).filter(x => /is not one of/.test(x)).length, 2)
})

// qa-r3 P7, P7a, P7b: plan --file on a live run wiped every agent's state (P7), a
// tasks-only plan still wiped every task (P7a), and phase names off a deny-list
// ("wave-2", "report", "Running") got past it (P7b). Now an allow-list, for agents
// and tasks alike.
function attempt(phase, body) {
  const sb = sandbox()
  try {
    const runId = sb.newRun()
    // r5 (qa-r5 P7): `phase` now refuses a made-up name, so an off-list phase ("wave-2",
    // "Running") is written straight to army.json, the way an older record carries one.
    const REAL = ['intake', 'recon', 'design', 'awaiting-go', 'running', 'verify', 'report', 'done', 'stopped']
    // row 24: a run is closed with `done --msg`, never with `phase done`.
    if (phase === 'done') assert.equal(sb.run('done', '--run', runId, '--msg', 'Closed.', '--leave-open', 'test').code, 0)
    else if (phase !== null && REAL.includes(phase)) assert.equal(sb.run('phase', phase, '--run', runId).code, 0)
    else if (phase !== null) {
      const f = path.join(sb.root, 'runs', runId, 'army.json')
      fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), phase }, null, 2))
    }
    const before = fs.readFileSync(path.join(sb.root, 'runs', runId, 'army.json'), 'utf8')
    const file = path.join(sb.root, 'p.json')
    fs.writeFileSync(file, JSON.stringify(body))
    const r = sb.run('plan', '--run', runId, '--file', file)
    const after = fs.readFileSync(path.join(sb.root, 'runs', runId, 'army.json'), 'utf8')
    return { r, before, after, army: JSON.parse(after) }
  } finally { sb.cleanup() }
}
const roster = () => ({ agents: good().map(a => ({ department: 'engineering', ...a })) })
const tasksOnly = () => ({ tasks: [{ id: 't-new', title: 'replaces every task', owner: 'staff-a', state: 'todo' }] })

for (const [phase, body, what] of [
  ['running', tasksOnly(), 'a tasks-only plan'],
  ['running', roster(), 'a roster plan'],
  ['verify', roster(), 'a roster plan'],
  ['wave-2', roster(), 'a roster plan'],
  ['report', roster(), 'a roster plan'],
  ['Running', roster(), 'a roster plan'],
  ['done', roster(), 'a roster plan'],
  ['stopped', roster(), 'a roster plan'],
  ['wave-2', tasksOnly(), 'a tasks-only plan'],
]) {
  test(`plan --file refuses ${what} on a run in phase ${phase}, points to hire and task, and writes nothing`, () => {
    const { r, before, after } = attempt(phase, body)
    assert.equal(r.code, 1, `CLI took it: ${r.out}`)
    assert.match(r.err, new RegExp(`phase "${phase}".*army hire.*army task`))
    assert.equal(after, before, 'army.json changed')
  })
}

for (const phase of ['intake', 'recon', 'design', 'awaiting-go']) {
  test(`plan --file still loads a roster and tasks on a run in phase ${phase}`, () => {
    const { r, army } = attempt(phase, { ...roster(), ...tasksOnly() })
    assert.equal(r.code, 0, r.err)
    assert.equal(army.agents.length, 4)
    assert.deepEqual(army.tasks.map(t => t.id), ['t-new'])
  })
}

test('only the objective may change on a live run', () => {
  const sb = sandbox()
  try {
    const runId = sb.newRun()
    assert.equal(sb.run('phase', 'running', '--run', runId).code, 0)
    const ids = () => sb.readRun(runId, 'army.json').agents.map(x => x.id).filter(id => id !== 'supervisor').sort()
    const agentsBefore = ids()   // going live starts the supervisor loop, which hires 'supervisor' in its own time
    const file = path.join(sb.root, 'o.json')
    fs.writeFileSync(file, JSON.stringify({ objective: 'sharper objective' }))
    assert.equal(sb.run('plan', '--run', runId, '--file', file).code, 0)
    assert.equal(sb.run('plan', '--run', runId, '--objective', 'flag objective').code, 0)
    const army = sb.readRun(runId, 'army.json')
    assert.equal(army.objective, 'flag objective')
    assert.deepEqual(army.agents.map(x => x.id).filter(id => id !== 'supervisor').sort(), agentsBefore, 'the roster was touched')
  } finally { sb.cleanup() }
})

test('phaseRefusal: allow-list only; no phase yet may load', () => {
  for (const ok of [undefined, null, '', 'intake', 'recon', 'design', 'awaiting-go']) assert.equal(phaseRefusal(ok), null, String(ok))
  for (const bad of ['running', 'verify', 'report', 'done', 'stopped', 'wave-2', 'Running', 'INTAKE', ' intake', 'anything']) {
    assert.match(phaseRefusal(bad) || '', /army hire.*army task/, bad)
  }
})

// qa-r3 recheck 06:54: the phase word can lie. This run sat at "awaiting-go" from
// 05:05 to 05:53 with its agents working, and plan --file would have wiped it. Live
// work is read off the agents and tasks themselves (bin/plan-validate.mjs liveWork).
import { liveWork, liveWorkRefusal } from '../bin/plan-validate.mjs'

function liveRun(sb, { working = false, doing = false, phase = 'running' } = {}) {
  const runId = sb.newRun()
  assert.equal(sb.run('phase', phase, '--run', runId).code, 0)
  if (working) assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'working', '--task', 'Building the thing that the plan would wipe.', '--eta', '10').code, 0)
  if (doing) assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', 'doing').code, 0)
  return runId
}
function planOn(sb, runId, body) {
  const before = fs.readFileSync(path.join(sb.root, 'runs', runId, 'army.json'), 'utf8')
  const file = path.join(sb.root, `p-${Math.random().toString(36).slice(2)}.json`)
  fs.writeFileSync(file, JSON.stringify(body))
  const r = sb.run('plan', '--run', runId, '--file', file)
  return { r, same: fs.readFileSync(path.join(sb.root, 'runs', runId, 'army.json'), 'utf8') === before }
}

for (const [label, body] of [['a tasks-only plan', tasksOnly()], ['a roster plan', roster()]]) {
  test(`${label} on an awaiting-go run with a working agent is refused, names the agent, writes nothing`, () => {
    const sb = sandbox()
    try {
      const runId = liveRun(sb, { working: true, phase: 'awaiting-go' })
      const { r, same } = planOn(sb, runId, body)
      assert.equal(r.code, 1, `CLI took it: ${r.out}`)
      assert.match(r.err, /live work \(agents at work: staff-a \(working\).*army hire.*army task/)
      assert.ok(same, 'army.json changed')
    } finally { sb.cleanup() }
  })
  test(`${label} on an awaiting-go run with a task in doing is refused, names the task, writes nothing`, () => {
    const sb = sandbox()
    try {
      const runId = liveRun(sb, { doing: true, phase: 'awaiting-go' })
      const { r, same } = planOn(sb, runId, body)
      assert.equal(r.code, 1, `CLI took it: ${r.out}`)
      assert.match(r.err, /(open tasks|tasks worked on): t1 \(doing\).*army hire.*army task/)
      assert.ok(same, 'army.json changed')
    } finally { sb.cleanup() }
  })
}

test('phase running -> awaiting-go is refused while an agent is working, and allowed once every agent is done or idle', () => {
  const sb = sandbox()
  try {
    const runId = liveRun(sb, { working: true })
    const r = sb.run('phase', 'awaiting-go', '--run', runId)
    assert.equal(r.code, 1, `phase moved back: ${r.out}`)
    assert.match(r.err, /phase awaiting-go refused[\s\S]*staff-a \(working\).*army hire.*army task/)
    assert.equal(sb.readRun(runId, 'army.json').phase, 'running')
    // Forward moves are never blocked by live work.
    assert.equal(sb.run('phase', 'verify', '--run', runId).code, 0)
    assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'done', '--task', 'Finished the thing.').code, 0)
    const ok = sb.run('phase', 'awaiting-go', '--run', runId)
    assert.equal(ok.code, 0, ok.err)
    assert.equal(sb.readRun(runId, 'army.json').phase, 'awaiting-go')
    const { r: p } = planOn(sb, runId, roster())
    assert.equal(p.code, 0, `plan refused on a run with no live work: ${p.err}`)
  } finally { sb.cleanup() }
})

test('phase back to design is refused while a task is in review', () => {
  const sb = sandbox()
  try {
    const runId = liveRun(sb)
    assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', 'review').code, 0)
    const r = sb.run('phase', 'design', '--run', runId)
    assert.equal(r.code, 1)
    assert.match(r.err, /open tasks: t1 \(review\)/)
  } finally { sb.cleanup() }
})

test('a fresh run still loads a roster and tasks', () => {
  const sb = sandbox()
  try {
    const r = sb.run('run:new', '--name', 'fresh', '--root', sb.root, '--mode', 'new')
    const runId = r.out.trim()
    const { r: p } = planOn(sb, runId, { ...roster(), ...tasksOnly() })
    assert.equal(p.code, 0, p.err)
    assert.equal(sb.readRun(runId, 'army.json').agents.length, 4)
  } finally { sb.cleanup() }
})

test('liveWork: working/verifying/waiting/blocked agents and doing/review tasks count; commander, supervisor, idle, done do not', () => {
  const army = {
    agents: [
      { id: 'commander', role: 'commander', state: 'working' }, { id: 'supervisor', role: 'staff', state: 'working' },
      { id: 'a', role: 'staff', state: 'idle' }, { id: 'b', role: 'staff', state: 'done' }, { id: 'c', role: 'staff', state: 'failed' },
    ],
    tasks: [{ id: 't1', state: 'todo' }, { id: 't2', state: 'done' }, { id: 't3', state: 'blocked' }],
  }
  assert.deepEqual(liveWork(army), { agents: [], tasks: [] })
  assert.equal(liveWorkRefusal(army), null)
  for (const st of ['working', 'verifying', 'waiting', 'blocked']) {
    assert.deepEqual(liveWork({ agents: [{ id: 'x', role: 'staff', state: st }] }).agents, [`x (${st})`])
  }
  for (const st of ['doing', 'review']) assert.deepEqual(liveWork({ tasks: [{ id: 'y', state: st }] }).tasks, [`y (${st})`])
})

// qa-r3 07:09: a FINISHED agent's unruled report, and done tasks with their evidence,
// were still erased by plan --file. Work on record (bin/plan-validate.mjs workOnRecord)
// refuses it, whoever is working right now.
import { workOnRecord } from '../bin/plan-validate.mjs'

test('a finished agent with an unruled report: plan --file is refused, names the report, writes nothing', () => {
  const sb = sandbox()
  try {
    const runId = sb.newRun()
    assert.equal(sb.run('phase', 'awaiting-go', '--run', runId).code, 0)
    const rep = sb.run('report', '--run', runId, '--agent', 'staff-a', '--summary', 'Finished the build and it passes.', '--evidence', 'npm test -> 3 pass')
    assert.equal(rep.code, 0, rep.err)
    assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-a', '--state', 'done', '--task', 'Finished the build.').code, 0)
    for (const body of [roster(), tasksOnly()]) {
      const { r, same } = planOn(sb, runId, body)
      assert.equal(r.code, 1, `CLI took it: ${r.out}`)
      assert.match(r.err, /work on record \(reports by staff-a \(1 report\).*army hire.*army task/)
      assert.ok(same, 'army.json changed')
    }
  } finally { sb.cleanup() }
})

test('a done task with evidence and everyone idle: plan --file is refused, names the task, writes nothing', () => {
  const sb = sandbox()
  try {
    const runId = sb.newRun()
    assert.equal(sb.run('phase', 'awaiting-go', '--run', runId).code, 0)
    assert.equal(sb.run('task', '--run', runId, '--id', 't1', '--state', 'done', '--evidence', 'node --test -> 5 pass').code, 0)
    const army = sb.readRun(runId, 'army.json')
    assert.ok(army.agents.every(a => !['working', 'verifying', 'waiting', 'blocked'].includes(a.state)), 'someone is mid-work')
    for (const body of [roster(), tasksOnly()]) {
      const { r, same } = planOn(sb, runId, body)
      assert.equal(r.code, 1, `CLI took it: ${r.out}`)
      assert.match(r.err, /tasks worked on: t1 \(done, evidence\).*army hire.*army task/)
      assert.ok(same, 'army.json changed')
    }
  } finally { sb.cleanup() }
})

test('a run with only todo tasks and no reports still loads a roster and tasks', () => {
  const sb = sandbox()
  try {
    const runId = sb.newRun()
    assert.equal(sb.run('phase', 'awaiting-go', '--run', runId).code, 0)
    assert.deepEqual(sb.readRun(runId, 'army.json').tasks.map(t => t.state), ['todo'])
    const { r } = planOn(sb, runId, { ...roster(), ...tasksOnly() })
    assert.equal(r.code, 0, r.err)
    assert.equal(sb.readRun(runId, 'army.json').agents.length, 4)
  } finally { sb.cleanup() }
})

test('workOnRecord: reports ruled or not, any non-todo task, any task with evidence', () => {
  assert.deepEqual(workOnRecord({ agents: [{ id: 'a', reports: [] }], tasks: [{ id: 't', state: 'todo' }] }), { agents: [], tasks: [] })
  assert.deepEqual(workOnRecord({ agents: [{ id: 'a', reports: [{ verdict: 'accepted' }] }] }).agents, ['a (1 report)'])
  assert.deepEqual(workOnRecord({ agents: [{ id: 'b', reports: [{}, {}] }] }).agents, ['b (2 reports)'])
  for (const st of ['doing', 'review', 'done', 'blocked']) assert.equal(workOnRecord({ tasks: [{ id: 't', state: st }] }).tasks.length, 1, st)
  assert.deepEqual(workOnRecord({ tasks: [{ id: 't', state: 'todo', evidence: 'x' }] }).tasks, ['t (todo, evidence)'])
})
