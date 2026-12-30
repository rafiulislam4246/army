import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { RUNS } from '@/lib/state'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'no-store' }

// Read only. The load-bearing role cards, roles/<slug>/ROLE.md, generated from
// docs/ROLE-CATALOGUE.md. Without ?slug= it lists them; with it, it returns one.
export function GET(req: Request) {
  const dir = path.join(path.dirname(RUNS), 'roles')
  const slug = new URL(req.url).searchParams.get('slug')
  if (slug !== null) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return NextResponse.json({ present: false }, { status: 404, headers: NO_STORE })
    try {
      const text = fs.readFileSync(path.join(dir, slug, 'ROLE.md'), 'utf8')
      return NextResponse.json({ present: true, slug, text }, { headers: NO_STORE })
    } catch {
      return NextResponse.json({ present: false, slug }, { status: 404, headers: NO_STORE })
    }
  }
  let roles: { slug: string; name: string; department: string | null; floor: number | null; question: string | null }[] = []
  try {
    roles = fs.readdirSync(dir).flatMap((s) => {
      const f = path.join(dir, s, 'ROLE.md')
      if (!/^[a-z0-9][a-z0-9-]*$/.test(s) || !fs.existsSync(f)) return []
      const t = fs.readFileSync(f, 'utf8')
      const name = /^#\s+(.+)$/m.exec(t)?.[1]?.trim() ?? s
      const dep = /department \*\*([^*]+)\*\*(?: \(floor (\d+)\))?/.exec(t)
      const q = /\|\s*The one question it answers\s*\|\s*([^|]+)\|/.exec(t)?.[1]?.trim() ?? null
      return [{ slug: s, name, department: dep?.[1] ?? null, floor: dep?.[2] ? Number(dep[2]) : null, question: q }]
    })
  } catch { /* no roles dir */ }
  roles.sort((a, b) => (a.floor ?? 99) - (b.floor ?? 99) || a.name.localeCompare(b.name))
  return NextResponse.json({ present: roles.length > 0, roles }, { headers: NO_STORE })
}
