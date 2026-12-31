'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { useShell } from '@/components/shell/ShellContext'
import Empty from '@/components/shell/Empty'
import { StateMark, stamp, type Tone } from '../activity/common'
import { runRows } from './shape'

// /runs: every runs/<id>/army.json on this machine, newest first. "Put in front"
// uses the shell's own run picker (ShellContext.selectRun), so every section, the
// sidebar picker and the badges move to that run together.

const tone = (phase: string, ended: boolean): Tone =>
  phase === 'stopped' ? 'fail' : ended ? 'ok' : phase === 'running' || phase === 'verify' || phase === 'report' ? 'brand' : 'info'

export default function RunsSection() {
  const { snap, run, selectRun, connected } = useShell()
  const rows = useMemo(() => runRows(snap.runs as never, run?.runId ?? null), [snap.runs, run])

  if (!rows.length) {
    return (
      <Empty title={connected ? 'No run on this machine' : 'Reading the runs'}>
        {connected ? 'No project has been started on this machine yet. The first one shows up here as soon as it starts.' : 'The live feed has not answered yet.'}
      </Empty>
    )
  }
  const live = rows.filter((r) => !r.ended).length
  return (
    <div className="ob" data-testid="runs">
      <p className="ob-lede"><strong>{rows.length}</strong> runs on this machine, {live} not finished. The one in front is what every other section shows.</p>
      <section className="ob-card" aria-label="Every run, newest first">
        <ol className="ob-list" data-testid="runs-rows">
          {rows.map((r) => (
            <li key={r.runId}>
              <article className="ob-item" data-selected={r.selected ? 'yes' : 'no'}>
                <div className="ob-item-head">
                  <StateMark tone={tone(r.phase, r.ended)} word={r.phaseWord} />
                  <h3 className="ob-h3">{r.project}</h3>
                  {r.selected ? <StateMark tone="brand" word="In front" testId="run-in-front" /> : null}
                </div>
                <div className="ob-item-meta">
                  <span className="ob-mono ob-wrap">{r.runId}</span>
                  <span>created {stamp(r.createdAt)}</span>
                  <span>updated {stamp(r.updatedAt)}</span>
                  <span>{r.agents} agents</span>
                  <span>{r.tasks}</span>
                </div>
                {r.objective ? <p className="ob-item-text">{r.objective.length > 280 ? `${r.objective.slice(0, 280)}…` : r.objective}</p> : null}
                <div className="ob-more">
                  <button type="button" className="ob-btn is-primary" disabled={r.selected} onClick={() => selectRun(r.runId)} data-testid={`run-pick-${r.runId}`}>
                    {r.selected ? 'In front now' : 'Put in front'}
                  </button>
                  <Link className="ob-btn" href={`/activity?run=${encodeURIComponent(r.runId)}`}>Its activity</Link>
                  <Link className="ob-btn" href={`/reports?run=${encodeURIComponent(r.runId)}`}>Its reports</Link>
                </div>
              </article>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
