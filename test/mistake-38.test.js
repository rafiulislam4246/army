// docs/MISTAKES.md rows 38 and 36: agents that never spoke. Four agents waited half an hour on
// one nobody had started, and the supervisor reported itself as never started.
//
// Run: node --test test/mistake-38.test.js

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from './helpers.mjs'
import { agentBeatAge } from '../bin/guards.mjs'
import { analyse } from '../bin/supervise.mjs'

process.env.ARMY_SUPERVISOR = 'off'
const sb = sandbox()
after(() => sb.cleanup())
const ago = (m) => new Date(Date.now() - m * 60000).toISOString()

// th-test is working and waits; staff-a never says a word.
function run({ hired, running }) {
  const id = sb.newRun()
  const wait = () => sb.run('status', '--run', id, '--agent', 'th-test', '--state', 'waiting', '--on', 'staff-a', '--task', 'Waiting')
  assert.equal(sb.run('phase', 'running', '--run', id).code, 0)
  assert.equal(wait().code, 0, 'a wait on somebody just hired is refused')
  const f = path.join(sb.root, 'runs', id, 'army.json')
  const army = JSON.parse(fs.readFileSync(f, 'utf8'))
  assert.ok(army.runningAt && army.agents.every(a => a.hiredAt), 'the times are not on record')
  army.runningAt = ago(running)
  for (const a of army.agents) a.hiredAt = ago(hired)
  fs.writeFileSync(f, JSON.stringify(army))
  return { id, wait, gate: () => sb.run('gate', '--run', id).err }
}

test('row 38: a wait on an agent hired a minute ago stands', () => {
  const r = run({ hired: 1, running: 60 })
  assert.doesNotMatch(r.gate(), /staff-a/)
  assert.equal(r.wait().code, 0)
})

test('row 38: planned long before the run began, it counts from the start of the run', () => {
  const r = run({ hired: 300, running: 1 })
  assert.doesNotMatch(r.gate(), /staff-a/)
  assert.equal(r.wait().code, 0)
})

test('row 38: a wait on an agent hired 26 minutes ago that never spoke is reported broken', () => {
  const r = run({ hired: 26, running: 60 })
  assert.match(r.gate(), /staff-a/)
  const no = r.wait()
  assert.equal(no.code, 1)
  assert.match(no.err, /staff-a.*26/)
  // The way out it names: look again later.
  assert.match(no.err, /--until <minutes>/)
  assert.equal(sb.run('status', '--run', r.id, '--agent', 'th-test', '--state', 'waiting', '--until', '20').code, 0)
})

test('row 38: starting the run twice does not restart the clock, and old records keep the old rule', () => {
  const r = run({ hired: 26, running: 60 })
  sb.run('phase', 'verify', '--run', r.id); sb.run('phase', 'running', '--run', r.id)
  assert.match(r.gate(), /staff-a/)
  const army = { updatedAt: ago(2), createdAt: ago(90) }
  assert.equal(agentBeatAge({}, army), 2)
  assert.equal(agentBeatAge({ hiredAt: ago(80) }, army), 2, 'not running yet')
  assert.equal(agentBeatAge({ hiredAt: ago(80), lastBeat: ago(5) }, { ...army, runningAt: ago(70) }), 5)
})

test('row 36: a silent staff agent is flagged, the supervisor is not', () => {
  const flags = (ids) => {
    const dir = path.join(sb.root, 'runs', `silent-${ids.join('-')}`)
    fs.mkdirSync(dir)
    const agent = (id) => ({ id, name: id, role: id === 'supervisor' ? 'qa' : 'staff', state: 'idle', reports: [], skills: ['x'], lastBeat: null })
    fs.writeFileSync(path.join(dir, 'army.json'), JSON.stringify({ phase: 'running', createdAt: ago(40), updatedAt: ago(1), agents: ids.map(agent), tasks: [] }))
    return analyse(dir, { runId: path.basename(dir) }).issues.filter(i => i.kind === 'never-spoke').map(i => i.who)
  }
  assert.deepEqual(flags(['staff-a', 'supervisor']), ['staff-a'])
  assert.deepEqual(flags(['supervisor']), [])
})
