// r2-qafix-cost: qa-r2's cost findings (qa/ATTACKS.md rows C1-C8) that test/qafix.test.js
// does not already pin, each written before the fix and watched failing.
// Owner: staff-fixcost (run 2026-12-28-army-command-center-complete-it).
//
//   C4   --by "commander" is allowed by name, as the brief says, even when the
//        commander's agent id is something else; every human name stays refused,
//        whatever its case
//   C6   void by the literal "commander"; a human name in any case is refused
//   C8c  bad entries read back are listed as `flagged`, each with its reason
//   C1/C3c  invented numbers are a documented limit: the help says so
//
// Run: node --test test/cost-qa.test.js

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
      { id: 'qa-x', name: 'QA', role: 'qa', designation: 'qa-analyst-and-tester', title: 'Breaker', model: 'opus', reportsTo: 'th-test', skills: ['code-review-and-quality'] },
    ],
  })
})
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const SRC = 'subagent usage reported by the commander: subagent_tokens=10'
const cost = (...a) => sb.run('cost', '--run', runId, ...a)
const costFile = () => path.join(sb.root, 'runs', runId, 'costs.json')
const state = () => { const r = sb.run('state', '--run', runId); assert.equal(r.code, 0, r.err); return JSON.parse(r.out) }

test('C4 qa exact: cost --agent staff-a --tokens 10 --source probe --by rafiul is refused, in any case', () => {
  for (const by of ['rafiul', 'RAFIUL', 'Rafiul', ' rAfIuL ', 'Human', 'OWNER', 'Ceo', 'ME']) {
    const r = cost('--agent', 'staff-a', '--tokens', '10', '--source', 'probe', '--by', by)
    assert.notEqual(r.code, 0, `--by ${JSON.stringify(by)} was accepted`)
    assert.match(r.err, /--by/)
  }
  const r = cost('--agent', 'staff-a', '--tokens', '10', '--source', 'probe', '--by', 'nobody-at-all')
  assert.notEqual(r.code, 0, '--by nobody-at-all was accepted')
  assert.match(r.err, /not an agent in this run/)
})

test('C4 --by commander is accepted by name even when the commander agent has another id', () => {
  const r = cost('--agent', 'staff-a', '--tokens', '10', '--source', SRC, '--by', 'commander')
  assert.equal(r.code, 0, r.err)
  const e = sb.readRun(runId, 'costs.json').items.find(x => x.id === r.out.trim())
  assert.equal(e.by, 'commander')
})

test('C6 qa exact: --void with no --by, and with --by rafiul in any case, is refused', () => {
  const id = cost('--agent', 'staff-a', '--tokens', '11', '--source', SRC, '--by', 'staff-a').out.trim()
  assert.match(id, /^cost-/)
  for (const extra of [[], ['--by', 'rafiul'], ['--by', 'RAFIUL'], ['--by', 'Owner']]) {
    const r = cost('--void', id, '--reason', 'hide it', ...extra)
    assert.notEqual(r.code, 0, `void with ${extra.join(' ') || 'no --by'} was accepted`)
  }
  // a sibling of the recorder (same head) is not the recorder, its head or the commander
  const sib = cost('--void', id, '--reason', 'hide it', '--by', 'qa-x')
  assert.notEqual(sib.code, 0)
  assert.match(sib.err, /only staff-a/)
})

test('C6 --void --by commander (by name) is allowed', () => {
  const id = cost('--agent', 'staff-a', '--tokens', '12', '--source', SRC, '--by', 'staff-a').out.trim()
  const r = cost('--void', id, '--reason', 'commander ruling', '--by', 'commander')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /void/)
})

test('C8c read side: bad entries are listed under flagged with a reason, and counted nowhere', () => {
  const store = sb.readRun(runId, 'costs.json')
  store.items.push(
    { id: 'cost-f-1', agent: 'staff-a', tokens: '500', usd: null, source: 's' },
    { id: 'cost-f-2', agent: 'staff-a', tokens: 2.5, usd: null, source: 's' },
    { id: 'cost-f-3', agent: 'staff-a', tokens: -100, usd: null, source: 's' },
    { id: 'cost-f-4', agent: 'staff-a', tokens: 1e13, usd: null, source: 's' },
  )
  fs.writeFileSync(costFile(), JSON.stringify(store))
  const c = state().cost
  assert.ok(Array.isArray(c.flagged), 'no flagged list in the cost block')
  assert.deepEqual(c.flagged.map(x => x.id).sort(), ['cost-f-1', 'cost-f-2', 'cost-f-3', 'cost-f-4'])
  for (const f of c.flagged) assert.ok(typeof f.reason === 'string' && f.reason.length > 5, `${f.id} has no reason`)
  assert.ok(c.total.tokens.value >= 0, 'a negative figure reached the total')
  assert.ok(c.total.tokens.value < 1e12, 'a flagged huge figure reached the total')
})

test('C8a/C8b unreadable block has flagged too, so a reader never meets undefined', () => {
  const keep = fs.readFileSync(costFile(), 'utf8')
  try {
    fs.writeFileSync(costFile(), '{"items":[')
    const c = state().cost
    assert.equal(c.unreadable, true)
    assert.deepEqual(c.flagged, [])
  } finally { fs.writeFileSync(costFile(), keep) }
})

test('C1/C3c help says a figure is only as true as its stated source', () => {
  const r = sb.run('help')
  const text = `${r.out}${r.err}`
  assert.match(text, /only as true as (its|their) stated source/i)
})
