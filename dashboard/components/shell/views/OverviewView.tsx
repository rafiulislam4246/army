'use client'
import { plainEvent } from '@/lib/plain'

import { useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import Stats from '@/components/Stats'
import Roster from '@/components/Roster'
import { openAsks } from '@/lib/board'
import { clockOf } from '@/lib/format'
import { openReports } from '@/lib/reports'
import { startTile } from '@/lib/started'
import { useNow } from '@/lib/useSnapshot'
import { useShell } from '../ShellContext'
import { useJson } from '../useJson'
import { flagsTile } from '../flagsState'
import { NoRun } from '../Empty'

interface CostResp { cost: { total?: { tokens?: { value: number | null }; complete?: boolean; unmeasured?: string[] } } | null }

// Overview: the run-1 stat tiles (Stats), four figures that each open their own
// section, the roster (Roster: Ask opens Orders with that person picked), and the
// last few things logged.
export default function OverviewView() {
  const { snap, run, flags } = useShell()
  const now = useNow()
  const router = useRouter()
  const asks = useMemo(() => openAsks(snap.runs), [snap.runs])
  const cost = useJson<CostResp>(run ? `/api/costs?run=${encodeURIComponent(run.runId)}` : null, 60000)

  if (!run) return <NoRun>When a project starts, it shows up here.</NoRun>

  const submitted = run.agents.reduce((n, a) => n + openReports(a, run).length, 0)
  const tokens = cost.data?.cost?.total?.tokens?.value ?? null
  const complete = cost.data?.cost?.total?.complete ?? false
  const events = [...run.events].reverse().slice(0, 5)
  const names = new Map(run.agents.map((a) => [a.id, a.name]))

  const starts = startTile(run)
  const tiles = [
    { href: '/approvals', label: 'Waiting on you, every run', value: String(asks.length), note: asks.length ? `${asks.filter((a) => a.risky).length} of them need your yes; the tile above counts this run only` : 'nothing is waiting on you' },
    { href: '/reports?verdict=submitted', label: 'Work waiting to be checked', value: String(submitted), note: 'handed in on this run, not yet accepted or sent back' },
    ...(starts ? [{ href: '/chart', label: 'Hired, not started yet', ...starts }] : []),
    { href: '/flags', label: 'Flags', ...flagsTile(flags) },
    {
      href: '/costs', label: 'Tokens recorded',
      value: cost.state === 'loading' ? '…' : tokens === null ? 'unknown' : tokens.toLocaleString('en-US'),
      note: cost.state === 'failed' ? 'could not read the cost block' : complete ? 'every agent measured' : 'a floor: not every agent is measured',
    },
  ]

  return (
    <div className="v-stack">
      <section className="v-card ov-run">
        <p className="ov-run-name">{run.project || run.runId}</p>
        <p className="ov-run-meta mono">{run.phase} · {run.runId}</p>
        {run.objective ? <p className="ov-run-objective">{run.objective}</p> : null}
      </section>

      <Stats run={run} now={now} />

      <section aria-label="Figures">
        <ul className="ov-tiles">
          {tiles.map((t) => (
            <li key={t.href}>
              <Link className="ov-tile" href={t.href}>
                <span className="ov-tile-label">{t.label}</span>
                <span className="ov-tile-value mono">{t.value}</span>
                <span className="ov-tile-note">{t.note}</span>
                <ChevronRight className="ov-tile-go" size={16} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Roster run={run} now={now} onAsk={(id) => router.push(`/orders?to=${encodeURIComponent(id)}&kind=question`)} />

      <section className="v-card">
        <div className="v-card-head">
          <h2 className="v-h2">Latest</h2>
          <Link className="v-link" href="/activity">All activity</Link>
        </div>
        {events.length === 0 ? <p className="v-muted">Nothing has happened on this run yet.</p> : (
          <ol className="ov-events">
            {events.map((e, i) => (
              <li key={`${e.at}-${i}`}>
                <span className="mono v-muted">{clockOf(e.at)}</span>
                <span>{plainEvent(e, names).head}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
