'use client'

// r3-avatar: the one office figure. Moved here from components/office/People.tsx so the
// office and the board card draw the same person. People.tsx imports Person and Chair
// from this file; DeskAvatar renders them at card size through one shared renderer
// (snapshot.tsx). Geometry and materials are the office's: lib/office/palette.ts for
// skin, hair, trousers, chair and paper; the shirt comes in by role (pose.ts shirt()).
//
// The optional props (arms, head, tie, skin, hair) default to exactly what the office
// drew before, so the office is unchanged; only the card asks for the extra poses.

import { MATERIAL as M } from '@/lib/office/palette'
import { tones, type ArmAngles } from './pose'

/**
 * A figure. Local frame: faces -z (toward the desk) when seated at yaw 0.
 * `stride` is the leg swing in radians, only non-zero while walking.
 */
export function Person({ seated, typing = false, z = 0, id, shirt: shirtColour, stride = 0, carrying = null, stampColour, arms, head, tie, skin: skinOverride, hair: hairOverride }: {
  seated: boolean; typing?: boolean; z?: number; id: string; shirt: string; stride?: number
  carrying?: 'report' | 'sent back' | null; stampColour?: string
  /** card poses: shoulder angles [x, z] for the left (s = -1) and right (s = 1) arm */
  arms?: readonly [ArmAngles, ArmAngles]
  /** card poses: head [forward tilt, side tilt], pivoting at the neck */
  head?: readonly [number, number]
  /** Rafiul only: a tie on the chest */
  tie?: string
  skin?: string
  hair?: string
}) {
  const t = tones(id, M.skin, M.hair)
  const skin = skinOverride ?? t.skin
  const hair = hairOverride ?? t.hair
  const hip = seated ? 0.5 : 0.82
  const neck = hip + 0.55
  return (
    <group position={[0, 0, z]} rotation={[0, Math.PI, 0]}>
      {/* legs */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 0.09, hip, 0]} rotation={[seated ? -Math.PI / 2 : s * stride, 0, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <boxGeometry args={[0.13, 0.46, 0.15]} />
            <meshStandardMaterial color={M.trousers} roughness={0.9} />
          </mesh>
        </group>
      ))}
      {seated ? [-1, 1].map((s) => (
        <mesh key={`shin${s}`} position={[s * 0.09, 0.25, 0.42]} castShadow>
          <boxGeometry args={[0.13, 0.48, 0.15]} />
          <meshStandardMaterial color={M.trousers} roughness={0.9} />
        </mesh>
      )) : null}
      {/* torso */}
      <mesh position={[0, hip + 0.27, 0]} castShadow>
        <boxGeometry args={[0.38, 0.52, 0.24]} />
        <meshStandardMaterial color={shirtColour} roughness={0.85} />
      </mesh>
      {tie ? (
        <mesh position={[0, hip + 0.3, 0.125]}>
          <boxGeometry args={[0.06, 0.36, 0.012]} />
          <meshStandardMaterial color={tie} roughness={0.7} />
        </mesh>
      ) : null}
      {/* arms: forward to the keys when typing, forward holding paper when carrying */}
      {[-1, 1].map((s) => {
        const a = arms?.[s < 0 ? 0 : 1]
        const rx = a ? a[0] : typing || carrying ? -1.15 : seated ? -0.3 : -s * stride
        return (
          <group key={`arm${s}`} position={[s * 0.24, hip + 0.48, 0]} rotation={[rx, 0, a ? a[1] : 0]}>
            <mesh position={[0, -0.21, 0]} castShadow>
              <boxGeometry args={[0.1, 0.44, 0.11]} />
              <meshStandardMaterial color={shirtColour} roughness={0.85} />
            </mesh>
          </group>
        )
      })}
      {/* head and hair, pivoting at the neck (upright unless a card pose tilts it) */}
      <group position={[0, neck, 0]} rotation={[head?.[0] ?? 0, 0, head?.[1] ?? 0]}>
        <mesh position={[0, 0.15, 0]} castShadow>
          <sphereGeometry args={[0.15, 18, 14]} />
          <meshStandardMaterial color={skin} roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.21, -0.02]} scale={[1.05, 0.75, 1.05]}>
          <sphereGeometry args={[0.15, 18, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={hair} roughness={0.9} />
        </mesh>
      </group>
      {carrying ? (
        <group position={[0, hip + 0.3, 0.38]} rotation={[-0.5, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.24, 0.02, 0.32]} />
            <meshStandardMaterial color={M.paper} />
          </mesh>
          {carrying === 'sent back' && stampColour ? (
            <mesh position={[0, 0.012, 0.02]} rotation={[0, 0.4, 0]}>
              <boxGeometry args={[0.2, 0.004, 0.06]} />
              <meshBasicMaterial color={stampColour} toneMapped={false} />
            </mesh>
          ) : null}
        </group>
      ) : null}
    </group>
  )
}

/** An office chair. `z` is its distance from the desk centre, along the sitter's back. */
export function Chair({ z }: { z: number }) {
  return (
    <group position={[0, 0, z]}>
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[0.46, 0.08, 0.44]} />
        <meshStandardMaterial color={M.chair} roughness={1} />
      </mesh>
      <mesh position={[0, 0.78, 0.22]} castShadow>
        <boxGeometry args={[0.44, 0.5, 0.07]} />
        <meshStandardMaterial color={M.chair} roughness={1} />
      </mesh>
      <mesh position={[0, 0.22, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.42, 8]} />
        <meshStandardMaterial color={M.metal} metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.26, 0.26, 0.03, 10]} />
        <meshStandardMaterial color={M.graphite} />
      </mesh>
    </group>
  )
}
