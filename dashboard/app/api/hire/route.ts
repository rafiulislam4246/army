import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { refuseUnlessSameOrigin } from '@/lib/guard'
import { readJsonBody } from '@/lib/body'
import { nothingSaved } from '@/lib/postWrite'
import { RUNS, readJson, safeRun } from '@/lib/state'
import { resolveSkillFile } from '@/lib/skills'
import { runEnded } from '@/lib/reports'
import type { Agent, Run } from '@/lib/types'
import { parseRoleCard } from '@/components/sections/roles/parse'
import {
  CARD_EXEMPT_ID, DEFAULT_MODEL, ID_RE, MODELS, SKILLS, SKILL_RE, cliIdOfCard, tierOfCliId, verifierIssues,
  type Model, type PlanAgent, type Tier, type VerifierIssue,
} from '@/components/staffing/model'
import { catalogueDepartments, cliHire, readRoleTexts, type NewPerson } from '@/components/staffing/save'

// "Add someone under this person" (docs/PLAN-CONVERSATION.md, step S7). GET suggests a person,
// POST hires one: `army hire` on a throwaway copy first, then the same command for real.

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'no-store' }
const ROOT = () => path.dirname(RUNS)

/** Who can be added here. There is one commander on a run, and it is the session Rafiul talks to. */
const ROLES = ['manager', 'tech-head', 'staff', 'qa'] as const
type NewRole = (typeof ROLES)[number]

type Army = Pick<Run, 'phase' | 'agents'>
const armyOf = (dir: string): Army | null => {
  const a = readJson<Army | null>(path.join(dir, 'army.json'), null)
  return a && Array.isArray(a.agents) ? a : null
}
/** Staff do the work and a tester never accepts any, so a report to either would wait for ever. */
const canCheckWork = (a: Pick<Agent, 'role'>) => a.role !== 'staff' && a.role !== 'qa'

/** A person of the run as the verifier rule reads them. The supervisor is a program and checks nobody's work. */
const asPlanned = (agents: Agent[]): PlanAgent[] => agents.filter((a) => a.id !== CARD_EXEMPT_ID).map((a) => ({
  id: a.id, name: a.name, role: a.role, title: a.title, model: a.model ?? DEFAULT_MODEL[a.role], reportsTo: a.reportsTo ?? null, skills: a.skills ?? [], tasks: [],
}))
/** The pairs the new person is in. An old weak pair elsewhere on the run is not theirs. */
function pairsOf(agents: Agent[], p: Pick<PlanAgent, 'id' | 'role' | 'model' | 'reportsTo'>): VerifierIssue[] {
  return verifierIssues([...asPlanned(agents), { name: '', title: '', skills: [], tasks: [], ...p }]).filter((i) => i.verifier === p.id || i.verified === p.id)
}

// ------------------------------------------------------------------ the suggestion

interface Card { slug: string; name: string; title: string; department: string | null; skills: string[] }
interface Suggestion { designation: string; model: Model; skills: string[]; why: { designation: string; model: string; skills: string } }

/** The skills a role card names, as far as they exist on this laptop. */
function skillsOfCard(text: string): string[] {
  const part = text.split(/^## Skills to load$/m)[1]?.split(/^## /m)[0] ?? ''
  return [...part.matchAll(/^- `([^`]+)`/gm)].map((m) => m[1]).filter((s) => SKILL_RE.test(s) && resolveSkillFile(s)).slice(0, 3)
}
const departmentId = (name: string | null) => (name ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams
  const dir = safeRun(q.get('run'))
  const army = dir ? armyOf(dir) : null
  const anchor = army?.agents.find((a) => a.id === q.get('agent'))
  if (!army || !anchor) return NextResponse.json({ error: 'no such run or person' }, { status: 404 })

  const { agents } = army
  const ids = catalogueDepartments(ROOT())
  const all = readRoleTexts(ROOT()).map(({ slug, text }) => {
    const c = parseRoleCard(text, slug)
    const department = departmentId(c.department)
    return {
      card: { slug, name: c.name, title: c.accountableFor ?? c.name, department: c.department, skills: skillsOfCard(text) } satisfies Card,
      department: ids.includes(department) ? department : null, reportsTo: c.reportsTo, tier: tierOfCliId(cliIdOfCard(text)),
    }
  }).filter((c) => c.card.slug !== 'owner' && c.tier !== 'commander' && c.department)
  const named = (slug?: string | null) => all.find((c) => c.card.slug === slug)

  // Beside a person who cannot check work, under a person who can.
  const beside = !canCheckWork(anchor)
  const boss = beside
    ? agents.find((a) => a.id === anchor.reportsTo && canCheckWork(a)) ?? agents.find((a) => a.role === 'commander') ?? agents.find(canCheckWork)
    : anchor
  const role: NewRole = anchor.role === 'commander' ? (agents.some((a) => a.role === 'manager') ? 'tech-head' : 'manager')
    : anchor.role === 'manager' ? 'tech-head' : anchor.role === 'qa' ? 'qa' : 'staff'
  const why = {
    role: anchor.role === 'commander' ? (role === 'manager' ? 'the project has no manager yet' : 'the project has a manager already, so the next person here leads a team')
      : anchor.role === 'manager' ? 'a manager works through heads, who each lead a team'
      : beside ? `the same kind of work as ${anchor.name}` : `${anchor.name} checks the work of the people who do it`,
    reportsTo: beside ? `beside ${anchor.name} and not under them, because only a head can check work` : `you opened this from ${anchor.name}`,
  }

  const job = (r: NewRole): { slug: string; why: string } => {
    if (r === 'manager') return { slug: 'delivery-manager', why: 'the job of a manager on every project here' }
    if (r === 'tech-head') return { slug: 'function-head', why: 'the job of somebody who leads a team and checks its work' }
    if (r === 'qa') return { slug: 'qa-analyst-and-tester', why: 'the job of somebody who tries to break the work' }
    if (anchor.role === 'staff' && named(anchor.designation)) return { slug: anchor.designation!, why: `the same job as ${anchor.name}, so they can share the work` }
    const team = agents.filter((a) => a.role === 'staff' && a.reportsTo === boss?.id && named(a.designation))
    const count = (a: Agent) => team.filter((x) => x.designation === a.designation).length
    const most = [...team].sort((a, b) => count(b) - count(a))[0]
    if (most) return { slug: most.designation!, why: `the same job as ${most.name}, who already works there` }
    const here = all.filter((c) => c.department === boss?.department && c.card.slug !== boss?.designation && c.tier === 'staff')
    const bossJob = named(boss?.designation)?.card.name
    const own = here.find((c) => c.card.slug === 'software-developer') ?? here.find((c) => c.reportsTo === bossJob) ?? here.find((c) => all.some((x) => x.department === c.department && x.card.name === c.reportsTo))
    if (own && boss?.department !== 'executive') return { slug: own.card.slug, why: `a job in the department of ${boss?.name}` }
    return { slug: 'software-developer', why: 'most of the work under a head here is building' }
  }
  const model = (r: NewRole): { model: Model; why: string } => {
    const usual = DEFAULT_MODEL[r]
    const order: Model[] = [usual, ...(['opus', 'sonnet', 'haiku'] as const).filter((m) => m !== usual)]
    const weak = (m: Model) => pairsOf(agents, { id: '(new)', role: r, model: m, reportsTo: boss?.id ?? null }).find((i) => i.kind === 'weaker')
    const pick = order.find((m) => !weak(m)) ?? usual
    if (pick === usual) return { model: pick, why: `the usual one for ${r === 'staff' ? 'doing the work' : r === 'manager' ? 'planning the work' : 'checking work'}` }
    const who = agents.find((a) => a.id === weak(usual)?.verifier)
    return { model: pick, why: who ? `${who.name} would check their work, and the one who checks is never on a weaker model` : 'the one who checks is never on a weaker model than the work' }
  }
  const suggest = (r: NewRole): Suggestion => {
    const j = job(r), m = model(r), own = named(j.slug)?.card.skills ?? []
    const usual = SKILLS[r].filter((s) => resolveSkillFile(s))
    return {
      designation: j.slug, model: m.model, skills: own.length ? own : usual,
      why: { designation: j.why, model: m.why, skills: own.length ? 'the first ones written down for this job' : 'the usual ones for this kind of work' },
    }
  }

  let n = 1
  while (agents.some((a) => a.id === `person-${n}`)) n++
  return NextResponse.json({
    id: `person-${n}`, role, reportsTo: boss?.id ?? '', why,
    suggested: Object.fromEntries(ROLES.map((r) => [r, suggest(r)])),
    cards: all.map((c) => c.card),
  }, { headers: NO_STORE })
}

// ------------------------------------------------------------------ the hire

const TEXT = { id: 64, name: 80, title: 300, role: 20, designation: 64, model: 20, reportsTo: 64 } as const
const FIELDS = ['runId', ...Object.keys(TEXT), 'skills']

/** The CLI reads a value that begins with `--` as an option, so "--over-ceiling" as a title would lift the ceiling. */
const optionLike = (v: string) => v.startsWith('--')

function parseBody(body: unknown): { ok: true; person: NewPerson } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error })
  if (!body || typeof body !== 'object' || Array.isArray(body)) return no('body must be a JSON object')
  const b = body as Record<string, unknown>
  for (const k of Object.keys(b)) if (!FIELDS.includes(k)) return no(`unknown field ${k}; /api/hire takes ${FIELDS.join(', ')}`)
  if (typeof b.runId !== 'string') return no('runId must be the id of a run')
  if (optionLike(b.runId.trim())) return no('runId is refused: it begins with --, which the army command would read as an instruction to itself')
  const p: Record<string, string> = {}
  for (const [k, most] of Object.entries(TEXT)) {
    const v = typeof b[k] === 'string' ? b[k].trim() : ''
    if (!v) return no(`${k} is required, as text`)
    if (optionLike(v)) return no(`${k} is refused: it begins with --, which the army command would read as an instruction to itself`)
    if (/[\p{Cc}\u2028\u2029]/u.test(v)) return no(`${k} must be one line of plain text`)
    if (v.length > most) return no(`${k} is too long: at most ${most} characters`)
    p[k] = v
  }
  if (!ID_RE.test(p.id)) return no('id must be lower-case letters, digits and dashes')
  if (!(ROLES as readonly string[]).includes(p.role)) return no(`role must be one of ${ROLES.join(', ')}`)
  if (!(MODELS as readonly string[]).includes(p.model)) return no(`model must be one of ${MODELS.join(', ')}`)
  if (!Array.isArray(b.skills) || b.skills.length > 20 || !b.skills.every((s) => typeof s === 'string')) return no('skills must be a list of at most 20 skill names')
  const skills = (b.skills as string[]).map((s) => s.trim())
  for (const s of skills) {
    if (optionLike(s)) return no(`skills is refused: ${JSON.stringify(s)} begins with --, which the army command would read as an instruction to itself`)
    if (!SKILL_RE.test(s)) return no(`${JSON.stringify(s)} is not a skill name`)
  }
  return { ok: true, person: { ...p, runId: b.runId, skills } as NewPerson }
}

/** Hires that are being made at this moment, so a second press never reaches the command. */
const inHand = new Set<string>()

const refuse = (error: string, status: number) => nothingSaved(NextResponse.json({ error }, { status }))
/** Not marked as refused: something may be on disk, and the page has to say so. */
const unsure = (words: string) => NextResponse.json({ error: `This may have been saved. The army command stopped with: ${words}` }, { status: 500 })

export async function POST(request: Request) {
  const refused = refuseUnlessSameOrigin(request)
  if (refused) return nothingSaved(refused)
  const parsed = await readJsonBody(request)
  if (!parsed.ok) return nothingSaved(NextResponse.json({ error: parsed.error }, { status: parsed.status }))
  const body = parseBody(parsed.body)
  if (!body.ok) return refuse(body.error, 400)
  const p = body.person
  const dir = safeRun(p.runId)
  if (!dir) return refuse(`no run ${p.runId}`, 404)
  // The command writes in the runs/ beside its own bin/. A dashboard shown other runs must not hire here.
  const root = ROOT()
  if (path.join(root, 'runs') !== RUNS || !fs.existsSync(path.join(root, 'bin', 'army.mjs'))) {
    return refuse('There is no army command beside these runs, so nobody can be added from here.', 500)
  }
  const army = armyOf(dir)
  if (!army) return refuse('army.json is unreadable; nobody was added', 500)

  // The first sentences of the CLI's own refusals: test/hire-route.test.ts holds them equal.
  if (runEnded(army)) return refuse(`hire refused: this run is ${army.phase}, so nobody would start a new person on it. Nothing was changed.`, 409)
  if (army.agents.some((a) => a.id === p.id)) return refuse(`hire refused: ${p.id} is already on this run, and hiring again would wipe the work on record for them. Nothing was changed.`, 409)
  const nameOf = (id: string) => (id === p.id ? p.name : army.agents.find((a) => a.id === id)?.name ?? id)
  const boss = army.agents.find((a) => a.id === p.reportsTo)
  if (boss && (!canCheckWork(boss) || boss.id === CARD_EXEMPT_ID)) return refuse(`${boss.name} cannot have people under them, because only a head can check work. Pick a head, the manager or the commander.`, 422)
  const pairs = pairsOf(army.agents, { id: p.id, role: p.role as Tier, model: p.model as Model, reportsTo: p.reportsTo })
  const weak = pairs.filter((i) => i.kind === 'weaker')
  if (weak.length) {
    return refuse(`${weak.map((i) => `${nameOf(i.verifier)} is on ${i.verifierModel} and would check the work of ${nameOf(i.verified)} on ${i.verifiedModel}.`).join(' ')} The one who checks is never on a weaker model than the work, so pick another model.`, 422)
  }

  const key = `${p.runId}/${p.id}`
  if (inHand.has(key)) return refuse(`${p.name} is being added right now by an earlier press.`, 409)
  inHand.add(key)
  try {
    const trial = await cliHire(root, RUNS, p, { trial: true })
    if (!trial.ok) return refuse(trial.message, 422)
    const since = new Date().toISOString()
    // It takes the run's lock itself, so this route must not hold it.
    const hire = await cliHire(root, RUNS, p, { trial: false })
    const there = armyOf(dir)?.agents.find((a) => a.id === p.id)
    if (hire.ok && there) {
      const notes = pairs.map((i) => `${nameOf(i.verifier)} on ${i.verifierModel} would check the work of ${nameOf(i.verified)} on ${i.verifiedModel}. Fable is not ranked against the others, so judge this pair yourself.`)
      return NextResponse.json({ id: there.id, name: there.name, employeeId: there.employeeId ?? null, notes }, { headers: NO_STORE })
    }
    // Stopped after it had begun to write: the person is on the run, or has an employee record already.
    const company = readJson<{ employees?: { name: string; createdAt: string }[] } | null>(path.join(root, 'company.json'), null)
    if (there || hire.ok || !company || company.employees?.some((e) => e.name === p.name && e.createdAt >= since)) return unsure(hire.message)
    return refuse(hire.message, 422)
  } finally {
    inHand.delete(key)
  }
}
