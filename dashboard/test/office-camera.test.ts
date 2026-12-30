// Run: node --test dashboard/test/office-camera.test.ts   (Node 23.6+ strips the types)
//
// r3-camera, staff-office, 29 Dec. The office camera stops being fixed: drag, zoom,
// click a room, Back / Escape to the whole floor, bounded. These are the pure parts:
// the projection the DOM labels use, the room framing, the bounds, and the Escape order.
// The browser half (a real drag, a real wheel, a real click) is
// runs/2026-12-29-army-one-board-one-office-you-can-walk/shots/camera/camera-check.py.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {
  fitIso, projector, orthoProjector, liveProjector, fitBox, roomBox, roomView, cameraBounds, withinBounds, atHome,
  escapeStep, nativeExitStep, CAMERA_ROOMS, CAM_DIST, HOME_POLAR, HOME_AZIMUTH, type IsoFit,
} from '../components/office/camera.ts'
import { placeLabels } from '../lib/office/labels.ts'

// The floor a 12-person run gets (layout.ts), rooms where buildFloors puts them.
const W = 26, D = 18
const ZONES = [
  { id: 'manager', rect: { x0: 0.3, z0: 0.3, x1: 5.3, z1: 4.2 } },
  { id: 'meeting', rect: { x0: 5.9, z0: 0.3, x1: 11.1, z1: 4.2 } },
  { id: 'chamber', rect: { x0: 14.3, z0: 0, x1: 15.7, z1: 0.5 } },
  { id: 'ceo', rect: { x0: 13.9, z0: 0.55, x1: 16.1, z1: 2.9 } },
  { id: 'dev', rect: { x0: 4, z0: 10, x1: 9, z1: 13.5 } },
  { id: 'marketing', rect: { x0: 9.6, z0: 12, x1: 14.6, z1: 15.5 } },
  { id: 'editor', rect: { x0: 15.2, z0: 14, x1: 20.2, z1: 17.5 } },
]

function threeCam(v: IsoFit, w: number, h: number): THREE.OrthographicCamera {
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0.1, 200)
  cam.position.set(...v.position)
  cam.zoom = v.zoom
  cam.lookAt(new THREE.Vector3(...v.target))
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  return cam
}

test('the plain-maths projector agrees with three.js to a hundredth of a pixel, at home and after a move', () => {
  const home = fitIso(W, D, 1232, 842)
  const moved: IsoFit = { position: [40, 30, 52], target: [9, 1, 7], zoom: home.zoom * 2.7 }
  for (const v of [home, moved]) {
    const a = orthoProjector(v, 1232, 842)
    const b = liveProjector(threeCam(v, 1232, 842), 1232, 842)
    const c = projector(v, 1232, 842)
    for (const [x, y, z] of [[0, 0, 0], [W, 0, D], [7.3, 1.62, 11.2], [15, 2.7, 0.1]] as [number, number, number][]) {
      const p = a(x, y, z), q = b(x, y, z), r = c(x, y, z)
      assert.ok(Math.abs(p.left - q.left) < 0.01 && Math.abs(p.top - q.top) < 0.01, `ortho ${JSON.stringify(p)} vs three ${JSON.stringify(q)}`)
      assert.ok(Math.abs(r.left - q.left) < 0.01 && Math.abs(r.top - q.top) < 0.01)
    }
  }
})

test('a label follows the camera: moving the camera moves its anchor by exactly the projection difference', () => {
  const home = fitIso(W, D, 1232, 842)
  const panned: IsoFit = { position: [home.position[0] + 2, home.position[1], home.position[2]], target: [home.target[0] + 2, home.target[1], home.target[2]], zoom: home.zoom }
  const anchor: [number, number, number] = [7.3, 1.62, 11.2]
  const a = orthoProjector(home, 1232, 842)(...anchor)
  const b = orthoProjector(panned, 1232, 842)(...anchor)
  // a pan of +2 on x moves the world -2 on x under the camera: the screen shift is the
  // projection of (-2, 0, 0) through the camera's right/up axes, times zoom
  const r = [1 / Math.SQRT2, 0, -1 / Math.SQRT2]
  assert.ok(Math.abs((b.left - a.left) - (-2 * r[0] * home.zoom)) < 1e-6, `dx ${b.left - a.left}`)
  assert.ok(Math.abs(b.top - a.top) > 0.1, 'an x pan in an iso view also moves the anchor vertically')
})

test('every room the camera can go to exists on the floor and is framed bigger than at home, inside the stage', () => {
  const home = fitIso(W, D, 1232, 842)
  assert.deepEqual(CAMERA_ROOMS, ['ceo', 'manager', 'meeting', 'dev', 'marketing', 'editor'])
  for (const id of CAMERA_ROOMS) {
    const v = roomView(ZONES, id, 1232, 842)
    assert.ok(v, id)
    assert.ok(v!.zoom > home.zoom * 1.5, `${id} zoom ${v!.zoom} vs home ${home.zoom}`)
    const p = orthoProjector(v!, 1232, 842)
    const b = roomBox(ZONES, id)!
    for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [b.z0, b.z1]) {
      const s = p(x, y, z)
      assert.ok(s.left >= 0 && s.left <= 1232 && s.top >= 0 && s.top <= 842, `${id} corner ${x},${y},${z} off stage: ${JSON.stringify(s)}`)
    }
    // the room's centre lands at the stage's centre (framed, not just zoomed)
    const c = p((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2)
    assert.ok(Math.abs(c.left - 616) < 80 && Math.abs(c.top - 421) < 80, `${id} centre at ${JSON.stringify(c)}`)
  }
  assert.equal(roomView(ZONES.filter((z) => z.id !== 'editor'), 'editor', 1232, 842), null, 'a room not on this floor has no view')
})

test('the CEO room view includes the chamber door behind it', () => {
  const b = roomBox(ZONES, 'ceo')!
  assert.equal(b.z0, 0)
  assert.equal(b.x0, 13.9)
})

test('bounds: home and every room view are inside them; the camera can never be under the floor', () => {
  for (const [w, h] of [[1232, 842], [1920, 1080], [358, 286]]) {
    const b = cameraBounds(W, D, w, h, ZONES)
    const home = fitIso(W, D, w, h)
    assert.ok(withinBounds(b, home).ok, `home outside at ${w}: ${withinBounds(b, home).why}`)
    for (const id of CAMERA_ROOMS) {
      const v = roomView(ZONES, id, w, h)!
      const r = withinBounds(b, v)
      assert.ok(r.ok, `${id} at ${w}: ${r.why.join('; ')}`)
    }
    // the steepest-allowed tilt keeps the camera above the floor plane, from the lowest look-at point
    assert.ok(b.maxPolar < Math.PI / 2)
    assert.ok(b.target.y0 + b.maxDistance * Math.cos(b.maxPolar) > 0)
    // zoomed all the way out, the floor is still most of the stage (not a speck)
    assert.ok(b.minZoom >= home.zoom * 0.75)
    assert.ok(HOME_POLAR > b.minPolar && HOME_POLAR < b.maxPolar)
    assert.ok(HOME_AZIMUTH > b.minAzimuth && HOME_AZIMUTH < b.maxAzimuth)
  }
})

test('withinBounds can fail: under the floor, too far, outside the building, zoomed to a speck', () => {
  const b = cameraBounds(W, D, 1232, 842, ZONES)
  const home = fitIso(W, D, 1232, 842)
  const under: IsoFit = { position: [home.target[0] + 30, -5, home.target[2] + 30], target: home.target, zoom: home.zoom }
  assert.equal(withinBounds(b, under).ok, false)
  assert.match(withinBounds(b, under).why.join(' '), /not above the floor/)
  const far: IsoFit = { position: [home.position[0] * 3, home.position[1] * 3, home.position[2] * 3], target: home.target, zoom: home.zoom }
  assert.match(withinBounds(b, far).why.join(' '), /distance/)
  const outside: IsoFit = { position: [home.position[0] + 50, home.position[1], home.position[2]], target: [home.target[0] + 50, home.target[1], home.target[2]], zoom: home.zoom }
  assert.match(withinBounds(b, outside).why.join(' '), /outside the building/)
  const speck: IsoFit = { ...home, zoom: home.zoom * 0.2 }
  assert.match(withinBounds(b, speck).why.join(' '), /zoom/)
  const behind: IsoFit = { position: [home.target[0] - 40, home.position[1], home.target[2] - 40], target: home.target, zoom: home.zoom }
  assert.match(withinBounds(b, behind).why.join(' '), /azimuth|distance/)
})

test('fitBox from the iso direction keeps the run-2 camera distance and angle', () => {
  const v = fitBox({ x0: 0, y0: 0, z0: 0, x1: 4, y1: 2, z1: 4 }, 800, 600)
  const d = [v.position[0] - v.target[0], v.position[1] - v.target[1], v.position[2] - v.target[2]]
  assert.ok(Math.abs(Math.hypot(d[0], d[1], d[2]) - CAM_DIST) < 1e-9)
  assert.ok(Math.abs(Math.acos(d[1] / CAM_DIST) - HOME_POLAR) < 1e-9)
})

test('atHome tells the whole-floor view from a room view', () => {
  const home = fitIso(W, D, 1232, 842)
  assert.equal(atHome(home, home), true)
  assert.equal(atHome(home, roomView(ZONES, 'dev', 1232, 842)!), false)
  assert.equal(atHome(home, { ...home, zoom: home.zoom * 1.3 }), false)
})

test('Escape: drawer first, then the camera back to the whole floor, then full screen (run 2 order holds)', () => {
  // the drawer always wins, in or out of a room, in or out of full screen
  for (const mode of ['off', 'native', 'layer'] as const) for (const cameraHome of [true, false]) {
    assert.equal(escapeStep({ mode, drawerOpen: true, handled: false, cameraHome }), 'close-drawer')
    assert.equal(escapeStep({ mode, drawerOpen: true, handled: true, cameraHome }), 'none')
  }
  assert.equal(escapeStep({ mode: 'layer', drawerOpen: false, handled: false, cameraHome: false }), 'camera-home')
  assert.equal(escapeStep({ mode: 'off', drawerOpen: false, handled: false, cameraHome: false }), 'camera-home')
  assert.equal(escapeStep({ mode: 'layer', drawerOpen: false, handled: false, cameraHome: true }), 'leave')
  assert.equal(escapeStep({ mode: 'off', drawerOpen: false, handled: false, cameraHome: true }), 'none')
  // a sequence: in a room, full screen, drawer open -> three presses, one step each
  let s = { mode: 'layer' as 'off' | 'native' | 'layer', drawerOpen: true, cameraHome: false }
  const seen: string[] = []
  for (let k = 0; k < 4; k++) {
    const act = escapeStep({ ...s, handled: false })
    seen.push(act)
    if (act === 'close-drawer') s = { ...s, drawerOpen: false }
    else if (act === 'camera-home') s = { ...s, cameraHome: true }
    else if (act === 'leave') s = { ...s, mode: 'off' }
  }
  assert.deepEqual(seen, ['close-drawer', 'camera-home', 'leave', 'none'])
})

test('native full screen exit (Chrome ate the Escape): drawer, then camera, each keeps full screen as a layer', () => {
  assert.deepEqual(nativeExitStep({ mode: 'native', drawerOpen: true, cameraHome: false }), { mode: 'layer', closeDrawer: true, cameraHome: false })
  assert.deepEqual(nativeExitStep({ mode: 'native', drawerOpen: false, cameraHome: false }), { mode: 'layer', closeDrawer: false, cameraHome: true })
  assert.deepEqual(nativeExitStep({ mode: 'native', drawerOpen: false, cameraHome: true }), { mode: 'off', closeDrawer: false, cameraHome: false })
  assert.deepEqual(nativeExitStep({ mode: 'layer', drawerOpen: true, cameraHome: false }), { mode: 'layer', closeDrawer: false, cameraHome: false })
})

test('labels never cover a person: an obstacle pushes a room chip off it, and without the obstacle it sits on it', () => {
  const chip = { key: 'room:dev', x: 100, y: 100, w: 90, h: 22, mode: 'below' as const, priority: 2 }
  const person = { l: 90, t: 100, r: 130, b: 160 }
  const free = placeLabels([chip], 800, 600)
  const fr = { l: free['room:dev'].left, t: free['room:dev'].top }
  assert.ok(Math.min(fr.l + 90, person.r) - Math.max(fr.l, person.l) > 0 && Math.min(fr.t + 22, person.b) - Math.max(fr.t, person.t) > 0, 'the check can fail: without obstacles the chip sits on the person')
  const out = placeLabels([chip], 800, 600, undefined, [person])
  const p = out['room:dev']
  assert.equal(p.hidden, false)
  const w = Math.min(p.left + 90, person.r) - Math.max(p.left, person.l), h = Math.min(p.top + 22, person.b) - Math.max(p.top, person.t)
  assert.ok(!(w > 0 && h > 0), `chip ${JSON.stringify(p)} still covers the person`)
})

test('a label whose anchor is off the stage (camera zoomed into another room) is hidden, not pinned to the edge', () => {
  const out = placeLabels([
    { key: 'gone', x: -300, y: 100, w: 80, h: 20, mode: 'below', priority: 2, cull: true },
    { key: 'kept', x: -300, y: 100, w: 80, h: 20, mode: 'below', priority: 2 },
    { key: 'here', x: 300, y: 100, w: 80, h: 20, mode: 'below', priority: 2, cull: true },
  ], 800, 600)
  assert.equal(out.gone.hidden, true)
  assert.equal(out.kept.hidden, false, 'without cull the old behaviour (clamp inside) is unchanged')
  assert.equal(out.here.hidden, false)
})
