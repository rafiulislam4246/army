// /activity shaping. Pure, so test/observe-activity-runs.test.js runs this same file.
// Input is runs/<run>/events.ndjson as the CLI wrote it, oldest first.

export type Level = 'info' | 'ok' | 'warn' | 'fail'

/** The word printed beside every dot, so the level never rests on colour (WCAG 1.4.1). */
export const LEVEL_WORD: Record<Level, string> = { info: 'info', ok: 'ok', warn: 'warning', fail: 'failed' }

export interface Ev { at: string; kind?: string; agent?: string | null; to?: string | null; level?: string; msg: string }

export interface ActivityRow { key: string; at: string; kind: string; agent: string | null; to: string | null; level: Level; levelWord: string; msg: string }

const isLevel = (l: unknown): l is Level => l === 'info' || l === 'ok' || l === 'warn' || l === 'fail'

export function activityRows(events: Ev[], filter: { agent?: string | null; level?: string | null } = {}): ActivityRow[] {
  return events
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e && typeof e.msg === 'string')
    .filter(({ e }) => !filter.agent || e.agent === filter.agent)
    .filter(({ e }) => !filter.level || (isLevel(e.level) ? e.level : 'info') === filter.level)
    .sort((a, b) => (a.e.at < b.e.at ? 1 : a.e.at > b.e.at ? -1 : b.i - a.i))
    .map(({ e, i }) => {
      const level: Level = isLevel(e.level) ? e.level : 'info'
      return { key: `${i}`, at: e.at, kind: e.kind || 'log', agent: e.agent ?? null, to: e.to ?? null, level, levelWord: LEVEL_WORD[level], msg: e.msg }
    })
}

export function agentsIn(events: Ev[]): { agent: string; n: number }[] {
  const n = new Map<string, number>()
  for (const e of events) if (e.agent) n.set(e.agent, (n.get(e.agent) ?? 0) + 1)
  return [...n.entries()].map(([agent, c]) => ({ agent, n: c })).sort((a, b) => b.n - a.n || a.agent.localeCompare(b.agent))
}
