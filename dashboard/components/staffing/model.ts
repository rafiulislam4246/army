// /staffing: the recommended roster for a project, and Rafiul's edit of it.
// Pure and client-safe: no node imports and no "@/" paths, so the page, the API route
// and dashboard/test/staffing.test.ts all run this one file.
//
// Every value here is read from a file on disk or copied from bin/army.mjs with a test
// holding the copy equal. Nothing is invented: a figure with nothing behind it says
// "not measured".
//
// What Save writes is the shape `army plan --file` takes ({ agents: [...] }, plus a
// `staffing` block the CLI ignores). validatePlan() mirrors every refusal plan --file
// makes and adds one it does not (reportsTo must be in the roster), so the screen is
// never looser than the CLI. The API also runs the real CLI on a sandbox copy before
// it writes (components/staffing/save.ts), so a refusal the mirror missed still stops
// the save.

export const TIERS = ['commander', 'manager', 'tech-head', 'staff', 'qa'] as const
export type Tier = (typeof TIERS)[number]
export const MODELS = ['opus', 'sonnet', 'haiku', 'fable'] as const
export type Model = (typeof MODELS)[number]

/** bin/army.mjs DEFAULT_MODEL, copied. test/staffing.test.ts reads army.mjs and holds them equal. */
export const DEFAULT_MODEL: Record<Tier, Model> = {
  commander: 'opus',
  manager: 'sonnet',
  'tech-head': 'opus',
  qa: 'opus',
  staff: 'sonnet',
}

/** The one clause of reasoning per tier's default model, each quoting where it comes from. */
export const MODEL_WHY: Record<Tier, string> = {
  commander: 'opus: the terminal session that holds the chain; never spawned (myarmy skill §5)',
  manager: 'sonnet: scope and sequencing, it accepts on evidence the heads already reran (bin/army.mjs default)',
  'tech-head': 'opus: "the one catching mistakes should be the strongest" (bin/army.mjs default)',
  qa: 'opus: it attacks the build, so it is never weaker than the build (bin/army.mjs default)',
  staff: 'sonnet: "the balanced middle. Most implementation work sits here" (myarmy skill, model table)',
}

/**
 * The skill ranks three models. It does not rank fable ("the other option, when the
 * work suits it"), so a comparison with fable is reported as unranked, never guessed.
 */
const RANK: Partial<Record<Model, number>> = { haiku: 1, sonnet: 2, opus: 3 }

/** Tiers the CLI refuses with no skills named (bin/army.mjs normalizeAgent). */
export const VERIFIER_TIERS: Tier[] = ['tech-head', 'qa']

/** The one agent the CLI takes with no role card (bin/army.mjs DESIGNATION_EXEMPT): it watches the run and does no trade work. */
export const CARD_EXEMPT_ID = 'supervisor'

/** Above this many agents besides the commander, ORG-PATTERNS says queue a second wave. */
export const COORDINATION_CEILING = 8
export const MAX_COUNT = 12

export const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/
export const SKILL_RE = /^[a-z0-9][a-z0-9:_-]{0,79}$/

// ------------------------------------------------------------------ role cards

export interface RoleCardLite {
  slug: string
  name: string
  department: string | null
  question: string | null
  accountableFor: string | null
  deliverable: string | null
  reportsTo: string | null
  verifiedBy: string | null
  /** "CLI identifier today", e.g. `staff-*`, `th-*`, `commander`. Null when the card names none. */
  cliId: string | null
}

/** The tier a role card's CLI identifier implies. A card that names none defaults to staff. */
export function tierOfCliId(cliId: string | null): Tier {
  if (!cliId) return 'staff'
  if (cliId === 'commander') return 'commander'
  if (cliId === 'manager' || cliId === 'mgr') return 'manager'
  if (cliId.startsWith('th-')) return 'tech-head'
  if (cliId.startsWith('qa-')) return 'qa'
  return 'staff'
}

export function cliIdOfCard(text: string): string | null {
  return /^CLI identifier today:\s*`([^`]+)`/m.exec(text)?.[1] ?? null
}

// ------------------------------------------------------------------ org patterns

export interface OrgPattern {
  n: number
  title: string
  headcount: string
  /** The parenthetical after the headcount, e.g. "1 tech-head + 2 staff". */
  shape: string
  fits: string
  /** True for the pattern ORG-PATTERNS.md calls the default. */
  isDefault: boolean
}

/** docs/ORG-PATTERNS.md, read as five patterns. */
export function parsePatterns(md: string): OrgPattern[] {
  const out: OrgPattern[] = []
  const heads = [...md.matchAll(/^## (\d+)\. (.+)$/gm)]
  heads.forEach((h) => {
    const start = (h.index ?? 0) + h[0].length
    // A pattern ends at the next "## " heading, numbered or not ("## The coordination ceiling").
    const next = md.indexOf('\n## ', start)
    const end = next < 0 ? md.length : next
    const body = md.slice(start, end)
    const hc = /\*\*Headcount: ([^*]+)\*\*(?: \(([^)]+)\))?/.exec(body)
    const fits = /\*\*Fits when:\*\* ([\s\S]+?)(?:\n\n|$)/.exec(body)?.[1]?.replace(/\s+/g, ' ').trim() ?? ''
    out.push({
      n: Number(h[1]),
      title: h[2].trim(),
      headcount: hc?.[1]?.trim() ?? '',
      shape: hc?.[2]?.trim() ?? '',
      fits,
      isDefault: /\bThe default\b/.test(body),
    })
  })
  return out
}

// ------------------------------------------------------------------ rows

/** One line of the roster: a role, how many of it, on which model, under whom. */
export interface Row {
  /** Stable id stem. An agent id on record keeps its id; count n adds -2 … -n. */
  key: string
  /** A role card slug in army/roles/, or null for a roster row that never had one. */
  designation: string | null
  tier: Tier
  count: number
  model: Model
  /** Key of the row this one reports to; null only for the commander. */
  reportsTo: string | null
  skills: string[]
  /** Only for a row with no designation, which only the supervisor may be: the department the CLI needs. */
  department: string | null
}

export interface BaselineRow extends Row {
  /** The one clause of reasoning, with its source. */
  why: string
}

export type Basis =
  | { kind: 'pattern'; pattern: number }
  | { kind: 'roster' }

interface Seat { key: string; card: string; count: number; reportsTo: string | null; skills: string[] }

// The myarmy skill's example plan (§5) names these skills; QA's are this run's BRIEF
// qa-r3 line. The CLI refuses a tech-head or qa with none, so they must be filled.
export const SKILLS: Record<Tier, string[]> = {
  commander: [],
  manager: ['forge', 'planning-and-task-breakdown'],
  'tech-head': ['test-driven-development'],
  staff: ['test-driven-development'],
  qa: ['security-audit', 'browser-testing-with-devtools', 'doubt-driven-development'],
}

/**
 * Seats per ORG-PATTERNS shape. Cards are chosen by the catalogue's CLI identifier
 * (chief-of-staff = commander, delivery-manager = manager, function-head = th-*,
 * software-developer = staff-*, qa-analyst-and-tester = qa-*), and for the research
 * fan-out by deliverable ("Research findings with sources"; "User guide, API
 * reference, runbook"). Where the pattern gives a range, the smallest end is used,
 * because ORG-PATTERNS says pick the smallest that fits.
 */
const PATTERN_SEATS: Record<number, Seat[]> = {
  1: [],
  2: [
    { key: 'th-build', card: 'function-head', count: 1, reportsTo: 'commander', skills: SKILLS['tech-head'] },
    { key: 'staff', card: 'software-developer', count: 2, reportsTo: 'th-build', skills: SKILLS.staff },
  ],
  3: [
    { key: 'mgr', card: 'delivery-manager', count: 1, reportsTo: 'commander', skills: SKILLS.manager },
    { key: 'th', card: 'function-head', count: 2, reportsTo: 'mgr', skills: SKILLS['tech-head'] },
    { key: 'staff', card: 'software-developer', count: 2, reportsTo: 'th', skills: SKILLS.staff },
  ],
  4: [
    { key: 'mgr', card: 'delivery-manager', count: 1, reportsTo: 'commander', skills: SKILLS.manager },
    { key: 'th-build', card: 'function-head', count: 1, reportsTo: 'mgr', skills: SKILLS['tech-head'] },
    { key: 'staff', card: 'software-developer', count: 2, reportsTo: 'th-build', skills: SKILLS.staff },
    { key: 'qa', card: 'qa-analyst-and-tester', count: 1, reportsTo: 'mgr', skills: SKILLS.qa },
  ],
  5: [
    { key: 'th-research', card: 'function-head', count: 1, reportsTo: 'commander', skills: SKILLS['tech-head'] },
    { key: 'researcher', card: 'market-research-analyst', count: 3, reportsTo: 'th-research', skills: [] },
    { key: 'writer', card: 'technical-writer', count: 1, reportsTo: 'th-research', skills: [] },
  ],
}

export const PATTERN_NUMBERS = Object.keys(PATTERN_SEATS).map(Number)

export function recommend(pattern: number, cards: RoleCardLite[]): BaselineRow[] {
  const seats = PATTERN_SEATS[pattern]
  if (!seats) throw new Error(`no pattern ${pattern} in ORG-PATTERNS`)
  const card = (slug: string) => {
    const c = cards.find((x) => x.slug === slug)
    if (!c) throw new Error(`roles/${slug}/ROLE.md is missing, so pattern ${pattern} cannot be recommended`)
    return c
  }
  const commander = card('chief-of-staff')
  const rows: BaselineRow[] = [{
    key: 'commander', designation: commander.slug, tier: 'commander', count: 1, model: DEFAULT_MODEL.commander,
    reportsTo: null, skills: [], department: null, why: MODEL_WHY.commander,
  }]
  for (const s of seats) {
    const c = card(s.card)
    const tier = tierOfCliId(c.cliId)
    rows.push({
      key: s.key, designation: c.slug, tier, count: s.count, model: DEFAULT_MODEL[tier],
      reportsTo: s.reportsTo, skills: [...s.skills], department: null, why: MODEL_WHY[tier],
    })
  }
  return rows
}

export interface RosterAgent {
  id: string
  role: string
  model?: string | null
  reportsTo: string | null
  designation?: string | null
  department?: string | null
  skills?: string[]
  name?: string
  title?: string
}

/** A project that already has a roster starts from it: one row per agent on record. */
export function rowsFromRoster(agents: RosterAgent[]): BaselineRow[] {
  return agents.map((a) => {
    const tier = (TIERS as readonly string[]).includes(a.role) ? a.role as Tier : 'staff'
    const model = (MODELS as readonly string[]).includes(String(a.model)) ? a.model as Model : DEFAULT_MODEL[tier]
    return {
      key: a.id,
      designation: a.designation ?? null,
      tier,
      count: 1,
      model,
      reportsTo: a.reportsTo ?? null,
      skills: [...(a.skills ?? [])],
      department: a.department ?? null,
      why: a.model ? `${model}: on record in army.json for ${a.id}` : `${model}: army.json has no model for ${a.id}; the CLI default for ${tier}`,
    }
  })
}

export function baselineFor(basis: Basis, cards: RoleCardLite[], roster: RosterAgent[]): BaselineRow[] {
  return basis.kind === 'roster' ? rowsFromRoster(roster) : recommend(basis.pattern, cards)
}

// ------------------------------------------------------------------ Rafiul's edit, marked

export type RowMark =
  | { kind: 'same' }
  | { kind: 'added' }
  | { kind: 'changed'; fields: { field: keyof Row; from: string; to: string }[] }

const show = (v: unknown) => Array.isArray(v) ? (v.length ? v.join(', ') : 'none') : v === null || v === undefined || v === '' ? 'none' : String(v)
const MARKED: (keyof Row)[] = ['designation', 'tier', 'count', 'model', 'reportsTo', 'skills']

export function markRow(row: Row, baseline: Row[]): RowMark {
  const b = baseline.find((x) => x.key === row.key)
  if (!b) return { kind: 'added' }
  const fields = MARKED.filter((f) => show(row[f]) !== show(b[f])).map((f) => ({ field: f, from: show(b[f]), to: show(row[f]) }))
  return fields.length ? { kind: 'changed', fields } : { kind: 'same' }
}

export function removedKeys(rows: Row[], baseline: Row[]): string[] {
  return baseline.filter((b) => !rows.some((r) => r.key === b.key)).map((b) => b.key)
}

/** A key for a newly added row that no other row (or its expanded ids) uses. */
export function freshKey(stem: string, rows: Row[]): string {
  const base = stem.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'agent'
  const taken = new Set(expand(rows).map((a) => a.id).concat(rows.map((r) => r.key)))
  if (!taken.has(base)) return base
  for (let i = 2; ; i++) if (!taken.has(`${base}-x${i}`)) return `${base}-x${i}`
}

export function keyStemFor(tier: Tier, slug: string): string {
  const prefix: Record<Tier, string> = { commander: 'commander', manager: 'mgr', 'tech-head': 'th', staff: 'staff', qa: 'qa' }
  return tier === 'commander' ? 'commander' : `${prefix[tier]}-${slug}`
}

// ------------------------------------------------------------------ the plan

export interface PlanAgent {
  id: string
  name: string
  role: Tier
  model: Model
  title: string
  reportsTo: string | null
  designation?: string
  department?: string
  skills: string[]
  tasks: string[]
}

export function idsOf(row: Pick<Row, 'key' | 'count'>): string[] {
  const n = Math.max(0, Math.floor(row.count))
  return Array.from({ length: n }, (_, i) => (i === 0 ? row.key : `${row.key}-${i + 1}`))
}

/** Rows to agents. A row under a row of n agents is dealt round the n in turn. */
export function expand(rows: Row[], cards: RoleCardLite[] = []): PlanAgent[] {
  const out: PlanAgent[] = []
  for (const r of rows) {
    const ids = idsOf(r)
    const parent = r.reportsTo === null ? null : rows.find((p) => p.key === r.reportsTo) ?? null
    const parentIds = parent ? idsOf(parent) : []
    const card = r.designation ? cards.find((c) => c.slug === r.designation) : undefined
    const label = card?.name ?? r.designation ?? r.key
    ids.forEach((id, i) => {
      const a: PlanAgent = {
        id,
        name: ids.length > 1 ? `${label} ${i + 1}` : label,
        role: r.tier,
        model: r.model,
        title: card?.accountableFor ?? label,
        // A reportsTo naming no row is passed through as written, so validatePlan refuses it.
        reportsTo: r.reportsTo === null ? null : parentIds.length ? parentIds[i % parentIds.length] : r.reportsTo,
        skills: [...r.skills],
        tasks: [],
      }
      if (r.designation) a.designation = r.designation
      else if (r.department) a.department = r.department
      out.push(a)
    })
  }
  return out
}

export interface PlanCheckContext {
  /** Role card slugs: the directory listing of army/roles/. */
  roleSlugs: string[]
  /** Department ids the CLI accepts (bin/catalogue.json). */
  departments: string[]
  /** The target run's agents today, for plan --file's "would change X from A to B" refusal. */
  current: { id: string; role: string }[]
  /** The target run's phase. Outside bin/plan-validate.mjs PLAN_PHASES a plan is refused. */
  phase?: string
  /** The target run's agents and tasks with their states, for the live-work refusal. */
  live?: { agents?: { id: string; role?: string; state?: string; reports?: unknown[] }[]; tasks?: { id: string; state?: string; evidence?: unknown }[] }
}

/** bin/plan-validate.mjs PLAN_PHASES, copied: an allow-list. test/staffing.test.ts holds them equal. */
export const PLAN_PHASES = ['intake', 'recon', 'design', 'awaiting-go']

/** bin/plan-validate.mjs liveWork, copied; test/staffing.test.ts runs both on the same runs. */
export const LIVE_AGENT_STATES = ['working', 'verifying', 'waiting', 'blocked']
export const LIVE_TASK_STATES = ['doing', 'review']
export function liveWork(run: { agents?: { id: string; role?: string; state?: string }[]; tasks?: { id: string; state?: string }[] }): { agents: string[]; tasks: string[] } {
  const agents = (run.agents ?? [])
    .filter((a) => a && a.id !== 'commander' && a.id !== 'supervisor' && a.role !== 'commander' && LIVE_AGENT_STATES.includes(String(a.state)))
    .map((a) => `${a.id} (${a.state})`)
  const tasks = (run.tasks ?? []).filter((t) => t && LIVE_TASK_STATES.includes(String(t.state))).map((t) => `${t.id} (${t.state})`)
  return { agents, tasks }
}

/** bin/plan-validate.mjs workOnRecord, copied; test/staffing.test.ts runs both on the same runs. */
export function workOnRecord(run: { agents?: { id: string; reports?: unknown[] }[]; tasks?: { id: string; state?: string; evidence?: unknown }[] }): { agents: string[]; tasks: string[] } {
  const agents = (run.agents ?? [])
    .filter((a) => a && Array.isArray(a.reports) && a.reports.length)
    .map((a) => `${a.id} (${a.reports!.length} report${a.reports!.length === 1 ? '' : 's'})`)
  const tasks = (run.tasks ?? [])
    .filter((t) => t && ((t.state !== undefined && t.state !== 'todo') || (t.evidence !== undefined && t.evidence !== null && t.evidence !== '')))
    .map((t) => `${t.id} (${t.state || 'todo'}${t.evidence ? ', evidence' : ''})`)
  return { agents, tasks }
}

/**
 * Every refusal `army plan --file` makes, in its own words where it has them, plus
 * the roster check it does not make. Empty array means the CLI would take it.
 */
export function validatePlan(agents: PlanAgent[], ctx: PlanCheckContext): string[] {
  const errs: string[] = []
  if (!agents.length) return ['the plan has no agents; it needs at least the commander row']
  if (ctx.phase && !PLAN_PHASES.includes(ctx.phase)) {
    errs.push(`the run is in phase ${JSON.stringify(ctx.phase)}: plan --file replaces the whole roster and task list, and loads only in phase ${PLAN_PHASES.join(', ')}. Add a late joiner with \`army hire\` and a task with \`army task\`; only --objective may change on this run.`)
  } else if (ctx.live && (workOnRecord(ctx.live).agents.length || workOnRecord(ctx.live).tasks.length)) {
    const wr = workOnRecord(ctx.live)
    const what = [wr.agents.length ? `reports by ${wr.agents.join(', ')}` : '', wr.tasks.length ? `tasks worked on: ${wr.tasks.join(', ')}` : ''].filter(Boolean).join('; ')
    errs.push(`the run holds work on record (${what}): plan --file would erase it. Once work exists, change the roster with \`army hire\` and the tasks with \`army task\`.`)
  } else if (ctx.live) {
    const lw = liveWork(ctx.live)
    if (lw.agents.length || lw.tasks.length) {
      const what = [lw.agents.length ? `agents at work: ${lw.agents.join(', ')}` : '', lw.tasks.length ? `open tasks: ${lw.tasks.join(', ')}` : ''].filter(Boolean).join('; ')
      errs.push(`the run has live work (${what}): plan --file would replace the whole roster and task list. Add a late joiner with \`army hire\` and a task with \`army task\`.`)
    }
  }
  const ids = agents.map((a) => a.id)
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i)
  if (dup.length) errs.push(`agent id ${[...new Set(dup)].join(', ')} appears twice`)
  for (const a of agents) {
    const who = `agent "${a.id}"`
    if (!ID_RE.test(a.id)) errs.push(`${who}: an id is lower-case letters, digits and dashes`)
    if (!(TIERS as readonly string[]).includes(a.role)) errs.push(`${who}: role "${a.role}" is not one of: ${TIERS.join(', ')}`)
    if (!(MODELS as readonly string[]).includes(a.model)) errs.push(`${who}: model "${a.model}" is not one of: ${MODELS.join(', ')}`)
    if (a.designation !== undefined) {
      if (a.designation === 'owner') errs.push(`${who}: "owner" is the human Owner, Rafiul. The CEO is never an agent, so nobody is hired as it.`)
      else if (!ctx.roleSlugs.includes(a.designation)) errs.push(`${who}: role "${a.designation}" has no card in army/roles/`)
    } else if (a.id !== CARD_EXEMPT_ID) {
      errs.push(`"${a.id}" has no role card, so it would start with no instructions for its job. Pick one under "Role card".`)
    } else if (a.role !== 'commander' && a.role !== 'manager') {
      if (!a.department) errs.push(`${who} needs a role card or a department. A ${a.role} with no department never appears on the board.`)
      else if (!ctx.departments.includes(a.department)) errs.push(`${who}: department "${a.department}" is not one of: ${ctx.departments.join(', ')}`)
    }
    if ((VERIFIER_TIERS as string[]).includes(a.role) && !a.skills.length) {
      errs.push(`${who} is a ${a.role} with no skills named. A verifier must carry at least one.`)
    }
    for (const s of a.skills) if (!SKILL_RE.test(s)) errs.push(`${who}: "${s}" is not a skill name`)
    const was = ctx.current.find((x) => x.id === a.id)
    if (was && was.role !== a.role) errs.push(`plan would change ${a.id} from ${was.role} to ${a.role}. The role picks its capability row; hire a new id instead.`)
  }
  // Stricter than plan --file, which takes any reportsTo: the roster must hang together.
  const commanders = agents.filter((a) => a.role === 'commander')
  if (commanders.length !== 1) errs.push(`the plan needs exactly one commander row; it has ${commanders.length}`)
  for (const a of agents) {
    if (a.reportsTo === null) {
      if (a.role !== 'commander') errs.push(`agent "${a.id}" reports to nobody; only the commander may`)
    } else if (!ids.includes(a.reportsTo)) {
      errs.push(`agent "${a.id}" reports to "${a.reportsTo}", which is not in the roster`)
    }
  }
  const parent = new Map(agents.map((a) => [a.id, a.reportsTo]))
  for (const a of agents) {
    const seen = new Set<string>([a.id])
    for (let up = parent.get(a.id); up; up = parent.get(up)) {
      if (seen.has(up)) { errs.push(`agent "${a.id}" is in a reporting cycle`); break }
      seen.add(up)
    }
  }
  return [...new Set(errs)]
}

// ------------------------------------------------------------------ the verifier rule

export interface VerifierIssue {
  verifier: string
  verifierModel: Model
  verified: string
  verifiedModel: Model
  /** weaker: a real breach. unranked: fable on one side, which the skill does not rank. */
  kind: 'weaker' | 'unranked'
  text: string
}

/**
 * "The verifier is never weaker than the builder" (myarmy skill §4). Checked: each
 * technical head against the staff under it, and each QA agent against every staff
 * agent it attacks. The manager is not checked: it accepts on evidence the heads
 * already reran, and the skill's own defaults put it on sonnet over opus heads.
 */
export function verifierIssues(agents: PlanAgent[]): VerifierIssue[] {
  const out: VerifierIssue[] = []
  const byId = new Map(agents.map((a) => [a.id, a]))
  const pairs: [PlanAgent, PlanAgent][] = []
  for (const s of agents.filter((a) => a.role === 'staff')) {
    const head = s.reportsTo ? byId.get(s.reportsTo) : undefined
    if (head && head.role === 'tech-head') pairs.push([head, s])
  }
  for (const q of agents.filter((a) => a.role === 'qa')) for (const s of agents.filter((a) => a.role === 'staff')) pairs.push([q, s])
  for (const [v, b] of pairs) {
    const rv = RANK[v.model]
    const rb = RANK[b.model]
    if (rv === undefined || rb === undefined) {
      if (v.model !== b.model) out.push({ verifier: v.id, verifierModel: v.model, verified: b.id, verifiedModel: b.model, kind: 'unranked', text: `${v.id} (${v.model}) verifies ${b.id} (${b.model}). The skill does not rank fable against ${v.model === 'fable' ? b.model : v.model}; check this pair by hand.` })
    } else if (rv < rb) {
      out.push({ verifier: v.id, verifierModel: v.model, verified: b.id, verifiedModel: b.model, kind: 'weaker', text: `${v.id} is on ${v.model} and verifies ${b.id} on ${b.model}. A verifier on a weaker model will accept what it cannot evaluate.` })
    }
  }
  return out
}

// ------------------------------------------------------------------ headcount x model

/** A per-agent figure for one model, measured from the cost ledger. */
export interface ModelFigure {
  model: Model
  /** Agents on this model with a recorded token total. */
  agents: number
  tokensMean: number | null
  usdMean: number | null
  source: string
}

export interface CostLine {
  model: Model
  headcount: number
  figure: ModelFigure | null
  /** headcount x measured mean, or null when that model was never measured. */
  tokens: number | null
  usd: number | null
}

export const NOT_MEASURED = 'not measured'

/** Headcount per model, the commander included (it runs on its model too). */
export function costLines(agents: Pick<PlanAgent, 'model'>[], figures: ModelFigure[]): CostLine[] {
  return MODELS.flatMap((m) => {
    const headcount = agents.filter((a) => a.model === m).length
    if (!headcount) return []
    const f = figures.find((x) => x.model === m && x.agents > 0) ?? null
    return [{
      model: m,
      headcount,
      figure: f,
      tokens: f && f.tokensMean !== null ? Math.round(f.tokensMean * headcount) : null,
      usd: f && f.usdMean !== null ? Math.round(f.usdMean * headcount * 100) / 100 : null,
    }]
  })
}

/** The total, only when every line has a figure. Otherwise "not measured", never a partial sum dressed as a total. */
export function costTotal(lines: CostLine[], k: 'tokens' | 'usd'): number | null {
  if (!lines.length || lines.some((l) => l[k] === null)) return null
  return lines.reduce((s, l) => s + (l[k] as number), 0)
}

// ------------------------------------------------------------------ the save body

export interface SaveBody {
  runId: string
  basis: Basis
  rows: Row[]
  acceptWeakerVerifier: boolean
}

const BODY_FIELDS = new Set(['runId', 'basis', 'rows', 'acceptWeakerVerifier'])
const ROW_FIELDS = new Set(['key', 'designation', 'tier', 'count', 'model', 'reportsTo', 'skills', 'department'])

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * The only fields POST /api/staffing takes, each type-checked, the way lib/body.ts
 * parseControlPatch does it: an unknown field is refused by name. No field names a
 * path: the file is always staffing/<runId>.plan.json, and runId must be a run.
 */
export function parseSaveBody(body: unknown): { ok: true; body: SaveBody } | { ok: false; error: string } {
  if (!isObj(body)) return { ok: false, error: 'body must be a JSON object' }
  for (const k of Object.keys(body)) if (!BODY_FIELDS.has(k)) return { ok: false, error: `unknown field ${k}; /api/staffing takes runId, basis, rows, acceptWeakerVerifier` }
  if (typeof body.runId !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(body.runId) || body.runId.includes('..')) {
    return { ok: false, error: `runId must be a run id (letters, digits, dot, dash, underscore), not ${JSON.stringify(body.runId ?? null)}` }
  }
  let basis: Basis
  const b = body.basis
  if (!isObj(b)) return { ok: false, error: 'basis must be {"kind":"roster"} or {"kind":"pattern","pattern":<n>}' }
  for (const k of Object.keys(b)) if (k !== 'kind' && k !== 'pattern') return { ok: false, error: `unknown field basis.${k}` }
  if (b.kind === 'roster' && !Object.hasOwn(b, 'pattern')) basis = { kind: 'roster' }
  else if (b.kind === 'pattern' && typeof b.pattern === 'number' && PATTERN_NUMBERS.includes(b.pattern)) basis = { kind: 'pattern', pattern: b.pattern }
  else return { ok: false, error: `basis must be {"kind":"roster"} or {"kind":"pattern","pattern":${PATTERN_NUMBERS.join('|')}}` }
  if (!Array.isArray(body.rows) || !body.rows.length) return { ok: false, error: 'rows must be a non-empty array' }
  if (body.rows.length > 60) return { ok: false, error: 'rows: at most 60' }
  const rows: Row[] = []
  for (const [i, r] of body.rows.entries()) {
    const at = `rows[${i}]`
    if (!isObj(r)) return { ok: false, error: `${at} must be an object` }
    for (const k of Object.keys(r)) if (!ROW_FIELDS.has(k)) return { ok: false, error: `unknown field ${at}.${k}` }
    if (typeof r.key !== 'string' || !ID_RE.test(r.key)) return { ok: false, error: `${at}.key must be lower-case letters, digits and dashes` }
    if (r.designation !== null && (typeof r.designation !== 'string' || !ID_RE.test(r.designation))) return { ok: false, error: `${at}.designation must be a role card slug or null` }
    if (typeof r.tier !== 'string' || !(TIERS as readonly string[]).includes(r.tier)) return { ok: false, error: `${at}.tier must be one of ${TIERS.join(', ')}` }
    if (typeof r.count !== 'number' || !Number.isInteger(r.count) || r.count < 1 || r.count > MAX_COUNT) return { ok: false, error: `${at}.count must be a whole number from 1 to ${MAX_COUNT}` }
    if (typeof r.model !== 'string' || !(MODELS as readonly string[]).includes(r.model)) return { ok: false, error: `${at}.model must be one of ${MODELS.join(', ')}` }
    if (r.reportsTo !== null && (typeof r.reportsTo !== 'string' || !ID_RE.test(r.reportsTo))) return { ok: false, error: `${at}.reportsTo must be a row key or null` }
    if (!Array.isArray(r.skills) || r.skills.length > 20 || !r.skills.every((s) => typeof s === 'string' && SKILL_RE.test(s))) return { ok: false, error: `${at}.skills must be a list of skill names` }
    if (r.department !== null && (typeof r.department !== 'string' || !ID_RE.test(r.department))) return { ok: false, error: `${at}.department must be a department id or null` }
    rows.push({
      key: r.key, designation: r.designation as string | null, tier: r.tier as Tier, count: r.count, model: r.model as Model,
      reportsTo: r.reportsTo as string | null, skills: [...r.skills as string[]], department: r.department as string | null,
    })
  }
  if (Object.hasOwn(body, 'acceptWeakerVerifier') && typeof body.acceptWeakerVerifier !== 'boolean') {
    return { ok: false, error: 'acceptWeakerVerifier must be true or false (a JSON boolean)' }
  }
  return { ok: true, body: { runId: body.runId, basis, rows, acceptWeakerVerifier: body.acceptWeakerVerifier === true } }
}

/** Where a project's plan lives, relative to army/. The run id is the only input, and it is checked first. */
export function planRelPath(runId: string): string {
  return `staffing/${runId}.plan.json`
}

// ------------------------------------------------------------------ what Save writes

export interface PrepareContext {
  cards: RoleCardLite[]
  departments: string[]
  /** The target run's agents today. */
  roster: RosterAgent[]
  /** The target run's phase. */
  phase?: string
  /** The target run's tasks, with states, for the live-work refusal. */
  tasks?: { id: string; state?: string; evidence?: unknown }[]
  project: string
  savedAt: string
}

export interface PlanFile {
  agents: PlanAgent[]
  /** Read by /staffing only. `army plan --file` reads objective, estimate, agents and tasks, and ignores this. */
  staffing: {
    runId: string
    project: string
    savedAt: string
    basis: Basis
    rows: Row[]
    editedByRafiul: { key: string; added?: true; fields?: { field: string; from: string; to: string }[] }[]
    removedByRafiul: string[]
    weakerVerifier: { acknowledged: boolean; issues: string[] }
    notStarted: string
    load: string
  }
}

export type Prepared =
  | { ok: true; plan: PlanFile; issues: VerifierIssue[] }
  | { ok: false; status: 422; errors: string[]; issues: VerifierIssue[] }

/** The whole save decision, with no IO: the route reads the files, this decides, the route writes. */
export function preparePlan(body: SaveBody, ctx: PrepareContext): Prepared {
  const baseline = baselineFor(body.basis, ctx.cards, ctx.roster)
  const agents = expand(body.rows, ctx.cards)
  const errors = validatePlan(agents, {
    roleSlugs: ctx.cards.map((c) => c.slug),
    departments: ctx.departments,
    current: ctx.roster.map((a) => ({ id: a.id, role: a.role })),
    phase: ctx.phase,
    live: { agents: ctx.roster as { id: string; role?: string; state?: string; reports?: unknown[] }[], tasks: ctx.tasks ?? [] },
  })
  for (const r of body.rows) {
    if (r.reportsTo !== null && !body.rows.some((p) => p.key === r.reportsTo)) errors.push(`row "${r.key}" reports to "${r.reportsTo}", which is not a row`)
  }
  const keys = body.rows.map((r) => r.key)
  if (new Set(keys).size !== keys.length) errors.push('two rows share a key')
  const issues = verifierIssues(agents)
  const weaker = issues.filter((i) => i.kind === 'weaker')
  if (weaker.length && !body.acceptWeakerVerifier) {
    errors.push(`refused: ${weaker.length} verifier${weaker.length === 1 ? ' is' : 's are'} on a weaker model than the work ${weaker.length === 1 ? 'it verifies' : 'they verify'}. Raise the verifier, or tick "keep it anyway" to save it as your decision.`)
  }
  if (errors.length) return { ok: false, status: 422, errors: [...new Set(errors)], issues }
  const rel = planRelPath(body.runId)
  return {
    ok: true,
    issues,
    plan: {
      agents,
      staffing: {
        runId: body.runId,
        project: ctx.project,
        savedAt: ctx.savedAt,
        basis: body.basis,
        rows: body.rows,
        editedByRafiul: body.rows.flatMap((r): PlanFile['staffing']['editedByRafiul'] => {
          const m = markRow(r, baseline)
          if (m.kind === 'added') return [{ key: r.key, added: true as const }]
          if (m.kind === 'changed') return [{ key: r.key, fields: m.fields.map((f) => ({ field: String(f.field), from: f.from, to: f.to })) }]
          return []
        }),
        removedByRafiul: removedKeys(body.rows, baseline),
        weakerVerifier: { acknowledged: weaker.length > 0 && body.acceptWeakerVerifier, issues: weaker.map((i) => i.text) },
        notStarted: 'Saving wrote this file only. No run was started and no army.json was changed.',
        load: `node bin/army.mjs plan --run ${body.runId} --file ${rel}`,
      },
    },
  }
}
