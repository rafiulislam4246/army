// r3-meeting (staff-life): `army meeting` and `army meeting:close`, Job 3 check 6.
//
// Every test runs the real CLI in a sandbox copy (helpers.mjs), never the live runs/.
// A refusal must exit 1, say why, and leave army.json and events.ndjson exactly as
// they were: a refused meeting that still wrote a record would walk people anyway.

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sandbox, realTreeSnapshot } from './helpers.mjs'

const before = realTreeSnapshot()
const sb = sandbox()
after(() => sb.cleanup())

const ROSTER = [
  { id: 'mgr', name: 'Manager', role: 'manager', department: 'executive', designation: 'delivery-manager', title: 'Manager', model: 'opus', reportsTo: null, skills: [] },
  { id: 'th-a', name: 'Head A', role: 'tech-head', designation: 'architect', title: 'Head', model: 'opus', reportsTo: 'mgr', skills: [] },
  { id: 'staff-a', name: 'Staff A', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-a', skills: [] },
  { id: 'staff-b', name: 'Staff B', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'th-a', skills: [] },
  { id: 'qa-a', name: 'QA A', role: 'qa', designation: 'qa-analyst-and-tester', title: 'QA', model: 'opus', reportsTo: 'mgr', skills: [] },
]

function fresh() { return sb.newRun({ agents: ROSTER }) }

function files(runId) {
  const dir = path.join(sb.root, 'runs', runId)
  return { army: fs.readFileSync(path.join(dir, 'army.json'), 'utf8'), events: fs.readFileSync(path.join(dir, 'events.ndjson'), 'utf8') }
}

function refused(runId, argv, why) {
  const was = files(runId)
  const r = sb.run(...argv)
  assert.equal(r.code, 1, `expected a refusal, got exit ${r.code}: ${r.out}${r.err}`)
  assert.match(r.err, why)
  const now = files(runId)
  assert.equal(now.army, was.army, 'a refused command wrote army.json')
  assert.equal(now.events, was.events, 'a refused command wrote an event')
  return r
}

function open(runId, ...extra) {
  const r = sb.run('meeting', '--run', runId, '--called-by', 'mgr', '--about', 'Plan the camera hand-off', '--with', 'th-a,staff-a', ...extra)
  assert.equal(r.code, 0, r.err)
  return r.out.trim()
}

// ---- the happy path: the record and the event the office reads --------------------

test('meeting writes an open record into army.json and one meeting event', () => {
  const runId = fresh()
  const id = open(runId)
  assert.match(id, /^meet-[a-z0-9]+-[a-z0-9]{4}$/)
  const army = sb.readRun(runId, 'army.json')
  assert.equal(army.meetings.length, 1)
  const m = army.meetings[0]
  assert.equal(m.id, id)
  assert.equal(m.state, 'open')
  assert.equal(m.calledBy, 'mgr')
  assert.equal(m.about, 'Plan the camera hand-off')
  assert.deepEqual(m.with, ['th-a', 'staff-a'])
  assert.deepEqual(m.attendees, ['mgr', 'th-a', 'staff-a'])
  const ev = sb.events(runId).filter(e => e.kind === 'meeting')
  assert.equal(ev.length, 1)
  assert.equal(ev[0].id, id)
  assert.equal(ev[0].agent, 'mgr')
  assert.deepEqual(ev[0].with, ['mgr', 'th-a', 'staff-a'])
  assert.match(ev[0].msg, /Plan the camera hand-off/)
})

test('meeting:close closes the record with its outcome and writes one close event', () => {
  const runId = fresh()
  const id = open(runId)
  const r = sb.run('meeting:close', '--run', runId, '--id', id, '--outcome', 'The camera lands first')
  assert.equal(r.code, 0, r.err)
  const m = sb.readRun(runId, 'army.json').meetings[0]
  assert.equal(m.state, 'closed')
  assert.equal(m.outcome, 'The camera lands first')
  assert.equal(m.closedBy, 'mgr')
  assert.ok(Date.parse(m.closedAt) >= Date.parse(m.at))
  const ev = sb.events(runId).filter(e => e.kind === 'meeting:close')
  assert.equal(ev.length, 1)
  assert.equal(ev[0].id, id)
  assert.deepEqual(ev[0].with, ['mgr', 'th-a', 'staff-a'])
  assert.match(ev[0].msg, /The camera lands first/)
})

test('a --with that repeats an id or names the caller seats each person once', () => {
  const runId = fresh()
  const r = sb.run('meeting', '--run', runId, '--called-by', 'mgr', '--about', 'Sync', '--with', 'th-a,mgr,th-a,staff-b')
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(sb.readRun(runId, 'army.json').meetings[0].attendees, ['mgr', 'th-a', 'staff-b'])
})

test('a head may call a meeting too', () => {
  const runId = fresh()
  const r = sb.run('meeting', '--run', runId, '--called-by', 'th-a', '--about', 'Review', '--with', 'staff-a,staff-b')
  assert.equal(r.code, 0, r.err)
})

test('after a meeting closes, the room is free for the next one', () => {
  const runId = fresh()
  const id = open(runId)
  assert.equal(sb.run('meeting:close', '--run', runId, '--id', id, '--outcome', 'Done').code, 0)
  const second = open(runId)
  assert.notEqual(second, id)
  assert.equal(sb.readRun(runId, 'army.json').meetings.length, 2)
})

// ---- check 6: the three refusals the brief names ------------------------------------

test('refused: a --with id that is not an agent on the run', () => {
  const runId = fresh()
  refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', 'Sync', '--with', 'th-a,staff-zz'], /--with staff-zz is refused: staff-zz is not an agent on this run/)
})

test('refused: closing a meeting the run does not have', () => {
  const runId = fresh()
  refused(runId, ['meeting:close', '--run', runId, '--id', 'meet-nope-0000', '--outcome', 'x'], /no meeting meet-nope-0000 on this run/)
})

test('refused: an agent calling a meeting for a run it is not on', () => {
  const runA = fresh()
  const runB = sb.newRun({ agents: [
    { id: 'mgr-b', name: 'Other manager', role: 'manager', department: 'executive', designation: 'delivery-manager', title: 'Manager', model: 'opus', reportsTo: null, skills: [] },
    { id: 'staff-x', name: 'Staff X', role: 'staff', designation: 'software-developer', title: 'Builder', model: 'opus', reportsTo: 'mgr-b', skills: [] },
  ] })
  // mgr-b is a real agent, on run B. It cannot call a meeting on run A.
  refused(runA, ['meeting', '--run', runA, '--called-by', 'mgr-b', '--about', 'Sync', '--with', 'th-a'], /mgr-b is not an agent on this run/)
  // nor pull run B's people into a meeting on run A
  refused(runA, ['meeting', '--run', runA, '--called-by', 'mgr', '--about', 'Sync', '--with', 'staff-x'], /staff-x is not an agent on this run/)
  assert.equal(sb.run('meeting', '--run', runB, '--called-by', 'mgr-b', '--about', 'Sync', '--with', 'staff-x').code, 0)
})

// ---- the rest: duplicates, twice, caps, identity ------------------------------------

test('refused: a second open meeting on the same run (one meeting room)', () => {
  const runId = fresh()
  const id = open(runId)
  refused(runId, ['meeting', '--run', runId, '--called-by', 'th-a', '--about', 'Other', '--with', 'staff-b'], new RegExp(`meeting ${id} .* is still open`))
})

test('refused: closing the same meeting twice', () => {
  const runId = fresh()
  const id = open(runId)
  assert.equal(sb.run('meeting:close', '--run', runId, '--id', id, '--outcome', 'First').code, 0)
  refused(runId, ['meeting:close', '--run', runId, '--id', id, '--outcome', 'Second'], /already closed .*a meeting closes once/)
})

test('refused: an --about over the one-line cap, or with a line break, or empty', () => {
  const runId = fresh()
  refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', 'x'.repeat(201), '--with', 'th-a'], /--about is 201 characters; one line is at most 200/)
  refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', 'one\ntwo', '--with', 'th-a'], /--about is one line/)
  refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', '   ', '--with', 'th-a'], /--about "<one line>" is required/)
  assert.equal(sb.run('meeting', '--run', runId, '--called-by', 'mgr', '--about', 'x'.repeat(200), '--with', 'th-a').code, 0)
})

test('refused: a line separator or a control character in --about or --outcome (qa-r3 MT7, MT8)', () => {
  // NUL is not in the list: an argv string cannot carry one (spawn refuses it), so the CLI never sees it.
  const runId = fresh()
  for (const bad of ['one\u2028two', 'one\u2029two', 'red \u001b[31mtext', 'bell\u0007', 'del\u007f', 'tab\there', 'cr\rx']) {
    refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', bad, '--with', 'th-a'], /--about (is one line|carries a control character)/)
  }
  const id = open(runId)
  refused(runId, ['meeting:close', '--run', runId, '--id', id, '--outcome', 'ok \u001b[2J'], /--outcome carries a control character/)
  refused(runId, ['meeting:close', '--run', runId, '--id', id, '--outcome', 'a\u2028b'], /--outcome is one line/)
})

test('refused: NEL, every C1 control and every Unicode line or paragraph break (qa-r3 MT7b)', async () => {
  const { lineRefusal } = await import('../bin/meeting-lib.mjs')
  for (const c of ['\u0085', '\u009b', '\u0080', '\u009f', '\u000b', '\u000c', '\u2028', '\u2029']) {
    assert.ok(lineRefusal('--about', `a${c}b`), `U+${c.codePointAt(0).toString(16).padStart(4, '0')} passed`)
    assert.ok(lineRefusal('--outcome', `a${c}b`), `outcome U+${c.codePointAt(0).toString(16)}`)
  }
  // the whole C1 block, one by one
  for (let k = 0x80; k <= 0x9f; k++) assert.ok(lineRefusal('--about', `a${String.fromCharCode(k)}b`), `U+${k.toString(16)}`)
  // plain text, accents and other scripts still pass
  for (const ok of ['Plan the hand-off', 'Café plan — v2', 'দরজার কাজ আগে', '会议']) assert.equal(lineRefusal('--about', ok), null, ok)
  // and through the CLI, nothing written
  const runId = fresh()
  refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', 'a\u0085b', '--with', 'th-a'], /--about is one line/)
  refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', 'a\u009b31mb', '--with', 'th-a'], /--about carries a control character/)
})

test('a refusal never echoes a stored control character: the still-open refusal quotes a clean about', () => {
  const runId = fresh()
  open(runId)
  const r = refused(runId, ['meeting', '--run', runId, '--called-by', 'th-a', '--about', 'Other', '--with', 'staff-b'], /is still open/)
  assert.doesNotMatch(r.err, /[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/)
})

test('refused: an --outcome over the cap', () => {
  const runId = fresh()
  const id = open(runId)
  refused(runId, ['meeting:close', '--run', runId, '--id', id, '--outcome', 'y'.repeat(201)], /--outcome is 201 characters/)
})

test('refused: a person as the caller, and staff or QA as the caller', () => {
  const runId = fresh()
  refused(runId, ['meeting', '--run', runId, '--called-by', 'rafiul', '--about', 'Sync', '--with', 'th-a'], /rafiul is a person, not an agent/)
  refused(runId, ['meeting', '--run', runId, '--called-by', 'staff-a', '--about', 'Sync', '--with', 'staff-b'], /staff-a is staff\. A meeting is called by the manager, a head or the commander/)
  refused(runId, ['meeting', '--run', runId, '--called-by', 'qa-a', '--about', 'Sync', '--with', 'staff-b'], /qa-a is qa\./)
  refused(runId, ['meeting', '--run', runId, '--about', 'Sync', '--with', 'th-a'], /--called-by <agentId> is required/)
})

test('refused: no one else named, or only the caller', () => {
  const runId = fresh()
  refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', 'Sync'], /--with <id>,<id>,\.\.\. is required/)
  refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', 'Sync', '--with', 'mgr'], /names only the caller/)
})

test('refused: a finished agent, as caller or attendee', () => {
  const runId = fresh()
  assert.equal(sb.run('status', '--run', runId, '--agent', 'staff-b', '--state', 'done', '--task', 'finished').code, 0)
  refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', 'Sync', '--with', 'staff-b'], /staff-b has finished \(done\)/)
})

test('refused: more people than the table seats', () => {
  const big = [ROSTER[0], ...Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, name: `S${i}`, role: 'staff', designation: 'software-developer', title: 'B', model: 'opus', reportsTo: 'mgr', skills: [] }))]
  const runId = sb.newRun({ agents: big })
  refused(runId, ['meeting', '--run', runId, '--called-by', 'mgr', '--about', 'All hands', '--with', 's0,s1,s2,s3,s4,s5'], /the meeting room seats 6; this meeting has 7/)
  assert.equal(sb.run('meeting', '--run', runId, '--called-by', 'mgr', '--about', 'All hands', '--with', 's0,s1,s2,s3,s4').code, 0)
})

test('refused: meeting:close --by someone not on the run', () => {
  const runId = fresh()
  const id = open(runId)
  refused(runId, ['meeting:close', '--run', runId, '--id', id, '--outcome', 'x', '--by', 'nobody'], /--by nobody is refused: nobody is not an agent on this run/)
})

test('refused: an unknown run', () => {
  const r = sb.run('meeting', '--run', 'no-such-run', '--called-by', 'mgr', '--about', 'Sync', '--with', 'th-a')
  assert.equal(r.code, 1)
  assert.match(r.err, /no such run: no-such-run/)
})

test('meeting and meeting:close are listed in help', () => {
  const r = sb.run('help')
  assert.match(r.out, /meeting --run <id> --called-by <agentId> --about "<one line>" --with <id>,<id>/)
  assert.match(r.out, /meeting:close --run <id> --id <meetingId> --outcome "<one line>"/)
})

// ---- check 4: the record shows in /activity and in the drawer's Reports tab ---------
// /activity lists every events.ndjson line (activity/shape.ts activityRows); the drawer's
// Reports tab renders ReportsSection, which lists meetingRows(run) under the reports.

test('the meeting and its close reach /activity with the about line, and the Reports list with its outcome', async () => {
  const { activityRows } = await import('../dashboard/components/sections/activity/shape.ts')
  const { meetingRows } = await import('../dashboard/components/sections/reports/meetings.ts')
  const runId = fresh()
  const id = open(runId)
  const rows = activityRows(sb.events(runId))
  const opened = rows.find(r => r.kind === 'meeting')
  assert.ok(opened, 'a meeting row in /activity')
  assert.match(opened.msg, /Plan the camera hand-off/)
  assert.equal(opened.agent, 'mgr')
  let list = meetingRows(sb.readRun(runId, 'army.json'))
  assert.deepEqual(list.map(m => [m.id, m.open, m.about, m.word]), [[id, true, 'Plan the camera hand-off', 'In the meeting room now']])
  assert.equal(sb.run('meeting:close', '--run', runId, '--id', id, '--outcome', 'The camera lands first').code, 0)
  const closed = activityRows(sb.events(runId)).find(r => r.kind === 'meeting:close')
  assert.match(closed.msg, /The camera lands first/)
  list = meetingRows(sb.readRun(runId, 'army.json'))
  assert.deepEqual(list.map(m => [m.open, m.outcome, m.word]), [[false, 'The camera lands first', 'Closed']])
  assert.deepEqual(meetingRows({}), [], 'a run that never met lists nothing')
})

test('the tests wrote nothing into the real runs/ or roles/', () => {
  const now = realTreeSnapshot()
  assert.deepEqual(now.roles, before.roles)
  assert.deepEqual(now.testRuns, before.testRuns)
})
