'use client'

import type { LucideIcon } from 'lucide-react'
import { FilePen, FilePlus2, FileText, Globe, Search, SquareTerminal, Wrench, Bot, UserRound } from 'lucide-react'
import type { Agent, Company, Run } from '@/lib/types'
import { departmentOf, monogram } from '@/lib/board'
import { DEPT_GLYPH } from '@/components/board/AgentCard'
import { isStaleAgent, minutesSilent, rankOf } from '@/lib/format'

// The ACME-style org chart: Rafiul at the top labelled Human, the run's people
// below by reportsTo, joined by dashed lines. Each card: a status pill (a word,
// never colour alone), an avatar, the name, two lines of what the role does, and a
// Tools row. A blocked card says Escalate and carries a coloured border.
// A person whose reports have no reports of their own lists them as a column, so
// the chart stays as wide as the heads, not as wide as the whole staff.

const TOOL_ICON: Record<string, LucideIcon> = {
  bash: SquareTerminal, read: FileText, edit: FilePen, write: FilePlus2,
  grep: Search, glob: Search, webfetch: Globe, websearch: Globe, agent: Bot,
}

function pillOf(a: Agent, now: number): { word: string; tone: 'ok' | 'brand' | 'warn' | 'fail' | 'muted' } {
  if (isStaleAgent(a, now)) return { word: `Silent ${Math.round(minutesSilent(a.lastBeat, now) ?? 0)}m`, tone: 'muted' }
  switch (a.state) {
    case 'working': return { word: 'Active', tone: 'brand' }
    case 'verifying': return { word: 'Verifying', tone: 'brand' }
    case 'done': return { word: 'Done', tone: 'ok' }
    case 'waiting': return { word: 'Waiting', tone: 'warn' }
    case 'blocked': return { word: 'Escalate', tone: 'fail' }
    case 'failed': return { word: 'Failed', tone: 'fail' }
    default: return { word: 'Idle', tone: 'muted' }
  }
}

function Tools({ tools }: { tools: string[] }) {
  if (!tools.length) return <p className="oc-tools oc-tools-none">No tools on record</p>
  const shown = tools.slice(0, 5)
  return (
    <p className="oc-tools">
      <span className="oc-tools-label">Tools</span>
      {shown.map((t) => {
        const Icon = TOOL_ICON[t.toLowerCase()] ?? Wrench
        return (
          <span key={t} className="oc-tool" title={t}>
            <Icon size={13} strokeWidth={1.5} aria-hidden="true" />
            <span className="sr-only">{t}</span>
          </span>
        )
      })}
      {tools.length > shown.length ? <span className="oc-tool-more mono">+{tools.length - shown.length}</span> : null}
    </p>
  )
}

function Card({ a, now, company, selected, onOpen }: { a: Agent; now: number; company: Company | null; selected: boolean; onOpen: (id: string) => void }) {
  const pill = pillOf(a, now)
  const Glyph = DEPT_GLYPH[departmentOf(a, company) ?? 'unassigned']
  return (
    <button
      type="button"
      className={`oc-card ${pill.tone === 'fail' ? 'is-escalate' : ''} ${selected ? 'is-selected' : ''}`}
      onClick={() => onOpen(a.id)}
      data-testid="oc-card"
      data-agent={a.id}
    >
      <span className={`oc-pill is-${pill.tone}`}><span className="oc-dot" aria-hidden="true" />{pill.word}</span>
      <span className="oc-avatar" aria-hidden="true"><Glyph size={14} strokeWidth={1.5} /><span className="mono">{monogram(a)}</span></span>
      <span className="oc-name">{a.name}</span>
      <span className="oc-line">{a.title || a.role}</span>
      <span className="oc-line oc-line-task">{a.task || a.note || 'Nothing in hand'}</span>
      <Tools tools={a.tools ?? []} />
    </button>
  )
}

function Node({ a, kids, now, company, selected, onOpen }: { a: Agent; kids: Map<string, Agent[]>; now: number; company: Company | null; selected: string | null; onOpen: (id: string) => void }) {
  const children = kids.get(a.id) ?? []
  const stack = children.length > 0 && children.every((c) => !(kids.get(c.id) ?? []).length)
  return (
    <li className="oc-node">
      <Card a={a} now={now} company={company} selected={selected === a.id} onOpen={onOpen} />
      {children.length ? (
        stack ? (
          <ol className="oc-stack">
            {children.map((c) => (
              <li key={c.id} className="oc-stack-item"><Card a={c} now={now} company={company} selected={selected === c.id} onOpen={onOpen} /></li>
            ))}
          </ol>
        ) : (
          <ul className="oc-level">
            {children.map((c) => <Node key={c.id} a={c} kids={kids} now={now} company={company} selected={selected} onOpen={onOpen} />)}
          </ul>
        )
      ) : null}
    </li>
  )
}

export default function OrgChart({ run, now, company, selected, onOpen }: { run: Run; now: number; company: Company | null; selected: string | null; onOpen: (id: string) => void }) {
  const ids = new Set(run.agents.map((a) => a.id))
  const sorted = [...run.agents].sort((x, y) => rankOf(x) - rankOf(y) || x.name.localeCompare(y.name))
  const kids = new Map<string, Agent[]>()
  const roots: Agent[] = []
  for (const a of sorted) {
    if (a.reportsTo && ids.has(a.reportsTo) && a.reportsTo !== a.id) kids.set(a.reportsTo, [...(kids.get(a.reportsTo) ?? []), a])
    else roots.push(a)
  }
  return (
    <div className="oc" data-testid="org-chart">
      <ul className="oc-level oc-top">
        <li className="oc-node">
          <div className="oc-card oc-human" aria-label="Rafiul, CEO, human">
            <span className="oc-pill is-ok"><span className="oc-dot" aria-hidden="true" />Human</span>
            <span className="oc-avatar" aria-hidden="true"><UserRound size={14} strokeWidth={1.5} /><span className="mono">RI</span></span>
            <span className="oc-name">Rafiul</span>
            <span className="oc-line">CEO</span>
            <span className="oc-line oc-line-task">Answers the approvals; the team reports up to him</span>
          </div>
          {roots.length ? (
            <ul className="oc-level">
              {roots.map((r) => <Node key={r.id} a={r} kids={kids} now={now} company={company} selected={selected} onOpen={onOpen} />)}
            </ul>
          ) : null}
        </li>
      </ul>
    </div>
  )
}
