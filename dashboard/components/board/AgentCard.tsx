'use client'

import {
  Check, FileQuestion, Boxes, Building2, Calculator, CircleDashed, Compass, Cpu, Database, Handshake,
  Landmark, LifeBuoy, Megaphone, PenTool, Scale, Settings2, Users, type LucideIcon,
} from 'lucide-react'
import type { Agent } from '@/lib/types'
import type { BoardDeptId } from '@/lib/board'
import { monogram } from '@/lib/board'
import { useAskReport } from '@/components/agent/askReport'
import { isStaleAgent, minutesSilent, since, timeLeft, TIER_LABEL } from '@/lib/format'

/** One glyph per department. Hue is not used to tell departments apart. */
export const DEPT_GLYPH: Record<BoardDeptId, LucideIcon> = {
  executive: Landmark,
  'finance-and-accounting': Calculator,
  sales: Handshake,
  marketing: Megaphone,
  'business-development': Compass,
  product: Boxes,
  engineering: Cpu,
  design: PenTool,
  'data-and-analytics': Database,
  'customer-success-and-support': LifeBuoy,
  operations: Settings2,
  'people-hr': Users,
  'legal-and-compliance': Scale,
  'administration-front-office': Building2,
  unassigned: CircleDashed,
}

const STATE_WORD: Record<Agent['state'], string> = {
  idle: 'Idle',
  working: 'Working',
  verifying: 'Verifying',
  blocked: 'Blocked',
  waiting: 'Waiting',
  done: 'Done',
  failed: 'Failed',
}

/** The status as words. Colour only repeats it, never carries it alone (WCAG 1.4.1). */
export function statusOf(agent: Agent, now: number): { word: string; lamp: string } {
  if (isStaleAgent(agent, now)) {
    const m = Math.round(minutesSilent(agent.lastBeat, now) ?? 0)
    return { word: `Silent ${m}m, last said ${STATE_WORD[agent.state].toLowerCase()}`, lamp: 'lamp-off' }
  }
  return { word: STATE_WORD[agent.state] ?? agent.state, lamp: `lamp-${agent.state}` }
}

/** The one live number on a card: time left while on a deadline, else last heard. */
function liveNumber(agent: Agent, now: number): string {
  // A silent agent's countdown is not evidence of anything: show when it last spoke.
  if (agent.etaAt && !isStaleAgent(agent, now) && (agent.state === 'working' || agent.state === 'verifying')) {
    const left = timeLeft(agent.etaAt, now)
    return left.late ? left.text : `${left.text} left`
  }
  return `heard ${since(agent.lastBeat, now)}`
}

export default function AgentCard({
  agent,
  runId,
  canAsk,
  dept,
  now,
  animating,
  selected,
  onOpen,
}: {
  agent: Agent
  /** The run this card's row belongs to, for "Ask for a report". */
  runId: string
  /** False on the layout fixture: there is no real agent to ask. */
  canAsk: boolean
  dept: BoardDeptId
  now: number
  animating: boolean
  selected: boolean
  onOpen: () => void
}) {
  const Glyph = DEPT_GLYPH[dept] ?? CircleDashed
  const status = statusOf(agent, now)
  // The tier or catalogue designation, short enough to read whole. The free-text
  // title is long and goes in the detail panel and the tooltip.
  const role = agent.designation || TIER_LABEL[agent.role] || agent.role

  const report = useAskReport(runId, agent.id)
  const asked = report.state === 'sent'

  return (
    <div className="bcard-wrap">
    <button
      type="button"
      className={`bcard ${selected ? 'is-selected' : ''}`}
      onClick={onOpen}
      aria-label={`${agent.name}, ${role}, ${status.word}. Open detail`}
      data-agent={agent.id}
      title={agent.title || undefined}
    >
      <span className="bcard-id" aria-hidden="true">
        <Glyph size={16} strokeWidth={1.5} />
        <span className="bcard-mono">{monogram(agent)}</span>
      </span>
      <span className="bcard-text">
        <span className="bcard-name">{agent.name}</span>
        <span className="bcard-role">{role}</span>
      </span>
      <span className={`bcard-status ${animating ? 'is-changing' : ''}`}>
        <span className={`lamp ${status.lamp}`} aria-hidden="true" />
        <span>{status.word}</span>
      </span>
      <span className="bcard-num">{now ? liveNumber(agent, now) : '—'}</span>
    </button>
    {canAsk ? (
      <button
        type="button"
        className={`bcard-ask ${asked ? 'is-asked' : ''}`}
        onClick={report.ask}
        disabled={report.state === 'sending' || asked}
        aria-label={asked ? `Report asked from ${agent.name}` : `Ask ${agent.name} for a report`}
        title={asked ? 'Report asked' : 'Ask for a report'}
        data-testid="card-ask-report"
      >
        {asked ? <Check size={14} strokeWidth={1.5} aria-hidden="true" /> : <FileQuestion size={14} strokeWidth={1.5} aria-hidden="true" />}
      </button>
    ) : null}
    </div>
  )
}
