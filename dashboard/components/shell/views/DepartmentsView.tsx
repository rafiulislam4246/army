'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import type { Company } from '@/lib/types'
import { buildBoard } from '@/lib/board'
import { DEPT_GLYPH } from '@/components/board/AgentCard'
import { deptHref, projectHref } from '@/components/drill/summary'
import BoardView from '../BoardView'
import { useShell } from '../ShellContext'

// Departments, Sista style: on the left a tree of department, then project, then
// person, each with its count; in the main area the department columns (the board).
// A department opens /board/<dept>, a project /board/<dept>/<runId>, a person that
// page with ?agent=<id>. Departments nobody is on are listed after, honestly empty.
export default function DepartmentsView() {
  const { snap, company } = useShell()
  const model = useMemo(() => buildBoard(snap.runs, company as Company | null), [snap.runs, company])

  return (
    <div className="dp">
      <nav className="dp-tree v-card" aria-label="Departments, projects and people">
        <p className="dp-tree-head">
          <span>Organisation</span>
          <span className="mono v-muted">{model.people} on {model.projects} projects</span>
        </p>
        <ul className="dp-l1">
          {model.staffed.map((d) => {
            const Glyph = DEPT_GLYPH[d.id]
            return (
              <li key={d.id}>
                <details>
                  <summary>
                    <Glyph size={15} strokeWidth={1.5} aria-hidden="true" />
                    <span className="dp-name">{d.name}</span>
                    <span className="dp-count mono" aria-label={`${d.headcount} people`}>{d.headcount}</span>
                  </summary>
                  <Link className="dp-open" href={deptHref(d.id)} data-testid="dp-dept-link">Open {d.name}</Link>
                  <ul className="dp-l2">
                    {d.projects.map((p) => (
                      <li key={p.runId}>
                        <details>
                          <summary>
                            <span className="dp-name">{p.project || p.runId}</span>
                            <span className="dp-count mono" aria-label={`${p.agents.length} people`}>{p.agents.length}</span>
                          </summary>
                          <Link className="dp-open" href={projectHref(d.id, p.runId)}>Open the project</Link>
                          <ul className="dp-l3">
                            {p.agents.map((a) => (
                              <li key={a.id}>
                                <Link href={`${projectHref(d.id, p.runId)}?agent=${encodeURIComponent(a.id)}`}>
                                  <span className="dp-name">{a.name}</span>
                                  <span className="v-muted dp-role">{a.title || a.role}</span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </details>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            )
          })}
        </ul>
        {model.empty.length ? (
          <>
            <p className="dp-tree-sub">Nobody on a project</p>
            <ul className="dp-l1 dp-empty">
              {model.empty.map((d) => {
                const Glyph = DEPT_GLYPH[d.id]
                return (
                  <li key={d.id}>
                    <Link href={deptHref(d.id)}>
                      <Glyph size={15} strokeWidth={1.5} aria-hidden="true" />
                      <span className="dp-name">{d.name}</span>
                      <span className="dp-count mono" aria-label="0 people">0</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </>
        ) : null}
      </nav>
      <div className="dp-main"><BoardView /></div>
    </div>
  )
}
