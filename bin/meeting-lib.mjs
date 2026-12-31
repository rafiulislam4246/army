// r3-meeting (staff-life): the meeting verbs, `army meeting` and `army meeting:close`.
//
// A meeting is a record in the run state (army.json `meetings[]`), written the same
// way `report` writes `reports[]`, plus one event in events.ndjson. The office reads
// those two and nothing else: people walk to the meeting-room table on the `meeting`
// event, sit there while the record is open, and walk back on `meeting:close`
// (dashboard/lib/office/rooms.ts). A meeting that leaves no record did not happen.
//
//   army meeting --run <id> --called-by <agentId> --about "<one line>" --with <id>,<id>,...
//   army meeting:close --run <id> --id <meetingId> --outcome "<one line>" [--by <agentId>]
//
// Refused, with nothing written:
//   - a caller who is not an agent on this run, or is a person (Rafiul orders a
//     meeting by a message to the manager, from the dashboard), or is staff or QA
//     (a meeting is called by the manager, a head or the commander), or has finished
//   - a --with id that is not an agent on this run, or an attendee who has finished
//   - more people than the meeting table seats (MEETING_SEATS)
//   - a second open meeting on the run: there is one meeting room, so close the first
//   - an --about or --outcome that is empty, more than one line (U+2028/U+2029 count),
//     carries a control character, or is over TEXT_MAX
//   - closing a meeting id the run does not have, or one already closed
//
// Zero dependencies. army.mjs passes in its own state helpers, so this file never
// works out a path of its own and the test sandbox exercises exactly this code.

import { normIdentity, idFlagRefusal } from './answer-guard.mjs'   // r5 (staff-guards, qa-r5 P2): one identity normaliser

/** Seats round the meeting-room table (dashboard/lib/office/rooms.ts meetingSeats). */
export const MEETING_SEATS = 6
/** One line: the about and the outcome are read on the floor and in the feed. */
export const TEXT_MAX = 200

export const HUMAN = new Set(['rafiul', 'human', 'owner', 'ceo', 'me', 'you'])
const CALLERS = new Set(['manager', 'tech-head', 'commander'])
const GONE = new Set(['done', 'failed'])

function given(v) { return typeof v === 'string' && v.trim() !== '' }
/** For echoing stored text in a refusal: control and line-break characters shown as "?". */
function clean(v) { return String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\p{Zl}\p{Zp}]/gu, '?') }

/** The refusal for an --about / --outcome line, or null when it is fine. */
export function lineRefusal(flag, v) {
  if (!given(v)) return `${flag} "<one line>" is required`
  const s = String(v).trim()
  // qa-r3 MT7: U+2028 / U+2029 are line breaks too. MT8: no control characters at all,
  // so terminal escape codes are never stored or echoed back by a refusal.
  // MT7b: every Unicode line or paragraph break (\p{Zl} \p{Zp}, NEL U+0085, VT, FF), and
  // every C0 and C1 control (U+009B is a one-character escape sequence).
  if (/[\r\n\u000b\u000c\u0085\p{Zl}\p{Zp}]/u.test(s)) return `${flag} is one line; it has a line break in it`
  if (/[\u0000-\u001f\u007f-\u009f]/.test(s)) return `${flag} carries a control character (an escape code, tab or similar); write plain text`
  if (s.length > TEXT_MAX) return `${flag} is ${s.length} characters; one line is at most ${TEXT_MAX}`
  return null
}

/** Pure: the meeting a `meeting` command would open, or why it is refused. */
export function planMeeting(army, a, now, id) {
  const agents = Array.isArray(army.agents) ? army.agents : []
  const byId = new Map(agents.map(x => [x.id, x]))
  const caller = given(a['called-by']) ? String(a['called-by']).trim() : null
  if (!caller) return { error: '--called-by <agentId> is required: the manager or head calling the meeting' }
  if (HUMAN.has(normIdentity(caller))) {   // r5 (qa-r5 P2): the shared normaliser
    return { error: `--called-by ${caller} is refused: ${caller} is a person, not an agent. Rafiul asks for a meeting by sending the manager a message from the dashboard.` }
  }
  { const why = idFlagRefusal('--called-by', caller); if (why) return { error: why } }   // r5 round 2: ASCII ids only
  const host = byId.get(caller)
  if (!host) return { error: `--called-by ${caller} is refused: ${caller} is not an agent on this run, and an agent calls meetings only on a run it is on` }
  if (!CALLERS.has(host.role)) return { error: `--called-by ${caller} is refused: ${caller} is ${host.role}. A meeting is called by the manager, a head or the commander.` }
  if (GONE.has(host.state)) return { error: `--called-by ${caller} is refused: ${caller} has finished (${host.state}) and cannot hold a meeting` }

  const about = lineRefusal('--about', a.about)
  if (about) return { error: about }

  if (!given(a.with)) return { error: '--with <id>,<id>,... is required: the agents called into the meeting' }
  const want = String(a.with).split(',').map(s => s.trim()).filter(Boolean)
  if (!want.length) return { error: '--with names nobody: give at least one agent id' }
  const called = []
  for (const w of want) {
    if (HUMAN.has(normIdentity(w))) return { error: `--with ${w} is refused: ${w} is a person, not an agent of this run` }
    { const why = idFlagRefusal('--with', w); if (why) return { error: why } }   // r5 round 2
    const ag = byId.get(w)
    if (!ag) return { error: `--with ${w} is refused: ${w} is not an agent on this run` }
    if (GONE.has(ag.state)) return { error: `--with ${w} is refused: ${w} has finished (${ag.state}); an empty desk cannot be called into a meeting` }
    if (w !== caller && !called.includes(w)) called.push(w)
  }
  if (!called.length) return { error: '--with names only the caller: a meeting needs at least one other agent' }
  const attendees = [caller, ...called]
  if (attendees.length > MEETING_SEATS) {
    return { error: `the meeting room seats ${MEETING_SEATS}; this meeting has ${attendees.length} (the caller and ${called.length} called)` }
  }

  const open = (army.meetings || []).find(m => m && m.state === 'open')
  if (open) return { error: `meeting ${clean(open.id)} ("${clean(open.about)}") is still open and there is one meeting room. Close it first: army meeting:close --run <id> --id ${clean(open.id)} --outcome "..."` }

  const meeting = {
    id,
    at: now,
    calledBy: caller,
    about: String(a.about).trim(),
    with: called,
    attendees,
    state: 'open',
    closedAt: null,
    closedBy: null,
    outcome: null,
  }
  const names = called.map(x => byId.get(x).name || x)
  const event = {
    kind: 'meeting', agent: caller, id, with: attendees, level: 'info',
    msg: `${host.name || caller} called ${names.join(', ')} into the meeting room: ${meeting.about}`,
  }
  return { meeting, event }
}

/** Pure: the close a `meeting:close` command would record, or why it is refused. */
export function planClose(army, a, now) {
  const id = given(a.id) ? String(a.id).trim() : null
  if (!id) return { error: '--id <meetingId> is required: the id `army meeting` printed' }
  const m = (army.meetings || []).find(x => x && x.id === id)
  if (!m) {
    const open = (army.meetings || []).filter(x => x && x.state === 'open').map(x => x.id)
    return { error: `no meeting ${id} on this run. Open meetings: ${open.join(', ') || 'none'}` }
  }
  if (m.state !== 'open') return { error: `meeting ${clean(id)} was already closed at ${clean(m.closedAt)} ("${clean(m.outcome)}"); a meeting closes once` }
  const outcome = lineRefusal('--outcome', a.outcome)
  if (outcome) return { error: outcome }
  let by = m.calledBy
  if (a.by !== undefined) {
    if (!given(a.by)) return { error: '--by needs an agent id' }
    by = String(a.by).trim()
    if (HUMAN.has(normIdentity(by))) return { error: `--by ${by} is refused: ${by} is a person, not an agent of this run` }
    { const why = idFlagRefusal('--by', by); if (why) return { error: why } }   // r5 round 2
    if (!(army.agents || []).some(x => x.id === by)) return { error: `--by ${by} is refused: ${by} is not an agent on this run` }
  }
  const host = (army.agents || []).find(x => x.id === m.calledBy)
  const event = {
    kind: 'meeting:close', agent: m.calledBy, id, with: m.attendees, level: 'ok',
    msg: `${host ? host.name || host.id : m.calledBy}'s meeting is over (${m.about}): ${String(a.outcome).trim()}`,
  }
  return { close: { closedAt: now, closedBy: by, outcome: String(a.outcome).trim() }, event }
}

/**
 * The two commands, bound to army.mjs's own state helpers:
 *   { loadArmy, saveArmy, appendEvent, die, nowIso }
 */
export function meetingCommands(h) {
  const newId = () => `meet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  return {
    meeting(a) {
      const army = h.loadArmy(a.run)
      const r = planMeeting(army, a, h.nowIso(), newId())
      if (r.error) h.die(r.error)
      army.meetings = [...(Array.isArray(army.meetings) ? army.meetings : []), r.meeting]
      h.saveArmy(a.run, army)
      h.appendEvent(a.run, r.event)
      process.stdout.write(`${r.meeting.id}\n`)
    },
    'meeting:close'(a) {
      const army = h.loadArmy(a.run)
      const r = planClose(army, a, h.nowIso())
      if (r.error) h.die(r.error)
      const m = army.meetings.find(x => x.id === String(a.id).trim())
      Object.assign(m, { state: 'closed' }, r.close)
      h.saveArmy(a.run, army)
      h.appendEvent(a.run, r.event)
      process.stdout.write(`${m.id} closed\n`)
    },
  }
}
