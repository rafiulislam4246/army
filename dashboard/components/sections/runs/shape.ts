// /runs shaping. Pure, so test/observe-activity-runs.test.js runs this same file.
// Input is the snapshot's runs (every runs/<id>/army.json on this machine).

interface RawRun {
  runId: string
  project?: string
  phase?: string
  createdAt?: string
  updatedAt?: string
  objective?: string
  agents?: unknown[]
  stats?: { done?: number; total?: number }
}

export interface RunRow {
  runId: string
  project: string
  objective: string | null
  phase: string
  phaseWord: string
  createdAt: string | null
  updatedAt: string | null
  agents: number
  tasks: string
  selected: boolean
  ended: boolean
}

export function phaseWord(phase: string | undefined | null): string {
  if (!phase) return 'unknown'
  return phase.replace(/-/g, ' ')
}

export function runRows(runs: RawRun[], selectedId: string | null): RunRow[] {
  return [...runs]
    .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
    .map((r) => {
      const total = r.stats?.total ?? 0
      return {
        runId: r.runId,
        project: r.project || r.runId,
        objective: r.objective || null,
        phase: r.phase ?? 'unknown',
        phaseWord: phaseWord(r.phase),
        createdAt: r.createdAt ?? null,
        updatedAt: r.updatedAt ?? null,
        agents: Array.isArray(r.agents) ? r.agents.length : 0,
        tasks: total ? `${r.stats?.done ?? 0} of ${total} tasks done` : 'no tasks yet',
        selected: r.runId === selectedId,
        ended: r.phase === 'done' || r.phase === 'stopped',
      }
    })
}
