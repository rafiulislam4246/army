'use client'

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { motion } from 'framer-motion'
import { FileQuestion, X } from 'lucide-react'
import type { Agent, ArmyEvent, Run } from '@/lib/types'
import type { CapabilityMatrix } from '@/lib/permissions'
import { stampOf, timeLeft } from '@/lib/format'
import { doingLine, plainOr, progressLine, reportsToLine } from '@/lib/plain'
import { Detail } from '@/components/shell/Detail'
import OrderBox from '@/components/shell/OrderBox'
import { useAskReport } from './askReport'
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
  const doingText = doingLine(agent.state, doing.head)
  const owned = (run.tasks ?? []).filter((t) => t.owner === agent.id)
  const done = owned.filter((t) => t.state === 'done').length
  const onDuty = agent.state === 'working' || agent.state === 'verifying' || agent.state === 'waiting' || agent.state === 'blocked'
  const left = onDuty ? timeLeft(agent.etaAt, now).text : null
  return (
    <section className="apanel-plain" aria-label={`About ${agent.name}`} data-testid="agent-plain">
      <div>
        <p className="apanel-q">What are they doing right now?</p>
        <p className="apanel-a" data-testid="agent-plain-doing">{doingText}</p>
        <Detail text={doing.detail} />
      </div>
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

// The brand reveal curve and duration (NEXXOREX-TOKENS.md): 0.3s, cubic-bezier(0.215,0.61,0.355,1).
const EASE = [0.215, 0.61, 0.355, 1] as const

export default function AgentDetail({
  run,
  agent,
  now,
  onClose,
  initialTab = 'Overview',
}: {
  run: Run
  agent: Agent
  now: number
  onClose: () => void
  initialTab?: Tab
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
        <span className="adetail-ask-state mono" role="status">
          {askState === 'sent' ? `asked at ${stampOf(askAt)}; their report will show under Reports`
            : askState === 'failed' ? 'did not send, try again'
            : askState === 'sending' ? 'sending' : ''}
        </span>
      </div>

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
    </motion.aside>
  )
}
