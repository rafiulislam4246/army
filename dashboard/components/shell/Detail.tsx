'use client'

// The technical half of a line (BRIEF.md Job 5): ids, codes, paths and the exact
// wording an agent filed, behind a disclosure so the plain sentence reads first.
// Renders nothing when there is nothing more to show.
export function Detail({ text, raw, label = 'Technical detail' }: { text?: string | null; raw?: string | null; label?: string }) {
  const more = (text ?? '').trim()
  const exact = (raw ?? '').trim()
  if (!more && !exact) return null
  return (
    <details className="plain-detail">
      <summary>{label}</summary>
      {more ? <p className="plain-detail-text">{more}</p> : null}
      {exact && exact !== more ? <p className="plain-detail-raw"><span>As filed:</span> {exact}</p> : null}
    </details>
  )
}
