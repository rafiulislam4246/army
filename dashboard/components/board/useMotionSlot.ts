'use client'

import { useEffect, useRef, useState } from 'react'
import type { Run } from '@/lib/types'

// One global animation slot (plan.md T3.6). Motion-onset capture only works when one
// thing moves, so when several agents change state at once they queue and play one
// at a time. Past 3 waiting, the queue is dropped and the screen repaints once with a
// count, rather than playing a long parade nobody can follow.
//
// Only the status pill animates, and only its colour/opacity: never position, size
// or connector geometry. Paused (the visible control, WCAG 2.2.2) or reduced motion:
// nothing animates, states still update instantly.

export const STATUS_MS = 120
export const SLOT_CAP_MS = 300
export const BATCH_PAST = 3

export interface MotionTraceEntry { key: string; start: number; end: number | null }

declare global {
  interface Window { __boardMotion?: MotionTraceEntry[] }
}

export interface MotionSlot {
  /** `${runId}:${agentId}` of the one card animating now, or null. */
  active: string | null
  /** How many changes were applied at once in the last batch repaint, or 0. */
  batched: number
}

export function useMotionSlot(runs: Run[], paused: boolean): MotionSlot {
  const prev = useRef<Map<string, string> | null>(null)
  const queue = useRef<string[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [batched, setBatched] = useState(0)
  const [tick, setTick] = useState(0)

  // Diff states against the previous frame and enqueue the cards that changed.
  useEffect(() => {
    const next = new Map<string, string>()
    for (const r of runs) for (const a of r.agents ?? []) next.set(`${r.runId}:${a.id}`, a.state)
    const before = prev.current
    prev.current = next
    if (!before) return // first frame: nothing "changed", it just arrived
    const changed: string[] = []
    for (const [k, s] of next) {
      const was = before.get(k)
      if (was !== undefined && was !== s) changed.push(k)
    }
    if (changed.length === 0) return
    if (paused) { queue.current = []; return }
    queue.current.push(...changed.filter((k) => !queue.current.includes(k)))
    if (queue.current.length > BATCH_PAST) {
      setBatched(queue.current.length)
      queue.current = []
      return
    }
    setTick((t) => t + 1)
  }, [runs, paused])

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const current = useRef<MotionTraceEntry | null>(null)

  useEffect(() => {
    if (!paused) return
    queue.current = []
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    if (current.current) { current.current.end = performance.now(); current.current = null }
    setActive(null)
  }, [paused])

  // Drain the queue through the single slot. The timer lives in a ref so a new
  // frame arriving mid-animation cannot cancel it and leave the slot stuck.
  useEffect(() => {
    if (active || paused || timer.current) return
    const key = queue.current.shift()
    if (!key) return
    const entry: MotionTraceEntry = { key, start: performance.now(), end: null }
    current.current = entry
    window.__boardMotion = [...(window.__boardMotion ?? []), entry].slice(-200)
    setActive(key)
    timer.current = setTimeout(() => {
      timer.current = null
      entry.end = performance.now()
      current.current = null
      setActive(null)
    }, SLOT_CAP_MS)
  }, [active, paused, tick])

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  useEffect(() => {
    if (!batched) return
    const t = setTimeout(() => setBatched(0), 4000)
    return () => clearTimeout(t)
  }, [batched])

  return { active, batched }
}
