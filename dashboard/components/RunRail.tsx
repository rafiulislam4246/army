'use client'

import type { Run } from '@/lib/types'
import { dutyCount } from '@/lib/format'

export default function RunRail({
  runs,
  selected,
  onSelect,
  live,
  now,
}: {
  runs: Run[]
  selected: string | null
  onSelect: (runId: string) => void
  live: boolean
  now: number
}) {
  return (
    <aside className="rail">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true" />
        <span className="brand-name">Army</span>
      </div>

      <div className="rail-section">
        <div className="rail-label">Runs</div>
        <nav className="run-list">
          {runs.length === 0 ? (
            <div className="empty">No run open yet</div>
          ) : (
            runs.map((run) => {
              const { onDuty } = dutyCount(run.agents, now)
              const lamp =
                run.phase === 'done' ? 'lamp-done'
                : run.phase === 'stopped' ? 'lamp-failed'
                : onDuty > 0 ? 'lamp-working'
                : 'lamp-idle'
              return (
                <button
                  key={run.runId}
                  type="button"
                  className="run-item"
                  aria-current={run.runId === selected}
                  onClick={() => onSelect(run.runId)}
                >
                  <span className={`lamp ${lamp}`} aria-hidden="true" />
                  <span className="run-item-name">{run.project || run.runId}</span>
                  <span className="run-item-count">{onDuty}/{run.agents.length}</span>
                </button>
              )
            })
          )}
        </nav>
      </div>

      <div className="rail-foot">
        <div className="link-row">
          <span className={`lamp ${live ? 'lamp-live' : 'lamp-off'}`} aria-hidden="true" />
          <span>{live ? 'Live' : 'Reconnecting'}</span>
        </div>
      </div>
    </aside>
  )
}
