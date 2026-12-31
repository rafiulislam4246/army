// The org chart's zoom, as arithmetic. Pure: no React, no DOM, so a test can hold it.
//
// One number, z, describes the whole range, from every person on one screen up to a card
// at twice its size. 1 is a full card at its designed size. At FULL_FROM and above the
// full cards are drawn at scale z; below it the compact cards are drawn at scale 2z,
// because a compact column is about half a full one. So zooming runs through the compact
// card as the readable middle, and nothing jumps in size where the two meet.

export type CardMode = 'full' | 'compact'
export interface View { mode: CardMode; scale: number }

/** The smallest font size in either card, in CSS px (--nx-fs-ui). */
export const SMALLEST_FONT = 12

/* THE 11px TEXT FLOOR (Rafiul, 30 December 2026, order msg-my8gu2sm-c21k).
   The floor is about what the system SHIPS, not about what he chooses to look at.
     - Zooming IN never lands on text under 11px. From a fit that is smaller than that,
       the first step in goes straight to READABLE_Z.
     - Zooming OUT is his decision at that moment, and it may go smaller.
     - Fit-to-screen may go smaller too: he ordered every person on one screen at any
       headcount, and scrolling is the failure, not small text.
   Both constants below are that floor: 0.92 x 12px = 11.04px. */
export const FULL_FROM = 0.92
export const READABLE_Z = 0.46 // compact cards at scale 0.92

const COMPACT_PER_Z = 2
/** Fit may enlarge a compact tree to use a big screen, but not to a poster. */
const COMPACT_FIT_MAX = 1.6
export const Z_MAX = 2
export const Z_MIN = 0.05
/** One press of a button or a key. */
export const STEP = 1.25

export function viewOf(z: number): View {
  return z >= FULL_FROM ? { mode: 'full', scale: z } : { mode: 'compact', scale: z * COMPACT_PER_Z }
}

export interface Size { width: number; height: number }

/** The z that puts the whole tree inside the box, both ways, at any headcount. */
export function fitZ(box: Size, full: Size, compact: Size): number {
  const down = (n: number) => Math.floor(n * 1e4) / 1e4 // never round up past the box
  const f = Math.min(box.width / full.width, box.height / full.height)
  if (f >= FULL_FROM) return down(Math.min(1, f))
  const c = Math.min(box.width / compact.width, box.height / compact.height, COMPACT_FIT_MAX)
  return Math.max(1e-4, down(c / COMPACT_PER_Z))
}

/** Multiply z. Inward it lands at READABLE_Z or above; outward it is free down to Z_MIN. */
export function zoomBy(z: number, factor: number): number {
  if (factor > 1) return Math.min(Z_MAX, Math.max(READABLE_Z, z * factor))
  if (factor < 1) return Math.max(Math.min(z, Z_MIN), z * factor)
  return z
}

/** A wheel event's zoom factor. A trackpad pinch arrives as many small deltas. */
export function wheelFactor(deltaY: number, deltaMode: number): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY
  return Math.min(STEP, Math.max(1 / STEP, Math.exp(-px * 0.0025)))
}

export type ZoomAction = 'in' | 'out' | 'reset'
export interface KeyLike { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }

/** The key's action. With Ctrl or Cmd held it stays the browser's own page zoom. */
export function keyAction(e: KeyLike): ZoomAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null
  if (e.key === '+' || e.key === '=') return 'in'
  if (e.key === '-' || e.key === '_') return 'out'
  if (e.key === '0') return 'reset'
  return null
}
