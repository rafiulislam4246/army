// M7 — `army checkpoint` and `army resume`. test-plan.md M7.1–M7.4.
// M7.5 (a fresh session continues from the paste) and M7.6 (overhead) are measured
// on a real run, not here.
//
// Run: node --test test/continuity.test.js

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

let sb
let runId
let realBefore
before(() => {
  realBefore = realTreeSnapshot()
  sb = sandbox()
  runId = sb.newRun({
    objective: 'Ship the handoff protocol with proof.',
    agents: [
      { id: 'th-test', name: 'Test head', role: 'tech-head', designation: 'architect', title: 'Verifier', model: 'opus', reportsTo: null, skills: ['code-review-and-quality'] },
      { id: 'staff-a', name: 'Staff A', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-test', skills: ['test-driven-development', 'mp-handoff'] },
      { id: 'cap-agent', name: 'Cap agent', role: 'staff', designation: 'software-developer', title: 'Filler', model: 'opus', reportsTo: 'th-test', skills: [] },
    ],
  })
})
after(() => {
  sb.cleanup()
  assert.deepEqual(realTreeSnapshot(), realBefore, 'tests touched the real roles/ or created a real test run')
})

const cpFile = (agent) => path.join(sb.root, 'runs', runId, 'checkpoints', `${agent}.json`)

test('M7.1 checkpoint with none of --doing/--done/--next is refused with usage', () => {
  const r = sb.run('checkpoint', '--run', runId, '--agent', 'staff-a', '--stuck', 'only a blocker')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /a checkpoint needs at least one of --doing, --done or --next/)
  assert.match(r.err, /army checkpoint --run <id> --agent <id> --done/)
  assert.ok(!fs.existsSync(cpFile('staff-a')), 'a refused checkpoint must not write a file')
})

test('checkpoint without --agent is refused', () => {
  const r = sb.run('checkpoint', '--run', runId, '--next', 'x')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /--agent <agentId> is required/)
})

test('checkpoint for an agent not in the run is refused, so a typo cannot strand the real one', () => {
  // Before the fix, --agent staf-a wrote checkpoints/staf-a.json and exited 0, and
  // resume --agent staff-a then said "It filed no checkpoint".
  const r = sb.run('checkpoint', '--run', runId, '--agent', 'staf-a', '--next', 'x')
  assert.notEqual(r.code, 0, 'a checkpoint for an unknown agent was accepted')
  assert.match(r.err, /no agent staf-a in run/)
  assert.ok(!fs.existsSync(cpFile('staf-a')))
})

test('checkpoint on a run that does not exist is refused', () => {
  const r = sb.run('checkpoint', '--run', 'no-such-run', '--agent', 'staff-a', '--next', 'x')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /no such run: no-such-run/)
})

test('M7.3 resume on an agent with no checkpoint says so plainly', () => {
  const r = sb.run('resume', '--run', runId, '--agent', 'staff-a')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /It filed no checkpoint\. Treat the task as not started/)
  assert.ok(!/## Start here/.test(r.out), 'with no checkpoint there is no "start here" to invent')
  assert.ok(!/Already landed/.test(r.out), 'with no checkpoint nothing may be claimed as landed')
  // Still a usable brief: objective and rules are there.
  assert.match(r.out, /Ship the handoff protocol with proof\./)
  assert.match(r.out, /## The rules you work under/)
})

test('resume on an agent not in the run is refused', () => {
  const r = sb.run('resume', '--run', runId, '--agent', 'nobody')
  assert.notEqual(r.code, 0)
  assert.match(r.err, /no such agent: nobody/)
})

test('checkpoint writes the entry and an event', () => {
  const r = sb.run('checkpoint', '--run', runId, '--agent', 'staff-a',
    '--done', 'test/train.test.js written; node --test test/train.test.js -> 13 pass',
    '--doing', 'continuity tests',
    '--next', 'run node --test test/continuity.test.js and read the output',
    '--stuck', 'army.mjs locked until staff-matrix commits',
    '--files', 'test/train.test.js, test/helpers.mjs',
    '--learned', 'the CLI derives runs/ from its own path, so copy bin/ to a temp dir')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /checkpoint 1 saved for staff-a/)
  const cp = JSON.parse(fs.readFileSync(cpFile('staff-a'), 'utf8'))
  assert.equal(cp.agent, 'staff-a')
  assert.equal(cp.history.length, 1)
  assert.deepEqual(cp.latest.files, ['test/train.test.js', 'test/helpers.mjs'])
  assert.equal(cp.latest.next, 'run node --test test/continuity.test.js and read the output')
  const ev = sb.events(runId).filter(e => e.kind === 'checkpoint' && e.agent === 'staff-a')
  assert.equal(ev.length, 1)
  assert.equal(ev[0].agent, 'staff-a')
  assert.equal(ev[0].level, 'warn', 'a checkpoint that is stuck is a warning on the feed')
})

test('M7.2 checkpoint then resume: objective, role, skills, training, landed, next step, rules', () => {
  sb.run('train', 'staff', '--note', 'Watch every test fail before it passes.')
  const r = sb.run('resume', '--run', runId, '--agent', 'staff-a')
  assert.equal(r.code, 0, r.err)
  const out = r.out
  // objective
  assert.match(out, /## The objective\n\nShip the handoff protocol with proof\./)
  // role, title, model, head
  assert.match(out, /You are: staff, "Builder", on opus, reporting to `th-test`\./)
  // skills, by name
  assert.match(out, /## Load these first, by name\n\n- `test-driven-development`\n- `mp-handoff`/)
  // training
  assert.match(out, /## What Rafiul has taught this role — standing orders/)
  assert.match(out, /Watch every test fail before it passes\./)
  // what landed
  assert.match(out, /\*\*Already landed\*\* — do not redo it:\n\ntest\/train\.test\.js written; node --test test\/train\.test\.js -> 13 pass/)
  assert.match(out, /\*\*It was in the middle of:\*\*\n\ncontinuity tests/)
  assert.match(out, /\*\*Blocked on:\*\*\n\narmy\.mjs locked until staff-matrix commits/)
  assert.match(out, /\*\*Learned the hard way — do not rediscover this:\*\*/)
  assert.match(out, /\*\*Files it touched:\*\* `test\/train\.test\.js`, `test\/helpers\.mjs`/)
  // next step
  assert.match(out, /## Start here\n\nrun node --test test\/continuity\.test\.js and read the output/)
  // the rules
  assert.match(out, /## The rules you work under/)
  assert.ok(out.includes(path.join(sb.root, 'docs', 'PROTOCOL.md')), 'points at PROTOCOL.md')
  assert.ok(out.includes(path.join(sb.root, 'runs', runId, 'BRIEF.md')), 'points at the run brief')
  assert.match(out, /Report upward to `th-test`, never to Rafiul directly\./)
  assert.match(out, /File a checkpoint at every task boundary/)
})

test('resume shows the latest checkpoint, not the first', () => {
  sb.run('checkpoint', '--run', runId, '--agent', 'staff-a', '--done', 'continuity tests pass', '--next', 'start M5 handoff')
  const r = sb.run('resume', '--run', runId, '--agent', 'staff-a')
  assert.match(r.out, /## Start here\n\nstart M5 handoff/)
  assert.match(r.out, /\(2 in all\)/)
  assert.ok(!r.out.includes('army.mjs locked until staff-matrix commits'), 'a cleared blocker must not resurface')
})

test('a checkpoint with no --next says so in "start here" rather than inventing one', () => {
  sb.run('checkpoint', '--run', runId, '--agent', 'th-test', '--doing', 'reviewing')
  const r = sb.run('resume', '--run', runId, '--agent', 'th-test')
  assert.match(r.out, /## Start here\n\n\(the last session did not say — re-read the brief and decide\)/)
})

test('M7.4 21 checkpoints: history capped at 20 and the latest kept', () => {
  for (let i = 1; i <= 21; i++) {
    const r = sb.run('checkpoint', '--run', runId, '--agent', 'cap-agent', '--next', `step ${i}`)
    assert.equal(r.code, 0, r.err)
  }
  const cp = JSON.parse(fs.readFileSync(cpFile('cap-agent'), 'utf8'))
  assert.equal(cp.history.length, 20)
  assert.equal(cp.latest.next, 'step 21')
  assert.equal(cp.history[19].next, 'step 21')
  assert.equal(cp.history[0].next, 'step 2', 'the oldest one is the one dropped')
})

// T7.5 — the supervisor flags an agent working 20+ minutes with no checkpoint.
// The CLI stamps startedAt itself, so the test back-dates it in the sandbox's
// army.json to stand in for twenty minutes passing.
function supervise(id) {
  const r = spawnSync(process.execPath, [path.join(sb.root, 'bin', 'supervise.mjs'), id], { encoding: 'utf8' })
  return r.stdout
}
function backdate(id, agentId, minutes) {
  const f = path.join(sb.root, 'runs', id, 'army.json')
  const army = JSON.parse(fs.readFileSync(f, 'utf8'))
  const ag = army.agents.find(a => a.id === agentId)
  ag.state = 'working'
  ag.startedAt = new Date(Date.now() - minutes * 60000).toISOString()
  ag.lastBeat = new Date().toISOString()
  fs.writeFileSync(f, JSON.stringify(army, null, 2))
}

test('T7.5 supervisor flags an agent working 20+ minutes with no checkpoint', () => {
  const id = sb.newRun({ objective: 'supervisor case' })
  backdate(id, 'staff-a', 25)
  assert.match(supervise(id), /staff-a\s+working 25m with no checkpoint/)
})

test('T7.5 supervisor flags a checkpoint older than 20 minutes on a working agent', () => {
  const id = sb.newRun({ objective: 'supervisor case' })
  sb.run('checkpoint', '--run', id, '--agent', 'staff-a', '--next', 'x')
  const f = path.join(sb.root, 'runs', id, 'checkpoints', 'staff-a.json')
  const cp = JSON.parse(fs.readFileSync(f, 'utf8'))
  cp.latest.at = new Date(Date.now() - 31 * 60000).toISOString()
  fs.writeFileSync(f, JSON.stringify(cp))
  backdate(id, 'staff-a', 40)
  assert.match(supervise(id), /staff-a\s+last checkpoint 31m ago while working/)
})

test('T7.5 supervisor stays quiet for a fresh checkpoint or a short session', () => {
  const id = sb.newRun({ objective: 'supervisor case' })
  backdate(id, 'staff-a', 10)
  assert.ok(!/checkpoint/.test(supervise(id)), 'flagged a 10-minute session')
  backdate(id, 'staff-a', 45)
  sb.run('checkpoint', '--run', id, '--agent', 'staff-a', '--next', 'x')
  assert.ok(!/checkpoint/.test(supervise(id)), 'flagged an agent that just checkpointed')
})
