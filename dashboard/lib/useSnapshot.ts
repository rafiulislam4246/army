'use client'

import { useEffect, useRef, useState } from 'react'
import type { Snapshot } from './types'

const EMPTY: Snapshot = { runs: [], at: '' }

/** Past this with no frame, the feed is not live any more and must say so. */
export const STALE_AFTER_MS = 6000

export interface Feed {
  snap: Snapshot
  /** When the last frame actually arrived, as epoch ms; 0 before the first. */
  lastUpdate: number
  connected: boolean
}

/**
 * The live feed, with the option to hold the view still. While held the frames
 * keep arriving and are kept aside, so releasing shows the current state rather
 * than replaying.
 */
export function useSnapshot(held = false): Feed {
  const [snap, setSnap] = useState<Snapshot>(EMPTY)
  const [lastUpdate, setLastUpdate] = useState(0)
  const [connected, setConnected] = useState(false)
  const heldRef = useRef(held)
  const pending = useRef<Snapshot | null>(null)

  useEffect(() => {
    heldRef.current = held
    if (!held && pending.current) {
      setSnap(pending.current)
      pending.current = null
    }
  }, [held])

  useEffect(() => {
    let source: EventSource | null = null
    let poll: ReturnType<typeof setInterval> | null = null

    const apply = (data: Snapshot) => {
      setLastUpdate(Date.now())
      if (heldRef.current) pending.current = data
      else setSnap(data)
    }

    const startPolling = () => {
      if (poll) return
      poll = setInterval(() => {
        fetch('/api/state')
          .then((r) => r.json())
          .then(apply)
          .catch(() => undefined)
      }, 3000)
    }

    try {
      source = new EventSource('/api/stream')
      source.onopen = () => setConnected(true)
      source.onmessage = (e) => {
        try {
          apply(JSON.parse(e.data) as Snapshot)
          setConnected(true)
        } catch {
          // a partial frame; the next one carries the whole snapshot
        }
      }
      source.onerror = () => {
        setConnected(false)
        startPolling()
      }
    } catch {
      setConnected(false)
      startPolling()
    }

    return () => {
      source?.close()
      if (poll) clearInterval(poll)
    }
  }, [])

  return { snap, lastUpdate, connected }
}

/**
 * A ticking clock for the countdowns, which stops while the tab is hidden so a
 * wall left open overnight does not burn a core.
 */
export function useNow(intervalMs = 1000): number {
  // Starts at 0 so the server and the first client render agree; the real
  // clock arrives in the effect. Anything time-derived must treat 0 as unknown.
  const [now, setNow] = useState(0)

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null

    const start = () => {
      if (timer) return
      setNow(Date.now())
      timer = setInterval(() => setNow(Date.now()), intervalMs)
    }
    const stop = () => {
      if (!timer) return
      clearInterval(timer)
      timer = null
    }

    const onVisibility = () => (document.hidden ? stop() : start())
    if (!document.hidden) start()
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [intervalMs])

  return now
}

/** True while the tab is in front, so decoration can stand down behind it. */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const on = () => setVisible(!document.hidden)
    on()
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  return visible
}

/** Honours the operating system's reduced-motion setting. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}
