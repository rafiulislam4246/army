// r5-ceo-walls: the CEO room is drawn as a room. Before this, buildInterior drew walls
// only for kind 'glass-room'; the CEO room (kind 'ceo') got furniture and no enclosure.
//
// What it holds, on the real floor from buildFloors and the real buildInterior, with a
// recording stand-in for the Kit (every box it is asked to draw, nothing rendered):
//   - the CEO room has walls in its own tone (M.ceoPanel / M.ceoTrim, not the glass
//     rooms' graphite) on west, east and south;
//   - nothing in that tone sits in the chamber door's rect, so the door stays clear;
//   - the south wall keeps a doorway on the line the room:ceo route walks;
//   - the bookshelf no longer pokes through the east wall.
//
// Run: node --test test/office-ceo-walls.test.js

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// interior.ts imports through the dashboard's '@/' alias, without extensions. Map it
// for this process only, so the real module is loaded rather than a copy.
const DASH = new URL('../dashboard/', import.meta.url)
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@/')) return next(new URL(spec.slice(2) + '.ts', DASH).href, ctx)
    return next(spec, ctx)
  },
})

const { buildInterior, ceoWallRuns, CEO_WALL } = await import('../dashboard/components/office/interior.ts')
const { MATERIAL: M } = await import('../dashboard/lib/office/palette.ts')
const { buildFloors, pathBetween } = await import('../dashboard/lib/office/layout.ts')

const T0 = Date.parse('2026-12-29T10:00:00.000Z')
const iso = (ms) => new Date(ms).toISOString()
const agent = (id, role, reportsTo) => ({ id, name: id, role, title: id, reportsTo, state: 'working', task: '', note: '',
  skills: [], tools: [], tasks: [], etaMinutes: null, etaAt: null, startedAt: iso(T0), lastBeat: iso(T0), reports: [], counts: { done: 0, failed: 0 } })

function floorFor(n) {
  const agents = [agent('commander', 'commander', null), agent('mgr', 'manager', 'commander'), agent('th', 'tech-head', 'mgr')]
  for (let i = 0; i < n; i++) agents.push(agent(`s${i}`, 'staff', 'th'))
  return buildFloors(null, { runId: 'r', project: 'r', agents, approvals: [], events: [], messages: [] }, { group: 'run' })[0]
}

/** A Kit that records boxes (with the push/pop offset applied) and draws nothing. */
function recorder() {
  const boxes = []
  const stack = [{ x: 0, z: 0 }]
  const top = () => stack[stack.length - 1]
  return {
    boxes,
    box(f, color, w, h, d, x, y, z) { boxes.push({ color, w, h, d, x: x + top().x, y, z: z + top().z }); return this },
    cyl() { return this }, sphere() { return this }, ico() { return this },
    push(x, _y, z) { stack.push({ x: top().x + x, z: top().z + z }); return this },
    pop() { if (stack.length > 1) stack.pop(); return this },
  }
}

const span = (b) => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 })
const overlaps = (a, r) => a.x0 < r.x1 && a.x1 > r.x0 && a.z0 < r.z1 && a.z1 > r.z0

for (const n of [2, 9, 20]) {
  test(`${n} staff: the CEO room is enclosed west, east and south in its own tone, door clear`, () => {
    const floor = floorFor(n)
    const ceo = floor.zones.find((z) => z.id === 'ceo')
    const chamber = floor.zones.find((z) => z.id === 'chamber')
    assert.ok(ceo && chamber)
    const cx = (chamber.rect.x0 + chamber.rect.x1) / 2
    const kit = recorder()
    buildInterior(kit, floor)
    const own = kit.boxes.filter((b) => b.color === M.ceoPanel || b.color === M.ceoTrim)
    assert.notEqual(M.ceoPanel, M.graphite)
    assert.notEqual(M.ceoTrim, M.graphite)
    const panels = own.filter((b) => b.color === M.ceoPanel).map(span)
    const near = (v, e) => Math.abs(v - e) < 0.1
    const west = panels.filter((s) => near(s.x0, ceo.rect.x0) && s.z1 - s.z0 > 4)
    const east = panels.filter((s) => near(s.x1, ceo.rect.x1) && s.z1 - s.z0 > 4)
    const south = panels.filter((s) => near(s.z1, ceo.rect.z1) && s.x1 - s.x0 > 1)
    assert.equal(west.length, 1, 'one west panel the depth of the room')
    assert.equal(east.length, 1, 'one east panel the depth of the room')
    assert.equal(south.length, 2, 'south wall in two runs, either side of a doorway')
    // the side walls close against the back wall
    assert.ok(west[0].z0 <= 0.01 && east[0].z0 <= 0.01)
    // the chamber door rect stays clear of every box in the room's wall tone
    for (const b of own) assert.ok(!overlaps(span(b), chamber.rect), `wall part at x=${b.x.toFixed(2)} z=${b.z.toFixed(2)} sits in the chamber door`)
    // the south doorway is on the chamber's x and as wide as CEO_WALL.door
    const gap0 = Math.min(...south.map((s) => s.x1)), gap1 = Math.max(...south.map((s) => s.x0))
    assert.ok(near(gap1 - gap0, CEO_WALL.door))
    assert.ok(gap0 < cx && cx < gap1, 'doorway straddles the chamber x')
    // the route into the room crosses the south wall inside the doorway
    const d = floor.desks.find((k) => k.zone === 'open-floor')
    const p = pathBetween(floor, `desk:${d.agentId}`, 'room:ceo')
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i]
      if ((a.z - ceo.rect.z1) * (b.z - ceo.rect.z1) < 0) {
        const x = a.x + (b.x - a.x) * (ceo.rect.z1 - a.z) / (b.z - a.z)
        assert.ok(x > gap0 && x < gap1, `route crosses the south wall at x=${x.toFixed(2)}, outside the doorway`)
      }
    }
    // the bookshelf (2.0 m walnut carcass) stays inside the east wall
    const shelf = kit.boxes.find((b) => b.color === M.walnut && b.h === 2.0)
    assert.ok(shelf)
    assert.ok(span(shelf).x1 < ceo.rect.x1 - CEO_WALL.t, 'bookshelf clears the east wall')
  })
}

test('ceoWallRuns: four runs, none crossing the doorway', () => {
  const z = { id: 'ceo', label: 'x', kind: 'ceo', rect: { x0: 10, z0: 0.55, x1: 15.4, z1: 5.3 }, occupants: [] }
  const runs = ceoWallRuns(z, 12.7)
  assert.equal(runs.length, 4)
  const south = runs.filter(([, az, , bz]) => az === bz)
  assert.equal(south.length, 2)
  for (const [ax, , bx] of south) assert.ok(Math.max(ax, bx) <= 12.2 + 1e-9 || Math.min(ax, bx) >= 13.2 - 1e-9)
})
