'use client'

// The one Org chart (BRIEF.md run 3, Job 1). Cards and Chain are merged here and the
// Radial view is gone with its toggle: one section, one view, no tabs.
//
// Shape from Rafiul's ACME "Active Agents" reference, colour from Nexxorex light: a wide
// tree laid out by d3-hierarchy, root centred, dashed elbow connectors, and a card per
// person with a state pill (word and colour, never colour alone), the office figure,
// name, role, what they are on, the ETA line kept from Chain, and a tools row that is
// absent when there are no tools. Escalated cards carry a border in the warning colour.
//
// It opens fitted: the whole tree scaled so every person is on one screen, at any
// headcount and on any screen, a phone included. Scrolling is the failure, not the
// fallback. From there the zoom is Rafiul's: buttons, Ctrl or Cmd with the wheel, and the
// + - 0 keys (zoom.ts holds the rules, and the 11px floor).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Bot, FilePen, FilePlus2, FileText, Globe, Minus, Plus, Search, SquareTerminal, Wrench } from 'lucide-react'
import type { Agent, Run } from '@/lib/types'
import { isStaleAgent, minutesSilent, rankOf, timeLeft } from '@/lib/format'
import { clipReason, notStarted, notStartedReason, NOT_STARTED, unstartedWords } from '@/lib/started'
import { DeskAvatar } from '@/components/character'
import { layoutTree, type TreeGeometry } from './layout'
import { fitZ, keyAction, viewOf, wheelFactor, zoomBy, STEP, Z_MAX, Z_MIN, type CardMode } from './zoom'
import './chart.css'

const HUMAN_ID = '__human'
/** A first guess at a full card's height, used only until the real card has been measured. */
const CARD_H = 220
/** A first guess at a compact card's height. 32px avatar + name + state dot, stacked. */
export const COMPACT_CARD_H = 96
const FIG = 56
/** Compact mode uses a smaller avatar so the card can shrink to fit 13 at 1280. */
const COMPACT_FIG = 32
const FIG_STYLE = { boxSizing: 'content-box' } as const
const TOOLS_H = 32
// Full-card columns run 190-256px, so a card is 174-240px wide: the ACME card is fixed-width.
export const GEO = { minCol: 190, maxCol: 256, gapX: 16, gapY: 48 }
/** Compact-card columns. Avatar, name, a state dot. Click opens the full card in the panel.
 *  Tuned so a 13-person roster fits the chart box at 1280 at about its designed size. */
export const COMPACT_GEO = { minCol: 72, maxCol: 96, gapX: 6, gapY: 24 }

const TOOL_ICON: Record<string, LucideIcon> = {
  bash: SquareTerminal, read: FileText, edit: FilePen, write: FilePlus2,
  grep: Search, glob: Search, webfetch: Globe, websearch: Globe, agent: Bot,
}

type Tone = 'active' | 'ok' | 'wait' | 'escalate' | 'fail' | 'quiet'

export function pillOf(a: Agent, now: number, run: Pick<Run, 'handoffs'>): { word: string; tone: Tone } {
  if (notStarted(run, a)) return { word: NOT_STARTED, tone: 'quiet' }
  // Blocked outranks silence: an escalation must never read as merely quiet.
  if (a.state === 'blocked') return { word: 'Escalated', tone: 'escalate' }
  if (a.state === 'failed') return { word: 'Failed', tone: 'fail' }
  if (isStaleAgent(a, now)) return { word: `Silent ${Math.round(minutesSilent(a.lastBeat, now) ?? 0)}m`, tone: 'quiet' }
  switch (a.state) {
    case 'working': return { word: 'Active', tone: 'active' }
    case 'verifying': return { word: 'Verifying', tone: 'active' }
    case 'waiting': return { word: 'Waiting', tone: 'wait' }
    case 'done': return { word: 'Done', tone: 'quiet' }
    default: return { word: 'Idle', tone: 'quiet' }
  }
}

/** working / total in everyone below this person, as Chain counted it. */
function subtree(id: string, kids: Map<string, Agent[]>): { working: number; total: number } {
  let working = 0
  let total = 0
  const seen = new Set([id])
  const stack = [...(kids.get(id) ?? [])]
  while (stack.length) {
    const a = stack.pop()!
    if (seen.has(a.id)) continue
    seen.add(a.id)
    total++
    if (a.state === 'working' || a.state === 'verifying') working++
    stack.push(...(kids.get(a.id) ?? []))
  }
  return { working, total }
}

/**
 * The avatar: staff-avatar's office person at a desk with a laptop (r3-avatar), in the
 * pose of the agent's live state, as a still image. One figure design for the board and
 * the office. Rafiul's is a person behind the CEO desk, not a worker.
 */
function Figure({ agent, now, size = FIG, word }: { agent?: Agent; now: number; size?: number; word?: string }) {
  // content-box: the tile's 1px border sits outside the image, so the image is never
  // clipped by its own frame (no scrollHeight > clientHeight anywhere on a card).
  if (!agent) return <DeskAvatar agentId="rafiul" role="rafiul" name="Rafiul" size={size} className="ch-figure" style={FIG_STYLE} />
  return (
    <DeskAvatar
      agentId={agent.id} role={agent.role} state={agent.state} lastBeat={agent.lastBeat}
      name={agent.name} word={word} now={now} size={size} className="ch-figure" style={FIG_STYLE}
    />
  )
}

function Tools({ tools }: { tools: string[] }) {
  if (!tools.length) return null
  const shown = tools.slice(0, 6)
  return (
    <span className="ch-tools">
      {shown.map((t) => {
        const Icon = TOOL_ICON[t.toLowerCase()] ?? Wrench
        return (
          <span key={t} className="ch-tool" title={t} role="img" aria-label={t}>
            <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
          </span>
        )
      })}
      {tools.length > shown.length ? <span className="ch-tool-more">+{tools.length - shown.length}</span> : null}
    </span>
  )
}

interface CardProps {
  a: Agent
  run: Run
  now: number
  kids: Map<string, Agent[]>
  selected: boolean
  onOpen: (id: string) => void
  style?: React.CSSProperties
  compact?: boolean
}

function Card({ a, run, now, kids, selected, onOpen, style, compact }: CardProps) {
  const pill = pillOf(a, now, run)
  const word = notStarted(run, a) ? NOT_STARTED : undefined
  const reason = notStartedReason(run, a)
  const eta = timeLeft(a.etaAt, now)
  const sub = subtree(a.id, kids)
  const cls = ['ch-card', `is-${pill.tone}`, selected ? 'is-selected' : '', compact ? 'is-compact' : ''].filter(Boolean).join(' ')
  const title = compact ? `${a.name}, ${pill.word}.${reason ? ` Reason given: ${clipReason(reason)}` : ''} Click for details.` : undefined
  return (
    <button
      type="button"
      className={cls}
      style={style}
      onClick={() => onOpen(a.id)}
      data-node={a.id}
      data-testid="oc-card"
      data-agent={a.id}
      data-tone={pill.tone}
      data-mode={compact ? 'compact' : 'full'}
      aria-pressed={selected}
      title={title}
    >
      {compact ? (
        <>
          <span className={`ch-dot-only is-${pill.tone}`} role="img" aria-label={pill.word} title={pill.word} />
          <Figure agent={a} now={now} size={COMPACT_FIG} word={word} />
          <span className="ch-name">{a.name}</span>
        </>
      ) : (
        <>
          <span className="ch-top">
            <span className={`ch-pill is-${pill.tone}`}><span className="ch-dot" aria-hidden="true" />{pill.word}</span>
            {a.model ? <span className="ch-model">{a.model}</span> : null}
          </span>
          <span className="ch-head">
            <Figure agent={a} now={now} word={word} />
            <span className="ch-eta" data-testid="oc-eta">
              <span className={eta.late ? 'is-late' : undefined}>{eta.text === '—' ? 'no ETA' : eta.late ? eta.text : `ETA ${eta.text}`}</span>
              <span>{sub.total > 0 ? `${sub.working}/${sub.total} working` : `${a.counts?.done ?? 0} done`}</span>
            </span>
          </span>
          <span className="ch-name">{a.name}</span>
          <span className="ch-role">{a.title || a.role}</span>
          {reason ? <span className="ch-task">Reason given: {clipReason(reason)}</span> : null}
          <span className="ch-task">{a.task || a.note || 'Nothing in hand'}</span>
          <Tools tools={a.tools ?? []} />
        </>
      )}
    </button>
  )
}

function HumanCard({ openAsks, people, now, style, compact }: { openAsks: number; people: number; now: number; style?: React.CSSProperties; compact?: boolean }) {
  const cls = ['ch-card', 'ch-human', compact ? 'is-compact' : ''].filter(Boolean).join(' ')
  return (
    <div className={cls} style={style} data-node={HUMAN_ID} data-testid="oc-human" data-mode={compact ? 'compact' : 'full'} aria-label="Rafiul, CEO, the human">
      {compact ? (
        <>
          <span className="ch-dot-only is-human" aria-label="Rafiul, CEO, the human" title="Rafiul, CEO" />
          <Figure now={now} size={COMPACT_FIG} />
          <span className="ch-name">Rafiul</span>
        </>
      ) : (
        <>
          <span className="ch-top">
            <span className="ch-pill is-human"><span className="ch-dot" aria-hidden="true" />Human</span>
          </span>
          <span className="ch-head">
            <Figure now={now} />
            <span className="ch-eta">
              <span className={openAsks > 0 ? 'is-late' : undefined}>{openAsks} open {openAsks === 1 ? 'ask' : 'asks'}</span>
              <span>{people} {people === 1 ? 'person' : 'people'}</span>
            </span>
          </span>
          <span className="ch-name">Rafiul</span>
          <span className="ch-role">CEO</span>
          <span className="ch-task">Answers the approvals; the team reports up to him</span>
        </>
      )}
    </div>
  )
}

/** The box's inner size. Taken from its border box, so a scrollbar that appears while
 *  zoomed in does not change the layout under it. */
function useBoxSize(ref: React.RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      const width = Math.max(1, Math.floor(r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)))
      const height = Math.max(1, Math.floor(r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)))
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }))
    }
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el, { box: 'border-box' })
    return () => ro.disconnect()
  }, [ref])
  return size
}

/** True when a key press belongs to something else: a field, a picker, an open panel. */
function keyIsTaken(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || !!target.closest('input, textarea, select, [role="dialog"]')
}

type Heights = Record<string, number>

export default function OrgTree({ run, now, selected, onOpen }: { run: Run; now: number; selected: string | null; onOpen: (id: string) => void }) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const { width, height } = useBoxSize(boxRef)

  const { sorted, kids, roots } = useMemo(() => {
    const ids = new Set(run.agents.map((a) => a.id))
    const sorted = [...run.agents].sort((x, y) => rankOf(x) - rankOf(y) || x.name.localeCompare(y.name))
    const kids = new Map<string, Agent[]>()
    const roots: Agent[] = []
    for (const a of sorted) {
      if (a.reportsTo && ids.has(a.reportsTo) && a.reportsTo !== a.id) kids.set(a.reportsTo, [...(kids.get(a.reportsTo) ?? []), a])
      else roots.push(a)
    }
    return { sorted, kids, roots }
  }, [run.agents])

  const openAsks = (run.approvals ?? []).filter((x) => (x as { state?: string }).state === 'open').length

  // null is fit-to-screen, the default. A number is the zoom he chose, for this run only.
  const [picked, setPicked] = useState<{ runId: string; z: number } | null>(null)
  const chosen = picked && picked.runId === run.runId ? picked.z : null

  // Every card is as tall as its own text: nothing is clamped or cut. The layout starts
  // from a guess, then each rendered card reports its real height and the rows are laid
  // out again from those. Each card size keeps its own heights: whether the full cards fit
  // must never be judged by the compact ones. offsetHeight is not scaled by the zoom.
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const [heights, setHeights] = useState<Record<CardMode, Heights>>({ full: {}, compact: {} })

  const { fullGeo, compactGeo } = useMemo(() => {
    if (!width) return { fullGeo: null, compactGeo: null }
    const lay = (h: Heights, guess: (a: Agent) => number, rootGuess: number, geo: typeof GEO): TreeGeometry =>
      layoutTree(HUMAN_ID, h[HUMAN_ID] ?? rootGuess, sorted.map((a) => ({
        id: a.id,
        parentId: roots.includes(a) ? HUMAN_ID : a.reportsTo,
        height: h[a.id] ?? guess(a),
      })), { available: width, ...geo })
    return {
      fullGeo: lay(heights.full, (a) => CARD_H + ((a.tools ?? []).length ? TOOLS_H : 0), CARD_H, GEO),
      compactGeo: lay(heights.compact, () => COMPACT_CARD_H, COMPACT_CARD_H, COMPACT_GEO),
    }
  }, [width, sorted, roots, heights])

  const z = chosen ?? (fullGeo && compactGeo ? fitZ({ width, height }, fullGeo, compactGeo) : 1)
  const { mode, scale } = viewOf(z)
  const compact = mode === 'compact'
  const geo = compact ? compactGeo : fullGeo

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const read = () => {
      const next: Heights = {}
      let changed = false
      canvas.querySelectorAll<HTMLElement>('[data-node]').forEach((el) => {
        const id = el.dataset.node!
        next[id] = el.offsetHeight
        if (heights[mode][id] !== next[id]) changed = true
      })
      if (changed) setHeights((h) => ({ ...h, [mode]: next }))
    }
    read()
    const ro = new ResizeObserver(read)
    canvas.querySelectorAll('[data-node]').forEach((el) => ro.observe(el))
    return () => ro.disconnect()
  })

  // Zooming keeps one point still: the pointer for the wheel, the middle of the box for
  // buttons and keys. The point is kept as a share of the tree, so it survives the change
  // of card, and it is applied again for the moment the new cards take to be measured.
  const zRef = useRef(z)
  const anchor = useRef<{ fx: number; fy: number; px: number; py: number; at: number } | null>(null)
  const zoomTo = useCallback((next: number | null, point?: { x: number; y: number }) => {
    const box = boxRef.current?.getBoundingClientRect()
    const tree = canvasRef.current?.getBoundingClientRect()
    if (next !== null && box && tree && tree.width && tree.height) {
      const px = point ? point.x - box.left : box.width / 2
      const py = point ? point.y - box.top : box.height / 2
      anchor.current = {
        px, py, at: performance.now(),
        fx: Math.min(1, Math.max(0, (box.left + px - tree.left) / tree.width)),
        fy: Math.min(1, Math.max(0, (box.top + py - tree.top) / tree.height)),
      }
    } else anchor.current = null
    if (next !== null) zRef.current = next
    setPicked(next === null ? null : { runId: run.runId, z: next })
  }, [run.runId])
  const stepIn = useCallback(() => zoomTo(zoomBy(zRef.current, STEP)), [zoomTo])
  const stepOut = useCallback(() => zoomTo(zoomBy(zRef.current, 1 / STEP)), [zoomTo])
  const fit = useCallback(() => zoomTo(null), [zoomTo])

  useLayoutEffect(() => {
    zRef.current = z
    const a = anchor.current
    const box = boxRef.current
    const tree = canvasRef.current?.getBoundingClientRect()
    if (!a || !box || !tree || performance.now() - a.at > 250) return
    const b = box.getBoundingClientRect()
    box.scrollLeft += tree.left + a.fx * tree.width - (b.left + a.px)
    box.scrollTop += tree.top + a.fy * tree.height - (b.top + a.py)
  }, [z, geo])

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault() // or the browser zooms the whole page
      zoomTo(zoomBy(zRef.current, wheelFactor(e.deltaY, e.deltaMode)), { x: e.clientX, y: e.clientY })
    }
    const onKey = (e: KeyboardEvent) => {
      const act = keyAction(e)
      if (!act || e.defaultPrevented || keyIsTaken(e.target)) return
      e.preventDefault()
      if (act === 'in') stepIn()
      else if (act === 'out') stepOut()
      else fit()
    }
    box.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)
    return () => {
      box.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
    }
  }, [zoomTo, stepIn, stepOut, fit])

  const escalated = sorted.filter((a) => a.state === 'blocked').length
  const working = sorted.filter((a) => a.state === 'working' || a.state === 'verifying').length
  const unstarted = unstartedWords(run, sorted)

  return (
    <section className="ch" data-testid="org-chart" aria-label="Org chart">
      <div className="ch-bar">
        <p className="ch-summary">
          <span>{sorted.length} {sorted.length === 1 ? 'person' : 'people'}</span>
          <span aria-hidden="true">·</span>
          <span>{working} working</span>
          <span aria-hidden="true">·</span>
          <span className={escalated ? 'is-escalate' : undefined}>{escalated} escalated</span>
          {unstarted ? <><span aria-hidden="true">·</span><span>{unstarted}</span></> : null}
        </p>
        <div className="ch-zoom" role="group" aria-label="Zoom">
          <button type="button" onClick={stepOut} aria-disabled={z <= Z_MIN} aria-label="Zoom out" title="Zoom out (-)" data-testid="oc-zoom-out">
            <Minus size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <output className="ch-zoom-now" title="Ctrl or Cmd with the scroll wheel also zooms" data-testid="oc-zoom-now">{Math.max(1, Math.round(z * 100))}%</output>
          <button type="button" onClick={stepIn} aria-disabled={z >= Z_MAX} aria-label="Zoom in" title="Zoom in (+)" data-testid="oc-zoom-in">
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button type="button" className="ch-zoom-fit" onClick={fit} aria-pressed={chosen === null} title="Fit everyone on the screen (0)" data-testid="oc-zoom-fit">Fit</button>
        </div>
      </div>
      <div className="ch-box" ref={boxRef} data-testid="oc-box" data-mode={mode} data-view={chosen === null ? 'fit' : 'zoomed'}>
        {geo ? (
          <div className="ch-canvas" ref={canvasRef} style={{ width: geo.width * scale, height: geo.height * scale }}>
            <div
              className="ch-tree" data-testid="oc-tree" data-zoom={scale.toFixed(3)} data-mode={mode}
              style={{ width: geo.width, height: geo.height, transform: `scale(${scale})`, '--ch-scale': scale } as React.CSSProperties}
            >
              <svg className="ch-links" width={geo.width} height={geo.height} aria-hidden="true">
                {geo.links.map((l) => <path key={`${l.from}>${l.to}`} d={l.d} />)}
              </svg>
              {geo.nodes.map((n) => {
                const style = { left: n.x, top: n.y, width: n.w }
                if (n.id === HUMAN_ID) return <HumanCard key={n.id} openAsks={openAsks} people={sorted.length} now={now} style={style} compact={compact} />
                const a = sorted.find((x) => x.id === n.id)!
                return <Card key={n.id} a={a} run={run} now={now} kids={kids} selected={selected === a.id} onOpen={onOpen} style={style} compact={compact} />
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}
