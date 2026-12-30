import { execFile } from 'node:child_process'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { RUNS, safeRun } from '@/lib/state'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'cache-control': 'no-store' }

// Read only. The cost block is the one `army state --run <id>` prints: every figure
// carries its source and an unmeasured figure is "unknown". The dashboard runs that
// same command instead of re-implementing the sum, so the two can never disagree.
export async function GET(req: Request) {
  const runId = new URL(req.url).searchParams.get('run')
  if (!runId || !safeRun(runId)) {
    return NextResponse.json({ present: false, error: 'no such run', cost: null }, { status: 404, headers: NO_STORE })
  }
  const root = path.dirname(RUNS)
  const out = await new Promise<string | null>((resolve) => {
    execFile(process.execPath, [path.join(root, 'bin', 'army.mjs'), 'state', '--run', runId], { cwd: root, timeout: 15000, maxBuffer: 8 << 20 }, (err, stdout) => resolve(err ? null : stdout))
  })
  if (out === null) {
    return NextResponse.json({ present: false, error: 'army state failed', cost: null }, { status: 500, headers: NO_STORE })
  }
  try {
    const cost = (JSON.parse(out) as { cost?: unknown }).cost ?? null
    return NextResponse.json({ present: cost !== null, cost }, { headers: NO_STORE })
  } catch {
    return NextResponse.json({ present: false, error: 'army state printed something that is not JSON', cost: null }, { status: 500, headers: NO_STORE })
  }
}
