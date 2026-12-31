'use client'

import { useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { Chamber, ChamberBoundary, acceptedReports } from '@/components/board/Chamber'
import LateAnswers from '@/components/LateAnswers'
import { openAsks, unreadableApprovals } from '@/lib/board'
import { useNow } from '@/lib/useSnapshot'
import { useShell } from '../ShellContext'
import { Detail } from '../Detail'

// Approvals: the CEO chamber, across every run. ?chamberThrow=1 proves the count
// survives a chamber that throws (dev only).
export default function ApprovalsView() {
  const { snap } = useShell()
  const now = useNow()
  const search = useSearchParams()
  const asks = useMemo(() => openAsks(snap.runs), [snap.runs])
  const accepted = useMemo(() => acceptedReports(snap.runs), [snap.runs])
  const unreadable = useMemo(() => unreadableApprovals(snap.runs), [snap.runs])
  return (
    <div className="v-stack ap" id="chamber">
      {unreadable.map((u) => (
        <div key={u.runId} className="v-alert" role="alert" data-testid="approvals-unreadable">
          <strong>The questions waiting for you on {u.project} could not be read.</strong>{' '}
          {u.openAtLeast > 0 ? `At least ${u.openAtLeast} are still open, ` : ''}so the real number waiting is unknown until the file is repaired.
          <Detail text={`${u.error}. File: runs/${u.runId}/approvals.json`} />
        </div>
      ))}
      <LateAnswers runs={snap.runs} />
      <ChamberBoundary pending={asks.length}>
        <Chamber asks={asks} reports={accepted} now={now} forceThrow={search.get('chamberThrow') === '1'} />
      </ChamberBoundary>
    </div>
  )
}
