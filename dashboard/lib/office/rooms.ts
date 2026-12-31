// M9 rooms: who is in each of the five rooms, in words, from real state. Pure.
//
// The occupancy rules are written once, in the ROOM OCCUPANCY block at the top of
// layout.ts. This file holds the parts that are not desk placement:
//   - the meeting room, filled only by an open meeting (r3-meeting: army.json
//     meetings[], written by `army meeting`, emptied by `army meeting:close`),
//   - roomViews(): the five rooms as the page shows them, every name with its
//     department under it (Agent Village), or "Empty: ..." in words,
//   - roomTrips(): the walks a real event implies beyond movement.ts's own:
//       meeting        everyone at the table walks desk -> meeting room
//       meeting:close  everyone at the table walks meeting room -> desk
//       msg, kind order, agent to agent   the sender carries it to the recipient's
//                                         desk, then walks straight back (r3-life)
//     They go through movement.ts scheduleTrips as MoreTrips, so they share the one
//     motion slot and stop on Pause motion like every other walk.
//   Until r3 an open agent-to-agent msg filled the meeting room. A question between two
//   agents is not a meeting, and Rafiul asked for meetings the manager calls, so a msg
//   no longer seats anyone (openExchanges is kept for the words it still feeds).
//
// Erasable TypeScript only, and type-only imports: test/office-rooms.test.js imports
// this file directly under Node's type stripping.

import type { Agent, ArmyEvent, Company, Meeting, Message, Run } from '../types'
import type { Floor, Rect, Zone, ZoneId } from './layout'
import type { Pt, TripSpec } from './movement'

export const ROOM_ORDER: ZoneId[] = ['manager', 'meeting', 'dev', 'marketing', 'editor']

/** The same walk length as a report walk, so a meeting reads at the same pace. */
export const MEET_MS = 4200
/** Carrying an order there, and the walk home: the same pace again. */
export const CARRY_MS = 4200

const GONE = new Set(['done', 'failed'])

// r4-hours (staff-ceo, 29 Dec): the commander's `done --msg` writes army.closing
// as a real field with its timestamp. When set, the office reads as closed: the
// announcement rides on every room's note, and People.tsx empties the floor.
export interface Closing { msg: string; at: string }
type RunRooms = Pick<Run, 'agents' | 'messages'> & { meetings?: Meeting[]; closing?: Closing | null; phase?: Run['phase'] }

/** Open messages from one agent on this run to another, neither finished. Rafiul's are not meetings. */
export function openExchanges(run: RunRooms): Message[] {
  const by = new Map((run.agents ?? []).map((a) => [a.id, a]))
  return (run.messages ?? []).filter((m) => {
    if (!m || m.state !== 'open') return false
    const a = by.get(m.from), b = by.get(m.to)
    return !!a && !!b && a.id !== b.id && !GONE.has(a.state) && !GONE.has(b.state)
  })
}

/** The run's open meeting, or null. One meeting room, so the CLI refuses a second. */
export function currentMeeting(run: RunRooms): Meeting | null {
  const open = (run.meetings ?? []).filter((m) => m && m.state === 'open')
  return open.length ? open[open.length - 1] : null
}

/** Everyone the open meeting seats, caller first, from army.json meetings[]. Not when
 *  finished or not on this run. Whether they have walked there yet is movement.ts's. */
export function meetingMembers(run: RunRooms): string[] {
  const out: string[] = []
  const by = new Map((run.agents ?? []).map((a) => [a.id, a]))
  for (const id of currentMeeting(run)?.attendees ?? []) {
    const a = by.get(id)
    if (a && !GONE.has(a.state) && !out.includes(id)) out.push(id)
  }
  return out
}

/** Seats round the meeting table (interior.ts draws it): three along each long side. */
export function meetingSeats(zone: Pick<Zone, 'rect'>, n: number): (Pt & { yaw: number })[] {
  const { x0, z0, x1, z1 } = zone.rect
  const cx = (x0 + x1) / 2 + 0.3, cz = (z0 + z1) / 2
  const all: (Pt & { yaw: number })[] = []
  for (const k of [-0.8, 0, 0.8]) {
    all.push({ x: cx + k, z: cz + 0.95, yaw: 0 })        // south side, facing the table (north)
    all.push({ x: cx + k, z: cz - 0.95, yaw: Math.PI })  // north side, facing south
  }
  return all.slice(0, Math.max(0, Math.min(n, all.length)))
}

export interface RoomOccupant {
  id: string
  name: string
  /** The department's name from company.json, shown under the name. */
  department: string
  /** False when the agent's desk in the room is empty (done or failed). */
  present: boolean
  /** The state in words, never colour alone. */
  word: string
}

export interface RoomView {
  id: ZoneId
  label: string
  /** The line under the room name. */
  department: string
  occupants: RoomOccupant[]
  /** "Empty: ..." when nobody is in it, else null. */
  empty: string | null
  /** For the meeting room: what the open exchange is. */
  note: string | null
  rect: Rect | null
}

/** r3-life: agent state -> the pose whose word the board shows (components/character/pose.ts
 *  POSE_WORD, which the caller passes in: this file is imported by Node tests with type
 *  stripping, so it takes the words rather than importing a component module). */
const STATE_POSE: Record<string, string> = {
  working: 'typing', verifying: 'checking', waiting: 'standing', blocked: 'stuck',
  done: 'finished', failed: 'failed', idle: 'seated',
}

/** The five rooms as the page shows them, for one floor. Same input, same output. */
/** Where each person is now, from movement.ts officeFrame's `agents` (at, trip, head). */
export type WhereNow = Record<string, { at: string; head?: string | null; reportsWith?: string[]; trip?: { kind: string } | null }>

/**
 * `where` (qa-r3 LF12): when the page passes the frame, a room lists a person only as
 * present while they are actually in it. Someone in the meeting, at a head's desk, in the
 * CEO room or walking is named in their home room as away, in words, and the meeting room
 * counts only the people who have arrived at the table. Without `where` (tests, old
 * callers) the room follows the state file alone, as before.
 */
/** r4-hours: true while the office is closed (the commander ran `army done --msg`). */
export function isClosed(run: Pick<RunRooms, 'closing' | 'phase'>): boolean {
  return !!(run.closing && run.closing.msg) || run.phase === 'done'
}

export function roomViews(floor: Pick<Floor, 'zones'>, run: RunRooms, company: Pick<Company, 'departments'> | null, words: Record<string, string> = {}, where?: WhereNow): RoomView[] {
  const agents = run.agents ?? []
  const closed = isClosed(run)
  const closingNote = run.closing?.msg ? `Office closed by the commander: ${run.closing.msg}` : (closed ? 'Office closed by the commander' : null)
  const deptName = (id: string | null | undefined) =>
    company?.departments.find((d) => d.id === id)?.name ?? (id || 'No department')
  const nameOf = (id: string | null | undefined) => agents.find((a) => a.id === id)?.name || id || 'their head'
  const away = (a: Agent): string | null => {
    const w = where?.[a.id]
    if (!w) return null
    if (w.at === 'meeting') return 'in the meeting room'
    if (w.at === 'head') return `at ${nameOf(w.head)}'s desk with ${w.reportsWith && w.reportsWith.length > 1 ? `one of ${w.reportsWith.length} reports that wait` : 'a report'}`
    if (w.at === 'ceo') return 'waiting for you in the CEO room'
    if (w.at === 'walking') return w.trip?.kind === 'meet' ? 'walking to the meeting room' : 'away from the desk, walking'
    return null
  }
  const person = (a: Agent, inMeeting = false): RoomOccupant => {
    const gone = inMeeting ? null : away(a)
    // r4-hours: once the office is closed, everybody has left their desk
    if (closed && !inMeeting) {
      return { id: a.id, name: a.name || a.id, department: deptName(a.department), present: false, word: 'left for the day' }
    }
    return {
      id: a.id, name: a.name || a.id, department: deptName(a.department),
      // a finished person is still in their chair (Rafiul, 29 Dec), so still in the room
      present: inMeeting || (!gone && a.state !== 'failed'),
      word: inMeeting ? 'in the meeting' : gone ?? words[STATE_POSE[a.state] ?? ''] ?? a.state,
    }
  }
  const zone = (id: ZoneId) => floor.zones.find((z) => z.id === id) ?? null
  const onFloor = (id: string) => floor.zones.some((z) => z.occupants.includes(id))
  const views: RoomView[] = []
  for (const id of ROOM_ORDER) {
    const z = zone(id)
    if (id === 'meeting') {
      const m = currentMeeting(run)
      const ids = meetingMembers(run).filter(onFloor)
      // with `where`: seated people are present; people still walking in are listed, not counted
      const occ = ids.map((p) => agents.find((a) => a.id === p)!).map((a) => {
        if (!where) return person(a, true)
        const seated = where[a.id]?.at === 'meeting'
        return { ...person(a, true), present: seated, word: seated ? 'in the meeting' : 'on the way to the meeting' }
      })
      const host = m ? agents.find((a) => a.id === m.calledBy) : null
      views.push({
        id, label: 'Meeting room', department: 'Meetings the manager calls',
        occupants: occ,
        empty: closed ? closingNote : (occ.length ? null : 'Empty: no meeting is open'),
        note: closed ? closingNote : (m && occ.length ? `${host?.name || m.calledBy} called it: ${m.about}` : null),
        rect: z?.rect ?? null,
      })
      continue
    }
    const occ = (z?.occupants ?? []).map((p) => agents.find((a) => a.id === p)).filter((a): a is Agent => !!a).map((a) => person(a))
    const dept = id === 'manager' ? 'Executive' : id === 'dev' ? deptName('engineering') : id === 'marketing' ? deptName('marketing') : 'Editors, any department'
    const why = id === 'manager' ? 'no commander or manager on this floor'
      : id === 'editor' ? 'nobody on this floor holds an Editor designation'
      : `nobody on this floor is in ${dept}`
    views.push({
      id, label: z?.label ?? id, department: dept, occupants: occ,
      empty: closed ? closingNote : (occ.length ? null : `Empty: ${why}`),
      note: closed ? closingNote : null,
      rect: z?.rect ?? null,
    })
  }
  return views
}

const MSG_RE = /^(\S+) (asked|ordered) (\S+): /

/**
 * The walks one event implies. Pure.
 *   meeting                -> everyone at the table, caller first, walks desk -> meeting room
 *   meeting:close          -> the same people walk meeting room -> desk
 *   msg kind order, from one agent on this run to another
 *                          -> the sender carries it to the recipient's desk, then walks back
 * A question between agents, a reply, and anything from Rafiul move nobody here.
 * The people come from the event's own `with` list (the CLI writes it), else from the
 * meeting record with the event's id. Ids not on this run are skipped.
 */
export function roomTrips(ev: ArmyEvent, run: RunRooms): TripSpec[] {
  const at = Date.parse(ev.at)
  if (!Number.isFinite(at) || !ev.agent) return []
  const agents = run.agents ?? []
  const on = (id: string | undefined) => !!id && agents.some((a) => a.id === id)
  const cause = { kind: ev.kind, at: ev.at, msg: ev.msg }
  const trip = (kind: 'meet' | 'leave', agent: string): TripSpec => ({
    kind, agent,
    from: kind === 'meet' ? `desk:${agent}` : 'room:meeting',
    to: kind === 'meet' ? 'room:meeting' : `desk:${agent}`,
    carrying: null, durationMs: MEET_MS, eventAt: at, cause,
  })
  if (ev.kind === 'meeting' || ev.kind === 'meeting:close') {
    const rec = ev.id ? (run.meetings ?? []).find((m) => m && m.id === ev.id) : undefined
    const who = Array.isArray(ev.with) ? ev.with : rec?.attendees ?? []
    const seen: string[] = []
    for (const id of who) if (typeof id === 'string' && on(id) && !seen.includes(id)) seen.push(id)
    return seen.map((id) => trip(ev.kind === 'meeting' ? 'meet' : 'leave', id))
  }
  if (ev.kind === 'msg') {
    const m = MSG_RE.exec(ev.msg ?? '')
    if (!m || m[2] !== 'ordered' || m[3] !== ev.agent || m[1] === m[3] || !on(m[1]) || !on(m[3])) return []
    const from = m[1], to = m[3]
    return [
      { kind: 'carry', agent: from, from: `desk:${from}`, to: `desk:${to}`, carrying: 'order', durationMs: CARRY_MS, eventAt: at, cause },
      { kind: 'return', agent: from, from: `desk:${to}`, to: `desk:${from}`, carrying: null, durationMs: CARRY_MS, eventAt: at, cause },
    ]
  }
  return []
}
