// The department board's model. Client-safe: no node imports.
//
// Three levels, per plan.md M1's consequence note: department, then the projects
// (runs) that have someone in it, then the people on each project. Built from the
// live snapshot plus company.json; nothing here invents a value. An agent whose
// record carries no department, and whose employee is not in company.json, goes in
// the "No department on record" panel rather than being guessed into one.

import type {
  Agent, Company, Department, DepartmentId, Run, Snapshot,
} from './types'
import { rankOf } from './format'
import { normaliseApproval, type NormalApproval } from './approvals'

export type BoardDeptId = DepartmentId | 'unassigned'

export interface BoardProject {
  runId: string
  project: string
  phase: Run['phase']
  agents: Agent[]
}

export interface BoardDept {
  id: BoardDeptId
  name: string
  floor: number | null
  projects: BoardProject[]
  headcount: number
}

export interface BoardModel {
  staffed: BoardDept[]
  /** Departments in company.json with nobody on any project. */
  empty: Department[]
  people: number
  projects: number
}

export const UNASSIGNED_NAME = 'No department on record'

export function departmentOf(agent: Agent, company: Company | null): DepartmentId | null {
  if (agent.department) return agent.department
  if (agent.employeeId && company) {
    const emp = company.employees.find((e) => e.id === agent.employeeId)
    if (emp) return emp.department
  }
  return null
}

export function buildBoard(runs: Run[], company: Company | null): BoardModel {
  const depts = company?.departments ?? []
  const byId = new Map<BoardDeptId, BoardDept>()

  const slot = (id: BoardDeptId): BoardDept => {
    let d = byId.get(id)
    if (!d) {
      const meta = depts.find((x) => x.id === id)
      d = {
        id,
        name: id === 'unassigned' ? UNASSIGNED_NAME : meta?.name ?? id,
        floor: id === 'unassigned' ? null : meta?.floor ?? null,
        projects: [],
        headcount: 0,
      }
      byId.set(id, d)
    }
    return d
  }

  const projectIds = new Set<string>()
  let people = 0

  for (const run of runs) {
    for (const agent of run.agents ?? []) {
      const dept = slot(departmentOf(agent, company) ?? 'unassigned')
      let proj = dept.projects.find((p) => p.runId === run.runId)
      if (!proj) {
        proj = { runId: run.runId, project: run.project || run.runId, phase: run.phase, agents: [] }
        dept.projects.push(proj)
      }
      proj.agents.push(agent)
      dept.headcount++
      people++
      projectIds.add(run.runId)
    }
  }

  for (const d of byId.values()) {
    for (const p of d.projects) p.agents.sort((a, b) => rankOf(a) - rankOf(b))
  }

  const staffed = [...byId.values()].sort((a, b) => {
    if (a.id === 'unassigned') return 1
    if (b.id === 'unassigned') return -1
    return (a.floor ?? 99) - (b.floor ?? 99)
  })

  const empty = depts.filter((d) => !byId.has(d.id))
  return { staffed, empty, people, projects: projectIds.size }
}

/** Two letters that tell people apart without hue: the initials of the name. */
export function monogram(agent: Pick<Agent, 'name' | 'id'>): string {
  const words = (agent.name || agent.id).split(/[\s\-_./]+/).filter(Boolean)
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
  const w = words[0] || agent.id || '?'
  return w.slice(0, 2).toUpperCase()
}

/** Every open ask across every run, oldest first: the CEO chamber's inbox. */
export interface OpenAsk extends NormalApproval { runId: string; project: string; /** The asker's name on the run, for display (r3-plain). */ agentName?: string }

export function openAsks(runs: Run[]): OpenAsk[] {
  const out: OpenAsk[] = []
  for (const run of runs) {
    // The snapshot already normalises; this guards a run object from any other path.
    const list: unknown[] = Array.isArray(run.approvals) ? run.approvals : []
    list.forEach((raw, i) => {
      const a = normaliseApproval(raw, i)
      if (a.state === 'open') out.push({ ...a, runId: run.runId, project: run.project || run.runId, agentName: (run.agents ?? []).find((x) => x.id === a.agent)?.name })
    })
  }
  return out.sort((a, b) => String(a.at).localeCompare(String(b.at)))
}

/** Runs whose approvals.json could not be read. Never folded silently into a zero. */
export interface UnreadableApprovals { runId: string; project: string; error: string; openAtLeast: number }

export function unreadableApprovals(runs: Run[]): UnreadableApprovals[] {
  const out: UnreadableApprovals[] = []
  for (const run of runs) {
    const r = run as Run & { approvalsError?: string | null; approvalsOpenAtLeast?: number }
    if (r.approvalsError) {
      out.push({ runId: run.runId, project: run.project || run.runId, error: r.approvalsError, openAtLeast: r.approvalsOpenAtLeast ?? 0 })
    }
  }
  return out
}

// ------------------------------------------------------------- layout fixture
//
// `/board?fixture=N` draws N departments from a made-up roster, so the grid can be
// measured at 2, 6, 9 and 14 departments (plan.md T3.2) without hiring fake agents
// into the real company. The page labels it as a fixture on screen; it never mixes
// with the live snapshot.

const FIXTURE_NAMES = [
  'Audit head', 'Backend', 'Frontend', 'Integrations', 'Accountant', 'Deal closer',
  'Copy lead', 'Researcher', 'Designer', 'Analyst', 'Support lead', 'Ops runner',
  'Recruiter', 'Counsel', 'Front desk', 'QA breaker', 'Planner', 'Reviewer',
]
const FIXTURE_STATES: Agent['state'][] = ['working', 'verifying', 'waiting', 'blocked', 'done', 'idle', 'failed']
const FIXTURE_ROLES: Agent['role'][] = ['tech-head', 'staff', 'staff', 'qa']

/**
 * `churn` > 0 changes the state of the first `churn` fixture agents, rotated by
 * `seed`, so the motion slot can be watched and traced (`&churn=1`).
 */
export function fixtureSnapshot(
  n: number, company: Company | null, nowIso: string, seed = 0, churn = 0,
): Snapshot {
  const depts = (company?.departments ?? []).slice(0, Math.max(1, Math.min(14, n)))
  const projects = ['fixture-ads-audit', 'fixture-site-rebuild', 'fixture-q1-launch']
  const runs: Run[] = projects.map((runId, pi) => ({
    runId,
    project: ['Ads audit', 'Site rebuild', 'Q1 launch'][pi],
    projectRoot: '',
    mode: 'existing',
    phase: 'running',
    objective: 'layout fixture',
    createdAt: nowIso,
    updatedAt: nowIso,
    estimate: null,
    agents: [],
    tasks: [],
    stats: { done: 0, total: 0 },
    control: { autopilot: false, paused: false, stopRequested: false },
    approvals: [],
    messages: [],
    events: [],
  }))
  let k = 0
  depts.forEach((d, di) => {
    // Unequal on purpose: one to three people, on one or two projects.
    const onProjects = di % 3 === 0 ? 2 : 1
    for (let p = 0; p < onProjects; p++) {
      const count = 1 + ((di + p) % 3)
      for (let c = 0; c < count; c++) {
        const name = FIXTURE_NAMES[k % FIXTURE_NAMES.length]
        runs[(di + p) % runs.length].agents.push({
          id: `fx-${k}`,
          name,
          role: FIXTURE_ROLES[k % FIXTURE_ROLES.length],
          title: ['Technical head', 'Staff', 'Staff', 'Verification'][k % 4],
          reportsTo: null,
          department: d.id,
          skills: ['forge', 'unslop', 'tdd', 'review', 'docs'].slice(0, k % 6),
          tools: [],
          tasks: [],
          state: FIXTURE_STATES[(k + (k < churn ? seed : 0)) % FIXTURE_STATES.length],
          task: 'layout fixture, not a real task',
          note: '',
          etaMinutes: null,
          etaAt: null,
          startedAt: nowIso,
          lastBeat: nowIso,
          reports: [],
          counts: { done: 0, failed: 0 },
        })
        k++
      }
    }
  })
  return { runs, at: nowIso }
}
