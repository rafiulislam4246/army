// Run: node --test dashboard/test/chart-layout.test.ts   (Node 23.6+ strips the types)
//
// staff-board, r3-chart. BRIEF.md Job 1: the org chart is a d3-hierarchy tree, root
// centred, children spread either side, the left edge of the tree at the content box.
import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutTree, organPipe } from '../components/chart/layout.ts'
import { FULL_FROM, fitZ, viewOf } from '../components/chart/zoom.ts'

// The shape of run 2026-12-29: commander -> mgr -> two heads (4 and 2 staff), qa, supervisor.
const ROSTER: [string, string | null][] = [
  ['commander', null], ['mgr', 'commander'],
  ['th-ux', 'mgr'], ['th-office', 'mgr'], ['qa-r3', 'mgr'], ['supervisor', 'mgr'],
  ['s1', 'th-ux'], ['s2', 'th-ux'], ['s3', 'th-ux'], ['s4', 'th-ux'],
  ['o1', 'th-office'], ['o2', 'th-office'],
]
const items = ROSTER.map(([id, parentId]) => ({ id, parentId, height: 200 }))
const opt = { available: 1584, minCol: 188, gapX: 14, gapY: 48 }

test('root is on the centre line and the tree fills the box from its left edge', () => {
  const g = layoutTree('human', 200, items, opt)
  assert.equal(g.width <= opt.available, true, `width ${g.width} fits ${opt.available}`)
  assert.ok(Math.abs(g.rootCentre - g.width / 2) < 0.5, `root at ${g.rootCentre} of ${g.width}`)
  const leftmost = Math.min(...g.nodes.map((n) => n.x))
  assert.ok(leftmost < 120, `left edge ${leftmost}px`)
  const kids = g.nodes.filter((n) => n.parentId === 'mgr').map((n) => n.x + n.w / 2)
  const mgr = g.nodes.find((n) => n.id === 'mgr')!
  const c = mgr.x + mgr.w / 2
  assert.ok(kids.some((x) => x < c) && kids.some((x) => x > c), 'children on both sides')
})

test('no two cards in one row overlap', () => {
  const g = layoutTree('human', 200, items, opt)
  for (const a of g.nodes) for (const b of g.nodes) {
    if (a === b || a.depth !== b.depth) continue
    assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x, `${a.id} overlaps ${b.id}`)
  }
})

test('a narrow box keeps the column at minCol; the zoom does the shrinking, not the column', () => {
  const g = layoutTree('human', 200, items, { ...opt, available: 358 })
  assert.equal(g.col, opt.minCol)
  assert.ok(g.width > 358)
})

test('every link is a dashed-ready elbow from parent bottom to child top', () => {
  const g = layoutTree('human', 200, items, opt)
  assert.equal(g.links.length, ROSTER.length)
  for (const l of g.links) assert.match(l.d, /^M [\d.]+ [\d.]+ V [\d.]+ H [\d.]+ V [\d.]+$/)
})

test('organPipe puts the largest in the middle and the smallest at the ends', () => {
  const out = organPipe(['a', 'bbbb', 'cc', 'd'], (s) => s.length)
  assert.equal(out.indexOf('bbbb') > 0 && out.indexOf('bbbb') < 3, true)
  assert.equal(out[0].length + out[3].length <= 3, true)
})

test('a reportsTo cycle does not drop people', () => {
  const g = layoutTree('human', 200, [{ id: 'a', parentId: 'b', height: 100 }, { id: 'b', parentId: 'a', height: 100 }], opt)
  assert.deepEqual(g.nodes.map((n) => n.id).sort(), ['a', 'b', 'human'])
})

test('cards keep their own measured height; a row is as tall as its tallest card', () => {
  const g = layoutTree('human', 180, [
    { id: 'a', parentId: null, height: 200 }, { id: 'b', parentId: null, height: 320 },
    { id: 'c', parentId: 'a', height: 150 },
  ], opt)
  const at = Object.fromEntries(g.nodes.map((n) => [n.id, n]))
  assert.equal(at.a.h, 200)
  assert.equal(at.b.h, 320)
  assert.equal(at.c.y, at.b.y + 320 + opt.gapY, 'next row starts under the tallest card')
  const link = g.links.find((l) => l.to === 'c')!
  assert.match(link.d, new RegExp(`^M [\\d.]+ ${at.a.y + 200} `), 'line leaves from the parent card’s own bottom')
})

// qa-r3 CH7: with one to three people every card stretched to fill the row (1568px).
for (const n of [1, 2, 3]) {
  test(`${n} agent(s): cards stay at the capped width and the root stays centred`, () => {
    const few = Array.from({ length: n }, (_, i) => ({ id: `a${i}`, parentId: i === 0 ? null : 'a0', height: 200 }))
    const g = layoutTree('human', 200, few, { ...opt, maxCol: 256 })
    for (const node of g.nodes) assert.ok(node.w <= 256 - opt.gapX && node.w >= opt.minCol - opt.gapX, `${node.id} is ${node.w}px wide`)
    assert.ok(g.width < opt.available, `tree ${g.width}px is narrower than the ${opt.available}px box, so the page centres it`)
    assert.ok(Math.abs(g.rootCentre - g.width / 2) < 0.5, `root at ${g.rootCentre} of ${g.width}`)
  })
}

test('without the cap a small team does stretch (the cap is what holds it)', () => {
  const g = layoutTree('human', 200, [{ id: 'a', parentId: null, height: 200 }], opt)
  assert.ok(g.nodes[0].w > 500)
})

// r4-chart Job 2: a compact-card fallback fits the 13-person roster at 1920/1440/1280
// without horizontal scroll, and still gives full-width cards to 1/2/3-person runs.
const COMPACT = { minCol: 72, maxCol: 96, gapX: 6, gapY: 24 }
const FULL = { minCol: 190, maxCol: 256, gapX: 16, gapY: 48 }
const MIN_ZOOM = FULL_FROM

function roster(n: number, spread: 'flat' | 'balanced' = 'balanced'): [string, string | null][] {
  // 'balanced': one head over five staff, mimicking the mgr shape of real runs.
  const out: [string, string | null][] = [['commander', null]]
  if (spread === 'flat') for (let i = 1; i < n; i++) out.push([`p${i}`, 'commander'])
  else {
    out.push(['mgr', 'commander'])
    for (let i = 2; i < n; i++) out.push([`p${i}`, 'mgr'])
  }
  return out
}

function treeWidth(roster: [string, string | null][], o: typeof FULL, available: number, height = 200) {
  const items = roster.map(([id, parentId]) => ({ id, parentId, height }))
  return layoutTree('human', height, items, { ...o, available })
}

for (const w of [1920, 1440, 1280]) {
  test(`13-person roster: full-mode zoom falls below ${MIN_ZOOM} at ${w}, so the fallback is needed`, () => {
    const g = treeWidth(roster(13), FULL, w)
    assert.ok(w / g.width < MIN_ZOOM, `full zoom ${(w / g.width).toFixed(2)} should be below ${MIN_ZOOM}`)
  })
  // The chart lives inside the dashboard shell, which eats ~336px of chrome at every width:
  // at viewport 1920 the chart box measures ~1584, at 1440 ~1104, at 1280 ~944.
  test(`13-person roster: compact-mode tree fits box width at ${w} with no horizontal scroll`, () => {
    const box = w - 336
    const g = treeWidth(roster(13), COMPACT, box, 96)
    assert.ok(g.width <= box, `compact width ${g.width} must not exceed ${box}`)
  })
}

for (const n of [1, 2, 3]) {
  test(`${n}-person roster: full mode fits 1920, compact never needed`, () => {
    const g = treeWidth(roster(n), FULL, 1920)
    assert.ok(1920 / g.width >= MIN_ZOOM, `full zoom ${(1920 / g.width).toFixed(2)} must be ≥ ${MIN_ZOOM}`)
    for (const node of g.nodes) assert.ok(node.w <= 280, `${node.id} is ${node.w}px, over the 280 cap`)
  })
}

// Rafiul, 30 December: "Scrolling is the failure, not the fallback." This replaces the test
// that asserted a 40-person tree scrolls inside its box.
for (const n of [1, 13, 40, 120]) for (const [w, h] of [[1584, 800], [1104, 640], [944, 560], [1848, 800], [350, 520]]) {
  for (const spread of ['flat', 'balanced'] as const) {
    test(`${n} people (${spread}) in a ${w}x${h} box: fitted, every card is inside the box`, () => {
      const full = treeWidth(roster(n, spread).slice(0, n), FULL, w)
      const compact = treeWidth(roster(n, spread).slice(0, n), COMPACT, w, 96)
      const { mode, scale } = viewOf(fitZ({ width: w, height: h }, full, compact))
      const g = mode === 'full' ? full : compact
      assert.equal(g.nodes.length, n + 1, 'nobody dropped')
      for (const c of g.nodes) {
        assert.ok(c.x * scale >= 0 && (c.x + c.w) * scale <= w, `${c.id} spans ${c.x * scale}..${(c.x + c.w) * scale} of ${w}`)
        assert.ok(c.y * scale >= 0 && (c.y + c.h) * scale <= h, `${c.id} ends at ${(c.y + c.h) * scale} of ${h}`)
      }
      assert.ok(g.width * scale <= w && g.height * scale <= h, 'the drawing itself is inside the box')
    })
  }
}

test('compact-mode card width never exceeds the COMPACT_GEO.maxCol', () => {
  const g = treeWidth(roster(6), COMPACT, 1584, 96)
  for (const node of g.nodes) assert.ok(node.w <= COMPACT.maxCol - COMPACT.gapX, `${node.id} ${node.w}px > cap`)
})
