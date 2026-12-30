// The capability matrix for display, and the agent Permissions tab built on it.
// Client-safe, pure, no runtime imports, so node --test runs it directly.
//
// ONE SOURCE. /capabilities (components/sections/capabilities/matrix.ts re-exports
// this file) and the agent detail Permissions tab both read cells through
// matrixRows(). The rule is bin/army.mjs effectiveCells(), copied, not
// reinterpreted: per scope the cell starts n/a and takes the most restrictive
// non-n/a value over base, role, run ceiling and pinned (refused > approval >
// allowed). A layer can fill an n/a base cell; no layer can loosen another.
// bin/army.mjs is the enforcer; this only displays what it will decide.
// dashboard/test/permissions-cli.test.ts and test/capabilities-matrix.test.js hold
// it to `army matrix` for every role and ceiling.

export type Cell = 'allowed' | 'approval' | 'refused' | 'n/a'
export type Scope = 'sandbox' | 'project' | 'outside'
export const SCOPES: Scope[] = ['sandbox', 'project', 'outside']

type Cells = Partial<Record<Scope, Cell>>

export interface CapabilityFile {
  version?: number
  states?: string[]
  scopes?: Partial<Record<Scope, string>>
  capabilities: Record<string, { label: string; tags?: string[]; cells: Cells }>
  pinned?: Record<string, unknown>
  roles?: Record<string, unknown>
  ceilings?: Record<string, unknown>
}

export interface MatrixCell {
  state: Cell
  /** The base row's value at this scope, before any layer. */
  base: Cell
  /** The layer that set this cell: "base", "role qa", "run ceiling read-only" or "pinned". */
  setBy: string
}

export interface MatrixRow {
  id: string
  label: string
  tags: string[]
  cells: Record<Scope, MatrixCell>
  /** What the CLI decides for this row overall, as `army matrix` prints it. */
  effective: Exclude<Cell, 'n/a'>
  /** The layer that set the strictest cell of the row, as `army matrix` prints it. */
  layer: string
  /** One sentence per cell a layer changed from the base row. */
  changes: string[]
}

const RANK: Record<string, number> = { allowed: 1, approval: 2, refused: 3 }

const WORDS: Record<Cell, string> = { allowed: 'Allowed', approval: 'Needs your yes', refused: 'Never', 'n/a': 'Does not apply' }

/** The cell's value in words, from the file's own vocabulary (capabilities.json "states"). */
export function cellWord(state: string): string {
  return WORDS[state as Cell] ?? state
}

/** What a cell means, from the file's $comment and bin/army.mjs. */
export const CELL_MEANING: Record<Cell, string> = {
  allowed: 'The agent goes ahead. Autopilot answers an ask only for test, lint and typecheck reruns; any other question still waits for Rafiul.',
  approval: 'Held for Rafiul. Autopilot never answers it, and a timed-out approval is not a yes.',
  refused: 'Turned down and logged by the CLI. It is never queued for anyone.',
  'n/a': 'Not a real action at this scope. A row that is n/a everywhere still counts as approval.',
}

function rows(src: Record<string, unknown> | undefined): Record<string, unknown> {
  return src && typeof src === 'object' ? src : {}
}

function cellsOf(v: unknown): Cells | null {
  return v && typeof v === 'object' ? (v as Cells) : null
}

/** The role and ceiling names in the file, in file order, without $comment. */
export function layerNames(m: CapabilityFile): { roles: string[]; ceilings: string[] } {
  return {
    roles: Object.keys(rows(m.roles)).filter((k) => k !== '$comment'),
    ceilings: Object.keys(rows(m.ceilings)).filter((k) => k !== '$comment'),
  }
}

export function matrixRows(m: CapabilityFile, opts: { role: string | null; ceiling: string | null }): MatrixRow[] {
  const roleRows = rows(m.roles)
  const role = opts.role && roleRows[opts.role] && typeof roleRows[opts.role] === 'object' ? opts.role : null
  const ceiling = opts.ceiling && opts.ceiling !== 'none' ? opts.ceiling : null
  const pinned = rows(m.pinned)

  return Object.entries(m.capabilities).map(([id, cap]) => {
    const base = cellsOf(cap.cells)
    const layers: [string, Cells | null][] = [['base', base]]
    if (role) layers.push([`role ${role}`, cellsOf(rows(roleRows[role] as Record<string, unknown>)[id])])
    if (ceiling) layers.push([`run ceiling ${ceiling}`, cellsOf(rows(rows(m.ceilings)[ceiling] as Record<string, unknown>)[id])])
    if (pinned[id]) layers.push(['pinned', cellsOf(pinned[id])])

    const cells = {} as Record<Scope, MatrixCell>
    let worst: { state: Cell; layer: string } = { state: 'n/a', layer: 'base' }
    const changes: string[] = []
    for (const sc of SCOPES) {
      let cell: Cell = 'n/a'
      let setBy = 'base'
      for (const [layer, cs] of layers) {
        const v = cs && cs[sc]
        if (!v || v === 'n/a') continue
        if (cell === 'n/a' || RANK[v] > RANK[cell]) { cell = v; setBy = layer }
        if (worst.state === 'n/a' || RANK[v] > RANK[worst.state]) worst = { state: v, layer }
      }
      const b: Cell = (base && base[sc]) || 'n/a'
      cells[sc] = { state: cell, base: b, setBy }
      if (cell !== b) {
        changes.push(`${cap.label} · ${sc}: ${cellWord(b)} in the base row, ${cellWord(cell)} because of ${setBy}.`)
      }
    }
    const effective = (worst.state === 'n/a' ? 'approval' : worst.state) as MatrixRow['effective']
    return { id, label: cap.label, tags: cap.tags ?? [], cells, effective, layer: worst.layer, changes }
  })
}

/** Counts per state across every cell, for the summary line under the matrix. */
export function cellCounts(list: MatrixRow[]): Record<Cell, number> {
  const out: Record<Cell, number> = { allowed: 0, approval: 0, refused: 0, 'n/a': 0 }
  for (const r of list) for (const sc of SCOPES) out[r.cells[sc].state]++
  return out
}

/** Kept for existing callers (components/agent/*): the same shape as CapabilityFile. */
export type CapabilityMatrix = CapabilityFile

export type Enforcement = 'CLI-checked' | 'Protocol only' | '—'

export interface PermissionRow {
  id: string
  label: string
  cells: Record<Scope, Cell>
  enforcement: Enforcement
}

/** One agent's rows, from matrixRows(): what the CLI decides for that role and ceiling. */
export function permissionsFor(
  matrix: CapabilityMatrix,
  role: string,
  ceiling: string | null,
): PermissionRow[] {
  return matrixRows(matrix, { role, ceiling }).map((r) => {
    const cells = {} as Record<Scope, Cell>
    for (const s of SCOPES) cells[s] = r.cells[s].state
    // The control-plane commands themselves (control, answer) are refused by the
    // CLI. Every other row is judged only when the agent files an ask about it;
    // nothing stops the command itself, so it is protocol, not enforcement.
    const gated = SCOPES.some((s) => cells[s] === 'approval' || cells[s] === 'refused')
    const enforcement: Enforcement = r.id === 'control-plane' ? 'CLI-checked' : gated ? 'Protocol only' : '—'
    return { id: r.id, label: r.label, cells, enforcement }
  })
}

export interface PermissionSummary {
  counts: Record<Exclude<Cell, 'n/a'>, number>
  /**
   * The most powerful capability allowed without asking, then its widest scope.
   * Power is the row's position in capabilities.json, which lists capabilities
   * from no side effect (decision, read) to the gates (money, secrets, control).
   * Rows with no side effect count only when nothing else is allowed.
   */
  widest: { id: string; label: string; scope: Scope } | null
  /** Every other side-effect capability allowed somewhere, most powerful first. */
  alsoAllowed: { id: string; label: string; scope: Scope }[]
}

/** Capabilities that change nothing. They never stand for what an agent can do. */
export const NO_SIDE_EFFECT = new Set(['decision', 'read'])

export function summarise(rows: PermissionRow[]): PermissionSummary {
  const counts = { allowed: 0, approval: 0, refused: 0 }
  const held: { id: string; label: string; scope: Scope; power: number }[] = []
  rows.forEach((r, power) => {
    let best: Scope | null = null
    for (const s of SCOPES) {
      const c = r.cells[s]
      if (c !== 'n/a') counts[c]++
      if (c === 'allowed') best = s // SCOPES runs narrow to wide, so the last one wins
    }
    if (best) held.push({ id: r.id, label: r.label, scope: best, power })
  })
  const rank = (a: (typeof held)[number], b: (typeof held)[number]) =>
    b.power - a.power || SCOPES.indexOf(b.scope) - SCOPES.indexOf(a.scope)
  const acting = held.filter((h) => !NO_SIDE_EFFECT.has(h.id)).sort(rank)
  const pool = acting.length ? acting : held.slice().sort(rank)
  const strip = ({ id, label, scope }: (typeof held)[number]) => ({ id, label, scope })
  return {
    counts,
    widest: pool[0] ? strip(pool[0]) : null,
    alsoAllowed: acting.slice(1).map(strip),
  }
}
