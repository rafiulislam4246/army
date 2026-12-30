// Where every DOM label over the office floor goes. Pure. (th-office round 1 on r2-rooms.)
//
// The label layer projects world points to stage pixels; this decides the final box of
// each label so that, at every width:
//   1. every label sits inside the stage box (390: the clock, the chamber pill and a
//      room plate used to run off the right edge), and
//   2. no two labels overlap (1920: the walker's bubble used to cover desk bubbles).
//
// Labels are placed in priority order. Anything fixed (lamp, clock, room plates, desk
// bubbles) is placed first and stays where it is; the walker's bubble goes last and is
// the one that moves out of the way, so the only label that moves during a walk is the
// one already moving. A label that cannot fit anywhere without overlapping is hidden,
// never drawn on top of another (the side list still says everything in words).
//
// Erasable TypeScript only: test/office-labels.test.js imports this file directly.

export type LabelMode =
  /** centred above the anchor (bubbles, lamp) */
  | 'above'
  /** left edge at the anchor, vertically centred (the clock readout) */
  | 'right'
  /** top-left just below-right of the anchor (plates of rooms out on the floor) */
  | 'below'
  /** bottom-left just above the anchor (plates of rooms on the back wall) */
  | 'above-left'

export interface LabelBox {
  key: string
  /** Anchor in stage pixels. */
  x: number
  y: number
  w: number
  h: number
  mode: LabelMode
  /** Lower goes first and keeps its place. */
  priority: number
  /**
   * r3-camera: hide the label when its anchor is off the stage (the camera moved away
   * from it), instead of clamping it to the edge where it would name the wrong thing.
   */
  cull?: boolean
}

/** A rectangle in stage pixels no label may cover (r3-camera: a person on the floor). */
export interface Obstacle { l: number; t: number; r: number; b: number }

export interface Placed { left: number; top: number; hidden: boolean }

export const LABEL_PAD = 4
const GAP = 2

function base(b: LabelBox): { left: number; top: number } {
  switch (b.mode) {
    case 'above': return { left: b.x - b.w / 2, top: b.y - b.h }
    case 'right': return { left: b.x, top: b.y - b.h / 2 }
    case 'below': return { left: b.x - 8, top: b.y + 4 }
    case 'above-left': return { left: b.x, top: b.y - b.h - 4 }
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return hi < lo ? lo : Math.min(hi, Math.max(lo, v))
}

interface R { l: number; t: number; r: number; b: number }

function hits(a: R, list: R[]): boolean {
  for (const c of list) if (Math.min(a.r, c.r) - Math.max(a.l, c.l) > 0 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 0) return true
  return false
}

/** Final top-left of every label inside a W x H stage. Same input, same output. */
export function placeLabels(boxes: LabelBox[], W: number, H: number, pad = LABEL_PAD, obstacles: Obstacle[] = []): Record<string, Placed> {
  const order = boxes.map((b, i) => ({ b, i })).sort((p, q) => p.b.priority - q.b.priority || p.i - q.i)
  // obstacles are taken before any label: a label moves off a person, never the reverse
  const taken: R[] = obstacles.map((o) => ({ l: o.l, t: o.t, r: o.r, b: o.b }))
  const out: Record<string, Placed> = {}
  for (const { b } of order) {
    if (b.cull && (b.x < 0 || b.x > W || b.y < 0 || b.y > H)) { out[b.key] = { left: pad, top: pad, hidden: true }; continue }
    const p0 = base(b)
    const fit = (left: number, top: number) => {
      const l = clamp(left, pad, W - pad - b.w)
      const t = clamp(top, pad, H - pad - b.h)
      return { l, t, r: l + b.w, b: t + b.h }
    }
    // a label wider or taller than the stage cannot be inside it: hide it
    if (b.w > W - 2 * pad || b.h > H - 2 * pad) { out[b.key] = { left: pad, top: pad, hidden: true }; continue }
    let best: R | null = null
    const first = fit(p0.left, p0.top)
    if (!hits(first, taken)) best = first
    // nearest free slot: step up first (labels read above their anchor), then down, then sideways
    const stepY = b.h + GAP, stepX = Math.max(24, Math.round(b.w / 2))
    for (let k = 1; !best && k <= 14; k++) {
      const cands: [number, number][] = [[0, -k], [0, k], [-k, 0], [k, 0], [-k, -k], [k, -k], [-k, k], [k, k]]
      for (const [dx, dy] of cands) {
        const c = fit(p0.left + dx * stepX, p0.top + dy * stepY)
        if (!hits(c, taken)) { best = c; break }
      }
    }
    if (!best) { out[b.key] = { left: first.l, top: first.t, hidden: true }; continue }
    taken.push({ l: best.l - GAP / 2, t: best.t - GAP / 2, r: best.r + GAP / 2, b: best.b + GAP / 2 })
    out[b.key] = { left: best.l, top: best.t, hidden: false }
  }
  return out
}
