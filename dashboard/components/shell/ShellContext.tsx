'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Company, Run, Snapshot } from '@/lib/types'
import { useReducedMotion, useSnapshot } from '@/lib/useSnapshot'
import type { CompanyIndexed } from '@/components/drill/useBoardData'
import { usePathname, useSearchParams } from 'next/navigation'
import { frontRun, runIdFromPath } from './pickRun'
import { flagsFrom, type FlagsState } from './flagsState'

// One live feed for the whole shell. The board, the wall, the office and every
// drill-down page read the same snapshot from here, so moving between them never
// opens a second stream or shows a stale copy.

export interface ShellState {
  snap: Snapshot
  connected: boolean
  lastUpdate: number
  company: CompanyIndexed | null
  companyState: 'loading' | 'present' | 'missing'
  /** The run the picker has in front: the wall, activity and dispatch follow it. */
  run: Run | null
  selectRun: (runId: string) => void
  motionPaused: boolean
  toggleMotion: () => void
  setMotionPaused: (paused: boolean) => void
  /** When the feed counted as failed: 10 s with no first snapshot. null while waiting or once it answered. */
  feedFailedAt: number | null
  /** The supervisor's record for the picked run: loading, failed (with why), none (no scan), or ok (issue count). */
  flags: FlagsState
}

const Ctx = createContext<ShellState | null>(null)

const RUN_KEY = 'army.shell.run'
const PAUSE_KEY = 'army.board.motionPaused'

/** The run this tab was opened on or last had in front: the address first, then the tab's memory. */
function tabRunId(): string | null {
  return runIdFromPath(window.location.pathname) ?? new URLSearchParams(window.location.search).get('run') ?? window.sessionStorage.getItem(RUN_KEY)
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const { snap, connected, lastUpdate } = useSnapshot(false)
  const reduced = useReducedMotion()
  const [company, setCompany] = useState<CompanyIndexed | null>(null)
  const [companyState, setCompanyState] = useState<'loading' | 'present' | 'missing'>('loading')
  const [runId, setRunId] = useState<string | null>(null)
  const [motionPaused, setMotionPausedRaw] = useState(false)
  const [flags, setFlags] = useState<FlagsState>({ state: 'loading' })
  const [feedFailedAt, setFeedFailedAt] = useState<number | null>(null)
  // No first snapshot within 10 s: the picker says it could not read the runs,
  // rather than "no runs". The first frame clears it.
  useEffect(() => {
    if (lastUpdate) { setFeedFailedAt(null); return }
    const t = setTimeout(() => setFeedFailedAt(Date.now()), 10000)
    return () => clearTimeout(t)
  }, [lastUpdate])
  const search = useSearchParams()
  const pathname = usePathname() ?? '/'
  // A drill-down URL /board/<dept>/<runId> names its run; so does ?run=<id>.
  const runParam = runIdFromPath(pathname) ?? search.get('run')

  // ?run=<id> in any section, or a drill-down's run, puts that run in front, and stays for the tab.
  useEffect(() => {
    if (!runParam) return
    setRunId(runParam)
    window.sessionStorage.setItem(RUN_KEY, runParam)
  }, [runParam])

  useEffect(() => {
    const p = window.sessionStorage.getItem(PAUSE_KEY)
    if (p === '1') setMotionPausedRaw(true)
  }, [])
  // Reduced motion starts paused unless he chose otherwise in this tab.
  useEffect(() => {
    if (reduced && window.sessionStorage.getItem(PAUSE_KEY) === null) setMotionPausedRaw(true)
  }, [reduced])

  useEffect(() => {
    let alive = true
    const load = () =>
      fetch('/api/company')
        .then((r) => r.json())
        .then((d: { present: boolean; company: CompanyIndexed | null }) => {
          if (!alive) return
          setCompany(d.company)
          setCompanyState(d.present ? 'present' : 'missing')
        })
        .catch(() => alive && setCompanyState('missing'))
    load()
    const t = setInterval(load, 30000)
    return () => { alive = false; clearInterval(t) }
  }, [])

  // The run in front (pickRun.ts frontRun). Whatever is first shown becomes this tab's pick, so
  // a run that is updated later never takes its place under something he is typing.
  // tabRunId is read here, not kept in state by an effect: that state arrives after the first
  // snapshot is drawn, and the wrong run would be in front, and then stay there.
  const held = useRef<Run | null>(null)
  const run = useMemo(
    () => frontRun(snap.runs, runId ?? (snap.runs.length ? tabRunId() : null), held.current),
    [snap.runs, runId],
  )
  useEffect(() => {
    held.current = run
    if (!run || run.runId === runId) return
    setRunId(run.runId)
    window.sessionStorage.setItem(RUN_KEY, run.runId)
  }, [run, runId])

  const selectRun = useCallback((id: string) => {
    setRunId(id)
    window.sessionStorage.setItem(RUN_KEY, id)
    // An address that names a run names the one in front, so Staffing, which reads it there,
    // and a reload both stay on what he picked.
    const url = new URL(window.location.href)
    if (!url.searchParams.has('run')) return
    url.searchParams.set('run', id)
    window.history.replaceState(null, '', url)
  }, [])
  const toggleMotion = useCallback(() => {
    setMotionPausedRaw((p) => {
      window.sessionStorage.setItem(PAUSE_KEY, p ? '0' : '1')
      return !p
    })
  }, [])
  const setMotionPaused = useCallback((paused: boolean) => {
    window.sessionStorage.setItem(PAUSE_KEY, paused ? '1' : '0')
    setMotionPausedRaw(paused)
  }, [])

  // The Flags tile and badge: the supervisor's record for the picked run, re-read
  // every 30 s and whenever the picked run changes. Loading, a failed read and "no
  // scan exists" stay three different things (flagsState.ts).
  const pickedId = run?.runId ?? null
  useEffect(() => {
    setFlags({ state: 'loading' })
    if (!pickedId) return
    let alive = true
    const load = async () => {
      let next: FlagsState
      try {
        const r = await fetch(`/api/flags?run=${encodeURIComponent(pickedId)}`)
        let body = null
        try { body = await r.json() } catch { body = null }
        next = flagsFrom({ ok: r.ok && body !== null, status: r.status, error: r.ok && body === null ? 'the answer was not JSON' : null, body })
      } catch (e) {
        next = flagsFrom({ ok: false, status: 0, error: e instanceof Error && e.message ? `the request failed (${e.message})` : 'the request failed', body: null })
      }
      if (alive) setFlags(next)
    }
    load()
    const t = setInterval(load, 30000)
    return () => { alive = false; clearInterval(t) }
  }, [pickedId])

  const value = useMemo<ShellState>(() => ({
    snap, connected, lastUpdate, company, companyState, run, selectRun, motionPaused, toggleMotion, setMotionPaused, flags, feedFailedAt,
  }), [snap, connected, lastUpdate, company, companyState, run, selectRun, motionPaused, toggleMotion, setMotionPaused, flags, feedFailedAt])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useShell(): ShellState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useShell outside ShellProvider')
  return v
}

export type { Company }
