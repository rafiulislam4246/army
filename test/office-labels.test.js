// The office's DOM labels: every one inside the stage, no two overlapping
// (th-office round 1 on r2-rooms). Pure placement in dashboard/lib/office/labels.ts;
// the browser check that measures the real page is runs/.../shots/rooms/bbox.py.
//
// Run: node --test test/office-labels.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { placeLabels, LABEL_PAD } from '../dashboard/lib/office/labels.ts'

const rect = (b, p) => ({ l: p.left, t: p.top, r: p.left + b.w, b: p.top + b.h })
function check(boxes, W, H) {
  const out = placeLabels(boxes, W, H)
  const shown = boxes.filter((b) => !out[b.key].hidden).map((b) => ({ k: b.key, ...rect(b, out[b.key]) }))
  for (const s of shown) {
    assert.ok(s.l >= LABEL_PAD - 1e-9 && s.r <= W - LABEL_PAD + 1e-9 && s.t >= LABEL_PAD - 1e-9 && s.b <= H - LABEL_PAD + 1e-9, `${s.k} outside the stage: ${JSON.stringify(s)}`)
  }
  for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
    const a = shown[i], c = shown[j]
    const w = Math.min(a.r, c.r) - Math.max(a.l, c.l), h = Math.min(a.b, c.b) - Math.max(a.t, c.t)
    assert.ok(!(w > 0 && h > 0), `${a.k} overlaps ${c.k}`)
  }
  return out
}

test('390: the clock readout and the chamber pill that ran off the right edge come back inside', () => {
  // the measured case: stage 358 wide, clock readout 64 wide anchored at x=304 (ran to 384)
  const boxes = [
    { key: 'clock', x: 304, y: 120, w: 64, h: 24, mode: 'right', priority: 1 },
    { key: 'lamp', x: 330, y: 80, w: 170, h: 24, mode: 'above', priority: 0 },
    { key: 'plate:meeting', x: 215, y: 40, w: 145, h: 24, mode: 'above-left', priority: 2 },
  ]
  const out = check(boxes, 358, 286)
  assert.equal(out.clock.left, 358 - LABEL_PAD - 64)
  for (const b of boxes) assert.equal(out[b.key].hidden, false, b.key)
})

test('the same inputs without placement DO clip and overlap (the check can fail)', () => {
  const boxes = [
    { key: 'clock', x: 304, y: 120, w: 64, h: 24, mode: 'right', priority: 1 },
    { key: 'a', x: 100, y: 100, w: 80, h: 24, mode: 'above', priority: 3 },
    { key: 'b', x: 110, y: 104, w: 80, h: 24, mode: 'above', priority: 4 },
  ]
  // the identity "placement" the page used before: anchor + mode offset, no clamp, no nudge
  const naive = { clock: { left: 304, top: 108, hidden: false }, a: { left: 60, top: 76, hidden: false }, b: { left: 70, top: 80, hidden: false } }
  assert.throws(() => {
    const shown = boxes.map((b) => ({ k: b.key, ...rect(b, naive[b.key]) }))
    for (const s of shown) assert.ok(s.r <= 358 - LABEL_PAD, `${s.k} outside`)
  })
  assert.throws(() => {
    const [a, c] = [rect(boxes[1], naive.a), rect(boxes[2], naive.b)]
    assert.ok(!(Math.min(a.r, c.r) - Math.max(a.l, c.l) > 0 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 0), 'overlap')
  })
  check(boxes, 358, 286)
})

test('1920 mid-walk: the walker bubble moves out of the desk bubble it would cover; the desk bubble stays put', () => {
  const desk = { key: 'desk:staff-drill', x: 800, y: 400, w: 110, h: 22, mode: 'above', priority: 10 }
  const walker = { key: 'walker', x: 805, y: 404, w: 170, h: 22, mode: 'above', priority: 20 }
  const out = check([walker, desk], 1480, 840)
  assert.deepEqual(out['desk:staff-drill'], { left: 745, top: 378, hidden: false })
  assert.notDeepEqual(out.walker, { left: 720, top: 382, hidden: false })
})

test('a crowded floor: 40 labels, all inside, none overlapping, and the same answer twice', () => {
  const boxes = []
  let s = 7
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)
  for (let i = 0; i < 40; i++) {
    boxes.push({ key: `k${i}`, x: 40 + rnd() * 1400, y: 30 + rnd() * 780, w: 60 + rnd() * 120, h: 22, mode: i % 7 === 0 ? 'right' : 'above', priority: i < 5 ? 0 : 10 })
  }
  const a = check(boxes, 1480, 840)
  assert.deepEqual(placeLabels(boxes, 1480, 840), a)
  assert.equal(Object.values(a).filter((p) => p.hidden).length, 0, 'room enough for all 40')
})

test('a label that cannot fit without overlapping is hidden, never drawn on top', () => {
  // a 60 x 30 stage: room for one 50 x 22 label only
  const out = check([
    { key: 'first', x: 30, y: 26, w: 50, h: 22, mode: 'above', priority: 0 },
    { key: 'second', x: 30, y: 26, w: 50, h: 22, mode: 'above', priority: 1 },
  ], 60, 30)
  assert.equal(out.first.hidden, false)
  assert.equal(out.second.hidden, true)
})
