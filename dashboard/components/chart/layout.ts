// The org chart's geometry. Pure: no React, no DOM, so a test can hold it to the
// numbers in BRIEF.md Job 1 (root centred, left edge of the tree at the content box).
//
// d3-hierarchy's tidy tree places every node in leaf units. Two things are added on top:
//
// 1. Sibling order. d3 puts a parent at the midpoint of its first and last child, so a
//    heavy subtree at one end drags the parent (and so the root) off centre. Children are
//    laid out organ-pipe: the largest subtree in the middle, the smallest at both ends.
//    Rank order is not lost: within one size the original order is kept.
// 2. Width. The tree is drawn symmetric about the root, so the root sits on the centre
//    line. The column width stretches until the tree fills the box it is given, up to
//    `maxCol` (then the caller centres the narrower tree); below `minCol` it stops
//    shrinking and the tree scrolls instead.

import { hierarchy, tree, type HierarchyNode } from 'd3-hierarchy'

export interface TreeItem {
  id: string
  /** null, or an id not in the list, hangs the item off the root. */
  parentId: string | null
  /** Card height in px. One row is as tall as its tallest card. */
  height: number
}

export interface PlacedNode {
  id: string
  parentId: string | null
  depth: number
  /** Left edge of the card, px from the tree's left edge. */
  x: number
  /** Top edge of the card, px from the tree's top edge. */
  y: number
  w: number
  h: number
}

export interface PlacedLink { from: string; to: string; d: string }

export interface TreeGeometry {
  nodes: PlacedNode[]
  links: PlacedLink[]
  width: number
  height: number
  col: number
  /** Centre line of the root card, px from the tree's left edge. */
  rootCentre: number
}

export interface LayoutOptions {
  /** The width the tree may fill, px. */
  available: number
  minCol: number
  /** The widest a column gets. A small team keeps fixed-width cards and the tree is
   *  centred in its box, instead of each card stretching across the screen. */
  maxCol?: number
  gapX: number
  gapY: number
}

const GHOST = '\u0000ghost:'

interface Datum { id: string; item: TreeItem | null; kids: Datum[] }

function leafCount(d: Datum): number {
  return d.kids.length ? d.kids.reduce((n, k) => n + leafCount(k), 0) : 1
}

/** Largest in the middle, smallest at the ends; stable within one size. */
export function organPipe<T>(list: T[], size: (t: T) => number): T[] {
  const ranked = list.map((t, i) => ({ t, i, s: size(t) })).sort((a, b) => b.s - a.s || a.i - b.i)
  const out: typeof ranked = []
  ranked.forEach((r, k) => (k % 2 === 0 ? out.push(r) : out.unshift(r)))
  return out.map((r) => r.t)
}

export function layoutTree(rootId: string, rootHeight: number, items: TreeItem[], opt: LayoutOptions): TreeGeometry {
  const byId = new Map<string, Datum>()
  const root: Datum = { id: rootId, item: { id: rootId, parentId: null, height: rootHeight }, kids: [] }
  byId.set(rootId, root)
  for (const it of items) if (it.id !== rootId) byId.set(it.id, { id: it.id, item: it, kids: [] })
  for (const it of items) {
    if (it.id === rootId) continue
    const parent = (it.parentId && it.parentId !== it.id && byId.get(it.parentId)) || root
    parent.kids.push(byId.get(it.id)!)
  }
  // A cycle in reportsTo would leave nodes unreachable from the root; hang them off it.
  const reach = new Set<string>()
  const walk = (d: Datum) => { if (reach.has(d.id)) return; reach.add(d.id); d.kids.forEach(walk) }
  walk(root)
  for (const d of byId.values()) {
    if (reach.has(d.id)) continue
    for (const p of byId.values()) p.kids = p.kids.filter((k) => k !== d)
    root.kids.push(d)
    walk(d)
  }
  const order = (d: Datum) => { d.kids = organPipe(d.kids, leafCount); d.kids.forEach(order) }
  order(root)

  // Every person keeps a column of their own. Without this the tidy tree tucks a
  // childless head (qa, supervisor) in beside a wide neighbour's subtree, the two
  // sides of the root come out unequal, and the root drifts off the centre line.
  // A ghost chain under each shallow leaf reserves its column; ghosts are never drawn.
  let maxDepth = 0
  const depthOf = (d: Datum, k: number) => { maxDepth = Math.max(maxDepth, k); d.kids.forEach((c) => depthOf(c, k + 1)) }
  depthOf(root, 0)
  const pad = (d: Datum, k: number) => {
    if (!d.kids.length && k < maxDepth) {
      let tip = d
      for (let j = k + 1; j <= maxDepth; j++) {
        const g: Datum = { id: `${GHOST}${d.id}:${j}`, item: null, kids: [] }
        tip.kids.push(g)
        tip = g
      }
      return
    }
    d.kids.forEach((c) => pad(c, k + 1))
  }
  pad(root, 0)

  const h: HierarchyNode<Datum> = hierarchy(root, (d) => d.kids)
  const laid = tree<Datum>().nodeSize([1, 1]).separation(() => 1)(h)
  const every = laid.descendants()
  const all = every.filter((n) => n.data.item !== null)

  const rx = laid.x
  let left = 0
  let right = 0
  for (const n of every) {
    left = Math.max(left, rx - n.x)
    right = Math.max(right, n.x - rx)
  }
  const half = Math.max(left, right)
  const units = 2 * half + 1
  const col = Math.max(opt.minCol, Math.min(opt.maxCol ?? Infinity, Math.floor(opt.available / units)))
  const w = col - opt.gapX

  const rowH: number[] = []
  for (const n of all) rowH[n.depth] = Math.max(rowH[n.depth] ?? 0, n.data.item?.height ?? 0)
  const rowTop: number[] = []
  rowH.forEach((rh, i) => { rowTop[i] = i === 0 ? 0 : rowTop[i - 1] + rowH[i - 1] + opt.gapY })

  const centreOf = (x: number) => (x - rx + half) * col + col / 2
  const nodes: PlacedNode[] = all.map((n) => ({
    id: n.data.id,
    parentId: n.parent ? n.parent.data.id : null,
    depth: n.depth,
    x: centreOf(n.x) - w / 2,
    y: rowTop[n.depth],
    w,
    h: n.data.item?.height ?? 0,
  }))
  const at = new Map(nodes.map((n) => [n.id, n]))
  const links: PlacedLink[] = laid.links().filter(({ target }) => target.data.item !== null).map(({ source, target }) => {
    const p = at.get(source.data.id)!
    const c = at.get(target.data.id)!
    const px = p.x + p.w / 2
    const cx = c.x + c.w / 2
    const mid = c.y - opt.gapY / 2
    return { from: p.id, to: c.id, d: `M ${px} ${p.y + p.h} V ${mid} H ${cx} V ${c.y}` }
  })
  const last = rowH.length - 1
  return {
    nodes,
    links,
    width: units * col,
    height: last < 0 ? 0 : rowTop[last] + rowH[last],
    col,
    rootCentre: centreOf(rx),
  }
}
