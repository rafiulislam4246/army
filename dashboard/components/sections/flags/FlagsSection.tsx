'use client'

import { useMemo, useState } from 'react'
import { useShell } from '@/components/shell/ShellContext'
import { useJson } from '@/components/shell/useJson'
import Empty from '@/components/shell/Empty'
import { Failed, Loading, NoRun, StateMark, stamp, type Tone } from '../activity/common'
import type { AskWord, FlagsView } from './shape'
import Digest from './Digest'

// /flags: what the supervisor caught on the picked run, what it proposed, what it
// held, and what Rafiul said. Read from /api/observe/flags, which only opens files.

const ASK: Record<AskWord, { tone: Tone; word: string }> = {
  open: { tone: 'brand', word: 'Waiting on you' },
  approved: { tone: 'ok', word: 'Approved' },
  rejected: { tone: 'fail', word: 'Rejected' },
  answered: { tone: 'info', word: 'Answered' },
  'ask missing': { tone: 'warn', word: 'Ask missing' },
  'no ask filed': { tone: 'warn', word: 'No ask filed' },
}
const SEV: Record<string, Tone> = { fail: 'fail', warn: 'warn', info: 'info', ok: 'info' }
const PAGE = 30

export default function FlagsSection() {
  const { run, connected } = useShell()
  const url = run ? `/api/observe/flags?run=${encodeURIComponent(run.runId)}` : null
  const { data, state } = useJson<FlagsView & { present: boolean; today: string }>(url, 15000)
  const [shown, setShown] = useState(PAGE)
  const names = useMemo(() => new Map((run?.agents ?? []).map((a) => [a.id, a.name])), [run])
  const name = (id: string | null) => (id ? names.get(id) ?? id : '')

  if (!run) return <NoRun connected={connected} />
  if (state === 'failed' && !data) return <Failed what="the supervisor's records" from={url ?? ''} />
  if (!data) return <Loading what="the supervisor's records" />

  const { scan, caught, proposals, held, digest } = data
  return (
    <div className="ob" data-testid="flags">
      <p className="ob-rule" data-testid="flags-rule">
        <strong>The supervisor suggests fixes. It never makes one.</strong> Each suggestion waits for your answer. If you say yes, it becomes an ordinary task for someone on the team, and their head checks it. It suggests at most three a day; any more are held back.
      </p>

      <div className="ob-stats">
        <div className="ob-stat" data-testid="flags-count">
          <p className="ob-stat-label">Caught in its latest scan</p>
          <p className={`ob-stat-value ${scan ? '' : 'is-unknown'}`}>{scan ? scan.issues : 'no scan'}</p>
          <p className="ob-stat-src">{scan ? `${scan.high ?? 'unknown'} high · scanned ${stamp(scan.at)} · ${scan.ticks} scans so far` : 'it has not looked at this run yet'}</p>
        </div>
        <div className="ob-stat">
          <p className="ob-stat-label">Suggested fixes</p>
          <p className="ob-stat-value">{proposals.length}</p>
          <p className="ob-stat-src">{proposals.filter((p) => p.ask.state === 'open').length} waiting for your answer</p>
        </div>
        <div className="ob-stat">
          <p className="ob-stat-label">Held back by the three-a-day limit</p>
          <p className="ob-stat-value">{held.waiting.length}</p>
          <p className="ob-stat-src">{held.done.length} already let through or settled</p>
        </div>
      </div>

      <div className="ob-two">
        <section className="ob-card" aria-labelledby="flags-caught">
          <div className="ob-card-head"><h2 className="ob-h2" id="flags-caught">What it caught on this run</h2><p className="ob-note">its own lines in the feed, newest first</p></div>
          {!caught.length ? (
            <Empty title="Nothing caught on this run">The supervisor has written no line to this run&apos;s feed. {scan ? 'It has scanned it, and found nothing worth a line.' : 'It has not scanned this run yet.'}</Empty>
          ) : (
            <>
              <ol className="ob-list" data-testid="flags-caught">
                {caught.slice(0, shown).map((c, i) => (
                  <li key={`${c.at}-${i}`} className="ob-item">
                    <div className="ob-item-head">
                      <StateMark tone={SEV[c.level] ?? 'info'} word={c.levelWord} />
                      {c.kind ? <span className="ob-chip">{c.kind}</span> : null}
                      {c.who ? <span className="ob-h3">{c.who.split(', ').map(name).join(', ')}</span> : null}
                    </div>
                    <p className="ob-item-text">{c.msg}</p>
                    <span className="ob-note ob-mono">{stamp(c.at)}</span>
                  </li>
                ))}
              </ol>
              {caught.length > shown ? <div className="ob-more"><button type="button" className="ob-btn" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, caught.length - shown)} older</button></div> : null}
            </>
          )}
        </section>

        <section className="ob-card" aria-labelledby="flags-props">
          <div className="ob-card-head"><h2 className="ob-h2" id="flags-props">What it suggested</h2><p className="ob-note">every fix it has suggested, newest first</p></div>
          {!proposals.length ? (
            <Empty title="No fix suggested yet">It suggests a fix only when the same problem shows up in two or more runs.</Empty>
          ) : (
            <ol className="ob-list" data-testid="flags-proposals">
              {proposals.map((p) => (
                <li key={p.id} className="ob-item">
                  <div className="ob-item-head">
                    <StateMark tone={ASK[p.ask.state].tone} word={ASK[p.ask.state].word} />
                    <h3 className="ob-h3">{p.kind ?? p.id}</h3>
                    <span className="ob-chip">{p.id}</span>
                  </div>
                  <div className="ob-item-meta">
                    {p.shape ? <span>kind of fix: {p.shape}</span> : null}
                    <span>written {stamp(p.at)}</span>
                    {p.ask.askId ? <span>{p.ask.by ? `answered by ${name(p.ask.by)}` : 'not answered yet'}{p.ask.answer ? `: "${p.ask.answer}"` : ''}</span> : null}
                  </div>
                  {p.change ? <p className="ob-item-text"><span className="v-muted">Suggested fix:</span> {p.change}</p> : null}
                  {p.saw ? <details><summary className="ob-toggle">What it saw</summary><p className="ob-item-text">{p.saw}</p></details> : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="ob-card" aria-labelledby="flags-held">
        <div className="ob-card-head"><h2 className="ob-h2" id="flags-held">Held back</h2><p className="ob-note">more than three in one day; each extra one is written up on a later day, never sooner</p></div>
        {!held.waiting.length ? (
          <Empty title="Nothing held back">Every fix the supervisor drafted fit under the three-a-day limit.</Empty>
        ) : (
          <ol className="ob-list" data-testid="flags-held">
            {held.waiting.map((h, i) => (
              <li key={`${h.kind}-${i}`} className="ob-item">
                <div className="ob-item-head"><StateMark tone="warn" word={`Held to ${h.heldUntil ?? 'unknown'}`} /><h3 className="ob-h3">{h.kind}</h3></div>
                {h.change ? <p className="ob-item-text"><span className="v-muted">Would suggest:</span> {h.change}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>

      <Digest digest={digest} today={data.today} />
    </div>
  )
}
