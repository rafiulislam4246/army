'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, PanelLeftClose, PanelLeftOpen, Pause, Play, X } from 'lucide-react'
import { openAsks, unreadableApprovals } from '@/lib/board'
import NotSaved from '@/components/NotSaved'
import { postWrite, type Posted } from '@/lib/postWrite'
import { GROUPS, sectionOf, type BadgeKind } from './sections'
import { flagsBadge } from './flagsState'
import { pickerLabel, runsState } from './runsState'
import { ShellProvider, useShell } from './ShellContext'
import { offerInstead } from './pickRun'
import { runEnded } from '@/lib/reports'
import './front.css'

// The app shell (BRIEF.md "THE SHELL", settled by Rafiul 29 Dec): a left sidebar of
// grouped sections and one main area. Every section has its own URL, so a link is
// shareable and back works. Departments keeps /board/<dept>/<project> underneath.
//
// Wide: the sidebar is a sticky rail. Narrow (900px and under): a top bar with the
// section name and a Menu button that opens the same sidebar as a sheet.
//
// Wide, the rail can also be hidden (Rafiul, 30 December). The choice is kept in this
// browser, so a reload opens the way he left it. The narrow sheet ignores it.

const NAV_KEY = 'army.shell.navHidden'

/** The hidden-rail choice, and focus handed to the button that undoes it. */
function useNavHidden() {
  const [hidden, setHidden] = useState(false)
  const hideRef = useRef<HTMLButtonElement>(null)
  const showRef = useRef<HTMLButtonElement>(null)
  const moveFocus = useRef(false)
  // Storage can be refused (private mode); then the toggle still works for this visit.
  useLayoutEffect(() => {
    try { setHidden(window.localStorage.getItem(NAV_KEY) === '1') } catch { /* stays shown */ }
  }, [])
  const setNavHidden = useCallback((next: boolean) => {
    moveFocus.current = true
    setHidden(next)
    try { window.localStorage.setItem(NAV_KEY, next ? '1' : '0') } catch { /* not remembered */ }
  }, [])
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    ;(hidden ? showRef : hideRef).current?.focus()
  }, [hidden])
  return { hidden, setNavHidden, hideRef, showRef }
}

function useBadges(): Record<BadgeKind, { value: string; label: string; tone?: 'count' | 'unknown' } | null> {
  const { snap, flags } = useShell()
  const asks = useMemo(() => openAsks(snap.runs), [snap.runs])
  const unreadable = useMemo(() => unreadableApprovals(snap.runs), [snap.runs])
  return {
    // Open approvals across every run, the same list the Approvals section shows.
    // An unreadable approvals file makes the number unknown, and it says so.
    approvals: unreadable.length
      ? { value: `${asks.length}+?`, label: `${asks.length} open, more unknown: an approvals file is unreadable` }
      : asks.length ? { value: String(asks.length), label: `${asks.length} waiting on you` } : null,
    // The supervisor's latest scan of the picked run; reading and unreadable are marked, not hidden.
    flags: flagsBadge(flags),
  }
}

function RunPicker() {
  const { snap, run, selectRun, lastUpdate, connected, feedFailedAt } = useShell()
  const runs = useMemo(
    () => [...snap.runs].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
    [snap.runs],
  )
  return (
    <label className="side-run">
      <span className="sr-only">Run in front</span>
      <select
        value={run?.runId ?? ''}
        onChange={(e) => selectRun(e.target.value)}
        disabled={!runs.length}
        data-testid="run-picker"
      >
        {!runs.length ? <option value="">{pickerLabel(runsState({ lastUpdate, connected, failedAt: feedFailedAt, count: runs.length }))}</option> : null}
        {run && !runs.some((r) => r.runId === run.runId) ? <option value={run.runId}>{run.project || run.runId} · could not be read just now</option> : null}
        {runs.map((r) => (
          <option key={r.runId} value={r.runId}>{r.project || r.runId} · {r.phase}</option>
        ))}
      </select>
    </label>
  )
}

/** The run in front has ended. It stays, because only he moves the page; a running one is offered. */
function EndedNotice() {
  const { snap, run, selectRun } = useShell()
  if (!run || !runEnded(run)) return null
  const next = offerInstead(snap.runs, run)
  return (
    <div className="front-ended" role="status" data-testid="front-ended">
      <span><strong>{run.project || run.runId}</strong> has ended. You are still looking at it.</span>
      {next ? <button type="button" className="btn btn-small" onClick={() => selectRun(next.runId)}>Show {next.project || next.runId} instead</button> : null}
    </div>
  )
}

/** The switch sits at the foot of a scrolling rail, so a new message under it can start out of sight. */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' })

function Autopilot() {
  const { run } = useShell()
  const [busy, setBusy] = useState(false)
  const on = !!run?.control?.autopilot
  // The switch always shows what the run's file says. A failure belongs to the run and
  // the position it happened in, so it goes away once either changes.
  const [failed, setFailed] = useState<{ posted: Posted; runId: string; on: boolean } | null>(null)
  const shown = failed && failed.runId === run?.runId && failed.on === on ? failed : null
  const set = async (next: boolean) => {
    if (!run) return
    setBusy(true)
    setFailed(null)
    const posted = await postWrite('/api/control', { runId: run.runId, autopilot: next })
    setFailed(posted === 'saved' ? null : { posted, runId: run.runId, on })
    setBusy(false)
  }
  return (
    <>
    <label className="switch side-autopilot" htmlFor="side-autopilot">
      <input id="side-autopilot" type="checkbox" checked={on} disabled={busy || !run} onChange={(e) => set(e.target.checked)} />
      <span className="track"><span className="knob" /></span>
      <span className="switch-text">
        <span className="switch-name">Autopilot {on ? 'on' : 'off'}</span>
        {run ? <span className="switch-hint front-name" data-testid="autopilot-run">for {run.project || run.runId}</span> : null}
        <span className="switch-hint">{on ? 'Only test, lint and typecheck reruns answer themselves' : 'Every question waits for you'}</span>
      </span>
    </label>
    {shown ? <div ref={intoView} className="ask-failed" role="alert"><NotSaved posted={shown.posted} kind="control" runId={shown.runId} still={`Autopilot is still ${on ? 'on' : 'off'}.`} /></div> : null}
    </>
  )
}

function Sidebar({ onNavigate, onHide, hideRef }: { onNavigate?: () => void; onHide: () => void; hideRef: RefObject<HTMLButtonElement | null> }) {
  const pathname = usePathname() ?? '/'
  const current = sectionOf(pathname)
  const badges = useBadges()
  const { connected, motionPaused, toggleMotion } = useShell()

  return (
    <div className="side">
      <div className="side-head">
        <div className="side-brand-row">
          <Link className="side-brand" href="/overview" onClick={onNavigate} aria-label="Army by Nexxorex, overview">
            <span className="side-brand-mark" aria-hidden="true" />
            <span className="side-brand-name">Army</span>
            <span className="side-brand-by">Nexxorex</span>
          </Link>
          <button ref={hideRef} type="button" className="nav-toggle" onClick={onHide} aria-label="Hide navigation" title="Hide navigation" aria-expanded={true} aria-controls="app-side" data-testid="nav-hide">
            <PanelLeftClose size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
        <RunPicker />
      </div>

      <nav className="side-nav" aria-label="Sections">
        {GROUPS.map((g) => (
          <div key={g.label} className="side-group">
            <p className="side-group-label" id={`side-g-${g.label}`}>{g.label}</p>
            <ul aria-labelledby={`side-g-${g.label}`}>
              {g.sections.map((s) => {
                const Icon = s.icon
                const badge = s.badge ? badges[s.badge] : null
                const active = current?.id === s.id
                return (
                  <li key={s.id}>
                    <Link
                      href={s.href}
                      className={`side-link ${active ? 'is-active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      data-testid={`nav-${s.id}`}
                      onClick={onNavigate}
                    >
                      <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                      <span className="side-link-label">{s.label}</span>
                      {s.tag ? <span className="side-tag mono">{s.tag}</span> : null}
                      {badge ? (
                        <span className={`side-badge mono ${badge.tone === 'unknown' ? 'is-unknown' : s.badge === 'flags' ? 'is-flag' : ''}`} data-testid={`badge-${s.id}`} data-state={badge.tone ?? 'count'}>
                          <span aria-hidden="true">{badge.value}</span>
                          <span className="sr-only">{badge.label}</span>
                        </span>
                      ) : null}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="side-foot">
        <Autopilot />
        <div className="side-foot-row">
          <button type="button" className="btn btn-small" aria-pressed={motionPaused} onClick={toggleMotion} data-testid="pause-motion">
            {motionPaused ? <Play size={14} strokeWidth={1.5} aria-hidden="true" /> : <Pause size={14} strokeWidth={1.5} aria-hidden="true" />}
            {motionPaused ? 'Motion paused' : 'Pause motion'}
          </button>
          <span className="side-live mono" role="status">{connected ? 'live' : 'reconnecting'}</span>
        </div>
      </div>
    </div>
  )
}

function ShellFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/'
  const current = sectionOf(pathname)
  const badges = useBadges()
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLButtonElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const { hidden, setNavHidden, hideRef, showRef } = useNavHidden()

  // The sheet closes on navigation and on Escape, and hands focus back to Menu.
  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => {
    if (!open) return
    sheetRef.current?.querySelector<HTMLElement>('a, select, button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); menuRef.current?.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const waiting = badges.approvals
  return (
    <div className={`app ${open ? 'is-sheet-open' : ''} ${hidden ? 'is-nav-hidden' : ''}`}>
      <header className="app-bar">
        <button
          ref={menuRef}
          type="button"
          className="app-bar-menu"
          aria-expanded={open}
          aria-controls="app-side"
          onClick={() => setOpen((o) => !o)}
          data-testid="menu"
        >
          {open ? <X size={18} strokeWidth={1.5} aria-hidden="true" /> : <Menu size={18} strokeWidth={1.5} aria-hidden="true" />}
          <span>{open ? 'Close' : 'Menu'}</span>
        </button>
        <span className="app-bar-title">{current?.label ?? 'Army'}</span>
        {waiting ? (
          <Link className="app-bar-waiting mono" href="/approvals" data-testid="bar-waiting">
            {waiting.value} waiting
          </Link>
        ) : null}
      </header>

      <aside id="app-side" ref={sheetRef} className="app-side" aria-label="Army navigation">
        <Sidebar onNavigate={() => setOpen(false)} onHide={() => setNavHidden(true)} hideRef={hideRef} />
      </aside>
      {open ? <div className="app-scrim" aria-hidden="true" onClick={() => setOpen(false)} /> : null}

      <main className="app-main" id="main">
        {hidden || current ? (
          <div className="app-top">
            {hidden ? (
              <button ref={showRef} type="button" className="nav-toggle nav-show" onClick={() => setNavHidden(false)} aria-label="Show navigation" title="Show navigation" aria-expanded={false} aria-controls="app-side" data-testid="nav-show">
                <PanelLeftOpen size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
            ) : null}
            {current ? (
              <header className="app-head">
                <h1 className="app-title">{current.label}</h1>
                <p className="app-blurb">{current.blurb}</p>
              </header>
            ) : null}
          </div>
        ) : null}
        <EndedNotice />
        <div className="app-body">{children}</div>
      </main>
    </div>
  )
}

export default function Shell({ children }: { children: ReactNode }) {
  return (
    <ShellProvider>
      <ShellFrame>{children}</ShellFrame>
    </ShellProvider>
  )
}
