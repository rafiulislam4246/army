'use client'

import { useMemo, useState } from 'react'
import { useShell } from '@/components/shell/ShellContext'
import { useJson } from '@/components/shell/useJson'
import Empty from '@/components/shell/Empty'
import { activityRows, agentsIn, LEVEL_WORD, type Ev, type Level } from './shape'
import { Failed, Loading, NoRun, StateMark, stamp } from './common'
import { kindWord, plainEvent } from '@/lib/plain'
import { Detail } from '@/components/shell/Detail'

// /activity: every line in runs/<run>/events.ndjson, newest first. The live snapshot
// carries only the last 200, so this reads the whole file from /api/activity.

const PAGE = 200
const LEVELS: Level[] = ['fail', 'warn', 'ok', 'info']

export default function ActivitySection() {
  const { run, connected } = useShell()
  const url = run ? `/api/activity?run=${encodeURIComponent(run.runId)}` : null
  const { data, state } = useJson<{ present: boolean; events: Ev[]; unreadable: number }>(url, 15000)
  const [level, setLevel] = useState<Level | null>(null)
  const [agent, setAgent] = useState<string | null>(null)
  const [shown, setShown] = useState(PAGE)

  const events = data?.events ?? []
  const names = useMemo(() => new Map((run?.agents ?? []).map((a) => [a.id, a.name])), [run])
  const agents = useMemo(() => agentsIn(events), [events])
  const byLevel = useMemo(() => {
    const c: Record<Level, number> = { fail: 0, warn: 0, ok: 0, info: 0 }
    for (const r of activityRows(events, { agent })) c[r.level] += 1
    return c
  }, [events, agent])
  const rows = useMemo(() => activityRows(events, { agent, level }), [events, agent, level])

  if (!run) return <NoRun connected={connected} />
  if (state === 'failed' && !data) return <Failed what="this run's activity" from={url ?? ''} />
  if (!data) return <Loading what="this run's activity" />

  const visible = rows.slice(0, shown)
  return (
    <div className="ob" data-testid="activity">
      <p className="ob-lede">
        <strong>{events.length.toLocaleString('en-US')}</strong> lines logged on <strong>{run.project || run.runId}</strong>, newest first.
        {data.unreadable ? ` ${data.unreadable} ${data.unreadable === 1 ? 'line' : 'lines'} in the run's log could not be read and are not shown.` : ''}
      </p>

      <div className="ob-filters" role="group" aria-label="Filter the activity">
        <div className="ob-seg">
          <button type="button" className="ob-seg-item" aria-pressed={level === null} onClick={() => { setLevel(null); setShown(PAGE) }}>
            All <span className="ob-seg-n">{Object.values(byLevel).reduce((a, b) => a + b, 0)}</span>
          </button>
          {LEVELS.map((l) => (
            <button key={l} type="button" className="ob-seg-item" aria-pressed={level === l} onClick={() => { setLevel(l); setShown(PAGE) }} data-testid={`activity-level-${l}`}>
              <span className={`ob-dot is-${l}`} aria-hidden="true" />
              {LEVEL_WORD[l]} <span className="ob-seg-n">{byLevel[l]}</span>
            </button>
          ))}
        </div>
        <label className="ob-select">
          Who
          <select value={agent ?? ''} onChange={(e) => { setAgent(e.target.value || null); setShown(PAGE) }} data-testid="activity-agent">
            <option value="">Everyone</option>
            {agents.map((a) => <option key={a.agent} value={a.agent}>{names.get(a.agent) ?? a.agent} ({a.n})</option>)}
          </select>
        </label>
      </div>

      <section className="ob-card" aria-label="Activity, newest first">
        {!events.length ? (
          <Empty title="Nothing has happened on this run yet">Every update, report and decision from the team shows up here the moment it is written.</Empty>
        ) : !rows.length ? (
          <Empty title="No line matches this filter">Clear the filter to see all {events.length} lines.</Empty>
        ) : (
          <>
            <ol className="ob-list" data-testid="activity-rows">
              {visible.map((r) => (
                <li key={r.key} className="ob-ev">
                  <span className="ob-ev-time" title={r.at}>{stamp(r.at)}</span>
                  <StateMark tone={r.level} word={r.levelWord} />
                  <span className="ob-ev-who">
                    {r.agent ? names.get(r.agent) ?? r.agent : 'the run'}
                    <span className="ob-ev-kind">{kindWord(r.kind)}{r.to ? ` to ${names.get(r.to) ?? r.to}` : ''}</span>
                  </span>
                  {(() => {
                    const p = plainEvent(r, names)
                    return (
                      <div className="ob-ev-msg">
                        <p>{p.head}</p>
                        <Detail text={p.detail} raw={r.msg} />
                      </div>
                    )
                  })()}
                </li>
              ))}
            </ol>
            <div className="ob-more">
              <span className="ob-note">Showing {visible.length} of {rows.length}</span>
              {rows.length > shown ? (
                <button type="button" className="ob-btn" onClick={() => setShown((n) => n + PAGE)} data-testid="activity-more">
                  Show {Math.min(PAGE, rows.length - shown)} older
                </button>
              ) : null}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
