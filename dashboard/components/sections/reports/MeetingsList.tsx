'use client'

import { useMemo } from 'react'
import { StateMark, stamp } from '../activity/common'
import { meetingRows } from './meetings'

// r3-meeting (staff-life): every meeting on the run, open first. ReportsSection renders
// this, and the office drawer's Reports tab renders ReportsSection, so a meeting shows
// on /reports and in the drawer alike. Nothing on a run with no meeting.
export default function MeetingsList({ run, name }: { run: { meetings?: unknown } | null | undefined; name: (id: string | null) => string }) {
  const rows = useMemo(() => meetingRows(run), [run])
  if (!rows.length) return null
  return (
    <section className="ob-card" aria-label="Meetings, open first" data-testid="meetings">
      <ol className="ob-list">
        {rows.map((m) => (
          <li key={m.id}>
            <article className="ob-item" data-testid="meeting" data-meeting={m.id} data-open={m.open ? 'true' : 'false'}>
              <div className="ob-item-head">
                <StateMark tone={m.open ? 'brand' : 'info'} word={m.word} />
                <h3 className="ob-h3">Meeting <span className="v-muted">called by {name(m.calledBy)}</span></h3>
              </div>
              <div className="ob-item-meta">
                <span className="ob-mono">{stamp(m.at)}</span>
                <span>at the table: {m.attendees.map((id) => name(id)).join(', ') || 'nobody'}</span>
                {m.closedAt ? <span>closed {stamp(m.closedAt)}</span> : null}
              </div>
              <p className="ob-item-text">{m.about || 'No subject was given.'}</p>
              {m.outcome ? <p className="ob-reason"><strong>What came of it:</strong> {m.outcome}</p> : null}
            </article>
          </li>
        ))}
      </ol>
    </section>
  )
}
