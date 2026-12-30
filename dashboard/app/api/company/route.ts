import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { RUNS, readJson } from '@/lib/state'
import type { Company } from '@/lib/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Read only. company.json is written by `army company`, never by the dashboard.
// Missing file -> { present: false }, so the board can say "not set" instead of guessing.
export function GET() {
  const file = path.join(path.dirname(RUNS), 'company.json')
  if (!fs.existsSync(file)) {
    return NextResponse.json({ present: false, company: null }, { headers: { 'cache-control': 'no-store' } })
  }
  const company = readJson<Company | null>(file, null)
  return NextResponse.json(
    { present: company !== null, company },
    { headers: { 'cache-control': 'no-store' } },
  )
}
