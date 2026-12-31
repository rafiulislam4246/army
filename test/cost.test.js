// M10 — `army cost` and the `cost` block in `army state`.
// Every figure carries a source. A figure with no real number behind it is null
// with source "unknown", never an estimate.
//
// Run: node --test test/cost.test.js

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
      { id: 'th-test', name: 'Test head', role: 'tech-head', designation: 'architect', title: 'Verifier', model: 'opus', reportsTo: null, skills: ['code-review-and-quality'] },
      { id: 'staff-a', name: 'Staff A', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-test', skills: ['test-driven-development'] },
      { id: 'staff-b', name: 'Staff B', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-test', skills: ['test-driven-development'] },
      { id: 'staff-c', name: 'Staff C', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-test', skills: ['test-driven-development'] },
    ],
  })
})
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const costFile = () => path.join(sb.root, 'runs', runId, 'costs.json')
const state = () => {
  const r = sb.run('state', '--run', runId)
  assert.equal(r.code, 0, r.err)
  return JSON.parse(r.out)
}
const entryCount = () => (fs.existsSync(costFile()) ? JSON.parse(fs.readFileSync(costFile(), 'utf8')).items.length : 0)

// Walk the cost block: every {value, source} figure must have a non-empty source,
// and a null value must say "unknown" — the two can never disagree.
function figures(obj, at = 'cost', out = []) {
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    if ('value' in obj) out.push({ at, ...obj })
    for (const [k, v] of Object.entries(obj)) if (k !== 'value') figures(v, `${at}.${k}`, out)
  }
  return out
}

test('state carries a cost block before anything is recorded, every figure unknown', () => {
  const c = state().cost
  assert.ok(c, 'state has no cost block')
  assert.deepEqual(c.entries, [])
  for (const id of ['th-test', 'staff-a', 'staff-b', 'staff-c']) {
    assert.deepEqual(c.agents[id].tokens, { value: null, source: 'unknown' }, `${id} tokens`)
    assert.deepEqual(c.agents[id].usd, { value: null, source: 'unknown' }, `${id} usd`)
  }
  assert.deepEqual(c.total.tokens, { value: null, source: 'unknown' })
  assert.deepEqual(c.total.usd, { value: null, source: 'unknown' })
})

test('cost without --source is refused and writes nothing', () => {
  const r = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staff-a', '--tokens', '1000')
  assert.notEqual(r.code, 0, 'a cost with no source was accepted')
  assert.match(r.err, /--source/)
  assert.equal(entryCount(), 0)
})

test('cost with a blank --source is refused', () => {
  const r = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staff-a', '--tokens', '1000', '--source', '   ')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /--source/)
  assert.equal(entryCount(), 0)
})

test('cost --usd without --price-source is refused: no dollars without a cited price', () => {
  const r = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staff-a', '--tokens', '1000', '--usd', '0.42',
    '--source', 'subagent usage reported by the commander: subagent_tokens=1000')
  assert.notEqual(r.code, 0, 'dollars with no price source were accepted')
  assert.match(r.err, /--price-source/)
  assert.equal(entryCount(), 0)
})

test('cost for an agent not in the run is refused', () => {
  const r = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staf-a', '--tokens', '10', '--source', 'x reported 10')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /no agent staf-a in run/)
  assert.equal(entryCount(), 0)
})

for (const bad of ['-5', '1.5', 'lots', '']) {
  test(`cost --tokens ${JSON.stringify(bad)} is refused`, () => {
    const r = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staff-a', '--tokens', bad, '--source', 'reported')
    assert.notEqual(r.code, 0, `--tokens ${bad} was accepted`)
    assert.match(r.err, /--tokens must be a whole number/)
    assert.equal(entryCount(), 0)
  })
}

test('cost --usd that is not a non-negative number is refused', () => {
  const r = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staff-a', '--usd', '-1', '--source', 'invoice', '--price-source', 'invoice 12')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /--usd must be a number/)
  assert.equal(entryCount(), 0)
})

test('cost with neither --tokens nor --usd is refused: an entry must carry a number', () => {
  const r = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staff-a', '--source', 'reported')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /--tokens/)
  assert.equal(entryCount(), 0)
})

test('a recorded entry shows on the agent with its own source, word for word', () => {
  const src = 'subagent usage reported by the commander: subagent_tokens=144887'
  const r = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staff-a', '--tokens', '144887', '--source', src, '--by', 'th-test')
  assert.equal(r.code, 0, r.err)
  const c = state().cost
  assert.deepEqual(c.agents['staff-a'].tokens, { value: 144887, source: src })
  assert.deepEqual(c.agents['staff-a'].usd, { value: null, source: 'unknown' }, 'tokens alone must not grow dollars')
  assert.equal(c.entries.length, 1)
  assert.equal(c.entries[0].by, 'th-test')
  assert.equal(c.entries[0].tokens, 144887)
  // Others stay unknown: one agent's number is not spread to the rest.
  assert.deepEqual(c.agents['staff-b'].tokens, { value: null, source: 'unknown' })
})

test('two entries on one agent add up, and the source names both', () => {
  sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staff-b', '--tokens', '100', '--source', 'first reading: 100').code === 0 || assert.fail('first entry')
  const r = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staff-b', '--tokens', '250', '--source', 'second reading: 250')
  assert.equal(r.code, 0, r.err)
  const t = state().cost.agents['staff-b'].tokens
  assert.equal(t.value, 350)
  assert.match(t.source, /first reading: 100/)
  assert.match(t.source, /second reading: 250/)
  assert.match(t.source, /2 entries/)
})

test('the run total sums only what was recorded and names who is not measured', () => {
  const c = state().cost
  assert.equal(c.total.tokens.value, 144887 + 350)
  assert.match(c.total.tokens.source, /staff-a=144887/)
  assert.match(c.total.tokens.source, /staff-b=350/)
  assert.deepEqual(c.total.unmeasured.sort(), ['staff-c', 'th-test'])
  assert.match(c.total.tokens.source, /not measured: .*staff-c/)
  assert.equal(c.total.complete, false)
  assert.deepEqual(c.total.usd, { value: null, source: 'unknown' }, 'no price was cited, so no total dollars')
})

test('dollars appear only with a cited price source, and say what they cover', () => {
  const r = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'staff-c', '--tokens', '2000', '--usd', '0.03',
    '--source', 'subagent_tokens=2000 reported by the commander', '--price-source', 'price table cited: docs/prices.md row opus-in')
  assert.equal(r.code, 0, r.err)
  const c = state().cost
  assert.equal(c.agents['staff-c'].usd.value, 0.03)
  assert.match(c.agents['staff-c'].usd.source, /docs\/prices\.md row opus-in/)
  assert.equal(c.total.usd.value, 0.03)
  // staff-a and staff-b have tokens but no price: the dollar total is a floor, and says so.
  assert.match(c.total.usd.source, /1 of 4 entries/)
  assert.match(c.total.usd.source, /floor/)
})

test('every figure in the cost block carries a source, and null is always "unknown"', () => {
  const all = figures(state().cost)
  assert.ok(all.length >= 10, `expected at least 10 figures, found ${all.length}`)
  for (const f of all) {
    assert.equal(typeof f.source, 'string', `${f.at} has no source`)
    assert.ok(f.source.trim().length > 0, `${f.at} has a blank source`)
    assert.equal(f.value === null, f.source === 'unknown', `${f.at}: value ${f.value} with source "${f.source}"`)
  }
})

test('a cost entry is logged in the activity feed', () => {
  const ev = sb.events(runId).filter(e => e.kind === 'cost')
  assert.ok(ev.length >= 4, `expected cost events, found ${ev.length}`)
  assert.match(ev[0].msg, /staff-a/)
  assert.match(ev[0].msg, /144887/)
})

test('cost --void keeps the entry on record but takes it out of every figure', () => {
  const add = sb.run('cost', '--run', runId, '--by', 'th-test', '--agent', 'th-test', '--tokens', '5', '--source', 'x')
  assert.equal(add.code, 0, add.err)
  const id = add.out.trim()
  assert.equal(state().cost.agents['th-test'].tokens.value, 5, 'precondition: the entry counts before it is voided')
  const noReason = sb.run('cost', '--run', runId, '--by', 'th-test', '--void', id)
  assert.notEqual(noReason.code, 0)
  assert.match(noReason.err, /--reason/)
  const v = sb.run('cost', '--run', runId, '--by', 'th-test', '--void', id, '--reason', 'probe written by mistake', '--by', 'th-test')
  assert.equal(v.code, 0, v.err)
  const c = state().cost
  assert.deepEqual(c.agents['th-test'].tokens, { value: null, source: 'unknown' }, 'a voided entry still counts')
  const e = c.entries.find(x => x.id === id)
  assert.ok(e, 'the voided entry vanished from the record')
  assert.equal(e.voided.reason, 'probe written by mistake')
  assert.ok(c.total.unmeasured.includes('th-test'))
  const again = sb.run('cost', '--run', runId, '--by', 'th-test', '--void', id, '--reason', 'twice')
  assert.notEqual(again.code, 0)
  assert.match(again.err, /already void/)
  const none = sb.run('cost', '--run', runId, '--by', 'th-test', '--void', 'cost-nope', '--reason', 'r')
  assert.notEqual(none.code, 0)
  assert.match(none.err, /no cost entry cost-nope/)
})
