'use client'

import Link from 'next/link'
import { ChevronRight, CircleDashed } from 'lucide-react'
import type { BoardModel } from '@/lib/board'
import type { Run } from '@/lib/types'
import AgentCard, { DEPT_GLYPH } from './AgentCard'
import { deptHref, projectHref } from '@/components/drill/summary'

// The department board (plan.md M3). Outer layout is a CSS grid,
// repeat(auto-fit, minmax(min(380px, 100%), 1fr)), one panel per staffed department.
// Inside a panel: the projects that have someone in it, then the people on each.
// No tree library: three levels are three nested lists, so nothing can overlap.
// Each department name opens /board/<dept>, each project name /board/<dept>/<runId>;
// a fixture board has nothing real behind it, so its names are plain text.

export default function Board({
  model,
  runs,
  now,
  active,
  selected,
  onOpen,
  canAsk,
  canDrill = true,
}: {
  model: BoardModel
  /** The runs the model was built from: a card needs its run to know whether the person has started. */
  runs: Run[]
  canAsk: boolean
  /** False on the layout fixture: no real department or project to open. */
  canDrill?: boolean
  now: number
  active: string | null
  selected: string | null
  onOpen: (runId: string, agentId: string) => void
}) {
  return (
    <div className="board-wrap">
      {model.staffed.length === 0 ? (
        <div className="empty">Nobody is on any project yet</div>
      ) : (
        <div className="board-grid" data-departments={model.staffed.length}>
          {model.staffed.map((dept) => {
            const Glyph = DEPT_GLYPH[dept.id] ?? CircleDashed
            return (
              <section
                className={`dpanel ${dept.id === 'unassigned' ? 'is-unassigned' : ''}`}
                key={dept.id}
                aria-labelledby={`dept-${dept.id}`}
                data-dept={dept.id}
              >
                <header className="dpanel-head">
                  <span className="dpanel-glyph" aria-hidden="true"><Glyph size={18} strokeWidth={1.5} /></span>
                  <h2 id={`dept-${dept.id}`}>
                    {canDrill ? (
                      <Link className="dpanel-link" href={deptHref(dept.id)} data-testid="board-dept-link">
                        {dept.name}
                        <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
                      </Link>
                    ) : dept.name}
                  </h2>
                  <span className="dpanel-meta">
                    {dept.floor ? `floor ${dept.floor} · ` : ''}
                    {dept.headcount} on {dept.projects.length} {dept.projects.length === 1 ? 'project' : 'projects'}
                  </span>
                </header>
                {dept.id === 'unassigned' ? (
                  <p className="dpanel-note">
                    These agent records carry no department. They were hired before the company
                    model existed, so the board does not guess one.
                  </p>
                ) : null}

                {dept.projects.map((p) => (
                  <div className="dproject" key={p.runId}>
                    <div className="dproject-head">
                      <span className="dproject-name">
                        {canDrill ? (
                          <Link className="dproject-link" href={projectHref(dept.id, p.runId)}>{p.project}</Link>
                        ) : p.project}
                      </span>
                      <span className="dproject-phase">{p.phase}</span>
                    </div>
                    <ul className="dproject-people" role="list">
                      {p.agents.map((a) => {
                        const key = `${p.runId}:${a.id}`
                        return (
                          <li key={a.id}>
                            <AgentCard
                              agent={a}
                              run={runs.find((r) => r.runId === p.runId) ?? { runId: p.runId }}
                              canAsk={canAsk}
                              dept={dept.id}
                              now={now}
                              animating={active === key}
                              selected={selected === key}
                              onOpen={() => onOpen(p.runId, a.id)}
                            />
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))}
              </section>
            )
          })}
        </div>
      )}

      {model.empty.length > 0 ? (
        <details className="dept-empty">
          <summary>
            {model.empty.length} {model.empty.length === 1 ? 'department has' : 'departments have'} nobody on a project
          </summary>
          <ul role="list">
            {model.empty.map((d) => {
              const Glyph = DEPT_GLYPH[d.id] ?? CircleDashed
              return (
                <li key={d.id}>
                  {canDrill ? (
                    <Link href={deptHref(d.id)}>
                      <Glyph size={16} strokeWidth={1.5} aria-hidden="true" />
                      <span>{d.name}</span>
                    </Link>
                  ) : (
                    <>
                      <Glyph size={16} strokeWidth={1.5} aria-hidden="true" />
                      <span>{d.name}</span>
                    </>
                  )}
                  <span className="muted mono">floor {d.floor}</span>
                </li>
              )
            })}
          </ul>
        </details>
      ) : null}
    </div>
  )
}
