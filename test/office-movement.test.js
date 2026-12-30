// M14 office — the pure event -> movement binding (plan.md T14.9, T14.10, T14.12)
// and the floor model (T14.1).
//
// Run: node --test test/office-movement.test.js   (or the whole suite: node --test test/*.test.js)
//
// Every movement on the office floor must come from a real CLI event. These tests
// drive the two pure modules the page renders from:
//   dashboard/lib/office/movement.ts  events + roster + clock -> poses and trips
//   dashboard/lib/office/layout.ts    company + run -> floors, desks, rooms, paths
// Node 25 strips the TypeScript types on import, so the page and the tests run the
// same file.
//
// Each "nothing moves" assertion below is paired with one that shows the same check
// going red when something real changes, so none of them can pass by construction
// (MISTAKES.md shape B).

import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  WALK_UP_MS, WALK_BACK_MS, ENTER_MS, BATCH_PAST, STALE_BEAT_MS,
  restPose, eventToTrip, scheduleTrips, activeTrip, lampState, officeFrame, pointAlong,
} from '../dashboard/lib/office/movement.ts'
import { buildFloors, pathBetween, ROOM_SLOTS } from '../dashboard/lib/office/layout.ts'

const T0 = Date.parse('2026-12-29T10:00:00.000Z')
const iso = (ms) => new Date(ms).toISOString()

function agent(id, role, reportsTo, state = 'working', extra = {}) {
  return {
    id, name: id, role, title: id, reportsTo, state, task: '', note: '',
    skills: [], tools: [], tasks: [], etaMinutes: null, etaAt: null,
    startedAt: iso(T0 - 3600_000), lastBeat: iso(T0 - 60_000),
    reports: [], counts: { done: 0, failed: 0 }, department: 'design', floor: 8, ...extra,
  }
}

function run(events = [], approvals = [], agents) {
  return {
    runId: 'r-test', project: 'Army command center', projectRoot: '/x', mode: 'existing',
    phase: 'running', objective: '', createdAt: iso(T0 - 7200_000), updatedAt: iso(T0),
    estimate: null, tasks: [], stats: { done: 0, total: 0 },
    control: { autopilot: false, paused: false, stopRequested: false },
    messages: [], approvals, events,
    agents: agents ?? [
      agent('commander', 'commander', null, 'working', { department: 'executive', floor: 1 }),
      agent('mgr', 'manager', 'commander', 'idle', { department: 'executive', floor: 1 }),
      agent('th-office', 'tech-head', 'mgr', 'idle'),
      agent('staff-office', 'staff', 'th-office', 'working'),
      agent('staff-rooms', 'staff', 'th-office', 'done'),
      agent('staff-voice', 'staff', 'th-office', 'waiting', { department: 'engineering', floor: 7 }),
    ],
  }
}

const reportEv = (at, who = 'staff-office', to = 'th-office') =>
  ({ at: iso(at), kind: 'report', agent: who, to, level: 'ok', msg: `${who} -> ${to}: built it` })
const verdictEv = (at, verdict, who = 'staff-office', by = 'th-office') =>
  ({ at: iso(at), kind: 'verdict', agent: who, level: verdict === 'accepted' ? 'ok' : 'fail',
     msg: `${by} ${verdict} ${who}'s work${verdict === 'accepted' ? '' : ': the diff could not fail'}` })

// ------------------------------------------------------------ the binding table

test('rest pose follows the filed state, never a timer', () => {
  const now = T0
  assert.equal(restPose(agent('a', 'staff', 'h', 'working'), now), 'typing')
  assert.equal(restPose(agent('a', 'staff', 'h', 'verifying'), now), 'checking')
  assert.equal(restPose(agent('a', 'staff', 'h', 'waiting'), now), 'standing')
  assert.equal(restPose(agent('a', 'staff', 'h', 'blocked'), now), 'stuck')
  // th-office, Rafiul 29 Dec 07:29: a finished person stays seated at the desk ('finished'), not 'away'
  assert.equal(restPose(agent('a', 'staff', 'h', 'done'), now), 'finished')
  assert.equal(restPose(agent('a', 'staff', 'h', 'failed'), now), 'failed')
  assert.equal(restPose(agent('a', 'staff', 'h', 'idle'), now), 'seated')
  // typing needs a fresh beat: a "working" agent silent past the supervisor's line is not typing
  const silent = agent('a', 'staff', 'h', 'working', { lastBeat: iso(now - STALE_BEAT_MS - 1000) })
  assert.equal(restPose(silent, now), 'quiet')
})

test('report -> a walk UP from the staff desk to the head desk, carrying the report', () => {
  const r = run()
  const trip = eventToTrip(reportEv(T0), r.agents)
  assert.deepEqual(
    { kind: trip.kind, agent: trip.agent, from: trip.from, to: trip.to, carrying: trip.carrying },
    { kind: 'up', agent: 'staff-office', from: 'desk:staff-office', to: 'desk:th-office', carrying: 'report' },
  )
  assert.equal(trip.durationMs, WALK_UP_MS)
})

test('every verdict -> a walk BACK from the head desk: a send-back carries "sent back", accepted walks home empty-handed', () => {
  // r3-life: until r3 an acceptance drew no walk, so the person was never seen to come back.
  const r = run()
  for (const v of ['changes-requested', 'rejected', 'accepted']) {
    const trip = eventToTrip(verdictEv(T0, v), r.agents)
    assert.ok(trip, v)
    assert.equal(trip.kind, 'back', v)
    assert.equal(trip.agent, 'staff-office')
    assert.equal(trip.from, 'desk:th-office')
    assert.equal(trip.to, 'desk:staff-office')
    assert.equal(trip.carrying, v === 'accepted' ? null : 'sent back', v)
    assert.equal(trip.durationMs, WALK_BACK_MS)
  }
  // a verdict line the CLI did not write moves nobody
  assert.equal(eventToTrip({ ...verdictEv(T0, 'accepted'), msg: 'th-office liked it' }, r.agents), null)
})

// ------------------------------------------------------------ r3-life: at the head's desk

const rep = (at, verdict, to = 'th-office') => ({ id: `rep-${at}`, at: iso(at), to, summary: 'built it', evidence: '', verdict, round: 0 })
function withReport(events, verdict, at = T0) {
  const r = run(events)
  r.agents = r.agents.map((a) => (a.id === 'staff-office' ? { ...a, reports: [rep(at, verdict)] } : a))
  return r
}

test('report -> walks up, then STANDS at the head desk while the report is unruled, at every later instant', () => {
  const r = withReport([reportEv(T0)], 'submitted')
  assert.equal(officeFrame(r, T0 + 1000, {}).agents['staff-office'].at, 'walking')
  for (const dt of [WALK_UP_MS + 1, 60_000, 15 * 60_000]) {
    const f = officeFrame(r, T0 + dt, {})
    assert.equal(f.agents['staff-office'].at, 'head', `+${dt}`)
    assert.equal(f.agents['staff-office'].head, 'th-office')
    assert.deepEqual(f.atHead, [{ agent: 'staff-office', head: 'th-office' }])
    assert.equal(f.active, null)
  }
})

test('...the verdict lands -> walks back, then sits at their own desk again; accepted and sent back alike', () => {
  for (const v of ['accepted', 'changes-requested']) {
    const r = withReport([reportEv(T0), verdictEv(T0 + 60_000, v)], v)
    const mid = officeFrame(r, T0 + 60_000 + WALK_BACK_MS / 2, {})
    assert.equal(mid.agents['staff-office'].at, 'walking', v)
    assert.equal(mid.agents['staff-office'].trip.kind, 'back', v)
    const home = officeFrame(r, T0 + 60_000 + WALK_BACK_MS + 1, {})
    assert.equal(home.agents['staff-office'].at, 'desk', v)
    assert.deepEqual(home.atHead, [], v)
  }
})

test('...and the stand is bound to the state, not the walk: no report record, no standing; a report to someone off the roster, no standing', () => {
  // the event alone (no unruled report in army.json) walks up and comes straight back to the desk
  const bare = run([reportEv(T0)])
  assert.equal(officeFrame(bare, T0 + WALK_UP_MS + 1, {}).agents['staff-office'].at, 'desk')
  // a report to nobody on the roster goes to the CEO room's count, not a desk
  const r = run()
  r.agents = r.agents.map((a) => (a.id === 'staff-office' ? { ...a, reports: [rep(T0, 'submitted', 'rafiul')] } : a))
  assert.equal(officeFrame(r, T0, {}).agents['staff-office'].at, 'desk')
  // superseded or ruled reports do not keep anyone standing
  for (const v of ['accepted', 'rejected', 'changes-requested', 'superseded']) {
    assert.equal(officeFrame(withReport([], v), T0, {}).agents['staff-office'].at, 'desk', v)
  }
})

test('a walk back queued behind another walk keeps the person standing at the head desk until it plays', () => {
  // two verdicts land at once: staff-rooms walks first, staff-office waits at th-office's desk
  const r = run([verdictEv(T0, 'accepted', 'staff-rooms'), verdictEv(T0, 'accepted', 'staff-office')])
  const f = officeFrame(r, T0 + 1000, {})
  assert.equal(f.agents['staff-rooms'].at, 'walking')
  assert.equal(f.agents['staff-office'].at, 'head')
  assert.equal(officeFrame(r, T0 + 2 * WALK_BACK_MS + 1, {}).agents['staff-office'].at, 'desk')
})

test('Pause motion with an unruled report: shown standing at the head desk at once, no walk', () => {
  const r = withReport([reportEv(T0)], 'submitted')
  const f = officeFrame(r, T0 + 1000, { paused: true })
  assert.equal(f.active, null)
  assert.equal(f.agents['staff-office'].at, 'head')
})

test('a report to another head writes two report events (the real one and the CLI warning): one walk, not two (qa-r3 LF1)', () => {
  const r = run()
  const real = { at: iso(T0), kind: 'report', agent: 'staff-office', to: 'mgr', level: 'ok', msg: 'staff-office -> mgr: built it' }
  const twin = { at: iso(T0), kind: 'report', agent: 'staff-office', to: 'mgr', level: 'warn', msg: 'staff-office reported to mgr, not its own head th-office' }
  assert.equal(eventToTrip(twin, r.agents), null, 'the warning twin moves nobody')
  const trips = scheduleTrips([real, twin], r.agents)
  assert.equal(trips.length, 1)
  assert.equal(trips[0].to, 'desk:mgr')
})

test('hire -> through the front door to the desk', () => {
  const r = run()
  const trip = eventToTrip({ at: iso(T0), kind: 'hire', agent: 'staff-rooms', level: 'ok', msg: 'joined' }, r.agents)
  assert.equal(trip.kind, 'enter')
  assert.equal(trip.from, 'door')
  assert.equal(trip.to, 'desk:staff-rooms')
  assert.equal(trip.durationMs, ENTER_MS)
})

test('a head who is not on the roster: the walk goes to the stairs, never to an invented desk', () => {
  const r = run()
  const trip = eventToTrip(reportEv(T0, 'th-office', 'someone-upstairs'), r.agents)
  assert.equal(trip.to, 'stairs')
})

test('no other event kind moves anybody: ask, answer, checkpoint, log, model, msg, phase, plan, reply, run, status, task', () => {
  const r = run()
  for (const kind of ['ask', 'answer', 'checkpoint', 'log', 'model', 'msg', 'phase', 'plan', 'reply', 'run', 'status', 'task', 'meeting', 'meeting:close']) {
    assert.equal(eventToTrip({ at: iso(T0), kind, agent: 'staff-office', level: 'info', msg: 'x' }, r.agents), null, kind)
  }
  // unknown agents and garbage never move anyone either
  assert.equal(eventToTrip(reportEv(T0, 'ghost', 'th-office'), r.agents), null)
  assert.equal(eventToTrip({ at: 'not a date', kind: 'report', agent: 'staff-office', to: 'th-office', msg: '' }, r.agents), null)
})

// ------------------------------------------------------------ one motion slot

test('one slot: two reports at once play one after the other, never together', () => {
  const r = run()
  const trips = scheduleTrips([reportEv(T0, 'staff-office'), reportEv(T0, 'staff-rooms')], r.agents)
  assert.equal(trips.length, 2)
  assert.equal(trips[0].start, T0)
  assert.equal(trips[1].start, trips[0].end, 'the second waits for the slot')
  // at every instant at most one trip is active
  for (let t = T0; t < trips[1].end + 500; t += 250) {
    const live = trips.filter((x) => !x.dropped && x.start <= t && t < x.end)
    assert.ok(live.length <= 1, `two walking at ${t - T0}ms`)
  }
})

test(`past ${BATCH_PAST} waiting, a trip is dropped (shown at rest), not queued into a parade`, () => {
  const r = run()
  const hires = r.agents.map((a) => ({ at: iso(T0), kind: 'hire', agent: a.id, level: 'ok', msg: 'joined' }))
  const trips = scheduleTrips(hires, r.agents)
  const played = trips.filter((t) => !t.dropped)
  assert.equal(played.length, BATCH_PAST + 1, 'one walking + BATCH_PAST waiting')
  assert.ok(trips.some((t) => t.dropped))
})

test('activeTrip: mid-walk gives a fraction between 0 and 1; before and after give nothing', () => {
  const r = run()
  const trips = scheduleTrips([reportEv(T0)], r.agents)
  assert.equal(activeTrip(trips, T0 - 1), null)
  const mid = activeTrip(trips, T0 + WALK_UP_MS / 2)
  assert.ok(mid && mid.t > 0.4 && mid.t < 0.6, JSON.stringify(mid))
  assert.equal(activeTrip(trips, T0 + WALK_UP_MS + 1), null)
})

// ------------------------------------------------------------ lamps

test('chamber lamp: off with no open ask, on with one, red when any open ask is risky', () => {
  const ask = (risky, state = 'open') => ({ id: 'a', at: iso(T0), agent: 'x', question: 'q', detail: '', options: [], tags: '', risky, state, answer: null, answeredBy: null, answeredAt: null })
  assert.equal(lampState([]).lamp, 'off')
  assert.equal(lampState([ask(false, 'answered')]).lamp, 'off')
  assert.deepEqual(lampState([ask(false)]), { lamp: 'on', open: 1, risky: 0 })
  assert.deepEqual(lampState([ask(false), ask(true)]), { lamp: 'red', open: 2, risky: 1 })
})

// ------------------------------------------------------------ the freeze property

const strip = (f) => ({ ...f, clock: null })

test('FROZEN: same state file, clock 20s apart -> every pose identical, only the clock differs', () => {
  const r = run([reportEv(T0 - 600_000), verdictEv(T0 - 500_000, 'rejected')])
  const a = officeFrame(r, T0, { paused: false })
  const b = officeFrame(r, T0 + 20_000, { paused: false })
  assert.notDeepEqual(a.clock, b.clock, 'the clock itself must move')
  assert.deepEqual(strip(a), strip(b))
})

test('...and the same comparison FAILS when an agent changes state (the check can fail)', () => {
  const r1 = run()
  const r2 = run()
  r2.agents = r2.agents.map((x) => (x.id === 'staff-office' ? { ...x, state: 'done' } : x))
  assert.notDeepEqual(strip(officeFrame(r1, T0, {})), strip(officeFrame(r2, T0 + 20_000, {})))
})

test('...and it FAILS during a walk: two instants inside a report trip differ', () => {
  const r = run([reportEv(T0)])
  const a = officeFrame(r, T0 + 1000, {})
  const b = officeFrame(r, T0 + 2000, {})
  assert.notDeepEqual(strip(a), strip(b))
  assert.equal(a.agents['staff-office'].at, 'walking')
  assert.equal(a.agents['staff-office'].trip.kind, 'up')
})

test('mid-walk back after a rejection: the agent is walking home carrying "sent back"', () => {
  const r = run([reportEv(T0 - 60_000), verdictEv(T0, 'changes-requested')])
  const f = officeFrame(r, T0 + WALK_BACK_MS / 2, {})
  const s = f.agents['staff-office']
  assert.equal(s.at, 'walking')
  assert.equal(s.trip.kind, 'back')
  assert.equal(s.trip.carrying, 'sent back')
})

test('Pause motion (WCAG 2.2.2): no trip is ever active; everyone shows at rest', () => {
  const r = run([reportEv(T0)])
  const f = officeFrame(r, T0 + 1000, { paused: true })
  assert.equal(f.agents['staff-office'].at, 'desk')
  assert.equal(f.active, null)
})

// th-office, Rafiul 29 Dec 07:29 ("finished people must stay seated in the office"): this
// test used to assert the opposite (done -> pose 'away', present false, an empty desk).
test('done -> still seated at the desk, finished: the agent is drawn at the desk', () => {
  const f = officeFrame(run(), T0, {})
  assert.equal(f.agents['staff-rooms'].pose, 'finished')
  assert.equal(f.agents['staff-rooms'].present, true)
  assert.equal(f.agents['staff-rooms'].at, 'desk')
  assert.equal(f.agents['staff-office'].present, true)
})

test('no invented office life: the only poses that exist are the ones bound to a state', () => {
  const allowed = new Set(['typing', 'checking', 'standing', 'stuck', 'away', 'failed', 'seated', 'quiet', 'finished'])
  const r = run([reportEv(T0 - 9000), verdictEv(T0 - 3000, 'rejected')])
  for (let t = T0 - 10_000; t < T0 + 10_000; t += 500) {
    for (const p of Object.values(officeFrame(r, t, {}).agents)) {
      assert.ok(allowed.has(p.pose), p.pose)
      assert.ok(!/lunch|coffee|break|chat|wander/i.test(JSON.stringify(p)), JSON.stringify(p))
    }
  }
})

// ------------------------------------------------------------ path geometry

test('pointAlong: ends at the endpoints, moves monotonically along a polyline', () => {
  const path = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }]
  assert.deepEqual(pick(pointAlong(path, 0)), { x: 0, z: 0 })
  assert.deepEqual(pick(pointAlong(path, 1)), { x: 4, z: 3 })
  const half = pointAlong(path, 0.5) // total length 7, half = 3.5 along the first leg
  assert.ok(Math.abs(half.x - 3.5) < 1e-9 && half.z === 0, JSON.stringify(half))
})
const pick = (p) => ({ x: Math.round(p.x * 1e6) / 1e6, z: Math.round(p.z * 1e6) / 1e6 })

// ------------------------------------------------------------ floors from data (T14.1)

const company = {
  departments: [
    { id: 'executive', name: 'Executive', floor: 1 },
    { id: 'engineering', name: 'Engineering', floor: 7 },
    { id: 'design', name: 'Design', floor: 8 },
  ],
  employees: [],
}

test('one floor now: the whole run roster on it, every desk carrying floor and department', () => {
  const [floor, ...rest] = buildFloors(company, run(), { group: 'run' })
  assert.equal(rest.length, 0)
  assert.equal(floor.headcount, 6)
  assert.equal(floor.desks.length, 6)
  for (const d of floor.desks) {
    assert.ok(Number.isInteger(d.floor), `${d.agentId} floor`)
    assert.ok(typeof d.department === 'string', `${d.agentId} department`)
    assert.match(d.label, / · /, 'labelled name · project')
  }
})

test('floors are data: grouped by department, the run gives one floor per department present', () => {
  const floors = buildFloors(company, run(), { group: 'department' })
  assert.deepEqual(floors.map((f) => [f.number, f.headcount]), [[1, 2], [7, 1], [8, 3]])
  // and writing one more department into the data adds a floor with no renderer change
  const r = run()
  r.agents.push(agent('qa-x', 'qa', 'mgr', 'working', { department: 'operations', floor: 11 }))
  const more = buildFloors({ ...company, departments: [...company.departments, { id: 'operations', name: 'Operations', floor: 11 }] }, r, { group: 'department' })
  assert.deepEqual(more.map((f) => f.number), [1, 7, 8, 11])
})

test('desks sit on a grid from data: no two desks overlap, at 2 agents and at 14', () => {
  for (const n of [2, 14]) {
    const agents = [agent('h', 'tech-head', null, 'working')]
    for (let i = 1; i < n; i++) agents.push(agent(`s${i}`, 'staff', 'h'))
    const [f] = buildFloors(company, run([], [], agents), { group: 'run' })
    assert.equal(f.desks.length, n)
    for (let i = 0; i < f.desks.length; i++) for (let j = i + 1; j < f.desks.length; j++) {
      const a = f.desks[i], b = f.desks[j]
      const apart = Math.abs(a.x - b.x) >= 1.4 || Math.abs(a.z - b.z) >= 1.4
      assert.ok(apart, `${a.agentId} and ${b.agentId} overlap at n=${n}`)
    }
    for (const d of f.desks) assert.ok(d.x > 0 && d.x < f.size.w && d.z > 0 && d.z < f.size.d, `${d.agentId} off the floor`)
  }
})

test('a walk path runs from the staff desk to the head desk on that floor', () => {
  const [f] = buildFloors(company, run(), { group: 'run' })
  const p = pathBetween(f, 'desk:staff-office', 'desk:th-office')
  const s = f.desks.find((d) => d.agentId === 'staff-office').stand
  const h = f.desks.find((d) => d.agentId === 'th-office').visit
  assert.deepEqual(pick(p[0]), pick(s))
  assert.deepEqual(pick(p[p.length - 1]), pick(h))
  assert.ok(p.length >= 2)
})

test('room slots: the zones staff-rooms extends are named and on the floor', () => {
  const [f] = buildFloors(company, run(), { group: 'run' })
  const ids = f.zones.map((z) => z.id)
  for (const id of ['open-floor', 'manager', 'meeting', 'chamber']) assert.ok(ids.includes(id), id)
  assert.ok(Array.isArray(ROOM_SLOTS) && ROOM_SLOTS.length >= 4)
  for (const z of f.zones) assert.ok(z.rect.x1 > z.rect.x0 && z.rect.z1 > z.rect.z0, z.id)
})

// ------------------------------------------------------------ late frames

test('a report whose frame arrives late still walks, from the moment the view first saw it', () => {
  const r = run()
  const ev = reportEv(T0)
  const seen = T0 + 30_000 // the feed delivered it 30s after it was written
  const trips = scheduleTrips([ev], r.agents, () => seen)
  assert.equal(trips[0].start, seen)
  assert.ok(activeTrip(trips, seen + 1000))
  // without the seen time it would have finished before it ever arrived
  assert.equal(activeTrip(scheduleTrips([ev], r.agents), seen + 1000), null)
  // and the frame stays a pure function: same seen map, same answer, still frozen after
  const f1 = officeFrame({ ...r, events: [ev] }, seen + WALK_UP_MS + 5000, { seenAt: () => seen })
  const f2 = officeFrame({ ...r, events: [ev] }, seen + WALK_UP_MS + 25_000, { seenAt: () => seen })
  assert.deepEqual(strip(f1), strip(f2))
})
