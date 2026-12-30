'use client'

import OrgTree from '@/components/chart/OrgTree'
import { useNow } from '@/lib/useSnapshot'
import { useShell } from '../ShellContext'
import { AgentPanel, useAgentParam } from '../AgentPanel'
import { NoRun } from '../Empty'

// The Org chart: one view, no tabs (run 3, Job 1). Cards and Chain were merged into
// components/chart/OrgTree.tsx; the third view and its toggle were removed on 29 Dec.
export default function ChartView() {
  const { run } = useShell()
  const now = useNow()
  const { openId, open, close } = useAgentParam()

  if (!run) return <NoRun>The chart draws the people of the run in the picker.</NoRun>

  return (
    <div className="v-stack">
      <OrgTree run={run} now={now} selected={openId} onOpen={open} />
      <AgentPanel run={run} openId={openId} onClose={close} />
    </div>
  )
}
