'use client'

import { useMemo } from 'react'
import { useShell } from '@/components/shell/ShellContext'
import { useJson } from '@/components/shell/useJson'
import Empty from '@/components/shell/Empty'
import { Detail } from '@/components/shell/Detail'
import { Failed, Loading, NoRun, StateMark, stamp } from '../activity/common'
import { costView, type CostBlock, type Shown } from './shape'

// /costs: the `cost` block `node bin/army.mjs state --run <id>` prints, read through
// /api/costs (which runs that same command). Nothing is summed here: the CLI's own
// total is shown with its own source. Unmeasured is the word "unknown", never 0.

function Stat({ label, fig, testId }: { label: string; fig: Shown; testId: string }) {
  return (
    <div className="ob-stat" data-testid={testId}>
      <p className="ob-stat-label">{label}</p>
      <p className={`ob-stat-value ${fig.measured ? '' : 'is-unknown'}`}>{fig.text}</p>
      <p className="ob-stat-src">Source: {fig.source}</p>
    </div>
  )
}

const Cell = ({ label, fig }: { label: string; fig: Shown }) => (
  <span className={`ob-td is-num ${fig.measured ? '' : 'is-unknown'}`} role="cell">
    <span className="ob-td-label">{label}</span>{fig.text}
  </span>
)

export default function CostsSection() {
  const { run, connected } = useShell()
  const url = run ? `/api/costs?run=${encodeURIComponent(run.runId)}` : null
  const { data, state } = useJson<{ present: boolean; cost: CostBlock | null }>(url, 30000)
  const view = useMemo(() => costView(data?.cost ?? null), [data])
  const names = useMemo(() => new Map((run?.agents ?? []).map((a) => [a.id, a.name])), [run])
  const name = (id: string) => names.get(id) ?? id

  if (!run) return <NoRun connected={connected} />
  if (state === 'failed' && !data) return <Failed what="this run's costs" from={url ?? ''} />
  if (!data) return <Loading what="this run's costs (this can take a few seconds)" />
  if (!view) {
    return <Empty title="No costs recorded on this run">Nobody has written down a cost yet, so every figure is unknown rather than zero.<Detail text={`node bin/army.mjs state --run ${run.runId} printed no cost block.`} /></Empty>
  }

  return (
    <div className="ob" data-testid="costs">
      <p className="ob-lede">
        {view.measuredAgents} of {view.agents.length} people have a measured cost; the other {view.unknownAgents} are unknown, not zero. {view.voidCount ? `${view.voidCount} recorded entr${view.voidCount === 1 ? 'y was' : 'ies were'} cancelled and count for nothing.` : ''}
        <Detail text={`Read from: node bin/army.mjs state --run ${run.runId}`} />
      </p>
      <div className="ob-stats">
        <Stat label="Run total, tokens" fig={view.total.tokens} testId="cost-total-tokens" />
        <Stat label="Run total, US dollars" fig={view.total.usd} testId="cost-total-usd" />
      </div>

      <section className="ob-card" aria-labelledby="cost-agents">
        <div className="ob-card-head"><h2 className="ob-h2" id="cost-agents">Per agent</h2><p className="ob-note">{view.agents.length} on the roster</p></div>
        {!view.agents.length ? (
          <Empty title="No agent on this run">The roster is empty, so there is nobody to cost.</Empty>
        ) : (
          <div className="ob-table" role="table" aria-label="Cost per agent" data-testid="cost-agents">
            <div className="ob-tr" role="row">
              {['Agent', 'Tokens', 'US dollars', 'Entries', 'Source'].map((h) => <span key={h} className="ob-th" role="columnheader">{h}</span>)}
            </div>
            {view.agents.map((a) => (
              <div className="ob-tr" role="row" key={a.agent}>
                <span className="ob-td" role="cell">{name(a.agent)}</span>
                <Cell label="Tokens" fig={a.tokens} />
                <Cell label="US dollars" fig={a.usd} />
                <span className="ob-td is-num" role="cell"><span className="ob-td-label">Entries</span>{a.entries}</span>
                <span className="ob-td" role="cell">
                  <span className="ob-td-label">Source</span>
                  <span className="ob-src">tokens: {a.tokens.source}</span>
                  <span className="ob-src">dollars: {a.usd.source}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="ob-card" aria-labelledby="cost-entries">
        <div className="ob-card-head"><h2 className="ob-h2" id="cost-entries">Every recorded entry</h2><p className="ob-note">newest first, voided ones kept and marked</p></div>
        {!view.entries.length ? (
          <Empty title="Nothing recorded yet">Nobody has written down a cost on this run, so every figure above is unknown.</Empty>
        ) : (
          <ol className="ob-list" data-testid="cost-entries">
            {view.entries.map((e) => (
              <li key={e.id}>
                <article className="ob-item" data-void={e.void ? 'yes' : 'no'}>
                  <div className="ob-item-head">
                    {e.void ? <StateMark tone="fail" word="Void" /> : <StateMark tone="ok" word="Counts" />}
                    <h3 className="ob-h3">{name(e.agent)}</h3>
                    <span className={`ob-chip ${e.void ? 'ob-void-fig' : ''}`}>{e.tokens} tokens</span>
                    <span className={`ob-chip ${e.void ? 'ob-void-fig' : ''}`}>{e.usd === 'unknown' ? 'dollars unknown' : e.usd}</span>
                  </div>
                  <div className="ob-item-meta"><span className="ob-mono">{stamp(e.at)}</span><span>recorded by {name(e.by)}</span><span className="ob-mono">{e.id}</span></div>
                  <p className="ob-item-text"><span className="v-muted">Source:</span> {e.source}{e.priceSource ? ` · price: ${e.priceSource}` : ''}</p>
                  {e.void ? <p className="ob-reason"><strong>Voided by {name(e.void.by)}, {stamp(e.void.at)}:</strong> {e.void.reason}</p> : null}
                </article>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
