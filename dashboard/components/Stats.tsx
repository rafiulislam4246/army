'use client'

import type { Run } from '@/lib/types'
import { dutyCount, elapsed, since } from '@/lib/format'

// A changed figure is set, not sprung: Nexxorex motion has no springs.
function Figure({ value }: { value: number }) {
  return <span>{value}</span>
}

export default function Stats({ run, now }: { run: Run | null; now: number }) {
  if (!run) return null

  const { onDuty, stale } = dutyCount(run.agents, now)
  const done = run.stats?.done ?? 0
  const total = run.stats?.total ?? 0
  const open = run.approvals.filter((a) => a.state === 'open')
  const waiting = open.length
  const oldest = open.reduce<string | null>(
    (acc, a) => (acc === null || a.at < acc ? a.at : acc),
    null,
  )

  return (
    <section className="stats">
      <div className="stat">
        <div className="stat-label">Agents on duty</div>
        <div className="stat-figure"><Figure value={onDuty} /></div>
        {/* An agent left frozen at `working` by a killed session is not on
            duty. Saying how many were dropped is better than quietly not
            counting them. */}
        <div className={`stat-sub ${stale > 0 ? 'is-attention' : ''}`}>
          {stale > 0 ? `${stale} stale` : `of ${run.agents.length} hired`}
        </div>
      </div>

      <div className="stat">
        <div className="stat-label">Tasks done</div>
        <div className="stat-figure">
          <Figure value={done} />
          <span className="muted">/{total}</span>
        </div>
        <div className={`stat-sub ${done > 0 && done === total && total > 0 ? 'is-pos' : ''}`}>
          {total === 0 ? 'no tasks planned yet' : `${total - done} still open`}
        </div>
      </div>

      <div className="stat">
        <div className="stat-label">Waiting on you</div>
        <div className="stat-figure"><Figure value={waiting} /></div>
        <div className={`stat-sub ${waiting > 0 ? 'is-attention' : ''}`}>
          {waiting === 0 ? 'nothing held up' : `oldest asked ${since(oldest, now)}`}
        </div>
      </div>

      <div className="stat">
        <div className="stat-label">Elapsed</div>
        <div className="stat-figure">{elapsed(run.createdAt, now)}</div>
        <div className="stat-sub">since the run opened</div>
      </div>
    </section>
  )
}
