'use client'

// The office view (M14). One floor of the active run, Agent Office 3D's warm interior,
// every movement bound to a real CLI event. Mounted by the shell's Board | Wall | Office
// switch (staff-drill owns the shell); it is a view, not a destination, and nothing
// exists only here (T14.8): every approval, order and verdict lives in the run files
// and the chamber, and if WebGL fails the people list and the feed still say the truth.
//
//   <OfficeView run={run} company={company} onOpenAgent={(id) => ...} />
//
// Props are the run and company the shell already holds. `onOpenAgent` lets the shell
// open its own detail panel; without it, the view opens the shared AgentDetail itself
// (T14.5: one panel component, imported, never duplicated).
//
// Time: one clock. It ticks once a second for the wall clock, and per animation frame
// only while a walk is playing. Pause motion (WCAG 2.2.2) stops every walk; reduced
// motion starts paused.
//
// r2-office-fs: full screen (a button in words and the `f` key; the Fullscreen API on
// this element, a fixed full-viewport layer when the browser refuses), and the CEO room
// as the place things that need Rafiul arrive (lib/office/ceo.ts). Contract agreed with
// staff-drill, who builds the drawer:
//
//   <OfficeView run company runs={snap.runs} projectFilter={filter}
//     onOpenDrawer={({ tab, itemId }) => ...} drawerOpen={open} onCloseDrawer={close}>
//     <Drawer />            rendered INSIDE the full-screen element, so it shows there
//   </OfficeView>
//
// Escape closes the drawer first and full screen second (lib/office/fullscreen.ts). An
// Escape the drawer already handled (defaultPrevented) is left alone. Going in and out
// of full screen only changes CSS on the same element: the Canvas is never re-mounted.
//
// r3-camera (29 Dec): the camera is no longer fixed. OfficeCanvas runs drei's
// CameraControls, bounded (camera.ts cameraBounds); a click on a room, or on its label,
// eases the camera there (camera.ts roomView); "Whole floor" and Escape bring it back.
// Escape order: the drawer, then the camera, then full screen (camera.ts escapeStep).
// The labels stay React DOM in this element, and follow the camera without a React
// render: every frame the scene draws, OfficeCanvas hands over the live camera, and
// relayout() re-projects each label's world anchor (data-wx/wy/wz), places the labels
// clear of each other and of every person (lib/office/labels.ts, obstacles), and writes
// whole-pixel transforms, so the text never sits on a half pixel and never blurs.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { AnimatePresence } from 'framer-motion'
import { ArrowLeft, Minimize2, Pause, Play } from 'lucide-react'
import type { Agent, ArmyEvent, Company, Run } from '@/lib/types'
import { buildFloors, type BuildOptions } from '@/lib/office/layout'
import { officeFrame, scheduleTrips, type LampState, type MoreTrips, type Trip } from '@/lib/office/movement'
import { ceoBadge, ceoItemFor, ceoQueue, ceoTrips, type DrawerTarget } from '@/lib/office/ceo'
import { isFullscreenKey, type FsMode } from '@/lib/office/fullscreen'
import { ceoSpot } from '@/lib/office/layout'
import OfficeFullscreenButton, { OFFICE_FS_EVENT, takePendingFullscreen } from './FullscreenButton'
import { pauseControl } from '@/lib/office/pause'
import { placeLabels, type LabelMode } from '@/lib/office/labels'
import { bubblesFor, withRulingWords } from '@/lib/office/bubbles'
import { reportsPerHead } from '@/lib/reports'
import { clipReason, notStarted, notStartedReason, NOT_STARTED } from '@/lib/started'
import WaitingReports from '@/components/agent/WaitingReports'
import LateAnswers from '@/components/LateAnswers'
import { meetingMembers, roomTrips, roomViews, type RoomView } from '@/lib/office/rooms'
import { useReducedMotion } from '@/lib/useSnapshot'
import { useMotionSlot } from '@/components/board/useMotionSlot'
import AgentDetail from '@/components/agent/AgentDetail'
import { useBrandColours } from './brand'
import BubblePicker, { useBubblesShown } from './BubblePicker'
import { labelAnchors, stateWord, tripFeedWord } from './People'
import { POSE_WORD } from '@/components/character/pose'   // r3-life: the board's state words
import { fitIso, orthoProjector, escapeStep, nativeExitStep, CAMERA_ROOM_LABEL, type CameraRoomId } from './camera'
import type { CameraRig, CameraWhere, LiveCamera } from './OfficeCanvas'
import { CLOCK_Y, clockX } from './clock'
import './office.css'

const OfficeCanvas = dynamic(() => import('./OfficeCanvas'), {
  ssr: false,
  loading: () => <div className="ofc-loading" role="status">Laying out the floor…</div>,
})

export interface OfficeViewProps {
  run: Run
  company: Company | null
  onOpenAgent?: (agentId: string) => void
  /**
   * Controlled Pause motion (WCAG 2.2.2). When the shell passes this, its own pause
   * button drives the office's single motion queue and the view hides its own button,
   * so there is exactly one. Omitted: the view keeps its own button (standalone /office).
   */
  paused?: boolean
  /** Called when the view would toggle pause itself; only used with `paused`. */
  onPausedChange?: (paused: boolean) => void
  /** The drawer (staff-drill). Rendered inside this element so it shows in full screen. */
  children?: ReactNode
  /** Whether the drawer is open: Escape closes it before it leaves full screen. */
  drawerOpen?: boolean
  onCloseDrawer?: () => void
  /** A click on the CEO room or on an agent waiting there: open the drawer on that item. */
  onOpenDrawer?: (target: DrawerTarget) => void
  /** The drawer's project filter: undefined = this run, a runId = that run, null = every run in `runs`. */
  projectFilter?: string | null
  /** Every run the filter may pick from (the shell's snapshot). Defaults to this run alone. */
  runs?: Run[]
  /** False when the shell renders <OfficeFullscreenButton /> itself (server HTML). Default true. */
  fullscreenButton?: boolean
}

type KeyboardLock = { keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void } }

declare global {
  interface Window {
    __officeTrips?: { id: string; kind: string; agent: string; start: number; end: number }[]
    /** r3-camera: where the people are (world boxes), for the browser overlap check. */
    __officeBodies?: { key: string; x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }[]
  }
}

export default function OfficeView({
  run, company, onOpenAgent, paused: pausedProp, onPausedChange,
  children, drawerOpen = false, onCloseDrawer, onOpenDrawer, projectFilter, runs, fullscreenButton = true,
}: OfficeViewProps) {
  const reduced = useReducedMotion()
  const [ownPaused, setOwnPaused] = useState(false)
  useEffect(() => { if (reduced) setOwnPaused(true) }, [reduced])
  const { paused, ownButton } = pauseControl(pausedProp, ownPaused)
  // prefers-reduced-motion stops every walk, whatever the pause says: people appear where
  // the state puts them, at once. The office has no other motion to stop.
  const still = paused || reduced
  const setPaused = (next: (p: boolean) => boolean) => {
    if (!ownButton) onPausedChange?.(next(paused))
    else setOwnPaused(next)
  }

  const [floorId, setFloorId] = useState<string | null>(null)
  const floors = useMemo(() => {
    const one = buildFloors(company, run, { group: 'run' } satisfies BuildOptions)
    const byDept = buildFloors(company, run, { group: 'department' })
    return [...one, ...byDept]
  }, [company, run])
  const floor = floors.find((f) => f.id === floorId) ?? floors[0]

  // When this view first saw each event (see SeenAt in movement.ts). Events present on
  // the first frame of a run count as seen at their own time: no replay of history.
  // Kept at module level, so a remount (the shell switching views, a hot reload) does
  // not forget what this page already saw and cut a walk short.
  const seenAt = useMemo(() => {
    const first = !SEEN.has(run.runId)
    if (first) SEEN.set(run.runId, new Map())
    const map = SEEN.get(run.runId)!
    const t = Date.now()
    for (const ev of run.events ?? []) {
      const k = evKey(ev)
      if (!map.has(k)) map.set(k, first ? Date.parse(ev.at) : t)
    }
    return (ev: ArmyEvent) => map.get(evKey(ev))
  }, [run.runId, run.events])
  // M9: msg / reply between two agents walk them into and out of the meeting room,
  // through the same single motion slot (rooms.ts roomTrips).
  // r2-office-fs: ask / answer walk the asker to the CEO room and back (ceo.ts ceoTrips).
  const more = useMemo<MoreTrips>(
    () => (ev) => [...roomTrips(ev, { agents: run.agents, messages: run.messages }), ...ceoTrips(ev, { agents: run.agents, approvals: run.approvals })],
    [run.agents, run.messages, run.approvals],
  )
  const trips = useMemo(() => scheduleTrips(run.events ?? [], run.agents ?? [], seenAt, more), [run.events, run.agents, seenAt, more])
  useEffect(() => {
    window.__officeTrips = trips.filter((t) => !t.dropped).map((t) => ({ id: t.id, kind: t.kind, agent: t.agent, start: t.start, end: t.end }))
  }, [trips])
  const now = useOfficeClock(trips, still)
  const raw = useMemo(() => officeFrame(run, now, { paused: still, seenAt, more }), [run, now, still, seenAt, more])
  // What waits for Rafiul, for the project filter in force: the door count, the lamp, the lit desk.
  const queue = useMemo(() => ceoQueue(runs ?? [run], projectFilter, run.runId), [runs, run, projectFilter])
  const lamp = useMemo<LampState>(
    () => ({ lamp: queue.risky ? 'red' : queue.count ? 'on' : 'off', open: queue.count, risky: queue.risky }),
    [queue.count, queue.risky],
  )
  const frame = useMemo(() => ({ ...raw, lamp }), [raw, lamp])
  const badge = ceoBadge(queue.count)
  const openDrawer = (t: DrawerTarget | null) => {
    const target = t ?? { tab: 'approvals' as const, itemId: null }
    if (onOpenDrawer) onOpenDrawer(target)
    else window.location.assign(target.tab === 'reports' ? '/reports' : target.tab === 'orders' ? '/orders' : '/approvals')
  }
  // The CEO room is a room like the others: a click takes the camera there too (r3-camera),
  // and opens the drawer on what waits, as run 2 left it.
  const openCeo = () => { rig.current?.goRoom('ceo'); openDrawer(queue.target) }
  const openWaiter = (id: string) => openDrawer(ceoItemFor(run, id) ?? queue.target)

  // ---- the camera (r3-camera)
  const rig = useRef<CameraRig | null>(null)
  const [where, setWhere] = useState<CameraWhere>('home')
  const whereRef = useRef(where)
  whereRef.current = where
  const goHome = useCallback(() => { rig.current?.goHome() }, [])

  // ---- full screen
  const rootRef = useRef<HTMLElement>(null)
  const [fs, setFs] = useState<FsMode>('off')
  const fsRef = useRef(fs)
  fsRef.current = fs
  const drawerRef = useRef(drawerOpen)
  drawerRef.current = drawerOpen
  const closeRef = useRef(onCloseDrawer)
  closeRef.current = onCloseDrawer
  const leavingRef = useRef(false)
  const enterFs = useCallback(async () => {
    const el = rootRef.current
    if (!el) return
    try {
      if (typeof el.requestFullscreen !== 'function') throw new Error('no Fullscreen API')
      await el.requestFullscreen()
      setFs('native')
      // Where the browser allows it, keep Escape for the page, so the drawer closes first.
      try { await (navigator as Navigator & KeyboardLock).keyboard?.lock?.(['Escape']) } catch { /* not offered */ }
    } catch {
      setFs('layer')
    }
  }, [])
  const leaveFs = useCallback(() => {
    if (document.fullscreenElement) {
      leavingRef.current = true
      try { (navigator as Navigator & KeyboardLock).keyboard?.unlock?.() } catch { /* not offered */ }
      document.exitFullscreen().catch(() => { leavingRef.current = false })
    }
    setFs('off')
  }, [])
  useEffect(() => {
    const onChange = () => {
      if (document.fullscreenElement) return
      if (leavingRef.current) { leavingRef.current = false; return }
      const next = nativeExitStep({ mode: fsRef.current, drawerOpen: drawerRef.current, cameraHome: whereRef.current === 'home' })
      if (next.closeDrawer) closeRef.current?.()
      if (next.cameraHome) rig.current?.goHome()
      setFs(next.mode)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const act = escapeStep({ mode: fsRef.current, drawerOpen: drawerRef.current, handled: e.defaultPrevented, cameraHome: whereRef.current === 'home' })
        if (act === 'close-drawer') { e.preventDefault(); closeRef.current?.() }
        else if (act === 'camera-home') { e.preventDefault(); rig.current?.goHome() }
        else if (act === 'leave') { e.preventDefault(); leaveFs() }
        return
      }
      if (drawerRef.current) return
      const t = e.target as HTMLElement | null
      if (isFullscreenKey({ key: e.key, tag: t?.tagName ?? '', editable: !!t?.isContentEditable, mod: e.metaKey || e.ctrlKey || e.altKey })) {
        e.preventDefault()
        if (fsRef.current === 'off') void enterFs()
        else leaveFs()
      }
    }
    // The shell's own Full screen button (FullscreenButton.tsx) asks through an event.
    const onAsk = (e: Event) => { e.preventDefault(); if (fsRef.current === 'off') void enterFs() }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    window.addEventListener(OFFICE_FS_EVENT, onAsk)
    if (takePendingFullscreen()) void enterFs()
    return () => {
      window.removeEventListener(OFFICE_FS_EVENT, onAsk)
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('keydown', onKey)
      if (document.fullscreenElement && document.fullscreenElement === rootRef.current) document.exitFullscreen().catch(() => {})
    }
  }, [enterFs, leaveFs])
  const meeting = useMemo(() => meetingMembers(run), [run])
  // qa-r3 LF12: rooms follow where each person is now (the frame), not only the state file
  const unstarted = useMemo(() => new Set((run.agents ?? []).filter((a) => notStarted(run, a)).map((a) => a.id)), [run])
  // Somebody nobody has started sits at their desk as before, but no room calls them free. Only
  // the word for their state gives way: "left for the day" and "in the meeting" stay.
  const rooms = useMemo(() => (floor ? roomViews(floor, run, company, POSE_WORD, frame.agents).map((r) => ({
    ...r, occupants: r.occupants.map((o) => (unstarted.has(o.id) && o.word === POSE_WORD.seated ? { ...o, word: NOT_STARTED } : o)),
  })) : []), [floor, run, company, frame.agents, unstarted])

  const slot = useMotionSlot([run], still || !!frame.active)
  const flash = slot.active && slot.active.startsWith(`${run.runId}:`) ? slot.active.slice(run.runId.length + 1) : null

  const pending = useMemo(() => reportsPerHead(run), [run])
  const colours = useBrandColours()

  const stageRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Before the scene's first frame there is no live camera: project through the whole-floor
  // view it starts at. After that, relayout() uses the live camera, every frame.
  const project = useMemo(
    () => (floor && box ? orthoProjector(fitIso(floor.size.w, floor.size.d, box.w, box.h), box.w, box.h) : null),
    [floor, box],
  )
  // Narrow screens: the floor is too small for 14 bubbles, so only the walker's bubble,
  // the lamp and the clock are drawn on it; the list below carries every state word.
  const compact = !!box && box.w < 640
  const allAnchors = useMemo(
    () => (floor ? withRulingWords(labelAnchors(floor, frame, meeting, unstarted), frame.agents, (id) => run.agents.find((a) => a.id === id)?.name || id) : []),
    [floor, frame, meeting, run.agents, unstarted],
  )
  // Whose bubble shows is his choice (BubblePicker). A bubble left out is not rendered at
  // all, so relayout() never gives it room; the person stays an obstacle through allAnchors.
  const [shown, setShown] = useBubblesShown()
  const anchors = useMemo(
    () => bubblesFor(shown, allAnchors.filter((l) => !compact || l.kind !== 'desk'), frame.agents),
    [allAnchors, compact, shown, frame.agents],
  )
  // Where the people are, as world boxes: no label may cover one (labels.ts obstacles).
  // Taken from the same anchors the bubbles use, so a person and their bubble agree.
  const bodies = useMemo(() => allAnchors.filter((a) => a.pose !== 'away' && a.y >= 1.3).map((a) => ({
    // the body, up to the top of the head: the bubble anchor is ~0.3 above it (People.tsx
    // labelAnchors), so a person's own bubble is never pushed off by their own body
    key: a.key, x0: a.x - 0.22, x1: a.x + 0.22, z0: a.z - 0.22, z1: a.z + 0.22, y0: 0.25, y1: a.y - 0.32,
  })), [allAnchors])
  const bodiesRef = useRef(bodies)
  bodiesRef.current = bodies
  const chamber = floor?.zones.find((z) => z.id === 'chamber')
  const ceoZone = floor?.zones.find((z) => z.id === 'ceo')
  const chamberX = chamber ? (chamber.rect.x0 + chamber.rect.x1) / 2 : 0
  const waitersHere = frame.waiting.filter((id) => floor?.desks.some((d) => d.agentId === id) && frame.agents[id]?.at === 'ceo')

  // Every label inside the stage, no two overlapping, none over a person (lib/office/labels.ts).
  // Each label carries its world anchor and mode as data; relayout() projects the anchor
  // through the live camera (or the starting view), measures the real boxes and places them.
  // Runs before paint on a React render, and on every frame the scene draws.
  const live = useRef<LiveCamera | null>(null)
  const projectRef = useRef(project)
  projectRef.current = project
  const boxRef = useRef(box)
  boxRef.current = box
  const relayout = useCallback(() => {
    const stage = stageRef.current
    const lc = live.current
    const sz = lc ? { w: lc.width, h: lc.height } : boxRef.current
    const proj = lc ? orthoProjector({ position: lc.position, target: lc.target, zoom: lc.zoom }, lc.width, lc.height) : projectRef.current
    if (!stage || !sz || !proj) return
    const W = sz.w, H = sz.h
    window.__officeBodies = bodiesRef.current
    const sr = stage.getBoundingClientRect()
    // people, then the controls over the stage (Back, the full-screen bar, the drawer button, the names control)
    const obstacles = bodiesRef.current.map((b) => {
      let l = Infinity, t = Infinity, r = -Infinity, btm = -Infinity
      for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [b.z0, b.z1]) {
        const p = proj(x, y, z)
        l = Math.min(l, p.left); r = Math.max(r, p.left); t = Math.min(t, p.top); btm = Math.max(btm, p.top)
      }
      return { l, t, r, b: btm }
    })
    for (const el of Array.from(stage.ownerDocument.querySelectorAll<HTMLElement>('.ofc-camback, .ofc-fsbar, .drw-open, .ofc-names'))) {
      const q = el.getBoundingClientRect()
      if (q.width && q.height) obstacles.push({ l: q.left - sr.left - 4, t: q.top - sr.top - 4, r: q.right - sr.left + 4, b: q.bottom - sr.top + 4 })
    }
    const els = Array.from(stage.querySelectorAll<HTMLElement>('[data-lkey]'))
    const boxes = els.map((el, i) => {
      const at = proj(Number(el.dataset.wx), Number(el.dataset.wy), Number(el.dataset.wz))
      el.dataset.ax = at.left.toFixed(2)
      el.dataset.ay = at.top.toFixed(2)
      return {
        key: el.dataset.lkey ?? String(i), x: at.left, y: at.top,
        w: el.offsetWidth, h: el.offsetHeight, mode: (el.dataset.mode ?? 'above') as LabelMode, priority: Number(el.dataset.prio ?? 10), cull: true,
      }
    })
    const placed = placeLabels(boxes, W, H, undefined, obstacles)
    els.forEach((el, i) => {
      const p = placed[boxes[i].key]
      el.style.transform = `translate(${Math.round(p.left)}px, ${Math.round(p.top)}px)`
      el.style.visibility = p.hidden ? 'hidden' : ''
      el.dataset.hidden = p.hidden ? 'true' : 'false'
    })
    // the real buttons over the CEO room and the agents waiting in it follow the camera too
    for (const el of Array.from(stage.querySelectorAll<HTMLElement>('[data-wbox]'))) {
      const [x0, y0, z0, x1, y1, z1] = (el.dataset.wbox ?? '').split(',').map(Number)
      let l = Infinity, t = Infinity, r = -Infinity, btm = -Infinity
      for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
        const p = proj(x, y, z)
        l = Math.min(l, p.left); r = Math.max(r, p.left); t = Math.min(t, p.top); btm = Math.max(btm, p.top)
      }
      const min = Number(el.dataset.wmin ?? 0)
      el.style.left = `${Math.round(l)}px`; el.style.top = `${Math.round(t)}px`
      el.style.width = `${Math.round(Math.max(min, r - l))}px`; el.style.height = `${Math.round(Math.max(min, btm - t))}px`
    }
  }, [])
  useLayoutEffect(() => { relayout() })
  const onCamera = useCallback((lc: LiveCamera) => { live.current = lc; relayout() }, [relayout])

  const [open, setOpen] = useState<string | null>(null)
  const openAgent = (id: string) => (onOpenAgent ? onOpenAgent(id) : setOpen(id))
  const openRow = open ? run.agents.find((a) => a.id === open) : null

  const onFloor = new Set(floor?.desks.map((d) => d.agentId) ?? [])
  const people = (run.agents ?? []).filter((a) => onFloor.has(a.id))

  return (
    <section
      ref={rootRef}
      className="ofc"
      aria-label="Office view"
      data-paused={still ? 'true' : 'false'}
      data-pause-control={ownButton ? 'own' : 'shell'}
      data-fullscreen={fs}
      data-ceo-count={queue.count}
      data-camera={where}
    >
      <header className="ofc-bar">
        <div className="ofc-floors" role="group" aria-label="Floor">
          {floors.map((f) => (
            <button
              key={f.id}
              type="button"
              className="ofc-floor"
              aria-pressed={f.id === floor?.id}
              onClick={() => setFloorId(f.id)}
            >
              <span>{f.id.startsWith('run:') ? 'Whole run' : `Floor ${f.number} · ${f.label}`}</span>
              <span className="ofc-count" aria-label={`${f.headcount} people`}>{f.headcount}</span>
            </button>
          ))}
        </div>
        <div className="ofc-bar-right">
          <span className="ofc-lampword" data-lamp={frame.lamp.lamp}>
            {queue.count === 0 ? 'Nothing waiting for you' : `${queue.count} waiting for you${queue.risky ? `, ${queue.risky} risky` : ''}`}
          </span>
          {fullscreenButton ? <OfficeFullscreenButton /> : null}
          {ownButton ? (
            <button type="button" className="ofc-pause" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
              {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
              {paused ? 'Motion paused' : 'Pause motion'}
            </button>
          ) : null}
        </div>
      </header>
      <LateAnswers runs={runs ?? [run]} />

      <div className="ofc-body">
        <div className="ofc-floorside">
        <div
          className="ofc-stage"
          ref={stageRef}
          role="img"
          aria-label={`Office floor: ${floor?.headcount ?? 0} desks. ${people.map((a) => `${a.name} ${stateWord(frame.agents[a.id], unstarted.has(a.id))}`).join(', ')}.`}
        >
          {floor && colours ? (
            <OfficeCanvas floor={floor} frame={frame} colours={colours} pending={pending} onOpen={openAgent} meeting={meeting}
              ceoLit={queue.count > 0} onOpenCeo={openCeo} onOpenWaiter={openWaiter}
              rig={rig} onCamera={onCamera} onWhere={setWhere} reduced={reduced} />
          ) : null}
          {project && colours ? (
            <div className="ofc-labels" aria-hidden>
              {anchors.map((l) => {
                return (
                  <div
                    key={l.key}
                    className={`ofc-bubble ofc-${l.pose}${flash === l.agentId && l.kind === 'desk' ? ' ofc-flash' : ''}`}
                    data-lkey={l.key} data-wx={l.x} data-wy={l.y} data-wz={l.z} data-mode="above" data-prio={l.kind === 'walker' ? 20 : 10}
                    data-agent={l.agentId}
                    data-kind={l.kind}
                    title={l.title}
                  >
                    <span className="ofc-bubble-name">{l.name}</span>
                    <span className="ofc-bubble-word">{l.word}</span>
                  </div>
                )
              })}
              {chamber ? (() => {
                const cx = (chamber.rect.x0 + chamber.rect.x1) / 2
                const { lamp, risky } = frame.lamp
                const c = frame.clock
                return (
                  <>
                    {/* The count on the CEO room door. Zero: a quiet room, no count at all. */}
                    {badge ? (
                      <div className={`ofc-lamp ofc-lamp-${lamp}`} data-lamp={lamp} data-ceo-badge={badge} data-lkey="lamp" data-wx={cx} data-wy={2.78} data-wz={0.12} data-mode="above" data-prio={0}>
                        <span className="ofc-lamp-n">{badge}</span> waiting for you{risky ? `, ${risky} risky` : ''}
                      </div>
                    ) : null}
                    <time className="ofc-clock" data-clock dateTime={c?.iso} data-lkey="clock" data-wx={clockX(chamber.rect.x1) + 0.42} data-wy={CLOCK_Y} data-wz={0.05} data-mode="right" data-prio={1}>
                      {c ? [c.h, c.m, c.s].map((n) => String(n).padStart(2, '0')).join(':') : '--:--:--'}
                    </time>
                  </>
                )
              })() : null}
            </div>
          ) : null}
          {project ? (
            // Room labels: one line, a real button each (keyboard reachable). Focus or hover
            // shows the detail; a press takes the camera to the room.
            <div className="ofc-roomchips" role="group" aria-label="Rooms: go to a room">
              {ceoZone ? (
                <RoomChip id="ceo" label={CAMERA_ROOM_LABEL.ceo} count={waitersHere.length}
                  detail={[queue.count ? `${queue.count} waiting for you` : 'Nothing waiting for you', waitersHere.length ? `In it: ${waitersHere.map((id) => run.agents.find((a) => a.id === id)?.name ?? id).join(', ')}` : null]}
                  at={[ceoZone.rect.x0 + 0.1, 0, ceoZone.rect.z1 + 0.05]} mode="below" current={where === 'ceo'}
                  onGo={() => rig.current?.goRoom('ceo')} />
              ) : null}
              {rooms.map((r) => {
                if (!r.rect) return null
                // Rooms on the back strip carry their chip above the back wall, clear of the
                // floor; rooms out on the floor carry it at the front corner (the room's edge).
                const back = r.rect.z0 < 1
                const here = r.occupants.filter((o) => o.present)
                const names = here.map((o) => o.name)
                const who = names.length ? `In it: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` +${names.length - 4}` : ''}` : r.empty
                return (
                  <RoomChip key={r.id} id={r.id as CameraRoomId} label={r.label} count={here.length} detail={[r.department, who, r.note]}
                    at={back ? [r.rect.x0 + 0.3, 2.7, 0.1] : [r.rect.x0 + 0.1, 0, r.rect.z1 + 0.05]} mode={back ? 'above-left' : 'below'}
                    current={where === r.id} onGo={() => rig.current?.goRoom(r.id as CameraRoomId)} />
                )
              })}
            </div>
          ) : null}
          {where !== 'home' ? (
            <button type="button" className="ofc-camback" onClick={goHome} aria-keyshortcuts="Escape" title="Back to the whole floor (Escape)" data-camera-back>
              <ArrowLeft size={14} aria-hidden />
              Whole floor
            </button>
          ) : null}
          {project && ceoZone ? (() => {
            // Real buttons over the CEO room and over each agent waiting in it, so a click
            // (or Enter) opens the drawer on the item. The scene's meshes take clicks too.
            // Positioned by relayout() from data-wbox (a world box), so they follow the camera.
            const zr = ceoZone.rect
            return (
              <div className="ofc-hits">
                <button
                  type="button"
                  className="ofc-hit ofc-hit-room"
                  data-ceo-room
                  data-wbox={`${zr.x0},0,${zr.z0},${zr.x1},2.4,${zr.z1}`}
                  aria-label={queue.count ? `CEO room: ${queue.count} waiting for you. Open it.` : 'CEO room: nothing waiting. Open approvals.'}
                  onClick={openCeo}
                />
                {waitersHere.map((id, k) => {
                  const spot = ceoSpot(chamberX, k)
                  const name = run.agents.find((a) => a.id === id)?.name ?? id
                  return (
                    <button
                      key={id}
                      type="button"
                      className="ofc-hit ofc-hit-waiter"
                      data-ceo-waiter={id}
                      data-wbox={`${spot.x - 0.3},0,${spot.z - 0.3},${spot.x + 0.3},2.0,${spot.z + 0.3}`} data-wmin={24}
                      aria-label={`${name} is waiting for you. Open the ask.`}
                      onClick={() => openWaiter(id)}
                    />
                  )
                })}
              </div>
            )
          })() : null}
          {fs !== 'off' ? (
            <div className="ofc-fsbar">
              <button type="button" className="ofc-fsbtn" aria-pressed={still} onClick={() => setPaused((p) => !p)} disabled={reduced}
                title={reduced ? 'Your system asks for reduced motion: walks are off' : undefined}>
                {still ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
                {still ? 'Motion paused' : 'Pause motion'}
              </button>
              <button type="button" className="ofc-fsbtn" data-office-exit onClick={leaveFs} title="Leave full screen (Escape)" aria-keyshortcuts="Escape">
                <Minimize2 size={14} aria-hidden />
                Leave full screen
              </button>
            </div>
          ) : null}
        </div>
        <BubblePicker shown={shown} onChoose={setShown} />
        </div>

        <aside className="ofc-side">
          <h2 className="ofc-h">On this floor</h2>
          <ul className="ofc-people">
            {people.map((a) => {
              const f = frame.agents[a.id]
              const reason = notStartedReason(run, a)
              return (
                <li key={a.id}>
                  <button type="button" className="ofc-person" onClick={() => openAgent(a.id)} title={`${a.name} · ${run.project}`}>
                    <span className="ofc-person-name">{a.name}</span>
                    <span className={`ofc-state ofc-state-${f?.pose ?? 'seated'}`}>
                      {f?.at === 'walking' ? walkWord(f.trip?.kind) : f?.at === 'ceo' ? 'waiting for you in the CEO room' : f?.at === 'meeting' ? 'in the meeting room' : f?.at === 'head' ? `at the head's desk with ${f.reportsWith.length > 1 ? 'reports' : 'a report'}` : stateWord(f, unstarted.has(a.id))}
                    </span>
                    {reason ? <span className="ofc-person-why">Reason given: {clipReason(reason)}</span> : null}
                    <span className="ofc-person-task">{a.task || a.title}</span>
                  </button>
                  <div className="ofc-person-reports"><WaitingReports run={run} agent={a} /></div>
                </li>
              )
            })}
          </ul>
          <h2 className="ofc-h">Rooms</h2>
          <RoomList rooms={rooms} />
          <h2 className="ofc-h">What moved, and why</h2>
          <Feed events={run.events ?? []} trips={trips} agents={run.agents ?? []} limit={compact ? 12 : 30} />
        </aside>
      </div>

      {children}
      {!onOpenAgent ? (
        <AnimatePresence>
          {openRow ? (
            <AgentDetail key={openRow.id} run={run} agent={openRow} now={now} initialTab="Overview" onClose={() => setOpen(null)} />
          ) : null}
        </AnimatePresence>
      ) : null}
    </section>
  )
}

/** One clock: per second, or per frame while a walk plays. Never both, never another. */
function useOfficeClock(trips: Trip[], paused: boolean): number {
  const [now, setNow] = useState(0)
  const key = trips.map((t) => t.id).join('|')
  const tripsRef = useRef(trips)
  tripsRef.current = trips
  useEffect(() => {
    let alive = true
    let raf = 0
    let to: ReturnType<typeof setTimeout> | undefined
    const step = () => {
      if (!alive) return
      const t = Date.now()
      setNow(t)
      const list = tripsRef.current
      const walking = !paused && list.some((x) => !x.dropped && x.start <= t && t < x.end)
      if (walking && !document.hidden) { raf = requestAnimationFrame(step); return }
      let wait = 1000 - (t % 1000) + 5
      if (!paused) for (const x of list) if (!x.dropped && x.start > t) wait = Math.min(wait, x.start - t)
      to = setTimeout(step, Math.max(16, wait))
    }
    step()
    return () => { alive = false; cancelAnimationFrame(raf); if (to) clearTimeout(to) }
  }, [key, paused])
  return now
}

const SEEN = new Map<string, Map<string, number>>()

function evKey(ev: ArmyEvent): string {
  return `${ev.at}|${ev.kind}|${ev.agent ?? ''}|${(ev.msg ?? '').slice(0, 60)}`
}

const FEED_KINDS = new Set(['report', 'verdict', 'hire', 'ask', 'answer', 'status', 'msg', 'reply', 'meeting', 'meeting:close'])

function walkWord(kind: Trip['kind'] | undefined): string {
  switch (kind) {
    case 'up': return 'walking a report up'
    case 'back': return 'walking back to the desk'
    case 'carry': return 'carrying an order'
    case 'return': return 'order given, walking back'
    case 'meet': return 'walking to the meeting room'
    case 'leave': return 'walking back from the meeting'
    case 'to-ceo': return 'walking to the CEO room with an ask'
    case 'from-ceo': return 'answered, walking back'
    default: return 'coming in'
  }
}

/**
 * A room's label on the floor: one line, its name and a count when the count is not zero
 * ("Dev room 4", "Meeting room"). The department and the "Empty: ..." sentence appear on
 * hover and on focus. It is a button: a press takes the camera to the room.
 */
function RoomChip({ id, label, count, detail, at, mode, current, onGo }: {
  id: CameraRoomId
  label: string
  count: number
  detail: (string | null | undefined)[]
  at: [number, number, number]
  mode: 'below' | 'above-left'
  current: boolean
  onGo: () => void
}) {
  // the detail is a glance, not the message thread: each line capped (the side list has it all)
  const lines = detail.filter((x): x is string => !!x).map((x) => (x.length > 140 ? `${x.slice(0, 139).trimEnd()}…` : x))
  const tip = `ofc-room-tip-${id}`
  return (
    <button
      type="button"
      className="ofc-room"
      data-room={id}
      data-count={count}
      data-lkey={`room:${id}`} data-wx={at[0]} data-wy={at[1]} data-wz={at[2]} data-mode={mode} data-prio={2}
      aria-describedby={tip}
      aria-pressed={current}
      aria-label={`${label}${count ? `, ${count} ${count === 1 ? 'person' : 'people'}` : ''}. Go to the room.`}
      onClick={onGo}
    >
      <span className="ofc-room-name">{label}</span>
      {count ? <span className="ofc-room-n">{count}</span> : null}
      <span className="ofc-room-more" id={tip} role="tooltip">
        {lines.map((x, i) => <span key={i}>{x}</span>)}
      </span>
    </button>
  )
}

/** Every room in words, for every screen width. Names with their department under them (Agent Village). */
function RoomList({ rooms }: { rooms: RoomView[] }) {
  return (
    <ul className="ofc-rooms">
      {rooms.map((r) => (
        <li key={r.id} className="ofc-roomrow" data-room={r.id}>
          <div className="ofc-roomrow-head">
            <span className="ofc-room-name">{r.label}</span>
            <span className="ofc-room-dept">{r.department}</span>
          </div>
          {r.occupants.length ? (
            <ul className="ofc-roomrow-who">
              {r.occupants.map((o) => (
                <li key={o.id} data-present={o.present}>
                  <span className="ofc-roomrow-name">{o.name}</span>
                  <span className="ofc-roomrow-word">{o.word}</span>
                  <span className="ofc-roomrow-dept">{o.department}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ofc-room-empty">{r.empty}</p>
          )}
          {r.note ? <p className="ofc-roomrow-note">{r.note}</p> : null}
        </li>
      ))}
    </ul>
  )
}

function Feed({ events, trips, agents, limit }: { events: ArmyEvent[]; trips: Trip[]; agents: Agent[]; limit: number }) {
  const shown = events.filter((e) => FEED_KINDS.has(e.kind)).slice(-limit).reverse()
  if (shown.length === 0) return <p className="ofc-empty">Nothing has happened on this run yet. A report, a verdict or a hire will show here with what it drew.</p>
  const name = (id?: string | null) => agents.find((a) => a.id === id)?.name ?? id ?? 'someone'
  return (
    <ol className="ofc-feed">
      {shown.map((e, i) => {
        // r3-life: matched on the event itself, since an order's walker is its sender, not the event's agent
        const trip = trips.find((t) => t.cause.at === e.at && t.cause.kind === e.kind && t.cause.msg === e.msg)
        const drew = trip
          ? tripFeedWord(trip)
          : e.kind === 'status' ? 'changed the desk'
          : e.kind === 'ask' || e.kind === 'answer' ? 'set the chamber lamp'
          : e.kind === 'verdict' ? 'accepted, so nobody needs to walk'
          : null
        return (
          <li key={`${e.at}-${i}`} className={`ofc-ev ofc-ev-${e.level ?? 'info'}`}>
            <time dateTime={e.at}>{hms(e.at)}</time>
            <span className="ofc-ev-who">{name(e.agent)}</span>
            <span className="ofc-ev-kind">{e.kind}</span>
            <span className="ofc-ev-msg">{e.msg}</span>
            {drew ? <span className="ofc-ev-drew">{drew}</span> : null}
          </li>
        )
      })}
    </ol>
  )
}

function hms(iso: string): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return '--:--:--'
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':')
}
