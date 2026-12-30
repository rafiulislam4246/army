'use client'

import type { Run } from '@/lib/types'
import { stampOf } from '@/lib/format'

// The handoffs panel (plan.md T5.4). staff-continuity's commit 13ac3da writes
// `handoffs[]` and `stats.reports` into army.json; dashboard/lib/types.ts does not
// declare them yet, so they are typed locally here and read only when present.
//
// Lives on the board, outside the CEO chamber: a send-back is the head's business
// (T9.5.4), but it must be visible somewhere, or the counters only ever show
// acceptances, which is exactly what went wrong on the ads-system audit run.

export type HandoffTag =
  | 'TASK_ASSIGNED' | 'READY_FOR_REVIEW' | 'REQUEST_CHANGES' | 'RESUBMIT' | 'APPROVED' | 'ESCALATE'

export interface Handoff {
  at: string
  tag: HandoffTag | string
  from: string | null
  to: string | null
  agent?: string
  round?: number
  summary?: string
  reason?: string
  approval?: string
}

export interface ReportStats { filed: number; submitted: number; accepted: number; rejected: number; escalated: number }

export type RunWithHandoffs = Run & {
  handoffs?: Handoff[]
  stats: Run['stats'] & { reports?: ReportStats }
}

const SHOWN = 30
const ROUNDS = 3

export default function Handoffs({ runs }: { runs: Run[] }) {
  const rs = runs as RunWithHandoffs[]
  const withLog = rs.filter((r) => Array.isArray(r.handoffs) || r.stats?.reports)
  const all = rs
    .flatMap((r) => (r.handoffs ?? []).map((h) => ({ ...h, runId: r.runId, project: r.project || r.runId })))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))

  return (
    <section className="handoffs" aria-labelledby="handoffs-title" data-testid="handoffs">
      <header className="chamber-head">
        <h2 id="handoffs-title">Handoffs</h2>
        <span className="chamber-meta mono">{all.length} logged across {withLog.length} {withLog.length === 1 ? 'run' : 'runs'}</span>
      </header>

      {withLog.length === 0 ? (
        <div className="empty">No run carries a handoff log yet. Runs started before the handoff protocol have none.</div>
      ) : (
        <ul className="hstats" role="list">
          {withLog.map((r) => {
            const s = r.stats?.reports
            return (
              <li key={r.runId}>
                <span className="hstats-run">{r.project || r.runId}</span>
                {s ? (
                  <span className="mono hstats-nums">
                    {s.filed} filed · {s.accepted} accepted · <strong>{s.rejected} sent back</strong> · <strong>{s.escalated} escalated</strong> · {s.submitted} waiting
                  </span>
                ) : <span className="mono muted">report counts not measured</span>}
              </li>
            )
          })}
        </ul>
      )}

      {all.length > 0 ? (
        <ol className="hlog" role="list">
          {all.slice(0, SHOWN).map((h, i) => (
            <li key={`${h.runId}-${h.at}-${i}`} className={`hlog-row tag-${String(h.tag).toLowerCase()}`}>
              <span className="hlog-time mono">{stampOf(h.at)}</span>
              <span className="hlog-flow mono">
                {h.from ?? '?'} <span aria-hidden="true">──▶</span><span className="sr-only">to</span> {h.to ?? '?'}
              </span>
              <span className="hlog-tag mono">[{h.tag}]</span>
              <span className="hlog-round mono">
                {typeof h.round === 'number' ? `round ${h.round} of ${ROUNDS}` : 'round not recorded'}
              </span>
              <span className="hlog-what">
                {h.project}{h.agent ? ` · ${h.agent}` : ''}{h.reason ? ` · ${h.reason}` : h.summary ? ` · ${h.summary}` : ''}
              </span>
            </li>
          ))}
          {all.length > SHOWN ? <li className="muted mono">{all.length - SHOWN} older handoffs not shown</li> : null}
        </ol>
      ) : null}
    </section>
  )
}
