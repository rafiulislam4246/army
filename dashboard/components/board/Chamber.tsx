'use client'

import { Component, useState, type ReactNode } from 'react'
import { SAFE_OPTION } from '@/lib/approvals'
import { CircleHelp, FileCheck2, ShieldAlert } from 'lucide-react'
import type { Run } from '@/lib/types'
import type { OpenAsk } from '@/lib/board'
import { since, stampOf } from '@/lib/format'
import { plainOr, splitPlain } from '@/lib/plain'
import { Detail } from '@/components/shell/Detail'

// The CEO chamber (plan.md M9.5). Rafiul's room on the board: every open ask from
// every run, and every report a technical head accepted. Nothing else.
//
// - Risky and routine are told apart by a word, an icon of a different shape and a
//   solid vs plain frame, never by colour alone (WCAG 1.4.1).
// - Only `verdict === 'accepted'` reports arrive. A submitted or rejected report is
//   the head's business; showing it here would make Rafiul the verifier.
// - The pending count also lives outside this component (the bar and the CEO card),
//   so a chamber that throws cannot hide an approval. ChamberBoundary catches the
//   throw and says so.

export interface AcceptedReport {
  runId: string
  project: string
  agentId: string
  agentName: string
  at: string
  summary: string
  evidence: string
  verifiedBy: string | null
  /** The checker's name on the run, for display (r3-plain). */
  verifiedByName?: string | null
}

export function acceptedReports(runs: Run[]): AcceptedReport[] {
  const out: AcceptedReport[] = []
  for (const run of runs) {
    for (const a of run.agents ?? []) {
      for (const r of a.reports ?? []) {
        if (r.verdict !== 'accepted') continue
        out.push({
          runId: run.runId,
          project: run.project || run.runId,
          agentId: a.id,
          agentName: a.name,
          at: r.at,
          summary: r.summary,
          evidence: r.evidence,
          verifiedBy: r.verifiedBy ?? null,
          verifiedByName: r.verifiedBy ? (run.agents ?? []).find((x) => x.id === r.verifiedBy)?.name ?? r.verifiedBy : null,
        })
      }
    }
  }
  return out.sort((x, y) => String(y.at).localeCompare(String(x.at)))
}

const REPORTS_SHOWN = 50

/** An escalation (M5, commit 13ac3da) is an approval with kind 'escalation' and the
 *  round it reached. Not in lib/types.ts yet, so read locally when present. */
type AskExt = OpenAsk

const CLIP = 400

/** Long text shows its first 400 characters, with a control to show the rest. */
function Clipped({ text, total, className }: { text: string; total?: number; className: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > CLIP || (total ?? 0) > text.length
  if (!long) return <div className={className}>{text}</div>
  return (
    <div className={className}>
      {open ? text : `${text.slice(0, CLIP)}…`}
      {open && total && total > text.length ? ` [${total - text.length} more characters are kept in the run's file]` : ''}{' '}
      <button type="button" className="clip-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? 'Show less' : `Show all (${(total ?? text.length).toLocaleString('en-GB')} characters)`}
      </button>
    </div>
  )
}

export function Chamber({
  asks,
  reports,
  now,
  forceThrow,
  topId,
}: {
  asks: OpenAsk[]
  reports: AcceptedReport[]
  now: number
  forceThrow?: boolean
  /** The office drawer opened on this ask (a click on the CEO room): it goes first. */
  topId?: string | null
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)

  // Dev-only switch so the fallback path can be proved (?chamberThrow=1).
  if (forceThrow && process.env.NODE_ENV !== 'production') {
    throw new Error('chamberThrow: forced failure to prove the pinned count survives')
  }

  const answer = async (item: OpenAsk, value: string) => {
    setBusy(item.id)
    setFailed(null)
    try {
      const r = await fetch('/api/answer', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: item.runId, id: item.id, answer: value }),
      })
      if (!r.ok) setFailed(item.id)
    } catch {
      setFailed(item.id)
    } finally {
      setBusy(null)
    }
  }

  const risky = asks.filter((a) => a.risky)
  const routine = asks.filter((a) => !a.risky)
  // Hard gates first: they are the ones autopilot can never answer. An ask the
  // office drawer was opened on (topId) goes above them.
  const byGate = [...risky, ...routine]
  const top = topId ? byGate.find((a) => a.id === topId) : undefined
  const ordered = top ? [top, ...byGate.filter((a) => a !== top)] : byGate

  return (
    <section className="chamber" id="chamber" aria-labelledby="chamber-title">
      <header className="chamber-head">
        <h2 id="chamber-title">CEO chamber</h2>
        <span className="chamber-meta mono">
          {asks.length} waiting · {risky.length} {risky.length === 1 ? 'needs' : 'need'} your yes · {reports.length} checked and accepted
        </span>
      </header>

      <div className="chamber-cols">
        <div className="chamber-col">
          <h3 className="chamber-sub">Waiting on you</h3>
          {ordered.length === 0 ? (
            <div className="empty">Nothing is held up on you</div>
          ) : (
            <ul className="chamber-list" role="list">
              {ordered.map((item) => (
                <li
                  key={`${item.runId}:${item.id}`}
                  className={`ask ${item.risky ? 'is-risky' : 'is-routine'}`}
                  data-ask={item.id}
                  data-risky={item.risky ? 'yes' : 'no'}
                >
                  <div className="ask-kind">
                    {item.risky
                      ? <ShieldAlert size={16} strokeWidth={1.5} aria-hidden="true" />
                      : <CircleHelp size={16} strokeWidth={1.5} aria-hidden="true" />}
                    <span className="ask-kind-word">
                      {(item as AskExt).kind === 'escalation'
                        ? `Sent back ${(item as AskExt).round ?? 3} times, so it is now yours to decide`
                        : item.risky ? 'Needs your yes: nobody else can answer this' : 'Everyday question: autopilot may answer it when it is on'}
                    </span>
                    {item.tags ? <span className="ask-tags mono">{item.tags}</span> : null}
                  </div>
                  <Clipped className="ask-q" text={item.question} total={item.questionLength} />
                  {item.detail ? (() => {
                    const d = splitPlain(item.detail)
                    return (
                      <>
                        <div className="ask-detail">{d.head}</div>
                        <Detail text={d.detail} />
                        {item.detailLength && item.detailLength > item.detail.length ? <div className="ask-detail muted">{(item.detailLength - item.detail.length).toLocaleString('en-GB')} more characters are kept in the run's file.</div> : null}
                      </>
                    )
                  })() : null}
                  {item.optionsMalformed ? (
                    <div className="ask-detail">The answer choices could not be read, so only the safe one, "{SAFE_OPTION}", is offered.</div>
                  ) : null}
                  <div className="ask-from mono">
                    Asked by {item.agentName || item.agent || 'someone unnamed'} · {item.project} · {now ? since(item.at, now) : stampOf(item.at)}
                  </div>
                  <div className="ask-actions">
                    {item.options.map((option, i) => (
                      <button
                        key={option}
                        type="button"
                        className={`btn btn-small ${i === 0 ? 'btn-primary' : ''}`}
                        disabled={busy === item.id}
                        onClick={() => answer(item, option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                  {failed === item.id ? (
                    <div className="ask-failed" role="alert">That answer did not save. Try again in a moment.</div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="chamber-col">
          <h3 className="chamber-sub">Work checked and accepted</h3>
          {reports.length === 0 ? (
            <div className="empty">Nothing has been checked and accepted yet</div>
          ) : (
            <ul className="chamber-list chamber-reports" role="list" tabIndex={0} aria-label="Work checked and accepted, newest first">
              {reports.slice(0, REPORTS_SHOWN).map((r) => (
                <li className="creport" key={`${r.runId}:${r.agentId}:${r.at}`}>
                  <div className="ask-kind">
                    <FileCheck2 size={16} strokeWidth={1.5} aria-hidden="true" />
                    <span className="ask-kind-word">Checked and accepted by {r.verifiedByName || 'a head (name not recorded)'}</span>
                  </div>
                  {(() => { const p = plainOr(r.summary, new Map(), 'Written in technical shorthand before plain summaries were required. The original is under Technical detail.'); return <><div className="ask-q">{p.head || 'No summary was written'}</div><Detail text={p.detail} /></> })()}
                  <div className="ask-from mono">{r.agentName} · {r.project} · {stampOf(r.at)}</div>
                </li>
              ))}
              {reports.length > REPORTS_SHOWN ? (
                <li className="muted mono creport-more">{reports.length - REPORTS_SHOWN} older ones are not shown</li>
              ) : null}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}

export class ChamberBoundary extends Component<
  { pending: number; children: ReactNode },
  { error: string | null }
> {
  state = { error: null as string | null }

  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) }
  }

  render() {
    if (this.state.error) {
      return (
        <section className="chamber chamber-broken" id="chamber" role="alert" data-testid="chamber-fallback">
          <header className="chamber-head">
            <h2>This panel could not be drawn</h2>
          </header>
          <p>
            <span className="mono">{this.props.pending}</span> still waiting on you. The count above is
            counted separately, so it is still right. You can answer them on the <a href="/approvals">Approvals</a> page.
          </p>
          <p className="mono muted">{this.state.error}</p>
        </section>
      )
    }
    return this.props.children
  }
}
