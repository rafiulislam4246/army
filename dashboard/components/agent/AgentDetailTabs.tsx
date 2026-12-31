'use client'

import type { ArmyEvent } from '@/lib/types'
import { ON_DUTY, since, stampOf, timeLeft, TIER_LABEL } from '@/lib/format'
import { permissionsFor, SCOPES, summarise, type CapabilityMatrix } from '@/lib/permissions'
import type { AgentExt, AgentExtra, RunExt } from './AgentDetail'
import { designationLabel, kindWord, personOverview, plainEvent, plainOr, splitPlain } from '@/lib/plain'
import { isOpenReport, roundsText, runEnded } from '@/lib/reports'
import { notStarted, NOT_STARTED, shownState } from '@/lib/started'
import { Detail } from '@/components/shell/Detail'

type Load = 'loading' | 'ok' | 'failed'

const NOT_SET = 'not set'

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="dl-row">
      <span className="dl-key">{k}</span>
      <span className={`dl-val ${mono ? 'is-mono' : ''}`}>{v}</span>
    </div>
  )
}

function Pending({ state, what }: { state: Load; what: string }) {
  return <div className="empty">{state === 'failed' ? `Could not read ${what}` : `Reading ${what}`}</div>
}

// ------------------------------------------------------------------ time split

const STATES = ['working', 'verifying', 'waiting', 'blocked', 'idle', 'done', 'failed'] as const
type S = (typeof STATES)[number]

/**
 * How the agent's time divided between states, from its own `status` events
 * ("Name: working — task"). Each event opens a segment that the next one closes;
 * the last stays open until now only while the agent is on duty.
 */
export function timeSplit(events: ArmyEvent[], now: number): { state: S; ms: number }[] {
  const marks: { at: number; state: S }[] = []
  for (const e of events) {
    if (e.kind !== 'status') continue
    const m = /:\s(working|verifying|waiting|blocked|idle|done|failed)\b/.exec(e.msg)
    const at = new Date(e.at).getTime()
    if (m && Number.isFinite(at)) marks.push({ at, state: m[1] as S })
  }
  marks.sort((x, y) => x.at - y.at)
  const total = new Map<S, number>()
  marks.forEach((mk, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].at : ON_DUTY.has(mk.state) && now ? now : mk.at
    total.set(mk.state, (total.get(mk.state) ?? 0) + Math.max(0, end - mk.at))
  })
  return STATES.filter((s) => (total.get(s) ?? 0) > 0).map((s) => ({ state: s, ms: total.get(s) ?? 0 }))
}

function dur(ms: number): string {
  const m = Math.round(ms / 60000)
  if (m < 1) return '<1m'
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`
}

// ------------------------------------------------------------------ Overview

export function OverviewTab({
  run, agent, now, extra, extraState,
}: { run: RunExt; agent: AgentExt; now: number; extra: AgentExtra | null; extraState: Load }) {
  const boss = agent.reportsTo ? run.agents.find((x) => x.id === agent.reportsTo) : undefined
  const left = timeLeft(agent.etaAt, now)
  const split = extra ? timeSplit(extra.events, now) : []
  const splitTotal = split.reduce((n, x) => n + x.ms, 0)
  const c = agent.counts ?? { done: 0, failed: 0 }
  // Send-backs and round come from the reports themselves (M5 writes a verdict and
  // a round on each), so they are measured even where the counters are absent.
  const sentBack = agent.reports.filter((x) => x.verdict === 'rejected' || (x.verdict as string) === 'changes-requested').length

  // Who this person is, in plain sentences. Opens the tab before any field table.
  const doingHead = splitPlain(agent.task).head
  const bossName = boss ? boss.name : (agent.reportsTo ? (agent.reportsTo === 'commander' ? 'the commander' : agent.reportsTo) : 'Rafiul')
  const overview = personOverview({
    role: extra?.roleText ?? null,
    skills: extra?.skills ?? null,
    state: shownState(run, agent),
    doing: doingHead,
    bossName,
  })
  const roleLabel = designationLabel(extra?.roleText ?? null, agent.designation)

  return (
    <>
      <section className="apanel-person" aria-label={`About ${agent.name}`} data-testid="agent-overview-person">
        <p className="apanel-person-lede" data-testid="agent-overview-role">{overview.role}</p>
        <p className="apanel-person-line" data-testid="agent-overview-work">{overview.work}</p>
        <p className="apanel-person-line" data-testid="agent-overview-good">{overview.good}</p>
        {extra?.roleText?.question ? (
          <p className="apanel-person-note">The one question they answer: {extra.roleText.question}</p>
        ) : null}
      </section>
      <div className="dl">
        <Row k="Project" v={run.project || run.runId} />
        <Row k="Tier" v={TIER_LABEL[agent.role] ?? agent.role} />
        <Row k="Department" v={agent.department ?? NOT_SET} mono />
        <Row k="Designation" v={roleLabel} />
        <Row k="Reports to" v={boss ? boss.name : agent.reportsTo ?? 'Rafiul'} />
        <Row k="Assigned by" v={agent.assignedBy ?? NOT_SET} mono />
        <Row k="Model" v={agent.model ?? NOT_SET} mono />
        <Row k="State" v={notStarted(run, agent) ? NOT_STARTED : agent.state} />
        <Row k="Doing now" v={agent.task || 'No task filed'} />
        <Row k="Started" v={stampOf(agent.startedAt)} />
        <Row k="Time left" v={left.text} />
        <Row k="Last heard" v={since(agent.lastBeat, now)} />
        <Row k="Tasks" v={`${c.done} done, ${c.failed} failed`} />
        <Row
          k="Sent back"
          v={agent.reports.length === 0 ? 'no reports yet' : `${sentBack} ${sentBack === 1 ? 'time' : 'times'} in ${agent.reports.length} ${agent.reports.length === 1 ? 'report' : 'reports'}`}
        />
        <Row k="Round" v={roundsText(agent, run) ?? (typeof agent.round === 'number' ? `${agent.round} of 3` : 'not recorded')} />
      </div>

      <div>
        <div className="sub-head">Time split, from its status events</div>
        {!extra ? <Pending state={extraState} what="its history" /> : splitTotal === 0 ? (
          <div className="empty">No status events filed, so no split to show</div>
        ) : (
          <ul className="tsplit" role="list" data-testid="time-split">
            {split.map((x) => {
              const pct = Math.round((x.ms / splitTotal) * 100)
              return (
                <li key={x.state}>
                  <span className="tsplit-state">{x.state}</span>
                  <span className="tsplit-bar" aria-hidden="true">
                    <span className={`tsplit-fill ${x.state === 'working' ? 'is-working' : ''}`} style={{ width: `${Math.max(2, pct)}%` }} />
                  </span>
                  <span className="tsplit-num mono">{dur(x.ms)} · {pct}%</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ Skills

export function SkillsTab({ agent, extra, extraState }: { agent: AgentExt; extra: AgentExtra | null; extraState: Load }) {
  const resolved = extra ? extra.skills.filter((s) => s.resolvedFrom).length : 0
  const missing = extra ? extra.skills.length - resolved : 0
  const described = extra ? extra.skills.filter((s) => s.description && s.description.trim()).length : 0
  return (
    <>
      <div>
        <div className="sub-head">What they are good at, one line per skill</div>
        {agent.skills.length === 0 ? <div className="empty">No skills on their card yet</div> : !extra ? (
          <Pending state={extraState} what="skill folders" />
        ) : (
          <>
            <p className="detail-note" data-testid="skill-counts">
              {extra.skills.length} on card · {resolved} found on this laptop · {missing} not found · {described} with a short write-up
            </p>
            <ul className="skill-list" role="list">
              {extra.skills.map((s) => (
                <li key={s.name} className={s.resolvedFrom ? '' : 'is-missing'} data-testid={`skill-row-${s.name}`}>
                  <span className="skill-name">{s.name}</span>
                  {s.resolvedFrom && s.description ? (
                    <span className="skill-desc" data-testid={`skill-desc-${s.name}`}>{s.description}</span>
                  ) : s.resolvedFrom ? (
                    <span className="skill-desc skill-desc-missing" data-testid={`skill-desc-${s.name}`}>Found on this laptop, but the skill file does not say what it is for.</span>
                  ) : (
                    <span className="skill-desc skill-desc-missing" data-testid={`skill-desc-${s.name}`}>Named on their card, but no skill folder on this laptop holds it.</span>
                  )}
                  {s.resolvedFrom ? (
                    <Detail text={`Resolves to ${s.resolvedFrom}`} label="where it lives on disk" />
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="detail-note">
          Loaded or not: not measured. Agents do not report which skills they actually loaded,
          so an assigned skill is a request, not proof it was read.
        </p>
      </div>

      {agent.tools.length > 0 ? (
        <div>
          <div className="sub-head">Tools</div>
          <div className="chiplist">{agent.tools.map((t) => <span className="chip" key={t}>{t}</span>)}</div>
        </div>
      ) : null}

      <div>
        <div className="sub-head">What it was taught</div>
        {!extra ? <Pending state={extraState} what="training files" /> : extra.training.length === 0 ? (
          <div className="empty">Nothing trained for this designation, tier or agent</div>
        ) : extra.training.map((t) => (
          <div key={t.file} className="training">
            <div className="skill-from mono">{t.file}</div>
            <pre className="training-text">{t.text}</pre>
          </div>
        ))}
        {extra?.roleDocs && extra.roleDocs.length > 0 ? (
          <p className="detail-note mono">Pasted at hiring: {extra.roleDocs.join(', ')}</p>
        ) : null}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ Permissions

const ADVISORY =
  'Advisory, not a sandbox. Enforced by the agent\u2019s orders, not by the OS. Amber holds a request that gets filed; it cannot stop a command.'

export function PermissionsTab({
  run, agent, matrix, matrixState,
}: { run: RunExt; agent: AgentExt; matrix: CapabilityMatrix | null; matrixState: 'loading' | 'present' | 'missing' }) {
  if (matrixState === 'loading') return <div className="empty">Reading what they are allowed to do</div>
  if (!matrix) return <div className="empty">The rules file is missing, so there is nothing to show here</div>

  const ceiling = run.ceiling ?? null
  const rows = permissionsFor(matrix, agent.role, ceiling)
  const sum = summarise(rows)
  const editProject = rows.find((x) => x.id === 'edit')?.cells.project === 'allowed'
  const blast = editProject && run.projectRoot ? run.projectRoot : `runs/${run.runId}/`

  return (
    <>
      <p className="advisory">{ADVISORY}</p>
      <div className="dl">
        <Row
          k="Most powerful without asking"
          v={sum.widest ? `${sum.widest.label} (${sum.widest.id}), allowed at ${sum.widest.scope}` : 'nothing allowed'}
        />
        <Row
          k="Also without asking"
          v={sum.alsoAllowed.length ? sum.alsoAllowed.map((a) => `${a.id} at ${a.scope}`).join(', ') : 'nothing else that changes anything'}
        />
        <Row k="Cells" v={`${sum.counts.allowed} allowed, ${sum.counts.approval} need approval, ${sum.counts.refused} refused`} mono />
        <Row k="Blast radius" v={blast} mono />
        <Row k="Run ceiling" v={ceiling ?? 'none set'} mono />
      </div>
      <div className="perm-wrap">
        <table className="perm">
          <caption className="sr-only">Capabilities for {agent.name}, by scope</caption>
          <thead>
            <tr>
              <th scope="col">Capability</th>
              {SCOPES.map((s) => <th scope="col" key={s}>{s}</th>)}
              <th scope="col">Enforced by</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row"><span className="perm-label">{r.label}</span><span className="perm-id mono">{r.id}</span><span className="perm-enf-inline mono">enforced: {r.enforcement}</span></th>
                {SCOPES.map((s) => (
                  <td key={s} className={`perm-cell is-${r.cells[s].replace('/', '')}`}>{r.cells[s]}</td>
                ))}
                <td className="perm-enf mono">{r.enforcement}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ Activity

export function ActivityTab({ run, extra, extraState }: { run?: RunExt; extra: AgentExtra | null; extraState: Load }) {
  if (!extra) return <Pending state={extraState} what="its history" />
  if (extra.events.length === 0) return <div className="empty">Nothing from them yet</div>
  const list = [...extra.events].reverse()
  const names = new Map((run?.agents ?? []).map((x) => [x.id, x.name]))
  return (
    <ol className="alog" data-testid="activity">
      {list.map((e, i) => (
        <li key={`${e.at}-${i}`} className={`alog-row is-${e.level ?? 'info'}`}>
          <span className="alog-time mono">{stampOf(e.at)}</span>
          <span className="alog-kind mono">{kindWord(e.kind)}</span>
          <span className="alog-msg">{(() => { const p = plainEvent(e, names); return <>{p.head}<Detail text={p.detail} raw={e.msg} /></> })()}</span>
        </li>
      ))}
    </ol>
  )
}

// ------------------------------------------------------------------ Reports

const VERDICT_WORD: Record<string, string> = {
  submitted: 'Waiting to be checked',
  accepted: 'Checked and accepted',
  rejected: 'Rejected',
  'changes-requested': 'Sent back for changes',
  superseded: 'Replaced by a newer one',
}

export function ReportsTab({ run, agent }: { run: RunExt; agent: AgentExt }) {
  const reports = [...agent.reports].reverse()
  const names = new Map(run.agents.map((x) => [x.id, x.name]))
  const thread = run.messages.filter((m) => m.to === agent.id).slice().reverse()
  return (
    <>
      <div>
        <div className="sub-head">What they handed in, and what the checker said</div>
        {reports.length === 0 ? <div className="empty">Nothing reported yet</div> : (
          <div className="thread" data-testid="reports">
            {reports.map((r, i) => (
              <div className="report-item" key={`${r.at}-${i}`}>
                {(() => { const p = plainOr(r.summary, names, 'Written in technical shorthand before plain summaries were required. The original is under Technical detail.'); return <><div className="report-sum">{p.head || 'No summary was written'}</div><Detail text={p.detail} /></> })()}
                <div className="report-meta">
                  {stampOf(r.at)} · to {r.to ? names.get(r.to) ?? r.to : 'the person they report to'} · {isOpenReport(r) && runEnded(run) ? 'Never checked: the run has ended' : VERDICT_WORD[r.verdict || 'submitted'] ?? r.verdict}
                  {r.verifiedBy ? ` by ${names.get(r.verifiedBy) ?? r.verifiedBy}` : ''}
                </div>
                {typeof (r as { round?: number }).round === 'number' && (r as { round?: number }).round! > 0 ? <div className="report-meta">sent back {(r as { round?: number }).round} of 3 times before it comes to you</div> : null}
                {r.reason ? (() => { const p = plainOr(r.reason, names, 'written in technical shorthand, see below.'); return <><div className="report-meta">Why: {p.head}</div><Detail text={p.detail} /></> })() : null}
                {r.evidence ? <Detail text={r.evidence} label="The proof" /> : null}
              </div>
            ))}
          </div>
        )}
      </div>
      <div>
        <div className="sub-head">Your questions and orders</div>
        {thread.length === 0 ? <div className="empty">You have not asked this one anything</div> : (
          <div className="thread">
            {thread.map((m) => (
              <div className={`thread-item ${m.kind === 'order' ? 'is-order' : ''}`} key={m.id}>
                <div className="thread-kind">{m.kind === 'order' ? 'Your order' : 'Your question'} · {stampOf(m.at)}</div>
                <div className="thread-q">{m.question}</div>
                {m.state === 'answered'
                  ? <div className="thread-a">{m.answer}</div>
                  : <div className="thread-pending">not answered yet</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
