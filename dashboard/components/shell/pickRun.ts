// Which run the shell puts in front. Pure, so test/shell-run-picker.test.js runs
// this same file.

interface RunLite { runId: string; phase: string; updatedAt: string }

/** A fresh session: the newest run that is running and is not a throwaway, else the newest run. */
export function defaultRunId(runs: RunLite[]): string | null {
  if (!runs.length) return null
  const byUpdate = [...runs].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  const live = byUpdate.find((r) => r.phase === 'running' && !r.runId.endsWith('-throwaway'))
  return (live ?? byUpdate[0]).runId
}

/** /board/<dept>/<runId> names its run; any other path names none. */
export function runIdFromPath(pathname: string): string | null {
  const m = /^\/board\/[^/]+\/([^/?#]+)/.exec(pathname)
  if (!m) return null
  try { return decodeURIComponent(m[1]) } catch { return m[1] }
}
