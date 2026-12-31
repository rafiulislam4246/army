// docs/MISTAKES.md row 5: heads ruled findings rejected and downgraded inside report bodies and
// evidence, accepted the reports, and every counter read `accepted`, rejected 0.
//
// Run: node --test test/mistake-5.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())
const guards = await import(path.join(sb.root, 'bin', 'guards.mjs'))

function filed(summary = 'The audit is ready.') {
  const id = sb.newRun()
  const r = sb.run('report', '--run', id, '--agent', 'staff-a', '--task', 't1', '--summary', summary, '--evidence', 'staff ran it')
  assert.equal(r.code, 0, r.err)
  return id
}
const accept = (id, evidence, ...more) => sb.run('verdict', '--run', id, '--agent', 'staff-a', '--by', 'th-test', '--verdict', 'accepted', '--evidence', evidence, ...more)
const army = (id) => sb.readRun(id, 'army.json')

test('row 5: an ordinary acceptance needs nothing new, and says nothing new', () => {
  for (const evidence of ['npm test -> 24 pass, 0 fail', '11 findings confirmed, 0 rejected, 0 downgraded', 'a rejected login shows the message; 5 pass',
    'the form refuses 3 bad dates', 'rejected: 0, downgraded: none', 'exit 1 on the rejected input']) {
    const id = filed()
    const r = accept(id, evidence)
    assert.equal(r.code, 0, `${evidence}\n${r.err}`)
    assert.equal(r.err, '')
    assert.equal('findings' in army(id).stats.reports, false)
  }
})

test('row 5: the acceptance of 28 December is refused without the count, writes nothing, and passes with the flag it prints', () => {
  const id = filed()
  const before = JSON.stringify(army(id))
  const no = accept(id, 'my own rerun: 38 findings, 30 confirmed, 7 downgraded, 1 rejected')
  assert.equal(no.code, 1, 'taken, and the counters read rejected 0')
  assert.match(no.err, /--findings confirmed=<n>,downgraded=7,rejected=1/)
  assert.equal(JSON.stringify(army(id)), before)
  const yes = accept(id, 'my own rerun: 38 findings, 30 confirmed, 7 downgraded, 1 rejected', '--findings', 'confirmed=30,downgraded=7,rejected=1')
  assert.equal(yes.code, 0, yes.err)
  assert.deepEqual(army(id).stats.reports.findings, { confirmed: 30, downgraded: 7, rejected: 1 })
  assert.equal(army(id).stats.reports.accepted, 1)
  const seen = spawnSync(process.execPath, [path.join(sb.root, 'bin', 'supervise.mjs'), id], { encoding: 'utf8' }).stdout
  assert.match(seen, /30 confirmed, 7 downgraded, 1 rejected/)
})

test('row 5: the wordings a head uses are all seen, in the evidence and in the report', () => {
  const rejected = ['1 rejected', 'one rejected', '2 findings rejected', '3 were rejected', '4 of them were refuted', 'rejected: 1', 'rejected=1', 'Rejected 2',
    'qa knocked down 5 more', '5 knocked down', '2 false positives', 'two findings were ruled out', '1 overturned', '3 dismissed', '2 disproved', '1\nrejected']
  const downgraded = ['7 downgraded', 'seven findings downgraded', 'downgraded: 3', '2 were downgraded to info']
  for (const words of rejected) assert.ok(guards.countedFindings(`I ran it again. ${words}`).rejected, `"${words}" is not seen`)
  for (const words of downgraded) assert.ok(guards.countedFindings(`I ran it again. ${words}`).downgraded, `"${words}" is not seen`)
  assert.equal(guards.countedFindings('7 of the 38 findings were downgraded').downgraded.n, 7)
  for (const words of ['knocked down 5 more', '7 findings were downgraded']) {
    assert.equal(accept(filed(), `I ran it again. ${words}`).code, 1, `evidence "${words}" is taken`)
    assert.equal(accept(filed(`The audit is ready: ${words}`), 'I ran it again and it holds').code, 1, `report "${words}" is taken`)
  }
})

test('row 5: a count that leaves out what the evidence says is refused, and `none` is kept on the record', () => {
  const id = filed()
  assert.equal(accept(id, '2 downgraded, 1 rejected', '--findings', 'confirmed=4,downgraded=2').code, 1)
  assert.equal(accept(id, '2 downgraded, 1 rejected', '--findings', 'confirmed=4,rejected=0,downgraded=2').code, 1)
  for (const bad of ['', 'rejected', 'rejected=x', 'refused=1', 'rejected=1,rejected=0', 'rejected=-1', '1']) {
    assert.equal(accept(id, 'fine', '--findings', bad).code, 1, `--findings "${bad}" is taken`)
  }
  assert.equal(accept(id, 'fine', '--findings').code, 1)
  const r = accept(id, 'the counters print rejected 1 as they should', '--findings', 'none')
  assert.equal(r.code, 0, r.err)
  assert.equal(army(id).agents.find(a => a.id === 'staff-a').reports[0].findingsNone, true)
  assert.equal('findings' in army(id).stats.reports, false)
})

test('row 5: a send-back is never held, and may carry the count', () => {
  const back = (id, ...more) => sb.run('verdict', '--run', id, '--agent', 'staff-a', '--by', 'th-test', '--verdict', 'changes-requested', '--reason', 'Three findings are wrong: 3 rejected.', ...more)
  assert.equal(back(filed()).code, 0)
  const id = filed()
  assert.equal(back(id, '--findings', 'rejected=3').code, 0)
  assert.equal(army(id).stats.reports.findings.rejected, 3)
})

test('row 5: a send-back of a report that itself counts findings is not held either', () => {
  const id = filed('The audit is ready: 7 findings were downgraded and 1 rejected.')
  const r = sb.run('verdict', '--run', id, '--agent', 'staff-a', '--by', 'th-test', '--verdict', 'changes-requested', '--reason', 'One page is missing.')
  assert.equal(r.code, 0, r.err)
  assert.equal(army(id).stats.reports.rejected, 1)
})
