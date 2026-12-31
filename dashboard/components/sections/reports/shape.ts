// /reports shaping. Pure, no imports beyond types, so test/observe-reports.test.js
// runs this same file under Node's type stripping.
//
// What a report record holds (bin/army.mjs `report` and `verdict`):
//   claimEvidence  the staff agent's own claim, written when it filed
//   evidence       the staff claim until a head rules; after a verdict, the head's rerun
//   round          send-backs so far; a send-back adds one, so a sent-back report
//                  already carries the round it opened (round 3 goes to Rafiul)

export type ReportStatus = 'waiting' | 'accepted' | 'sent-back' | 'superseded' | 'unchecked'

export const STATUS_WORD: Record<ReportStatus, string> = {
  waiting: 'Waiting to be checked',
  accepted: 'Checked and accepted',
  'sent-back': 'Sent back for changes',
  superseded: 'Replaced by a newer one',
  unchecked: 'Never checked',
}

export interface RawReport {
  at?: string
  to?: string | null
  summary?: string
  evidence?: string
  claimEvidence?: string
  verdict?: string
  round?: number
  verifiedBy?: string | null
  reason?: string
  supersededAt?: string
}

interface RawAgent { id: string; name?: string; reports?: RawReport[] }
interface RawRun { phase?: string; agents?: RawAgent[] }

export interface ReportRow {
  key: string
  agentId: string
  agentName: string
  to: string | null
  at: string
  summary: string
  status: ReportStatus
  statusWord: string
  verdict: string
  round: number
  roundLabel: string
  /** The staff claim. null when empty, or when a ruled report predates claimEvidence. */
  claim: string | null
  /** Why claim is null: the record predates claimEvidence, or nothing was filed. */
  claimMissing: 'not-kept' | 'none-filed' | null
  /** The head's own rerun. null until a head rules. */
  head: string | null
  verifiedBy: string | null
  reason: string | null
}

export function reportStatus(verdict: string | undefined | null): ReportStatus {
  if (verdict === 'accepted') return 'accepted'
  if (verdict === 'changes-requested' || verdict === 'rejected') return 'sent-back'
  if (verdict === 'superseded') return 'superseded'
  return 'waiting'
}

const text = (s: unknown): string | null => (typeof s === 'string' && s.trim() ? s : null)

export function reportRows(run: RawRun | null | undefined): ReportRow[] {
  const rows: ReportRow[] = []
  const ended = run?.phase === 'done' || run?.phase === 'stopped'   // lib/reports.ts runEnded: nothing waits there
  for (const a of run?.agents ?? []) {
    const reports = Array.isArray(a.reports) ? a.reports : []
    reports.forEach((r, i) => {
      const filed = reportStatus(r.verdict)
      const status = ended && filed === 'waiting' ? 'unchecked' : filed
      const ruled = status === 'accepted' || status === 'sent-back'
      const round = typeof r.round === 'number' ? r.round : 0
      const claim = r.claimEvidence !== undefined ? text(r.claimEvidence) : ruled ? null : text(r.evidence)
      rows.push({
        key: `${a.id}#${i}`,
        agentId: a.id,
        agentName: a.name || a.id,
        to: r.to ?? null,
        at: r.at ?? '',
        summary: r.summary ?? '',
        status,
        statusWord: STATUS_WORD[status],
        verdict: r.verdict ?? 'submitted',
        round,
        roundLabel: status === 'sent-back' ? `round ${round} of 3` : `round ${round}`,
        claim,
        claimMissing: claim ? null : r.claimEvidence === undefined && ruled ? 'not-kept' : 'none-filed',
        head: ruled ? text(r.evidence) : null,
        verifiedBy: ruled ? (r.verifiedBy ?? null) : null,
        reason: text(r.reason),
      })
    })
  }
  return rows.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0))
}

export function reportCounts(rows: { status: ReportStatus }[]): Record<Exclude<ReportStatus, 'unchecked'>, number> & { total: number; unchecked?: number } {
  const c: ReturnType<typeof reportCounts> = { waiting: 0, accepted: 0, 'sent-back': 0, superseded: 0, total: 0 }
  for (const r of rows) { c[r.status] = (c[r.status] ?? 0) + 1; c.total += 1 }
  return c
}
