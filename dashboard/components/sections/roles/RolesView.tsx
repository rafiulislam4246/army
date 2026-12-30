'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import Empty from '@/components/shell/Empty'
import { useJson } from '@/components/shell/useJson'
import { useShell } from '@/components/shell/ShellContext'
import { groupByDepartment, type RoleCard } from './parse'
import s from './roles.module.css'

// /roles: every roles/<slug>/ROLE.md as a card, grouped by department through
// company.json's designations index. Read only; the filter narrows what is shown and
// writes nothing. The cards say what the file says, word for word.

interface ApiReply { present: boolean; count: number; cards: RoleCard[] }

function matches(c: RoleCard, q: string): boolean {
  if (!q) return true
  const hay = [c.name, c.slug, c.department, c.accountableFor, c.deliverable, c.question, c.reportsTo, c.verifiedBy, ...c.aliases]
    .filter(Boolean).join(' ').toLowerCase()
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w))
}

// ROLE.md marks designation slugs with backticks; show them as code, not as raw ticks.
function Inline({ text }: { text: string }) {
  return <>{text.split(/`([^`]+)`/).map((part, i) => (i % 2 ? <code key={i} className={s.code}>{part}</code> : part))}</>
}

function Card({ c }: { c: RoleCard }) {
  const rows: [string, string | null][] = [
    ['Accountable for', c.accountableFor],
    ['Deliverable', c.deliverable],
    ['Reports to', c.reportsTo],
    ['Verified by', c.verifiedBy],
  ]
  return (
    <article className={s.card} aria-labelledby={`role-${c.slug}`} data-testid={`role-${c.slug}`}>
      <header className={s.cardHead}>
        <h3 id={`role-${c.slug}`} className={s.name}>{c.name}</h3>
        <span className={`${s.slug} mono`}>{c.slug}</span>
      </header>
      <p className={s.question}>
        <span className={s.label}>The one question it answers</span>
        {c.question ?? <span className={s.missing}>Not written in ROLE.md</span>}
      </p>
      <dl className={s.fields}>
        {rows.map(([k, v]) => (
          <div key={k} className={s.field}>
            <dt className={s.label}>{k}</dt>
            <dd>{v ? <Inline text={v} /> : <span className={s.missing}>Not written in ROLE.md</span>}</dd>
          </div>
        ))}
      </dl>
    </article>
  )
}

export default function RolesView() {
  const { data, state } = useJson<ApiReply>('/api/roles/cards', 60000)
  const { company, companyState } = useShell()
  const [q, setQ] = useState('')

  const groups = useMemo(() => {
    if (!data?.cards) return []
    const shown = data.cards.filter((c) => matches(c, q.trim()))
    return groupByDepartment(shown, company?.departments ?? [])
  }, [data, company, q])
  const shownCount = groups.reduce((n, g) => n + g.cards.length, 0)

  if (state === 'loading' && !data) return <p className="shell-loading" role="status">Reading roles/.</p>
  if (state === 'failed' && !data) return <Empty title="Could not read the role cards">The dashboard could not reach /api/roles/cards. Nothing is shown rather than a guess.</Empty>
  if (!data?.present) return <Empty title="No role cards">roles/ has no ROLE.md files. bin/catalogue-check.mjs generates them from docs/ROLE-CATALOGUE.md.</Empty>

  return (
    <div className={s.wrap} data-testid="roles">
      <div className={s.controls}>
        <label className={s.search}>
          <span className={s.fieldLabel}>Find a role</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="name, deliverable, who it reports to"
            data-testid="roles-filter"
          />
        </label>
        <p className={s.count} role="status" data-testid="roles-count">
          {q.trim() ? `${shownCount} of ${data.count} role cards match` : `${data.count} role cards`}
          {companyState === 'missing' ? ' · the company file could not be read, so each card is grouped by the department written on it' : ''}
        </p>
      </div>

      <nav className={s.jump} aria-label="Departments">
        {groups.filter((g) => g.cards.length).map((g) => (
          <a key={g.id} href={`#dept-${g.id}`} className={s.jumpItem}>
            {g.name} <span className={s.jumpCount}>{g.cards.length}</span>
          </a>
        ))}
      </nav>

      {shownCount === 0 ? <Empty title="No role matches">Nothing in the {data.count} cards contains every word of “{q.trim()}”.</Empty> : null}

      {groups.map((g) => {
        if (!g.cards.length && q.trim()) return null
        return (
          <section key={g.id} id={`dept-${g.id}`} className={s.group} aria-labelledby={`dept-h-${g.id}`}>
            <div className={s.groupHead}>
              <h2 id={`dept-h-${g.id}`} className={s.groupTitle}>{g.name}</h2>
              <p className={s.groupMeta}>
                {g.floor !== null ? `Floor ${g.floor} · ` : ''}
                {g.cards.length} {g.cards.length === 1 ? 'card' : 'cards'}
                {g.withoutCard ? ` · ${g.withoutCard} more ${g.withoutCard === 1 ? 'designation has' : 'designations have'} no ROLE.md yet` : ''}
                {g.id !== 'unfiled' ? <> · <Link className={s.link} href={`/board/${g.id}`}>Department page</Link></> : null}
              </p>
            </div>
            {g.cards.length ? (
              <div className={s.grid}>
                {g.cards.map((c) => <Card key={c.slug} c={c} />)}
              </div>
            ) : (
              <p className={s.none}>No designation in this department has a ROLE.md yet.</p>
            )}
          </section>
        )
      })}
    </div>
  )
}
