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
// On a phone the tree keeps its shape and scrolls sideways inside its own box (the page
// never does), opening with Rafiul's card centred. Cards keep their size; they never
// shrink to fit (design-system/army/MASTER.md section 7, Tree).

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Bot, FilePen, FilePlus2, FileText, Globe, Search, SquareTerminal, Wrench } from 'lucide-react'
import type { Agent, Run } from '@/lib/types'
import { isStaleAgent, minutesSilent, rankOf, timeLeft } from '@/lib/format'
import { DeskAvatar } from '@/components/character'
import { layoutTree, type TreeGeometry } from './layout'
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
/** Full mode: a tree a little wider than its box zooms down to this, then falls back to compact.
 *  0.92 keeps 12px UI text at 11px, the smallest MASTER.md section 7 allows. */
export const MIN_ZOOM = 0.92
/** Below this box width (phones) the tree never zooms and never switches: it scrolls at full size. */
export const ZOOM_FROM = 900
const TOOLS_H = 32
// Full-card columns run 190-256px, so a card is 174-240px wide: the ACME card is fixed-width.
export const GEO = { minCol: 190, maxCol: 256, gapX: 16, gapY: 48 }
/** Compact-card columns. Avatar, name, a state dot. Click opens the full card in the panel.
 *  Tuned so a 13-person roster fits the chart box at 1280 viewport (box ~944px): 11 * 85 = 935. */
export const COMPACT_GEO = { minCol: 72, maxCol: 96, gapX: 6, gapY: 24 }

const TOOL_ICON: Record<string, LucideIcon> = {
  bash: SquareTerminal, read: FileText, edit: FilePen, write: FilePlus2,
  grep: Search, glob: Search, webfetch: Globe, websearch: Globe, agent: Bot,
}

type Tone = 'active' | 'ok' | 'wait' | 'escalate' | 'fail' | 'quiet'

export function pillOf(a: Agent, now: number): { word: string; tone: Tone } {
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
function Figure({ agent, now, size = FIG }: { agent?: Agent; now: number; size?: number }) {
  // content-box: the tile's 1px border sits outside the image, so the image is never
  // clipped by its own frame (no scrollHeight > clientHeight anywhere on a card).
  if (!agent) return <DeskAvatar agentId="rafiul" role="rafiul" name="Rafiul" size={size} className="ch-figure" style={FIG_STYLE} />
  return (
    <DeskAvatar
      agentId={agent.id} role={agent.role} state={agent.state} lastBeat={agent.lastBeat}
      name={agent.name} now={now} size={size} className="ch-figure" style={FIG_STYLE}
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
  now: number
  kids: Map<string, Agent[]>
  selected: boolean
  onOpen: (id: string) => void
  style?: React.CSSProperties
  compact?: boolean
}

function Card({ a, now, kids, selected, onOpen, style, compact }: CardProps) {
  const pill = pillOf(a, now)
  const eta = timeLeft(a.etaAt, now)
  const sub = subtree(a.id, kids)
  const cls = ['ch-card', `is-${pill.tone}`, selected ? 'is-selected' : '', compact ? 'is-compact' : ''].filter(Boolean).join(' ')
  const title = compact ? `${a.name} — ${pill.word}. Click for details.` : undefined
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
          <span className={`ch-dot-only is-${pill.tone}`} aria-label={pill.word} title={pill.word} />
          <Figure agent={a} now={now} size={COMPACT_FIG} />
          <span className="ch-name">{a.name}</span>
        </>
      ) : (
        <>
          <span className="ch-top">
            <span className={`ch-pill is-${pill.tone}`}><span className="ch-dot" aria-hidden="true" />{pill.word}</span>
            {a.model ? <span className="ch-model">{a.model}</span> : null}
          </span>
          <span className="ch-head">
            <Figure agent={a} now={now} />
            <span className="ch-eta" data-testid="oc-eta">
              <span className={eta.late ? 'is-late' : undefined}>{eta.text === '—' ? 'no ETA' : eta.late ? eta.text : `ETA ${eta.text}`}</span>
              <span>{sub.total > 0 ? `${sub.working}/${sub.total} working` : `${a.counts?.done ?? 0} done`}</span>
            </span>
          </span>
          <span className="ch-name">{a.name}</span>
          <span className="ch-role">{a.title || a.role}</span>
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

function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    ro.observe(el)
    setW(Math.floor(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [ref])
  return w
}

export default function OrgTree({ run, now, selected, onOpen }: { run: Run; now: number; selected: string | null; onOpen: (id: string) => void }) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const width = useWidth(boxRef)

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

  // Every card is as tall as its own text: nothing is clamped or cut. The layout starts
  // from a guess, then each rendered card reports its real height and the rows are laid
  // out again from those. Heights are read in the card's own CSS pixels (offsetHeight is
  // not scaled by the canvas zoom), so the measure does not depend on the zoom.
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const [heights, setHeights] = useState<Record<string, number>>({})
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const read = () => {
      const next: Record<string, number> = {}
      let changed = false
      canvas.querySelectorAll<HTMLElement>('[data-node]').forEach((el) => {
        const id = el.dataset.node!
        const h = Math.ceil(el.offsetHeight)
        next[id] = h
        if (Math.abs((heights[id] ?? -1) - h) > 0.5) changed = true
      })
      if (changed) setHeights(next)
    }
    read()
    const ro = new ResizeObserver(read)
    canvas.querySelectorAll('[data-node]').forEach((el) => ro.observe(el))
    return () => ro.disconnect()
  })

  // Full-card layout first. The only shrink allowance is a modest zoom (MIN_ZOOM, 0.92),
  // because MASTER.md §7 holds the 11px text floor — you cannot zoom your way out of 13.
  const fullGeo: TreeGeometry | null = useMemo(() => {
    if (!width) return null
    const items = sorted.map((a) => ({
      id: a.id,
      parentId: roots.includes(a) ? HUMAN_ID : a.reportsTo,
      height: heights[a.id] ?? CARD_H + ((a.tools ?? []).length ? TOOLS_H : 0),
    }))
    return layoutTree(HUMAN_ID, heights[HUMAN_ID] ?? CARD_H, items, { available: width, ...GEO })
  }, [width, sorted, roots, heights])

  // If the full tree needs a zoom below MIN_ZOOM to fit, the answer is a second card,
  // not a smaller one (BRIEF.md Job 2): a compact card — avatar, name, one state pill —
  // laid out again and clicked open in the panel. A phone never switches: compact mode
  // is a desktop measurement, so the mobile scroll contract from run 3 is unchanged.
  const useCompact = !!fullGeo && width >= ZOOM_FROM && fullGeo.width > 0 && width / fullGeo.width < MIN_ZOOM
  const compactGeo: TreeGeometry | null = useMemo(() => {
    if (!width || !useCompact) return null
    const items = sorted.map((a) => ({
      id: a.id,
      parentId: roots.includes(a) ? HUMAN_ID : a.reportsTo,
      height: heights[a.id] ?? COMPACT_CARD_H,
    }))
    return layoutTree(HUMAN_ID, heights[HUMAN_ID] ?? COMPACT_CARD_H, items, { available: width, ...COMPACT_GEO })
  }, [width, sorted, roots, heights, useCompact])

  const geo: TreeGeometry | null = useCompact ? compactGeo : fullGeo

  // Full mode: zoom down to MIN_ZOOM. Compact: never zoom — a tree still too wide (the
  // 40-person case) scrolls inside its own box at full compact size, which is deliberate
  // and keeps every character at or above 11px. The page still never scrolls sideways.
  const zoom = !geo || width < ZOOM_FROM || useCompact ? 1 : Math.max(MIN_ZOOM, Math.min(1, width / geo.width))

  // When the tree is wider than its box (a phone), open on Rafiul's card, not on the
  // leftmost leaf. Once per run, so a person's own scrolling is not undone each tick.
  const centredFor = useRef('')
  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box || !geo || centredFor.current === run.runId) return
    centredFor.current = run.runId
    if (geo.width * zoom > box.clientWidth) box.scrollLeft = Math.max(0, geo.rootCentre * zoom - box.clientWidth / 2)
  }, [geo, zoom, run.runId])

  const escalated = sorted.filter((a) => a.state === 'blocked').length
  const working = sorted.filter((a) => a.state === 'working' || a.state === 'verifying').length

  return (
    <section className="ch" data-testid="org-chart" aria-label="Org chart">
      <p className="ch-summary">
        <span>{sorted.length} {sorted.length === 1 ? 'person' : 'people'}</span>
        <span aria-hidden="true">·</span>
        <span>{working} working</span>
        <span aria-hidden="true">·</span>
        <span className={escalated ? 'is-escalate' : undefined}>{escalated} escalated</span>
      </p>
      <div className="ch-box" ref={boxRef} data-testid="oc-box" data-mode={useCompact ? 'compact' : 'full'}>
        {geo ? (
          <div className="ch-canvas" ref={canvasRef} style={{ width: geo.width, height: geo.height, zoom }} data-testid="oc-tree" data-zoom={zoom.toFixed(3)} data-mode={useCompact ? 'compact' : 'full'}>
            <svg className="ch-links" width={geo.width} height={geo.height} aria-hidden="true">
              {geo.links.map((l) => <path key={`${l.from}>${l.to}`} d={l.d} />)}
            </svg>
            {geo.nodes.map((n) => {
              const style = { left: n.x, top: n.y, width: n.w }
              if (n.id === HUMAN_ID) return <HumanCard key={n.id} openAsks={openAsks} people={sorted.length} now={now} style={style} compact={useCompact} />
              const a = sorted.find((x) => x.id === n.id)!
              return <Card key={n.id} a={a} now={now} kids={kids} selected={selected === a.id} onOpen={onOpen} style={style} compact={useCompact} />
            })}
          </div>
        ) : null}
      </div>
    </section>
  )
}
