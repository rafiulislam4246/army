'use client'
import { Detail } from '@/components/shell/Detail'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import type { Company } from '@/lib/types'
import { buildBoard, fixtureSnapshot, openAsks, unreadableApprovals } from '@/lib/board'
import { useNow } from '@/lib/useSnapshot'
import Board from '@/components/board/Board'
import CeoRoot from '@/components/board/CeoRoot'
import Handoffs from '@/components/board/Handoffs'
import { useMotionSlot } from '@/components/board/useMotionSlot'
import AgentDetail, { TABS, type Tab } from '@/components/agent/AgentDetail'
import { useShell } from './ShellContext'
import { useRunById } from './useRunById'

const FIXTURE_AT = new Date().toISOString()

// The board view: Rafiul at the root, then every staffed department with its
// projects and people. A department name opens /board/<dept>. The chamber that
// used to sit here lives in the shell's left column now, always on screen.
//
// ?fixture=N draws N departments from a made-up roster to measure the grid, and
// says so on screen. ?agent=<runId>:<agentId>&tab=Reports opens the detail panel.
export default function BoardView() {
  const { snap, company, motionPaused } = useShell()
  const now = useNow()
  const search = useSearchParams()
  const fixtureParam = Number(search.get('fixture'))
  const fixture = Number.isFinite(fixtureParam) && fixtureParam > 0 ? Math.min(14, Math.floor(fixtureParam)) : null
  const churn = search.get('churn') === '1'
  const [seed, setSeed] = useState(0)

  const ag = search.get('agent')
  const open = ag && ag.includes(':') ? { runId: ag.slice(0, ag.indexOf(':')), agentId: ag.slice(ag.indexOf(':') + 1) } : null
  const tabParam = search.get('tab')
  const openTab: Tab = tabParam && (TABS as readonly string[]).includes(tabParam) ? (tabParam as Tab) : 'Overview'

  useEffect(() => {
    if (!fixture || !churn) return
    const t = setInterval(() => setSeed((x) => x + 1), 2000)
    return () => clearInterval(t)
  }, [fixture, churn])

  const shown = useMemo(
    () => (fixture
      ? fixtureSnapshot(fixture, company as Company | null, FIXTURE_AT, seed, churn ? [1, 2, 5][seed % 3] : 0).runs
      : snap.runs),
    [fixture, company, snap.runs, seed, churn],
  )
  const model = useMemo(() => buildBoard(shown, company as Company | null), [shown, company])
  const asks = useMemo(() => openAsks(snap.runs), [snap.runs])
  const unreadable = useMemo(() => unreadableApprovals(snap.runs), [snap.runs])
  const { active, batched } = useMotionSlot(shown, motionPaused)

  const openRun = useRunById(snap.runs, open?.runId)
  const openAgent = openRun && open ? openRun.agents.find((a) => a.id === open.agentId) ?? null : null

  const setAgent = (runId: string | null, agentId?: string) => {
    const q = new URLSearchParams(search.toString())
    if (runId && agentId) q.set('agent', `${runId}:${agentId}`)
    else { q.delete('agent'); q.delete('tab') }
    const s = q.toString()
    // Client state on "/": the History API keeps useSearchParams in step without a
    // server round trip, and back still closes the panel.
    window.history.pushState(null, '', `${window.location.pathname}${s ? `?${s}` : ''}`)
  }

  return (
    <div className="board-view">
      {unreadable.length > 0 ? (
        <div className="board-unreadable" role="alert" data-testid="approvals-unreadable">
          {unreadable.map((u) => (
            <div key={u.runId}>
              <strong>The questions waiting for you on {u.project} could not be read.</strong>{' '}
              {u.openAtLeast > 0 ? `At least ${u.openAtLeast} are still open, ` : ''}
              so the real number waiting is unknown until the file is repaired.
              <Detail text={`${u.error}. File: runs/${u.runId}/approvals.json`} />
            </div>
          ))}
        </div>
      ) : null}

      {fixture ? (
        <div className="board-fixture" role="note">
          Layout fixture: {fixture} departments drawn from a made-up roster to measure the grid.
          Not real agents. <Link href="/departments">Show the live board</Link>
        </div>
      ) : null}

      <CeoRoot unknown={unreadable.length > 0} pending={asks.length} risky={asks.filter((a) => a.risky).length} people={model.people} projects={model.projects} />

      {batched > 0 ? (
        <div className="board-batch mono" role="status">{batched} changes arrived at once, shown together</div>
      ) : null}

      <Board
        model={model}
        runs={shown}
        now={now}
        active={active}
        selected={open ? `${open.runId}:${open.agentId}` : null}
        onOpen={(runId, agentId) => { if (!fixture) setAgent(runId, agentId) }}
        canAsk={!fixture}
        canDrill={!fixture}
      />

      <Handoffs runs={snap.runs} />

      <AnimatePresence>
        {openRun && openAgent ? (
          <AgentDetail
            key={`${openRun.runId}:${openAgent.id}`}
            run={openRun}
            agent={openAgent}
            now={now}
            initialTab={openTab}
            onClose={() => setAgent(null)}
          />
        ) : null}
      </AnimatePresence>
    </div>
  )
}
