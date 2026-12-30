'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { nxReveal } from '@/components/motion'
import type { Agent, Run } from '@/lib/types'
import { ROLE_ORDER, TIER_LABEL, timeLeft } from '@/lib/format'
import Unit from '@/components/Unit'

/** working / total beneath one leader, counting the whole subtree. */
function subtreeOf(agents: Agent[], rootId: string) {
  const kids = new Map<string, Agent[]>()
  for (const a of agents) {
    if (!a.reportsTo) continue
    const list = kids.get(a.reportsTo)
    if (list) list.push(a)
    else kids.set(a.reportsTo, [a])
  }
  let working = 0
  let total = 0
  let stalled = false
  const seen = new Set<string>([rootId])
  const stack = [...(kids.get(rootId) ?? [])]
  while (stack.length > 0) {
    const a = stack.pop()
    if (!a || seen.has(a.id)) continue
    seen.add(a.id)
    total += 1
    if (a.state === 'working' || a.state === 'verifying') working += 1
    if (a.state === 'waiting' || a.state === 'blocked') stalled = true
    stack.push(...(kids.get(a.id) ?? []))
  }
  return { working, total, stalled }
}


interface Line {
  id: string
  d: string
  active: boolean
}

export default function ChainOfCommand({
  run,
  now,
  selected,
  onSelect,
}: {
  run: Run | null
  now: number
  selected: string | null
  onSelect: (agentId: string) => void
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const nodeRefs = useRef<Map<string, HTMLElement>>(new Map())
  const lastKey = useRef('')
  const [lines, setLines] = useState<Line[]>([])
  const [box, setBox] = useState({ w: 0, h: 0 })

  const agents = run?.agents ?? []

  const measure = useCallback(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const base = wrap.getBoundingClientRect()

    const next: Line[] = []
    for (const agent of agents) {
      if (!agent.reportsTo) continue
      const childEl = nodeRefs.current.get(agent.id)
      const parentEl = nodeRefs.current.get(agent.reportsTo)
      if (!childEl || !parentEl) continue

      const c = childEl.getBoundingClientRect()
      const p = parentEl.getBoundingClientRect()
      const cx = c.left - base.left + c.width / 2
      const cy = c.top - base.top
      const px = p.left - base.left + p.width / 2
      const py = p.bottom - base.top

      const dy = Math.max(12, (cy - py) / 2)
      next.push({
        id: `${agent.reportsTo}->${agent.id}`,
        d: `M ${px} ${py} C ${px} ${py + dy}, ${cx} ${cy - dy}, ${cx} ${cy}`,
        active: agent.state === 'working' || agent.state === 'waiting',
      })
    }

    // Only re-render when the drawing actually changed.
    const key = `${Math.round(base.width)}x${Math.round(base.height)}|${next
      .map((l) => `${l.id}:${l.d}:${l.active ? 1 : 0}`)
      .join('|')}`
    if (key === lastKey.current) return
    lastKey.current = key
    setBox({ w: base.width, h: base.height })
    setLines(next)
  }, [agents])

  // Re-measure through a layout animation, not just at its end.
  const scheduleMeasure = useCallback(() => {
    const until = performance.now() + 520
    const step = () => {
      measure()
      if (performance.now() < until) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }, [measure])

  useLayoutEffect(() => { scheduleMeasure() }, [scheduleMeasure])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const ro = new ResizeObserver(() => measure())
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [measure])

  const tiers = ROLE_ORDER
    .map((role) => ({ role, people: agents.filter((a) => a.role === role) }))
    .filter((t) => t.people.length > 0)

  let index = 0

  return (
    <section className="panel panel-chart">
      <div className="panel-head">
        <h2>Chain of command</h2>
        <span className="panel-note mono">
          {agents.length === 0 ? '' : `${tiers.length} tiers · ${agents.length} people`}
        </span>
      </div>

      <div className="chain-wrap" ref={wrapRef}>
        {agents.length === 0 ? (
          <div className="chain-empty">Nobody hired yet. The plan decides the roles.</div>
        ) : (
          <>
            <svg
              className="chain-lines"
              viewBox={`0 0 ${Math.max(1, box.w)} ${Math.max(1, box.h)}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {lines.map((l) => (
                <path key={l.id} d={l.d} className={l.active ? 'is-active' : undefined} />
              ))}
            </svg>

            <div className="chain">
              {tiers.map((tier) => (
                <div className="tier" key={tier.role} aria-label={TIER_LABEL[tier.role]}>
                  {tier.people.map((agent) => (
                    <Node
                      key={agent.id}
                      agent={agent}
                      sub={subtreeOf(agents, agent.id)}
                      now={now}
                      order={index++}
                      selected={selected === agent.id}
                      onSelect={onSelect}
                      register={(el) => {
                        if (el) nodeRefs.current.set(agent.id, el)
                        else nodeRefs.current.delete(agent.id)
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  )
}

function Node({
  agent,
  sub,
  now,
  order,
  selected,
  onSelect,
  register,
}: {
  agent: Agent
  sub: { working: number; total: number; stalled: boolean }
  now: number
  order: number
  selected: boolean
  onSelect: (agentId: string) => void
  register: (el: HTMLElement | null) => void
}) {
  const left = timeLeft(agent.etaAt, now)
  const classes = [
    'node',
    agent.role === 'commander' ? 'is-commander' : '',
    agent.state === 'waiting' ? 'is-waiting' : '',
    selected ? 'is-selected' : '',
  ].filter(Boolean).join(' ')

  return (
    <motion.button
      type="button"
      layout
      ref={register}
      className={classes}
      onClick={() => onSelect(agent.id)}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={nxReveal}
    >
      <span className="node-top">
        <Unit role={agent.role} state={agent.state} size={20} />
        <span className="node-name">{agent.name}</span>
      </span>
      <span className="node-role">{agent.title || agent.role}</span>
      <span className="node-task">{agent.task || 'Waiting for an assignment'}</span>
      <span className="node-foot">
        <span className={left.late ? 'eta-late' : undefined}>{left.text}</span>
        {sub.total > 0 ? (
          <span className={sub.stalled ? 'node-count is-stalled' : 'node-count'}>
            {sub.working}/{sub.total} working
          </span>
        ) : (
          <span>{agent.counts?.done ?? 0} done</span>
        )}
      </span>
    </motion.button>
  )
}
