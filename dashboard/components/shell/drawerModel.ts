// The office drawer's data rules. Pure, so test/office-drawer.test.js runs this same file.
//
// The project filter is the one Departments uses: a project is a run.
//   undefined  the run in the picker
//   '<runId>'  that run
//   null       every run on the machine
// staff-office's OfficeView takes the same value as `projectFilter`, so the CEO door
// count and the drawer's tab counts read the same set.

export type DrawerTab = 'approvals' | 'orders' | 'reports'
export const DRAWER_TABS: DrawerTab[] = ['approvals', 'orders', 'reports']

export function parseDrawerTab(v: string | null | undefined): DrawerTab {
  return v === 'orders' || v === 'reports' ? v : 'approvals'
}

interface RunLike { runId: string }

export function runsInFilter<R extends RunLike>(runs: R[], pickedId: string | null, filter: string | null | undefined): R[] {
  if (filter === null) return runs
  const id = filter === undefined ? pickedId : filter
  return runs.filter((r) => r.runId === id)
}

interface AskLike { id: string; runId: string; at?: string }

/** Open asks for the runs in the filter, the oldest first, with `topId` lifted to the top. */
export function asksForDrawer<A extends AskLike>(asks: A[], runs: RunLike[], topId: string | null): A[] {
  const ids = new Set(runs.map((r) => r.runId))
  const list = asks.filter((a) => ids.has(a.runId)).sort((x, y) => String(x.at ?? '').localeCompare(String(y.at ?? '')))
  const i = topId ? list.findIndex((a) => a.id === topId) : -1
  if (i > 0) list.unshift(...list.splice(i, 1))
  return list
}

interface AgentLike { id: string; reportsTo?: string | null; reports?: { verdict?: string | null; to?: string | null }[] }

/**
 * Reports waiting for Rafiul (the rule agreed with staff-office): an agent's latest report
 * is 'submitted' and goes to nobody on the roster, or its author reports to nobody.
 * Reports to a head are the head's to rule on and do not count.
 */
export function waitingReportCount(runs: { agents?: AgentLike[] }[]): number {
  let n = 0
  for (const run of runs) {
    const roster = new Set((run.agents ?? []).map((a) => a.id))
    for (const a of run.agents ?? []) {
      const last = a.reports?.[a.reports.length - 1]
      if (!last || last.verdict !== 'submitted') continue
      if (!a.reportsTo || !last.to || !roster.has(last.to)) n++
    }
  }
  return n
}
