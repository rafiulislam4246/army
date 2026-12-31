'use client'

import { motion } from 'framer-motion'
import type { Agent, Run } from '@/lib/types'
import { isStaleAgent, since, timeLeft } from '@/lib/format'
import { clipReason, notStarted, notStartedReason, NOT_STARTED } from '@/lib/started'
import Unit from '@/components/Unit'

export default function Roster({
  run,
  now,
  onAsk,
}: {
  run: Run | null
  now: number
  onAsk: (agentId: string) => void
}) {
  const agents = run?.agents ?? []
  const byId = new Map(agents.map((a) => [a.id, a]))

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Roster</h2>
        <span className="panel-note mono">
          {agents.length === 0 ? '' : `${agents.length} hired`}
        </span>
      </div>

      {agents.length === 0 ? (
        <div className="empty">Nobody hired yet</div>
      ) : (
        <div className="table-wrap">
          <table className="roster">
            <thead>
              <tr>
                <th className="col-who">Who</th>
                <th>Doing now</th>
                <th className="col-to">Reports to</th>
                <th className="col-eta num">Time left</th>
                <th className="col-beat num">Last report</th>
                <th className="col-act" />
              </tr>
            </thead>
            <tbody>
              {agents.map((agent) => (
                <Row
                  key={agent.id}
                  agent={agent}
                  run={run!}
                  boss={agent.reportsTo ? byId.get(agent.reportsTo) : undefined}
                  now={now}
                  onAsk={onAsk}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function Row({
  agent,
  run,
  boss,
  now,
  onAsk,
}: {
  agent: Agent
  run: Run
  boss: Agent | undefined
  now: number
  onAsk: (agentId: string) => void
}) {
  const stale = isStaleAgent(agent, now)
  const left = timeLeft(agent.etaAt, now)
  const reason = notStartedReason(run, agent)

  return (
    <motion.tr layout className={agent.state === 'waiting' ? 'is-waiting' : undefined}>
      <td>
        <div className="who">
          <Unit role={agent.role} state={agent.state} size={22} />
          <span className="who-name">
            <span>{agent.name}</span>
            <span className="who-title">{agent.title || agent.role}</span>
            {/* Quiet enough to read as a column at a glance, not as a status. */}
            <span className="who-model">{agent.model ?? '—'}</span>
          </span>
        </div>
      </td>

      <td className="cell-task">
        {notStarted(run, agent) ? (
          <>
            {NOT_STARTED}
            {reason ? <span className="cell-note">Reason given: {clipReason(reason)}</span> : null}
            {agent.task ? <span className="cell-note">Written down for them: {agent.task}</span> : null}
          </>
        ) : agent.task || <span className="muted">Waiting for an assignment</span>}
        {agent.note ? <span className="cell-note">{agent.note}</span> : null}
      </td>

      <td>{boss ? boss.name : <span className="muted">Rafiul</span>}</td>

      {/* A countdown off a dead session is fiction: it would keep ticking
          for ever. Once an agent is stale we stop pretending to know. */}
      <td className={`num mono ${!stale && left.late ? 'eta-late' : ''} ${stale ? 'muted' : ''}`}>
        {stale ? 'stale' : left.text}
      </td>

      <td className="num mono muted">{since(agent.lastBeat, now)}</td>

      <td>
        <button className="btn btn-small" type="button" onClick={() => onAsk(agent.id)}>
          Ask
        </button>
      </td>
    </motion.tr>
  )
}
