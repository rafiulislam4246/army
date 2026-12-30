// r3-meeting (staff-life): the meetings on a run, as /reports and the office drawer's
// Reports tab list them. Pure, type-only imports, so test/meeting-view.test.js runs this
// same file under Node's type stripping.
//
// Source: army.json meetings[], written by `army meeting` and closed by
// `army meeting:close` (bin/meeting-lib.mjs). A meeting that leaves no record did not
// happen, so every one is listed, open first, then newest first.

import type { Meeting } from '@/lib/types'

export interface MeetingRow {
  id: string
  open: boolean
  /** The state in words, never colour alone (WCAG 1.4.1). */
  word: string
  at: string
  about: string
  calledBy: string
  /** Everyone at the table, caller first. */
  attendees: string[]
  outcome: string | null
  closedAt: string | null
}

export function meetingRows(run: { meetings?: unknown } | null | undefined): MeetingRow[] {
  const list = Array.isArray(run?.meetings) ? (run!.meetings as Partial<Meeting>[]) : []
  return list
    .filter((m): m is Partial<Meeting> & { id: string } => !!m && typeof m.id === 'string')
    .map((m) => {
      const open = m.state === 'open'
      return {
        id: m.id,
        open,
        word: open ? 'In the meeting room now' : 'Closed',
        at: String(m.at ?? ''),
        about: String(m.about ?? ''),
        calledBy: String(m.calledBy ?? ''),
        attendees: Array.isArray(m.attendees) ? m.attendees.map(String) : [],
        outcome: typeof m.outcome === 'string' ? m.outcome : null,
        closedAt: typeof m.closedAt === 'string' ? m.closedAt : null,
      }
    })
    .sort((a, b) => Number(b.open) - Number(a.open) || b.at.localeCompare(a.at))
}
