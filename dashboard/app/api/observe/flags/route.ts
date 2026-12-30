import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { RUNS, safeRun } from '@/lib/state'
import { flagsView, type ApprovalLite, type LedgerLine } from '@/components/sections/flags/shape'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'no-store' }

// Read only: this route opens files and never writes one. It gathers what the
// supervisor wrote for /flags (see components/sections/flags/shape.ts for each
// file's shape) and hands it to the same pure shaping the tests run. The supervisor
// proposes and never applies; nothing on this route can apply either.

function lines<T = Record<string, unknown>>(file: string): T[] {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => {
      try { return [JSON.parse(l) as T] } catch { return [] }
    })
  } catch {
    return []
  }
}

function readText(file: string): string | null {
  try { return fs.readFileSync(file, 'utf8') } catch { return null }
}

function localDay(now: number): string {
  const d = new Date(now)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function GET(req: Request) {
  const runId = new URL(req.url).searchParams.get('run')
  const dir = runId ? safeRun(runId) : null
  if (!runId || !dir) return NextResponse.json({ present: false, error: 'no such run' }, { status: 404, headers: NO_STORE })

  const root = path.dirname(RUNS)
  const pdir = path.join(root, 'docs', 'proposals')
  let files: string[] = []
  try { files = fs.readdirSync(pdir) } catch { files = [] }

  const proposals = files
    .filter((f) => /^\d{4}-\d{2}-\d{2}-\d+\.md$/.test(f))
    .map((f) => ({ file: `docs/proposals/${f}`, text: readText(path.join(pdir, f)) }))
  const ledger = lines<LedgerLine>(path.join(pdir, 'ledger.ndjson'))

  // Each proposal's ask lives in the approvals.json of the run that filed it.
  const approvals: Record<string, ApprovalLite[]> = {}
  for (const r of new Set(ledger.filter((l) => l.type === 'ask' && typeof l.runId === 'string').map((l) => l.runId as string))) {
    const rdir = safeRun(r)
    if (!rdir) continue
    try {
      const items = (JSON.parse(fs.readFileSync(path.join(rdir, 'approvals.json'), 'utf8')) as { items?: unknown }).items
      approvals[r] = Array.isArray(items) ? (items as ApprovalLite[]) : []
    } catch { approvals[r] = [] }
  }

  const today = localDay(Date.now())
  const digests = files.filter((f) => /^digest-\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort()
  const pick = digests.includes(`digest-${today}.md`) ? `digest-${today}.md` : digests[digests.length - 1]
  const digest = pick ? { file: `docs/proposals/${pick}`, day: pick.slice(7, 17), today: pick === `digest-${today}.md`, text: readText(path.join(pdir, pick)) } : null

  const sup = path.join(dir, 'supervisor')
  const view = flagsView({
    runId,
    log: lines(path.join(sup, 'log.ndjson')),
    events: lines(path.join(dir, 'events.ndjson')) as never,
    proposals,
    ledger,
    approvals,
    held: lines(path.join(pdir, 'held.ndjson')),
    digest,
  })
  return NextResponse.json({ present: fs.existsSync(sup), today, ...view }, { headers: NO_STORE })
}
