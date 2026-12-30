'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, Pause, Play, X } from 'lucide-react'
import { openAsks, unreadableApprovals } from '@/lib/board'
import { GROUPS, sectionOf, type BadgeKind } from './sections'
import { flagsBadge } from './flagsState'
import { pickerLabel, runsState } from './runsState'
import { ShellProvider, useShell } from './ShellContext'

// The app shell (BRIEF.md "THE SHELL", settled by Rafiul 29 Dec): a left sidebar of
// grouped sections and one main area. Every section has its own URL, so a link is
// shareable and back works. Departments keeps /board/<dept>/<project> underneath.
//
// Wide: the sidebar is a sticky rail. Narrow (900px and under): a top bar with the
// section name and a Menu button that opens the same sidebar as a sheet.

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
        {runs.map((r) => (
          <option key={r.runId} value={r.runId}>{r.project || r.runId} · {r.phase}</option>
        ))}
      </select>
    </label>
  )
}

function Autopilot() {
  const { run } = useShell()
  const [busy, setBusy] = useState(false)
  const on = !!run?.control?.autopilot
  const set = async (next: boolean) => {
    if (!run) return
    setBusy(true)
    try {
      await fetch('/api/control', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: run.runId, autopilot: next }),
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <label className="switch side-autopilot" htmlFor="side-autopilot">
      <input id="side-autopilot" type="checkbox" checked={on} disabled={busy || !run} onChange={(e) => set(e.target.checked)} />
      <span className="track"><span className="knob" /></span>
      <span className="switch-text">
        <span className="switch-name">Autopilot {on ? 'on' : 'off'}</span>
        <span className="switch-hint">{on ? 'Only test, lint and typecheck reruns answer themselves' : 'Every question waits for you'}</span>
      </span>
    </label>
  )
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname() ?? '/'
  const current = sectionOf(pathname)
  const badges = useBadges()
  const { connected, motionPaused, toggleMotion } = useShell()

  return (
    <div className="side">
      <div className="side-head">
        <Link className="side-brand" href="/overview" onClick={onNavigate} aria-label="Army by Nexxorex, overview">
          <span className="side-brand-mark" aria-hidden="true" />
          <span className="side-brand-name">Army</span>
          <span className="side-brand-by">Nexxorex</span>
        </Link>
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
    <div className={`app ${open ? 'is-sheet-open' : ''}`}>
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
        <Sidebar onNavigate={() => setOpen(false)} />
      </aside>
      {open ? <div className="app-scrim" aria-hidden="true" onClick={() => setOpen(false)} /> : null}

      <main className="app-main" id="main">
        {current ? (
          <header className="app-head">
            <h1 className="app-title">{current.label}</h1>
            <p className="app-blurb">{current.blurb}</p>
          </header>
        ) : null}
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
