'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Detail } from '@/components/shell/Detail'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, Minus, Plus, X } from 'lucide-react'
import Empty from '@/components/shell/Empty'
import { useJson } from '@/components/shell/useJson'
import { useShell } from '@/components/shell/ShellContext'
import { useRunById } from '@/components/shell/useRunById'
import NotSaved from '@/components/NotSaved'
import { postForReply, type Posted } from '@/lib/postWrite'
import { buildBoard } from '@/lib/board'
import { matrixRows, type CapabilityFile } from '@/lib/permissions'
import type { Company } from '@/lib/types'
import {
  COORDINATION_CEILING, DEFAULT_MODEL, MAX_COUNT, MODELS, MODEL_WHY, NOT_MEASURED, SKILLS, TIERS,
  baselineFor, costLines, costTotal, expand, freshKey, idsOf, keyStemFor, markRow, removedKeys,
  tierOfCliId, validatePlan, verifierIssues,
  type Basis, type BaselineRow, type CostLine, type Model, type ModelFigure, type OrgPattern, type PlanFile,
  type RoleCardLite, type Row, type Tier,
} from './model'
import s from './staffing.module.css'

// /staffing (BRIEF.md Job 4): pick a project, see the roster the myarmy skill would
// recommend and why, change it, and save the plan `army plan --file` takes. Saving
// writes army/staffing/<runId>.plan.json and starts nothing.

interface Sources {
  cards: RoleCardLite[]
  patterns: OrgPattern[]
  departments: string[]
  figures: ModelFigure[]
  saved: Record<string, PlanFile>
}

interface SaveResult { state: 'idle' | 'saving' | Posted; text: string; plan?: PlanFile; file?: string }
const NOT_SAVING: SaveResult = { state: 'idle', text: '' }

const TIER_WORD: Record<Tier, string> = { commander: 'Commander', manager: 'Manager', 'tech-head': 'Technical head', staff: 'Staff', qa: 'QA' }
const fmt = (n: number) => n.toLocaleString('en-US')
const strip = (rows: BaselineRow[]): Row[] => rows.map(({ why: _why, ...r }) => r)

export default function StaffingView() {
  const { snap, company, selectRun } = useShell()
  const { data, state } = useJson<Sources>('/api/staffing', 0)
  const caps = useJson<{ present: boolean; matrix: CapabilityFile | null }>('/api/capabilities', 0)
  const search = useSearchParams()
  const router = useRouter()
  const pathname = usePathname() ?? '/staffing'

  // The project list, as the Departments section walks it: department, then project.
  // A run nobody is on yet has no department, so it is listed after, as "No roster yet".
  const board = useMemo(() => buildBoard(snap.runs, company as Company | null), [snap.runs, company])
  const unstaffed = useMemo(() => snap.runs.filter((r) => !(r.agents ?? []).length), [snap.runs])
  const runId = search.get('run')
  const run = useRunById(snap.runs, runId)
  const roster = run?.agents ?? []

  const pick = (id: string) => {
    const q = new URLSearchParams(search.toString())
    if (id) q.set('run', id); else q.delete('run')
    if (id) selectRun(id)   // the sidebar and its Autopilot switch go with him
    router.replace(`${pathname}${q.toString() ? `?${q}` : ''}`, { scroll: false })
  }

  const cards = data?.cards ?? []
  const defaultPattern = data?.patterns.find((p) => p.isDefault)?.n ?? 2
  const [basis, setBasis] = useState<Basis>({ kind: 'pattern', pattern: 2 })
  const [rows, setRows] = useState<Row[]>([])
  const [ack, setAck] = useState(false)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  // Kept with the run it was about, so an answer that comes after he picked another project is not shown as that project's.
  const [lastSave, setLastSave] = useState<SaveResult & { runId?: string }>(NOT_SAVING)
  const save: SaveResult = lastSave.runId === run?.runId ? lastSave : NOT_SAVING
  const setSave = (r: SaveResult) => setLastSave({ ...r, runId: run?.runId })

  const saveFailed = save.state === 'refused' || save.state === 'maybe' || save.state === 'unknown' ? save.state : null

  // On picking a project: his saved plan if there is one, else the roster on record,
  // else the recommendation for the pattern ORG-PATTERNS calls the default.
  useEffect(() => {
    if (!data || !run || loadedFor === run.runId) return
    const saved = data.saved[run.runId]
    if (saved?.staffing?.rows?.length) {
      setBasis(saved.staffing.basis)
      setRows(saved.staffing.rows)
      setAck(saved.staffing.weakerVerifier?.acknowledged ?? false)
    } else {
      const b: Basis = roster.length ? { kind: 'roster' } : { kind: 'pattern', pattern: defaultPattern }
      setBasis(b)
      setRows(strip(baselineFor(b, cards, roster)))
      setAck(false)
    }
    setLastSave((l) => (l.state === 'saved' ? NOT_SAVING : l))   // a warning is still true when he comes back to its project
    setLoadedFor(run.runId)
  }, [data, run, roster, cards, defaultPattern, loadedFor])

  const baseline = useMemo(() => (run && cards.length ? baselineFor(basis, cards, roster) : []), [basis, cards, roster, run])
  const agents = useMemo(() => expand(rows, cards), [rows, cards])
  const errors = useMemo(() => validatePlan(agents, {
    roleSlugs: cards.map((c) => c.slug),
    departments: data?.departments ?? [],
    current: roster.map((a) => ({ id: a.id, role: a.role })),
    phase: run?.phase,
    live: { agents: roster, tasks: run?.tasks ?? [] },
  }), [agents, cards, data?.departments, roster, run?.phase, run?.tasks])
  const issues = useMemo(() => verifierIssues(agents), [agents])
  const weaker = issues.filter((i) => i.kind === 'weaker')
  const removed = removedKeys(rows, baseline)
  const edited = rows.filter((r) => markRow(r, baseline).kind !== 'same').length + removed.length
  const figures = data?.figures ?? []
  const mine = costLines(agents, figures)
  const recommended = costLines(expand(strip(baseline), cards), figures)

  const needs = useMemo(() => {
    const m = caps.data?.present ? caps.data.matrix : null
    const out: Partial<Record<Tier, { approval: string[]; refused: string[] }>> = {}
    if (!m) return out
    for (const t of TIERS) {
      const r = matrixRows(m, { role: t, ceiling: 'none' })
      out[t] = { approval: r.filter((x) => x.effective === 'approval').map((x) => x.id), refused: r.filter((x) => x.effective === 'refused').map((x) => x.id) }
    }
    return out
  }, [caps.data])

  const setRow = (key: string, patch: Partial<Row>) => { setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r))); setSave({ state: 'idle', text: '' }) }
  const removeRow = (key: string) => { setRows((rs) => rs.filter((r) => r.key !== key)); setSave({ state: 'idle', text: '' }) }
  const putBack = (key: string) => {
    const b = baseline.find((x) => x.key === key)
    if (b) setRows((rs) => [...rs, strip([b])[0]])
  }
  const [addSlug, setAddSlug] = useState('')
  const addRow = () => {
    const c = cards.find((x) => x.slug === addSlug)
    if (!c) return
    const tier = tierOfCliId(c.cliId)
    const head = rows.find((r) => r.tier === (tier === 'staff' ? 'tech-head' : 'commander')) ?? rows.find((r) => r.tier === 'commander')
    setRows((rs) => [...rs, {
      key: freshKey(keyStemFor(tier, c.slug), rs), designation: c.slug, tier, count: 1, model: DEFAULT_MODEL[tier],
      reportsTo: tier === 'commander' ? null : head?.key ?? 'commander', skills: [...SKILLS[tier]], department: null,
    }])
    setAddSlug('')
    setSave({ state: 'idle', text: '' })
  }
  const changeBasis = (v: string) => {
    if (!run) return
    const b: Basis = v === 'roster' ? { kind: 'roster' } : { kind: 'pattern', pattern: Number(v) }
    setBasis(b)
    setRows(strip(baselineFor(b, cards, roster)))
    setAck(false)
    setSave({ state: 'idle', text: '' })
  }

  const doSave = async () => {
    if (!run) return
    setSave({ state: 'saving', text: 'Checking the plan on a practice copy first, then saving it.' })
    const { posted, reply } = await postForReply('/api/staffing', { runId: run.runId, basis, rows, acceptWeakerVerifier: ack })
    const j = (reply ?? {}) as { error?: string; file?: string; cli?: string; plan?: PlanFile }
    if (posted === 'saved') setSave({ state: 'saved', text: j.cli ?? 'Saved.', plan: j.plan, file: j.file })
    else setSave({ state: posted, text: j.error ?? '' })
  }

  if (state === 'loading' && !data) return <p className="shell-loading" role="status">Reading the role cards, the team patterns and what past runs cost.</p>
  if (state === 'failed' && !data) return <Empty title="Could not read what a recommendation is built from">The dashboard's server did not answer, so nothing is recommended rather than a guess.</Empty>
  if (data && !data.cards.length) return <Empty title="No role cards yet">A recommendation is built from the role cards, and there are none yet.</Empty>

  const pattern = basis.kind === 'pattern' ? data?.patterns.find((p) => p.n === basis.pattern) : null
  const rowKeys = rows.map((r) => r.key)

  return (
    <div className={s.wrap} data-testid="staffing">
      <section className={s.card} aria-labelledby="st-pick">
        <h2 id="st-pick" className={s.cardTitle}>Project</h2>
        <div className={s.controls}>
          <label className={s.field}>
            <span className={s.fieldLabel}>Department, then project</span>
            <select value={run?.runId ?? ''} onChange={(e) => pick(e.target.value)} data-testid="st-project">
              <option value="">Pick a project</option>
              {board.staffed.map((d) => (
                <optgroup key={d.id} label={d.name}>
                  {d.projects.map((p) => <option key={`${d.id}-${p.runId}`} value={p.runId}>{p.project} · {p.agents.length} here</option>)}
                </optgroup>
              ))}
              {unstaffed.length ? (
                <optgroup label="No roster yet">
                  {unstaffed.map((r) => <option key={`none-${r.runId}`} value={r.runId}>{r.project || r.runId}</option>)}
                </optgroup>
              ) : null}
            </select>
          </label>
          {run ? (
            <label className={s.field}>
              <span className={s.fieldLabel}>Start from</span>
              <select value={basis.kind === 'roster' ? 'roster' : String(basis.pattern)} onChange={(e) => changeBasis(e.target.value)} data-testid="st-basis">
                {roster.length ? <option value="roster">The roster on record ({roster.length})</option> : null}
                {(data?.patterns ?? []).map((p) => <option key={p.n} value={p.n}>Pattern {p.n}: {p.title}{p.isDefault ? ' (the default)' : ''}</option>)}
              </select>
            </label>
          ) : null}
        </div>
        {run ? (
          <p className={s.note} data-testid="st-basis-why">
            {basis.kind === 'roster'
              ? <>Starting from the {roster.length} people already on this project. The model beside each is the one they run on now.</>
              : pattern
                ? <>Recommended from team pattern {pattern.n}, {pattern.title}: {pattern.headcount} people{pattern.shape ? ` (${pattern.shape})` : ''}. It fits when: {pattern.fits}</>
                : null}
            {data?.saved[run.runId] ? <> Showing the plan you saved {new Date(data.saved[run.runId].staffing.savedAt).toLocaleString()}.</> : null}
          </p>
        ) : <p className={s.note}>The same projects the Departments section lists. Pick one to see the team we recommend for it.</p>}
      </section>

      {run ? (
        <>
          <section className={s.card} aria-labelledby="st-roster">
            <div className={s.cardHead}>
              <h2 id="st-roster" className={s.cardTitle}>Roster</h2>
              <p className={s.counts} data-testid="st-counts">
                {agents.length} agents in {rows.length} roles · {edited ? `${edited} changed by you` : 'as recommended'}
              </p>
            </div>
            <ul className={s.rows}>
              {rows.map((r) => {
                const card = r.designation ? cards.find((c) => c.slug === r.designation) : undefined
                const mark = markRow(r, baseline)
                const why = baseline.find((b) => b.key === r.key && b.model === r.model)?.why
                  ?? (mark.kind === 'added' ? `${r.model}: your choice` : MODEL_WHY[r.tier].startsWith(r.model) ? MODEL_WHY[r.tier] : `${r.model}: your choice; the default for ${TIER_WORD[r.tier].toLowerCase()} is ${MODEL_WHY[r.tier]}`)
                const need = needs[r.tier]
                return (
                  <li key={r.key} className={`${s.row} ${mark.kind !== 'same' ? s.rowEdited : ''}`} data-testid={`st-row-${r.key}`} data-edited={mark.kind}>
                    <div className={s.rowHead}>
                      <div className={s.rowName}>
                        <span className={s.roleName}>{card?.name ?? r.key}</span>
                        <span className={s.tierPill}>{TIER_WORD[r.tier]}</span>
                        {mark.kind === 'added' ? <span className={s.changed} data-testid="st-mark">Added by you</span> : null}
                        {mark.kind === 'changed' ? (
                          <span className={s.changed} data-testid="st-mark">
                            Changed by you: {mark.fields.map((f) => `${f.field} ${f.from} → ${f.to}`).join(' · ')}
                          </span>
                        ) : null}
                      </div>
                      {r.tier !== 'commander' ? (
                        <button type="button" className={s.iconBtn} onClick={() => removeRow(r.key)} aria-label={`Remove ${card?.name ?? r.key}`} data-testid={`st-remove-${r.key}`}>
                          <X size={16} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                    {weaker.filter((i) => idsOf(r).includes(i.verifier)).map((i) => (
                      <p key={`${i.verifier}-${i.verified}`} className={s.rowWarn} data-testid={`st-row-warn-${r.key}`}>
                        <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span>Warning: {i.text}</span>
                      </p>
                    ))}
                    {card?.question ? <p className={s.question}>Answers: {card.question}</p> : null}
                    <p className={s.why}>{why}</p>
                    <div className={s.grid}>
                      <label className={s.field}>
                        <span className={s.fieldLabel}>Role card</span>
                        <select value={r.designation ?? ''} onChange={(e) => setRow(r.key, { designation: e.target.value || null })} data-testid={`st-card-${r.key}`}>
                          {!r.designation ? <option value="">None on record{r.department ? ` (${r.department})` : ''}</option> : null}
                          {cards.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                        </select>
                      </label>
                      <label className={s.field}>
                        <span className={s.fieldLabel}>Tier</span>
                        <select value={r.tier} onChange={(e) => setRow(r.key, { tier: e.target.value as Tier })} data-testid={`st-tier-${r.key}`}>
                          {TIERS.map((t) => <option key={t} value={t}>{TIER_WORD[t]}</option>)}
                        </select>
                      </label>
                      <div className={s.field}>
                        <span className={s.fieldLabel} id={`st-count-l-${r.key}`}>How many</span>
                        <div className={s.stepper} role="group" aria-labelledby={`st-count-l-${r.key}`}>
                          <button type="button" className={s.iconBtn} disabled={r.count <= 1 || r.tier === 'commander'} onClick={() => setRow(r.key, { count: r.count - 1 })} aria-label="One fewer" data-testid={`st-minus-${r.key}`}><Minus size={16} aria-hidden="true" /></button>
                          <output className={`${s.count} mono`} data-testid={`st-count-${r.key}`} aria-live="polite">{r.count}</output>
                          <button type="button" className={s.iconBtn} disabled={r.count >= MAX_COUNT || r.tier === 'commander'} onClick={() => setRow(r.key, { count: r.count + 1 })} aria-label="One more" data-testid={`st-plus-${r.key}`}><Plus size={16} aria-hidden="true" /></button>
                        </div>
                      </div>
                      <label className={s.field}>
                        <span className={s.fieldLabel}>Model</span>
                        <select value={r.model} onChange={(e) => setRow(r.key, { model: e.target.value as Model })} data-testid={`st-model-${r.key}`}>
                          {MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                      </label>
                      <label className={s.field}>
                        <span className={s.fieldLabel}>Reports to</span>
                        <select value={r.reportsTo ?? ''} disabled={r.tier === 'commander'} onChange={(e) => setRow(r.key, { reportsTo: e.target.value || null })} data-testid={`st-reports-${r.key}`}>
                          {r.tier === 'commander' ? <option value="">Nobody: Rafiul talks to the commander</option> : null}
                          {r.reportsTo && !rowKeys.includes(r.reportsTo) ? <option value={r.reportsTo}>{r.reportsTo} (not in this roster)</option> : null}
                          {rows.filter((p) => p.key !== r.key).map((p) => <option key={p.key} value={p.key}>{p.key}</option>)}
                        </select>
                      </label>
                      <label className={`${s.field} ${s.wide}`}>
                        <span className={s.fieldLabel}>Skills, comma separated</span>
                        <input
                          value={r.skills.join(', ')}
                          onChange={(e) => setRow(r.key, { skills: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })}
                          data-testid={`st-skills-${r.key}`}
                          spellCheck={false}
                        />
                      </label>
                    </div>
                    <p className={s.meta}>
                      <span>Agents: <span className="mono">{idsOf(r).join(', ')}</span></span>
                      {need ? <span>Needs you for: {need.approval.length ? need.approval.join(', ') : 'nothing'}{need.refused.length ? ` · refused: ${need.refused.join(', ')}` : ''}</span> : null}
                    </p>
                  </li>
                )
              })}
            </ul>

            {removed.length ? (
              <p className={s.removed} data-testid="st-removed">
                Removed by you: {removed.map((k) => (
                  <button key={k} type="button" className={s.linkBtn} onClick={() => putBack(k)}>{k} (put back)</button>
                ))}
              </p>
            ) : null}

            <div className={s.add}>
              <label className={s.field}>
                <span className={s.fieldLabel}>Add a role</span>
                <select value={addSlug} onChange={(e) => setAddSlug(e.target.value)} data-testid="st-add-card">
                  <option value="">Pick a role card</option>
                  {cards.map((c) => <option key={c.slug} value={c.slug}>{c.name}{c.department ? ` · ${c.department}` : ''}</option>)}
                </select>
              </label>
              <button type="button" className={s.btn} disabled={!addSlug} onClick={addRow} data-testid="st-add">Add</button>
              <Link className={s.linkBtn} href="/roles">Read the role cards</Link>
            </div>
          </section>

          <div className={s.lower}>
            <section className={`${s.card} ${weaker.length ? s.warnCard : ''}`} aria-labelledby="st-verifier" data-testid="st-verifier">
              <h2 id="st-verifier" className={s.cardTitle}>A verifier is never on a weaker model than what it verifies</h2>
              {weaker.length ? (
                <div role="alert" className={s.warn} data-testid="st-verifier-warn">
                  <p className={s.warnTitle}>Warning: {weaker.length} pair{weaker.length === 1 ? '' : 's'} break{weaker.length === 1 ? 's' : ''} this rule. Save is refused until you raise the verifier or keep it as your decision.</p>
                  <ul className={s.list}>{weaker.map((i) => <li key={`${i.verifier}-${i.verified}`}>{i.text}</li>)}</ul>
                  <label className={s.ack}>
                    <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="st-ack" />
                    <span>Keep it anyway. Save records that I chose this.</span>
                  </label>
                </div>
              ) : (
                <p className={s.okLine} data-testid="st-verifier-ok">Holds: every verifier is on a model at least as strong as the work it checks.</p>
              )}
              {issues.filter((i) => i.kind === 'unranked').map((i) => <p key={`${i.verifier}-${i.verified}`} className={s.muted}>{i.text}</p>)}
              <p className={s.muted}>
                Checked: each technical head against the staff under it, and each QA agent against every staff agent. The manager is not checked: it accepts on evidence the heads already reran, and the skill&apos;s own defaults put it on sonnet over opus heads. Source: the myarmy skill, §4.
              </p>
            </section>

            <section className={s.card} aria-labelledby="st-cost" data-testid="st-cost">
              <h2 id="st-cost" className={s.cardTitle}>Headcount multiplies the model</h2>
              <CostTable lines={mine} label="Your plan" testid="st-cost-mine" />
              <p className={s.muted} data-testid="st-cost-rec">
                The {basis.kind === 'roster' ? 'roster on record' : 'recommendation'}: {recommended.map((l) => `${l.headcount} on ${l.model}`).join(', ') || 'nobody'}
                {' · '}tokens {costTotal(recommended, 'tokens') === null ? NOT_MEASURED : fmt(costTotal(recommended, 'tokens') as number)}.
              </p>
              <p className={s.muted}>
                Dollars: {costTotal(mine, 'usd') === null ? `${NOT_MEASURED}. No entry in any costs.json cites a price, so there is no dollar figure to multiply.` : `$${costTotal(mine, 'usd')}`}
              </p>
              <ul className={s.sources}>
                {mine.map((l) => <li key={l.model}><span className="mono">{l.model}</span>: {l.figure ? l.figure.source : `${NOT_MEASURED}: no ${l.model} agent in any costs.json has a token reading`}</li>)}
              </ul>
            </section>
          </div>

          <section className={s.card} aria-labelledby="st-save">
            <h2 id="st-save" className={s.cardTitle}>Save the plan</h2>
            {agents.length - 1 > COORDINATION_CEILING ? (
              <p className={s.muted} data-testid="st-ceiling">
                {agents.length - 1} agents besides the commander. ORG-PATTERNS puts the coordination ceiling at roughly {COORDINATION_CEILING}: past it, queue a second wave instead of widening.
              </p>
            ) : null}
            {errors.length ? (
              <div className={s.errors} role="alert" data-testid="st-errors">
                <p className={s.warnTitle}>This plan would be refused, for these reasons:</p>
                <ul className={s.list}>{errors.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            ) : null}
            <p className={s.muted}>
              Saving checks the plan for <strong>{run.project || run.runId}</strong> on a practice copy, then keeps it in a file. It does not start anything and does not change the team on any project. Starting a run is a separate step.
              <Detail text={`File: staffing/${run.runId}.plan.json, in the shape army plan --file takes. The check runs that command on a sandbox copy; army.json is not touched.`} />
            </p>
            <div className={s.saveRow}>
              <button
                type="button"
                className={`${s.btn} ${s.btnPrimary}`}
                disabled={!!errors.length || (weaker.length > 0 && !ack) || lastSave.state === 'saving'}
                onClick={doSave}
                data-testid="st-save-btn"
              >
                {save.state === 'saving' ? 'Saving' : 'Save the plan'}
              </button>
              <p className={saveFailed ? s.refusedText : s.muted} aria-live="polite" data-testid="st-save-result">
                {save.state === 'saved' && save.file ? <>Saved to <span className="mono">{save.file}</span>. {save.text}. No run was started.</>
                  : saveFailed ? <NotSaved posted={saveFailed} kind="plan" runId={run.runId} reason={save.text} /> : save.text}
              </p>
            </div>
            {save.state === 'saved' && save.plan ? (
              <details className={s.details}>
                <summary>What Save wrote, and how to load it later</summary>
                <p className={s.muted}>
                  To load it into the run: <span className="mono">{save.plan.staffing.load}</span>. That replaces the run&apos;s entire agents array, so load it before anyone starts.
                </p>
                <pre className={s.pre} data-testid="st-written">{JSON.stringify(save.plan.agents.map((a) => ({ id: a.id, role: a.role, model: a.model, reportsTo: a.reportsTo, designation: a.designation })), null, 1)}</pre>
              </details>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  )
}

function CostTable({ lines, label, testid }: { lines: CostLine[]; label: string; testid: string }) {
  const total = costTotal(lines, 'tokens')
  return (
    <div className={s.costWrap}>
      <table className={s.cost} data-testid={testid}>
        <caption className="sr-only">{label}: tokens by model</caption>
        <thead>
          <tr><th scope="col">Model</th><th scope="col">Agents</th><th scope="col">Per agent (measured on an earlier run)</th><th scope="col">Agents × per agent (projected)</th></tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.model}>
              <th scope="row" className="mono">{l.model}</th>
              <td className="mono">{l.headcount}</td>
              <td className="mono">{l.figure?.tokensMean != null ? `${fmt(l.figure.tokensMean)} tokens` : NOT_MEASURED}</td>
              <td className="mono">{l.tokens !== null ? `${fmt(l.tokens)} tokens` : NOT_MEASURED}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><th scope="row">{label}</th><td className="mono">{lines.reduce((x, l) => x + l.headcount, 0)}</td><td /><td className="mono" data-testid={`${testid}-total`}>{total !== null ? `${fmt(total)} tokens` : NOT_MEASURED}</td></tr>
        </tfoot>
      </table>
    </div>
  )
}
