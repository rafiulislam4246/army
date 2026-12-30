// r3-avatar: the office person, as data. Pure, no runtime imports, so node --test can
// load it directly (dashboard/test/character.test.ts).
//
// One character across the board and the office. Figure.tsx draws it with three.js;
// People.tsx (the office) and DeskAvatar.tsx (the board card) both import that one
// drawing. What lives here is what both sides must agree on: the shirt per role, the
// skin and hair per agent id, and how each live state is posed at a desk with a laptop.

import type { RestPose } from '../../lib/office/movement'
import type { AgentRole } from '../../lib/types'

/** The brand colours the figure reads (a subset of office/brand.ts BrandColours). */
export interface ShirtColours { ink: string; brand: string; brandBright: string; warm: string }

/** Who the card shows: a worker by role, or Rafiul himself, who is not a worker. */
export type AvatarRole = AgentRole | 'rafiul'

/** What the card poses: the office's rest pose, or Rafiul's own. */
export type CardPose = RestPose | 'rafiul'

export function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

/** Fabric colours in the scene, by role. On cloth, brand-bright is a material, not text. */
export function shirt(role: AgentRole, c: ShirtColours): string {
  if (role === 'commander' || role === 'manager') return c.ink
  if (role === 'tech-head') return c.brand
  if (role === 'qa') return c.warm
  return c.brandBright
}

/** Skin and hair for an agent id, from the office palette's lists. Same id, same person. */
export function tones(id: string, skin: readonly string[], hair: readonly string[]): { skin: string; hair: string } {
  const h = hash(id)
  return { skin: skin[h % skin.length], hair: hair[(h >> 3) % hair.length] }
}

/** Arm rotation [x, z] in radians, at the shoulder, in the figure's own frame.
 *  Index 0 is the arm nearer the card camera; a positive z swings it in toward the head. */
export type ArmAngles = readonly [number, number]

export interface PoseSpec {
  /** seated on the chair at the laptop, or on their feet */
  body: 'seated' | 'standing'
  /** arms forward to the keys (the office's own typing pose) */
  typing: boolean
  /** shoulder angles [left, right]; absent = the office default for body/typing */
  arms?: readonly [ArmAngles, ArmAngles]
  /** head [forward tilt, side tilt]; absent = upright */
  head?: readonly [number, number]
  /** the laptop: lit and working, dark, showing a failure, or shut */
  screen: 'lit' | 'dark' | 'fail' | 'closed'
  /** where they stand when standing: behind the chair, or beside the desk having left it */
  stand?: 'behind-chair' | 'beside-desk' | 'behind-ceo-desk'
  /** Rafiul: white shirt and tie, his walnut desk and lamp, no laptop */
  ceo?: boolean
}

/**
 * Each live state, at a desk with a laptop. The rule from the brief: a typing agent is
 * typing on the card, a stuck one is not. Every pose differs from `typing` in at least
 * one of arms, head, body or screen (asserted in dashboard/test/character.test.ts).
 */
export const CARD_POSE: Record<CardPose, PoseSpec> = {
  // working: hands on the keys, screen lit
  typing: { body: 'seated', typing: true, screen: 'lit' },
  // verifying: one hand on the keys, the other at the chin, reading the screen
  checking: { body: 'seated', typing: false, arms: [[-2.05, 0.5], [-1.15, 0]], head: [0.12, 0], screen: 'lit' },
  // waiting: up from the chair, standing behind it, screen dark
  standing: { body: 'standing', typing: false, screen: 'dark', stand: 'behind-chair' },
  // blocked: hands off the keys, one hand on the head, head down, screen dark
  stuck: { body: 'seated', typing: false, arms: [[-2.85, 0.55], [-0.25, 0]], head: [0.38, 0.12], screen: 'dark' },
  // genuinely away from the desk (walking, meeting, a head's desk, the CEO room): laptop shut,
  // out of the chair, standing beside the desk. No live state maps here any more.
  away: { body: 'standing', typing: false, screen: 'closed', stand: 'beside-desk' },
  // done (Rafiul, 29 Dec): still in the chair, hands resting on the desk, laptop shut
  finished: { body: 'seated', typing: false, arms: [[-0.95, 0.12], [-0.95, -0.12]], head: [0.05, 0], screen: 'closed' },
  // failed: slumped, head down, arms flat on the desk, screen showing the failure
  failed: { body: 'seated', typing: false, arms: [[-1.45, 0.1], [-1.45, -0.1]], head: [0.62, 0], screen: 'fail' },
  // idle: seated, hands in the lap, screen dark
  seated: { body: 'seated', typing: false, screen: 'dark' },
  // working, no heartbeat for 20m+: leaning back, hands in the lap, screen dark
  quiet: { body: 'seated', typing: false, arms: [[-0.15, 0], [-0.15, 0]], head: [-0.28, 0], screen: 'dark' },
  // Rafiul: on his feet behind his own walnut desk, white shirt and tie
  rafiul: { body: 'standing', typing: false, arms: [[-0.12, 0.08], [-0.12, -0.08]], screen: 'closed', stand: 'behind-ceo-desk', ceo: true },
}

/** The state word a person reads under the card, matching the office's bubbles. */
export const POSE_WORD: Record<CardPose, string> = {
  typing: 'working', checking: 'checking work', standing: 'waiting', stuck: 'stuck',
  away: 'away from the desk', finished: 'finished', failed: 'could not finish', seated: 'free', quiet: 'working, but silent for 20 minutes',
  rafiul: 'you',
}

/** Rafiul's fixed look. Not hashed: he is one person, not a seat in the roster. */
export const RAFIUL = { skinIndex: 2, hairIndex: 0 } as const

/** Everything that changes the picture, so two cards that look the same share one render. */
export function avatarKey(p: { pose: CardPose; shirt: string; skin: string; hair: string; tie?: string }): string {
  return [p.pose, p.shirt, p.skin, p.hair, p.tie ?? ''].join('|')
}
