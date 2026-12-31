// r2-office-fs: the CEO room. Written before dashboard/lib/office/ceo.ts existed and
// watched fail (ERR_MODULE_NOT_FOUND), then the movement.ts additions.
//
// What it holds:
//   - the count on the door is open asks + reports waiting for Rafiul, for the project
//     filter in force; zero shows no badge at all, never "0";
//   - the agent that raised an ask walks to the CEO room when the ask is filed, waits
//     there while it is open, and walks back when it is answered. Bound to the real
//     ask / answer events and the approvals record, nothing else;
//   - a click on the room or on a waiting agent names the drawer tab and the item;
//   - with an ask open the frame is still frozen except for the clock.
//
// Run: node --test test/office-ceo.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ceoQueue, ceoBadge, ceoTrips, ceoItemFor, CEO_MS } from '../dashboard/lib/office/ceo.ts'
import { officeFrame, scheduleTrips, waitingAtCeo } from '../dashboard/lib/office/movement.ts'
import { buildFloors, pathBetween } from '../dashboard/lib/office/layout.ts'

const T0 = Date.parse('2026-12-29T10:00:00.000Z')
const iso = (ms) => new Date(ms).toISOString()

function agent(id, role, reportsTo, state = 'working', reports = []) {
  return { id, name: id, role, title: id, reportsTo, state, task: '', note: '', skills: [], tools: [], tasks: [],
    etaMinutes: null, etaAt: null, startedAt: iso(T0 - 3600_000), lastBeat: iso(T0 - 60_000),
    reports, counts: { done: 0, failed: 0 } }
}
function ask(id, agentId, at, extra = {}) {
  return { id, at: iso(at), agent: agentId, question: `q ${id}`, detail: '', options: ['yes', 'no'], tags: '', risky: false,
    state: 'open', answer: null, answeredBy: null, answeredAt: null, ...extra }
}
const askEv = (agentId, at, q) => ({ at: iso(at), kind: 'ask', agent: agentId, level: 'warn', msg: `APPROVAL: ${q}` })
const answerEv = (agentId, at, q, level = 'ok') => ({ at: iso(at), kind: 'answer', agent: agentId, level, msg: `Answered "${q}" -> yes` })

function mkRun(runId, { agents, approvals = [], events = [] }) {
  return { runId, project: runId, agents, approvals, events, messages: [] }
}

const baseAgents = () => [
  agent('commander', 'commander', null),
  agent('mgr', 'manager', 'commander'),
  agent('th', 'tech-head', 'mgr'),
  agent('s1', 'staff', 'th'),
  agent('s2', 'staff', 'th'),
]

// ------------------------------------------------------------ the count

test('count = open asks + reports waiting for Rafiul; answered asks and reports to heads do not count', () => {
  const agents = baseAgents()
  agents[3].reports = [{ at: iso(T0 - 5000), to: 'th', summary: 'x', evidence: 'e', verdict: 'submitted' }] // to a head: not his
  agents[0].reports = [{ at: iso(T0 - 4000), to: null, summary: 'run done', evidence: 'e', verdict: 'submitted' }] // to Rafiul
  const run = mkRun('r1', { agents, approvals: [
    ask('a1', 's1', T0 - 9000),
    ask('a2', 's2', T0 - 8000, { state: 'answered', answer: 'yes', answeredAt: iso(T0 - 7000) }),
    ask('a3', 's2', T0 - 6000, { risky: true }),
  ] })
  const q = ceoQueue([run], undefined, 'r1')
  assert.equal(q.asks.length, 2)
  assert.equal(q.reports.length, 1)
  assert.equal(q.count, 3)
  assert.equal(q.risky, 1)
})

test('every report nobody has ruled on counts, also when a newer one of the same agent is accepted or replaced', () => {
  const agents = baseAgents()
  agents[0].reports = [
    { at: iso(T0 - 9000), to: null, summary: 'a', evidence: 'e', verdict: 'submitted' },
    { at: iso(T0 - 8000), to: null, summary: 'b', evidence: 'e', verdict: 'accepted' },
  ]
  assert.equal(ceoQueue([mkRun('r1', { agents })], undefined, 'r1').count, 1)
  agents[0].reports.push({ at: iso(T0 - 7000), to: 'rafiul', summary: 'c', evidence: 'e', verdict: 'superseded' })
  assert.equal(ceoQueue([mkRun('r1', { agents })], undefined, 'r1').count, 1)
  agents[0].reports.push({ at: iso(T0 - 6000), to: 'rafiul', summary: 'd', evidence: 'e', verdict: 'submitted' })
  assert.equal(ceoQueue([mkRun('r1', { agents })], undefined, 'r1').count, 2)
  agents[0].reports[0].verdict = agents[0].reports[3].verdict = 'accepted'
  assert.equal(ceoQueue([mkRun('r1', { agents })], undefined, 'r1').count, 0)
})

test('the project filter: undefined = this run, a runId = that run, null = every run', () => {
  const a = mkRun('ra', { agents: baseAgents(), approvals: [ask('x1', 's1', T0 - 3000), ask('x2', 's2', T0 - 2000)] })
  const b = mkRun('rb', { agents: baseAgents(), approvals: [ask('y1', 's1', T0 - 1000)] })
  assert.equal(ceoQueue([a, b], undefined, 'ra').count, 2)
  assert.equal(ceoQueue([a, b], 'rb', 'ra').count, 1)
  assert.equal(ceoQueue([a, b], null, 'ra').count, 3)
  assert.equal(ceoQueue([a, b], 'nope', 'ra').count, 0)
})

test('zero shows no badge, not "0"; anything else shows the number', () => {
  assert.equal(ceoBadge(0), null)
  assert.equal(ceoBadge(1), '1')
  assert.equal(ceoBadge(12), '12')
})

test('a click on the room opens the oldest open ask; with none, the newest waiting report; with nothing, null', () => {
  const agents = baseAgents()
  agents[0].reports = [{ at: iso(T0 - 4000), to: null, summary: 'r', evidence: 'e', verdict: 'submitted' }]
  const run = mkRun('r1', { agents, approvals: [ask('late', 's2', T0 - 1000), ask('early', 's1', T0 - 9000)] })
  assert.deepEqual(ceoQueue([run], undefined, 'r1').target, { tab: 'approvals', itemId: 'early' })
  const noAsk = mkRun('r1', { agents })
  assert.deepEqual(ceoQueue([noAsk], undefined, 'r1').target, { tab: 'reports', itemId: `r1:commander:${iso(T0 - 4000)}` })
  assert.equal(ceoQueue([mkRun('r1', { agents: baseAgents() })], undefined, 'r1').target, null)
})

test('a click on a waiting agent opens that agent\'s own oldest open ask', () => {
  const run = mkRun('r1', { agents: baseAgents(), approvals: [ask('a1', 's1', T0 - 9000), ask('a2', 's2', T0 - 8000), ask('a3', 's2', T0 - 7000)] })
  assert.deepEqual(ceoItemFor(run, 's2'), { tab: 'approvals', itemId: 'a2' })
  assert.equal(ceoItemFor(run, 'th'), null)
})

// ------------------------------------------------------------ the walk binding

test('an ask event walks its agent from the desk to the CEO room', () => {
  const run = mkRun('r1', { agents: baseAgents(), approvals: [ask('a1', 's1', T0)], events: [askEv('s1', T0 + 1, 'q a1')] })
  const t = ceoTrips(run.events[0], run)
  assert.equal(t.length, 1)
  assert.equal(t[0].kind, 'to-ceo')
  assert.equal(t[0].agent, 's1')
  assert.equal(t[0].from, 'desk:s1')
  assert.equal(t[0].to, 'room:ceo')
  assert.equal(t[0].durationMs, CEO_MS)
})

test('an answer event walks the agent back from the CEO room to the desk', () => {
  const run = mkRun('r1', { agents: baseAgents(), approvals: [ask('a1', 's1', T0, { state: 'answered', answer: 'yes', answeredAt: iso(T0 + 60_000) })],
    events: [askEv('s1', T0, 'q a1'), answerEv('s1', T0 + 60_001, 'q a1')] })
  const t = ceoTrips(run.events[1], run)
  assert.equal(t.length, 1)
  assert.equal(t[0].kind, 'from-ceo')
  assert.equal(t[0].from, 'room:ceo')
  assert.equal(t[0].to, 'desk:s1')
})

test('no invented traffic: refused answers, unknown agents, asks with no record and other kinds move nobody', () => {
  const run = mkRun('r1', { agents: baseAgents(), approvals: [ask('a1', 's1', T0)] })
  assert.deepEqual(ceoTrips(answerEv('s1', T0 + 5, 'q a1', 'fail'), run), [])           // REFUSED answer
  const done = mkRun('r1', { agents: baseAgents(), approvals: [ask('a1', 's1', T0, { state: 'answered', answer: 'yes', answeredAt: iso(T0 + 5) })] })
  assert.deepEqual(ceoTrips(answerEv('s1', T0 + 5, 'q a1', 'fail'), done), [])          // REFUSED, even beside a real answer
  assert.deepEqual(ceoTrips(askEv('ghost', T0, 'q'), run), [])                           // not on the roster
  assert.deepEqual(ceoTrips(askEv('s2', T0, 'q'), run), [])                              // no approvals record for it
  assert.deepEqual(ceoTrips(answerEv('s1', T0 + 5, 'q a1'), run), [])                    // a1 is still open: nothing answered it
  for (const kind of ['status', 'log', 'msg', 'reply', 'report', 'verdict', 'hire', 'control']) {
    assert.deepEqual(ceoTrips({ at: iso(T0), kind, agent: 's1', level: 'info', msg: 'x' }, run), [], kind)
  }
  assert.deepEqual(ceoTrips({ at: 'bad', kind: 'ask', agent: 's1', level: 'warn', msg: 'x' }, run), [])
})

test('the agent waits in the CEO room while the ask is open, walking first, then standing there', () => {
  const run = mkRun('r1', { agents: baseAgents(), approvals: [ask('a1', 's1', T0)], events: [askEv('s1', T0, 'q a1')] })
  const more = (ev) => ceoTrips(ev, run)
  assert.equal(officeFrame(run, T0 - 1000, { more }).agents.s1.at, 'desk')
  const mid = officeFrame(run, T0 + CEO_MS / 2, { more })
  assert.equal(mid.agents.s1.at, 'walking')
  assert.equal(mid.active.trip.kind, 'to-ceo')
  const after = officeFrame(run, T0 + CEO_MS + 10, { more })
  assert.equal(after.agents.s1.at, 'ceo')
  assert.deepEqual(after.waiting, ['s1'])
  // the same an hour later: the walk is not replayed, the agent is still there
  assert.equal(officeFrame(run, T0 + 3600_000, { more }).agents.s1.at, 'ceo')
})

test('paused: no walk plays, the waiting agent is shown in the CEO room at once (state still true)', () => {
  const run = mkRun('r1', { agents: baseAgents(), approvals: [ask('a1', 's1', T0)], events: [askEv('s1', T0, 'q a1')] })
  const f = officeFrame(run, T0 + 100, { paused: true, more: (ev) => ceoTrips(ev, run) })
  assert.equal(f.active, null)
  assert.equal(f.agents.s1.at, 'ceo')
  // queued behind a report walk: unpaused it waits at the desk for the slot, paused it is in the room
  const q = mkRun('r1', { agents: baseAgents(), approvals: [ask('a1', 's1', T0)], events: [
    { at: iso(T0 - 1000), kind: 'report', agent: 's2', to: 'th', level: 'ok', msg: 's2 -> th: x' }, askEv('s1', T0, 'q a1')] })
  const qm = (ev) => ceoTrips(ev, q)
  assert.equal(officeFrame(q, T0 + 100, { more: qm }).agents.s1.at, 'desk')
  assert.equal(officeFrame(q, T0 + 100, { paused: true, more: qm }).agents.s1.at, 'ceo')
})

test('answered: the agent walks back, then is at the desk; a walk-back still queued keeps them in the room', () => {
  const answered = ask('a1', 's1', T0, { state: 'answered', answer: 'yes', answeredAt: iso(T0 + 60_000) })
  const run = mkRun('r1', { agents: baseAgents(), approvals: [answered],
    events: [askEv('s1', T0, 'q a1'), answerEv('s1', T0 + 60_000, 'q a1')] })
  const more = (ev) => ceoTrips(ev, run)
  const back = officeFrame(run, T0 + 60_000 + CEO_MS / 2, { more })
  assert.equal(back.active.trip.kind, 'from-ceo')
  assert.equal(officeFrame(run, T0 + 60_000 + CEO_MS + 10, { more }).agents.s1.at, 'desk')
  assert.deepEqual(waitingAtCeo(run, [], T0 + 70_000), [])

  // a long walk holds the slot when the answer arrives: the walk back waits its turn
  const busy = mkRun('r1', { agents: baseAgents(), approvals: [answered], events: [
    askEv('s1', T0, 'q a1'),
    { at: iso(T0 + 59_000), kind: 'report', agent: 's2', to: 'th', level: 'ok', msg: 's2 -> th: x' },
    answerEv('s1', T0 + 60_000, 'q a1'),
  ] })
  const trips = scheduleTrips(busy.events, busy.agents, undefined, (ev) => ceoTrips(ev, busy))
  const leave = trips.find((t) => t.kind === 'from-ceo')
  assert.ok(leave.start > T0 + 60_000)
  const f = officeFrame(busy, T0 + 60_500, { more: (ev) => ceoTrips(ev, busy) })
  assert.equal(f.agents.s1.at, 'ceo', 'still in the room until the walk back starts')
})

test('waiters stand in the order their asks were filed; an agent with two asks stands once', () => {
  const run = mkRun('r1', { agents: baseAgents(), approvals: [ask('b', 's2', T0 - 5000), ask('a', 's1', T0 - 9000), ask('c', 's2', T0 - 1000)] })
  assert.deepEqual(waitingAtCeo(run, [], T0), ['s1', 's2'])
})

test('freeze: with an ask open and nobody walking, every frame equals the first except the clock', () => {
  const run = mkRun('r1', { agents: baseAgents(), approvals: [ask('a1', 's1', T0 - 600_000)], events: [askEv('s1', T0 - 600_000, 'q a1')] })
  const more = (ev) => ceoTrips(ev, run)
  const strip = (f) => JSON.stringify({ ...f, clock: null })
  const first = strip(officeFrame(run, T0, { more }))
  for (const off of [20_000, 61_000, 300_000, 900_000]) assert.equal(strip(officeFrame(run, T0 + off, { more })), first, `offset ${off}`)
  // and the same comparison goes red when the ask is answered
  const answered = mkRun('r1', { ...run, approvals: [{ ...run.approvals[0], state: 'answered', answer: 'yes', answeredAt: iso(T0 + 1000) }] })
  assert.notEqual(strip(officeFrame(answered, T0 + 20_000, { more: (ev) => ceoTrips(ev, answered) })), first)
})

test('the floor has a CEO room place: a desk in front of the chamber door, reachable from every desk', () => {
  const run = mkRun('r1', { agents: baseAgents() })
  const floor = buildFloors(null, run, { group: 'run' })[0]
  const room = floor.zones.find((z) => z.id === 'ceo')
  assert.ok(room, 'ceo zone')
  const chamber = floor.zones.find((z) => z.id === 'chamber')
  assert.ok(room.rect.x0 <= (chamber.rect.x0 + chamber.rect.x1) / 2 && (chamber.rect.x0 + chamber.rect.x1) / 2 <= room.rect.x1)
  for (const d of floor.desks) {
    const p = pathBetween(floor, `desk:${d.agentId}`, 'room:ceo')
    assert.ok(p.length >= 2, d.agentId)
  }
})
