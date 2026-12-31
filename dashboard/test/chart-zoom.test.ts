// Run: node --test dashboard/test/chart-zoom.test.ts
//
// staff-chart, o-chart (Rafiul, 30 December). The zoom rules of the org chart. The browser
// half, on the real page, is dashboard/test/chart-browser.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  FULL_FROM, READABLE_Z, SMALLEST_FONT, STEP, Z_MAX, Z_MIN, fitZ, keyAction, viewOf, wheelFactor, zoomBy,
} from '../components/chart/zoom.ts'

const text = (z: number) => SMALLEST_FONT * viewOf(z).scale
const key = (k: string, mod = {}) => keyAction({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mod })

test('zooming in from any zoom, by any step, never lands on text under 11px', () => {
  for (let z = 0.001; z <= Z_MAX; z += 0.001) for (const f of [1.001, 1.05, STEP]) {
    assert.ok(text(zoomBy(z, f)) >= 11, `from ${z.toFixed(3)} by ${f}: ${text(zoomBy(z, f))}px`)
  }
})

test('the first step in from a tiny fit goes straight to the readable compact card', () => {
  assert.equal(zoomBy(0.06, STEP), READABLE_Z)
  assert.equal(viewOf(READABLE_Z).mode, 'compact')
})

test('zooming out is his choice: it goes under 11px, and stops at the smallest zoom', () => {
  assert.ok(text(zoomBy(READABLE_Z, 1 / STEP)) < 11)
  let z = 1
  for (let i = 0; i < 60; i++) z = zoomBy(z, 1 / STEP)
  assert.equal(z, Z_MIN)
  assert.equal(zoomBy(0.02, 1 / STEP), 0.02, 'a fit already smaller than that is not pushed bigger')
})

test('stepping in runs compact, then full, always growing, up to the largest zoom', () => {
  const seen: string[] = []
  let z = 0.1
  while (z < Z_MAX) {
    const next = zoomBy(z, STEP)
    assert.ok(next > z)
    z = next
    if (seen.at(-1) !== viewOf(z).mode) seen.push(viewOf(z).mode)
  }
  assert.deepEqual(seen, ['compact', 'full'])
  assert.equal(zoomBy(Z_MAX, STEP), Z_MAX)
})

test('full cards are drawn only from the zoom where their text is 11px', () => {
  assert.equal(viewOf(FULL_FROM).mode, 'full')
  assert.equal(viewOf(FULL_FROM - 0.001).mode, 'compact')
  assert.ok(text(FULL_FROM) >= 11)
})

test('fit measures the height as well as the width', () => {
  const small = { width: 500, height: 400 }
  assert.equal(fitZ({ width: 900, height: 600 }, small, small), 1, 'a small team keeps its designed size')
  const tall = { width: 500, height: 3000 }
  const { scale } = viewOf(fitZ({ width: 900, height: 600 }, tall, tall))
  assert.ok(tall.height * scale <= 600)
})

test('the wheel zooms in on a scroll up, out on a scroll down, one step at most', () => {
  assert.equal(wheelFactor(-100, 0), STEP)
  assert.equal(wheelFactor(100, 0), 1 / STEP)
  assert.ok(wheelFactor(-4, 0) > 1 && wheelFactor(-4, 0) < 1.02, 'a pinch is smooth')
  assert.equal(wheelFactor(0, 0), 1)
  assert.equal(wheelFactor(-3, 1), wheelFactor(-48, 0), 'lines count as pixels')
})

test('plus, minus and zero are the keys; with Ctrl, Cmd or Alt they are left to the browser', () => {
  assert.deepEqual(['+', '=', '-', '_', '0', 'a', 'Enter'].map((k) => key(k)), ['in', 'in', 'out', 'out', 'reset', null, null])
  for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) assert.equal(key('+', mod), null)
})
