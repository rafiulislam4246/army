'use client'

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Copy, FileQuestion, X } from 'lucide-react'
import type { Agent, ArmyEvent, Run } from '@/lib/types'
import type { CapabilityMatrix } from '@/lib/permissions'
import { stampOf, timeLeft } from '@/lib/format'
import { openReports } from '@/lib/reports'
import { doingLine, plainOr, progressLine, reportsToLine } from '@/lib/plain'
import { notStartedReason, shownState } from '@/lib/started'
import { Detail } from '@/components/shell/Detail'
import OrderBox from '@/components/shell/OrderBox'
import { CARD_EXEMPT_ID } from '@/components/staffing/model'
import NotSaved from '@/components/NotSaved'
import '@/components/shell/front.css'
import AddUnder from './AddUnder'
import { useAskReport } from './askReport'
import WaitingReports from './WaitingReports'
import { ActivityTab, OverviewTab, PermissionsTab, ReportsTab, SkillsTab } from './AgentDetailTabs'

// The agent detail panel (plan.md M4). One component: the board imports it today and
// the office view (M14, a later run) imports the same file. It fetches what it needs
// itself, so a view only passes the run and the agent.

export const TABS = ['Overview', 'Skills', 'Permissions', 'Activity', 'Reports'] as const
export type Tab = (typeof TABS)[number]

/** Fields other workstreams may add to the record; read when present, never assumed. */
export type AgentExt = Agent & {
  round?: number
  handoffs?: unknown[]
  counts: Agent['counts'] & { rejected?: number; accepted?: number }
}
export type RunExt = Run & { ceiling?: string | null }

export interface AgentExtra {
  events: ArmyEvent[]
  skills: { name: string; resolvedFrom: string | null; description: string | null }[]
  training: { file: string; text: string }[]
  roleDocs: string[] | null
  roleText: { title: string; accountable: string; question: string } | null
}

// The four questions Rafiul asked of this panel, answered before any tab:
// what are they doing, who do they answer to, how far along, can I ask them something.
function PlainAnswers({ run, agent, now }: { run: Run; agent: Agent; now: number }) {
  const names = new Map(run.agents.map((x) => [x.id, x.name]))
  const doing = plainOr(agent.task, names, 'Something they wrote down only in technical terms (it is under Technical detail).')
  const doingText = doingLine(shownState(run, agent), doing.head)
  const reason = notStartedReason(run, agent)
  const owned = (run.tasks ?? []).filter((t) => t.owner === agent.id)
  const done = owned.filter((t) => t.state === 'done').length
  const onDuty = agent.state === 'working' || agent.state === 'verifying' || agent.state === 'waiting' || agent.state === 'blocked'
  const left = onDuty ? timeLeft(agent.etaAt, now).text : null
  return (
    <section className="apanel-plain" aria-label={`About ${agent.name}`} data-testid="agent-plain">
      <div>
        <p className="apanel-q">What are they doing right now?</p>
        <p className="apanel-a" data-testid="agent-plain-doing">{doingText}</p>
        {reason ? <p className="apanel-a" data-testid="agent-not-starting">Reason given: {reason}</p> : null}
        <Detail text={doing.detail} />
      </div>
      {openReports(agent, run).length ? (
        <div>
          <p className="apanel-q">What did they hand in that nobody has checked yet?</p>
          <WaitingReports run={run} agent={agent} />
        </div>
      ) : null}
      <div>
        <p className="apanel-q">Who do they answer to?</p>
        <p className="apanel-a" data-testid="agent-plain-boss">{reportsToLine(agent.reportsTo, names)}</p>
      </div>
      <div>
        <p className="apanel-q">How far along are they?</p>
        <p className="apanel-a" data-testid="agent-plain-progress">{progressLine(done, owned.length, left)}</p>
      </div>
      <div>
        <p className="apanel-q">Can I ask them something?</p>
        <p className="apanel-a">Yes. Write below and they get it the next time they check their messages.</p>
        <OrderBox run={run} to={agent.id} compact />
      </div>
    </section>
  )
}

// The person's lasting id: the same one on every run, and the handle Rafiul uses for them
// (msg-my8hgbzq-h024). The run's own agent id is not it, and is never shown in its place.
function EmployeeId({ agent }: { agent: Agent }) {
  const [said, setSaid] = useState('')
  const program = agent.id === CARD_EXEMPT_ID
  const id = program ? null : agent.employeeId
  if (!id) {
    return (
      <div className="drawer-title mono muted" data-testid="employee-id">
        {program ? 'no id: a program, not a person' : 'no id yet'}
      </div>
    )
  }
  const copy = async () => {
    setSaid('') // emptied first, so a second copy is read out again
    try {
      // Throws too where there is no clipboard at all, as on a plain http address.
      await navigator.clipboard.writeText(id)
      setSaid(`copied ${id}`)
    } catch {
      setSaid('the browser refused to copy, so select the id and copy it yourself')
    }
  }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', marginTop: 4 }}>
      {/* One click selects the whole id: a double click stops at the hyphen. */}
      <span
        className="mono"
        style={{ minWidth: 0, overflowWrap: 'anywhere', userSelect: 'all', WebkitUserSelect: 'all' }}
        data-testid="employee-id"
      >
        {id}
      </span>
      <button
        type="button"
        className="btn btn-small"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: 'none', minHeight: 44 }}
        onClick={copy}
        aria-label={`Copy id ${id}`}
      >
        <Copy size={14} strokeWidth={1.5} aria-hidden="true" />
        Copy id
      </button>
      <span className="adetail-ask-state mono" style={{ minWidth: 0, overflowWrap: 'anywhere' }} role="status" data-testid="employee-id-said">{said}</span>
    </div>
  )
}

// The brand reveal curve and duration (NEXXOREX-TOKENS.md): 0.3s, cubic-bezier(0.215,0.61,0.355,1).
const EASE = [0.215, 0.61, 0.355, 1] as const

export default function AgentDetail({
  run,
  agent,
  now,
  onClose,
  initialTab = 'Overview',
  notice,
}: {
  run: Run
  agent: Agent
  now: number
  onClose: () => void
  initialTab?: Tab
  /** Something about the whole panel, kept in sight at its foot. The page announces it. */
  notice?: ReactNode
}) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const [extra, setExtra] = useState<AgentExtra | null>(null)
  const [extraState, setExtraState] = useState<'loading' | 'ok' | 'failed'>('loading')
  const [matrix, setMatrix] = useState<CapabilityMatrix | null>(null)
  const [matrixState, setMatrixState] = useState<'loading' | 'present' | 'missing'>('loading')
  const { ask, state: askState, at: askAt } = useAskReport(run.runId, agent.id)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const closeRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => { closeRef.current?.focus() }, [agent.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Refetch history when the agent's last beat moves, so Activity stays current.
  useEffect(() => {
    let alive = true
    fetch(`/api/agent?run=${encodeURIComponent(run.runId)}&agent=${encodeURIComponent(agent.id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: AgentExtra) => { if (alive) { setExtra(d); setExtraState('ok') } })
      .catch(() => alive && setExtraState('failed'))
    return () => { alive = false }
  }, [run.runId, agent.id, agent.lastBeat, agent.reports.length])

  useEffect(() => {
    let alive = true
    fetch('/api/capabilities')
      .then((r) => r.json())
      .then((d: { present: boolean; matrix: CapabilityMatrix | null }) => {
        if (!alive) return
        setMatrix(d.matrix)
        setMatrixState(d.present && d.matrix ? 'present' : 'missing')
      })
      .catch(() => alive && setMatrixState('missing'))
    return () => { alive = false }
  }, [])

  const onTabKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = TABS.indexOf(tab)
    let next = -1
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length
    if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length
    if (e.key === 'Home') next = 0
    if (e.key === 'End') next = TABS.length - 1
    if (next < 0) return
    e.preventDefault()
    setTab(TABS[next])
    tabRefs.current[next]?.focus()
  }

  const a = agent as AgentExt
  const r = run as RunExt
  const id = `detail-${agent.id}`

  return (
    <motion.aside
      className="drawer adetail"
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ duration: 0.3, ease: EASE }}
      aria-label={`${agent.name} detail`}
      data-testid="agent-detail"
    >
      <div className="drawer-head">
        <div className="adetail-who">
          <div className="drawer-name">{agent.name}</div>
          <div className="drawer-title mono muted">{agent.title || agent.role}</div>
          <EmployeeId agent={agent} />
        </div>
        <button ref={closeRef} className="icon-btn adetail-close" type="button" onClick={onClose} aria-label="Close">
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>

      <PlainAnswers run={run} agent={agent} now={now} />

      <div className="adetail-ask">
        <button
          type="button"
          className="btn btn-small"
          onClick={ask}
          disabled={askState === 'sending'}
          data-testid="ask-report"
        >
          <FileQuestion size={14} strokeWidth={1.5} aria-hidden="true" />
          Ask for a report
        </button>
        <span className="front-on" data-testid="ask-report-on">on <strong>{run.project || run.runId}</strong></span>
        <span className="adetail-ask-state mono" role="status">
          {askState === 'saved' ? `asked at ${stampOf(askAt)}; their report will show under Reports`
            : askState === 'sending' ? 'sending'
            : askState === 'idle' ? '' : <NotSaved posted={askState} kind="message" runId={run.runId} />}
        </span>
      </div>

      <AddUnder run={run} agent={agent} />

      <div className="adetail-tabs" role="tablist" aria-label={`${agent.name} sections`} onKeyDown={onTabKey}>
        {TABS.map((t, i) => (
          <button
            key={t}
            ref={(el) => { tabRefs.current[i] = el }}
            type="button"
            role="tab"
            id={`${id}-tab-${t}`}
            aria-selected={tab === t}
            aria-controls={`${id}-panel`}
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="drawer-body" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`}>
        {tab === 'Overview' ? <OverviewTab run={r} agent={a} now={now} extra={extra} extraState={extraState} /> : null}
        {tab === 'Skills' ? <SkillsTab agent={a} extra={extra} extraState={extraState} /> : null}
        {tab === 'Permissions' ? <PermissionsTab run={r} agent={a} matrix={matrix} matrixState={matrixState} /> : null}
        {tab === 'Activity' ? <ActivityTab run={r} extra={extra} extraState={extraState} /> : null}
        {tab === 'Reports' ? <ReportsTab run={r} agent={a} /> : null}
      </div>
      {notice ? <div className="not-refreshed" data-testid="not-refreshed">{notice}</div> : null}
    </motion.aside>
  )
}
