// What the run picker knows. Pure, so test/shell-batch6.test.js runs this same file.
//   loading  no snapshot yet and the feed has not failed
//   failed   no snapshot yet and the feed reported an error
//   none     a snapshot arrived and it lists no runs
//   ok       a snapshot with runs

export type RunsState = 'loading' | 'failed' | 'none' | 'ok'

export function runsState(f: { lastUpdate: number; connected: boolean; failedAt: number | null; count: number }): RunsState {
  if (!f.lastUpdate) return f.failedAt ? 'failed' : 'loading'
  return f.count ? 'ok' : 'none'
}

export function pickerLabel(s: RunsState): string {
  switch (s) {
    case 'loading': return 'Reading the runs…'
    case 'failed': return 'Could not read the runs: the live feed has not answered in 10 s'
    case 'none': return 'No runs on this machine'
    case 'ok': return ''
  }
}
