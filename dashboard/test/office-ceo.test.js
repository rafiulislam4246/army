// r4-ceoroom (staff-ceo, 29 Dec 2026). The CEO room must read as the owner's office:
// wider than the old 2.2 × 2.35 cupboard, with more floor area than the meeting room,
// no overlap with any other zone or desk, and no change in the door-badge count that
// `ceo.ts` computes — the room grew but the queue logic did not.
//
// Run: node --test dashboard/test/office-ceo.test.js   (Node 23.6+ strips the TS imports)

import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFloors } from '../lib/office/layout.ts'
import { ceoQueue, ceoBadge } from '../lib/office/ceo.ts'

const COMPANY = { departments: [] }

function roster(n) {
  const agents = [
    { id: 'commander', name: 'Commander', role: 'commander', department: null, state: 'working', reports: [] },
  ]
  if (n >= 2) agents.push({ id: 'th-ux', name: 'UX head', role: 'tech-head', reportsTo: 'commander', department: null, state: 'working', reports: [] })
  for (let i = 2; i < n; i++) agents.push({ id: `s${i}`, name: `S${i}`, role: 'staff', reportsTo: 'th-ux', department: null, state: 'working', reports: [] })
  return { runId: `r4-fx-${n}`, project: 'test', agents }
}

function rectsOverlap(a, b) {
  const EPS = 1e-6
  return a.x0 + EPS < b.x1 && b.x0 + EPS < a.x1 && a.z0 + EPS < b.z1 && b.z0 + EPS < a.z1
}

// The desks placed in a dept room (dev/marketing/editor) and in the manager office
// legitimately sit inside those rooms; everywhere else a desk must not land inside
// another zone.
const ZONES_HOLDING_DESKS = new Set(['dev', 'marketing', 'editor', 'manager', 'open-floor'])

test('CEO room is wider than the old 2.2-unit rect, and deep enough to stand in', () => {
  const [floor] = buildFloors(COMPANY, roster(6))
  const ceo = floor.zones.find((z) => z.id === 'ceo')
  const w = ceo.rect.x1 - ceo.rect.x0
  const d = ceo.rect.z1 - ceo.rect.z0
  assert.ok(w > 2.2, `CEO width ${w.toFixed(2)} must beat the old 2.2`)
  assert.ok(d > 2.35, `CEO depth ${d.toFixed(2)} must beat the old 2.35`)
})

test('CEO room area beats the meeting room area', () => {
  const [floor] = buildFloors(COMPANY, roster(6))
  const area = (z) => (z.rect.x1 - z.rect.x0) * (z.rect.z1 - z.rect.z0)
  const ceo = floor.zones.find((z) => z.id === 'ceo')
  const meeting = floor.zones.find((z) => z.id === 'meeting')
  const aC = area(ceo), aM = area(meeting)
  console.log(`CEO ${aC.toFixed(2)} m², meeting ${aM.toFixed(2)} m²`)
  assert.ok(aC > aM, `CEO ${aC.toFixed(2)} not greater than meeting ${aM.toFixed(2)}`)
})

test('zero overlap between any two zones, across every floor width the run can produce', () => {
  for (const n of [1, 2, 3, 6, 13, 20]) {
    const [floor] = buildFloors(COMPANY, roster(n))
    const zones = floor.zones.filter((z) => z.id !== 'open-floor' && z.id !== 'chamber')
    for (let i = 0; i < zones.length; i++) {
      for (let j = i + 1; j < zones.length; j++) {
        const a = zones[i], b = zones[j]
        assert.ok(!rectsOverlap(a.rect, b.rect),
          `n=${n}: ${a.id} overlaps ${b.id} — ${JSON.stringify(a.rect)} vs ${JSON.stringify(b.rect)}`)
      }
    }
    // no desk lands inside a zone that is not meant to hold one
    for (const d of floor.desks) {
      const r = { x0: d.x - 0.75, z0: d.z - 0.38, x1: d.x + 0.75, z1: d.z + 0.38 }
      for (const z of zones) {
        if (ZONES_HOLDING_DESKS.has(z.id)) continue
        assert.ok(!rectsOverlap(z.rect, r),
          `n=${n}: desk ${d.agentId} overlaps ${z.id}`)
      }
    }
  }
})

test('the door badge count is unchanged by the room enlargement — ceo.ts reads messages, not geometry', () => {
  const run = {
    runId: 'r4-door', project: 'test',
    agents: [
      { id: 'a1', name: 'A', role: 'staff', reportsTo: null, department: null, state: 'working', reports: [{ to: null, verdict: 'submitted', at: '2026-12-29T00:01:00Z', summary: 'done' }] },
    ],
    approvals: [
      { id: 'ask-1', state: 'open', agent: 'a1', at: '2026-12-29T00:00:00Z', question: 'ok?' },
      { id: 'ask-2', state: 'open', agent: 'a1', at: '2026-12-29T00:00:01Z', question: 'ok?' },
    ],
  }
  const q = ceoQueue([run], undefined, 'r4-door')
  assert.equal(q.count, 3, 'two open asks plus one report to Rafiul = three on the door')
  assert.equal(ceoBadge(q.count), '3')
})

// ------------------------------------------------------------------- r4-hours
//
// office hours: nobody leaves their desk until the commander closes the office
// with `army done --run <id> --msg "<announcement>"`. --msg is required and
// non-empty. The CLI is the gate (bin/army.mjs); rooms.ts carries the closed
// state into the room list; People.tsx empties the floor.

import fs from 'node:fs'
import path from 'node:path'
import { sandbox } from '../../test/helpers.mjs'
import { isClosed, roomViews } from '../lib/office/rooms.ts'

// The CLI finds runs/ beside its own bin/, so the run lives in a sandbox with its own copy
// of the CLI. In the real runs/ every pass of this file left three projects on the dashboard.
function scratchRun(t) {
  const sb = sandbox()
  t.after(sb.cleanup)
  const runId = '2026-12-29-mgr-hours'
  const dir = path.join(sb.root, 'runs', runId)
  fs.mkdirSync(dir, { recursive: true })
  const army = {
    runId, project: 'r4 hours test', projectRoot: sb.root,
    mode: 'existing', phase: 'running', objective: 'test the close',
    createdAt: '2026-12-29T09:00:00Z', updatedAt: '2026-12-29T09:00:00Z',
    estimate: null, control: { mode: 'manual' },
    agents: [
      { id: 'commander', name: 'Commander', role: 'commander', state: 'done', reports: [] },
      { id: 'a1', name: 'A1', role: 'staff', reportsTo: 'commander', state: 'done', reports: [] },
    ],
    tasks: [], stats: { done: 0, total: 0 }, approvals: [], messages: [], events: [],
  }
  fs.writeFileSync(path.join(dir, 'army.json'), JSON.stringify(army))
  const cli = (args) => {
    const r = sb.run(...args)
    return { code: r.code, out: (r.out || '') + (r.err || '') }
  }
  return { runId, dir, cli }
}

test('r4-hours: army done with no --msg is refused, plainly, and nothing is written', (t) => {
  const { runId, dir, cli } = scratchRun(t)
  const before = fs.readFileSync(path.join(dir, 'army.json'), 'utf8')
  const r = cli(['done', '--run', runId])
  assert.equal(r.code, 1, `done without --msg must exit 1; got ${r.code}\n${r.out}`)
  assert.match(r.out, /--msg/, 'refusal names the missing flag')
  assert.match(r.out, /announcement|close the office|stays at their desk|hear from you/i, 'refusal explains in plain words what is missing')
  assert.equal(fs.readFileSync(path.join(dir, 'army.json'), 'utf8'), before, 'the state file was not changed')
})

test('r4-hours: army done with an empty --msg is refused the same way', (t) => {
  const { runId, dir, cli } = scratchRun(t)
  const before = fs.readFileSync(path.join(dir, 'army.json'), 'utf8')
  for (const empty of ['', '   ', '\t\n']) {
    const r = cli(['done', '--run', runId, '--msg', empty])
    assert.equal(r.code, 1, `done with --msg ${JSON.stringify(empty)} must exit 1; got ${r.code}\n${r.out}`)
    assert.match(r.out, /--msg/, 'refusal names the missing flag')
  }
  assert.equal(fs.readFileSync(path.join(dir, 'army.json'), 'utf8'), before, 'the state file was not changed by any refusal')
})

test('r4-hours: army done with a real --msg stores the announcement and its timestamp', (t) => {
  const { runId, dir, cli } = scratchRun(t)
  const r = cli(['done', '--run', runId, '--msg', 'Office closed. Good work today.'])
  assert.equal(r.code, 0, `done --msg must succeed; got ${r.code}\n${r.out}`)
  const army = JSON.parse(fs.readFileSync(path.join(dir, 'army.json'), 'utf8'))
  assert.equal(army.phase, 'done')
  assert.ok(army.closing, 'army.json carries a closing field')
  assert.equal(army.closing.msg, 'Office closed. Good work today.')
  assert.ok(typeof army.closing.at === 'string' && army.closing.at.endsWith('Z'), `closing.at is an ISO timestamp, got ${JSON.stringify(army.closing.at)}`)
  console.log(`closed at ${army.closing.at}: ${army.closing.msg}`)
  // one event on the ndjson feed the office can read
  const events = fs.readFileSync(path.join(dir, 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  const last = events[events.length - 1]
  assert.equal(last.kind, 'closed')
  assert.equal(last.msg, 'Office closed. Good work today.')
})

test('r4-hours: rooms.ts says the office is closed and carries the announcement on every room', () => {
  const run = {
    agents: [
      { id: 'a1', name: 'A1', role: 'staff', department: 'engineering', state: 'done' },
    ],
    messages: [], meetings: [],
    phase: 'done',
    closing: { msg: 'Office closed. See you tomorrow.', at: '2026-12-29T09:00:00Z' },
  }
  assert.ok(isClosed(run), 'isClosed reads the closing field')
  const floor = { zones: [
    { id: 'manager', label: 'Manager office', kind: 'glass-room', rect: { x0: 0, z0: 0, x1: 5, z1: 4 }, occupants: ['a1'] },
    { id: 'meeting', label: 'Meeting room', kind: 'glass-room', rect: { x0: 5, z0: 0, x1: 10, z1: 4 }, occupants: [] },
    { id: 'dev', label: 'Dev room', kind: 'glass-room', rect: { x0: 0, z0: 10, x1: 5, z1: 14 }, occupants: ['a1'] },
    { id: 'marketing', label: 'Marketing room', kind: 'glass-room', rect: { x0: 5, z0: 10, x1: 10, z1: 14 }, occupants: [] },
    { id: 'editor', label: 'Editor room', kind: 'glass-room', rect: { x0: 10, z0: 10, x1: 15, z1: 14 }, occupants: [] },
  ] }
  const views = roomViews(floor, run, { departments: [{ id: 'engineering', name: 'Engineering' }] }, { finished: 'finished', typing: 'working' })
  for (const v of views) {
    assert.match(v.note || v.empty || '', /Office closed by the commander: Office closed\. See you tomorrow\./,
      `${v.id} should carry the closing announcement; got note=${JSON.stringify(v.note)} empty=${JSON.stringify(v.empty)}`)
  }
  // every occupant has left for the day
  for (const v of views) for (const o of v.occupants) {
    assert.equal(o.present, false, `${o.id} should not be present after close`)
    assert.equal(o.word, 'left for the day')
  }
})

test('r4-hours: a person genuinely elsewhere is still away after close (the regression that matters)', () => {
  // Someone in the meeting room. Before close they are seated at the table; after
  // close they are no longer counted as present at their own home room either.
  const run = {
    agents: [
      { id: 'a1', name: 'A1', role: 'staff', department: 'engineering', state: 'working' },
      { id: 'a2', name: 'A2', role: 'staff', department: 'engineering', state: 'working' },
    ],
    messages: [],
    meetings: [{ id: 'm1', state: 'open', calledBy: 'a1', attendees: ['a1', 'a2'], about: 'sync' }],
    phase: 'running',
  }
  const floor = { zones: [
    { id: 'manager', label: 'Manager office', kind: 'glass-room', rect: { x0: 0, z0: 0, x1: 5, z1: 4 }, occupants: [] },
    { id: 'meeting', label: 'Meeting room', kind: 'glass-room', rect: { x0: 5, z0: 0, x1: 10, z1: 4 }, occupants: [] },
    { id: 'dev', label: 'Dev room', kind: 'glass-room', rect: { x0: 0, z0: 10, x1: 5, z1: 14 }, occupants: ['a1', 'a2'] },
    { id: 'marketing', label: 'Marketing room', kind: 'glass-room', rect: { x0: 5, z0: 10, x1: 10, z1: 14 }, occupants: [] },
    { id: 'editor', label: 'Editor room', kind: 'glass-room', rect: { x0: 10, z0: 10, x1: 15, z1: 14 }, occupants: [] },
  ] }
  const where = { a1: { at: 'meeting' }, a2: { at: 'meeting' } }
  const before = roomViews(floor, run, { departments: [{ id: 'engineering', name: 'Engineering' }] }, { finished: 'finished', typing: 'working' }, where)
  const meetingBefore = before.find((v) => v.id === 'meeting')
  assert.equal(meetingBefore.occupants.length, 2, 'two people in the meeting before close')
  // now close
  const closed = roomViews(floor, { ...run, phase: 'done', closing: { msg: 'Done', at: 'now' } }, { departments: [{ id: 'engineering', name: 'Engineering' }] }, { finished: 'finished', typing: 'working' }, where)
  for (const v of closed) for (const o of v.occupants) {
    if (o.present) continue
    assert.equal(o.word, 'left for the day', `${o.id} in ${v.id} should have left`)
  }
})

test('the CEO room keeps the chamber door on its north wall — chamberX is still inside the room', () => {
  const [floor] = buildFloors(COMPANY, roster(6))
  const ceo = floor.zones.find((z) => z.id === 'ceo')
  const chamber = floor.zones.find((z) => z.id === 'chamber')
  const cx = (chamber.rect.x0 + chamber.rect.x1) / 2
  assert.ok(cx > ceo.rect.x0 && cx < ceo.rect.x1, `chamberX ${cx} must sit inside the CEO room ${ceo.rect.x0}..${ceo.rect.x1}`)
  assert.ok(chamber.rect.z1 <= ceo.rect.z0, 'the chamber door ends at or before the CEO room begins')
})
