// The Conversation tab's rules, without a page: who can be picked, which conversation comes
// first, and who said a turn. Pure, and type-only imports, so
// test/thread-here.test.ts runs this same file.

import type { Run, ThreadLine, Turn } from '@/lib/types'

/** A person's name by employee id, or null when nobody knows it. */
export type NameOf = (employeeId: string) => string | null

export interface Person { id: string; name: string; title: string }

/**
 * Everybody on these projects, each employee once, then everybody he already has a conversation
 * with. The supervisor is a program. Somebody without an employee id is listed apart: a
 * conversation is kept under that id.
 */
export function peopleToPick(runs: Pick<Run, 'runId' | 'agents'>[], threads: Pick<ThreadLine, 'with'>[], nameOf: NameOf): { people: Person[]; without: { key: string; name: string }[] } {
  const people = new Map<string, Person>()
  const without: { key: string; name: string }[] = []
  for (const run of runs) {
    for (const a of run.agents) {
      if (a.id === 'supervisor') continue
      if (!a.employeeId) without.push({ key: `none:${run.runId}:${a.id}`, name: a.name || a.id })
      else if (!people.has(a.employeeId)) people.set(a.employeeId, { id: a.employeeId, name: a.name || a.id, title: a.title ?? '' })
    }
  }
  for (const t of threads) if (!people.has(t.with)) people.set(t.with, { id: t.with, name: nameOf(t.with) ?? t.with, title: '' })
  return { people: [...people.values()], without }
}

/** The one last spoken in on top. Those where nothing was said come last, the newest of them first. */
export const byLastSpoken = (threads: ThreadLine[]): ThreadLine[] =>
  [...threads].sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? '') || b.id.localeCompare(a.id))

/**
 * Who said it: the speaker's own name, whoever the conversation is with. When the commander played
 * somebody's part, that is said too, in the words of section 3 of the plan.
 */
export function spokenBy(turn: Pick<Turn, 'by'>, nameOf: NameOf, runs: Pick<Run, 'runId' | 'agents'>[]): { who: string; his: boolean; note: string | null } {
  const by = turn.by as Partial<Extract<Turn['by'], { person: 'agent' }>> | { person: 'rafiul' } | undefined
  if (by?.person === 'rafiul') return { who: 'You', his: true, note: null }
  if (by?.person !== 'agent') return { who: 'The record does not say who', his: false, note: null }
  const agent = runs.find((r) => r.runId === by.runId)?.agents.find((a) => a.id === by.agentId)
  const who = (by.employeeId ? nameOf(by.employeeId) : null) ?? agent?.name ?? by.agentId ?? 'Somebody without a name'
  return { who, his: false, note: by.playedBy ? `answered by the commander’s session, as ${agent?.role === 'manager' ? 'manager' : who}` : null }
}

/**
 * The line about who is there. The feed does not carry the sign-ins of `army thread:wait` yet, so
 * nothing is said of anybody: not that they are here, and not that nobody is.
 */
export const whoIsThere = (hisIsLast: boolean): string =>
  `${hisIsLast ? 'Saved. ' : ''}This page cannot show yet who is here.`
