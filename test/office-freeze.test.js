// The freeze property across time, not just across 20 seconds (th-office round 1 on
// r2-rooms). With the state file frozen, the office frame at any clock offset must be
// the frame at offset 0 except for the wall clock: 0, 20 s, 61 s, 5 min, 15 min. The clock
// is injected (officeFrame's `now`), so the test never sleeps.
//
// Why several offsets: a "wander every 60 s" mutant (an idle agent who stands up once a
// minute) passes a 0-vs-20 s comparison, because both instants fall in the same minute.
// test/office-mutants.mjs runs that mutant against the old test and this one, plus a
// meeting-on-a-timer mutant that reads Date.now() (caught because Date is mocked too).
//
// r3-life / r3-meeting (staff-life): the frozen state now also holds a person standing
// at a head's desk with an unruled report, an open meeting with three at the table, and
// an order that was carried and walked home. None of them may move in 15 minutes with
// no new event: a walk that starts with no event behind it is what this catches.
// test/office-mutants.mjs adds a head-visit-on-a-timer and a meeting-seat-on-a-timer
// mutant, both of which must die here.
//
// Run: node --test test/office-freeze.test.js

import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { officeFrame, scheduleTrips } from '../dashboard/lib/office/movement.ts'
import { buildFloors } from '../dashboard/lib/office/layout.ts'
import { roomViews, roomTrips, meetingMembers } from '../dashboard/lib/office/rooms.ts'

const T0 = Date.parse('2026-12-29T10:00:00.000Z')
const iso = (ms) => new Date(ms).toISOString()
const OFFSETS = [0, 20_000, 61_000, 5 * 60_000, 15 * 60_000]

function agent(id, role, reportsTo, state, department) {
  return { id, name: id, role, title: id, reportsTo, state, task: '', note: '', skills: [], tools: [], tasks: [],
    etaMinutes: null, etaAt: null, startedAt: iso(T0 - 3600_000), lastBeat: iso(T0 - 60_000),
    reports: [], counts: { done: 0, failed: 0 }, department, designation: null, floor: null }
}

// every rest state on the floor, an old report and send-back, an unruled report (s6 stands
// at th's desk), an open meeting (mgr, th, s2 at the table), an order carried to s3, an
// old question between agents (moves nobody now), an answered ask
const company = { departments: [{ id: 'executive', name: 'Executive', floor: 1 }, { id: 'engineering', name: 'Engineering', floor: 7 }, { id: 'design', name: 'Design', floor: 8 }], employees: [] }
const run = {
  runId: 'r-freeze', project: 'p', agents: [
    agent('commander', 'commander', null, 'working', 'executive'),
    agent('mgr', 'manager', 'commander', 'idle', 'executive'),
    agent('th', 'tech-head', 'mgr', 'idle', 'design'),
    { ...agent('s1', 'staff', 'th', 'working', 'design'), reports: [{ id: 'rep-1', at: iso(T0 - 600_000), to: 'th', summary: 'x', evidence: '', verdict: 'rejected', round: 1 }] },
    agent('s2', 'staff', 'th', 'waiting', 'design'),
    agent('s3', 'staff', 'th', 'blocked', 'design'),
    agent('s4', 'staff', 'th', 'done', 'engineering'),
    agent('s5', 'staff', 'th', 'verifying', 'engineering'),
    { ...agent('s6', 'staff', 'th', 'idle', 'engineering'), reports: [{ id: 'rep-6', at: iso(T0 - 400_000), to: 'th', summary: 'x', evidence: '', verdict: 'submitted', round: 0 }] },
  ],
  meetings: [{ id: 'meet-1', at: iso(T0 - 300_000), calledBy: 'mgr', about: 'Plan the hand-off', with: ['th', 's2'], attendees: ['mgr', 'th', 's2'], state: 'open', closedAt: null, closedBy: null, outcome: null }],
  messages: [{ id: 'm1', at: iso(T0 - 900_000), from: 'th', to: 's2', kind: 'question', question: 'q', answer: null, answeredAt: null, state: 'open' }],
  approvals: [{ id: 'a1', at: iso(T0 - 800_000), agent: 's1', question: 'q', detail: '', options: [], tags: '', risky: false, state: 'answered' }],
  events: [
    { at: iso(T0 - 600_000), kind: 'report', agent: 's1', to: 'th', level: 'ok', msg: 's1 -> th: x' },
    { at: iso(T0 - 500_000), kind: 'verdict', agent: 's1', level: 'fail', msg: "th rejected s1's work: y" },
    { at: iso(T0 - 900_000), kind: 'msg', agent: 's2', level: 'info', msg: 'th asked s2: q' },
    { at: iso(T0 - 400_000), kind: 'report', agent: 's6', to: 'th', level: 'ok', msg: 's6 -> th: x' },
    { at: iso(T0 - 300_000), kind: 'meeting', agent: 'mgr', id: 'meet-1', with: ['mgr', 'th', 's2'], level: 'info', msg: 'mgr called th, s2 into the meeting room: Plan the hand-off' },
    { at: iso(T0 - 200_000), kind: 'msg', agent: 's3', level: 'warn', msg: 'th ordered s3: fix the door' },
  ],
}
const more = (ev) => roomTrips(ev, run)
const strip = (f) => ({ ...f, clock: null })
// The injected clock is also the process clock: Date is mocked to the same instant, so a
// hidden Date.now() read anywhere in the office modules is held to the freeze too.
const picture = (now) => {
  mock.timers.enable({ apis: ['Date'], now })
  try {
    return {
      frame: strip(officeFrame(run, now, { more })),
      rooms: roomViews(buildFloors(company, run, { group: 'run' })[0], run, company),
      meeting: meetingMembers(run),
    }
  } finally { mock.timers.reset() }
}

test('FROZEN at every offset: 0, 20 s, 61 s, 5 min, 15 min -> the same picture; only the clock moves', () => {
  const base = picture(T0)
  const clocks = new Set()
  for (const dt of OFFSETS) {
    assert.deepEqual(picture(T0 + dt), base, `picture changed at +${dt / 1000}s with no event`)
    clocks.add(officeFrame(run, T0 + dt, { more }).clock.iso)
  }
  assert.equal(clocks.size, OFFSETS.length, 'the wall clock itself moved at every offset')
})

test('the frozen picture is the real one: s6 at the head desk, three at the table, s3 back at its own desk', () => {
  const f = officeFrame(run, T0, { more })
  assert.equal(f.active, null, 'nobody walks with no new event')
  assert.deepEqual(f.atHead, [{ agent: 's6', head: 'th' }])
  assert.equal(f.agents.s6.at, 'head')
  assert.deepEqual(f.meeting, ['mgr', 'th', 's2'])
  for (const id of ['mgr', 'th', 's2']) assert.equal(f.agents[id].at, 'meeting', id)
  for (const id of ['s1', 's3', 's4', 's5', 'commander']) assert.equal(f.agents[id].at, 'desk', id)
})

test('FROZEN at the second of every minute boundary too (59 s, 60 s, 119 s, 120 s)', () => {
  const base = picture(T0)
  for (const dt of [59_000, 60_000, 119_000, 120_000, 179_999, 180_000]) assert.deepEqual(picture(T0 + dt), base, `+${dt}ms`)
})

test('...and the same comparison goes red when a real event lands between two offsets', () => {
  const ev = { at: iso(T0 + 30_000), kind: 'report', agent: 's5', to: 'th', level: 'ok', msg: 's5 -> th: z' }
  const live = { ...run, events: [...run.events, ev] }
  const a = strip(officeFrame(live, T0, { more }))
  const b = strip(officeFrame(live, T0 + 31_000, { more }))
  assert.notDeepEqual(b, a, 'a report 30 s in walks someone at 31 s')
  assert.equal(b.active.trip.agent, 's5')
  // and once the walk is over the floor is still again, at every later offset
  const after = strip(officeFrame(live, T0 + 61_000, { more }))
  for (const dt of [5 * 60_000, 15 * 60_000]) assert.deepEqual(strip(officeFrame(live, T0 + dt, { more })), after)
  // report, send-back, s6's report, three walks into the meeting, the order carried and the
  // walk home, the new report. The old question moves nobody.
  assert.equal(scheduleTrips(live.events, live.agents, undefined, more).filter((t) => !t.dropped).length, 9)
})

test('the one other thing time changes is a real rule: a working agent silent 20 min reads "no beat 20m+"', () => {
  // lastBeat is T0 - 60 s, so the supervisor's line is crossed at T0 + 19 min
  const before = officeFrame(run, T0 + 19 * 60_000 - 1000, { more })
  const after = officeFrame(run, T0 + 19 * 60_000 + 1000, { more })
  assert.equal(before.agents.s1.pose, 'typing')
  assert.equal(after.agents.s1.pose, 'quiet')
  // and nothing else changed across that line
  const rest = (f) => Object.fromEntries(Object.entries(f.agents).filter(([id]) => id !== 's1' && id !== 'commander'))
  assert.deepEqual(rest(after), rest(before))
})
