'use client'

// r3-avatar: one renderer for every card avatar on the page.
//
// A browser allows roughly sixteen live WebGL contexts; a board with thirty cards that
// each held a <Canvas> would lose some of them, and the office's own context with them.
// So the cards hold no canvas at all. This module keeps ONE react-three-fiber root on
// ONE detached canvas, renders each distinct look once (pose + shirt + skin + hair) into
// a PNG data URL, caches it, and the card shows an <img>. Renders are queued, so the
// one root draws one scene at a time. The scene is the same JSX the office uses
// (Figure.tsx), so there is still one figure source.

import { useLayoutEffect, type ReactNode } from 'react'
import { createRoot, extend, useThree, type ReconcilerRoot } from '@react-three/fiber'
import * as THREE from 'three'
import { MATERIAL as M } from '@/lib/office/palette'

/** Pixel size of every avatar render. The card scales the image down. */
export const SHOT_PX = 320

/** Where the camera sits and what it looks at. DeskScene.tsx viewFor() picks one per pose. */
export interface View { position: readonly [number, number, number]; target: readonly [number, number, number]; fov: number }

const DEFAULT_VIEW: View = { position: [1.75, 2.05, 2.35], target: [0, 0.82, 0.3], fov: 31 }

let root: ReconcilerRoot<HTMLCanvasElement> | null = null
let canvas: HTMLCanvasElement | null = null
let queue: Promise<unknown> = Promise.resolve()
const cache = new Map<string, Promise<string>>()

/** How many times a scene was actually drawn (cache misses). For the proof page and tests. */
export const stats = { renders: 0 }

/** The still image of `scene`, drawn once per key. Same key, same promise. */
export function shoot(key: string, scene: ReactNode, view: View = DEFAULT_VIEW): Promise<string> {
  const hit = cache.get(key)
  if (hit) return hit
  const p = queue.then(() => draw(scene, view))
  queue = p.catch(() => undefined)
  cache.set(key, p)
  p.catch(() => cache.delete(key))
  return p
}

async function draw(scene: ReactNode, view: View): Promise<string> {
  if (!root) {
    // <Canvas> registers the THREE namespace itself; a bare createRoot does not.
    extend(THREE as unknown as Parameters<typeof extend>[0])
    canvas = document.createElement('canvas')
    canvas.width = SHOT_PX
    canvas.height = SHOT_PX
    root = createRoot(canvas)
    await root.configure({
      gl: { antialias: true, alpha: true, preserveDrawingBuffer: true },
      size: { width: SHOT_PX, height: SHOT_PX, top: 0, left: 0 },
      dpr: 1,
      shadows: true,
      frameloop: 'never',
      camera: { fov: view.fov, near: 0.1, far: 40, position: [...view.position] },
      onCreated: ({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.05
        gl.setClearColor(0x000000, 0)
      },
    })
  }
  stats.renders++
  return new Promise<string>((resolve, reject) => {
    // a render that throws inside the reconciler never reaches Capture; do not let it
    // hold the queue and every card behind it
    const stop = setTimeout(() => reject(new Error('avatar render timed out')), 10_000)
    const done = (url: string) => { clearTimeout(stop); resolve(url) }
    root!.render(
      <>
        <Light />
        {scene}
        <Capture view={view} onShot={done} />
      </>,
    )
  })
}

function Light() {
  return (
    <>
      <hemisphereLight args={[M.wallWarm, M.walnutDark, 0.85]} />
      <ambientLight intensity={0.3} />
      <directionalLight
        position={[2.5, 5, 3.5]}
        intensity={1.5}
        color={M.rug}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-camera-left={-2}
        shadow-camera-right={2}
        shadow-camera-top={2}
        shadow-camera-bottom={-2}
      />
    </>
  )
}

/** After the scene commits: aim the camera, draw one frame, hand back the pixels. */
function Capture({ view, onShot }: { view: View; onShot: (url: string) => void }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  useLayoutEffect(() => {
    camera.position.set(...view.position)
    camera.lookAt(...view.target)
    if ('fov' in camera) (camera as THREE.PerspectiveCamera).fov = view.fov
    camera.updateProjectionMatrix()
    gl.shadowMap.needsUpdate = true
    gl.render(scene, camera)
    onShot(gl.domElement.toDataURL('image/png'))
  })
  return null
}
