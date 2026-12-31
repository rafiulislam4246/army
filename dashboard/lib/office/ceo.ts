// r2-office-fs: the CEO room, where things that need Rafiul arrive. Pure.
//
// What is waiting for him, for the project filter in force:
//   - every open ask (approvals.json, state "open"), and
//   - every report waiting for his eyes: each report nobody has ruled on, also when the
//     same agent filed a newer one (one per task), addressed to nobody on the run's roster (to null, "rafiul", or an id
//     not on the run), or filed by an agent whose reportsTo is null. Reports to heads
//     are the heads' to rule on and do not count here. staff-drill's drawer marks the
//     same set in its Reports tab, so the door count and the drawer agree.
//
// The count on the door is asks + reports. Zero shows no badge at all (ceoBadge).
//
// The walk (ceoTrips, a MoreTrips for movement.ts scheduleTrips):
//   ask event    + an approvals record for it  -> the asker walks desk -> CEO room
//   answer event + the record it answered      -> the asker walks CEO room -> desk
// Refused answers, unknown agents and asks with no record move nobody. While the ask is
// open the agent stands in the room (movement.ts waitingAtCeo). Every walk is one real
// event; nothing here keeps a timer.
//
// Erasable TypeScript only, type-only imports: test/office-ceo.test.js imports this file
// directly under Node's type stripping.

import type { Agent, AgentReport, ApprovalItem, ArmyEvent, Run } from '../types'
import type { TripSpec } from './movement'

/** The walk to and from the CEO room: the same pace as a report walk. */
export const CEO_MS = 4200

/** How close (ms) an ask/answer event and its approvals record must be to pair. */
const PAIR_MS = 5_000

export type DrawerTab = 'approvals' | 'reports' | 'orders' | 'conversation'
export interface DrawerTarget { tab: DrawerTab; itemId: string | null }

export interface CeoAsk { id: string; runId: string; agent: string | null; at: string; risky: boolean; question: string }
export interface CeoReport { id: string; runId: string; agentId: string; at: string; summary: string }

export interface CeoQueue {
  count: number
  risky: number
  /** Oldest first. */
  asks: CeoAsk[]
  /** Newest first. */
  reports: CeoReport[]
  /** What a click on the room opens: the oldest ask, else the newest report, else null. */
  target: DrawerTarget | null
}

type RunLike = Pick<Run, 'runId' | 'agents' | 'approvals'> & { phase?: Run['phase'] }

/** The drawer's id for a report: `${runId}:${agentId}:${at}`. */
export function reportItemId(runId: string, agentId: string, at: string): string {
  return `${runId}:${agentId}:${at}`
}

/** This agent's reports that wait for Rafiul (see the header), in the order they were filed. */
export function waitingReports(agent: Pick<Agent, 'reportsTo' | 'reports'>, roster: Pick<Agent, 'id'>[]): AgentReport[] {
  return (agent.reports ?? []).filter((r) => r && (!r.verdict || r.verdict === 'submitted') // lib/reports.ts isOpenReport
    && (!r.to || !roster.some((a) => a.id === r.to) || agent.reportsTo == null))
}

/**
 * Everything waiting for him. `filter`: undefined = the run in front (`thisRunId`),
 * a runId = that run, null = every run given.
 */
export function ceoQueue(runs: RunLike[], filter: string | null | undefined, thisRunId: string | null): CeoQueue {
  const want = filter === undefined ? thisRunId : filter
  const picked = runs.filter((r) => want === null || r.runId === want)
  const asks: CeoAsk[] = []
  const reports: CeoReport[] = []
  for (const run of picked) {
    for (const a of (run.approvals ?? []) as ApprovalItem[]) {
      if (!a || a.state !== 'open') continue
      asks.push({ id: a.id, runId: run.runId, agent: a.agent ?? null, at: a.at, risky: !!a.risky, question: a.question })
    }
    if (run.phase === 'done' || run.phase === 'stopped') continue   // lib/reports.ts runEnded: no report waits there
    const roster = run.agents ?? []
    for (const ag of roster) {
      for (const r of waitingReports(ag, roster)) reports.push({ id: reportItemId(run.runId, ag.id, r.at), runId: run.runId, agentId: ag.id, at: r.at, summary: r.summary })
    }
  }
  asks.sort((x, y) => String(x.at).localeCompare(String(y.at)) || x.id.localeCompare(y.id))
  reports.sort((x, y) => String(y.at).localeCompare(String(x.at)))
  const target: DrawerTarget | null = asks.length
    ? { tab: 'approvals', itemId: asks[0].id }
    : reports.length ? { tab: 'reports', itemId: reports[0].id } : null
  return { count: asks.length + reports.length, risky: asks.filter((a) => a.risky).length, asks, reports, target }
}

/** The text on the door. Zero is a quiet room: no badge, never "0". */
export function ceoBadge(count: number): string | null {
  return count > 0 ? String(count) : null
}

/** A click on an agent waiting in the CEO room: that agent's own oldest open ask. */
export function ceoItemFor(run: Pick<Run, 'approvals'>, agentId: string): DrawerTarget | null {
  const mine = ((run.approvals ?? []) as ApprovalItem[])
    .filter((a) => a && a.state === 'open' && a.agent === agentId)
    .sort((x, y) => String(x.at).localeCompare(String(y.at)))
  return mine.length ? { tab: 'approvals', itemId: mine[0].id } : null
}

/** The walk an ask or answer event implies, paired with its approvals record. */
export function ceoTrips(ev: ArmyEvent, run: Pick<Run, 'agents' | 'approvals'>): TripSpec[] {
  const at = Date.parse(ev.at)
  if (!Number.isFinite(at) || !ev.agent) return []
  if (ev.kind !== 'ask' && ev.kind !== 'answer') return []
  if (!(run.agents ?? []).some((a) => a.id === ev.agent)) return []
  const items = ((run.approvals ?? []) as ApprovalItem[]).filter((a) => a && a.agent === ev.agent)
  const cause = { kind: ev.kind, at: ev.at, msg: ev.msg }
  if (ev.kind === 'ask') {
    const rec = items.some((a) => Math.abs(Date.parse(a.at) - at) <= PAIR_MS)
    if (!rec) return []
    return [{ kind: 'to-ceo', agent: ev.agent, from: `desk:${ev.agent}`, to: 'room:ceo', carrying: null, durationMs: CEO_MS, eventAt: at, cause }]
  }
  if (ev.level === 'fail') return [] // a REFUSED answer closes nothing
  const rec = items.some((a) => a.state === 'answered' && a.answeredAt && Math.abs(Date.parse(a.answeredAt) - at) <= PAIR_MS)
  if (!rec) return []
  return [{ kind: 'from-ceo', agent: ev.agent, from: 'room:ceo', to: `desk:${ev.agent}`, carrying: null, durationMs: CEO_MS, eventAt: at, cause }]
}
