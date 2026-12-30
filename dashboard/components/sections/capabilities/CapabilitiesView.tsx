'use client'

import { useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import Empty from '@/components/shell/Empty'
import { useJson } from '@/components/shell/useJson'
import { useShell } from '@/components/shell/ShellContext'
import { Detail } from '@/components/shell/Detail'
import {
  CELL_MEANING, SCOPES, cellCounts, cellWord, layerNames, matrixRows,
  type CapabilityFile, type Cell, type MatrixRow, type Scope,
} from './matrix'
import s from './capabilities.module.css'

// /capabilities: capabilities.json drawn the way ctrl.ai draws its permissions
// matrix. Rows are the capability kinds, columns the three scopes, every cell says
// its value in a word. Read only: the two pickers choose whose view to show and
// change nothing in the file. The line under the table explains the selected cell
// and lists every cell a layer changed from the base row.

interface ApiReply { present: boolean; file: string | null; matrix: CapabilityFile | null }

const SCOPE_TITLE: Record<Scope, string> = { sandbox: 'Sandbox', project: 'Project', outside: 'Outside' }
const STATE_CLASS: Record<Cell, string> = { allowed: s.allowed, approval: s.approval, refused: s.refused, 'n/a': s.na }

function Chip({ state }: { state: Cell }) {
  return (
    <span className={`${s.chip} ${STATE_CLASS[state]}`}>
      <span className={s.dot} aria-hidden="true" />
      {cellWord(state)}
    </span>
  )
}

export default function CapabilitiesView() {
  const { data, state } = useJson<ApiReply>('/api/capabilities', 30000)
  const { run } = useShell()
  const search = useSearchParams()
  const router = useRouter()
  const pathname = usePathname() ?? '/capabilities'

  const m = data?.present ? data.matrix : null
  const names = useMemo(() => (m ? layerNames(m) : { roles: [], ceilings: [] }), [m])
  const runCeiling = (run as unknown as { ceiling?: string } | null)?.ceiling ?? 'none'
  const roleParam = search.get('role')
  const role = roleParam && names.roles.includes(roleParam) ? roleParam : null
  const ceilingParam = search.get('ceiling')
  const ceiling = ceilingParam && names.ceilings.includes(ceilingParam)
    ? ceilingParam
    : names.ceilings.includes(runCeiling) ? runCeiling : 'none'

  const rows = useMemo(() => (m ? matrixRows(m, { role, ceiling }) : []), [m, role, ceiling])
  const counts = useMemo(() => cellCounts(rows), [rows])
  const changes = useMemo(() => rows.flatMap((r) => r.changes), [rows])

  const [picked, setPicked] = useState<{ id: string; scope: Scope } | null>(null)
  const firstChanged = rows.find((r) => r.changes.length)
  const focus = (() => {
    const p = picked && rows.find((r) => r.id === picked.id)
    if (p && picked) return { row: p, scope: picked.scope }
    if (firstChanged) return { row: firstChanged, scope: SCOPES.find((sc) => firstChanged.cells[sc].state !== firstChanged.cells[sc].base) ?? 'outside' }
    return rows[0] ? { row: rows[0], scope: 'sandbox' as Scope } : null
  })()

  const setParam = (k: 'role' | 'ceiling', v: string) => {
    const q = new URLSearchParams(search.toString())
    if (!v || (k === 'role' && v === 'base')) q.delete(k)
    else q.set(k, v)
    router.replace(`${pathname}${q.toString() ? `?${q}` : ''}`, { scroll: false })
  }

  if (state === 'loading' && !data) return <p className="shell-loading" role="status">Reading the rules for what each person may do.</p>
  if (state === 'failed' && !data) return <Empty title="Could not read the matrix">The dashboard could not reach /api/capabilities. Nothing is shown rather than a guess.</Empty>
  if (!m) return <Empty title="The rules file is missing">It cannot be read, so every request waits for your yes until it is back.</Empty>

  const explain = (row: MatrixRow, sc: Scope) => {
    const c = row.cells[sc]
    const by = c.setBy === 'base' ? 'Set by the base row.' : `Set by ${c.setBy}; the base row says ${cellWord(c.base)}.`
    return `${row.label} · ${SCOPE_TITLE[sc].toLowerCase()}: ${cellWord(c.state)}. ${by} ${CELL_MEANING[c.state]}`
  }

  return (
    <div className={s.wrap} data-testid="capabilities">
      <div className={s.controls}>
        <label className={s.field}>
          <span className={s.fieldLabel}>View as role</span>
          <select value={role ?? 'base'} onChange={(e) => setParam('role', e.target.value)} data-testid="cap-role">
            <option value="base">Everyone, before role rules</option>
            {names.roles.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <label className={s.field}>
          <span className={s.fieldLabel}>Run ceiling</span>
          <select value={ceiling} onChange={(e) => setParam('ceiling', e.target.value)} data-testid="cap-ceiling">
            {names.ceilings.map((c) => (
              <option key={c} value={c}>{c}{c === runCeiling && run ? ' (this run)' : ''}</option>
            ))}
          </select>
        </label>
        <p className={s.note}>
          These only choose whose view to show and change nothing. The rules are edited by hand, and any agent that tries to change them is refused.
          <Detail text={data?.file ? `File: ${data.file}` : ''} />
        </p>
      </div>

      <section className={s.card} aria-labelledby="cap-table-title">
        <div className={s.cardHead}>
          <h2 id="cap-table-title" className={s.cardTitle}>
            {role ? `As ${role}` : 'Everyone, before role rules'}{ceiling !== 'none' ? `, ceiling ${ceiling}` : ''}
          </h2>
          <p className={s.counts} data-testid="cap-counts">
            {rows.length} kinds of action · {counts.allowed} allowed · {counts.approval} need your yes · {counts.refused} never · {counts['n/a']} do not apply
          </p>
        </div>
        <p className={s.swipe}>Swipe the table sideways to see the project, outside, and what really happens.</p>
        <div className={s.scroll} role="region" aria-labelledby="cap-table-title" tabIndex={0}>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col" className={s.stickyHead}>Kind of action</th>
                {SCOPES.map((sc) => (
                  <th key={sc} scope="col">
                    <span className={s.scopeName}>{SCOPE_TITLE[sc]}</span>
                    <span className={s.scopeHint}>{m.scopes?.[sc] ?? ''}</span>
                  </th>
                ))}
                <th scope="col">
                  <span className={s.scopeName}>What really happens</span>
                  <span className={s.scopeHint}>the strictest answer wins</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} data-testid={`cap-row-${row.id}`}>
                  <th scope="row" className={s.sticky}>
                    <span className={s.capId}>{row.id}</span>
                    <span className={s.capLabel}>{row.label}</span>
                  </th>
                  {SCOPES.map((sc) => {
                    const c = row.cells[sc]
                    const changed = c.state !== c.base
                    const on = focus?.row.id === row.id && focus.scope === sc
                    return (
                      <td key={sc}>
                        <button
                          type="button"
                          className={`${s.cell} ${on ? s.cellOn : ''}`}
                          aria-pressed={on}
                          aria-describedby="cap-explain"
                          onClick={() => setPicked({ id: row.id, scope: sc })}
                          data-testid={`cap-cell-${row.id}-${sc}`}
                        >
                          <Chip state={c.state} />
                          {changed ? <span className={s.changed}>by {c.setBy}</span> : null}
                          <span className="sr-only">{`${row.label}, ${sc}. Explain this cell.`}</span>
                        </button>
                      </td>
                    )
                  })}
                  <td><Chip state={row.effective} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p id="cap-explain" className={s.explain} aria-live="polite" data-testid="cap-explain">
          {focus ? explain(focus.row, focus.scope) : ''}
        </p>
      </section>

      <div className={s.lower}>
        <section className={s.card} aria-labelledby="cap-changes">
          <h2 id="cap-changes" className={s.cardTitle}>What changed from the base rows</h2>
          {changes.length ? (
            <ul className={s.list} data-testid="cap-changes">
              {changes.map((c) => <li key={c}>{c}</li>)}
            </ul>
          ) : (
            <p className={s.muted} data-testid="cap-changes">
              Nothing. With {role ? `role ${role}` : 'no role'} and ceiling {ceiling}, every cell is the base row.
            </p>
          )}
          <p className={s.muted}>
            Layers stack strictest first: refused, then approval, then allowed. No layer can loosen another. The
            control-plane row is pinned refused for every agent, the commander included.
          </p>
        </section>

        <section className={s.card} aria-labelledby="cap-words">
          <h2 id="cap-words" className={s.cardTitle}>What each word means</h2>
          <dl className={s.words}>
            {(m.states ?? Object.keys(CELL_MEANING)).map((st) => (
              <div key={st} className={s.wordRow}>
                <dt><Chip state={st as Cell} /></dt>
                <dd>{CELL_MEANING[st as Cell] ?? st}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  )
}
