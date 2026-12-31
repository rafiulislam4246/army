'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, UserPlus } from 'lucide-react'
import type { Agent, Run } from '@/lib/types'
import { runEnded } from '@/lib/reports'
import { postForReply, type Posted } from '@/lib/postWrite'
import NotSaved from '@/components/NotSaved'
import { useJson } from '@/components/shell/useJson'
import { CARD_EXEMPT_ID, DEFAULT_MODEL, MODELS, verifierIssues, type Model, type PlanAgent } from '@/components/staffing/model'
import './add-under.css'

// "Add someone under this person" (docs/PLAN-CONVERSATION.md, step S7). The route suggests a
// person and hires them; every refusal is the route's or the CLI's, never this form's alone.
// It writes in the run the panel is open on, which is not always the one in front.

type NewRole = 'manager' | 'tech-head' | 'staff' | 'qa'
const ROLE_WORD: Record<NewRole, string> = {
  manager: 'Manager: plans the work',
  'tech-head': 'Head: leads a team and checks its work',
  staff: 'Staff: does the work',
  qa: 'Tester: tries to break the work',
}
const MODEL_WORD: Record<Model, string> = { opus: 'Opus, the strongest', sonnet: 'Sonnet, for everyday work', haiku: 'Haiku, the lightest', fable: 'Fable, not ranked against the others' }

interface Card { slug: string; name: string; title: string; department: string | null }
interface Suggestion { designation: string; model: Model; skills: string[]; why: { designation: string; model: string; skills: string } }
interface Proposal {
  id: string
  role: NewRole
  reportsTo: string
  why: { role: string; reportsTo: string }
  suggested: Record<NewRole, Suggestion>
  cards: Card[]
}
interface Added { name: string; employeeId?: string | null; notes?: string[] }

export default function AddUnder({ run, agent }: { run: Run; agent: Agent }) {
  const [open, setOpen] = useState(false)
  const [round, setRound] = useState(0)
  const opener = useRef<HTMLButtonElement | null>(null)
  const wasOpen = useRef(false)
  // Closed by hand: the keyboard goes back to where it came from.
  useEffect(() => { if (wasOpen.current && !open) opener.current?.focus(); wasOpen.current = open }, [open])

  if (agent.id === CARD_EXEMPT_ID) return null   // a program: nobody works under it
  if (runEnded(run)) {
    return (
      <section className="addu" aria-label="Adding people" data-testid="add-under-ended">
        <p className="addu-why">Nobody can be added here, because this project has ended and nobody would start them. Add them on a project that is still going.</p>
      </section>
    )
  }
  return (
    <section className="addu" aria-label="Adding people">
      {open
        ? <Form key={round} run={run} agent={agent} onClose={() => setOpen(false)} onAgain={() => setRound((n) => n + 1)} />
        : (
          <button ref={opener} type="button" className="btn addu-open" onClick={() => setOpen(true)} data-testid="add-under-open">
            <UserPlus size={16} strokeWidth={1.5} aria-hidden="true" />
            Add someone under this person
          </button>
        )}
    </section>
  )
}

function Field({ label, why, children }: { label: string; why?: ReactNode; children: (id: string, describedBy: string | undefined) => ReactNode }) {
  const id = useId()
  return (
    <div className="addu-field">
      <label htmlFor={id} className="addu-label">{label}</label>
      {children(id, why ? `${id}-why` : undefined)}
      {why ? <p id={`${id}-why`} className="addu-why">{why}</p> : null}
    </div>
  )
}

function Form({ run, agent, onClose, onAgain }: { run: Run; agent: Agent; onClose: () => void; onAgain: () => void }) {
  const project = run.project || run.runId
  // Read once, when the form opens. The new person's id comes with it and goes back with every
  // press, so a second press can only be refused, never hire a second person.
  const { data, state } = useJson<Proposal>(`/api/hire?run=${encodeURIComponent(run.runId)}&agent=${encodeURIComponent(agent.id)}`, 0)
  const [edit, setEdit] = useState<{ role?: NewRole; designation?: string; model?: Model; reportsTo?: string; skills?: string; name?: string; title?: string }>({})
  const [busy, setBusy] = useState(false)
  const pressed = useRef(false)
  const [outcome, setOutcome] = useState<{ posted: Posted; error: string; added: Added | null } | null>(null)
  // Who an earlier press asked for, when it got no clear answer. It is never forgotten while this form
  // is open: a refusal that comes after it only says that the last press did nothing.
  const [unclear, setUnclear] = useState<string | null>(null)
  const head = useRef<HTMLHeadingElement | null>(null)

  // From then on the run itself says whether the person came, whatever the last press came back with.
  const arrived = data && unclear !== null ? run.agents.find((a) => a.id === data.id) : undefined
  const added: Added | null = outcome?.added ?? (arrived ? { name: arrived.name, employeeId: arrived.employeeId } : null)
  const isAdded = !!added
  useEffect(() => { head.current?.focus() }, [isAdded])

  if (added) {
    return (
      <div className="addu-form" data-testid="add-under-done" role="status">
        <h2 ref={head} tabIndex={-1} className="addu-title">{added.name} is on {project} now</h2>
        <p className="apanel-a">Nobody is working yet. The commander has to start them, and until then they read &quot;Hired, not started yet&quot; here and the command line keeps listing them for the commander.</p>
        {added.notes?.map((n) => <p key={n} className="addu-why">{n}</p>)}
        {added.employeeId ? <p className="addu-why">Their lasting id is <span className="mono">{added.employeeId}</span>.</p> : null}
        <div className="addu-actions">
          <button type="button" className="btn" onClick={onClose}>Close</button>
          <button type="button" className="btn" onClick={onAgain}>Add another person</button>
        </div>
      </div>
    )
  }

  const title = <h2 ref={head} tabIndex={-1} className="addu-title">Add someone to {project}</h2>
  if (!data) {
    return (
      <div className="addu-form">
        {title}
        <p className="apanel-a" role="status">{state === 'failed' ? 'The dashboard could not work out a suggestion, so nothing is filled in for you. Nothing was saved.' : 'Working out who would fit here.'}</p>
        <div className="addu-actions">
          <button type="button" className="btn" onClick={onClose}>Close</button>
          {state === 'failed' ? <button type="button" className="btn" onClick={onAgain}>Try again</button> : null}
        </div>
      </div>
    )
  }

  const set = (e: typeof edit) => { setEdit((was) => ({ ...was, ...e })); if (unclear === null) setOutcome(null) }
  const role = edit.role ?? data.role
  const s = data.suggested[role]
  const designation = edit.designation ?? s.designation
  const card = data.cards.find((c) => c.slug === designation)
  const nameOfJob = (slug: string) => data.cards.find((c) => c.slug === slug)?.name ?? slug
  const model = edit.model ?? s.model
  const reportsTo = edit.reportsTo ?? data.reportsTo
  const skills = edit.skills ?? s.skills.join(', ')
  const name = edit.name ?? freeName(card?.name ?? 'New person', run.agents)
  const work = edit.title ?? card?.title ?? ''
  const bosses = run.agents.filter((a) => a.role !== 'staff' && a.role !== 'qa')
  const departments = [...new Set(data.cards.map((c) => c.department ?? 'Other'))]
  const why = (chosen: string, suggested: string, reason: string, shown = suggested) =>
    chosen === suggested ? `Suggested: ${reason}.` : `Your choice. We suggested ${shown}: ${reason}.`

  const planned: PlanAgent[] = [
    ...run.agents.filter((a) => a.id !== CARD_EXEMPT_ID).map((a): PlanAgent => ({ id: a.id, name: a.name, role: a.role, title: '', model: a.model ?? DEFAULT_MODEL[a.role], reportsTo: a.reportsTo ?? null, skills: [], tasks: [] })),
    { id: data.id, name, role, title: '', model, reportsTo, skills: [], tasks: [] },
  ]
  const called = (id: string) => (id === data.id ? 'the new person' : run.agents.find((a) => a.id === id)?.name ?? id)
  const pairs = verifierIssues(planned).filter((i) => i.verifier === data.id || i.verified === data.id)

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (pressed.current) return   // the button goes grey only at the next paint; this is at once
    pressed.current = true
    setBusy(true)
    const { posted, reply } = await postForReply('/api/hire', {
      runId: run.runId, id: data.id, name, title: work, role, designation, model, reportsTo,
      skills: skills.split(/[,\n]/).map((x) => x.trim()).filter(Boolean),
    })
    const j = (reply ?? {}) as { error?: string } & Partial<Added>
    if (posted === 'maybe' || posted === 'unknown') setUnclear((was) => was ?? name)
    setOutcome({ posted, error: j.error ?? '', added: posted === 'saved' ? { name: j.name ?? name, employeeId: j.employeeId, notes: j.notes } : null })
    setBusy(false)
    pressed.current = false
  }

  return (
    <form className="addu-form" onSubmit={add} data-testid="add-under-form">
      {title}
      <p className="addu-why">Everything below is a suggestion, and you can change all of it.</p>
      <div className="addu-grid">
        <Field label="What kind of person" why={why(role, data.role, data.why.role, `"${ROLE_WORD[data.role].split(':')[0]}"`)}>
          {(id, by) => (
            <select id={id} aria-describedby={by} value={role} onChange={(e) => set({ role: e.target.value as NewRole })} data-testid="add-under-role">
              {(Object.keys(ROLE_WORD) as NewRole[]).map((r) => <option key={r} value={r}>{ROLE_WORD[r]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Works under" why={why(reportsTo, data.reportsTo, data.why.reportsTo, called(data.reportsTo))}>
          {(id, by) => (
            <select id={id} aria-describedby={by} value={reportsTo} onChange={(e) => set({ reportsTo: e.target.value })} required data-testid="add-under-boss">
              {bosses.some((a) => a.id === reportsTo) ? null : <option value="">Pick who checks their work</option>}
              {bosses.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="Job" why={why(designation, s.designation, s.why.designation, nameOfJob(s.designation))}>
          {(id, by) => (
            <select id={id} aria-describedby={by} value={designation} onChange={(e) => set({ designation: e.target.value })} data-testid="add-under-job">
              {departments.map((d) => (
                <optgroup key={d} label={d}>
                  {data.cards.filter((c) => (c.department ?? 'Other') === d).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                </optgroup>
              ))}
            </select>
          )}
        </Field>
        <Field label="Model they think with" why={why(model, s.model, s.why.model, MODEL_WORD[s.model].split(',')[0])}>
          {(id, by) => (
            <select id={id} aria-describedby={by} value={model} onChange={(e) => set({ model: e.target.value as Model })} data-testid="add-under-model">
              {MODELS.map((m) => <option key={m} value={m}>{MODEL_WORD[m]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Skills, with a comma between them" why={why(skills, s.skills.join(', '), s.why.skills, s.skills.join(', ') || 'none')}>
          {(id, by) => <textarea rows={2} id={id} aria-describedby={by} value={skills} onChange={(e) => set({ skills: e.target.value })} spellCheck={false} autoComplete="off" data-testid="add-under-skills" />}
        </Field>
        <Field label="Name on the team" why={edit.name === undefined ? 'Suggested: the name of the job.' : 'Your choice.'}>
          {(id, by) => <input id={id} aria-describedby={by} value={name} onChange={(e) => set({ name: e.target.value })} required maxLength={80} autoComplete="off" data-testid="add-under-name" />}
        </Field>
        <Field label="What they answer for" why={edit.title === undefined ? 'Suggested: what is written down for this job.' : 'Your choice.'}>
          {(id, by) => <input id={id} aria-describedby={by} value={work} onChange={(e) => set({ title: e.target.value })} required maxLength={300} autoComplete="off" data-testid="add-under-title" />}
        </Field>
      </div>
      {pairs.length ? (
        <div className="addu-warn" data-testid="add-under-pairs">
          <AlertTriangle size={16} strokeWidth={1.5} aria-hidden="true" />
          <div>
            {pairs.map((i) => (
              <p key={`${i.verifier}-${i.verified}`}>
                {capital(called(i.verifier))} would check the work of {called(i.verified)}, on {cap(i.verifierModel)} against {cap(i.verifiedModel)}.{' '}
                {i.kind === 'weaker' ? 'The one who checks is never on a weaker model, so this will be refused. Pick another model.' : 'These two are not ranked, so judge this pair yourself.'}
              </p>
            ))}
          </div>
        </div>
      ) : null}
      <div role="alert" data-testid="add-under-result">
        {outcome?.posted === 'refused' && unclear === null ? (
          <div className="addu-refused">
            <p>Nobody was added.</p>
            <p data-testid="add-under-error"><NotSaved posted="refused" kind="control" runId={run.runId} reason={outcome.error} /></p>
          </div>
        ) : outcome ? (
          <div className="addu-refused">
            {outcome.posted === 'refused'
              ? <p>An earlier press may already have added {unclear}. The page is looking for them on the project, and this turns into a confirmation as soon as they are seen.</p>
              : <p>The dashboard cannot say whether {unclear} was added. If they were, this turns into a confirmation in a few seconds.</p>}
            <p>Pressing the button again is safe: it asks for the same person, so it can never add a second one.</p>
            {outcome.error ? <p>What came back: {outcome.error}</p> : null}
          </div>
        ) : null}
      </div>
      <div className="addu-actions">
        <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-primary addu-go" disabled={busy} data-testid="add-under-go">
          {busy ? `Adding them to ${project}` : `Add this person to ${project}`}
        </button>
      </div>
    </form>
  )
}

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const cap = (m: Model) => MODEL_WORD[m].split(',')[0]

/** The name of the job, with a number when somebody on the run is called that already. */
function freeName(job: string, agents: Agent[]): string {
  const taken = new Set(agents.map((a) => a.name.toLowerCase()))
  let name = job
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${job} ${n}`
  return name
}
