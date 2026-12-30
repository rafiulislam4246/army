'use client'

// r3-avatar: the card's scene. The office figure (Figure.tsx) at a desk with a laptop,
// posed from the agent's live state (pose.ts CARD_POSE). Materials from the office
// palette; the shirt, the lit screen and the failure colour from the brand tokens, as
// in the office. Rafiul's own card is a different scene: his walnut desk and lamp (the
// CEO room's), no laptop, white shirt and tie, on his feet.
//
// This is drawn only through snapshot.tsx, once per distinct look, into a still image.

import { MATERIAL as M } from '@/lib/office/palette'
import { Chair, Person } from './Figure'
import type { PoseSpec } from './pose'
import type { View } from './snapshot'

export interface SceneColours { brandDeep: string; brandBright: string; fail: string; ink: string }

const TOP = 0.74
const DW = 1.2
const DD = 0.62
const SEAT_Z = DD / 2 + 0.42

/** The camera for a pose: over the shoulder when seated, pulled back when on their feet. */
export function viewFor(spec: PoseSpec): View {
  if (spec.ceo) return { position: [1.55, 2.0, 2.7], target: [0, 1.0, -0.15], fov: 33 }
  if (spec.body === 'standing') return { position: [2.2, 2.45, 3.25], target: [0, 0.95, 0.45], fov: 33 }
  return { position: [1.75, 2.05, 2.35], target: [0, 0.82, 0.3], fov: 31 }
}

export function DeskScene({ spec, id, shirt, skin, hair, tie, colours }: {
  spec: PoseSpec; id: string; shirt: string; skin: string; hair: string; tie?: string; colours: SceneColours
}) {
  return (
    <group>
      {/* a patch of the office floor under the desk, so the figure stands somewhere */}
      <mesh position={[0, 0, 0.25]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1.35, 48]} />
        <meshStandardMaterial color={M.floorWood} roughness={0.85} />
      </mesh>
      {spec.ceo ? <CeoDesk /> : <WorkDesk spec={spec} colours={colours} />}
      {spec.ceo ? null : <Chair z={spec.body === 'seated' ? SEAT_Z : DD / 2 + 0.12} />}
      <Figure spec={spec} id={id} shirt={shirt} skin={skin} hair={hair} tie={tie} />
    </group>
  )
}

function Figure({ spec, id, shirt, skin, hair, tie }: { spec: PoseSpec; id: string; shirt: string; skin: string; hair: string; tie?: string }) {
  const person = (
    <Person seated={spec.body === 'seated'} typing={spec.typing} id={id} shirt={shirt} skin={skin} hair={hair} tie={tie} arms={spec.arms} head={spec.head} />
  )
  if (spec.body === 'seated') return <group position={[0, 0, SEAT_Z]}>{person}</group>
  if (spec.stand === 'behind-ceo-desk') {
    // behind his desk, facing out of the card
    return <group position={[0, 0, -0.55]} rotation={[0, Math.PI, 0]}>{person}</group>
  }
  if (spec.stand === 'beside-desk') {
    // out of the chair, beside the desk, turned toward the viewer: packed up for the day
    return <group position={[-(DW / 2 + 0.3), 0, 0.45]} rotation={[0, -Math.PI * 0.75, 0]}>{person}</group>
  }
  return <group position={[0, 0, DD / 2 + 0.95]}>{person}</group>
}

function WorkDesk({ spec, colours }: { spec: PoseSpec; colours: SceneColours }) {
  return (
    <group>
      <mesh position={[0, TOP - 0.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[DW, 0.04, DD]} />
        <meshStandardMaterial color={M.oak} roughness={0.55} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (DW / 2 - 0.08), (TOP - 0.04) / 2, 0]} castShadow>
          <boxGeometry args={[0.045, TOP - 0.04, DD - 0.1]} />
          <meshStandardMaterial color={M.graphite} metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
      <mesh position={[0, 0.5, -DD / 2 + 0.03]}>
        <boxGeometry args={[DW - 0.2, 0.38, 0.03]} />
        <meshStandardMaterial color={M.sofaDark} roughness={1} />
      </mesh>
      {/* mug */}
      <mesh position={[0.42, TOP + 0.045, -0.08]} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 0.09, 16]} />
        <meshStandardMaterial color={M.terracotta} roughness={0.55} />
      </mesh>
      <Laptop screen={spec.screen} colours={colours} />
    </group>
  )
}

/** The laptop: a base on the desk and a lid hinged at its back edge. */
function Laptop({ screen, colours }: { screen: PoseSpec['screen']; colours: SceneColours }) {
  const z = 0.06
  const open = screen !== 'closed'
  return (
    <group position={[0, TOP, z]}>
      <mesh position={[0, 0.011, 0]} castShadow>
        <boxGeometry args={[0.42, 0.022, 0.29]} />
        <meshStandardMaterial color={M.metal} metalness={0.5} roughness={0.4} />
      </mesh>
      {open ? (
        <mesh position={[0, 0.023, 0.035]}>
          <boxGeometry args={[0.36, 0.003, 0.15]} />
          <meshStandardMaterial color={M.charcoal} roughness={0.8} />
        </mesh>
      ) : null}
      {/* lid: open and leaning back, or shut flat over the keys */}
      <group position={[0, 0.022, -0.145]} rotation={[open ? -0.28 : Math.PI / 2, 0, 0]}>
        <mesh position={[0, 0.14, 0]} castShadow>
          <boxGeometry args={[0.42, 0.28, 0.014]} />
          <meshStandardMaterial color={M.metal} metalness={0.5} roughness={0.4} />
        </mesh>
        {open ? <Screen screen={screen} colours={colours} /> : null}
      </group>
    </group>
  )
}

function Screen({ screen, colours }: { screen: PoseSpec['screen']; colours: SceneColours }) {
  const face = screen === 'lit' ? colours.brandDeep : screen === 'fail' ? colours.fail : M.screenOff
  return (
    <group position={[0, 0.14, 0.0075]}>
      <mesh>
        <planeGeometry args={[0.38, 0.24]} />
        <meshBasicMaterial color={face} toneMapped={false} />
      </mesh>
      {screen === 'lit' ? [0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[-0.17 + (0.24 - (i % 3) * 0.05) / 2 + (i % 2) * 0.03, 0.08 - i * 0.045, 0.001]}>
          <planeGeometry args={[0.24 - (i % 3) * 0.05, 0.016]} />
          <meshBasicMaterial color={colours.brandBright} toneMapped={false} />
        </mesh>
      )) : null}
      {screen === 'fail' ? (
        <mesh position={[0, 0, 0.001]}>
          <planeGeometry args={[0.2, 0.03]} />
          <meshBasicMaterial color={M.paper} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  )
}

/** Rafiul's desk: the CEO room's walnut top on two panels, and his desk lamp. */
function CeoDesk() {
  return (
    <group>
      <mesh position={[0, TOP, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.5, 0.06, 0.72]} />
        <meshStandardMaterial color={M.walnut} roughness={0.5} />
      </mesh>
      {[-0.7, 0.7].map((k) => (
        <mesh key={k} position={[k, 0.36, 0]} castShadow>
          <boxGeometry args={[0.06, 0.72, 0.68]} />
          <meshStandardMaterial color={M.walnutDark} roughness={0.6} />
        </mesh>
      ))}
      <group position={[0.5, TOP + 0.03, -0.12]}>
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.015, 0.015, 0.4, 8]} />
          <meshStandardMaterial color={M.graphite} />
        </mesh>
        <mesh position={[0, 0.42, 0]}>
          <coneGeometry args={[0.14, 0.14, 16, 1, true]} />
          <meshStandardMaterial color={M.graphiteSoft} side={2} />
        </mesh>
      </group>
      {/* a paper on his desk and his mug */}
      <mesh position={[-0.25, TOP + 0.035, 0.08]} rotation={[0, 0.2, 0]} castShadow>
        <boxGeometry args={[0.24, 0.008, 0.32]} />
        <meshStandardMaterial color={M.paper} />
      </mesh>
      <mesh position={[-0.55, TOP + 0.075, -0.05]} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 0.09, 16]} />
        <meshStandardMaterial color={M.ceramic} roughness={0.55} />
      </mesh>
    </group>
  )
}
