import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { RUNS, safeRun } from '@/lib/state'
import { latestScan } from '@/components/sections/flags/shape'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'no-store' }

function lines(file: string): Record<string, unknown>[] {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => {
      try { return [JSON.parse(l) as Record<string, unknown>] } catch { return [] }
    })
  } catch {
    return []
  }
}

function readText(file: string): string | null {
  try { return fs.readFileSync(file, 'utf8') } catch { return null }
}

// Read only. What the supervisor caught for one run: its latest scan
// (runs/<run>/supervisor/log.ndjson), what it proposed and what it held, and the
// newest daily digest in docs/proposals/. The supervisor proposes; it never applies.
export function GET(req: Request) {
  const runId = new URL(req.url).searchParams.get('run')
  const dir = runId ? safeRun(runId) : null
  if (!dir) return NextResponse.json({ present: false, error: 'no such run' }, { status: 404, headers: NO_STORE })

  const root = path.dirname(RUNS)
  const sup = path.join(dir, 'supervisor')
  const present = fs.existsSync(sup)
  // The same rule /flags headlines: issues in the newest 'tick' line. A loop line
  // after it carries no count and must not hide it (test/shell-flags-badge.test.js).
  const log = lines(path.join(sup, 'log.ndjson'))
  const proposals = lines(path.join(sup, 'proposals.ndjson')).map((p) => {
    const file = typeof p.file === 'string' && /^docs\/proposals\/[\w.-]+\.md$/.test(p.file) ? p.file : null
    return { ...p, file, text: file ? readText(path.join(root, file)) : null }
  })
  const held = lines(path.join(sup, 'held.ndjson'))

  const pdir = path.join(root, 'docs', 'proposals')
  let digest: { file: string; text: string | null } | null = null
  try {
    const newest = fs.readdirSync(pdir).filter((f) => /^digest-[\w.-]+\.md$/.test(f)).sort().pop()
    if (newest) digest = { file: `docs/proposals/${newest}`, text: readText(path.join(pdir, newest)) }
  } catch { /* no digests yet */ }

  return NextResponse.json({
    present,
    scan: latestScan(log),
    proposals,
    held,
    digest,
  }, { headers: NO_STORE })
}
