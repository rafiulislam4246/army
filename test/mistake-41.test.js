// docs/MISTAKES.md row 41, in the order it happened: the head filed `waiting` and ended
// its turn, a report for it landed 29 seconds later, and two living agents went on
// waiting for a head that was gone. The wait must end by itself, and somebody who can
// act must be asked. It ends when the head's heartbeat goes stale (25 minutes).
//
// Run: node --test test/mistake-41.test.js

import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'

process.env.ARMY_SUPERVISOR = 'off'
let sb, runId
const cli = (cmd, ...argv) => sb.run(cmd, '--run', runId, ...argv)
const waits = (agent, on) => cli('status', '--agent', agent, '--state', 'waiting', '--task', 'Waiting.', ...(on ? ['--on', on] : []))
const asks = () => {
  const f = path.join(sb.root, 'runs', runId, 'approvals.json')
  return (fs.existsSync(f) ? sb.readRun(runId, 'approvals.json').items : []).filter(x => x.kind === 'broken-hold')
}
function headLastSeen(minutes) {
  const army = sb.readRun(runId, 'army.json')
  army.agents.find(x => x.id === 'th-core').lastBeat = new Date(Date.now() - minutes * 60000).toISOString()
  fs.writeFileSync(path.join(sb.root, 'runs', runId, 'army.json'), JSON.stringify(army))
}

beforeEach(() => {
  sb = sandbox()
  runId = sb.newRun({ agents: [
    { id: 'commander', name: 'Commander', role: 'commander', department: 'executive', designation: 'chief-of-staff', reportsTo: null },
    { id: 'mgr', name: 'Manager', role: 'manager', department: 'executive', designation: 'delivery-manager', reportsTo: 'commander' },
    { id: 'th-core', name: 'Core head', role: 'tech-head', designation: 'architect', reportsTo: 'mgr', skills: ['code-review-and-quality'] },
    { id: 'staff-guards', name: 'Guards', role: 'staff', designation: 'software-developer', reportsTo: 'th-core' },
  ] })
  assert.equal(waits('th-core', 'staff-guards').code, 0, 'a head with nothing to rule on may wait')
  assert.equal(cli('report', '--agent', 'staff-guards', '--summary', 'The guards hold now.', '--evidence', 'node --test: 5 pass').code, 0)
  assert.equal(waits('staff-guards', 'th-core').code, 0)
  assert.equal(waits('mgr', 'th-core').code, 0)
})
afterEach(() => sb.cleanup())

test('row 41: while the head is alive, both agents may go on waiting and nobody is asked', () => {
  headLastSeen(17)
  assert.equal(cli('gate').err, '')
  assert.equal(waits('mgr').code, 0)
  assert.deepEqual(asks(), [])
})

test('row 41: once the head is gone, both waits break and the commander is asked about each', () => {
  headLastSeen(26)
  const g = cli('gate')
  assert.match(g.err, /hold broken: staff-guards is waiting on th-core/)
  assert.match(g.err, /hold broken: mgr is waiting on th-core/)
  assert.deepEqual(asks().map(q => q.to), ['commander', 'commander'])
})

test('row 41: once the head is gone, neither agent can go back to waiting for it', () => {
  headLastSeen(26)
  for (const agent of ['staff-guards', 'mgr']) {
    const r = waits(agent)
    assert.equal(r.code, 1, `${agent} went back to waiting on a ghost`)
    assert.match(r.err, /th-core is stale/)
  }
})

test('row 41: the head itself cannot file another wait over the report it owes a verdict on', () => {
  const r = waits('th-core')
  assert.equal(r.code, 1)
  assert.match(r.err, /await(s)? your verdict/)
})
