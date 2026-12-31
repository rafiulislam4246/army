import path from 'node:path'
import { NextResponse } from 'next/server'
import { refuseUnlessSameOrigin } from '@/lib/guard'
import { parseControlPatch, readJsonBody } from '@/lib/body'
import { nothingSaved } from '@/lib/postWrite'
import { withRunLock } from '@/lib/lock'
import { appendEvent, readJsonForWrite, safeRun, writeJson, type Control } from '@/lib/state'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const refused = refuseUnlessSameOrigin(request)
  if (refused) return nothingSaved(refused)

  // r2-qafix-cli (qa-r2 G11b): 413 for an oversized body, 400 for bad JSON, not "bad runId".
  const parsed = await readJsonBody(request)
  if (!parsed.ok) return nothingSaved(NextResponse.json({ error: parsed.error }, { status: parsed.status }))
  const sent = parsed.body
  const body = (sent && typeof sent === 'object' && !Array.isArray(sent) ? sent : null) as
    | { runId?: string; autopilot?: boolean; paused?: boolean; stopRequested?: boolean }
    | null

  // Field types are checked before the run is looked up, so a bad value never reaches state.
  const patch = parseControlPatch(body)
  if (!patch.ok) return nothingSaved(NextResponse.json({ error: patch.error }, { status: 400 }))

  const dir = body ? safeRun(body.runId) : null
  if (!dir || !body?.runId) return nothingSaved(NextResponse.json({ error: 'bad runId' }, { status: 400 }))
  const runId = body.runId

  // The CLI's lock, held across the whole read, change and write (lib/lock.ts).
  return withRunLock(dir, () => {
    const file = path.join(dir, 'control.json')
    const read = readJsonForWrite<Control>(file, { autopilot: false, paused: false, stopRequested: false })
    if (!read.ok) {
      return nothingSaved(NextResponse.json({ error: `${read.error}; not written, file left as it is` }, { status: 500 }))
    }
    const control = read.data

    // r2-qafix-cli (qa-r2 G9): real booleans only. "false" as a string switched autopilot on.
    Object.assign(control, patch.patch)
    control.updatedAt = new Date().toISOString()
    writeJson(file, control)

    appendEvent(runId, {
      kind: 'control',
      level: control.autopilot ? 'warn' : 'info',
      msg:
        `Rafiul set autopilot ${control.autopilot ? 'on' : 'off'}` +
        `${control.paused ? ', paused' : ''}` +
        `${control.stopRequested ? ', stop requested' : ''}`,
    })

    return NextResponse.json(control)
  })
}
