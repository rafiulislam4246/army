import type { Agent, Run } from '@/lib/types'
import { isStaleAgent } from '@/lib/format'
import { notStarted, unstartedWords } from '@/lib/started'

// Words, not dots: "2 working · 1 done". Colour never carries state alone.

const ORDER: Agent['state'][] = ['working', 'verifying', 'waiting', 'blocked', 'failed', 'idle', 'done']

export function stateWords(agents: Agent[], now: number, run: Pick<Run, 'handoffs'>): string {
  const counts = new Map<string, number>()
  let silent = 0
  for (const a of agents) {
    if (notStarted(run, a)) continue
    if (now && isStaleAgent(a, now)) { silent++; continue }
    counts.set(a.state, (counts.get(a.state) ?? 0) + 1)
  }
  const parts = ORDER.filter((s) => counts.get(s)).map((s) => `${counts.get(s)} ${s}`)
  if (silent) parts.push(`${silent} silent`)
  const unstarted = unstartedWords(run, agents)
  if (unstarted) parts.push(unstarted)
  return parts.join(' · ') || 'nobody'
}

export const PHASE_WORD: Record<Run['phase'], string> = {
  intake: 'Intake',
  recon: 'Recon',
  design: 'Design',
  'awaiting-go': 'Awaiting go',
  running: 'Running',
  verify: 'Verifying',
  report: 'Reporting',
  done: 'Done',
  stopped: 'Stopped',
}

export const deptHref = (dept: string) => `/board/${encodeURIComponent(dept)}`
export const projectHref = (dept: string, runId: string) => `/board/${encodeURIComponent(dept)}/${encodeURIComponent(runId)}`
