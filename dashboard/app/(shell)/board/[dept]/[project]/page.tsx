'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef } from 'react'
import { useParams, usePathname, useSearchParams } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import AgentDetail, { TABS, type Tab } from '@/components/agent/AgentDetail'
import { useMotionSlot } from '@/components/board/useMotionSlot'
import DrillBar from '@/components/drill/DrillBar'
import ProjectView from '@/components/drill/ProjectView'
import { deptHref } from '@/components/drill/summary'
import { useBoardData, useMotionPaused, useStartAtTop } from '@/components/drill/useBoardData'
import { useRunById } from '@/components/shell/useRunById'
import { UNASSIGNED_NAME } from '@/lib/board'
import { stampOf } from '@/lib/format'
import { missingFor } from '@/lib/late'
import { useNow } from '@/lib/useSnapshot'

// /board/<dept>/<runId>: one project's people, seen from a department.
// ?agent=<agentId>[&tab=Reports] opens the agent detail panel. Opening pushes a
// history entry, so the browser's back button closes the panel; closing a panel
// that was opened in this tab goes back, one opened from a pasted link replaces.
function ProjectPageInner() {
  const params = useParams<{ dept: string; project: string }>()
  const deptId = decodeURIComponent(params.dept)
  const runId = decodeURIComponent(params.project)
  const search = useSearchParams()
  const pathname = usePathname()
  const pushed = useRef(false)

  const data = useBoardData()
  useStartAtTop(`${deptId}/${runId}`)
  const now = useNow()
  const [motionPaused] = useMotionPaused()

  // A snapshot can come without this project, when its file could not be read. The last copy
  // stays, so an open panel and what he is typing in it stay too, and the page says so.
  const run = useRunById(data.snap.runs, runId)
  const missed = !!run && !data.snap.runs.includes(run)
  const readAt = useRef<string | null>(null)
  useEffect(() => { if (run && !missed) readAt.current = data.snap.at }, [run, missed, data.snap.at])
  const runs = useMemo(() => (run ? [run] : []), [run])
  // The one motion slot, over this page's cards only. Paused honours the bar.
  const { active } = useMotionSlot(runs, motionPaused)

  const agentId = search.get('agent')
  const tabParam = search.get('tab')
  const tab: Tab = tabParam && (TABS as readonly string[]).includes(tabParam) ? (tabParam as Tab) : 'Overview'
  const agent = run && agentId ? run.agents.find((a) => a.id === agentId) ?? null : null

  const open = useCallback((id: string) => {
    // History API: Next keeps useSearchParams in step, with no server round trip.
    pushed.current = true
    window.history.pushState(null, '', `${pathname}?agent=${encodeURIComponent(id)}`)
  }, [pathname])
  const close = useCallback(() => {
    if (pushed.current) { pushed.current = false; window.history.back() }
    else window.history.replaceState(null, '', pathname)
  }, [pathname])

  const deptName = deptId === 'unassigned'
    ? UNASSIGNED_NAME
    : data.company?.departments.find((d) => d.id === deptId)?.name ?? deptId
  const projectName = run?.project || runId
  const missing = missed ? missingFor(readAt.current, now) : null
  const notRefreshed = missing
    ? <><strong>{projectName}</strong> has not been found for {missing}, so it may have been removed. You are seeing it as it was at {stampOf(readAt.current)} on {dayOf(readAt.current)}. The page keeps trying.</>
    : missed
    ? <><strong>{projectName}</strong> could not be refreshed just now. You are seeing it as it was at {stampOf(readAt.current)}. The page keeps trying.</>
    : null

  return (
    <div className="drill-page">
      <DrillBar
        crumbs={[{ label: 'Departments', href: '/departments' }, { label: deptName, href: deptHref(deptId) }, { label: projectName }]}
        back={{ href: deptHref(deptId), label: deptName }}
      />
      <div className="drill-main">
        <ProjectView
          deptId={deptId}
          run={run}
          data={data}
          now={now}
          active={active}
          selected={agent ? agent.id : null}
          onOpen={open}
        />
        {data.loaded && run && agentId && !agent ? (
          <p className="drill-empty" role="alert">
            Nobody with the id <span className="mono">{agentId}</span> is on this project.
          </p>
        ) : null}
      </div>
      {/* Always here, so a screen reader hears the sentence arrive. An open panel shows it to the
          eye instead, because on a phone the panel covers this page. */}
      <div role="status" className={!notRefreshed ? undefined : agent ? 'sr-only' : 'not-refreshed'} data-testid={notRefreshed ? 'not-refreshed' : undefined}>
        {notRefreshed}
      </div>
      <AnimatePresence>
        {run && agent ? (
          <AgentDetail
            key={`${run.runId}:${agent.id}`}
            run={run}
            agent={agent}
            now={now}
            initialTab={tab}
            onClose={close}
            notice={notRefreshed}
          />
        ) : null}
      </AnimatePresence>
    </div>
  )
}

const dayOf = (at: string | null) => (at ? new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : 'a day nobody wrote down')

export default function ProjectPage() {
  return (
    <Suspense fallback={<p className="drill-empty">Reading the project.</p>}>
      <ProjectPageInner />
    </Suspense>
  )
}
