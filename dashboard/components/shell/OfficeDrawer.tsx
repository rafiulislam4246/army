'use client'

import { useEffect, useId, useMemo, useRef, type RefObject } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { Chamber, ChamberBoundary, acceptedReports } from '@/components/board/Chamber'
import ReportsSection from '@/components/sections/reports/ReportsSection'
import { openAsks } from '@/lib/board'
import { useNow, useReducedMotion } from '@/lib/useSnapshot'
import type { Run } from '@/lib/types'
import LateAnswers from '@/components/LateAnswers'
import Conversation from './Conversation'
import OrderBox from './OrderBox'
import { useShell } from './ShellContext'
import { useRunById } from './useRunById'
import { DRAWER_TABS, asksForDrawer, runsInFilter, waitingReportCount, type DrawerTab } from './drawerModel'

// The drawer over the office (BRIEF "THE OFFICE GOES FULL SCREEN", part 2). A second
// door to the same room: the Approvals tab is the Chamber the Approvals section renders
// (so a hard gate warns and refuses the same way), Orders is the same OrderBox, Reports
// is the same ReportsSection. Nothing here answers, orders or reads reports itself. The
// Conversation tab has no other door yet: it lives here only.
//
// It renders inside OfficeView (children), because native full screen shows only that
// element's subtree. Escape: this handler calls preventDefault so the view does not also
// leave full screen on the same key (contract with staff-office).

const TAB_WORD: Record<DrawerTab, string> = { approvals: 'Approvals', orders: 'Orders', reports: 'Reports', conversation: 'Conversation' }
const EVERY = '__every'
const PICKED = '__picked'

export interface OfficeDrawerProps {
  open: boolean
  tab: DrawerTab
  itemId: string | null
  /** undefined = the run in the picker, a runId = that run, null = every run. */
  filter: string | null | undefined
  onFilter: (f: string | null | undefined) => void
  onTab: (t: DrawerTab) => void
  onClose: () => void
  /** The control that opened the drawer; focus goes back to it on close. */
  opener: RefObject<HTMLElement | null>
}

export default function OfficeDrawer({ open, tab, itemId, filter, onFilter, onTab, onClose, opener }: OfficeDrawerProps) {
  const { snap, run } = useShell()
  const now = useNow()
  const reduced = useReducedMotion()
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)

  const runs = useMemo(() => runsInFilter(snap.runs, run?.runId ?? null, filter), [snap.runs, run, filter])
  const asks = useMemo(() => asksForDrawer(openAsks(snap.runs), runs, tab === 'approvals' ? itemId : null), [snap.runs, runs, tab, itemId])
  const accepted = useMemo(() => acceptedReports(runs), [runs])
  const waiting = useMemo(() => waitingReportCount(runs), [runs])
  // Orders go to one run: the one the filter names, else the picker's.
  const named = useRunById(snap.runs, filter)
  const orderRun: Run | null = filter ? named : run

  // Focus in on open, back to the opener on close.
  useEffect(() => {
    if (!open) return
    const back = opener.current
    const t = window.setTimeout(() => closeBtn.current?.focus(), 0)
    return () => {
      window.clearTimeout(t)
      if (back && document.contains(back)) back.focus()
    }
  }, [open, opener])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab' || !panel.current) return
    // Trap: Tab and Shift+Tab cycle inside the drawer.
    const items = Array.from(panel.current.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter((el) => el.offsetParent !== null)
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  const selectValue = filter === null ? EVERY : filter === undefined ? PICKED : filter
  const counts: Record<DrawerTab, number | null> = { approvals: asks.length, orders: null, reports: waiting, conversation: null }

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="drw"
          className="drw-layer"
          data-testid="office-drawer-layer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.15, ease: [0.2, 0.8, 0.2, 1] }}
        >
          {/* A click on the office outside the drawer closes it; the office keeps running behind, dimmed. */}
          <div className="drw-scrim" aria-hidden="true" data-testid="drawer-scrim" onClick={onClose} />
          <motion.div
            ref={panel}
            className="drw"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-testid="office-drawer"
            data-reduced={reduced ? 'true' : 'false'}
            onKeyDown={onKeyDown}
            initial={reduced ? false : { x: '100%' }}
            animate={{ x: 0 }}
            exit={reduced ? { opacity: 0 } : { x: '100%' }}
            transition={{ duration: reduced ? 0 : 0.3, ease: [0.215, 0.61, 0.355, 1] }}
          >
            <header className="drw-head">
              <h2 id={titleId} className="drw-title">Act from the office</h2>
              <button ref={closeBtn} type="button" className="drw-close" aria-label="Close the drawer" data-testid="drawer-close" onClick={onClose}>
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <label className="drw-filter">
              <span>Project</span>
              <select
                value={selectValue}
                data-testid="drawer-filter"
                onChange={(e) => onFilter(e.target.value === EVERY ? null : e.target.value === PICKED ? undefined : e.target.value)}
              >
                <option value={PICKED}>{run ? `${run.project || run.runId} (in the picker)` : 'The run in the picker'}</option>
                {snap.runs.filter((r) => r.runId !== run?.runId).map((r) => (
                  <option key={r.runId} value={r.runId}>{r.project || r.runId}</option>
                ))}
                <option value={EVERY}>Every run on this machine</option>
              </select>
            </label>
            <div className="drw-tabs" role="tablist" aria-label="What to act on">
              {DRAWER_TABS.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  id={`${titleId}-tab-${t}`}
                  aria-selected={tab === t}
                  aria-controls={`${titleId}-panel`}
                  className="drw-tab"
                  data-testid={`drawer-tab-${t}`}
                  onClick={() => onTab(t)}
                >
                  {TAB_WORD[t]}
                  {counts[t] ? <span className="drw-tab-n mono">{counts[t]}</span> : null}
                </button>
              ))}
            </div>
            <div className="drw-body" role="tabpanel" id={`${titleId}-panel`} aria-labelledby={`${titleId}-tab-${tab}`}>
              {tab === 'approvals' ? (
                <>
                  <LateAnswers runs={snap.runs} />
                  <ChamberBoundary pending={asks.length}>
                    <Chamber asks={asks} reports={accepted} now={now} topId={itemId} />
                  </ChamberBoundary>
                </>
              ) : tab === 'orders' ? (
                <>
                  {filter === null && runs.length !== 1 && orderRun ? (
                    <p className="drw-note">Every run is in view; an order goes to one run, so this one goes to <strong>{orderRun.project || orderRun.runId}</strong>. Pick a project above to order elsewhere.</p>
                  ) : null}
                  <OrderBox run={orderRun} />
                </>
              ) : tab === 'conversation' ? (
                <Conversation runs={runs} />
              ) : runs.length ? (
                runs.map((r) => <ReportsSection key={r.runId} run={r} topKey={itemId} />)
              ) : (
                <p className="drw-note">No run matches this project.</p>
              )}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
