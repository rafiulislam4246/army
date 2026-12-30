// Client-safe formatting. One number format across the screen.

import type { Agent, AgentRole } from './types'

export const ROLE_ORDER: AgentRole[] = ['commander', 'manager', 'tech-head', 'qa', 'staff']

export const TIER_LABEL: Record<AgentRole, string> = {
  commander: 'Commander',
  manager: 'Manager',
  'tech-head': 'Technical head',
  qa: 'Verification',
  staff: 'Staff',
}

export function rankOf(agent: Agent): number {
  const i = ROLE_ORDER.indexOf(agent.role)
  return i === -1 ? ROLE_ORDER.length : i
}

/** Counts down to an ISO deadline. Returns the text and whether it is late. */
export function timeLeft(etaAt: string | null, now: number): { text: string; late: boolean } {
  if (!etaAt) return { text: '—', late: false }
  const ms = new Date(etaAt).getTime() - now
  if (Number.isNaN(ms)) return { text: '—', late: false }
  if (ms < 0) {
    const over = Math.max(1, Math.round(-ms / 60000))
    return { text: `over by ${over}m`, late: true }
  }
  const total = Math.floor(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  if (m >= 60) {
    const h = Math.floor(m / 60)
    return { text: `${h}h ${m % 60}m`, late: false }
  }
  return { text: `${m}m ${String(s).padStart(2, '0')}s`, late: false }
}

/** How long ago an ISO stamp was, as a short mono string. */
export function since(at: string | null, now: number): string {
  if (!at) return 'never'
  const ms = now - new Date(at).getTime()
  if (Number.isNaN(ms)) return 'never'
  if (ms < 45000) return 'just now'
  const m = Math.round(ms / 60000)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

/** Elapsed since a start stamp, as `1h 24m` or `6m`. */
export function elapsed(from: string | null, now: number): string {
  if (!from) return '—'
  const ms = now - new Date(from).getTime()
  if (Number.isNaN(ms) || ms < 0) return '—'
  const m = Math.floor(ms / 60000)
  if (m < 60) return `${m}m`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

export function clockOf(at: string): string {
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return '--:--:--'
  return d.toLocaleTimeString('en-GB', { hour12: false })
}

export function stampOf(at: string | null): string {
  if (!at) return '—'
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('en-GB', { hour12: false })
}

export const ON_DUTY = new Set(['working', 'verifying', 'waiting', 'blocked'])

/**
 * Silence is one rule, and it decides both the picture and the figures.
 *
 * The CLI writes `lastBeat` on every state change and never expires anything,
 * so a terminal killed mid-run leaves its agents frozen at `working` for ever,
 * ETA countdowns and all. Past this window we stop treating the stored state
 * as evidence: the unit dims on the wall, and it drops out of every on-duty
 * figure. A bright `8` beside eight faded units would be the worst kind of
 * wrong, so the same threshold has to drive both.
 */
export const STALE_AFTER_MIN = 10

export function minutesSilent(lastBeat: string | null, now: number): number | null {
  if (!lastBeat || !now) return null
  const m = (now - new Date(lastBeat).getTime()) / 60000
  return Number.isFinite(m) ? Math.max(0, m) : null
}

export function isStale(lastBeat: string | null, now: number): boolean {
  const m = minutesSilent(lastBeat, now)
  return m !== null && m >= STALE_AFTER_MIN
}

/** On duty means a live state AND a beat recent enough to believe it. */
export function isOnDuty(agent: Agent, now: number): boolean {
  return ON_DUTY.has(agent.state) && !isStale(agent.lastBeat, now)
}

/**
 * Stale only means a claim we no longer believe. An agent that finished is
 * quiet because it is over, not because its session died, so `done` and
 * `failed` are never stale however long ago they last spoke.
 */
export function isStaleAgent(agent: Agent, now: number): boolean {
  return ON_DUTY.has(agent.state) && isStale(agent.lastBeat, now)
}

/** On duty, and how many were dropped for going quiet — both get shown. */
export function dutyCount(agents: Agent[], now: number): { onDuty: number; stale: number } {
  let onDuty = 0
  let stale = 0
  for (const a of agents) {
    if (!ON_DUTY.has(a.state)) continue
    if (isStale(a.lastBeat, now)) stale++
    else onDuty++
  }
  return { onDuty, stale }
}
