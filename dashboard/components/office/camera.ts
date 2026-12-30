// The office camera, as plain maths, shared by the WebGL scene and the DOM label layer.
//
// Run 2 had one fixed isometric camera. r3-camera (29 Dec) makes it walkable: drei's
// CameraControls (camera-controls 3.1.2) drives the scene camera, bounded by
// cameraBounds() below, and eases to a room with roomView(). Labels stay ordinary React
// DOM over the canvas (one React tree for all the words, crisp text, the collision
// placement in lib/office/labels.ts); OfficeCanvas hands the live camera to OfficeView
// on every frame the scene draws, and OfficeView re-projects each label's world anchor
// through orthoProjector() and writes whole-pixel transforms straight to the DOM. No
// React render per frame, and no subpixel text.
//
// Everything here is erasable TypeScript, and the only runtime import is three:
// dashboard/test/office-camera.test.ts imports this file under Node's type stripping.

import * as THREE from 'three'

export interface IsoFit {
  position: [number, number, number]
  target: [number, number, number]
  zoom: number
}

/** The run-2 isometric direction, from the floor towards the camera. */
export const ISO_DIR: [number, number, number] = [1, 0.95, 1]
/** How far the orthographic camera sits from what it looks at. Orthographic: size is zoom, not distance. */
export const CAM_DIST = 60

/** Fit a w × d floor (plus its wall tops and slab) into a width × height viewport. */
export function fitIso(w: number, d: number, width: number, height: number): IsoFit {
  const target = new THREE.Vector3(w / 2, 0.6, d / 2)
  const dir = new THREE.Vector3(...ISO_DIR).normalize()
  const position = target.clone().addScaledVector(dir, CAM_DIST)
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  cam.position.copy(position)
  cam.lookAt(target)
  cam.updateMatrixWorld()
  const inv = cam.matrixWorldInverse
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  const corners: [number, number, number][] = [
    [0, 0, 0], [w, 0, 0], [0, 0, d], [w, 0, d], [0, 2.8, 0], [w, 2.8, 0], [0, 2.8, d], [0, -0.7, d], [w, -0.7, d],
  ]
  for (const [x, y, z] of corners) {
    const v = new THREE.Vector3(x, y, z).applyMatrix4(inv)
    minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x)
    minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y)
  }
  const zoom = Math.max(1, Math.min(width / ((maxX - minX) * 1.04), height / ((maxY - minY) * 1.06)))
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
  const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1)
  const shift = right.multiplyScalar((minX + maxX) / 2).add(up.multiplyScalar((minY + maxY) / 2))
  const t = target.add(shift)
  const p = position.add(shift)
  return { position: [p.x, p.y, p.z], target: [t.x, t.y, t.z], zoom }
}

/** A projector from world to viewport pixels for a fit, matching R3F's orthographic frustum. */
export function projector(fit: IsoFit, width: number, height: number): (x: number, y: number, z: number) => { left: number; top: number } {
  return orthoProjector(fit, width, height)
}

// ---- camera basis, without three: right/up of a camera at `position` looking at `target`
// with world up +y (what Object3D.lookAt does for a camera). A pure function of three
// numbers, so the browser test can redo it in Python and compare.

type V3 = [number, number, number]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

function basis(position: V3, target: V3): { r: V3; u: V3 } {
  const f = norm(sub(target, position))
  const r = norm(cross(f, [0, 1, 0]))
  const u = cross(r, f)
  return { r, u }
}

/**
 * World to stage pixels for an orthographic camera at `position` looking at `target`,
 * `zoom` pixels per world unit, centred in a width × height stage (R3F's orthographic
 * frustum is ±width/2 × ±height/2, divided by zoom).
 */
export function orthoProjector(view: IsoFit, width: number, height: number): (x: number, y: number, z: number) => { left: number; top: number } {
  const { r, u } = basis(view.position, view.target)
  const p = view.position, k = view.zoom
  return (x, y, z) => {
    const d: V3 = [x - p[0], y - p[1], z - p[2]]
    return { left: width / 2 + dot(d, r) * k, top: height / 2 - dot(d, u) * k }
  }
}

/** World to stage pixels through a live three camera (whatever moved it). */
export function liveProjector(camera: THREE.Camera, width: number, height: number): (x: number, y: number, z: number) => { left: number; top: number } {
  camera.updateMatrixWorld()
  const view = camera.matrixWorldInverse.clone()
  const proj = camera.projectionMatrix.clone()
  const v = new THREE.Vector3()
  return (x, y, z) => {
    v.set(x, y, z).applyMatrix4(view).applyMatrix4(proj)
    return { left: ((v.x + 1) / 2) * width, top: ((1 - v.y) / 2) * height }
  }
}

// ---- framing a box: the same fit as fitIso, for any axis-aligned box, from any direction

export interface Box3D { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

/** Camera that frames `box` from direction `dir`, with `margin` (1 = edge to edge). */
export function fitBox(box: Box3D, width: number, height: number, margin = 1.2, dir: V3 = ISO_DIR): IsoFit {
  const centre: V3 = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, (box.z0 + box.z1) / 2]
  const n = norm(dir)
  const position: V3 = [centre[0] + n[0] * CAM_DIST, centre[1] + n[1] * CAM_DIST, centre[2] + n[2] * CAM_DIST]
  const { r, u } = basis(position, centre)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) for (const z of [box.z0, box.z1]) {
    const d = sub([x, y, z], centre)
    const a = dot(d, r), b = dot(d, u)
    minX = Math.min(minX, a); maxX = Math.max(maxX, a); minY = Math.min(minY, b); maxY = Math.max(maxY, b)
  }
  const zoom = Math.max(1, Math.min(width / ((maxX - minX) * margin), height / ((maxY - minY) * margin)))
  // recentre on the box's screen-space middle, so an off-centre silhouette is centred
  const sx = (minX + maxX) / 2, sy = (minY + maxY) / 2
  const shift: V3 = [r[0] * sx + u[0] * sy, r[1] * sx + u[1] * sy, r[2] * sx + u[2] * sy]
  const t: V3 = [centre[0] + shift[0], centre[1] + shift[1], centre[2] + shift[2]]
  const p: V3 = [position[0] + shift[0], position[1] + shift[1], position[2] + shift[2]]
  return { position: p, target: t, zoom }
}

// ---- the rooms the camera can go to

export type CameraRoomId = 'ceo' | 'manager' | 'meeting' | 'dev' | 'marketing' | 'editor'
export const CAMERA_ROOMS: CameraRoomId[] = ['ceo', 'manager', 'meeting', 'dev', 'marketing', 'editor']
export const CAMERA_ROOM_LABEL: Record<CameraRoomId, string> = {
  ceo: 'CEO room', manager: 'Manager office', meeting: 'Meeting room', dev: 'Dev room', marketing: 'Marketing room', editor: 'Editor room',
}

interface ZoneLike { id: string; rect: { x0: number; z0: number; x1: number; z1: number } }

/** The room's box: its floor rect, from the floor to just over the glass. The CEO room includes the chamber door behind it. */
export function roomBox(zones: ZoneLike[], id: CameraRoomId): Box3D | null {
  const z = zones.find((q) => q.id === id)
  if (!z) return null
  let { x0, z0, x1, z1 } = z.rect
  if (id === 'ceo') {
    const ch = zones.find((q) => q.id === 'chamber')
    if (ch) { x0 = Math.min(x0, ch.rect.x0); x1 = Math.max(x1, ch.rect.x1); z0 = Math.min(z0, ch.rect.z0) }
  }
  return { x0, y0: 0, z0, x1, y1: 2.4, z1 }
}

/** Where the camera sits for a room: framed so everyone in it, and what they do, is visible. */
export function roomView(zones: ZoneLike[], id: CameraRoomId, width: number, height: number): IsoFit | null {
  const box = roomBox(zones, id)
  return box ? fitBox(box, width, height, 1.35) : null
}

// ---- bounds: never under the floor, never outside the building, never a speck

export interface CamBounds {
  /** Orthographic: zooming out is the zoom number going down. */
  minZoom: number
  maxZoom: number
  /** Angle from straight down (+y), radians. Below PI/2 the camera is above the floor. */
  minPolar: number
  maxPolar: number
  /** Around +y from +z, radians. The front walls are cut away; the camera stays on that side. */
  minAzimuth: number
  maxAzimuth: number
  /** The camera's distance from what it looks at. Fixed: an orthographic zoom is not a dolly. */
  minDistance: number
  maxDistance: number
  /** Where the look-at point may go: the building's footprint, a little over the floor. */
  target: Box3D
}

export const HOME_POLAR = Math.acos(norm(ISO_DIR)[1])
export const HOME_AZIMUTH = Math.atan2(ISO_DIR[0], ISO_DIR[2])

export function cameraBounds(w: number, d: number, width: number, height: number, zones: ZoneLike[] = []): CamBounds {
  const home = fitIso(w, d, width, height)
  let roomMax = 0
  for (const id of CAMERA_ROOMS) {
    const v = roomView(zones, id, width, height)
    if (v) roomMax = Math.max(roomMax, v.zoom)
  }
  const t: Box3D = { x0: -0.5, y0: 0, z0: -0.5, x1: w + 0.5, y1: 2.4, z1: d + 0.5 }
  // fitIso recentres the silhouette; keep its own target inside the box
  t.x0 = Math.min(t.x0, home.target[0]); t.x1 = Math.max(t.x1, home.target[0])
  t.y0 = Math.min(t.y0, home.target[1]); t.y1 = Math.max(t.y1, home.target[1])
  t.z0 = Math.min(t.z0, home.target[2]); t.z1 = Math.max(t.z1, home.target[2])
  return {
    minZoom: home.zoom * 0.8,
    maxZoom: Math.max(home.zoom * 6, roomMax * 1.6),
    minPolar: 0.3,
    maxPolar: 1.2,
    minAzimuth: HOME_AZIMUTH - 0.6,
    maxAzimuth: HOME_AZIMUTH + 0.6,
    minDistance: CAM_DIST,
    maxDistance: CAM_DIST,
    target: t,
  }
}

/** Is a camera position inside the bounds? (The browser check drives the controls to the edges and asks this.) */
export function withinBounds(b: CamBounds, view: IsoFit, eps = 1e-3): { ok: boolean; why: string[] } {
  const why: string[] = []
  const d = sub(view.position, view.target)
  const dist = Math.hypot(d[0], d[1], d[2])
  const polar = Math.acos(Math.max(-1, Math.min(1, d[1] / (dist || 1))))
  const az = Math.atan2(d[0], d[2])
  if (view.position[1] <= 0) why.push(`camera at y=${view.position[1].toFixed(3)}, not above the floor`)
  if (polar < b.minPolar - eps || polar > b.maxPolar + eps) why.push(`polar ${polar.toFixed(3)} outside [${b.minPolar}, ${b.maxPolar}]`)
  if (az < b.minAzimuth - eps || az > b.maxAzimuth + eps) why.push(`azimuth ${az.toFixed(3)} outside [${b.minAzimuth.toFixed(3)}, ${b.maxAzimuth.toFixed(3)}]`)
  if (dist > b.maxDistance + eps || dist < b.minDistance - eps) why.push(`distance ${dist.toFixed(3)} outside [${b.minDistance}, ${b.maxDistance}]`)
  if (view.zoom < b.minZoom - eps || view.zoom > b.maxZoom + eps) why.push(`zoom ${view.zoom.toFixed(3)} outside [${b.minZoom.toFixed(3)}, ${b.maxZoom.toFixed(3)}]`)
  const t = view.target, B = b.target
  if (t[0] < B.x0 - eps || t[0] > B.x1 + eps || t[1] < B.y0 - eps || t[1] > B.y1 + eps || t[2] < B.z0 - eps || t[2] > B.z1 + eps) why.push(`look-at point ${t.map((n) => n.toFixed(2)).join(',')} outside the building`)
  return { ok: why.length === 0, why }
}

/** Is the camera where it started (the whole-floor isometric view)? */
export function atHome(home: IsoFit, view: IsoFit, eps = 0.02): boolean {
  const close = (a: V3, b: V3, e: number) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= e
  return close(home.target, view.target, eps * 5) && close(home.position, view.position, eps * 5) && Math.abs(home.zoom - view.zoom) <= Math.max(0.01, home.zoom * eps)
}

// ---- Escape: the drawer first, then the camera back to the whole floor, then full screen.
// Run 2's order (lib/office/fullscreen.ts) holds; the camera step sits between its two.

export type FsModeLike = 'off' | 'native' | 'layer'

export function escapeStep(s: { mode: FsModeLike; drawerOpen: boolean; handled: boolean; cameraHome: boolean }): 'close-drawer' | 'camera-home' | 'leave' | 'none' {
  if (s.handled) return 'none'
  if (s.drawerOpen) return 'close-drawer'
  if (!s.cameraHome) return 'camera-home'
  return s.mode === 'off' ? 'none' : 'leave'
}

/**
 * Chrome eats Escape in native full screen and leaves on its own. Run 2 turns that into
 * "close the drawer, stay full screen as a layer"; with the drawer shut and the camera in
 * a room, the same Escape means "back to the whole floor", so the camera goes home and the
 * office stays full screen as a layer. Otherwise run 2's rule stands.
 */
export function nativeExitStep(s: { mode: FsModeLike; drawerOpen: boolean; cameraHome: boolean }): { mode: FsModeLike; closeDrawer: boolean; cameraHome: boolean } {
  if (s.mode !== 'native') return { mode: s.mode, closeDrawer: false, cameraHome: false }
  if (s.drawerOpen) return { mode: 'layer', closeDrawer: true, cameraHome: false }
  if (!s.cameraHome) return { mode: 'layer', closeDrawer: false, cameraHome: true }
  return { mode: 'off', closeDrawer: false, cameraHome: false }
}

/** A point in a desk's local frame (yaw around +y) to world coordinates. */
export function deskToWorld(desk: { x: number; z: number; yaw: number }, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(desk.yaw), s = Math.sin(desk.yaw)
  return { x: desk.x + lx * c + lz * s, z: desk.z - lx * s + lz * c }
}
