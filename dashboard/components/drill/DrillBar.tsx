'use client'

import Link from 'next/link'
import { ArrowLeft, ChevronRight } from 'lucide-react'

// The bar on every drill-down page: a back control to the level above, and the trail
// from the board to here (every step but the last is a real link). The live word and
// "Pause motion" live in the shell around it.

export interface Crumb { label: string; href?: string }

export default function DrillBar({
  crumbs,
  back,
}: {
  crumbs: Crumb[]
  back: { href: string; label: string }
}) {
  return (
    <header className="drill-bar">
      <div className="drill-bar-left">
        <Link className="btn btn-small drill-back" href={back.href} data-testid="drill-back">
          <ArrowLeft size={14} strokeWidth={1.5} aria-hidden="true" />
          <span>{back.label}</span>
        </Link>
        <nav aria-label="Where you are" className="drill-crumbs">
          <ol role="list">
            {crumbs.map((c, i) => (
              <li key={`${c.label}-${i}`}>
                {i > 0 ? <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" className="drill-crumb-sep" /> : null}
                {c.href ? (
                  <Link href={c.href}>{c.label}</Link>
                ) : (
                  <span aria-current="page">{c.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      </div>
    </header>
  )
}
