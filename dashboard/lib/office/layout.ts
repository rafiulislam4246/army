// M14 office: the floor model. plan.md T14.1, T14.3.
//
// company.json + a run -> floors. Each floor holds desks placed on a grid from
// data (never hand-placed), the rooms, the front door, the stairs, and the walk
// routes between them. The renderer draws whichever floor it is handed and never
// assumes there is only one: buildFloors(..., { group: 'run' }) gives the one floor
// shown today (the whole run's roster); { group: 'department' } gives one floor per
// department present, numbered from company.json. Adding a floor is writing data.
//
// Units are metres. x runs east along the back wall, z runs south toward the
// viewer. The back wall is z = 0, the left wall x = 0.
//
//   z=0  +--------------------------------------------------------------+
//        | manager office (glass) | meeting (glass) | chamber door | ...  coffee |
//   4.6  +------------------------+-----------------+--------------+-----------+
//   5.4  ======================== corridor ===================================
//        | lounge  ||  team cluster   team cluster   team cluster              |
//        |  sofa   ||  [head desk]    [head desk]    [head desk]               |
//        |  rug    ||  [s][s][s][s]   [s][s]         [s]                       |
//        |  door-> ||  ...                                                    |
//        +--------------------------------------------------------------------+
//
// ROOM SLOTS, for staff-rooms (M9). A zone is a named rectangle on the floor plus
// the agents in it. ROOM_SLOTS lists every slot the office knows. Slots with
// `placed: true` are laid out by buildFloors today. To add a room:
//   1. flip its slot to placed: true (or add a new slot id to ZoneId),
//   2. give it a rect in placeRooms() below (the back strip has room to the right
//      of the chamber door; the open floor can give up a cluster column),
//   3. route the agents who belong in it by returning its id from zoneFor().
// The renderer draws every zone it is handed by `kind`, so a new room needs
// furniture in OfficeScene's room switch and nothing else.
//
// ROOM OCCUPANCY (M9, staff-rooms, 29 Dec). Five rooms, and who is in each comes
// from state on disk and nothing else. roomFor() below decides desks; the meeting
// room and the words for every room are in rooms.ts. test/office-rooms.test.js.
//
//   room            who is in it                          read from
//   --------------  ------------------------------------  ---------------------------
//   Manager office  the run's commander and manager       army.json role
//   Dev room        staff and QA of Engineering            army.json department, or the
//                                                         designation's department in
//                                                         company.json's designations
//   Marketing room  staff and QA of Marketing              same
//   Editor room     anyone whose designation is named      company.json designations
//                   "Editor" (Marketing's Editor, Design's (checked before dev and
//                   Motion / Video Editor)                 marketing)
//   Meeting room    both agents of an open agent-to-agent  messages.json: state open,
//                   msg, while neither is done or failed   from and to both on the floor
//
// Rules held on purpose:
//   - A tech head never moves into a room. Its desk is where its team's reports walk
//     to, so it stays at the head of its cluster on the team floor whatever its
//     department. (The manager office already holds the run's commander and manager.)
//   - Dev, marketing and editor rooms are where those agents' desks are. A desk is in
//     one place only, so a dev-room agent is not also drawn on the team floor.
//   - The meeting room is empty until a real msg puts two agents in it, and it empties
//     on the reply. Rafiul's messages do not count: he is in his chamber. Never a timer,
//     never filler. The walk in (msg) and the walk out (reply) are trips in the same
//     single motion slot as the report walk (movement.ts MoreTrips), so Pause motion
//     stops them too. A walk still queued behind the slot shows its walker at rest
//     where state puts them, the same rule as a dropped report walk.
//   - An empty room says so in words ("Empty: ..."), on the floor and in the list.
//   - A done agent's desk in a room is empty and the room names them as done.
//
// Erasable TypeScript only: test/office-movement.test.js imports this file directly.

import type { Agent, Company, Run } from '../types'
import type { PlaceKey, Pt } from './movement'

export type ZoneId =
  | 'open-floor' | 'manager' | 'meeting' | 'chamber' | 'ceo' | 'lounge' | 'coffee'
  | 'dev' | 'marketing' | 'editor'

export interface RoomSlot {
  id: ZoneId
  label: string
  kind: 'glass-room' | 'open' | 'door' | 'ceo' | 'lounge' | 'bar'
  /** Laid out today. The others are reserved for staff-rooms (M9) and are not drawn. */
  placed: boolean
  /** What real thing puts someone in it. */
  holds: string
}

export const ROOM_SLOTS: RoomSlot[] = [
  { id: 'open-floor', label: 'Team floor', kind: 'open', placed: true, holds: 'every head and the staff who report to them' },
  { id: 'manager', label: 'Manager office', kind: 'glass-room', placed: true, holds: 'commander and manager desks' },
  { id: 'meeting', label: 'Meeting room', kind: 'glass-room', placed: true, holds: 'both agents of an open agent-to-agent msg; empties on the reply' },
  { id: 'chamber', label: 'CEO chamber door', kind: 'door', placed: true, holds: 'the lamp: an open ask, red when risky' },
  { id: 'ceo', label: 'CEO room', kind: 'ceo', placed: true, holds: "Rafiul's desk, lit while something waits for him; agents with an open ask stand here" },
  { id: 'lounge', label: 'Lounge', kind: 'lounge', placed: true, holds: 'furniture only; nobody is ever sent here' },
  { id: 'coffee', label: 'Coffee bar', kind: 'bar', placed: true, holds: 'furniture only; nobody is ever sent here' },
  { id: 'dev', label: 'Dev room', kind: 'glass-room', placed: true, holds: 'staff and QA of Engineering, by department or designation' },
  { id: 'marketing', label: 'Marketing room', kind: 'glass-room', placed: true, holds: 'staff and QA of Marketing, by department or designation' },
  { id: 'editor', label: 'Editor room', kind: 'glass-room', placed: true, holds: 'anyone whose designation is named Editor in company.json' },
]

export interface Rect { x0: number; z0: number; x1: number; z1: number }

export interface Zone {
  id: ZoneId
  label: string
  kind: RoomSlot['kind']
  rect: Rect
  occupants: string[]
  /** Glass rooms: where the doorway is on the south wall. */
  doorX?: number
}

export interface Desk {
  agentId: string
  name: string
  role: Agent['role']
  title: string
  department: string
  floor: number
  project: string
  /** `name · project`, the pixelagents label. */
  label: string
  x: number
  z: number
  /** Radians around +y. 0: the sitter faces north (-z), screen toward the viewer. */
  yaw: number
  /** Where the sitter stands up to, behind the chair. Walks start here. */
  stand: Pt
  /** Where a visitor stands in front of this desk to hand something over. */
  visit: Pt
  zone: ZoneId
  clusterId: string
  /** Whom this agent's report walks to, if that desk is on this floor. */
  headId: string | null
}

export interface Floor {
  id: string
  number: number
  label: string
  departments: { id: string; name: string }[]
  headcount: number
  desks: Desk[]
  zones: Zone[]
  door: Pt
  stairs: Pt
  corridorZ: number
  size: { w: number; d: number }
  /** Per place: the points from it out to the corridor (internal to pathBetween). */
  routes: Record<string, { toGap: Pt[]; toCorridor: Pt[] }>
}

// ------------------------------------------------------------ dimensions

export const DESK_W = 1.5
export const DESK_D = 0.75
const CELL_X = 1.9
const CELL_Z = 2.3
const PER_ROW = 4
const ROOMS_D = 4.6
const CORRIDOR_Z = ROOMS_D + 0.8
const SPINE_X = 4.6
const OPEN_X0 = SPINE_X + 1.2
const OPEN_Z0 = CORRIDOR_Z + 1.2
const CLUSTER_GAP = 1.6
const CLUSTERS_PER_ROW = 3
const HEAD_ROW_Z = 0.9
const STAFF_Z0 = 3.4
const SEAT = 0.75

// ------------------------------------------------------------ teams

interface Team {
  id: string
  head: Agent | null
  members: Agent[]
}

const EXEC_ROLES = new Set(['commander', 'manager'])

function teamsOf(agents: Agent[]): { exec: Agent[]; teams: Team[] } {
  const exec = agents.filter((a) => EXEC_ROLES.has(a.role))
  const heads = agents.filter((a) => a.role === 'tech-head')
  const taken = new Set<string>([...exec, ...heads].map((a) => a.id))
  const teams: Team[] = heads.map((h) => {
    const members = agents.filter((a) => a.reportsTo === h.id && !taken.has(a.id))
    members.forEach((m) => taken.add(m.id))
    return { id: `team:${h.id}`, head: h, members }
  })
  const rest = agents.filter((a) => !taken.has(a.id))
  if (rest.length) teams.push({ id: 'team:direct', head: null, members: rest })
  return { exec, teams }
}

/** company.json departments carry a designations index (staff-drill, mistake #28). */
type DesignationIndex = { departments: { id: string; designations?: { slug: string; name: string }[] }[] }

const EDITOR_RE = /\beditor\b/i

/** Which room an agent's desk is in. Pure: army.json row + company.json. See ROOM OCCUPANCY above. */
export function roomFor(agent: Pick<Agent, 'role' | 'department' | 'designation'>, company: DesignationIndex | null | undefined): ZoneId {
  if (EXEC_ROLES.has(agent.role)) return 'manager'
  if (agent.role === 'tech-head') return 'open-floor'
  let dept: string | null | undefined = agent.department
  if (agent.designation && company) {
    for (const d of company.departments) {
      const hit = d.designations?.find((x) => x.slug === agent.designation)
      if (!hit) continue
      if (EDITOR_RE.test(hit.name)) return 'editor'
      dept = dept ?? d.id
      break
    }
  }
  if (dept === 'engineering') return 'dev'
  if (dept === 'marketing') return 'marketing'
  return 'open-floor'
}

/** The three department rooms laid out on the open floor, in this order, west to east. */
export const DEPT_ROOMS: { id: 'dev' | 'marketing' | 'editor'; label: string }[] = [
  { id: 'dev', label: 'Dev room' },
  { id: 'marketing', label: 'Marketing room' },
  { id: 'editor', label: 'Editor room' },
]

// ------------------------------------------------------------ floors

export interface BuildOptions { group: 'run' | 'department' }

export function buildFloors(company: Company | null, run: Pick<Run, 'runId' | 'project' | 'agents'>, opts: BuildOptions = { group: 'run' }): Floor[] {
  const agents = run.agents ?? []
  const deptName = (id: string | null | undefined) =>
    company?.departments.find((d) => d.id === id)?.name ?? (id || 'Unassigned')
  const floorOf = (a: Agent) =>
    a.floor ?? company?.departments.find((d) => d.id === a.department)?.floor ?? 0

  if (opts.group === 'run') {
    const depts = uniq(agents.map((a) => a.department ?? 'unassigned'))
    const floorNo = mode(agents.map(floorOf)) ?? 0
    return [layoutFloor(`run:${run.runId}`, floorNo, run.project || run.runId, depts.map((id) => ({ id, name: deptName(id) })), agents, run.project, floorOf, company)]
  }
  const byFloor = new Map<number, Agent[]>()
  for (const a of agents) {
    const n = floorOf(a)
    byFloor.set(n, [...(byFloor.get(n) ?? []), a])
  }
  return [...byFloor.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([n, list]) => {
      const depts = uniq(list.map((a) => a.department ?? 'unassigned'))
      const name = depts.map(deptName).join(' · ')
      return layoutFloor(`floor:${n}`, n, name, depts.map((id) => ({ id, name: deptName(id) })), list, run.project, floorOf, company)
    })
}

function layoutFloor(
  id: string, number: number, label: string, departments: { id: string; name: string }[],
  agents: Agent[], project: string, floorOf: (a: Agent) => number, company: Company | null,
): Floor {
  const zoneFor = (a: Agent) => roomFor(a, company as DesignationIndex | null)
  const inRoom = (a: Agent) => DEPT_ROOMS.some((r) => r.id === zoneFor(a))
  const { exec, teams } = teamsOf(agents.filter((a) => !inRoom(a)))
  const desks: Desk[] = []
  const routes: Floor['routes'] = {}
  const onFloor = new Set(agents.map((a) => a.id))
  const mk = (a: Agent, x: number, z: number, yaw: number, stand: Pt, visit: Pt, clusterId: string): Desk => ({
    agentId: a.id, name: a.name || a.id, role: a.role, title: a.title,
    department: a.department ?? 'unassigned', floor: floorOf(a), project,
    label: `${a.name || a.id} · ${project}`,
    x, z, yaw, stand, visit, zone: zoneFor(a), clusterId,
    headId: a.reportsTo && onFloor.has(a.reportsTo) ? a.reportsTo : null,
  })

  // ---- clusters on the open floor
  const sizes = teams.map((t) => {
    const n = Math.max(1, t.members.length)
    const cols = Math.min(PER_ROW, n)
    const rows = Math.ceil(t.members.length / PER_ROW)
    const z0 = t.head ? STAFF_Z0 : HEAD_ROW_Z + 0.4
    return { w: cols * CELL_X, d: z0 + Math.max(1, rows) * CELL_Z - 0.6 }
  })
  let cx = OPEN_X0, cz = OPEN_Z0, rowD = 0, col = 0, openW = OPEN_X0
  const origins: Pt[] = []
  teams.forEach((_, i) => {
    if (col === CLUSTERS_PER_ROW) { col = 0; cx = OPEN_X0; cz += rowD + CLUSTER_GAP; rowD = 0 }
    origins.push({ x: cx, z: cz })
    cx += sizes[i].w + CLUSTER_GAP
    openW = Math.max(openW, cx)
    rowD = Math.max(rowD, sizes[i].d)
    col++
  })
  const openZ1 = cz + rowD

  // ---- dev, marketing and editor rooms: a row of glass rooms south of the clusters,
  // each holding its own agents' desks on the same grid. Empty rooms are still drawn.
  const roomZ0 = openZ1 + 1.6
  let rx = OPEN_X0 - 0.8
  let roomsZ1 = roomZ0
  const deptZones: Zone[] = []
  for (const slot of DEPT_ROOMS) {
    const who = agents.filter((a) => zoneFor(a) === slot.id)
    const cols = Math.min(PER_ROW, Math.max(1, who.length))
    const rows = Math.max(1, Math.ceil(who.length / PER_ROW))
    const rw = Math.max(4.6, cols * CELL_X + 1.0)
    const rd = who.length ? 1.0 + (rows - 1) * CELL_Z + 2.0 : 3.4
    const zone: Zone = { id: slot.id, label: slot.label, kind: 'glass-room', rect: { x0: rx, z0: roomZ0, x1: rx + rw, z1: roomZ0 + rd }, occupants: who.map((a) => a.id) }
    zone.doorX = zone.rect.x0 + 0.9
    const outZ = zone.rect.z1 + 0.6
    who.forEach((m, k) => {
      const c = k % PER_ROW
      const r = Math.floor(k / PER_ROW)
      const x = rx + 0.5 + CELL_X / 2 + c * CELL_X
      const z = roomZ0 + 1.0 + r * CELL_Z
      const stand = { x, z: z + DESK_D / 2 + SEAT }
      const visit = { x, z: z - DESK_D / 2 - 0.45 }
      desks.push(mk(m, x, z, 0, stand, visit, `room:${slot.id}`))
      const aisleZ = z + DESK_D / 2 + SEAT + 0.5
      routes[`desk:${m.id}`] = {
        toGap: [stand, { x, z: aisleZ }, { x: zone.doorX!, z: aisleZ }, { x: zone.doorX!, z: outZ }],
        toCorridor: [{ x: SPINE_X, z: outZ }, { x: SPINE_X, z: CORRIDOR_Z }],
      }
    })
    deptZones.push(zone)
    roomsZ1 = Math.max(roomsZ1, zone.rect.z1)
    rx += rw + 0.6
  }
  openW = Math.max(openW, rx)

  teams.forEach((t, i) => {
    const o = origins[i]
    const westX = o.x - CLUSTER_GAP / 2
    const gapZ = o.z + (HEAD_ROW_Z + STAFF_Z0) / 2 + 0.15
    if (t.head) {
      const hx = o.x + sizes[i].w / 2
      const hz = o.z + HEAD_ROW_Z
      // the head faces south toward the team: yaw pi
      const visit = { x: hx, z: hz + DESK_D / 2 + 0.55 }
      const stand = { x: hx, z: hz - DESK_D / 2 - SEAT }
      desks.push(mk(t.head, hx, hz, Math.PI, stand, visit, t.id))
      routes[`desk:${t.head.id}`] = {
        toGap: [visit, { x: visit.x, z: gapZ }, { x: westX, z: gapZ }],
        toCorridor: [{ x: westX, z: CORRIDOR_Z }],
      }
    }
    const z0 = o.z + (t.head ? STAFF_Z0 : HEAD_ROW_Z + 0.4)
    t.members.forEach((m, k) => {
      const c = k % PER_ROW
      const r = Math.floor(k / PER_ROW)
      const x = o.x + CELL_X / 2 + c * CELL_X
      const z = z0 + r * CELL_Z
      const stand = { x, z: z + DESK_D / 2 + SEAT }
      const visit = { x, z: z - DESK_D / 2 - 0.45 }
      desks.push(mk(m, x, z, 0, stand, visit, t.id))
      const aisleZ = z + DESK_D / 2 + SEAT + 0.55
      routes[`desk:${m.id}`] = {
        toGap: [stand, { x, z: aisleZ }, { x: westX, z: aisleZ }, { x: westX, z: gapZ }],
        toCorridor: [{ x: westX, z: CORRIDOR_Z }],
      }
    })
  })

  // ---- rooms along the back wall
  const mgrW = Math.max(5.6, exec.length * 2.3 + 1.2)
  const manager: Zone = { id: 'manager', label: 'Manager office', kind: 'glass-room', rect: { x0: 0.3, z0: 0.3, x1: 0.3 + mgrW, z1: ROOMS_D }, occupants: exec.map((a) => a.id) }
  manager.doorX = manager.rect.x1 - 0.9
  exec.forEach((a, k) => {
    const x = manager.rect.x0 + 1.4 + k * 2.3
    const z = 1.6
    const visit = { x, z: z + DESK_D / 2 + 0.55 }
    const stand = { x, z: z - DESK_D / 2 - SEAT }
    desks.push(mk(a, x, z, Math.PI, stand, visit, 'team:exec'))
    routes[`desk:${a.id}`] = {
      toGap: [visit, { x, z: 3.6 }, { x: manager.doorX!, z: 3.6 }],
      toCorridor: [{ x: manager.doorX!, z: CORRIDOR_Z }],
    }
  })
  const meeting: Zone = { id: 'meeting', label: 'Meeting room', kind: 'glass-room', rect: { x0: manager.rect.x1 + 0.6, z0: 0.3, x1: manager.rect.x1 + 5.8, z1: ROOMS_D }, occupants: [] }
  meeting.doorX = meeting.rect.x0 + 0.9
  // The meeting room's place: just inside its door. rooms.ts seats people at the table.
  routes['room:meeting'] = {
    toGap: [{ x: meeting.doorX, z: meeting.rect.z1 - 0.7 }, { x: meeting.doorX, z: meeting.rect.z1 + 0.4 }],
    toCorridor: [{ x: meeting.doorX, z: CORRIDOR_Z }],
  }
  // r4-ceoroom: the chamber door sits further east so the CEO room behind it is big
  // enough to read as the owner's office. chamberX is still the door's x, so ceoSpot
  // and the room:ceo route still read it and ceo.ts stays untouched.
  const chamberX = meeting.rect.x1 + 2.8
  const chamber: Zone = { id: 'chamber', label: 'CEO chamber', kind: 'door', rect: { x0: chamberX - 0.7, z0: 0, x1: chamberX + 0.7, z1: 0.5 }, occupants: [] }
  // r4-ceoroom: the CEO room is a proper office now. 5.4 wide × 4.75 deep so it beats
  // the meeting room's 5.2 × 4.3, centred on the chamber door and reaching down toward
  // the corridor. Rafiul stands behind his desk (People.tsx); a visitor chair sits in
  // front of it (interior.ts). ceoSpot still lands agents in front of his desk.
  const ceo: Zone = { id: 'ceo', label: 'CEO room', kind: 'ceo', rect: { x0: chamberX - 2.7, z0: 0.55, x1: chamberX + 2.7, z1: 5.3 }, occupants: [] }
  routes['room:ceo'] = {
    toGap: [ceoSpot(chamberX, 0), { x: chamberX, z: 5.4 }],
    toCorridor: [{ x: chamberX, z: CORRIDOR_Z }],
  }

  const w = round(Math.max(openW + 0.6, chamberX + 8.5, 20))
  const d = round(Math.max(openZ1 + 1.4, roomsZ1 + 1.6, 14))
  const coffee: Zone = { id: 'coffee', label: 'Coffee bar', kind: 'bar', rect: { x0: w - 5.2, z0: 0.2, x1: w - 0.3, z1: 1.4 }, occupants: [] }
  const lounge: Zone = { id: 'lounge', label: 'Lounge', kind: 'lounge', rect: { x0: 0.3, z0: CORRIDOR_Z + 1.0, x1: SPINE_X - 0.4, z1: d - 3.4 }, occupants: [] }
  const open: Zone = { id: 'open-floor', label: 'Team floor', kind: 'open', rect: { x0: OPEN_X0 - 0.8, z0: OPEN_Z0 - 0.6, x1: Math.max(openW, OPEN_X0 + 2), z1: Math.max(openZ1, OPEN_Z0 + 2) }, occupants: desks.filter((k) => k.zone === 'open-floor').map((k) => k.agentId) }

  const door = { x: 0.35, z: d - 1.8 }
  routes['door'] = { toGap: [door, { x: SPINE_X, z: door.z }], toCorridor: [{ x: SPINE_X, z: CORRIDOR_Z }] }
  const stairs = { x: w - 0.6, z: CORRIDOR_Z }
  routes['stairs'] = { toGap: [stairs], toCorridor: [] }

  return {
    id, number, label, departments, headcount: agents.length,
    desks, zones: [open, manager, meeting, chamber, ceo, lounge, coffee, ...deptZones],
    door, stairs, corridorZ: CORRIDOR_Z, size: { w, d }, routes,
  }
}

/** Where the k-th agent waiting for Rafiul stands in the CEO room: in front of his
 *  desk, facing it, four to a row. The walk there ends at spot 0. */
export function ceoSpot(chamberX: number, k: number): Pt {
  return { x: chamberX - 0.9 + (k % 4) * 0.6, z: 2.25 + Math.floor(k / 4) * 0.6 }
}

/** The walk between two places on a floor, as a polyline along the aisles. */
export function pathBetween(floor: Floor, from: PlaceKey, to: PlaceKey): Pt[] {
  const a = floor.routes[from]
  const b = floor.routes[to]
  if (!a || !b) return []
  const ca = clusterOf(floor, from)
  const cb = clusterOf(floor, to)
  const pts = ca && ca === cb
    ? [...a.toGap, ...[...b.toGap].reverse()]
    : [...a.toGap, ...a.toCorridor, ...[...b.toCorridor].reverse(), ...[...b.toGap].reverse()]
  return pts.filter((p, i) => i === 0 || p.x !== pts[i - 1].x || p.z !== pts[i - 1].z)
}

function clusterOf(floor: Floor, key: PlaceKey): string | null {
  if (!key.startsWith('desk:')) return null
  return floor.desks.find((d) => `desk:${d.agentId}` === key)?.clusterId ?? null
}

// ------------------------------------------------------------ small helpers

function uniq<T>(xs: T[]): T[] { return [...new Set(xs)] }
function round(n: number): number { return Math.round(n * 10) / 10 }
function mode(xs: number[]): number | null {
  const c = new Map<number, number>()
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1)
  let best: number | null = null, n = 0
  for (const [k, v] of c) if (v > n || (v === n && best !== null && k < best)) { best = k; n = v }
  return best
}
