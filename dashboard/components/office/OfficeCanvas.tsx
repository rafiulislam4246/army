'use client'

// The WebGL floor. Loaded client-only by OfficeView (next/dynamic, ssr: false).
//
// frameloop="demand": three.js draws only when React changes something in the scene.
// With the state file frozen, the only thing React changes is the wall clock, once a
// second, so the only pixels that change are the clock's. During a walk the page's
// single clock ticks per animation frame and the walker's position follows it; when
// the walk ends the scene is still again. There is no other loop.
//
// r3-camera: the camera is drei's CameraControls (camera-controls 3.1.2) on the Canvas's
// own orthographic camera. Drag looks around (left button, one finger), right-drag or two
// fingers pans, the wheel or a pinch zooms; all of it bounded by camera.ts cameraBounds().
// A drag only draws frames while the camera moves (the controls invalidate), so
// frameloop="demand" still holds: with nobody touching it, nothing is drawn but the clock.
// Every drawn frame hands the live camera to OfficeView (onCamera), which re-projects the
// DOM labels; OfficeView drives the camera back through `rig` (goRoom / goHome).

import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { CameraControls } from '@react-three/drei'
import CameraControlsImpl from 'camera-controls'
import * as THREE from 'three'
import type { Floor } from '@/lib/office/layout'
import type { OfficeFrame } from '@/lib/office/movement'
import { MATERIAL as M } from '@/lib/office/palette'
import { Kit } from './kit'
import { buildInterior } from './interior'
import { People } from './People'
import { atHome, cameraBounds, fitIso, roomView, CAMERA_ROOMS, type CameraRoomId, type IsoFit, type CamBounds } from './camera'
import { CLOCK_Y, clockX } from './clock'
import type { BrandColours } from './brand'

export interface OfficeCanvasProps {
  floor: Floor
  frame: OfficeFrame
  colours: BrandColours
  pending: Record<string, number>
  onOpen: (agentId: string) => void
  /** M9: agents in the meeting room now. */
  meeting?: string[]
  /** r2-office-fs: something waits for Rafiul (ceo.ts count > 0): his desk lamp is lit. */
  ceoLit?: boolean
  onOpenCeo?: () => void
  onOpenWaiter?: (agentId: string) => void
  /** r3-camera: OfficeView's handle on the camera (filled in here). */
  rig?: MutableRefObject<CameraRig | null>
  /** Every frame the scene draws: the live camera, for the DOM labels. */
  onCamera?: (cam: LiveCamera) => void
  /** Where the camera is now: the whole floor, a room, or somewhere a drag left it. */
  onWhere?: (where: CameraWhere) => void
  /** prefers-reduced-motion: no easing, the camera jumps. */
  reduced?: boolean
}

export type CameraWhere = 'home' | 'free' | CameraRoomId

export interface CameraRig {
  goRoom: (id: CameraRoomId) => boolean
  goHome: () => void
  where: () => CameraWhere
}

export interface LiveCamera {
  camera: THREE.Camera
  width: number
  height: number
  position: [number, number, number]
  target: [number, number, number]
  zoom: number
  home: IsoFit
  bounds: CamBounds
  where: CameraWhere
}

declare global {
  interface Window {
    /** Read by the browser checks (shots/camera/camera-check.py). Numbers only, no handles. */
    __officeCamera?: { position: number[]; target: number[]; zoom: number; width: number; height: number; where: CameraWhere; home: IsoFit; bounds: CamBounds; frames: number; reduced: boolean; rooms: Record<string, { x0: number; z0: number; x1: number; z1: number }> }
  }
}

export default function OfficeCanvas(props: OfficeCanvasProps) {
  const { w, d } = props.floor.size
  // The Canvas's own camera is orthographic from the first frame, at the whole-floor view
  // for the size it first gets; R3F keeps its frustum at ±width/2 × ±height/2 on resize.
  const initial = useRef<IsoFit | null>(null)
  if (!initial.current) initial.current = fitIso(w, d, 1200, 800)
  return (
    <Canvas
      shadows
      frameloop="demand"
      orthographic
      camera={{ position: initial.current.position, zoom: initial.current.zoom, near: 0.1, far: 200 }}
      dpr={[1, 2]}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05 }}
    >
      <Scene {...props} />
    </Canvas>
  )
}

function Scene({ floor, frame, colours, pending, onOpen, meeting, ceoLit = false, onOpenCeo, onOpenWaiter, rig, onCamera, onWhere, reduced = false }: OfficeCanvasProps) {
  const { w, d } = floor.size
  return (
    <>
      <Rig floor={floor} rig={rig} onCamera={onCamera} onWhere={onWhere} reduced={reduced} />
      <RoomPads floor={floor} onRoom={(id) => rig?.current?.goRoom(id)} />
      <hemisphereLight args={[M.wallWarm, M.walnutDark, 0.85]} />
      <ambientLight intensity={0.25} />
      <directionalLight
        position={[w * 0.75, 18, d * 0.15 + 4]}
        intensity={1.5}
        color={M.rug}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-camera-left={-w}
        shadow-camera-right={w}
        shadow-camera-top={d}
        shadow-camera-bottom={-d}
        shadow-camera-near={1}
        shadow-camera-far={60}
        target-position={[w / 2, 0, d / 2]}
      />
      <StaticRoom floor={floor} />
      <FrontDoor floor={floor} frame={frame} />
      <ChamberLamp floor={floor} frame={frame} colours={colours} />
      <WallClock floor={floor} frame={frame} colours={colours} />
      <CeoRoom floor={floor} lit={ceoLit} onOpen={onOpenCeo} />
      <People floor={floor} frame={frame} colours={colours} pending={pending} onOpen={onOpen} meeting={meeting} onOpenWaiter={onOpenWaiter} />
    </>
  )
}

/**
 * The camera rig: CameraControls on the Canvas's orthographic camera, bounded, starting at
 * (and returning to) the whole-floor isometric view. A resize keeps the view: at home it
 * refits the floor, in a room it refits that room.
 */
function Rig({ floor, rig, onCamera, onWhere, reduced }: {
  floor: Floor
  rig?: MutableRefObject<CameraRig | null>
  onCamera?: (cam: LiveCamera) => void
  onWhere?: (where: CameraWhere) => void
  reduced: boolean
}) {
  const { w, d } = floor.size
  const size = useThree((s) => s.size)
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const ctl = useRef<CameraControlsImpl>(null)
  // A new state snapshot builds a new floor object every few seconds; the camera must not
  // notice. Key the room geometry by value, so only a real change of rooms (another floor,
  // a hire that moves a wall) or of stage size re-runs the bounds and re-seats the camera.
  const zonesKey = JSON.stringify(floor.zones.map((z) => [z.id, z.rect.x0, z.rect.z0, z.rect.x1, z.rect.z1]))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const zones = useMemo(() => floor.zones.map((z) => ({ id: z.id, rect: { ...z.rect } })), [zonesKey])
  const home = useMemo(() => fitIso(w, d, size.width, size.height), [w, d, size.width, size.height])
  const bounds = useMemo(() => cameraBounds(w, d, size.width, size.height, zones), [w, d, size.width, size.height, zones])
  const where = useRef<CameraWhere>('home')
  const frames = useRef(0)
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  const whereCb = useRef(onWhere)
  whereCb.current = onWhere
  const setWhere = (next: CameraWhere) => {
    if (where.current === next) return
    where.current = next
    whereCb.current?.(next)
  }

  const apply = (v: IsoFit, animate: boolean) => {
    const c = ctl.current
    if (!c) return
    void c.setLookAt(v.position[0], v.position[1], v.position[2], v.target[0], v.target[1], v.target[2], animate)
    void c.zoomTo(v.zoom, animate)
    invalidate()
  }

  // Bounds first (zoomTo clamps to them), then put the camera back where it was.
  useEffect(() => {
    const c = ctl.current
    if (!c) return
    c.minZoom = bounds.minZoom
    c.maxZoom = bounds.maxZoom
    c.minPolarAngle = bounds.minPolar
    c.maxPolarAngle = bounds.maxPolar
    c.minAzimuthAngle = bounds.minAzimuth
    c.maxAzimuthAngle = bounds.maxAzimuth
    c.minDistance = bounds.minDistance
    c.maxDistance = bounds.maxDistance
    const t = bounds.target
    c.setBoundary(new THREE.Box3(new THREE.Vector3(t.x0, t.y0, t.z0), new THREE.Vector3(t.x1, t.y1, t.z1)))
    c.boundaryFriction = 0
    const at = where.current
    const rv = at === 'home' || at === 'free' ? null : roomView(zones, at, size.width, size.height)
    apply(rv ?? home, false)
    // a drag's free view does not survive a resize, and a room not on this floor is no place to be
    if (!rv && at !== 'home') setWhere('home')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home, bounds])

  // Reduced motion: no easing anywhere, dragging included.
  useEffect(() => {
    const c = ctl.current
    if (!c) return
    c.smoothTime = reduced ? 0 : 0.45
    c.draggingSmoothTime = reduced ? 0 : 0.12
  }, [reduced])

  useEffect(() => {
    if (!rig) return
    rig.current = {
      goRoom: (id) => {
        const v = roomView(zones, id, size.width, size.height)
        if (!v) return false
        setWhere(id)
        apply(v, !reducedRef.current)
        return true
      },
      goHome: () => { setWhere('home'); apply(home, !reducedRef.current) },
      where: () => where.current,
    }
    return () => { if (rig.current) rig.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rig, zones, size.width, size.height, home])

  // Every frame the scene draws (only while something changed): hand the live camera on.
  const tv = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const c = ctl.current
    if (!c) return
    frames.current++
    c.getTarget(tv)
    const live: LiveCamera = {
      camera, width: size.width, height: size.height,
      position: [camera.position.x, camera.position.y, camera.position.z],
      target: [tv.x, tv.y, tv.z],
      zoom: (camera as THREE.OrthographicCamera).zoom,
      home, bounds, where: where.current,
    }
    window.__officeCamera = { position: live.position, target: live.target, zoom: live.zoom, width: size.width, height: size.height, where: where.current, home, bounds, frames: frames.current, reduced: reducedRef.current, rooms: Object.fromEntries(floor.zones.map((z) => [z.id, z.rect])) }
    onCamera?.(live)
  })

  const A = CameraControlsImpl.ACTION
  return (
    <CameraControls
      ref={ctl}
      makeDefault
      dollyToCursor
      mouseButtons={{ left: A.ROTATE, middle: A.ZOOM, right: A.TRUCK, wheel: A.ZOOM }}
      touches={{ one: A.TOUCH_ROTATE, two: A.TOUCH_ZOOM_TRUCK, three: A.TOUCH_TRUCK }}
      onControlStart={() => setWhere('free')}
      onRest={() => {
        // a drag that came back to the start is home again (Back hides itself)
        const c = ctl.current
        if (!c || where.current !== 'free') return
        const p = c.getPosition(new THREE.Vector3()), t = c.getTarget(new THREE.Vector3())
        if (atHome(home, { position: [p.x, p.y, p.z], target: [t.x, t.y, t.z], zoom: (camera as THREE.OrthographicCamera).zoom })) setWhere('home')
      }}
    />
  )
}

/**
 * One invisible pad on the floor of each room the camera can go to: click it and the
 * camera eases there. The CEO room is not here: its own group already takes the click
 * (the drawer, run 2), and OfficeView sends the camera along with it. A press that
 * became a drag (more than a few pixels) is a look-around, not a click.
 */
function RoomPads({ floor, onRoom }: { floor: Floor; onRoom: (id: CameraRoomId) => void }) {
  const pads: { id: CameraRoomId; z: Floor['zones'][number] }[] = []
  for (const id of CAMERA_ROOMS) {
    const z = floor.zones.find((q) => q.id === id)
    if (z && id !== 'ceo') pads.push({ id, z })
  }
  return (
    <group name="room-pads">
      {pads.map(({ id, z }) => (
        <mesh
          key={id}
          name={`pad-${id}`}
          position={[(z.rect.x0 + z.rect.x1) / 2, 0.02, (z.rect.z0 + z.rect.z1) / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
          onClick={(e: ThreeEvent<MouseEvent>) => { if (e.delta > 6) return; e.stopPropagation(); onRoom(id) }}
        >
          <planeGeometry args={[z.rect.x1 - z.rect.x0, z.rect.z1 - z.rect.z0]} />
          <meshBasicMaterial />
        </mesh>
      ))}
    </group>
  )
}

function StaticRoom({ floor }: { floor: Floor }) {
  const meshes = useMemo(() => {
    const kit = new Kit()
    buildInterior(kit, floor)
    return kit.build()
  }, [floor])
  useEffect(() => () => meshes.forEach((m) => m.dispose()), [meshes])
  return <group name="room">{meshes.map((m) => <primitive key={m.uuid} object={m} />)}</group>
}

/** The front door. It opens only while a hire walks in. */
function FrontDoor({ floor, frame }: { floor: Floor; frame: OfficeFrame }) {
  const a = frame.active
  const open = a && a.trip.kind === 'enter' ? Math.sin(Math.PI * Math.min(1, a.t * 2.2)) * 1.3 : 0
  return (
    <group position={[-0.09, 0, floor.door.z - 0.58]} rotation={[0, open, 0]}>
      <mesh position={[0, 1.05, 0.58]} castShadow>
        <boxGeometry args={[0.06, 2.1, 1.14]} />
        <meshStandardMaterial color={M.walnut} roughness={0.55} />
      </mesh>
    </group>
  )
}

/** The lamp over the CEO chamber door: off, on (an open ask), red (a risky ask). */
function ChamberLamp({ floor, frame, colours }: { floor: Floor; frame: OfficeFrame; colours: BrandColours }) {
  const z = floor.zones.find((q) => q.id === 'chamber')
  if (!z) return null
  const cx = (z.rect.x0 + z.rect.x1) / 2
  const { lamp } = frame.lamp
  const colour = lamp === 'red' ? colours.fail : lamp === 'on' ? colours.warn : M.graphite
  return (
    <group position={[cx, 2.42, 0.12]}>
      <mesh>
        <boxGeometry args={[0.5, 0.06, 0.16]} />
        <meshStandardMaterial color={M.graphite} />
      </mesh>
      <mesh position={[0, -0.07, 0.04]}>
        <sphereGeometry args={[0.09, 16, 12]} />
        {lamp === 'off'
          ? <meshStandardMaterial color={colour} />
          : <meshBasicMaterial color={colour} toneMapped={false} />}
      </mesh>
      {lamp !== 'off' ? <pointLight color={colour} intensity={2.2} distance={3.2} position={[0, -0.25, 0.3]} /> : null}
    </group>
  )
}

/** The wall clock: the real local time, the one thing that moves when nothing happens. */
function WallClock({ floor, frame, colours }: { floor: Floor; frame: OfficeFrame; colours: BrandColours }) {
  const z = floor.zones.find((q) => q.id === 'chamber')
  // above the bookshelf, right of the chamber door, clear of the lamp's label
  const x = z ? clockX(z.rect.x1) : floor.size.w / 2
  const c = frame.clock
  const sec = c ? c.s : 0
  const min = c ? c.m + sec / 60 : 0
  const hr = c ? (c.h % 12) + min / 60 : 0
  const hand = (angle: number, len: number, width: number, color: string, depth: number) => (
    <group rotation={[0, 0, -angle]}>
      <mesh position={[0, len / 2, depth]}>
        <boxGeometry args={[width, len, 0.01]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
    </group>
  )
  return (
    <group position={[x, CLOCK_Y, 0.03]} name="wall-clock">
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.3, 0.3, 0.05, 32]} />
        <meshStandardMaterial color={M.plasticWhite} />
      </mesh>
      <mesh position={[0, 0, 0.02]}>
        <torusGeometry args={[0.3, 0.025, 8, 32]} />
        <meshStandardMaterial color={M.graphite} />
      </mesh>
      {c ? (
        <>
          {hand((hr / 12) * Math.PI * 2, 0.15, 0.035, M.charcoal, 0.035)}
          {hand((min / 60) * Math.PI * 2, 0.23, 0.025, M.charcoal, 0.042)}
          {hand((sec / 60) * Math.PI * 2, 0.25, 0.01, colours.brand, 0.05)}
        </>
      ) : null}
    </group>
  )
}


/**
 * The CEO room in front of the chamber door: Rafiul's desk, his chair, a desk lamp and a
 * rug. The lamp is lit only while something waits for him (open asks + reports for his
 * eyes, ceo.ts). Empty, it is a quiet desk like any other furniture. Static otherwise.
 */
function CeoRoom({ floor, lit, onOpen }: { floor: Floor; lit: boolean; onOpen?: () => void }) {
  const z = floor.zones.find((q) => q.id === 'ceo')
  const chamber = floor.zones.find((q) => q.id === 'chamber')
  if (!z || !chamber) return null
  const cx = (chamber.rect.x0 + chamber.rect.x1) / 2
  const dz = 1.35
  return (
    <group name="ceo-room" onClick={onOpen ? (e) => { if (e.delta > 6) return; e.stopPropagation(); onOpen() } : undefined}>
      <mesh position={[cx, 0.012, (z.rect.z0 + z.rect.z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[z.rect.x1 - z.rect.x0, z.rect.z1 - z.rect.z0]} />
        <meshStandardMaterial color={M.rug} roughness={1} />
      </mesh>
      {/* the desk: walnut top on two panels, facing the room (south) */}
      <mesh position={[cx, 0.74, dz]} castShadow receiveShadow>
        <boxGeometry args={[1.7, 0.06, 0.8]} />
        <meshStandardMaterial color={M.walnut} roughness={0.5} />
      </mesh>
      {[-0.8, 0.8].map((k) => (
        <mesh key={k} position={[cx + k, 0.36, dz]} castShadow>
          <boxGeometry args={[0.06, 0.72, 0.76]} />
          <meshStandardMaterial color={M.walnutDark} roughness={0.6} />
        </mesh>
      ))}
      {/* his chair, behind the desk, empty: he is in the chamber */}
      <mesh position={[cx, 0.48, dz - 0.7]} castShadow>
        <boxGeometry args={[0.52, 0.08, 0.5]} />
        <meshStandardMaterial color={M.chair} roughness={1} />
      </mesh>
      <mesh position={[cx, 0.86, dz - 0.95]} castShadow>
        <boxGeometry args={[0.52, 0.66, 0.08]} />
        <meshStandardMaterial color={M.chair} roughness={1} />
      </mesh>
      {/* the desk lamp: lit while something waits for him */}
      <group position={[cx + 0.55, 0.77, dz - 0.15]}>
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.015, 0.015, 0.4, 8]} />
          <meshStandardMaterial color={M.graphite} />
        </mesh>
        <mesh position={[0, 0.42, 0]}>
          <coneGeometry args={[0.14, 0.14, 16, 1, true]} />
          {lit
            ? <meshBasicMaterial color={M.cushion} toneMapped={false} side={THREE.DoubleSide} />
            : <meshStandardMaterial color={M.graphiteSoft} side={THREE.DoubleSide} />}
        </mesh>
        {lit ? <pointLight color={M.cushion} intensity={3} distance={2.6} position={[0, 0.3, 0]} /> : null}
      </group>
      {lit ? (
        <mesh position={[cx, 0.775, dz]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.6, 0.74]} />
          <meshBasicMaterial color={M.cushion} toneMapped={false} transparent opacity={0.28} />
        </mesh>
      ) : null}
    </group>
  )
}
