// What Rafiul sent that nobody has answered in time, for the CEO room.
//
// The rule for "waits too long" is the CLI's: bin/guards.mjs overdueFor, which prints the same
// items to the agents. It is copied, not imported, so the Next build never reaches outside
// dashboard/ (as in lib/body.ts); test/late.test.ts runs both over the same records and fails
// when they differ. Pure, and type-only imports: the test loads this file directly.

import type { Agent, Message, Run } from './types'

/** bin/guards.mjs NOTICE_MINUTES. */
export const NOTICE_MINUTES = 5

const norm = (v: unknown) => String(v ?? '').normalize('NFKC').replace(/[\p{Cf}\p{Cc}]/gu, '').trim().toLowerCase()
const HUMAN_NAMES = ['rafiul', 'human', 'owner', 'ceo', 'me']   // bin/answer-guard.mjs, copied

/** bin/guards.mjs isOpen: open until something marks it answered. A record without a state waits too. */
export const isOpenMessage = (m: Partial<Message> | null | undefined): boolean =>
  !!m && typeof m === 'object' && !m.answeredAt && !['answered', 'closed'].includes(norm(m.state))

/** Whole minutes since it was sent; null when nobody can read the date. */
export function waitedMinutes(m: Pick<Partial<Message>, 'at'>, now: number): number | null {
  const t = Date.parse(String(m.at))
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 60_000)) : null
}

/** His open items on one run, the oldest first. */
const openFromHim = (messages: Message[] | undefined): Message[] =>
  (messages ?? []).filter((m) => isOpenMessage(m) && HUMAN_NAMES.includes(norm(m.from)))
    .sort((x, y) => String(x.at || '').localeCompare(String(y.at || '')))

/** Those that have waited five minutes or more. One without a readable date counts: better shown than lost. */
export const overdueFromHim = (messages: Message[] | undefined, now: number): Message[] =>
  openFromHim(messages).filter((m) => (waitedMinutes(m, now) ?? Infinity) >= NOTICE_MINUTES)

type RunLike = Pick<Run, 'runId' | 'project' | 'messages'> & {
  phase?: Run['phase']; agents?: Pick<Agent, 'id' | 'name' | 'role' | 'state'>[]; control?: Partial<Run['control']> | null
}

export interface LateItem {
  key: string
  runId: string
  project: string
  /** null on a record that never had an id: there is no line to lead to, only the page. */
  messageId: string | null
  kind: 'order' | 'question'
  /** Who owes the answer, by name. */
  who: string
  /** Set when that person has finished: who can answer instead (the CLI lets the commander). */
  instead: string | null
  /** "6 minutes"; null when the date cannot be read. */
  waited: string | null
  text: string
}
export interface PausedRun { runId: string; project: string; open: number }

/**
 * What waits too long, over every run given, the oldest first. In a run that is done or stopped
 * nobody will answer, so nothing there is late. In a paused run nobody may work, so it is not
 * late either: such a run is named, with how many of his questions and orders are open on it.
 */
export function lateAnswers(runs: RunLike[], now: number): { late: LateItem[]; paused: PausedRun[] } {
  const found: { at: string; item: LateItem }[] = []
  const paused: PausedRun[] = []
  if (!now) return { late: [], paused }   // the clock has not started yet (useNow)
  for (const run of runs) {
    if (run.phase === 'done' || run.phase === 'stopped') continue   // lib/reports.ts runEnded
    const project = run.project || run.runId
    if (run.control?.paused) {
      const open = openFromHim(run.messages).length
      if (open) paused.push({ runId: run.runId, project, open })
      continue
    }
    overdueFromHim(run.messages, now).forEach((m, i) => {
      const to = run.agents?.find((a) => a.id === m.to)
      const over = to && (to.state === 'done' || to.state === 'failed')   // bin/guards.mjs FINISHED
      const min = waitedMinutes(m, now)
      found.push({
        at: String(m.at || ''),
        item: {
          key: `${run.runId}:${m.id ?? i}`, runId: run.runId, project, messageId: m.id ?? null,
          kind: m.kind === 'order' ? 'order' : 'question',
          who: to?.name || m.to || 'nobody by name',
          instead: over && to.role !== 'commander' ? run.agents?.find((a) => a.role === 'commander')?.name ?? null : null,
          waited: min === null ? null : waitWords(min),
          text: clip(m.question),
        },
      })
    })
  }
  found.sort((x, y) => x.at.localeCompare(y.at))
  return { late: found.map((f) => f.item), paused }
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** "6 minutes", "1 hour 5 minutes", "2 days 3 hours". */
export function waitWords(min: number): string {
  const h = Math.floor(min / 60), d = Math.floor(h / 24)
  const two = (a: string, rest: number, one: string) => (rest ? `${a} ${many(rest, one)}` : a)
  if (d) return two(many(d, 'day'), h % 24, 'hour')
  return h ? two(many(h, 'hour'), min % 60, 'minute') : many(min, 'minute')
}

/** How long a project has not been read, in words, once that is five minutes; null before, or when nobody knows. */
export function missingFor(readAt: string | null, now: number): string | null {
  const min = now && readAt ? waitedMinutes({ at: readAt }, now) : null
  return min !== null && min >= NOTICE_MINUTES ? waitWords(min) : null
}

/** The start of what he wrote. The Orders page has all of it. */
function clip(q: unknown): string {
  const t = String(q ?? '').replace(/\s+/g, ' ').trim()
  return t.length > 160 ? `${t.slice(0, 160).replace(/ [^ ]*$/, '').replace(/[.,;:]+$/, '')}…` : t
}

/** The line on the Orders page where the answer will appear. */
export const sentId = (messageId: string) => `sent-${messageId}`
export const answerHref = (runId: string, messageId: string | null): string =>
  `/orders?run=${encodeURIComponent(runId)}${messageId ? `#${encodeURIComponent(sentId(messageId))}` : ''}`
