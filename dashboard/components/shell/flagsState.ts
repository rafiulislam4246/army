// What the shell knows about the supervisor's record for the run in front.
// Pure, so test/shell-flags-state.test.js runs this same file.
//
// Four states, never folded into one nullable number:
//   loading  the request has not answered yet
//   failed   it failed or was blocked; `why` says how
//   none     the API answered and says no scan of this run exists
//   ok       the newest scan's issue count (latestScan, the rule /flags uses)

export type FlagsState =
  | { state: 'loading' }
  | { state: 'failed'; why: string }
  | { state: 'none' }
  | { state: 'ok'; issues: number; ticks: number | null }

export interface FlagsResponse {
  ok: boolean
  status: number
  error: string | null
  body: { present?: boolean; scan?: { issues?: unknown; ticks?: unknown } | null } | null
}

export function flagsFrom(r: FlagsResponse): FlagsState {
  if (!r.ok) {
    const why = r.error ? r.error : `the server answered ${r.status}`
    return { state: 'failed', why }
  }
  const scan = r.body?.scan
  if (scan === null || scan === undefined) {
    // Only a well-formed answer may say "no scan": a body without the field is a failure.
    if (r.body && ('scan' in r.body || r.body.present === false)) return { state: 'none' }
    return { state: 'failed', why: 'the answer had no scan field' }
  }
  if (typeof scan.issues !== 'number') return { state: 'failed', why: 'the scan had no issue count' }
  return { state: 'ok', issues: scan.issues, ticks: typeof scan.ticks === 'number' ? scan.ticks : null }
}

export function flagsTile(s: FlagsState): { value: string; note: string } {
  switch (s.state) {
    case 'loading': return { value: '…', note: "reading the supervisor's record" }
    case 'failed': return { value: '?', note: `could not read the supervisor's record: ${s.why}` }
    case 'none': return { value: 'none', note: 'the supervisor has not scanned this run' }
    case 'ok': return { value: String(s.issues), note: `in the supervisor's latest scan${s.ticks !== null ? `, ${s.ticks} scans so far` : ''}` }
  }
}

/** The sidebar badge: a real count, a marked unknown, or absent. Never a silent gap while loading. */
export function flagsBadge(s: FlagsState): { value: string; label: string; tone: 'count' | 'unknown' } | null {
  switch (s.state) {
    case 'loading': return { value: '…', label: "reading the supervisor's record", tone: 'unknown' }
    case 'failed': return { value: '?', label: `could not read the supervisor's record: ${s.why}`, tone: 'unknown' }
    case 'none': return null
    case 'ok': return s.issues > 0 ? { value: String(s.issues), label: `${s.issues} caught in the supervisor's latest scan`, tone: 'count' } : null
  }
}
