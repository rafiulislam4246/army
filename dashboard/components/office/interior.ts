// The static room, built from a Floor. Nothing here moves and nothing here depends on
// state: walls, wood floor, glass rooms, lounge, coffee bar, shelves, plants, and the
// desk bodies placed from the grid in lib/office/layout.ts. Chairs, screens and people
// depend on state and live in People.tsx.
//
// The interior follows Agent Office 3D's warm isometric room (MIT,
// vitormenoli/agent-office-3d): cut-away back and left walls, wood floor on a chunky
// slab, glass-walled meeting room, sofa on a rug, plants, a bookshelf and a coffee bar.
// Furniture is not life: nobody is ever sent to the sofa or the coffee bar.

import { MATERIAL as M } from '@/lib/office/palette'
import { DESK_D, DESK_W, type Floor, type Zone } from '@/lib/office/layout'
import type { Kit } from './kit'

export const WALL_H = 2.6
const T = 0.18

export function buildInterior(kit: Kit, floor: Floor): void {
  const { w, d } = floor.size
  slab(kit, w, d)
  walls(kit, floor)
  for (const z of floor.zones) {
    if (z.kind === 'glass-room') glassRoom(kit, z, z.id === 'meeting')
    if (z.kind === 'lounge') lounge(kit, z)
    if (z.kind === 'bar') coffeeBar(kit, z)
    if (z.kind === 'ceo') ceoRoom(kit, z, floor)
    if (z.kind === 'open') teamRugs(kit, floor)
  }
  bookshelf(kit, floor)
  stairs(kit, floor)
  for (const desk of floor.desks) deskBody(kit, desk.x, desk.z, desk.yaw, desk.role === 'tech-head' || desk.role === 'manager' || desk.role === 'commander')
  plants(kit, floor)
}

function slab(kit: Kit, w: number, d: number): void {
  kit.box('matte', M.slab, w + 0.4, 0.5, d + 0.4, w / 2 - 0.1, -0.25, d / 2 - 0.1, { cast: false })
  kit.box('matte', M.slabEdge, w - 0.2, 0.22, d - 0.2, w / 2, -0.61, d / 2, { cast: false })
  // planks, running east-west, two alternating tones
  const plank = 0.32
  const n = Math.ceil(d / plank)
  for (let i = 0; i < n; i++) {
    const z0 = i * plank
    const depth = Math.min(plank, d - z0) - 0.012
    const tone = i % 2 === 0 ? M.floorWood : M.floorWoodAlt
    // stagger seams so it reads as boards, not stripes
    const seam = ((i * 37) % 5) * 0.9 + 1.4
    kit.box('satin', tone, seam - 0.01, 0.02, depth, seam / 2, 0.01, z0 + depth / 2, { cast: false })
    kit.box('satin', tone, w - seam - 0.01, 0.02, depth, seam + (w - seam) / 2, 0.01, z0 + depth / 2, { cast: false })
  }
  kit.box('satin', M.trimWalnut, w, 0.06, 0.06, w / 2, -0.03, d + 0.03, { cast: false })
  kit.box('satin', M.trimWalnut, 0.06, 0.06, d, w + 0.03, -0.03, d / 2, { cast: false })
}

function walls(kit: Kit, floor: Floor): void {
  const { w, d } = floor.size
  const chamber = floor.zones.find((z) => z.id === 'chamber')
  const cx = chamber ? (chamber.rect.x0 + chamber.rect.x1) / 2 : w / 2
  const doorZ = floor.door.z
  // back wall with the chamber door opening and three windows
  const openings: [number, number, number, number][] = [[cx - 0.55, cx + 0.55, 0, 2.15]]
  // r5-ceo-walls: a window never straddles one of the CEO room's side walls
  const ceo = floor.zones.find((z) => z.id === 'ceo')
  const straddles = (a: number, b: number) => !!ceo && [ceo.rect.x0, ceo.rect.x1].some((e) => a < e + 0.2 && b > e - 0.2)
  for (const wx of [w * 0.62, w * 0.78]) if (Math.abs(wx - cx) > 2.5 && wx < w - 6 && !straddles(wx - 1.1, wx + 1.1)) openings.push([wx - 1.1, wx + 1.1, 0.95, 2.1])
  wallRun(kit, 'back', 0, w, openings, M.wall)
  // left wall with the front door and one window
  wallRun(kit, 'left', 0, d, [[doorZ - 0.6, doorZ + 0.6, 0, 2.15], [d * 0.45 - 1, d * 0.45 + 1, 0.95, 2.1]], M.wallLeft)
  // caps
  kit.box('satin', M.wallCap, w + T, 0.05, T + 0.02, w / 2 - T / 2, WALL_H + 0.025, -T / 2, { cast: false })
  kit.box('satin', M.wallCap, T + 0.02, 0.05, d + T, -T / 2, WALL_H + 0.025, d / 2 - T / 2, { cast: false })
  // window glass and frames
  for (const [a, b, y0, y1] of openings.slice(1)) {
    kit.box('glow', M.windowSky, b - a, y1 - y0, 0.02, (a + b) / 2, (y0 + y1) / 2, -T / 2)
    kit.box('satin', M.graphite, 0.05, y1 - y0, T + 0.04, (a + b) / 2, (y0 + y1) / 2, -T / 2)
    kit.box('satin', M.oak, b - a + 0.16, 0.04, 0.16, (a + b) / 2, y0 - 0.02, 0.06)
  }
  const lw = [d * 0.45 - 1, d * 0.45 + 1]
  kit.box('glow', M.windowSky, 0.02, 1.15, lw[1] - lw[0], -T / 2, 1.525, (lw[0] + lw[1]) / 2)
  kit.box('satin', M.graphite, T + 0.04, 1.15, 0.05, -T / 2, 1.525, (lw[0] + lw[1]) / 2)
  // chamber door: walnut leaf set in the opening, frame
  kit.box('satin', M.walnut, 1.0, 2.1, 0.06, cx, 1.05, -T / 2)
  kit.box('satin', M.walnutDark, 0.08, 2.2, T + 0.06, cx - 0.59, 1.1, -T / 2)
  kit.box('satin', M.walnutDark, 0.08, 2.2, T + 0.06, cx + 0.59, 1.1, -T / 2)
  kit.box('satin', M.walnutDark, 1.26, 0.08, T + 0.06, cx, 2.19, -T / 2)
  kit.sphere('metal', M.metal, 0.04, 0.04, 0.04, cx + 0.36, 1.0, 0.0)
  // front door frame (the leaf is drawn live, it opens on hire)
  kit.box('satin', M.walnutDark, T + 0.06, 2.2, 0.08, -T / 2, 1.1, doorZ - 0.64)
  kit.box('satin', M.walnutDark, T + 0.06, 2.2, 0.08, -T / 2, 1.1, doorZ + 0.64)
  kit.box('satin', M.walnutDark, T + 0.06, 0.08, 1.36, -T / 2, 2.19, doorZ)
  kit.box('matte', M.charcoal, 0.6, 2.15, 1.2, -T - 0.3, 1.075, doorZ, { cast: false })
  // door mat
  kit.box('fabric', M.walnutDark, 0.8, 0.015, 1.2, 0.5, 0.025, doorZ, { cast: false })
  // baseboards
  kit.box('satin', M.graphiteSoft, w, 0.08, 0.02, w / 2, 0.04, 0.01, { cast: false })
}

function wallRun(kit: Kit, side: 'back' | 'left', from: number, to: number, openings: [number, number, number, number][], color: string): void {
  let cur = from
  const put = (u0: number, u1: number, y0: number, y1: number) => {
    if (u1 - u0 <= 0.001 || y1 - y0 <= 0.001) return
    if (side === 'back') kit.box('matte', color, u1 - u0, y1 - y0, T, (u0 + u1) / 2, (y0 + y1) / 2, -T / 2)
    else kit.box('matte', color, T, y1 - y0, u1 - u0, -T / 2, (y0 + y1) / 2, (u0 + u1) / 2)
  }
  for (const [a, b, y0, y1] of [...openings].sort((p, q) => p[0] - q[0])) {
    put(cur, a, 0, WALL_H)
    put(a, b, 0, y0)
    put(a, b, y1, WALL_H)
    cur = b
  }
  put(cur, to, 0, WALL_H)
}

function glassRoom(kit: Kit, z: Zone, meeting: boolean): void {
  const { x0, z0, x1, z1 } = z.rect
  const gy = 2.3
  const doorX = z.doorX ?? x1 - 0.9
  // floor inset so the room reads as a room
  kit.box('matte', meeting ? M.rugBorder : M.oakLight, x1 - x0 - 0.1, 0.012, z1 - z0 - 0.1, (x0 + x1) / 2, 0.026, (z0 + z1) / 2, { cast: false })
  const frame = (ax: number, az: number, bx: number, bz: number) => {
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az)
    const len = alongX ? Math.abs(bx - ax) : Math.abs(bz - az)
    const cxm = (ax + bx) / 2, czm = (az + bz) / 2
    const sx = alongX ? len : 0.06, sz = alongX ? 0.06 : len
    kit.box('satin', M.graphite, sx, 0.05, sz, cxm, 0.025, czm)
    kit.box('satin', M.graphite, sx, 0.05, sz, cxm, gy, czm)
    kit.box('matte', M.frosted, alongX ? len : 0.065, 0.16, alongX ? 0.065 : len, cxm, 1.15, czm, { cast: false })
    const posts = Math.max(1, Math.round(len / 1.3))
    for (let i = 0; i <= posts; i++) {
      const t = i / posts
      kit.box('satin', M.graphite, 0.05, gy, 0.05, alongX ? ax + (bx - ax) * t : cxm, gy / 2, alongX ? czm : az + (bz - az) * t)
    }
  }
  // south wall, split by the doorway
  frame(x0, z1, doorX - 0.5, z1)
  frame(doorX + 0.5, z1, x1, z1)
  frame(x1, z0, x1, z1)
  if (x0 > 0.5) frame(x0, z0, x0, z1)
  // rooms out on the floor (M9 dev, marketing, editor) are glass on the north side too
  if (z0 > 1) frame(x0, z0, x1, z0)
  if (meeting) {
    const cxm = (x0 + x1) / 2 + 0.3, czm = (z0 + z1) / 2
    kit.box('satin', M.walnut, 2.6, 0.06, 1.2, cxm, 0.74, czm)
    kit.box('metal', M.graphite, 0.08, 0.72, 0.08, cxm - 1.0, 0.36, czm)
    kit.box('metal', M.graphite, 0.08, 0.72, 0.08, cxm + 1.0, 0.36, czm)
    for (const s of [-1, 1]) for (const k of [-0.8, 0, 0.8]) {
      kit.box('fabric', M.chair, 0.42, 0.07, 0.42, cxm + k, 0.45, czm + s * 0.95)
      kit.box('fabric', M.chair, 0.42, 0.45, 0.06, cxm + k, 0.72, czm + s * 1.15)
      kit.cyl('metal', M.metal, 0.02, 0.02, 0.42, cxm + k, 0.21, czm + s * 0.95)
    }
    // a screen on the back wall of the meeting room
    kit.box('satin', M.charcoal, 1.6, 0.9, 0.05, cxm, 1.6, 0.05)
  }
}

// r4-ceoroom: the CEO room's own furniture, beyond what OfficeCanvas's CeoRoom draws
// (desk, chair, lamp). One visitor chair in front of the desk, and a small side table
// beside it, so the room reads as the owner's office rather than a lit floor spot.
function ceoRoom(kit: Kit, z: Zone, floor: Floor): void {
  const chamber = floor.zones.find((q) => q.id === 'chamber')
  const cx = chamber ? (chamber.rect.x0 + chamber.rect.x1) / 2 : (z.rect.x0 + z.rect.x1) / 2
  // the desk centre in OfficeCanvas's CeoRoom sits at z = 1.35; a visitor sits in
  // front of it, facing north toward the desk, one chair width south of the desk
  const chairZ = 2.55
  // seat
  kit.box('fabric', M.chair, 0.46, 0.08, 0.44, cx, 0.45, chairZ)
  // backrest: toward the desk (north = smaller z), so the sitter looks at Rafiul
  kit.box('fabric', M.chair, 0.44, 0.5, 0.07, cx, 0.78, chairZ + 0.22)
  // pedestal and base
  kit.cyl('metal', M.metal, 0.025, 0.025, 0.42, cx, 0.22, chairZ)
  kit.cyl('satin', M.graphite, 0.26, 0.26, 0.03, cx, 0.03, chairZ)
  // a side table to the east of the visitor, carrying a notebook and a mug
  const stX = cx + 0.95
  kit.box('satin', M.walnut, 0.5, 0.04, 0.5, stX, 0.52, chairZ + 0.1)
  for (const s of [-1, 1]) for (const t of [-1, 1])
    kit.cyl('metal', M.graphite, 0.018, 0.018, 0.5, stX + s * 0.2, 0.25, chairZ + 0.1 + t * 0.2)
  kit.box('matte', M.books[0], 0.22, 0.03, 0.3, stX - 0.05, 0.55, chairZ + 0.08)
  kit.cyl('satin', M.ceramic, 0.04, 0.04, 0.09, stX + 0.15, 0.585, chairZ + 0.18)
  ceoEnclosure(kit, z, cx)
}

// r5-ceo-walls: the CEO room's enclosure. Before this the room had furniture and no
// walls, so at the default camera it read as bare floor with a desk on it. Built the
// way glassRoom() builds its frames (floor rail, top rail, posts every ~1.3 m), but in
// the room's own walnut rather than the graphite-and-frosted glass of the other rooms,
// with a solid panel up to waist height so it reads as an office, not a cubicle.
//
// Three sides: west, east and south. The north side is the back wall, whose opening
// at the `chamber` rect is the chamber door; nothing is drawn there, so the door stays
// clear. The south side keeps a doorway at the chamber's x, because that is the line
// the room:ceo route walks in and out on (layout.ts: { x: chamberX, z: 5.4 }).
export const CEO_WALL = { t: 0.08, panelH: 1.0, railH: 2.3, door: 1.0 } as const

/** The wall runs of the CEO room, as [ax, az, bx, bz] centre lines. Pure, for tests. */
export function ceoWallRuns(z: Zone, doorX: number): [number, number, number, number][] {
  const { x0, x1, z1 } = z.rect
  const h = CEO_WALL.t / 2
  const wx0 = x0 + h, wx1 = x1 - h, wz1 = z1 - h
  const half = CEO_WALL.door / 2
  // west and east run from the back wall's face (z = 0) to the south wall, so the
  // room closes against the back wall and the chamber strip (z 0..0.5) is inside it
  return [
    [wx0, 0, wx0, wz1],
    [wx1, 0, wx1, wz1],
    [wx0, wz1, doorX - half, wz1],
    [doorX + half, wz1, wx1, wz1],
  ]
}

function ceoEnclosure(kit: Kit, z: Zone, doorX: number): void {
  const { t, panelH, railH } = CEO_WALL
  for (const [ax, az, bx, bz] of ceoWallRuns(z, doorX)) {
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az)
    const len = alongX ? Math.abs(bx - ax) : Math.abs(bz - az)
    if (len <= 0.01) continue
    const cxm = (ax + bx) / 2, czm = (az + bz) / 2
    const sx = (w: number) => (alongX ? len : w)
    const sz = (w: number) => (alongX ? w : len)
    // solid walnut panel to waist height, a darker cap rail on it, a top rail
    kit.box('satin', M.ceoPanel, sx(t), panelH, sz(t), cxm, panelH / 2, czm)
    kit.box('satin', M.ceoTrim, sx(t + 0.04), 0.05, sz(t + 0.04), cxm, panelH + 0.025, czm)
    kit.box('satin', M.ceoTrim, sx(t), 0.06, sz(t), cxm, railH, czm)
    // posts, as glassRoom spaces them
    const posts = Math.max(1, Math.round(len / 1.3))
    for (let i = 0; i <= posts; i++) {
      const k = i / posts
      kit.box('satin', M.ceoTrim, 0.07, railH, 0.07, alongX ? ax + (bx - ax) * k : cxm, railH / 2, alongX ? czm : az + (bz - az) * k)
    }
  }
}

function lounge(kit: Kit, z: Zone): void {
  const { x0, z0, x1, z1 } = z.rect
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
  kit.box('fabric', M.rugBorder, x1 - x0 - 0.2, 0.012, z1 - z0 - 0.4, cx, 0.026, cz, { cast: false })
  kit.box('fabric', M.rug, x1 - x0 - 0.5, 0.014, z1 - z0 - 0.7, cx, 0.03, cz, { cast: false })
  // sofa against the left wall, facing east
  const sx = x0 + 0.55
  kit.box('fabric', M.sofa, 0.85, 0.42, 2.2, sx, 0.21, cz)
  kit.box('fabric', M.sofaDark, 0.25, 0.85, 2.2, sx - 0.32, 0.42, cz)
  kit.box('fabric', M.sofaDark, 0.85, 0.6, 0.22, sx, 0.3, cz - 1.2)
  kit.box('fabric', M.sofaDark, 0.85, 0.6, 0.22, sx, 0.3, cz + 1.2)
  kit.box('fabric', M.cushion, 0.18, 0.32, 0.32, sx - 0.12, 0.6, cz - 0.6, { rz: -0.2 })
  kit.box('fabric', M.terracotta, 0.18, 0.32, 0.32, sx - 0.12, 0.6, cz + 0.6, { rz: -0.2 })
  // coffee table
  kit.box('satin', M.walnut, 0.7, 0.05, 1.1, sx + 1.2, 0.38, cz)
  for (const a of [-1, 1]) for (const b of [-1, 1]) kit.box('metal', M.graphite, 0.04, 0.36, 0.04, sx + 1.2 + a * 0.3, 0.18, cz + b * 0.48)
  kit.box('matte', M.books[0], 0.22, 0.04, 0.3, sx + 1.15, 0.43, cz - 0.2)
  kit.cyl('satin', M.ceramic, 0.05, 0.05, 0.1, sx + 1.3, 0.46, cz + 0.25)
  // armchair
  kit.box('fabric', M.cushion, 0.7, 0.4, 0.7, sx + 2.3, 0.2, cz - 0.9)
  kit.box('fabric', M.cushion, 0.2, 0.75, 0.7, sx + 2.6, 0.38, cz - 0.9)
  // floor lamp
  kit.cyl('metal', M.graphite, 0.14, 0.14, 0.03, x0 + 0.5, 0.015, z0 + 0.4)
  kit.cyl('metal', M.graphite, 0.015, 0.015, 1.5, x0 + 0.5, 0.75, z0 + 0.4)
  kit.cyl('fabric', M.rug, 0.16, 0.24, 0.3, x0 + 0.5, 1.6, z0 + 0.4)
}

function coffeeBar(kit: Kit, z: Zone): void {
  const { x0, z0, x1 } = z.rect
  const cx = (x0 + x1) / 2
  kit.box('satin', M.sofa, x1 - x0, 0.88, 0.62, cx, 0.44, z0 + 0.31)
  kit.box('satin', M.oakLight, x1 - x0 + 0.04, 0.05, 0.66, cx, 0.905, z0 + 0.31)
  // upper cabinets
  kit.box('satin', M.wallWarm, x1 - x0 - 0.6, 0.6, 0.35, cx - 0.3, 1.85, z0 + 0.0)
  // machine, kettle, mugs
  kit.box('satin', M.charcoal, 0.36, 0.42, 0.34, x0 + 0.6, 1.14, z0 + 0.25)
  kit.box('metal', M.metal, 0.2, 0.04, 0.12, x0 + 0.6, 1.0, z0 + 0.45)
  kit.cyl('metal', M.metal, 0.08, 0.09, 0.22, x0 + 1.2, 1.04, z0 + 0.25)
  for (let i = 0; i < 4; i++) kit.cyl('satin', i % 2 ? M.terracotta : M.ceramic, 0.04, 0.04, 0.09, x0 + 1.7 + i * 0.14, 0.975, z0 + 0.3)
  // fridge at the end
  kit.box('satin', M.plasticWhite, 0.7, 1.9, 0.66, x1 - 0.35, 0.95, z0 + 0.33)
  // island with stools
  const iz = z0 + 1.9
  kit.box('satin', M.walnut, 1.8, 0.9, 0.7, cx - 0.4, 0.45, iz)
  kit.box('satin', M.oakLight, 1.9, 0.05, 0.78, cx - 0.4, 0.925, iz)
  for (const k of [-0.6, 0.2]) {
    kit.cyl('metal', M.graphite, 0.02, 0.02, 0.62, cx - 0.4 + k, 0.31, iz + 0.75)
    kit.cyl('satin', M.sofa, 0.17, 0.17, 0.05, cx - 0.4 + k, 0.64, iz + 0.75)
  }
}

function teamRugs(kit: Kit, floor: Floor): void {
  const byCluster = new Map<string, { x0: number; z0: number; x1: number; z1: number }>()
  for (const k of floor.desks) {
    if (k.zone !== 'open-floor') continue
    const r = byCluster.get(k.clusterId) ?? { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }
    r.x0 = Math.min(r.x0, k.x - 0.95); r.x1 = Math.max(r.x1, k.x + 0.95)
    r.z0 = Math.min(r.z0, k.z - 1.0); r.z1 = Math.max(r.z1, k.z + 1.3)
    byCluster.set(k.clusterId, r)
  }
  for (const r of byCluster.values()) {
    kit.box('fabric', M.sofaDark, r.x1 - r.x0 + 0.2, 0.012, r.z1 - r.z0 + 0.2, (r.x0 + r.x1) / 2, 0.024, (r.z0 + r.z1) / 2, { cast: false })
    kit.box('fabric', M.sofa, r.x1 - r.x0, 0.014, r.z1 - r.z0, (r.x0 + r.x1) / 2, 0.028, (r.z0 + r.z1) / 2, { cast: false })
  }
}

function bookshelf(kit: Kit, floor: Floor): void {
  const chamber = floor.zones.find((z) => z.id === 'chamber')
  if (!chamber) return
  // r5-ceo-walls: the shelf stands against the back wall inside the CEO room. Its old
  // spot (chamber.x1 + 1.4) put its east end through the room's new east wall, so it
  // is pulled in until its east end clears the wall's inner face.
  const ceo = floor.zones.find((z) => z.id === 'ceo')
  const x = ceo ? Math.min(chamber.rect.x1 + 1.4, ceo.rect.x1 - CEO_WALL.t - 0.8 - 0.04) : chamber.rect.x1 + 1.4
  kit.box('satin', M.walnut, 1.6, 2.0, 0.38, x, 1.0, 0.22)
  for (let s = 0; s < 4; s++) {
    const y = 0.25 + s * 0.48
    kit.box('satin', M.walnutDark, 1.5, 0.03, 0.34, x, y, 0.24)
    for (let b = 0; b < 9; b++) {
      const h = 0.26 + ((b * 7 + s * 3) % 5) * 0.03
      kit.box('matte', M.books[(b + s * 2) % M.books.length], 0.11, h, 0.24, x - 0.62 + b * 0.155, y + 0.015 + h / 2, 0.26)
    }
  }
}

function stairs(kit: Kit, floor: Floor): void {
  const { x } = floor.stairs
  // the stairwell sits in the back-right corner behind the coffee bar's end: a landing
  // and a few treads leading up, so "to another floor" has somewhere to go
  const sx = x - 0.2
  for (let i = 0; i < 5; i++) kit.box('satin', M.graphiteSoft, 0.9, 0.12 + i * 0.12, 0.32, sx, (0.12 + i * 0.12) / 2, floor.corridorZ - 1.6 + i * -0.32 + 1.5)
}

/** A desk body (top, legs, monitor housing, keyboard). Facing: yaw 0 = sitter faces -z. */
function deskBody(kit: Kit, x: number, z: number, yaw: number, lead: boolean): void {
  kit.push(x, 0, z, yaw)
  const top = 0.74
  kit.box('satin', lead ? M.walnut : M.oak, DESK_W, 0.04, DESK_D, 0, top - 0.02, 0)
  for (const s of [-1, 1]) {
    kit.box('metal', M.graphite, 0.045, top - 0.04, DESK_D - 0.1, s * (DESK_W / 2 - 0.08), (top - 0.04) / 2, 0)
  }
  // modesty panel on the far side
  kit.box('fabric', M.sofaDark, DESK_W - 0.2, 0.38, 0.03, 0, 0.5, -DESK_D / 2 + 0.03)
  // monitor stand + housing (the screen face is live, People.tsx)
  kit.box('satin', M.graphite, 0.22, 0.015, 0.15, 0, top + 0.008, -0.2)
  kit.box('satin', M.graphite, 0.04, 0.25, 0.03, 0, top + 0.13, -0.22)
  kit.box('satin', M.charcoal, 0.78, 0.44, 0.03, 0, top + 0.44, -0.24)
  // keyboard, mouse, mug
  kit.box('satin', M.plasticWhite, 0.44, 0.02, 0.14, -0.05, top + 0.01, 0.1)
  kit.box('satin', M.plasticWhite, 0.06, 0.025, 0.09, 0.32, top + 0.012, 0.1)
  kit.cyl('satin', M.terracotta, 0.04, 0.04, 0.09, 0.6, top + 0.045, -0.1)
  kit.pop()
}

function plants(kit: Kit, floor: Floor): void {
  const { w, d } = floor.size
  const spots: [number, number, number][] = [
    [0.5, floor.corridorZ + 0.5, 1.0], [w - 0.5, d - 0.5, 1.1], [w - 0.5, 2.4, 0.9],
    [floor.zones[0].rect.x0 - 0.3, d - 0.6, 0.8], [4.2, 0.6, 0.7],
  ]
  spots.forEach(([x, z, s], i) => plant(kit, x, z, s, i))
}

function plant(kit: Kit, x: number, z: number, s: number, i: number): void {
  kit.cyl('satin', M.pot, 0.2 * s, 0.16 * s, 0.36 * s, x, 0.18 * s, z)
  kit.cyl('matte', M.walnutDark, 0.18 * s, 0.18 * s, 0.02, x, 0.36 * s, z)
  const f = M.foliage
  kit.ico('foliage', f[i % f.length], 0.32 * s, x, 0.62 * s, z)
  kit.ico('foliage', f[(i + 1) % f.length], 0.24 * s, x + 0.15 * s, 0.86 * s, z - 0.08 * s)
  kit.ico('foliage', f[(i + 2) % f.length], 0.2 * s, x - 0.12 * s, 0.95 * s, z + 0.1 * s)
}
