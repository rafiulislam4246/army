// r2-qafix-owner: two holes th-sys found rerunning r2-qafix-cost and r2-qafix-m6.
// Owner: staff-fixcost. Each test was run against the code before the fix and failed.
//
//   1. `task --owner ghost` was accepted: a task could be created, or handed over,
//      to an id that is not an agent of the run.
//   2. A hand-edited costs.json entry with by:"rafiul" (or any human name, any case),
//      or a by that is not an agent of the run, was counted on read.
//
// Run: node --test test/qafix-owner.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

let sb
let runId
let realBefore
before(() => {
  realBefore = realTreeSnapshot()
  sb = sandbox()
  runId = sb.newRun({
    agents: [
      { id: 'boss', name: 'Commander', role: 'commander', department: 'executive', designation: 'chief-of-staff', title: 'Commander', model: 'opus', reportsTo: null, skills: ['myarmy'] },
      { id: 'th-test', name: 'Test head', role: 'tech-head', designation: 'architect', title: 'Verifier', model: 'opus', reportsTo: 'boss', skills: ['code-review-and-quality'] },
      { id: 'staff-a', name: 'Staff A', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-test', skills: ['test-driven-development'] },
    ],
  })
})
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const tasks = () => sb.readRun(runId, 'army.json').tasks
const costFile = () => path.join(sb.root, 'runs', runId, 'costs.json')
const state = () => { const r = sb.run('state', '--run', runId); assert.equal(r.code, 0, r.err); return JSON.parse(r.out) }

// ---------------------------------------------------------------- 1. task owner

test('task create with --owner ghost is refused, naming ghost, and creates nothing', () => {
  const r = sb.run('task', '--run', runId, '--id', 'r2-ghost', '--title', 'a real title', '--owner', 'ghost', '--state', 'todo')
  assert.notEqual(r.code, 0, 'a task was created for an owner who is not in the run')
  assert.match(r.err, /ghost/)
  assert.match(r.err, /not an agent/)
  assert.ok(!tasks().some(x => x.id === 'r2-ghost'))
})

test('task --owner change to a non-agent is refused and the owner stays', () => {
  assert.equal(sb.run('task', '--run', runId, '--id', 'r2-real', '--title', 'real', '--owner', 'staff-a').code, 0)
  for (const who of ['ghost', 'rafiul', 'Rafiul']) {
    const r = sb.run('task', '--run', runId, '--id', 'r2-real', '--owner', who)
    assert.notEqual(r.code, 0, `owner changed to ${who}`)
    assert.match(r.err, new RegExp(who))
  }
  assert.equal(tasks().find(x => x.id === 'r2-real').owner, 'staff-a')
  // a real agent is still accepted
  assert.equal(sb.run('task', '--run', runId, '--id', 'r2-real', '--owner', 'th-test').code, 0)
  assert.equal(tasks().find(x => x.id === 'r2-real').owner, 'th-test')
})

// ---------------------------------------------------------------- 2. cost by on read

test('hand-edited cost entries by a human name (any case) or a non-agent are flagged and counted nowhere', () => {
  const store = { items: [
    { id: 'cost-ok', agent: 'staff-a', tokens: 7, usd: null, source: 's', by: 'staff-a' },
    { id: 'cost-cmd', agent: 'staff-a', tokens: 3, usd: null, source: 's', by: 'commander' },
    { id: 'cost-h1', agent: 'staff-a', tokens: 1000, usd: null, source: 's', by: 'rafiul' },
    { id: 'cost-h2', agent: 'staff-a', tokens: 1000, usd: null, source: 's', by: ' RAFIUL ' },
    { id: 'cost-h3', agent: 'staff-a', tokens: 1000, usd: 5, priceSource: 'p', source: 's', by: 'Owner' },
    { id: 'cost-g', agent: 'staff-a', tokens: 1000, usd: null, source: 's', by: 'ghost' },
  ] }
  fs.writeFileSync(costFile(), JSON.stringify(store))
  const c = state().cost
  const flagged = c.flagged.map(x => x.id).sort()
  assert.deepEqual(flagged, ['cost-g', 'cost-h1', 'cost-h2', 'cost-h3'])
  for (const f of c.flagged) assert.match(f.reason, /by/, `${f.id} reason does not name by: ${f.reason}`)
  assert.equal(c.agents['staff-a'].tokens.value, 10, 'a flagged entry reached the agent figure')
  assert.equal(c.total.tokens.value, 10, 'a flagged entry reached the total')
  assert.equal(c.total.usd.value, null, 'flagged dollars reached the total')
})
