// M14 office: the pure event -> movement binding. plan.md T14.9, T14.10, T14.12.
//
// Every movement on the office floor comes from a real CLI event, and nothing in
// this file reads a timer of its own. The page calls officeFrame(run, now) and
// draws exactly what it returns. Feed it the same run twice and the only field
// that differs is `clock`, which is the wall clock and nothing else. That is the
// freeze property, and test/office-movement.test.js holds it, with the paired
// cases that show the same comparison going red when a real change happens.
//
// The binding table, all of it:
//
//   on screen                                   the event behind it
//   ------------------------------------------  ----------------------------------
//   typing at the desk                          status working, lastBeat fresh
//   checking at the desk                        status verifying
//   standing at the desk                        status waiting
//   seated, "blocked" in the bubble             status blocked
//   seated, hands resting, screen dark          status done (Rafiul 29 Dec 07:29: a finished
//                                               person stays in the chair; an empty office
//                                               read as nobody there). 'away' now means only
//                                               genuinely away: walking, meeting, head's desk, CEO room
//   walk UP to the head's desk, report in hand  report
//   standing at the head's desk                 that report still unruled (army.json
//                                               reports[], verdict "submitted")
//   walk BACK from the head's desk              verdict, any: accepted walks back
//                                               empty-handed, a send-back carries
//                                               "sent back" (r3-life)
//   walk to another agent's desk with an order  msg kind order (rooms.ts roomTrips)
//   and straight back                           the same msg event
//   seated at the meeting-room table            an open meeting (army.json meetings[],
//                                               `army meeting`, rooms.ts)
//   walk to / from the meeting room             meeting / meeting:close events
//   through the front door to the desk          hire
//   lamp over the chamber door                  an open ask
//   red lamp                                    an open ask with risky: true
//   walk desk -> CEO room, then wait there      ask (paired with its approvals record, ceo.ts)
//   walk CEO room -> desk                       answer to that ask (ceo.ts)
//   wall clock                                  the real clock
//
// There is no other movement. No lunch, no coffee, no breaks, no idle wandering,
// no chatter, no filler colleagues. An agent never takes a break, so a screen that
// said one did would be lying on the one page whose job is to say what is true.
//
// One motion slot (research.md, T3.6): trips play one at a time. A trip that
// arrives while another walks waits for the slot; past BATCH_PAST waiting, it is
// dropped and the agent simply appears at rest, rather than queueing a parade.
//
// Erasable TypeScript only: test/ imports this file directly under Node's type
// stripping, so the tests and the page run the same code.

import type { Agent, AgentState, ApprovalItem, ArmyEvent, Meeting, Run } from '../types'

export const WALK_UP_MS = 4200
export const WALK_BACK_MS = 4200
export const ENTER_MS = 3000
/** Trips waiting behind the one walking before a new one is dropped. Same as the board's slot. */
export const BATCH_PAST = 3
/** The supervisor flags an agent silent for 20 minutes; past that, "working" is not typing. */
export const STALE_BEAT_MS = 20 * 60_000

export type RestPose =
  | 'typing' | 'checking' | 'standing' | 'stuck' | 'away' | 'failed' | 'seated' | 'quiet' | 'finished'

/** A place on a floor. layout.ts turns these into coordinates and paths. */
export type PlaceKey = `desk:${string}` | `room:${string}` | 'door' | 'stairs'

/** meet / leave: into and out of the meeting room (rooms.ts roomTrips, `army meeting`).
 *  carry / return: an order carried to another agent's desk, and the walk home (rooms.ts).
 *  to-ceo / from-ceo: to the CEO room with an ask and back when answered (ceo.ts ceoTrips). */
export type TripKind = 'up' | 'back' | 'enter' | 'meet' | 'leave' | 'to-ceo' | 'from-ceo' | 'carry' | 'return'

export interface TripSpec {
  kind: TripKind
  agent: string
  from: PlaceKey
  to: PlaceKey
  carrying: 'report' | 'sent back' | 'order' | null
  durationMs: number
  eventAt: number
  /** The event that caused it, so the feed can say why someone is walking. */
  cause: { kind: string; at: string; msg: string }
}

export interface Trip extends TripSpec {
  id: string
  start: number
  end: number
  /** Arrived while the slot was full: shown at rest, never walked. */
  dropped: boolean
}

export interface AgentFrame {
  pose: RestPose
  /** False when the desk is empty (done). */
  present: boolean
  /** 'ceo': standing in the CEO room with an open ask (waitingAtCeo).
   *  'head': standing at a head's desk while the report to that head is unruled (standingAtHeads).
   *  'meeting': seated at the meeting-room table while the meeting is open (seatedInMeeting). */
  at: 'desk' | 'walking' | 'ceo' | 'head' | 'meeting'
  /** With at 'head': whose desk they stand at. Else null. */
  head: string | null
  /** With at 'head': whose ruling each of their open reports waits for, the oldest first. Else empty. */
  reportsWith: string[]
  trip: Trip | null
  /** 0..1 along the trip while walking, else null. */
  t: number | null
  state: AgentState
}

export interface OfficeFrame {
  agents: Record<string, AgentFrame>
  active: { trip: Trip; t: number } | null
  lamp: LampState
  trips: Trip[]
  /** Agents standing in the CEO room now, in the order their asks were filed. */
  waiting: string[]
  /** Agents standing at a head's desk now, with the head: report order, oldest first. */
  atHead: { agent: string; head: string }[]
  /** Agents seated at the meeting-room table now, in the meeting's order. */
  meeting: string[]
  clock: { h: number; m: number; s: number; iso: string } | null
}

export interface LampState { lamp: 'off' | 'on' | 'red'; open: number; risky: number }

// ------------------------------------------------------------ rest poses

export function restPose(agent: Pick<Agent, 'state' | 'lastBeat'>, now: number): RestPose {
  switch (agent.state) {
    case 'working': {
      const beat = agent.lastBeat ? Date.parse(agent.lastBeat) : NaN
      if (Number.isFinite(beat) && now - beat > STALE_BEAT_MS) return 'quiet'
      return 'typing'
    }
    case 'verifying': return 'checking'
    case 'waiting': return 'standing'
    case 'blocked': return 'stuck'
    case 'done': return 'finished'
    case 'failed': return 'failed'
    default: return 'seated'
  }
}

// ------------------------------------------------------------ event -> trip

const VERDICT_RE = /^(\S+) (accepted|rejected|changes-requested) /
/** qa-r3 LF1: a report to a head other than the agent's own writes a second `report`
 *  event, the CLI's warning about it (bin/army.mjs `report`). It is not a second report. */
const REPORT_TWIN_RE = /^\S+ reported to \S+, not its own head /

type RosterAgent = Pick<Agent, 'id' | 'reportsTo'>

/**
 * The binding itself: one CLI event in, one trip or nothing out. Pure.
 * Only report, verdict and hire move anybody here; rooms.ts and ceo.ts add their own.
 */
export function eventToTrip(ev: ArmyEvent, roster: RosterAgent[]): TripSpec | null {
  const at = Date.parse(ev.at)
  if (!Number.isFinite(at) || !ev.agent) return null
  const who = roster.find((a) => a.id === ev.agent)
  if (!who) return null
  const on = (id: string | null | undefined): id is string => !!id && roster.some((a) => a.id === id)
  const headKey = (id: string | null | undefined): PlaceKey => (on(id) ? `desk:${id}` : 'stairs')
  const cause = { kind: ev.kind, at: ev.at, msg: ev.msg }

  if (ev.kind === 'report') {
    if (REPORT_TWIN_RE.test(ev.msg ?? '')) return null
    const head = ev.to ?? who.reportsTo
    return {
      kind: 'up', agent: who.id, from: `desk:${who.id}`, to: headKey(head),
      carrying: 'report', durationMs: WALK_UP_MS, eventAt: at, cause,
    }
  }
  if (ev.kind === 'verdict') {
    // r3-life: the walk home follows every ruling. A send-back carries the stamped
    // paper; an acceptance walks back empty-handed.
    const m = VERDICT_RE.exec(ev.msg ?? '')
    if (!m) return null
    const by = on(m[1]) ? m[1] : who.reportsTo
    return {
      kind: 'back', agent: who.id, from: headKey(by), to: `desk:${who.id}`,
      carrying: m[2] === 'accepted' ? null : 'sent back', durationMs: WALK_BACK_MS, eventAt: at, cause,
    }
  }
  if (ev.kind === 'hire') {
    return {
      kind: 'enter', agent: who.id, from: 'door', to: `desk:${who.id}`,
      carrying: null, durationMs: ENTER_MS, eventAt: at, cause,
    }
  }
  return null
}

/** When the view first saw an event. A frame can arrive late (a slow server); a walk
 *  starts no earlier than the moment the event reached the screen, so it is never
 *  over before anyone could see it. Events already there on the first frame are "seen"
 *  at their own time, so opening the page does not replay history. */
export type SeenAt = (ev: ArmyEvent) => number | undefined

/** Extra trips one event implies beyond eventToTrip's (M9: walks into and out of the
 *  meeting room, rooms.ts roomTrips). They join the same single motion slot. */
export type MoreTrips = (ev: ArmyEvent) => TripSpec[]

/** Every trip the events imply, run through the single motion slot. Pure and deterministic. */
export function scheduleTrips(events: ArmyEvent[], roster: RosterAgent[], seenAt?: SeenAt, more?: MoreTrips): Trip[] {
  const specs = events
    .flatMap((ev, i) => {
      const list = [eventToTrip(ev, roster), ...(more ? more(ev) : [])].filter((s): s is TripSpec => s !== null)
      const seen = list.length && seenAt ? seenAt(ev) : undefined
      return list.map((spec) => {
        if (seen !== undefined && Number.isFinite(seen) && seen > spec.eventAt) spec.eventAt = seen
        return { spec, i }
      })
    })
    .sort((a, b) => a.spec.eventAt - b.spec.eventAt || a.i - b.i)
  const out: Trip[] = []
  let slotFree = -Infinity
  for (const { spec, i } of specs) {
    const id = `${spec.kind}:${spec.agent}:${spec.eventAt}:${i}`
    const start = Math.max(spec.eventAt, slotFree)
    // How many played trips have not started yet at the moment this one arrives.
    const waiting = out.filter((t) => !t.dropped && t.start > spec.eventAt).length
    if (waiting >= BATCH_PAST) {
      out.push({ ...spec, id, start: spec.eventAt, end: spec.eventAt, dropped: true })
      continue
    }
    const end = start + spec.durationMs
    out.push({ ...spec, id, start, end, dropped: false })
    slotFree = end
  }
  return out
}

/** The one trip walking at `now`, with how far along it is. */
export function activeTrip(trips: Trip[], now: number): { trip: Trip; t: number } | null {
  for (const trip of trips) {
    if (trip.dropped) continue
    if (trip.start <= now && now < trip.end) {
      return { trip, t: (now - trip.start) / (trip.end - trip.start) }
    }
  }
  return null
}

// ------------------------------------------------------------ lamps

export function lampState(approvals: ApprovalItem[] | undefined): LampState {
  const open = (approvals ?? []).filter((a) => a && a.state === 'open')
  const risky = open.filter((a) => a.risky).length
  return { lamp: risky > 0 ? 'red' : open.length > 0 ? 'on' : 'off', open: open.length, risky }
}

// ------------------------------------------------------------ the CEO room

/**
 * Who stands in the CEO room at `now`: every agent on the roster with an open ask
 * (oldest ask first, each agent once), plus anyone whose walk back is still queued
 * behind another walk. Bound to approvals.json state and the trips, never a timer.
 */
export function waitingAtCeo(run: Pick<Run, 'agents' | 'approvals'>, trips: Trip[], now: number): string[] {
  const roster = new Set((run.agents ?? []).map((a) => a.id))
  const open = (run.approvals ?? [])
    .filter((a) => a && a.state === 'open' && a.agent && roster.has(a.agent))
    .sort((x, y) => String(x.at).localeCompare(String(y.at)))
  const out: string[] = []
  for (const a of open) if (!out.includes(a.agent!)) out.push(a.agent!)
  for (const t of trips) {
    if (t.kind === 'from-ceo' && !t.dropped && t.start > now && roster.has(t.agent) && !out.includes(t.agent)) out.push(t.agent)
  }
  return out
}

// ------------------------------------------------------------ at a head's desk (r3-life)

type Queued = (t: Trip) => boolean

/** Whose ruling each of this agent's open reports waits for, the oldest first. Only heads on the roster. */
function openAtHeads(agent: RosterAgent & Pick<Agent, 'reports'>, roster: Set<string>): { head: string; at: string }[] {
  const out: { head: string; at: string }[] = []
  for (const r of agent.reports ?? []) {
    if (!r || (r.verdict && r.verdict !== 'submitted')) continue   // lib/reports.ts isOpenReport
    const head = r.to ?? agent.reportsTo
    if (head && head !== agent.id && roster.has(head)) out.push({ head, at: String(r.at) })
  }
  return out.sort((x, y) => x.at.localeCompare(y.at))
}

/**
 * Who stands at a head's desk at `now`, and whose: every agent with a report that is still
 * unruled and addressed to another agent on the roster. With several (one per task) they
 * stand where the oldest one waits, and reportsWith on the frame names every head;
 * plus anyone whose walk back is still queued behind another walk. Bound to army.json
 * reports[] and the trips, never a timer. Reports to nobody on the roster (Rafiul, the
 * commander off-run) are the CEO room's (ceo.ts), not a desk's.
 */
export function standingAtHeads(run: Pick<Run, 'agents'> & { phase?: Run['phase'] }, trips: Trip[], now: number): { agent: string; head: string }[] {
  const agents = run.agents ?? []
  const roster = new Set(agents.map((a) => a.id))
  const open: { agent: string; head: string; at: string }[] = []
  const ended = run.phase === 'done' || run.phase === 'stopped'   // lib/reports.ts runEnded: nothing waits there
  for (const a of ended ? [] : agents) {
    const [first] = openAtHeads(a, roster)
    if (first) open.push({ agent: a.id, ...first })
  }
  open.sort((x, y) => x.at.localeCompare(y.at) || x.agent.localeCompare(y.agent))
  const out = open.map(({ agent, head }) => ({ agent, head }))
  // ruled, but the walk home has not played yet: still standing there
  for (const t of trips) {
    if (t.kind !== 'back' || t.dropped || t.start <= now || !t.from.startsWith('desk:')) continue
    const head = t.from.slice(5)
    if (roster.has(t.agent) && roster.has(head) && !out.some((o) => o.agent === t.agent)) out.push({ agent: t.agent, head })
  }
  return out
}

// ------------------------------------------------------------ the meeting room (r3-meeting)

/** The run's open meeting (one meeting room: the CLI refuses a second), or null. */
export function openMeeting(run: { meetings?: Meeting[] }): Meeting | null {
  const open = (run.meetings ?? []).filter((m) => m && m.state === 'open')
  return open.length ? open[open.length - 1] : null
}

const GONE_STATES = new Set(['done', 'failed'])

/**
 * Who sits at the meeting-room table at `now`: the open meeting's attendees who are on
 * the roster and not finished, plus anyone whose walk out of a closed meeting is still
 * queued. Bound to army.json meetings[] and the trips, never a timer.
 */
export function seatedInMeeting(run: Pick<Run, 'agents'> & { meetings?: Meeting[] }, trips: Trip[], now: number): string[] {
  const by = new Map((run.agents ?? []).map((a) => [a.id, a]))
  const m = openMeeting(run)
  const out = (m?.attendees ?? []).filter((id) => by.has(id) && !GONE_STATES.has(by.get(id)!.state))
  for (const t of trips) {
    if (t.kind === 'leave' && !t.dropped && t.start > now && by.has(t.agent) && !out.includes(t.agent)) out.push(t.agent)
  }
  return out
}

// ------------------------------------------------------------ the frame

/**
 * Everything the office draws at `now`, from the run alone.
 * `paused` is the visible Pause motion control (WCAG 2.2.2): no trip is ever
 * active, everyone shows at rest, and state still updates instantly.
 */
export function officeFrame(run: Pick<Run, 'agents' | 'events' | 'approvals'> & { phase?: Run['phase']; meetings?: Meeting[] }, now: number, opts: { paused?: boolean; seenAt?: SeenAt; more?: MoreTrips } = {}): OfficeFrame {
  const roster = run.agents ?? []
  const trips = scheduleTrips(run.events ?? [], roster, opts.seenAt, opts.more)
  const active = opts.paused ? null : activeTrip(trips, now)
  const walkingNow = (id: string) => !!active && active.trip.agent === id
  // There once the walk there has played (or would have, when paused). Paused: queued
  // walks are treated as played and as not pending, so everyone shows at rest where
  // the state file puts them.
  const queued = (kind: TripKind, id: string) => trips.some((t) => t.kind === kind && t.agent === id && !t.dropped && t.start > now)
  const notYet = (kind: TripKind, id: string) => !opts.paused && queued(kind, id)
  const waiting = waitingAtCeo(run, trips, now).filter((id) => !walkingNow(id) && !notYet('to-ceo', id))
  // r3-life: at the head's desk once the walk up has played, until the walk back plays.
  // r3-meeting: at the table once the walk in has played, until the walk out plays.
  // Paused drops the "until the walk back plays" half: the ruling already landed.
  const heads = standingAtHeads(run, opts.paused ? [] : trips, now)
    .filter((h) => !walkingNow(h.agent) && !notYet('up', h.agent) && !waiting.includes(h.agent))
  const seated = seatedInMeeting(run, opts.paused ? [] : trips, now)
    .filter((id) => !walkingNow(id) && !notYet('meet', id) && !waiting.includes(id))
  const atHead = heads.filter((h) => !seated.includes(h.agent))
  const ids = new Set(roster.map((a) => a.id))
  const agents: Record<string, AgentFrame> = {}
  for (const a of roster) {
    const pose = restPose(a, now)
    const walking = walkingNow(a.id) ? active : null
    const ceo = !walking && waiting.includes(a.id)
    const meet = !walking && !ceo && seated.includes(a.id)
    const head = !walking && !ceo && !meet ? atHead.find((h) => h.agent === a.id)?.head ?? null : null
    agents[a.id] = {
      pose,
      present: pose !== 'away' || !!walking || ceo || meet || !!head,
      at: walking ? 'walking' : ceo ? 'ceo' : meet ? 'meeting' : head ? 'head' : 'desk',
      head,
      reportsWith: head ? openAtHeads(a, ids).map((r) => r.head) : [],
      trip: walking ? walking.trip : null,
      t: walking ? walking.t : null,
      state: a.state,
    }
  }
  const d = new Date(now)
  return {
    agents,
    active,
    lamp: lampState(run.approvals),
    trips,
    waiting,
    atHead,
    meeting: seated,
    clock: Number.isFinite(now) && now > 0
      ? { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds(), iso: d.toISOString() }
      : null,
  }
}

// ------------------------------------------------------------ geometry

export interface Pt { x: number; z: number }

/** The point `t` (0..1) of the way along a polyline, by distance, with its heading in radians. */
export function pointAlong(path: Pt[], t: number): Pt & { heading: number } {
  if (path.length === 0) return { x: 0, z: 0, heading: 0 }
  if (path.length === 1) return { ...path[0], heading: 0 }
  const segs: number[] = []
  let total = 0
  for (let i = 1; i < path.length; i++) {
    const l = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z)
    segs.push(l)
    total += l
  }
  const heading = (a: Pt, b: Pt) => Math.atan2(b.x - a.x, b.z - a.z)
  const clamped = Math.min(1, Math.max(0, t))
  let left = clamped * total
  for (let i = 0; i < segs.length; i++) {
    const a = path[i], b = path[i + 1]
    if (left <= segs[i] || i === segs.length - 1) {
      const f = segs[i] === 0 ? 1 : Math.min(1, left / segs[i])
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, heading: heading(a, b) }
    }
    left -= segs[i]
  }
  const last = path[path.length - 1]
  return { ...last, heading: 0 }
}
