// T2 / audit B5 — `plan --file` refuses an agent with no designation.
//
// Measured on 30 Dec 2026 (docs/AUDIT-2026-12-30.md, B5): of 218 agents hired across
// every run, 21 carried a designation. Without one no role doc can resolve at all —
// roleDocsFor() reads roles/<designation>/ROLE.md — so an agent planned without one is
// given no expertise whatever, and 197 of 218 proved nobody supplies it voluntarily.
//
// The passing case comes first on purpose: a refusal that blocks legitimate work is
// worse than the bug it closes.
//
// The one exemption is `supervisor`, and it is read off the code, not guessed:
// bin/supervisor-lib.mjs ensureSupervisorAgent() hires it with
// `--role qa --department operations` and no --designation, because it is the loop
// process watching the run, not a model session (MISTAKES.md row 36). Anything else
// without one is refused.
//
// Run: node --test test/plan-designation.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

let sb
let realBefore
before(() => { realBefore = realTreeSnapshot(); sb = sandbox() })
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

// Every agent carries a designation from the catalogue, in its department.
const FULL = () => [
  { id: 'commander', name: 'Commander', role: 'commander', model: 'opus', reportsTo: null, department: 'executive', designation: 'chief-of-staff', skills: [] },
  { id: 'mgr', name: 'Mgr', role: 'manager', model: 'sonnet', reportsTo: 'commander', department: 'executive', designation: 'delivery-manager', skills: [] },
  { id: 'th-core', name: 'Head', role: 'tech-head', model: 'opus', reportsTo: 'mgr', department: 'engineering', designation: 'architect', skills: ['code-review-and-quality'] },
  { id: 'staff-a', name: 'Staff A', role: 'staff', model: 'sonnet', reportsTo: 'th-core', department: 'engineering', designation: 'software-developer', skills: [] },
  { id: 'qa-1', name: 'QA', role: 'qa', model: 'opus', reportsTo: 'mgr', department: 'engineering', designation: 'qa-analyst-and-tester', skills: ['doubt-driven-development'] },
]

// A fresh run with no roster yet, so a plan is judged on its own merits.
function emptyRun() {
  const r = sb.run('run:new', '--name', 'designation probe', '--root', sb.root, '--mode', 'existing')
  assert.equal(r.code, 0, r.err)
  return r.out.trim()
}

function planWith(runId, agents) {
  const file = path.join(sb.root, `p-${Math.random().toString(36).slice(2)}.json`)
  fs.writeFileSync(file, JSON.stringify({ agents }))
  const armyFile = path.join(sb.root, 'runs', runId, 'army.json')
  const before = fs.readFileSync(armyFile, 'utf8')
  const r = sb.run('plan', '--run', runId, '--file', file)
  return { r, unchanged: fs.readFileSync(armyFile, 'utf8') === before }
}

test('B5: a plan where every agent has a designation still loads', () => {
  const runId = emptyRun()
  const { r } = planWith(runId, FULL())
  assert.equal(r.code, 0, `a complete plan was refused: ${r.err}`)
  const army = sb.readRun(runId, 'army.json')
  assert.equal(army.agents.length, 5)
  assert.deepEqual(army.agents.map(a => a.designation),
    ['chief-of-staff', 'delivery-manager', 'architect', 'software-developer', 'qa-analyst-and-tester'])
})

test('B5: a plan with a designation-less staff agent is refused, names it, and writes nothing', () => {
  const runId = emptyRun()
  const agents = FULL()
  delete agents[3].designation
  const { r, unchanged } = planWith(runId, agents)
  assert.equal(r.code, 1, `the CLI took a designation-less agent: ${r.out}`)
  assert.match(r.err, /staff-a/, 'the refusal does not name the agent that lacks one')
  assert.match(r.err, /no designation/)
  assert.match(r.err, /expertise/i, 'the refusal does not say expertise cannot reach it')
  assert.ok(unchanged, 'army.json changed on a refused plan')
})

test('B5: the refusal names every agent that lacks one, not just the first', () => {
  const runId = emptyRun()
  const agents = FULL()
  delete agents[2].designation
  delete agents[3].designation
  delete agents[4].designation
  const { r, unchanged } = planWith(runId, agents)
  assert.equal(r.code, 1, r.out)
  for (const id of ['th-core', 'staff-a', 'qa-1']) assert.match(r.err, new RegExp(id), `missing ${id}`)
  assert.ok(unchanged, 'army.json changed on a refused plan')
})

test('B5: the supervisor is exempt — a plan carrying it with no designation still loads', () => {
  const runId = emptyRun()
  const agents = [...FULL(), { id: 'supervisor', name: 'Supervisor (watcher)', role: 'qa', model: 'opus', reportsTo: 'mgr', department: 'operations', skills: ['doubt-driven-development'] }]
  const { r } = planWith(runId, agents)
  assert.equal(r.code, 0, `the supervisor was refused for having no designation: ${r.err}`)
  const sup = sb.readRun(runId, 'army.json').agents.find(a => a.id === 'supervisor')
  assert.ok(sup, 'the supervisor is not in the roster')
  assert.equal(sup.designation, null)
})

test('B5: the exemption is the supervisor id alone, not its department, its role or a name like it', () => {
  const runId = emptyRun()
  const agents = [...FULL(), { id: 'supervisor-2', name: 'Supervisor (watcher)', role: 'qa', model: 'opus', reportsTo: 'mgr', department: 'operations', skills: ['doubt-driven-development'] }]
  const { r, unchanged } = planWith(runId, agents)
  assert.equal(r.code, 1, r.out)
  assert.match(r.err, /agent "supervisor-2" has no designation/)
  assert.ok(unchanged, 'army.json changed on a refused plan')
})

test('B5: the supervisor still hires itself, exactly as the loop does', () => {
  const runId = emptyRun()
  assert.equal(planWith(runId, FULL()).r.code, 0)
  // The same argv bin/supervisor-lib.mjs ensureSupervisorAgent() spawns.
  const was = process.env.ARMY_SUPERVISOR_SELF
  process.env.ARMY_SUPERVISOR_SELF = '1'
  try {
    const r = sb.run('hire', '--run', runId, '--id', 'supervisor', '--name', 'Supervisor (watcher)',
      '--role', 'qa', '--title', 'M15 supervisor: watches every run, proposes, never applies',
      '--department', 'operations', '--skills', 'doubt-driven-development,security-and-hardening',
      '--over-ceiling', '--reports-to', 'mgr')
    assert.equal(r.code, 0, `the supervisor could no longer hire itself: ${r.err}`)
  } finally {
    if (was === undefined) delete process.env.ARMY_SUPERVISOR_SELF
    else process.env.ARMY_SUPERVISOR_SELF = was
  }
  const sup = sb.readRun(runId, 'army.json').agents.find(a => a.id === 'supervisor')
  assert.ok(sup, 'the supervisor was not hired')
  assert.equal(sup.designation, null)
  assert.equal(sup.department, 'operations')
})

test('B5: `hire` is unchanged — a late joiner with no designation is still hired, with no role doc', () => {
  const runId = emptyRun()
  assert.equal(planWith(runId, FULL()).r.code, 0)
  const r = sb.run('hire', '--run', runId, '--id', 'staff-late', '--name', 'Late', '--role', 'staff',
    '--department', 'engineering', '--reports-to', 'th-core')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /no ROLE.md or TRAINING.md for this agent/)
})
