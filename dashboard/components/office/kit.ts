// A tiny procedural modelling kit that batches every static part of the room into a
// few InstancedMeshes keyed by (geometry, finish). Hundreds of boxes become a handful
// of draw calls, which is what lets the whole floor render with `frameloop="demand"`
// and stay still when nothing happens.
//
// Adapted from Agent Office 3D's Kit (MIT, vitormenoli/agent-office-3d,
// src/office/furniture/kit.ts), trimmed to the parts this office uses.

import * as THREE from 'three'

export type Finish = 'matte' | 'satin' | 'fabric' | 'metal' | 'foliage' | 'glow'

const FINISH: Record<Finish, { roughness: number; metalness: number }> = {
  matte: { roughness: 0.92, metalness: 0 },
  satin: { roughness: 0.55, metalness: 0.05 },
  fabric: { roughness: 1, metalness: 0 },
  metal: { roughness: 0.35, metalness: 0.6 },
  foliage: { roughness: 0.8, metalness: 0 },
  glow: { roughness: 1, metalness: 0 },
}

const materials = new Map<Finish, THREE.Material>()
function finishMaterial(f: Finish): THREE.Material {
  let m = materials.get(f)
  if (!m) {
    m = f === 'glow'
      ? new THREE.MeshBasicMaterial({ toneMapped: false })
      : new THREE.MeshStandardMaterial(FINISH[f])
    materials.set(f, m)
  }
  return m
}

const geoCache = new Map<string, THREE.BufferGeometry>()
function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key)
  if (!g) { g = make(); geoCache.set(key, g) }
  return g
}

interface Batch { geometry: THREE.BufferGeometry; finish: Finish; cast: boolean; matrices: number[]; colors: number[] }

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _c = new THREE.Color()

export interface PartOpts { rx?: number; ry?: number; rz?: number; cast?: boolean }

export class Kit {
  private batches = new Map<string, Batch>()
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()]

  push(x: number, y: number, z: number, yaw = 0): this {
    const top = this.stack[this.stack.length - 1]
    this.stack.push(top.clone().multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z)))
    return this
  }

  pop(): this {
    if (this.stack.length > 1) this.stack.pop()
    return this
  }

  private part(g: THREE.BufferGeometry, key: string, f: Finish, color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, o: PartOpts = {}): this {
    const cast = o.cast ?? f !== 'glow'
    const k = `${key}|${f}|${cast ? 1 : 0}`
    let b = this.batches.get(k)
    if (!b) { b = { geometry: g, finish: f, cast, matrices: [], colors: [] }; this.batches.set(k, b) }
    _e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)
    _q.setFromEuler(_e)
    _p.set(x, y, z)
    _s.set(sx, sy, sz)
    _m.compose(_p, _q, _s).premultiply(this.stack[this.stack.length - 1])
    for (let i = 0; i < 16; i++) b.matrices.push(_m.elements[i])
    _c.set(color)
    b.colors.push(_c.r, _c.g, _c.b)
    return this
  }

  /** Box of size w×h×d centred at (x, y, z) in the current frame. */
  box(f: Finish, color: string, w: number, h: number, d: number, x: number, y: number, z: number, o?: PartOpts): this {
    return this.part(geo('box', () => new THREE.BoxGeometry(1, 1, 1)), 'box', f, color, x, y, z, w, h, d, o)
  }

  /** Cylinder standing on +y, centred at (x, y, z). */
  cyl(f: Finish, color: string, rTop: number, rBottom: number, h: number, x: number, y: number, z: number, o?: PartOpts): this {
    const ratio = Math.round((rBottom > 0 ? rTop / rBottom : 1) * 100) / 100
    const g = geo(`cyl:${ratio}`, () => new THREE.CylinderGeometry(ratio, 1, 1, 16))
    return this.part(g, `cyl:${ratio}`, f, color, x, y, z, rBottom, h, rBottom, o)
  }

  sphere(f: Finish, color: string, rx: number, ry: number, rz: number, x: number, y: number, z: number, o?: PartOpts): this {
    return this.part(geo('sphere', () => new THREE.SphereGeometry(1, 16, 12)), 'sphere', f, color, x, y, z, rx, ry, rz, o)
  }

  ico(f: Finish, color: string, r: number, x: number, y: number, z: number, o?: PartOpts): this {
    return this.part(geo('ico', () => new THREE.IcosahedronGeometry(1, 0)), 'ico', f, color, x, y, z, r, r, r, o)
  }

  build(): THREE.InstancedMesh[] {
    const out: THREE.InstancedMesh[] = []
    for (const b of this.batches.values()) {
      const count = b.colors.length / 3
      const mesh = new THREE.InstancedMesh(b.geometry, finishMaterial(b.finish), count)
      mesh.instanceMatrix.array.set(b.matrices)
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(b.colors), 3)
      mesh.castShadow = b.cast
      mesh.receiveShadow = true
      mesh.computeBoundingSphere()
      mesh.matrixAutoUpdate = false
      mesh.updateMatrix()
      out.push(mesh)
    }
    return out
  }
}
