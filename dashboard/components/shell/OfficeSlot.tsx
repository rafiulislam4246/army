'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PanelRightOpen } from 'lucide-react'
import OfficeView from '@/components/office/OfficeView'
import OfficeFullscreenButton from '@/components/office/FullscreenButton'
import { openAsks } from '@/lib/board'
import type { Company } from '@/lib/types'
import { useShell } from './ShellContext'
import { AgentPanel, useAgentParam } from './AgentPanel'
import { NoRun } from './Empty'
import OfficeDrawer from './OfficeDrawer'
import { asksForDrawer, runsInFilter, waitingReportCount, type DrawerTab } from './drawerModel'

// The Office section: staff-office's OfficeView (components/office/), fed the run in
// the picker and the company the shell already holds. The shell's one Pause motion
// drives it (paused / onPausedChange), so there is one pause, not two. A click on a
// person opens the same agent panel as the chart (?agent=<id>).
//
// The drawer (r2-office-drawer) goes in as OfficeView's children so it shows in native
// full screen. Open: the button, the `a` key, or onOpenDrawer from the CEO room or a
// waiting agent. The project filter is passed to the view too, so the CEO door count
// and the drawer's tab counts read the same runs.
export default function OfficeSlot() {
  const { snap, run, company, motionPaused, setMotionPaused } = useShell()
  const { openId, open, close } = useAgentParam()
  const [drawer, setDrawer] = useState(false)
  const [tab, setTab] = useState<DrawerTab>('approvals')
  const [itemId, setItemId] = useState<string | null>(null)
  const [filter, setFilter] = useState<string | null | undefined>(undefined)
  const opener = useRef<HTMLElement | null>(null)

  const openDrawer = useCallback((t: DrawerTab, item: string | null) => {
    opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
    setTab(t)
    setItemId(item)
    setDrawer(true)
  }, [])
  const closeDrawer = useCallback(() => setDrawer(false), [])

  // `a` opens the drawer; not inside a field, not with a modifier (staff-office takes `f`).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'a' || e.metaKey || e.ctrlKey || e.altKey || drawer) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      e.preventDefault()
      openDrawer(tab, null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawer, tab, openDrawer])

  const runs = useMemo(() => runsInFilter(snap.runs, run?.runId ?? null, filter), [snap.runs, run, filter])
  const waiting = useMemo(() => asksForDrawer(openAsks(snap.runs), runs, null).length + waitingReportCount(runs), [snap.runs, runs])

  if (!run) {
    return (
      <div data-testid="office-slot">
        {/* In the server HTML whatever the loading state; a click before the office mounts is kept (staff-office). */}
        <div className="ofc-fs-row"><OfficeFullscreenButton /></div>
        <NoRun>The office seats the people of the run in the picker. Start a run and they appear here.</NoRun>
      </div>
    )
  }
  return (
    <>
      <div className="ofc-fs-row"><OfficeFullscreenButton /></div>
      <OfficeView
        fullscreenButton={false}
        run={run}
        company={company as Company | null}
        onOpenAgent={open}
        paused={motionPaused}
        onPausedChange={setMotionPaused}
        runs={snap.runs}
        projectFilter={filter}
        drawerOpen={drawer}
        onCloseDrawer={closeDrawer}
        onOpenDrawer={({ tab: t, itemId: id }) => openDrawer(t, id)}
      >
        <button type="button" className="drw-open" data-testid="drawer-open" aria-haspopup="dialog" aria-expanded={drawer} onClick={() => openDrawer(tab, null)}>
          <PanelRightOpen size={16} aria-hidden="true" />
          Approvals, orders, reports
          {waiting ? <span className="drw-tab-n mono" aria-label={`${waiting} waiting for you`}>{waiting}</span> : null}
          <kbd className="drw-kbd" aria-hidden="true">a</kbd>
        </button>
        <OfficeDrawer
          open={drawer}
          tab={tab}
          itemId={itemId}
          filter={filter}
          onFilter={setFilter}
          onTab={(t) => { setTab(t); setItemId(null) }}
          onClose={closeDrawer}
          opener={opener}
        />
        {/* Inside OfficeView, not beside it. Native full screen renders only the
            descendants of the element passed to requestFullscreen(), which is
            OfficeView's own <section>. As a sibling, a click on a person still set
            ?agent=<id> and still mounted this panel, but the browser never drew it,
            so in full screen the click looked dead. Rafiul, 29 Dec: "full screen a
            na thakle hocche, ami chacchi full screen-e o hobe." */}
        <AgentPanel run={run} openId={openId} onClose={close} />
      </OfficeView>
    </>
  )
}
