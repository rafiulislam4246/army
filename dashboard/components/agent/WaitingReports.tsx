import type { Agent, Run } from '@/lib/types'
import { stampOf } from '@/lib/format'
import { plainOr } from '@/lib/plain'
import { openReports, reportTasks, reportWith } from '@/lib/reports'

/**
 * How many of a person's reports wait to be checked and what each is about, the oldest
 * first. The office list and the person panel both show this. Nothing when none waits.
 */
export default function WaitingReports({ run, agent }: { run: Run; agent: Agent }) {
  const open = openReports(agent, run)
  if (!open.length) return null
  const names = new Map(run.agents.map((a) => [a.id, a.name]))
  return (
    <div data-testid="waiting-reports" data-agent={agent.id}>
      <p className="apanel-a">{open.length} {open.length === 1 ? 'report waits' : 'reports wait'} to be checked</p>
      <ol className="thread" role="list" aria-label={`Reports of ${agent.name} that wait to be checked, the oldest first`} style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
        {open.map((r, i) => {
          const work = reportTasks(r, run)
          const about = plainOr(r.summary, names, work ? `Work on: ${work}` : 'Written in technical shorthand before plain summaries were required. It is on the Reports page.').head
          return (
            <li className="report-item" key={r.id ?? `${r.at}-${i}`} style={{ overflowWrap: 'anywhere' }}>
              <div className="report-sum">{about || (work ? `Work on: ${work}` : 'No summary was written')}</div>
              <div className="report-meta">{stampOf(r.at)} · with {reportWith(r, agent, run)}</div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
