// The reports of one person that nobody has ruled on yet, for the pages that show them.
//
// An agent files one report per task, so several can wait at once, and a newer one that is
// accepted says nothing about an older one. Never read only the last report on the list.
// Pure, so test/open-reports.test.ts runs this same file.

import type { Agent, AgentReport, Run } from './types'

/**
 * Not ruled on: the rule bin/ uses. The oldest records carry no verdict at all, and those wait too.
 * lib/office/ceo.ts, lib/office/movement.ts and components/shell/drawerModel.ts spell it out again,
 * because plain Node loads those files on their own and cannot follow an import without its extension.
 */
export const isOpenReport = (r: Pick<AgentReport, 'verdict'> | null | undefined): boolean =>
  !!r && (!r.verdict || r.verdict === 'submitted')

type RunPhase = { phase?: Run['phase'] }

/** A run that is done or stopped: nobody will rule on anything there any more, so nothing in it waits. */
export const runEnded = (run: RunPhase): boolean => run.phase === 'done' || run.phase === 'stopped'

/** This person's reports that wait on this run, in the order they were filed, the oldest first. */
export const openReports = (agent: Pick<Agent, 'reports'>, run: RunPhase): AgentReport[] =>
  runEnded(run) ? [] : (agent.reports ?? []).filter(isOpenReport)

/** How many reports lie on each head's desk. One without an addressee went to its author's own head. */
export function reportsPerHead(run: RunPhase & { agents?: Pick<Agent, 'reports' | 'reportsTo'>[] }): Record<string, number> {
  const out: Record<string, number> = {}
  for (const a of run.agents ?? []) {
    for (const r of openReports(a, run)) {
      const head = r.to ?? a.reportsTo
      if (head) out[head] = (out[head] ?? 0) + 1
    }
  }
  return out
}

/** Who has to rule on it, by name. Whoever is not on the run is Rafiul, as in the CEO room's count. */
export function reportWith(r: Pick<AgentReport, 'to'>, agent: Pick<Agent, 'reportsTo'>, run: Pick<Run, 'agents'>): string {
  const to = r.to ?? agent.reportsTo
  return run.agents.find((a) => a.id === to)?.name ?? 'you'
}

/** The titles of the tasks a report names, for one whose summary is not written for a reader. */
export function reportTasks(r: Pick<AgentReport, 'tasks'>, run: Pick<Run, 'tasks'>): string {
  return (r.tasks ?? []).map((id) => (run.tasks ?? []).find((t) => t.id === id)?.title).filter(Boolean).join('; ')
}

/** Its last reports, and any older one that still waits. */
export function lastAndOpen(agent: Pick<Agent, 'reports'>, n: number): AgentReport[] {
  const all = agent.reports ?? []
  return all.filter((r, i) => i >= all.length - n || isOpenReport(r))
}

/** "1 of 3" for the work that waits now, one for each report; else for the last work ruled on. null when never written down. */
export function roundsText(agent: Pick<Agent, 'reports'>, run: RunPhase): string | null {
  const has = (r: AgentReport) => typeof r.round === 'number'
  const open = openReports(agent, run).filter(has)
  const shown = open.length ? open : (agent.reports ?? []).filter(has).slice(-1)
  if (!shown.length) return null
  return shown.map((r) => `${r.round} of 3`).join(', ') + (shown.length > 1 ? ', one for each report that waits' : '')
}
