import path from 'node:path'
import { NextResponse } from 'next/server'
import { refuseUnlessSameOrigin } from '@/lib/guard'
import { parseMsgBody, readJsonBody } from '@/lib/body'
import { nothingSaved } from '@/lib/postWrite'
import { capMessage } from '@/lib/msgcap'
import { withRunLock } from '@/lib/lock'
import { appendEvent, readJson, readJsonForWrite, safeRun, writeJson, type Message } from '@/lib/state'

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
    | { runId?: string; to?: string; question?: string; kind?: string }
    | null

  const dir = body ? safeRun(body.runId) : null
  if (!dir || !body?.runId) return nothingSaved(NextResponse.json({ error: 'bad runId' }, { status: 400 }))
  const runId = body.runId

  // The CLI's lock, held across the whole read, change and write (lib/lock.ts).
  return withRunLock(dir, () => {
    // staff-fixapi, r2-qafix-msg (qa-r2 OR1 OR2 OR5): the recipient must be an agent of
    // THIS run's army.json, never a person, and kind is exactly "order" or "question".
    const army = readJson<{ agents?: Array<{ id?: unknown }> }>(path.join(dir, 'army.json'), { agents: [] })
    const agentIds = (Array.isArray(army.agents) ? army.agents : [])
      .map((a) => (a && typeof a.id === 'string' ? a.id : ''))
      .filter(Boolean)
    const msg = parseMsgBody(body, agentIds)
    if (!msg.ok) return nothingSaved(NextResponse.json({ error: msg.error }, { status: 400 }))
    const { to, kind } = msg
    const { text: question, truncated, sentLength } = capMessage(msg.question)

    const file = path.join(dir, 'messages.json')
    const read = readJsonForWrite<{ items: Message[] }>(file, { items: [] })
    if (!read.ok || !Array.isArray(read.data.items)) {
      const why = read.ok ? 'messages.json has no "items" list' : read.error
      return nothingSaved(NextResponse.json({ error: `${why}; not written, file left as it is` }, { status: 500 }))
    }
    const store = read.data
    const item: Message = {
      id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      from: 'rafiul',
      to,
      kind,
      question,
      answer: null,
      answeredAt: null,
      state: 'open',
    }
    store.items.push(item)
    writeJson(file, store)

    appendEvent(runId, {
      kind: 'msg',
      agent: to,
      level: kind === 'order' ? 'warn' : 'info',
      msg: `Rafiul ${kind === 'order' ? 'ordered' : 'asked'} ${to}: ${question}`,
    })

    return NextResponse.json({ ...item, truncated, sentLength })
  })
}
