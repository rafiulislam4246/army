'use client'

import { UserRound } from 'lucide-react'

// Rafiul at the root (plan.md T3.5). A person, not an agent: no state lamp, no
// model, no ETA, no monogram tile. The one number on it is what is waiting on him,
// and it is computed outside the chamber so it survives the chamber failing.

export default function CeoRoot({
  pending,
  risky,
  people,
  projects,
  unknown = false,
}: {
  unknown?: boolean
  pending: number
  risky: number
  people: number
  projects: number
}) {
  return (
    <section className="ceo" aria-label="Rafiul Islam, CEO">
      <span className="ceo-avatar" aria-hidden="true"><UserRound size={20} strokeWidth={1.5} /></span>
      <div className="ceo-text">
        <div className="ceo-name">Rafiul Islam</div>
        <div className="ceo-role">CEO · human, not an agent</div>
      </div>
      <div className="ceo-facts">
        <a className={`ceo-pending ${pending === 0 && !unknown ? 'is-zero' : ''}`} href="/approvals" data-testid="ceo-pending">
          <span className="ceo-pending-num mono">{pending}{unknown ? ' + unknown' : ''}</span>
          <span>
            waiting on you{risky > 0 ? `, ${risky} ${risky === 1 ? 'is a hard gate' : 'are hard gates'}` : ''}
          </span>
        </a>
        <span className="ceo-span mono">{people} people · {projects} projects report up to you</span>
      </div>
    </section>
  )
}
