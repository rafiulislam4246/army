'use client'

import Link from 'next/link'
import { ChevronRight, CircleDashed } from 'lucide-react'
import { DEPT_GLYPH } from '@/components/board/AgentCard'
import { UNASSIGNED_NAME, type BoardDeptId } from '@/lib/board'
import { since } from '@/lib/format'
import type { Run } from '@/lib/types'
import { PHASE_WORD, projectHref, stateWords } from './summary'
import type { useBoardData } from './useBoardData'

type Data = ReturnType<typeof useBoardData>

// Level two: one department. Its projects are the runs that have someone from this
// department on them, newest first; each opens the project. Below them, the
// department's designations from the company.json index (mistake #28), so "who could
// be hired here" is a lookup, not a scan of ROLE.md files.

export default function DepartmentView({ deptId, data, now }: { deptId: string; data: Data; now: number }) {
  const { company, model, snap, loaded } = data
  const meta = company?.departments.find((d) => d.id === deptId) ?? null
  const isUnassigned = deptId === 'unassigned'
  const name = isUnassigned ? UNASSIGNED_NAME : meta?.name ?? deptId
  const Glyph = DEPT_GLYPH[deptId as BoardDeptId] ?? CircleDashed
  const staffed = model.staffed.find((d) => d.id === deptId) ?? null
  const runOf = (id: string): Run | undefined => snap.runs.find((r) => r.runId === id)
  const projects = (staffed?.projects ?? []).slice().sort((a, b) =>
    String(runOf(b.runId)?.updatedAt ?? '').localeCompare(String(runOf(a.runId)?.updatedAt ?? '')))
  const employees = (company?.employees ?? []).filter((e) => e.department === deptId)
  const designations = meta?.designations
  const onDesignation = (slug: string) => projects.reduce((n, p) => n + p.agents.filter((a) => a.designation === slug).length, 0)

  if (loaded && !meta && !isUnassigned) {
    return (
      <div className="drill-missing" role="alert">
        <p>There is no department called <span className="mono">{deptId}</span> in company.json.</p>
        <Link className="btn btn-small" href="/departments">Back to departments</Link>
      </div>
    )
  }

  return (
    <div className="drill" data-testid="drill-department" data-dept={deptId}>
      <section className="drill-head" aria-labelledby="drill-title">
        <span className="drill-glyph" aria-hidden="true"><Glyph size={22} strokeWidth={1.5} /></span>
        <div className="drill-head-text">
          <h1 id="drill-title">{name}</h1>
          <p className="drill-head-meta mono">
            {meta ? `floor ${meta.floor} · ` : ''}
            {loaded
              ? `${staffed?.headcount ?? 0} ${staffed?.headcount === 1 ? 'person' : 'people'} on ${projects.length} ${projects.length === 1 ? 'project' : 'projects'}`
              : 'reading live state'}
          </p>
        </div>
      </section>

      <section className="drill-section" aria-labelledby="drill-projects">
        <h2 id="drill-projects" className="drill-h2">Projects</h2>
        {!loaded ? (
          <p className="drill-empty" role="status">Reading the runs on this machine.</p>
        ) : projects.length === 0 ? (
          <p className="drill-empty" data-testid="drill-no-projects">
            No project has anyone from {name} on it. A run that hires into {name} will appear here.
          </p>
        ) : (
          <ul className="drill-projects" role="list">
            {projects.map((p) => {
              const run = runOf(p.runId)
              return (
                <li key={p.runId}>
                  <Link className="pcard" href={projectHref(deptId, p.runId)} data-testid="drill-project" data-run={p.runId}>
                    <span className="pcard-top">
                      <span className="pcard-name">{p.project}</span>
                      <span className="pcard-phase">{PHASE_WORD[p.phase] ?? p.phase}</span>
                    </span>
                    <span className="pcard-id mono">{p.runId}</span>
                    <span className="pcard-people">
                      {p.agents.length} from {name} · {stateWords(p.agents, now, run ?? {})}
                    </span>
                    <span className="pcard-foot mono">
                      {run ? `${run.agents.length} on the whole project · updated ${since(run.updatedAt, now)}` : ''}
                    </span>
                    <ChevronRight className="pcard-go" size={18} strokeWidth={1.5} aria-hidden="true" />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {!isUnassigned ? (
        <section className="drill-section" aria-labelledby="drill-designations">
          <h2 id="drill-designations" className="drill-h2">Designations</h2>
          <p className="drill-sub">The job titles this department has. &quot;Role card&quot; means the job is written up and can be hired for.</p>
          {!designations ? (
            <p className="drill-empty">
              {loaded ? 'No job titles are listed for this department yet. (To build the list: node bin/catalogue-check.mjs --write)' : 'Reading the company file.'}
            </p>
          ) : (
            <ul className="drill-desig" role="list">
              {designations.map((d) => {
                const n = onDesignation(d.slug)
                return (
                  <li key={d.slug}>
                    <span className="desig-name">{d.name}</span>
                    <span className="desig-slug mono">{d.slug}</span>
                    <span className="desig-facts mono">
                      {d.role ? 'role card' : 'no role card'} · {n ? `${n} on a project` : 'nobody on a project'}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="drill-sub">
            {employees.length === 0
              ? `Nobody is listed as working in ${name}.`
              : `${employees.length} ${employees.length === 1 ? 'person works' : 'people work'} here: ${employees.map((e) => e.name).join(', ')}.`}
          </p>
        </section>
      ) : (
        <p className="drill-sub">These agent records carry no department. They were hired before the company model existed, so the board does not guess one.</p>
      )}
    </div>
  )
}
