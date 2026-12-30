import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { RUNS } from '@/lib/state'
import { parseRoleCard, type RoleCard } from '@/components/sections/roles/parse'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'no-store' }

// Read only. Every roles/<slug>/ROLE.md as a card for the /roles section: the fields
// the sibling /api/roles list leaves out (accountable for, deliverable, reports to,
// verified by). Nothing here writes to roles/; TRAINING.md is never opened.
// The host check in middleware.ts covers this path like every other.
export function GET() {
  const dir = path.join(path.dirname(RUNS), 'roles')
  let cards: RoleCard[] = []
  try {
    cards = fs.readdirSync(dir).flatMap((s) => {
      const f = path.join(dir, s, 'ROLE.md')
      if (!/^[a-z0-9][a-z0-9-]*$/.test(s) || !fs.existsSync(f)) return []
      return [parseRoleCard(fs.readFileSync(f, 'utf8'), s)]
    })
  } catch { /* no roles dir: present false below */ }
  cards.sort((a, b) => a.slug.localeCompare(b.slug))
  return NextResponse.json({ present: cards.length > 0, count: cards.length, cards }, { headers: NO_STORE })
}
