// The roster checks `army plan --file` applies, in one place. Used by the plan command
// in bin/army.mjs, and so by the /staffing save, which runs that same command on a
// sandbox copy before it writes (dashboard/components/staffing/save.ts cliDryRun).
// Zero dependencies, pure: an array of agents in, a list of refusals out.
//
// Added by staff-staffing, r3-staffing, on qa-r3's report rep-my88k1c3-0mta
// (qa/ATTACKS.md P3-P6): plan --file took a reportsTo naming nobody, a reporting
// cycle, an agent reporting to itself, and two agents with one id.

export const PLAN_ROLES = ['commander', 'manager', 'tech-head', 'staff', 'qa']
export const PLAN_MODELS = ['opus', 'sonnet', 'haiku', 'fable']
/**
 * The only phases in which plan --file may replace the roster or the task list
 * (qa-r3 P7, P7a, P7b). An allow-list, not a deny-list: "wave-2", "report",
 * "Running", "done", "stopped" or any phase nobody has thought of yet is refused,
 * because plan --file replaces whole arrays and a live run would lose every agent's
 * state, task and ETA. A run with no phase yet may load.
 */
export const PLAN_PHASES = ['intake', 'recon', 'design', 'awaiting-go']

/** Agent states that mean someone is mid-work, and task states that mean a task is open. */
export const LIVE_AGENT_STATES = ['working', 'verifying', 'waiting', 'blocked']
export const LIVE_TASK_STATES = ['doing', 'review']
/** Rows that are not project work: the terminal session and the supervisor loop. */
const NOT_WORK = new Set(['commander', 'supervisor'])

/**
 * Live work on a run, whatever its phase word says (qa-r3 recheck 06:54: this run sat
 * at "awaiting-go" from 05:05 to 05:53 with its agents working). Returns the agents
 * mid-work and the open tasks; both empty means nothing would be lost.
 * @param {{agents?: {id: string, role?: string, state?: string}[], tasks?: {id: string, state?: string}[]}} army
 */
export function liveWork(army) {
  const agents = (Array.isArray(army && army.agents) ? army.agents : [])
    .filter(a => a && !NOT_WORK.has(a.id) && a.role !== 'commander' && LIVE_AGENT_STATES.includes(a.state))
    .map(a => `${a.id} (${a.state})`)
  const tasks = (Array.isArray(army && army.tasks) ? army.tasks : [])
    .filter(t => t && LIVE_TASK_STATES.includes(t.state))
    .map(t => `${t.id} (${t.state})`)
  return { agents, tasks }
}

/**
 * The refusal when a run shows live work, or null. `action` is what would wipe it:
 * "plan" (plan --file with agents or tasks) or "phase <name>" (moving back to a
 * planning phase, after which plan --file would load).
 */
export function liveWorkRefusal(army, action = 'plan') {
  const { agents, tasks } = liveWork(army)
  if (!agents.length && !tasks.length) return null
  const what = [agents.length ? `agents at work: ${agents.join(', ')}` : '', tasks.length ? `open tasks: ${tasks.join(', ')}` : ''].filter(Boolean).join('; ')
  const verb = action === 'plan' ? 'plan --file would replace the whole roster and task list' : `${action} would let plan --file replace the whole roster and task list`
  return `the run has live work (${what}): ${verb}. Add a late joiner with \`army hire\` and a task with \`army task\`.`
}

/**
 * Work on record (qa-r3 07:09): a finished agent's unruled report and a done task's
 * evidence are work too, and plan --file replaces whole arrays. Any agent with a
 * report (ruled or not), any task whose state is not todo, or any task with evidence.
 * Both empty means nothing would be erased.
 * @param {{agents?: {id: string, reports?: unknown[]}[], tasks?: {id: string, state?: string, evidence?: unknown}[]}} army
 */
export function workOnRecord(army) {
  const agents = (Array.isArray(army && army.agents) ? army.agents : [])
    .filter(a => a && Array.isArray(a.reports) && a.reports.length)
    .map(a => `${a.id} (${a.reports.length} report${a.reports.length === 1 ? '' : 's'})`)
  const tasks = (Array.isArray(army && army.tasks) ? army.tasks : [])
    .filter(t => t && ((t.state !== undefined && t.state !== 'todo') || (t.evidence !== undefined && t.evidence !== null && t.evidence !== '')))
    .map(t => `${t.id} (${t.state || 'todo'}${t.evidence ? ', evidence' : ''})`)
  return { agents, tasks }
}

/** The refusal for plan --file with agents or tasks on a run holding work on record, or null. */
export function workOnRecordRefusal(army) {
  const { agents, tasks } = workOnRecord(army)
  if (!agents.length && !tasks.length) return null
  const what = [agents.length ? `reports by ${agents.join(', ')}` : '', tasks.length ? `tasks worked on: ${tasks.join(', ')}` : ''].filter(Boolean).join('; ')
  return `the run holds work on record (${what}): plan --file would erase it. Once work exists, change the roster with \`army hire\` and the tasks with \`army task\`.`
}

/** The refusal for a plan carrying agents or tasks on a run outside PLAN_PHASES, or null. */
export function phaseRefusal(phase) {
  if (phase === undefined || phase === null || phase === '') return null
  if (PLAN_PHASES.includes(phase)) return null
  return `the run is in phase ${JSON.stringify(phase)}: plan --file replaces the whole roster and task list, and loads only in phase ${PLAN_PHASES.join(', ')}. `
    + 'Add a late joiner with `army hire` and a task with `army task`; only --objective may change on this run.'
}

/**
 * @param {{id: string, role?: string, model?: string, reportsTo?: string|null}[]} agents
 *   the plan's agents, with ids already resolved (bin/army.mjs normalizeAgent output)
 * @param {{phase?: string}} [run] the target run; a live phase refuses any roster
 * @returns {string[]} one sentence per refusal; empty means the roster hangs together
 */
export function planRefusals(agents, run = {}) {
  if (!Array.isArray(agents)) return ['plan.agents must be an array']
  const out = []
  const late = phaseRefusal(run.phase)
  if (late) out.push(late)
  const ids = agents.map(a => a && a.id)
  const seen = new Set()
  for (const id of ids) {
    if (seen.has(id)) out.push(`agent id "${id}" appears twice in the plan. Each agent needs its own id.`)
    seen.add(id)
  }
  for (const a of agents) {
    if (a.role !== undefined && !PLAN_ROLES.includes(a.role)) out.push(`agent "${a.id}": role "${a.role}" is not one of: ${PLAN_ROLES.join(', ')}`)
    if (a.model !== undefined && !PLAN_MODELS.includes(a.model)) out.push(`agent "${a.id}": model "${a.model}" is not one of: ${PLAN_MODELS.join(', ')}`)
    const up = a.reportsTo ?? null
    if (up === null) continue
    if (up === a.id) out.push(`agent "${a.id}" reports to itself`)
    else if (!ids.includes(up)) out.push(`agent "${a.id}" reports to "${up}", which is not in the plan`)
  }
  // A cycle: walk up from each agent; meeting an id already on the path is a loop.
  // Self-reports are reported above, so they are not reported again here.
  const parent = new Map(agents.map(a => [a.id, a.reportsTo ?? null]))
  const inCycle = new Set()
  for (const a of agents) {
    const path = [a.id]
    for (let up = parent.get(a.id); up && parent.has(up); up = parent.get(up)) {
      if (up === a.id) {
        if (path.length > 1 && !path.some(p => inCycle.has(p))) {
          path.forEach(p => inCycle.add(p))
          out.push(`reporting cycle: ${[...path, a.id].join(' -> ')}`)
        }
        break
      }
      if (path.includes(up)) break
      path.push(up)
    }
  }
  return out
}
