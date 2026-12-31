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

/**
 * The run in front. Every page reads it and every control writes to it, so it never moves by
 * itself: not when another run is updated, not when this one ends, and not when this one is
 * missing from a snapshot (`held`, the copy last shown, stays). Only a pick of his moves it.
 * Without a pick and with nothing shown yet, a fresh tab starts on defaultRunId.
 */
export function frontRun<R extends RunLite>(runs: R[], picked: string | null, held: R | null): R | null {
  const find = (id: string | null) => (id ? runs.find((r) => r.runId === id) : undefined)
  return find(picked) ?? (held ? find(held.runId) ?? held : find(defaultRunId(runs)) ?? null)
}

/** Once the run in front has ended: a running one the page may offer. It never goes there by itself. */
export function offerInstead<R extends RunLite>(runs: R[], front: RunLite | null): R | null {
  if (front?.phase !== 'done' && front?.phase !== 'stopped') return null
  const next = runs.find((r) => r.runId === defaultRunId(runs))
  return next && next.phase === 'running' && next.runId !== front.runId ? next : null
}

/** /board/<dept>/<runId> names its run; any other path names none. */
export function runIdFromPath(pathname: string): string | null {
  const m = /^\/board\/[^/]+\/([^/?#]+)/.exec(pathname)
  if (!m) return null
  try { return decodeURIComponent(m[1]) } catch { return m[1] }
}
