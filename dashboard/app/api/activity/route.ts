import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { safeRun } from '@/lib/state'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'no-store' }

// Read only. Every line in runs/<run>/events.ndjson, oldest first, as the CLI wrote
// it. The live snapshot carries only the last 200; /activity shows everything.
// A line that does not parse is counted, not silently dropped.
export function GET(req: Request) {
  const runId = new URL(req.url).searchParams.get('run')
  const dir = runId ? safeRun(runId) : null
  if (!dir) return NextResponse.json({ present: false, error: 'no such run', events: [], unreadable: 0 }, { status: 404, headers: NO_STORE })
  let raw = ''
  try { raw = fs.readFileSync(path.join(dir, 'events.ndjson'), 'utf8') } catch {
    return NextResponse.json({ present: false, events: [], unreadable: 0 }, { headers: NO_STORE })
  }
  let unreadable = 0
  const events = raw.split('\n').filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l) as Record<string, unknown>] } catch { unreadable += 1; return [] }
  })
  return NextResponse.json({ present: true, events, unreadable }, { headers: NO_STORE })
}
