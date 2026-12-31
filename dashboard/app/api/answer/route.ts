import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { refuseUnlessSameOrigin } from '@/lib/guard'
import { readJsonBody } from '@/lib/body'
import { nothingSaved } from '@/lib/postWrite'
import { withRunLock } from '@/lib/lock'
import { appendEvent, safeRun, writeJson } from '@/lib/state'
import { isOpenState, readApprovalsText } from '@/lib/approvals'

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
    | { runId?: string; id?: string; answer?: string }
    | null

  const dir = body ? safeRun(body.runId) : null
  if (!dir || !body?.runId) return nothingSaved(NextResponse.json({ error: 'bad runId' }, { status: 400 }))
  const runId = body.runId

  // The CLI's lock, held across the whole read, change and write (lib/lock.ts).
  return withRunLock(dir, () => {
    const file = path.join(dir, 'approvals.json')
    let raw: string | null = null
    try { raw = fs.readFileSync(file, 'utf8') } catch { raw = null }
    // Refuse to write over a file we cannot read: writing back { items: [] } would
    // erase every pending approval (qa-gates S1b, the CLI's version of the same bug).
    const read = readApprovalsText(raw)
    if (read.error || raw === null) {
      return nothingSaved(NextResponse.json({ error: `approvals.json unreadable, not written: ${read.error ?? 'missing'}` }, { status: 500 }))
    }
    const store = JSON.parse(raw) as { items: Record<string, unknown>[] }
    const index = store.items.findIndex((x) => x && x.id === body.id)
    if (index < 0) return nothingSaved(NextResponse.json({ error: 'no such request' }, { status: 404 }))
    const item = store.items[index]
    const norm = read.items[index]

    // No re-answer (qa-gates 2l): only an open ask can be answered.
    if (!isOpenState(item.state)) {
      return nothingSaved(NextResponse.json({ error: `already ${String(item.state)}; not answered again` }, { status: 409 }))
    }
    // No default, no free text (2m, 2l): the answer must be one of the ask's options.
    // Malformed options normalise to the safe "Hold for Rafiul" only.
    const answer = typeof body.answer === 'string' ? body.answer : ''
    if (!answer || !norm.options.includes(answer)) {
      return nothingSaved(NextResponse.json(
        { error: 'answer must be one of the options', options: norm.options },
        { status: 400 },
      ))
    }

    item.state = 'answered'
    item.answer = answer
    item.answeredBy = 'rafiul'
    item.answeredAt = new Date().toISOString()
    writeJson(file, store)

    appendEvent(runId, {
      kind: 'answer',
      agent: norm.agent,
      level: 'ok',
      msg: `Answered "${norm.question.slice(0, 200)}" -> ${answer}`,
    })

    return NextResponse.json({ ...norm, state: 'answered', answer, answeredBy: 'rafiul', answeredAt: item.answeredAt })
  })
}
