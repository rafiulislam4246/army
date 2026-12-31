'use client'

import { useMemo, useState } from 'react'
import { useShell } from '@/components/shell/ShellContext'
import type { Run } from '@/lib/types'
import Empty from '@/components/shell/Empty'
import { NoRun, StateMark, stamp, type Tone } from '../activity/common'
import { reportCounts, reportRows, STATUS_WORD, type ReportRow, type ReportStatus } from './shape'
import { plainOr } from '@/lib/plain'
import { Detail } from '@/components/shell/Detail'
import MeetingsList from './MeetingsList'   // r3-meeting (staff-life)

// How many times this work has come back, in words. The third send-back goes to Rafiul.
function tries(r: ReportRow): string {
  if (r.status === 'sent-back') return r.round >= 3 ? `sent back ${r.round} times, so it now waits for you` : `sent back ${r.round} of 3 times before it comes to you`
  return r.round === 0 ? 'first time handed in' : `handed in again after ${r.round} ${r.round === 1 ? 'send-back' : 'send-backs'}`
}

// /reports: every report filed on the picked run, from army.json via the live feed.
// The staff claim (claimEvidence) and the head's own rerun (evidence after a
// verdict) sit side by side, because identical lines mean nobody verified anything.

const TONE: Record<ReportStatus, Tone> = { waiting: 'brand', accepted: 'ok', 'sent-back': 'fail', superseded: 'info', unchecked: 'info' }
const ORDER: ReportStatus[] = ['waiting', 'accepted', 'sent-back', 'superseded', 'unchecked']

function Evidence({ label, text, none, tint, open }: { label: string; text: string | null; none: string; tint?: boolean; open: boolean }) {
  return (
    <div className={`ob-ev-box ${tint ? 'is-tint' : ''}`}>
      <p className="ob-ev-label">{label}</p>
      {text ? <p className={`ob-ev-text ${open ? '' : 'is-clamped'}`}>{text}</p> : <p className="ob-ev-none">{none}</p>}
    </div>
  )
}

function Report({ r, name, names }: { r: ReportRow; name: (id: string | null) => string; names: Map<string, string> }) {
  const [open, setOpen] = useState(false)
  const said = plainOr(r.summary, names, 'Written in technical shorthand before plain summaries were required. The original is under Technical detail.')
  const why = plainOr(r.reason, names, 'The reason was written in technical shorthand; it is under the technical detail below.')
  const long = (r.claim?.length ?? 0) > 360 || (r.head?.length ?? 0) > 360
  return (
    <article className="ob-item" data-testid="report" data-status={r.status}>
      <div className="ob-item-head">
        <StateMark tone={TONE[r.status]} word={r.statusWord} />
        <h3 className="ob-h3">{r.agentName} <span className="v-muted">to {name(r.to)}</span></h3>
      </div>
      <div className="ob-item-meta">
        <span className="ob-mono">{stamp(r.at)}</span>
        <span>{tries(r)}</span>
        {r.verifiedBy ? <span>checked by {name(r.verifiedBy)}</span> : r.status === 'waiting' ? <span>nobody has checked it yet</span> : null}
      </div>
      <p className="ob-item-text">{said.head || 'No summary was written.'}</p>
      <Detail text={said.detail} />
      {r.reason ? <p className="ob-reason"><strong>Why it came back:</strong> {why.head}</p> : null}
      {r.reason ? <Detail text={why.detail} label="Why, in technical detail" /> : null}
      <div className="ob-pair">
        <Evidence label={`What ${r.agentName} says proves it`} text={r.claim} open={open}
          none={r.claimMissing === 'not-kept' ? 'Not kept: this report is older than the record that keeps the proof apart.' : 'No proof was handed in with this report.'} />
        <Evidence label={r.verifiedBy ? `What ${name(r.verifiedBy)} ran to check it` : 'What the checker ran'} text={r.head} tint open={open}
          none={r.status === 'waiting' ? 'Not checked yet.' : r.status === 'unchecked' ? 'Never checked: the run ended first.' : r.status === 'superseded' ? 'Never checked: a newer report replaced it.' : 'The check was recorded without its proof.'} />
      </div>
      {long ? (
        <button type="button" className="ob-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Show less' : 'Read the proof in full'}
        </button>
      ) : null}
    </article>
  )
}

// Props for the office drawer (r2-office-drawer), which renders this same section:
// `run` overrides the picker (the drawer's project filter), `topKey` lifts one report
// (a row key, or an agent id for its latest report) to the top. Omitted: the /reports page.
export default function ReportsSection({ run: forRun, topKey }: { run?: Run | null; topKey?: string | null } = {}) {
  const shell = useShell()
  const run = forRun === undefined ? shell.run : forRun
  const { connected } = shell
  const [only, setOnly] = useState<ReportStatus | null>(null)
  const rows = useMemo(() => {
    const all = reportRows(run as never)
    if (!topKey) return all
    // topKey: a row key, an agent id, or the office's report item id `${runId}:${agentId}:${at}` (lib/office/ceo reportItemId).
    const i = all.findIndex((r) => r.key === topKey || r.agentId === topKey || (!!r.at && topKey.endsWith(`:${r.agentId}:${r.at}`)))
    if (i > 0) all.unshift(...all.splice(i, 1))
    return all
  }, [run, topKey])
  const counts = useMemo(() => reportCounts(rows), [rows])
  const names = useMemo(() => new Map((run?.agents ?? []).map((a) => [a.id, a.name])), [run])
  const name = (id: string | null) => (id ? names.get(id) ?? id : 'the commander')

  if (!run) return <NoRun connected={connected} />
  const shown = only ? rows.filter((r) => r.status === only) : rows
  return (
    <div className="ob" data-testid="reports">
      <p className="ob-lede">
        <strong>{counts.total}</strong> {counts.total === 1 ? 'report' : 'reports'} on <strong>{run.project || run.runId}</strong>. {counts.waiting} waiting to be checked, {counts.accepted} checked and accepted, {counts['sent-back']} sent back for changes, {counts.superseded} replaced by a newer one{counts.unchecked ? `, ${counts.unchecked} never checked before the run ended` : ''}. When the same work comes back a third time, it comes to you to decide.
      </p>
      <div className="ob-filters" role="group" aria-label="Filter the reports">
        <div className="ob-seg">
          <button type="button" className="ob-seg-item" aria-pressed={only === null} onClick={() => setOnly(null)}>All <span className="ob-seg-n">{counts.total}</span></button>
          {ORDER.filter((s) => s !== 'unchecked' || counts.unchecked).map((s) => (
            <button key={s} type="button" className="ob-seg-item" aria-pressed={only === s} onClick={() => setOnly(s)} data-testid={`reports-${s}`}>
              <span className={`ob-dot is-${TONE[s]}`} aria-hidden="true" />
              {STATUS_WORD[s]} <span className="ob-seg-n">{counts[s] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>
      <section className="ob-card" aria-label="Reports, newest first">
        {!rows.length ? (
          <Empty title="Nobody has handed in work on this run yet">A report shows up here as soon as someone finishes a piece of work. It moves to accepted or sent back once the person they report to has checked it.</Empty>
        ) : !shown.length ? (
          <Empty title={`Nothing ${STATUS_WORD[only as ReportStatus].toLowerCase()}`}>No report on this run is in that state right now.</Empty>
        ) : (
          <ol className="ob-list">
            {shown.map((r) => <li key={r.key}><Report r={r} name={name} names={names} /></li>)}
          </ol>
        )}
      </section>
      <MeetingsList run={run} name={name} />
    </div>
  )
}
