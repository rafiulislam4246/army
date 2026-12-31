// Shapes written by army/bin/army.mjs. Safe to import from client components.

export type AgentRole = 'commander' | 'manager' | 'tech-head' | 'staff' | 'qa'

/** Which model an agent is spawned on. Rafiul approves these during planning. */
export type AgentModel = 'opus' | 'sonnet' | 'haiku' | 'fable'

export type AgentState =
  | 'idle' | 'working' | 'verifying' | 'blocked' | 'waiting' | 'done' | 'failed'

export type Verdict = 'submitted' | 'accepted' | 'rejected'

export interface AgentReport {
  at: string
  to: string | null
  summary: string
  evidence: string
  verdict: Verdict
  verifiedBy?: string | null
  reason?: string
  // Newer records only: several reports of one agent can wait at once, one per task.
  id?: string
  /** Send-backs so far on this work. */
  round?: number
  /** The ids of the tasks it covers, when it was filed for named ones. */
  tasks?: string[]
}

export interface Agent {
  id: string
  name: string
  role: AgentRole
  title: string
  /** Absent on records written before the field existed: show a dash, not a guess. */
  model?: AgentModel
  reportsTo: string | null
  // The company model (M1). All optional: rows written before 28 Dec 2026 have none
  // of these, and the CLI does not guess them on old runs. Show a dash, not a guess.
  /** The dotted line: who put this agent on this project. `reportsTo` stays the solid line. */
  assignedBy?: string | null
  /** The company.json employee this run row assigns, when it assigns one. */
  employeeId?: string | null
  /** A department id from the catalogue, e.g. "engineering". */
  department?: DepartmentId | null
  /** A catalogue designation slug, e.g. "software-developer". */
  designation?: string | null
  /** One department per floor, numbered in catalogue order (executive = 1). */
  floor?: number | null
  /** The ROLE.md / TRAINING.md files hiring pasted into the prompt, relative to army/. */
  roleDocs?: string[]
  skills: string[]
  tools: string[]
  tasks: string[]
  state: AgentState
  task: string
  note: string
  etaMinutes: number | null
  etaAt: string | null
  startedAt: string | null
  lastBeat: string | null
  reports: AgentReport[]
  counts: { done: number; failed: number }
  // Whether anybody has started them (lib/started.ts). Rows written before 31 Dec 2026 have none of these.
  hiredAt?: string | null
  /** The first thing they asked, wrote, answered or saved, when that came before their first status. */
  firstActAt?: string | null
  /** Why nobody will start them: army log --not-starting. */
  notStarting?: { reason?: string; by?: string; at?: string } | null
}

/** The 14 functions of docs/ROLE-CATALOGUE.md, in floor order. bin/catalogue.json is the source. */
export type DepartmentId =
  | 'executive' | 'finance-and-accounting' | 'sales' | 'marketing' | 'business-development'
  | 'product' | 'engineering' | 'design' | 'data-and-analytics' | 'customer-success-and-support'
  | 'operations' | 'people-hr' | 'legal-and-compliance' | 'administration-front-office'

export interface Department {
  id: DepartmentId
  name: string
  floor: number
}

/** A person in company.json, above any run. A run assigns them by `Agent.employeeId`. */
export interface Employee {
  id: string
  name: string
  department: DepartmentId
  designation: string | null
  floor: number
  createdAt: string
}

/** army/company.json */
export interface Company {
  about?: string
  departments: Department[]
  employees: Employee[]
}

export type TaskState = 'todo' | 'doing' | 'review' | 'done' | 'blocked'

export interface Task {
  id: string
  title: string
  owner: string | null
  state: TaskState
  evidence?: string
}

export interface ApprovalItem {
  id: string
  at: string
  agent: string | null
  question: string
  detail: string
  options: string[]
  tags: string
  risky: boolean
  state: 'open' | 'answered'
  answer: string | null
  answeredBy: string | null
  answeredAt: string | null
}

export interface Message {
  id: string
  at: string
  from: string
  to: string
  kind: 'question' | 'order'
  question: string
  answer: string | null
  answeredAt: string | null
  state: 'open' | 'answered'
}

export type EventLevel = 'info' | 'ok' | 'warn' | 'fail'

export interface ArmyEvent {
  at: string
  kind: string
  agent?: string | null
  to?: string | null
  level?: EventLevel
  msg: string
  /** r3-meeting: on `meeting` / `meeting:close` events, the meeting id and everyone at the table. */
  id?: string
  with?: string[]
}

/** r3-meeting (staff-life): one `army meeting`, in army.json meetings[]. */
export interface Meeting {
  id: string
  at: string
  calledBy: string
  about: string
  /** The agents called, without the caller. */
  with: string[]
  /** The caller first, then the called: everyone at the table. */
  attendees: string[]
  state: 'open' | 'closed'
  closedAt: string | null
  closedBy: string | null
  outcome: string | null
}

export interface Control {
  autopilot: boolean
  paused: boolean
  stopRequested: boolean
  updatedAt?: string
}

export type Phase =
  | 'intake' | 'recon' | 'design' | 'awaiting-go'
  | 'running' | 'verify' | 'report' | 'done' | 'stopped'

export interface Run {
  runId: string
  project: string
  projectRoot: string
  mode: 'new' | 'existing'
  phase: Phase
  objective: string
  createdAt: string
  updatedAt: string
  estimate: { headcount?: number; hours?: number; note?: string } | null
  agents: Agent[]
  tasks: Task[]
  stats: { done: number; total: number }
  control: Control
  approvals: ApprovalItem[]
  messages: Message[]
  events: ArmyEvent[]
  /** r3-meeting: absent on runs that never held one. */
  meetings?: Meeting[]
  /** When it first moved to `running`; absent before that, and on runs before 31 Dec 2026. */
  runningAt?: string | null
  /** Who handed work to whom, newer runs only. components/board/Handoffs.tsx shows them. */
  handoffs?: {
    at: string; tag: string; from: string | null; to: string | null
    agent?: string; round?: number; summary?: string; reason?: string; approval?: string
  }[]
}

/** One conversation, threads/<id>/thread.json. bin/thread-lib.mjs writes and reads the same shape. */
export interface Thread {
  id: string
  /** The employee id. A conversation belongs to a person, not to a project. */
  with: string
  title: string
  state: 'open' | 'closed'
  openedAt: string
  closedAt: string | null
  runId: string | null
  /** How far each employee has read. The agents' side writes it; the dashboard never does. */
  seen: Record<string, number>
}

/** One line of threads/<id>/turns.ndjson. Only the thread route writes `person: 'rafiul'`, only the CLI writes 'agent'. */
export interface Turn {
  seq: number
  at: string
  clientId: string | null
  kind: string
  by: { person: 'rafiul' } | { person: 'agent'; employeeId: string; runId: string; agentId: string; playedBy?: string }
  text: string
}

/** What the live feed says of a conversation. The turns come from GET /api/thread?thread=<id>. */
export interface ThreadLine extends Pick<Thread, 'id' | 'with' | 'title' | 'state'> {
  /** 0 and null while nothing has been said. */
  lastSeq: number
  lastAt: string | null
}

export interface Snapshot {
  runs: Run[]
  at: string
  /** Absent while there is no threads folder. */
  threads?: ThreadLine[]
  /** Conversations that cannot be read, each with its place and the reason. Absent when there are none. */
  threadsDamaged?: { file: string; why: string }[]
}
