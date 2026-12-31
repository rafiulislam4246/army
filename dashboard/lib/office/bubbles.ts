// Whose name bubble shows over the office floor (Rafiul, 30 December): everyone, only the
// people working, or nobody. Pure.
//
// This is WHICH bubbles are drawn. Where a label sits is LabelMode in labels.ts, a separate
// setting. Room plates, the wall clock and the CEO door lamp are not people: they never
// pass through here.
//
// Erasable TypeScript only: test/office-bubbles.test.js imports this file directly.

import type { AgentFrame } from './movement'

export type BubblesShown = 'everyone' | 'working' | 'nobody'

export const BUBBLE_CHOICES: { id: BubblesShown; label: string }[] = [
  { id: 'everyone', label: 'Everyone' },
  { id: 'working', label: 'Working only' },
  { id: 'nobody', label: 'Nobody' },
]

const KEY = 'army.office.bubbles'

/** The remembered choice. The store is passed as a function: reading window.localStorage can itself throw. */
export function readShown(store: () => Pick<Storage, 'getItem'>): BubblesShown {
  try {
    const kept = store().getItem(KEY)
    return BUBBLE_CHOICES.find((c) => c.id === kept)?.id ?? 'everyone'
  } catch { return 'everyone' }
}

export function saveShown(store: () => Pick<Storage, 'setItem'>, shown: BubblesShown): void {
  try { store().setItem(KEY, shown) } catch { /* works for this visit, not remembered */ }
}

/**
 * Working right now: state working or verifying, at the desk, in a meeting or on a walk.
 * Not working, whatever the state says:
 *   - 'quiet', a "working" agent silent for 20 minutes (movement.ts restPose);
 *   - at a head's desk with a report, or in the CEO room with an ask. Their own bubble says
 *     "waiting for a ruling" / "waiting for you".
 */
export function isWorking(f: Pick<AgentFrame, 'state' | 'pose' | 'at'> | undefined): boolean {
  if (!f || f.pose === 'quiet' || f.at === 'head' || f.at === 'ceo') return false
  return f.state === 'working' || f.state === 'verifying'
}

export function bubblesFor<T extends { agentId: string }>(shown: BubblesShown, anchors: T[], agents: Record<string, AgentFrame>): T[] {
  if (shown === 'everyone') return anchors
  if (shown === 'nobody') return []
  return anchors.filter((a) => isWorking(agents[a.agentId]))
}

/** "a report", or how many when several wait: with whom, when they are not all with one head. */
export function rulingWord(f: Pick<AgentFrame, 'head' | 'reportsWith'>, nameOf: (id: string) => string): string {
  const n = f.reportsWith?.length ?? 0
  const heads = [...new Set(n ? f.reportsWith : [f.head!])].map(nameOf)
  const who = heads.length > 1 ? `${heads.slice(0, -1).join(', ')} and ${heads.at(-1)}` : heads[0]
  return `${n > 1 ? `${n} reports` : 'report'} with ${who}, waiting for a ruling`
}

/**
 * A person whose report waits for a ruling says so on every floor. A floor can only stand
 * them at a head's desk it has; on a department floor whose head sits elsewhere they stay
 * at their own desk, and People.tsx labelAnchors gives them their state word. The words and
 * the "waiting" look come from the frame instead. Nobody is moved.
 */
export function withRulingWords<T extends { agentId: string; word: string; pose: string }>(
  anchors: T[], agents: Record<string, AgentFrame>, nameOf: (id: string) => string,
): T[] {
  return anchors.map((a) => {
    const f = agents[a.agentId]
    return f?.at === 'head' && f.head ? { ...a, word: rulingWord(f, nameOf), pose: 'waiting' } : a
  })
}
