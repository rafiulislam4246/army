// Somebody hired whom nobody has started: the one rule, for every page that shows a person.
//
// The rule is the CLI's: isUnstarted and startOwed in bin/guards.mjs, which `army obligations`
// lists and `army done` waits for. It is copied, not imported, so the Next build never reaches
// outside dashboard/ (as in lib/late.ts); test/not-started.test.ts runs both over every mix of
// the fields and fails when they differ. Pure, with type-only imports: the test loads this file.

import type { Agent, AgentState, Run } from './types'

type Person = Pick<Agent, 'id' | 'role' | 'state' | 'startedAt' | 'lastBeat' | 'reports' | 'hiredAt' | 'firstActAt' | 'notStarting'>
type RunLike<A extends Person = Person> = Pick<Run, 'handoffs' | 'runningAt'> & { agents?: A[] }

/** What a person reads in place of "Idle" or "Free". */
export const NOT_STARTED = 'Hired, not started yet'

/** bin/guards.mjs isUnstarted. The commander, and the supervisor, which is a program, are never waited for. */
export function isUnstarted(run: Pick<Run, 'handoffs'>, a: Person): boolean {
  if (a.id === 'supervisor' || a.role === 'commander' || a.state === 'done' || a.state === 'failed') return false
  return !a.startedAt && !a.lastBeat && !a.firstActAt && !(a.reports || []).length && !(run.handoffs || []).some((h) => h.from === a.id)
}

/** The words, in any phase. Without a hire date (every record before 31 Dec 2026) a person shows as before. */
export const notStarted = (run: Pick<Run, 'handoffs'>, a: Person): boolean => !!a.hiredAt && isUnstarted(run, a)

/** Why nobody will start them, when somebody has written it down. */
export const notStartedReason = (run: Pick<Run, 'handoffs'>, a: Person): string | null =>
  (notStarted(run, a) && a.notStarting?.reason) || null

/** Their state as the pages say it. */
export type ShownState = AgentState | 'not-started'
export const shownState = (run: Pick<Run, 'handoffs'>, a: Person): ShownState => (notStarted(run, a) ? 'not-started' : a.state)

/** The people the CLI lists as `start`: on a run that has begun, and with no written reason. */
export const startsOwed = <A extends Person>(run: RunLike<A>): A[] =>
  run.runningAt ? (run.agents ?? []).filter((a) => notStarted(run, a) && !a.notStarting?.reason) : []

/** The count of the words, for a line about a group; '' for none. Less those in the brackets, it is what the overview counts. */
export function unstartedWords(run: Pick<Run, 'handoffs'>, agents: Person[]): string {
  const n = agents.filter((a) => notStarted(run, a)).length
  const why = agents.filter((a) => notStartedReason(run, a)).length
  return n ? `${n} ${NOT_STARTED.toLowerCase()}${why ? ` (${why} with a written reason)` : ''}` : ''
}

/** The figure on the overview; null until the run has begun, when nobody is late to start. */
export function startTile(run: RunLike): { value: string; note: string } | null {
  if (!run.runningAt) return null
  const n = startsOwed(run).length
  const why = (run.agents ?? []).filter((a) => notStartedReason(run, a)).length
  // No hire date: the CLI does not count them, and nothing on the record says that they started.
  const undated = (run.agents ?? []).filter((a) => !a.hiredAt && isUnstarted(run, a)).length
  const have = (k: number) => (k === 1 ? 'has' : 'have')
  const unknown = `${have(undated)} no hire date, so it is not known here whether they were ever started`
  if (!n && !why) return { value: '0', note: undated ? `nobody is known to be waiting; ${undated} ${undated === 1 ? 'person' : 'people'} ${unknown}` : 'everybody hired on this run has started' }
  return { value: String(n), note: `on this run, waiting for the commander to start them${why ? `; ${why} more ${have(why)} a written reason` : ''}${undated ? `; ${undated} more ${unknown}` : ''}` }
}

/** The start of the reason, for a card. The person's panel has all of it. */
export const clipReason = (reason: string): string => {
  const t = reason.replace(/\s+/g, ' ').trim()
  return t.length > 160 ? `${t.slice(0, 160).replace(/ [^ ]*$/, '')}…` : t
}
