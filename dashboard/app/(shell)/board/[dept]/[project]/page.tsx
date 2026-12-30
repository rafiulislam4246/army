'use client'

import { Suspense, useCallback, useMemo, useRef } from 'react'
import { useParams, usePathname, useSearchParams } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import AgentDetail, { TABS, type Tab } from '@/components/agent/AgentDetail'
import { useMotionSlot } from '@/components/board/useMotionSlot'
import DrillBar from '@/components/drill/DrillBar'
import ProjectView from '@/components/drill/ProjectView'
import { deptHref } from '@/components/drill/summary'
import { useBoardData, useMotionPaused, useStartAtTop } from '@/components/drill/useBoardData'
import { UNASSIGNED_NAME } from '@/lib/board'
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

  const run = data.snap.runs.find((r) => r.runId === runId) ?? null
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
      <AnimatePresence>
        {run && agent ? (
          <AgentDetail
            key={`${run.runId}:${agent.id}`}
            run={run}
            agent={agent}
            now={now}
            initialTab={tab}
            onClose={close}
          />
        ) : null}
      </AnimatePresence>
    </div>
  )
}

export default function ProjectPage() {
  return (
    <Suspense fallback={<p className="drill-empty">Reading the project.</p>}>
      <ProjectPageInner />
    </Suspense>
  )
}
