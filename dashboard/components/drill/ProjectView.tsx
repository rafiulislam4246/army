'use client'

import { useState } from 'react'
import Link from 'next/link'
import AgentCard from '@/components/board/AgentCard'
import { departmentOf, UNASSIGNED_NAME, type BoardDeptId } from '@/lib/board'
import { rankOf, since } from '@/lib/format'
import type { Agent, Run } from '@/lib/types'
import { PHASE_WORD, deptHref, stateWords } from './summary'
import type { useBoardData } from './useBoardData'

type Data = ReturnType<typeof useBoardData>

// Level three: one project, seen from one department. The department's people come
// first; the rest of the project's team follows, grouped by their own department,
// so the person Rafiul is looking for is never hidden one level away. Every card
// opens the same agent detail panel the board uses.

export default function ProjectView({
  deptId,
  run,
  data,
  now,
  active,
  selected,
  onOpen,
}: {
  deptId: string
  run: Run | null
  data: Data
  now: number
  active: string | null
  selected: string | null
  onOpen: (agentId: string) => void
}) {
  const { company, loaded } = data
  const [fullObjective, setFullObjective] = useState(false)
  const deptName = (id: string) =>
    id === 'unassigned' ? UNASSIGNED_NAME : company?.departments.find((d) => d.id === id)?.name ?? id
  const name = deptName(deptId)

  if (!loaded) return <p className="drill-empty drill" role="status">Reading the runs on this machine.</p>
  if (!run) {
    return (
      <div className="drill-missing" role="alert">
        <p>No run with this id is on this machine any more.</p>
        <Link className="btn btn-small" href={deptHref(deptId)}>Back to {name}</Link>
      </div>
    )
  }

  const groups = new Map<string, Agent[]>()
  for (const a of run.agents ?? []) {
    const d = departmentOf(a, company as never) ?? 'unassigned'
    groups.set(d, [...(groups.get(d) ?? []), a])
  }
  for (const list of groups.values()) list.sort((a, b) => rankOf(a) - rankOf(b))
  const mine = groups.get(deptId) ?? []
  const floorOf = (id: string) => company?.departments.find((d) => d.id === id)?.floor ?? 99
  const others = [...groups.entries()].filter(([id]) => id !== deptId).sort((a, b) => floorOf(a[0]) - floorOf(b[0]))
  const done = run.tasks?.filter((t) => t.state === 'done').length ?? 0

  const cards = (list: Agent[], dept: string) => (
    <ul className="dproject-people drill-people" role="list">
      {list.map((a) => {
        const key = `${run.runId}:${a.id}`
        return (
          <li key={a.id}>
            <AgentCard
              agent={a}
              runId={run.runId}
              canAsk
              dept={dept as BoardDeptId}
              now={now}
              animating={active === key}
              selected={selected === a.id}
              onOpen={() => onOpen(a.id)}
            />
          </li>
        )
      })}
    </ul>
  )

  return (
    <div className="drill" data-testid="drill-project-view" data-run={run.runId}>
      <section className="drill-head drill-head-project" aria-labelledby="drill-title">
        <div className="drill-head-text">
          <h1 id="drill-title">{run.project || run.runId}</h1>
          <p className="drill-head-meta mono">
            {PHASE_WORD[run.phase] ?? run.phase} · {run.runId} · updated {since(run.updatedAt, now)}
          </p>
          {run.objective ? (
            <>
              <p id="drill-objective" className={`drill-objective ${fullObjective ? '' : 'is-clamped'}`}>{run.objective}</p>
              {run.objective.length > 220 ? (
                <button
                  type="button"
                  className="clip-toggle drill-objective-toggle"
                  aria-expanded={fullObjective}
                  aria-controls="drill-objective"
                  onClick={() => setFullObjective((v) => !v)}
                >
                  {fullObjective ? 'Show less of the objective' : 'Show the whole objective'}
                </button>
              ) : null}
            </>
          ) : null}
          <p className="drill-head-meta mono">
            {run.agents.length} on the project · {stateWords(run.agents, now)} · tasks {done} of {run.tasks?.length ?? 0} done
          </p>
        </div>
      </section>

      <section className="drill-section" aria-labelledby="drill-mine">
        <h2 id="drill-mine" className="drill-h2">From {name} <span className="drill-count mono">{mine.length}</span></h2>
        {mine.length === 0 ? (
          <p className="drill-empty" data-testid="drill-no-people">
            Nobody from {name} is on this project. The rest of its team is below.
          </p>
        ) : cards(mine, deptId)}
      </section>

      {others.length > 0 ? (
        <section className="drill-section" aria-labelledby="drill-others">
          <h2 id="drill-others" className="drill-h2">Rest of the team</h2>
          {others.map(([id, list]) => (
            <div className="drill-group" key={id}>
              <h3 className="drill-h3">
                <Link href={deptHref(id)}>{deptName(id)}</Link>
                <span className="drill-count mono">{list.length}</span>
              </h3>
              {cards(list, id)}
            </div>
          ))}
        </section>
      ) : null}
    </div>
  )
}
