// M9 rooms, inside the office floor (plan.md M9; BRIEF.md correction: no /rooms).
//
// Run: node --test test/office-rooms.test.js   (or the whole suite: node --test test/*.test.js)
//
// Who is in which room is a pure function of real state:
//   dashboard/lib/office/layout.ts  roomFor(agent, company): which room an agent's desk is in
//   dashboard/lib/office/rooms.ts   who is in the meeting room, the five room views, and
//                                   the walks into and out of the meeting room
// Every "nobody / nothing changes" assertion is paired with the same check going red
// when a real thing changes (MISTAKES.md shape B).

import { test } from 'node:test'
import assert from 'node:assert/strict'

import { buildFloors, pathBetween, roomFor, ROOM_SLOTS } from '../dashboard/lib/office/layout.ts'
import { openExchanges, meetingMembers, roomViews, roomTrips, meetingSeats, ROOM_ORDER } from '../dashboard/lib/office/rooms.ts'
import { scheduleTrips, activeTrip, officeFrame } from '../dashboard/lib/office/movement.ts'
import { POSE_WORD } from '../dashboard/components/character/pose.ts'

const T0 = Date.parse('2026-12-29T10:00:00.000Z')
const iso = (ms) => new Date(ms).toISOString()

const company = {
  departments: [
    { id: 'executive', name: 'Executive', floor: 1, designations: [{ slug: 'delivery-manager', name: 'Delivery Manager' }] },
    { id: 'marketing', name: 'Marketing', floor: 4, designations: [
      { slug: 'content-writer', name: 'Content Writer' }, { slug: 'editor', name: 'Editor' } ] },
    { id: 'engineering', name: 'Engineering', floor: 7, designations: [
      { slug: 'software-developer', name: 'Software Developer' }, { slug: 'architect', name: 'Architect / Technical Head' } ] },
    { id: 'design', name: 'Design', floor: 8, designations: [
      { slug: 'motion', name: 'Motion / Video Editor' }, { slug: 'design-reviewer', name: 'Design Reviewer' } ] },
    { id: 'operations', name: 'Operations', floor: 11, designations: [] },
  ],
  employees: [],
}

function agent(id, role, reportsTo, department, state = 'working', extra = {}) {
  return {
    id, name: id, role, title: id, reportsTo, state, task: '', note: '',
    skills: [], tools: [], tasks: [], etaMinutes: null, etaAt: null,
    startedAt: iso(T0 - 3600_000), lastBeat: iso(T0 - 60_000),
    reports: [], counts: { done: 0, failed: 0 }, department, designation: null, floor: null, ...extra,
  }
}

function roster() {
  return [
    agent('commander', 'commander', null, 'executive'),
    agent('mgr', 'manager', 'commander', 'executive', 'idle'),
    agent('th-office', 'tech-head', 'mgr', 'design', 'verifying'),
    agent('th-sys', 'tech-head', 'mgr', 'engineering', 'idle'),
    agent('staff-rooms', 'staff', 'th-office', 'design'),
    agent('staff-mcp', 'staff', 'th-sys', 'engineering'),
    agent('staff-deploy', 'staff', 'th-sys', 'operations'),
    agent('qa-r2', 'qa', 'mgr', 'engineering', 'idle'),
  ]
}

function run({ agents = roster(), messages = [], events = [] } = {}) {
  return {
    runId: 'r-rooms', project: 'Army command center', projectRoot: '/x', mode: 'existing',
    phase: 'running', objective: '', createdAt: iso(T0 - 7200_000), updatedAt: iso(T0),
    estimate: null, tasks: [], stats: { done: 0, total: 0 },
    control: { autopilot: false, paused: false, stopRequested: false },
    messages, approvals: [], events, agents,
  }
}

const msg = (id, from, to, state = 'open', at = T0, answeredAt = null) =>
  ({ id, at: iso(at), from, to, kind: 'question', question: 'which zone holds the door?', answer: state === 'open' ? null : 'the south wall',
     answeredAt: answeredAt === null ? null : iso(answeredAt), state })
const msgEv = (at, from, to) => ({ at: iso(at), kind: 'msg', agent: to, level: 'info', msg: `${from} asked ${to}: which zone holds the door?` })
const replyEv = (at, to) => ({ at: iso(at), kind: 'reply', agent: to, level: 'ok', msg: `${to} answered: the south wall` })

const floorOf = (r) => buildFloors(company, r, { group: 'run' })[0]
const inside = (p, rect) => p.x > rect.x0 && p.x < rect.x1 && p.z > rect.z0 && p.z < rect.z1

// ------------------------------------------------------------ who sits where

test('roomFor: exec in the manager office, engineering staff and QA in dev, heads stay with their team', () => {
  const a = Object.fromEntries(roster().map((x) => [x.id, x]))
  assert.equal(roomFor(a.commander, company), 'manager')
  assert.equal(roomFor(a.mgr, company), 'manager')
  assert.equal(roomFor(a['staff-mcp'], company), 'dev')
  assert.equal(roomFor(a['qa-r2'], company), 'dev')
  // a tech head sits at the head desk its team's reports walk to, whatever its department
  assert.equal(roomFor(a['th-sys'], company), 'open-floor')
  assert.equal(roomFor(a['staff-rooms'], company), 'open-floor')
  assert.equal(roomFor(a['staff-deploy'], company), 'open-floor')
})

test('roomFor: marketing by department or designation; editor by a designation named Editor in company.json', () => {
  const writer = agent('w', 'staff', 'h', 'marketing', 'working', { designation: 'content-writer' })
  const editor = agent('e', 'staff', 'h', 'marketing', 'working', { designation: 'editor' })
  const motion = agent('m', 'staff', 'h', 'design', 'working', { designation: 'motion' })
  const reviewer = agent('r', 'staff', 'h', 'design', 'working', { designation: 'design-reviewer' })
  const noDept = agent('n', 'staff', 'h', null, 'working', { designation: 'software-developer' })
  assert.equal(roomFor(writer, company), 'marketing')
  assert.equal(roomFor(editor, company), 'editor')
  assert.equal(roomFor(motion, company), 'editor', 'Motion / Video Editor is an editor even though it is in Design')
  assert.equal(roomFor(reviewer, company), 'open-floor')
  assert.equal(roomFor(noDept, company), 'dev', 'the designation index names the department when the row has none')
  // the rule reads company.json: drop the designations and the motion editor goes back to the floor
  const bare = { ...company, departments: company.departments.map((d) => ({ ...d, designations: [] })) }
  assert.equal(roomFor(motion, bare), 'open-floor')
})

// ------------------------------------------------------------ the rooms on the floor

test('all five rooms are on the floor, and dev desks are inside the dev room', () => {
  const f = floorOf(run())
  const ids = f.zones.map((z) => z.id)
  for (const id of ['manager', 'meeting', 'dev', 'marketing', 'editor']) assert.ok(ids.includes(id), id)
  for (const s of ROOM_SLOTS) if (['dev', 'marketing', 'editor'].includes(s.id)) assert.equal(s.placed, true, s.id)
  const dev = f.zones.find((z) => z.id === 'dev')
  assert.deepEqual([...dev.occupants].sort(), ['qa-r2', 'staff-mcp'])
  for (const id of dev.occupants) {
    const d = f.desks.find((k) => k.agentId === id)
    assert.equal(d.zone, 'dev')
    assert.ok(inside(d, dev.rect), `${id} desk inside the dev room`)
  }
  // nobody else's desk is in a room it does not belong to
  for (const d of f.desks) for (const z of f.zones) {
    if (z.kind !== 'glass-room' || z.id === d.zone) continue
    assert.ok(!inside(d, z.rect), `${d.agentId} desk inside ${z.id}`)
  }
  // empty rooms are still there, with nobody in them
  assert.deepEqual(f.zones.find((z) => z.id === 'marketing').occupants, [])
  assert.deepEqual(f.zones.find((z) => z.id === 'editor').occupants, [])
})

test('rooms do not overlap each other or any desk outside them, and stay on the floor', () => {
  const r = run({ agents: [...roster(),
    agent('w1', 'staff', 'mgr', 'marketing'), agent('w2', 'staff', 'mgr', 'marketing'),
    agent('e1', 'staff', 'mgr', 'marketing', 'working', { designation: 'editor' }),
    ...Array.from({ length: 6 }, (_, i) => agent(`dev${i}`, 'staff', 'th-sys', 'engineering'))] })
  const f = floorOf(r)
  const rooms = f.zones.filter((z) => z.kind === 'glass-room')
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    const a = rooms[i].rect, b = rooms[j].rect
    const apart = a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0
    assert.ok(apart, `${rooms[i].id} overlaps ${rooms[j].id}`)
  }
  for (const z of rooms) assert.ok(z.rect.x1 < f.size.w && z.rect.z1 < f.size.d, `${z.id} off the floor`)
  for (let i = 0; i < f.desks.length; i++) for (let j = i + 1; j < f.desks.length; j++) {
    const a = f.desks[i], b = f.desks[j]
    assert.ok(Math.abs(a.x - b.x) >= 1.4 || Math.abs(a.z - b.z) >= 1.4, `${a.agentId} and ${b.agentId} overlap`)
  }
  assert.equal(f.zones.find((z) => z.id === 'dev').occupants.length, 8)
})

test('a report walk from a dev-room desk reaches its head on the team floor', () => {
  const f = floorOf(run())
  const p = pathBetween(f, 'desk:staff-mcp', 'desk:th-sys')
  const s = f.desks.find((d) => d.agentId === 'staff-mcp').stand
  const h = f.desks.find((d) => d.agentId === 'th-sys').visit
  assert.ok(p.length >= 4)
  assert.deepEqual(p[0], s)
  assert.deepEqual(p[p.length - 1], h)
  // it leaves through the dev room's door, not through the glass
  const dev = f.zones.find((z) => z.id === 'dev')
  assert.ok(p.some((q) => Math.abs(q.x - dev.doorX) < 1e-9 && q.z > dev.rect.z1), 'passes the doorway')
})

// ------------------------------------------------------------ the meeting room

// r3-meeting: the meeting room is filled by `army meeting` (army.json meetings[]), never
// by a message between agents any more.
const meeting = (id, attendees, state = 'open', at = T0) =>
  ({ id, at: iso(at), calledBy: attendees[0], about: 'Plan the hand-off', with: attendees.slice(1), attendees, state,
     closedAt: state === 'open' ? null : iso(at + 60_000), closedBy: state === 'open' ? null : attendees[0], outcome: state === 'open' ? null : 'agreed' })
const meetEv = (at, id, attendees, kind = 'meeting') =>
  ({ at: iso(at), kind, agent: attendees[0], id, with: attendees, level: 'info', msg: `${attendees[0]} called ${attendees.slice(1).join(', ')} into the meeting room: Plan the hand-off` })
const orderEv = (at, from, to) => ({ at: iso(at), kind: 'msg', agent: to, level: 'warn', msg: `${from} ordered ${to}: move the door` })

test('meeting: empty with no open meeting; an open meeting seats everyone it names, caller first', () => {
  assert.deepEqual(meetingMembers(run()), [])
  const r = run()
  r.meetings = [meeting('meet-1', ['mgr', 'th-office', 'staff-rooms'])]
  assert.deepEqual(meetingMembers(r), ['mgr', 'th-office', 'staff-rooms'])
})

test('meeting: an open msg between two agents no longer seats anyone; a closed meeting, a finished or unknown attendee neither', () => {
  assert.deepEqual(meetingMembers(run({ messages: [msg('m1', 'th-office', 'staff-rooms')] })), [], 'a question is not a meeting')
  assert.equal(openExchanges(run({ messages: [msg('m1', 'th-office', 'staff-rooms')] })).length, 1, 'still counted as an exchange')
  const closed = run(); closed.meetings = [meeting('meet-1', ['mgr', 'th-office'], 'closed')]
  assert.deepEqual(meetingMembers(closed), [])
  const agents = roster().map((a) => (a.id === 'staff-rooms' ? { ...a, state: 'done' } : a))
  const done = run({ agents }); done.meetings = [meeting('meet-1', ['mgr', 'staff-rooms', 'nobody-here'])]
  assert.deepEqual(meetingMembers(done), ['mgr'], 'a done agent has left; an id not on this run is skipped')
})

test('meeting seats: one per member, all inside the meeting room, none shared', () => {
  const f = floorOf(run())
  const z = f.zones.find((q) => q.id === 'meeting')
  const seats = meetingSeats(z, 6)
  assert.equal(seats.length, 6)
  for (const s of seats) assert.ok(inside(s, z.rect))
  assert.equal(new Set(seats.map((s) => `${s.x},${s.z}`)).size, 6)
})

// ------------------------------------------------------------ the five views, in words

test('roomViews: five rooms in order, each naming who is in it from state or saying it is empty', () => {
  const r = run()
  const views = roomViews(floorOf(r), r, company)
  assert.deepEqual(views.map((v) => v.id), ROOM_ORDER)
  assert.deepEqual(ROOM_ORDER, ['manager', 'meeting', 'dev', 'marketing', 'editor'])
  const by = Object.fromEntries(views.map((v) => [v.id, v]))
  assert.deepEqual(by.manager.occupants.map((o) => o.id), ['commander', 'mgr'])
  assert.deepEqual(by.dev.occupants.map((o) => o.id).sort(), ['qa-r2', 'staff-mcp'])
  assert.equal(by.dev.occupants.find((o) => o.id === 'staff-mcp').department, 'Engineering')
  assert.equal(by.dev.department, 'Engineering')
  for (const id of ['meeting', 'marketing', 'editor']) {
    assert.deepEqual(by[id].occupants, [], id)
    assert.match(by[id].empty, /^Empty/, `${id} says it is empty in words`)
  }
  assert.equal(by.dev.empty, null)
})

test('roomViews: the same state twice is the same picture; one open meeting changes only the meeting room', () => {
  const r = run()
  const f = floorOf(r)
  assert.deepEqual(roomViews(f, r, company), roomViews(f, r, company))
  const r2 = run(); r2.meetings = [meeting('meet-1', ['mgr', 'th-office', 'staff-rooms'])]
  const before = roomViews(f, r, company)
  const after = roomViews(f, r2, company)
  assert.notDeepEqual(after, before)
  const changed = after.filter((v, i) => JSON.stringify(v) !== JSON.stringify(before[i])).map((v) => v.id)
  assert.deepEqual(changed, ['meeting'])
  const meet = after.find((v) => v.id === 'meeting')
  assert.deepEqual(meet.occupants.map((o) => o.id), ['mgr', 'th-office', 'staff-rooms'])
  assert.ok(meet.occupants.every((o) => o.word === 'in the meeting'))
  assert.equal(meet.empty, null)
  assert.match(meet.note, /mgr called it: Plan the hand-off/)
  // and a message between agents changes nothing there now
  const r3 = run({ messages: [msg('m1', 'th-office', 'staff-rooms')] })
  assert.deepEqual(roomViews(f, r3, company), before)
})

// th-office, Rafiul 29 Dec 07:29: a finished person stays seated, so the room still has them in
// it. This test used to assert present false ("named as gone").
test('roomViews: a done agent in a room is still there, seated and finished', () => {
  const agents = roster().map((a) => (a.id === 'staff-mcp' ? { ...a, state: 'done' } : a))
  const r = run({ agents })
  // r3-life: the board's words (components/character/pose.ts POSE_WORD), passed in by the page
  const dev = roomViews(floorOf(r), r, company, POSE_WORD).find((v) => v.id === 'dev')
  const o = dev.occupants.find((x) => x.id === 'staff-mcp')
  assert.equal(o.present, true)
  assert.equal(o.word, 'finished')
  assert.equal(dev.occupants.find((x) => x.id === 'qa-r2').word, 'free')
  assert.equal(dev.occupants.find((x) => x.id === 'qa-r2').present, true)
})

// ------------------------------------------------------------ walks into and out of the meeting room

test('meeting draws one walk in per person at the table; meeting:close draws the same people out', () => {
  const r = run()
  const who = ['mgr', 'th-office', 'staff-rooms']
  r.meetings = [meeting('meet-1', who, 'closed')]
  assert.deepEqual(roomTrips(meetEv(T0, 'meet-1', who), r).map((t) => [t.kind, t.agent, t.from, t.to]), [
    ['meet', 'mgr', 'desk:mgr', 'room:meeting'],
    ['meet', 'th-office', 'desk:th-office', 'room:meeting'],
    ['meet', 'staff-rooms', 'desk:staff-rooms', 'room:meeting'],
  ])
  assert.deepEqual(roomTrips(meetEv(T0 + 60_000, 'meet-1', who, 'meeting:close'), r).map((t) => [t.kind, t.agent, t.from, t.to]), [
    ['leave', 'mgr', 'room:meeting', 'desk:mgr'],
    ['leave', 'th-office', 'room:meeting', 'desk:th-office'],
    ['leave', 'staff-rooms', 'room:meeting', 'desk:staff-rooms'],
  ])
  // without `with` on the event, the record with its id names the people
  const { with: _w, ...bare } = meetEv(T0, 'meet-1', who)
  assert.equal(roomTrips(bare, r).length, 3)
  // ids not on this run are skipped, never invented
  assert.deepEqual(roomTrips(meetEv(T0, 'meet-x', ['mgr', 'ghost']), r).map((t) => t.agent), ['mgr'])
})

test('an order between two agents: the sender carries it to the recipient desk, then walks straight back', () => {
  const r = run()
  const trips = roomTrips(orderEv(T0, 'th-office', 'staff-rooms'), r)
  assert.deepEqual(trips.map((t) => [t.kind, t.agent, t.from, t.to, t.carrying]), [
    ['carry', 'th-office', 'desk:th-office', 'desk:staff-rooms', 'order'],
    ['return', 'th-office', 'desk:staff-rooms', 'desk:th-office', null],
  ])
  const played = scheduleTrips([orderEv(T0, 'th-office', 'staff-rooms')], r.agents, undefined, (ev) => roomTrips(ev, r))
  assert.equal(played[1].start, played[0].end, 'the walk home starts when the carry ends')
  const live = run({ events: [orderEv(T0, 'th-office', 'staff-rooms')] })
  const mid = officeFrame(live, T0 + 1000, { more: (ev) => roomTrips(ev, live) })
  assert.equal(mid.active.trip.kind, 'carry')
  assert.equal(mid.active.trip.agent, 'th-office')
  const home = officeFrame(live, T0 + 1000 + 4200, { more: (ev) => roomTrips(ev, live) })
  assert.equal(home.active.trip.kind, 'return')
  assert.equal(officeFrame(live, T0 + 2 * 4200 + 1, { more: (ev) => roomTrips(ev, live) }).agents['th-office'].at, 'desk')
})

test('nothing else walks: a question, a reply, Rafiul\'s order, a self-order, an unknown agent, other kinds', () => {
  const r = run({ messages: [msg('m1', 'th-office', 'staff-rooms', 'answered', T0, T0 + 60_000)] })
  assert.deepEqual(roomTrips(msgEv(T0, 'th-office', 'staff-rooms'), r), [], 'a question')
  assert.deepEqual(roomTrips(replyEv(T0 + 60_000, 'staff-rooms'), r), [], 'a reply')
  assert.deepEqual(roomTrips(orderEv(T0, 'rafiul', 'mgr'), r), [], 'Rafiul is not on the floor')
  assert.deepEqual(roomTrips(orderEv(T0, 'mgr', 'mgr'), r), [], 'to oneself')
  assert.deepEqual(roomTrips(orderEv(T0, 'ghost', 'mgr'), r), [], 'not on this run')
  for (const kind of ['status', 'log', 'checkpoint', 'task', 'ask', 'answer', 'report', 'verdict']) {
    assert.deepEqual(roomTrips({ at: iso(T0), kind, agent: 'staff-rooms', msg: 'th-office ordered staff-rooms: x', with: ['mgr'] }, r), [], kind)
  }
})

test('the meeting walks go through the one motion slot, seat people only once they arrive, and stop on Pause motion', () => {
  const who = ['mgr', 'th-office', 'staff-rooms']
  const r = run({ events: [meetEv(T0, 'meet-1', who)] })
  r.meetings = [meeting('meet-1', who)]
  const more = (ev) => roomTrips(ev, r)
  const trips = scheduleTrips(r.events, r.agents, undefined, more)
  assert.equal(trips.length, 3)
  assert.ok(trips[1].start >= trips[0].end && trips[2].start >= trips[1].end, 'one at a time')
  const early = officeFrame(r, T0 + 100, { more })
  assert.equal(early.active.trip.kind, 'meet')
  assert.deepEqual(early.meeting, [], 'nobody is at the table before they have walked there')
  const later = officeFrame(r, trips[2].end + 1, { more })
  assert.deepEqual(later.meeting, who)
  for (const id of who) assert.equal(later.agents[id].at, 'meeting', id)
  const paused = officeFrame(r, T0 + 100, { more, paused: true })
  assert.equal(paused.active, null)
  assert.deepEqual(paused.meeting, who, 'paused: at the table at once, no walk')
  // and without the room binding the same events move nobody: the binding is the only cause
  assert.equal(scheduleTrips(r.events, r.agents).length, 0)
})

test('meeting:close -> the table empties as each walk out plays; nobody stays seated after the last one', () => {
  const who = ['mgr', 'th-office', 'staff-rooms']
  const r = run({ events: [meetEv(T0, 'meet-1', who), meetEv(T0 + 60_000, 'meet-1', who, 'meeting:close')] })
  r.meetings = [meeting('meet-1', who, 'closed')]
  const more = (ev) => roomTrips(ev, r)
  const out = scheduleTrips(r.events, r.agents, undefined, more).filter((t) => t.kind === 'leave')
  const first = officeFrame(r, out[0].start + 100, { more })
  assert.equal(first.agents.mgr.at, 'walking')
  assert.deepEqual(first.meeting, ['th-office', 'staff-rooms'], 'the others wait at the table for the slot')
  const done = officeFrame(r, out[2].end + 1, { more })
  assert.deepEqual(done.meeting, [])
  for (const id of who) assert.equal(done.agents[id].at, 'desk', id)
})

test('the room list follows where people are now: at the table, at a head desk, or walking in (qa-r3 LF12)', () => {
  const who = ['mgr', 'th-office', 'staff-rooms']
  const r = run({ events: [meetEv(T0, 'meet-1', who)] })
  r.meetings = [meeting('meet-1', who)]
  // qa-r2 has an unruled report to mgr: it stands at mgr's desk
  r.agents = r.agents.map((a) => (a.id === 'qa-r2' ? { ...a, reports: [{ id: 'rp', at: iso(T0 - 1000), to: 'mgr', summary: 'x', evidence: '', verdict: 'submitted', round: 0 }] } : a))
  const more = (ev) => roomTrips(ev, r)
  const f = floorOf(r)
  const trips = scheduleTrips(r.events, r.agents, undefined, more)
  const view = (now) => {
    const frame = officeFrame(r, now, { more })
    return Object.fromEntries(roomViews(f, r, company, POSE_WORD, frame.agents).map((v) => [v.id, v]))
  }
  // first walk under way: nobody seated yet, the meeting room counts nobody
  const early = view(T0 + 100)
  const meetEarly = early.meeting.occupants
  assert.equal(meetEarly.filter((o) => o.present).length, 0, 'counted before arriving')
  assert.ok(meetEarly.every((o) => o.word === 'on the way to the meeting'))
  assert.equal(early.manager.occupants.find((o) => o.id === 'mgr').word, 'walking to the meeting room')
  assert.equal(early.manager.occupants.find((o) => o.id === 'mgr').present, false)
  // standing at the head desk: away from the dev room, said in words, not counted there
  const qa = early.dev.occupants.find((o) => o.id === 'qa-r2')
  assert.equal(qa.present, false)
  assert.equal(qa.word, "at mgr's desk with a report")
  // all three arrived: three counted at the table, each away from their home room
  const late = view(trips[2].end + 1)
  assert.deepEqual(late.meeting.occupants.filter((o) => o.present).map((o) => o.id), who)
  const home = late.manager.occupants.find((o) => o.id === 'mgr')
  assert.deepEqual([home.present, home.word], [false, 'in the meeting room'])
  // someone at their desk is still shown in the board's words
  assert.equal(late.dev.occupants.find((o) => o.id === 'staff-mcp').word, 'working')
})

// th-office, Rafiul 29 Dec 07:29: a room where everyone has finished is not empty; they are
// sitting there. The old rule printed "Empty: everyone here is done" over seated people.
test('roomViews: a room whose people have all finished is not empty and says nothing of the kind', () => {
  const agents = roster().map((a) => (a.id === 'staff-mcp' || a.id === 'qa-r2' ? { ...a, state: 'done' } : a))
  const r = run({ agents })
  const dev = roomViews(floorOf(r), r, company, POSE_WORD).find((v) => v.id === 'dev')
  assert.deepEqual(dev.occupants.map((o) => [o.id, o.present]).sort(), [['qa-r2', true], ['staff-mcp', true]])
  assert.equal(dev.empty, null)
  assert.doesNotMatch(JSON.stringify(dev), /everyone here is done/)
})

test('a room whose people are all finished is not empty, and counts them (Rafiul 29 Dec 07:29)', () => {
  const agents = roster().map((a) => (['staff-mcp', 'qa-r2'].includes(a.id) ? { ...a, state: 'done' } : a))
  const r = run({ agents })
  const dev = roomViews(floorOf(r), r, company, POSE_WORD).find((v) => v.id === 'dev')
  assert.equal(dev.empty, null)
  assert.deepEqual(dev.occupants.filter((o) => o.present).map((o) => o.id).sort(), ['qa-r2', 'staff-mcp'])
  assert.ok(dev.occupants.every((o) => o.word === 'finished'))
  // and no live state is drawn as 'away' any more: away is only where a person is
  const f = officeFrame(r, T0, {})
  for (const id of ['staff-mcp', 'qa-r2']) assert.deepEqual([f.agents[id].pose, f.agents[id].at, f.agents[id].present], ['finished', 'desk', true], id)
})
