'use client'

// The parts of the room that depend on state: chairs, screens, people, bubbles, the
// in-tray on a head's desk. Every one of them is a pure function of the OfficeFrame
// computed in lib/office/movement.ts. Nothing here keeps a timer or animates by
// itself: a walking figure is drawn where pointAlong(path, t) says it is, and t comes
// from the page's single clock.

import type { ThreeEvent } from '@react-three/fiber'
import { MATERIAL as M } from '@/lib/office/palette'
import { DESK_D, ceoSpot, pathBetween, type Desk, type Floor } from '@/lib/office/layout'
import { pointAlong, type AgentFrame, type OfficeFrame, type RestPose, type Trip } from '@/lib/office/movement'
import { meetingSeats } from '@/lib/office/rooms'
import { NOT_STARTED } from '@/lib/started'
import type { BrandColours } from './brand'
import { deskToWorld } from './camera'
// r3-avatar: the figure lives in components/character so the board card draws the same person.
import { Chair, Person } from '@/components/character/Figure'
import { shirt, POSE_WORD, CARD_POSE, RAFIUL } from '@/components/character/pose'   // r3-life: the board's state words, one source

export { Person }

/** `unstarted`: hired, and nobody has started them. Their pose stays; only the word changes. */
export function stateWord(f: AgentFrame | undefined, unstarted = false): string {
  return unstarted ? NOT_STARTED : f ? POSE_WORD[f.pose] : 'unknown'
}

interface PeopleProps {
  floor: Floor
  frame: OfficeFrame
  colours: BrandColours
  pending: Record<string, number>
  onOpen: (agentId: string) => void
  /** Who sits at the meeting table. r3-meeting: the frame's own `meeting` list wins (it
   *  knows who has walked there yet); this prop is the fallback for older callers. */
  meeting?: string[]
  /** r2-office-fs: a click on an agent waiting in the CEO room. */
  onOpenWaiter?: (agentId: string) => void
}

/** Where each agent waiting for Rafiul stands in the CEO room, in ask order. Pure. */
export function ceoPlaces(floor: Floor, frame: OfficeFrame): Record<string, { x: number; z: number }> {
  const chamber = floor.zones.find((z) => z.id === 'chamber')
  if (!chamber) return {}
  const cx = (chamber.rect.x0 + chamber.rect.x1) / 2
  const out: Record<string, { x: number; z: number }> = {}
  frame.waiting
    .filter((id) => floor.desks.some((d) => d.agentId === id) && frame.agents[id]?.at === 'ceo')
    .forEach((id, k) => { out[id] = ceoSpot(cx, k) })
  return out
}

/** Spot k beside a head's desk, alternating either side of its visit point. */
const HEAD_SPOTS = [0, 0.62, -0.62, 1.24, -1.24, 1.86, -1.86]

/**
 * r3-life: where each agent with an unruled report stands at their head's desk, facing
 * it, in report order (frame.atHead). Only heads whose desk is on this floor. Pure.
 */
export function headPlaces(floor: Floor, frame: OfficeFrame): Record<string, { x: number; z: number; yaw: number; head: string }> {
  const out: Record<string, { x: number; z: number; yaw: number; head: string }> = {}
  const count: Record<string, number> = {}
  for (const { agent, head } of frame.atHead ?? []) {
    if (frame.agents[agent]?.at !== 'head') continue
    const hd = floor.desks.find((d) => d.agentId === head)
    if (!hd || !floor.desks.some((d) => d.agentId === agent)) continue
    const k = count[head] ?? 0
    count[head] = k + 1
    const dx = HEAD_SPOTS[k % HEAD_SPOTS.length]
    const row = Math.floor(k / HEAD_SPOTS.length) * 0.6
    // along the desk's own x axis, and one row further out per seven visitors
    const ax = Math.cos(hd.yaw), az = -Math.sin(hd.yaw)
    const out1 = { x: hd.visit.x - hd.x, z: hd.visit.z - hd.z }
    const len = Math.hypot(out1.x, out1.z) || 1
    const x = hd.visit.x + ax * dx + (out1.x / len) * row
    const z = hd.visit.z + az * dx + (out1.z / len) * row
    out[agent] = { x, z, yaw: Math.atan2(hd.x - x, hd.z - z) + Math.PI, head }
  }
  return out
}

/** Who is at the meeting table: the frame's list when it has one, else the caller's. */
export function seatedIds(frame: OfficeFrame, meeting: string[] = []): string[] {
  return Array.isArray(frame.meeting) ? frame.meeting : meeting
}

/** Where each meeting member sits, in join order. Pure. */
export function meetingPlaces(floor: Floor, meeting: string[]): Record<string, { x: number; z: number; yaw: number }> {
  const zone = floor.zones.find((z) => z.id === 'meeting')
  const onFloor = meeting.filter((id) => floor.desks.some((d) => d.agentId === id))
  if (!zone) return {}
  const seats = meetingSeats(zone, onFloor.length)
  const out: Record<string, { x: number; z: number; yaw: number }> = {}
  onFloor.forEach((id, i) => { if (seats[i]) out[id] = seats[i] })
  return out
}

export function People({ floor, frame, colours, pending, onOpen, meeting = [], onOpenWaiter }: PeopleProps) {
  const places = meetingPlaces(floor, seatedIds(frame, meeting))
  const ceo = ceoPlaces(floor, frame)
  const visits = headPlaces(floor, frame)
  // r4-hours: the commander's `done` sets every non-failed agent to 'done'; before that
  // a 'done' agent sits at their desk (finished pose). When the whole roster has gone
  // 'done' or 'failed' AND nobody is walking, in the meeting, at a head's desk or in
  // the CEO room, the office has closed — empty every desk and send Rafiul home.
  const agentValues = Object.values(frame.agents)
  const closed = agentValues.length > 0
    && agentValues.every((f) => f && (f.state === 'done' || f.state === 'failed'))
    && agentValues.every((f) => f && f.at === 'desk')
  return (
    <group name="people">
      {floor.desks.map((desk) => {
        const f = frame.agents[desk.agentId]
        const seat = places[desk.agentId]
        const atVisit = !!seat || !!ceo[desk.agentId] || !!visits[desk.agentId]
        return (
          <DeskLife
            key={desk.agentId}
            desk={desk}
            f={f}
            colours={colours}
            pending={pending[desk.agentId] ?? 0}
            onOpen={onOpen}
            away={closed || atVisit}
          />
        )
      })}
      {floor.desks.map((desk) => {
        const v = visits[desk.agentId]
        if (!v) return null
        const click = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onOpen(desk.agentId) }
        // r3-life: standing at the head's desk, report in hand, until the head rules on it
        return (
          <group key={`visit:${desk.agentId}`} position={[v.x, 0, v.z]} rotation={[0, v.yaw, 0]} name="head-visitor" userData={{ agent: desk.agentId, head: v.head }}>
            <mesh position={[0, 0.9, 0]} onClick={click} visible={false}>
              <boxGeometry args={[0.6, 1.8, 0.6]} />
              <meshBasicMaterial />
            </mesh>
            <Person seated={false} id={desk.agentId} shirt={shirt(desk.role, colours)} carrying="report" />
          </group>
        )
      })}
      {floor.desks.map((desk) => {
        const seat = places[desk.agentId]
        const f = frame.agents[desk.agentId]
        if (!seat || f?.at === 'walking') return null
        return (
          <group key={`meet:${desk.agentId}`} position={[seat.x, 0, seat.z]} rotation={[0, seat.yaw, 0]} name="meeting-seat" userData={{ agent: desk.agentId }}>
            <Person seated id={desk.agentId} shirt={shirt(desk.role, colours)} />
          </group>
        )
      })}
      {floor.desks.map((desk) => {
        const spot = ceo[desk.agentId]
        if (!spot) return null
        const click = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); (onOpenWaiter ?? onOpen)(desk.agentId) }
        // standing in front of Rafiul's desk, facing it (north), until the ask is answered
        return (
          <group key={`ceo:${desk.agentId}`} position={[spot.x, 0, spot.z]} name="ceo-waiter">
            <mesh position={[0, 0.9, 0]} onClick={click} visible={false}>
              <boxGeometry args={[0.6, 1.8, 0.6]} />
              <meshBasicMaterial />
            </mesh>
            <Person seated={false} id={desk.agentId} shirt={shirt(desk.role, colours)} />
          </group>
        )
      })}
      {frame.active ? <Walker floor={floor} frame={frame} colours={colours} /> : null}
      {closed ? null : <RafiulAtDesk floor={floor} colours={colours} />}
    </group>
  )
}

// r4-ceoroom: Rafiul standing behind his own desk in the CEO room. Static: he is a
// person, not an agent — no state word, no ETA, no bubble, no click. The pose's
// `behind-ceo-desk` stand token picks up his placement; the desk and lamp beside him
// are still drawn by OfficeCanvas's CeoRoom. His chair (empty) stays directly behind him.
function RafiulAtDesk({ floor, colours }: { floor: Floor; colours: BrandColours }) {
  const chamber = floor.zones.find((z) => z.id === 'chamber')
  const ceo = floor.zones.find((z) => z.id === 'ceo')
  if (!chamber || !ceo) return null
  const cx = (chamber.rect.x0 + chamber.rect.x1) / 2
  // desk centre in OfficeCanvas's CeoRoom is at z = 1.35; stand just behind it (north)
  // so a visitor at chairZ = 2.55 looks across the desk at him.
  return (
    <group position={[cx, 0, 0.6]} rotation={[0, Math.PI, 0]} name="rafiul-at-desk" userData={{ person: 'rafiul' }}>
      <Person
        seated={false}
        id="rafiul"
        shirt={M.plasticWhite}
        tie={colours.brand}
        skin={M.skin[RAFIUL.skinIndex]}
        hair={M.hair[RAFIUL.hairIndex]}
        arms={CARD_POSE.rafiul.arms}
      />
    </group>
  )
}

function DeskLife({ desk, f, colours, pending, onOpen, away = false }: {
  desk: Desk; f: AgentFrame | undefined; colours: BrandColours; pending: number
  onOpen: (id: string) => void
  /** In the meeting room: the desk is empty while they are there. */
  away?: boolean
}) {
  const pose = f?.pose ?? 'seated'
  const walking = f?.at === 'walking'
  const atDesk = !!f && f.present && !walking && !away
  const lit = pose === 'typing' || pose === 'checking'
  const chairZ = DESK_D / 2 + (atDesk && pose !== 'standing' ? 0.42 : 0.12)
  const click = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onOpen(desk.agentId) }
  return (
    <group position={[desk.x, 0, desk.z]} rotation={[0, desk.yaw, 0]}>
      {/* click target over the desk and chair */}
      <mesh position={[0, 0.5, 0.35]} onClick={click} visible={false}>
        <boxGeometry args={[1.6, 1.2, 1.7]} />
        <meshBasicMaterial />
      </mesh>
      {/* the screen face: lit while working or verifying, dark otherwise. Static, never animated. */}
      <mesh position={[0, 1.18, -0.222]}>
        <planeGeometry args={[0.72, 0.38]} />
        <meshBasicMaterial color={lit ? colours.brandDeep : M.screenOff} toneMapped={false} />
      </mesh>
      {lit ? [0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[-0.3 + ((i * 7) % 3) * 0.04 + (0.42 - (i % 3) * 0.08) / 2, 1.3 - i * 0.075, -0.22]}>
          <planeGeometry args={[0.42 - (i % 3) * 0.08, 0.025]} />
          <meshBasicMaterial color={colours.brandBright} toneMapped={false} />
        </mesh>
      )) : null}
      <Chair z={chairZ} />
      {atDesk ? <Person seated={pose !== 'standing'} typing={pose === 'typing'} z={pose === 'standing' ? DESK_D / 2 + 0.95 : DESK_D / 2 + 0.42} id={desk.agentId} shirt={shirt(desk.role, colours)}
        {...(pose === 'finished' ? { arms: CARD_POSE.finished.arms, head: CARD_POSE.finished.head } : {})} /> : null}
      {pending > 0 ? <InTray n={pending} /> : null}
    </group>
  )
}

function InTray({ n }: { n: number }) {
  // Reports waiting on this head, from army.json (verdict still "submitted").
  return (
    <group position={[-0.5, 0.76, 0.05]}>
      {Array.from({ length: Math.min(n, 5) }).map((_, i) => (
        <mesh key={i} position={[0, i * 0.018, 0]} rotation={[0, i * 0.12, 0]} castShadow>
          <boxGeometry args={[0.24, 0.012, 0.32]} />
          <meshStandardMaterial color={M.paper} />
        </mesh>
      ))}
    </group>
  )
}

/** The one figure walking now. Position and stride are functions of t, nothing else. */
function Walker({ floor, frame, colours }: { floor: Floor; frame: OfficeFrame; colours: BrandColours }) {
  const a = frame.active!
  const desk = floor.desks.find((d) => d.agentId === a.trip.agent)
  if (!desk) return null
  const path = pathBetween(floor, a.trip.from, a.trip.to)
  if (path.length < 2) return null
  const p = pointAlong(path, a.t)
  let len = 0
  for (let i = 1; i < path.length; i++) len += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z)
  const stride = Math.sin(a.t * len * 4.2) * 0.5
  return (
    <group position={[p.x, 0, p.z]} rotation={[0, p.heading + Math.PI, 0]} name="walker">
      {/* a ring on the floor under the one walking figure, so the walk reads at a glance */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.36, 0.5, 40]} />
        <meshBasicMaterial color={a.trip.carrying === 'sent back' ? colours.fail : colours.brand} toneMapped={false} transparent opacity={0.85} />
      </mesh>
      {/* an order is carried as a sheet of paper, the same prop as a report */}
      <Person seated={false} id={desk.agentId} shirt={shirt(desk.role, colours)} stride={stride} carrying={a.trip.carrying === 'order' ? 'report' : a.trip.carrying} stampColour={colours.fail} />
    </group>
  )
}

/** Where each label sits in the world, and what it says. Pure: the DOM layer projects these. */
export interface LabelAnchor {
  key: string
  x: number
  y: number
  z: number
  kind: 'desk' | 'walker' | 'waiter'
  agentId: string
  name: string
  title: string
  word: string
  pose: RestPose | 'walk-up' | 'walk-back' | 'walk-in' | 'waiting'
}

/** What the bubble over a walking person says, in words. `other` is the far end's name. */
export function walkWord(trip: Pick<Trip, 'kind' | 'carrying'>, other: string): string {
  switch (trip.kind) {
    case 'up': return `report to ${other}`
    case 'back': return trip.carrying === 'sent back' ? `sent back by ${other}` : `accepted by ${other}, back to desk`
    case 'carry': return `an order for ${other}`
    case 'return': return `order given to ${other}, back to desk`
    case 'meet': return 'to the meeting room'
    case 'leave': return 'back from the meeting'
    case 'to-ceo': return 'to you, with an ask'
    case 'from-ceo': return 'answered, back to desk'
    default: return 'joined'
  }
}

/** One line for the event feed: what this trip drew, in words. OfficeView's feed uses it. */
export function tripFeedWord(trip: Pick<Trip, 'kind' | 'carrying' | 'dropped'>): string {
  if (trip.dropped) return 'shown at rest: three were already waiting'
  switch (trip.kind) {
    case 'up': return 'drew a walk up to the head, who keeps them there until a ruling'
    case 'back': return trip.carrying === 'sent back' ? 'drew a walk back, sent back' : 'drew a walk back, accepted'
    case 'carry': return 'drew an order carried to the desk it is for'
    case 'return': return 'drew the walk home after the order'
    case 'meet': return 'drew walks into the meeting room'
    case 'leave': return 'drew walks out of the meeting room'
    case 'to-ceo': return 'drew a walk to the CEO room'
    case 'from-ceo': return 'drew a walk back from the CEO room'
    default: return 'drew a walk in from the door'
  }
}

export function labelAnchors(floor: Floor, frame: OfficeFrame, meeting: string[] = [], unstarted?: Set<string>): LabelAnchor[] {
  const out: LabelAnchor[] = []
  const places = meetingPlaces(floor, seatedIds(frame, meeting))
  const ceo = ceoPlaces(floor, frame)
  const visits = headPlaces(floor, frame)
  for (const desk of floor.desks) {
    const f = frame.agents[desk.agentId]
    const pose = f?.pose ?? 'seated'
    const walking = f?.at === 'walking'
    const seat = places[desk.agentId]
    const spot = ceo[desk.agentId]
    if (spot) {
      out.push({
        key: `ceo:${desk.agentId}`, x: spot.x, z: spot.z, y: 2.0,
        kind: 'waiter', agentId: desk.agentId, name: desk.name, title: desk.label,
        word: 'waiting for you', pose: 'waiting',
      })
      continue
    }
    const v = visits[desk.agentId]
    if (v) {
      const head = floor.desks.find((d) => d.agentId === v.head)
      out.push({
        key: `desk:${desk.agentId}`, x: v.x, z: v.z, y: 2.0,
        kind: 'desk', agentId: desk.agentId, name: desk.name, title: desk.label,
        word: `report with ${head?.name ?? v.head}, waiting for a ruling`, pose: 'waiting',
      })
      continue
    }
    if (seat && !walking) {
      out.push({
        key: `desk:${desk.agentId}`, x: seat.x, z: seat.z, y: 1.62,
        kind: 'desk', agentId: desk.agentId, name: desk.name, title: desk.label,
        word: 'in the meeting', pose,
      })
      continue
    }
    // While someone walks, their own desk bubble ("away from desk") is dropped: the
    // walker's bubble says where they are, and the two would sit on top of each other.
    if (walking) continue
    const atDesk = !!f && f.present && !walking
    const lz = pose === 'standing' && atDesk ? DESK_D / 2 + 0.95 : DESK_D / 2 + 0.42
    const w = deskToWorld(desk, 0, lz)
    out.push({
      key: `desk:${desk.agentId}`, x: w.x, z: w.z,
      y: atDesk ? (pose === 'standing' ? 2.0 : 1.62) : 1.25,
      kind: 'desk', agentId: desk.agentId, name: desk.name, title: desk.label,
      word: walking ? 'away from desk' : stateWord(f, unstarted?.has(desk.agentId)), pose,
    })
  }
  const a = frame.active
  if (a) {
    const desk = floor.desks.find((d) => d.agentId === a.trip.agent)
    const path = desk ? pathBetween(floor, a.trip.from, a.trip.to) : []
    if (desk && path.length >= 2) {
      const p = pointAlong(path, a.t)
      const other = a.trip.kind === 'up' || a.trip.kind === 'carry' ? a.trip.to : a.trip.from
      const otherName = other.startsWith('desk:')
        ? floor.desks.find((d) => `desk:${d.agentId}` === other)?.name ?? other.slice(5)
        : other === 'stairs' ? 'another floor' : other === 'room:meeting' ? 'the meeting room' : other === 'room:ceo' ? 'the CEO room' : 'the door'
      out.push({
        key: `walker:${a.trip.id}`, x: p.x, y: 2.0, z: p.z, kind: 'walker',
        agentId: desk.agentId, name: desk.name, title: desk.label,
        word: walkWord(a.trip, otherName),
        pose: a.trip.kind === 'up' || a.trip.kind === 'carry' ? 'walk-up' : a.trip.carrying === 'sent back' ? 'walk-back' : 'walk-in',
      })
    }
  }
  return out
}
