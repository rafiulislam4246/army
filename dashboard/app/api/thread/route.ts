import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { refuseUnlessSameOrigin } from '@/lib/guard'
import { readJsonBody } from '@/lib/body'
import { nothingSaved } from '@/lib/postWrite'
import { MSG_CAP } from '@/lib/msgcap'
import { withRunLock } from '@/lib/lock'
import { RUNS, THREADS, readJsonForWrite, safeRun, writeJson } from '@/lib/state'
import { ThreadRefusal, addHisTurn, isEmptyText, isThreadId, readThread, readTurns, threadsForFeed } from '@/lib/thread'
import type { Company, Thread } from '@/lib/types'

// Rafiul's side of a conversation (docs/PLAN-CONVERSATION.md, step S9). GET gives one whole
// conversation. POST opens, says, closes and reopens. This is the only place that writes a turn
// as him: who speaks is set in lib/thread.ts and never read from the body. The agents' side is
// `army thread:say`, which refuses his name. A turn is never an approval, so nothing here
// touches a run's files.

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { headers: { 'cache-control': 'no-store' } }
const refuse = (error: string, status: number) => nothingSaved(NextResponse.json({ error }, { status }))

export function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('thread')
  if (!isThreadId(id)) return NextResponse.json({ error: 'thread must be the id of a conversation' }, { status: 400 })
  try {
    const { dir, thread } = readThread(THREADS, id)
    const { turns, torn } = readTurns(dir)
    return NextResponse.json({ thread, turns, torn }, NO_STORE)
  } catch (e) {
    if (e instanceof ThreadRefusal) return NextResponse.json({ error: e.message }, { status: e.status })
    throw e
  }
}

const TITLE_CAP = 120
const CLIENT_ID_CAP = 100

type Act =
  | { do: 'open'; with: string; title: string | null; runId: string | null }
  | { do: 'say'; thread: string; text: string; clientId: string | null }
  | { do: 'close' | 'reopen'; thread: string }

const FIELDS: Record<Act['do'], string[]> = {
  open: ['do', 'with', 'title', 'runId'],
  say: ['do', 'thread', 'text', 'clientId'],
  close: ['do', 'thread'],
  reopen: ['do', 'thread'],
}

/** What he asked for, every field checked. A field nobody knows is refused by name: `by` is one of those. */
function parse(body: unknown): Act | string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'body must be a JSON object'
  const b = body as Record<string, unknown>
  if (typeof b.do !== 'string' || !Object.hasOwn(FIELDS, b.do)) return `do must be one of ${Object.keys(FIELDS).join(', ')}`
  const act = b.do as Act['do']
  for (const k of Object.keys(b)) if (!FIELDS[act].includes(k)) return `unknown field ${k}; /api/thread takes ${FIELDS[act].join(', ')} to ${act}`

  if (act === 'open') {
    if (typeof b.with !== 'string' || !b.with) return 'with must be the employee id of the person to talk to'
    let title: string | null = null
    if (b.title !== undefined) {
      if (typeof b.title !== 'string' || isEmptyText(b.title)) return 'title must be text, or left out'
      if (/[\p{Cc}\u2028\u2029]/u.test(b.title)) return 'title must be one line of plain text'
      title = b.title.trim()
      if (title.length > TITLE_CAP) return `title is too long: ${title.length} characters, and the most is ${TITLE_CAP}`
    }
    if (b.runId !== undefined && b.runId !== null && typeof b.runId !== 'string') return 'runId must be the id of a project, or empty'
    return { do: act, with: b.with, title, runId: b.runId || null }
  }

  if (!isThreadId(b.thread)) return 'thread must be the id of a conversation: small letters, digits and dashes'
  if (act !== 'say') return { do: act, thread: b.thread }
  if (typeof b.text !== 'string' || isEmptyText(b.text)) return 'Nothing was sent, because there are no words in it.'
  if (b.text.length > MSG_CAP) return `This is too long to send: ${b.text.length} characters, and the most is ${MSG_CAP}. Nothing was cut and nothing was saved. Send it in parts.`
  if (b.clientId !== undefined && (typeof b.clientId !== 'string' || !b.clientId.trim() || b.clientId.length > CLIENT_ID_CAP)) return `clientId must be text of at most ${CLIENT_ID_CAP} characters, or left out`
  return { do: act, thread: b.thread, text: b.text, clientId: b.clientId ?? null }
}

/** Run a save. A refusal wrote nothing and says so; a disk that failed in the middle of a save cannot say that. */
function saving(write: () => Response): () => Response {
  return () => {
    try { return write() } catch (e) {
      if (e instanceof ThreadRefusal) return refuse(e.message, e.status)
      if (!(e as NodeJS.ErrnoException).code) throw e   // withRunLock answers a lost lock itself
      return NextResponse.json({ error: `This may not have been saved: ${(e as Error).message}. Look at the conversation, then try again if it is missing.` }, { status: 500 })
    }
  }
}

export async function POST(request: Request) {
  const refused = refuseUnlessSameOrigin(request)
  if (refused) return nothingSaved(refused)
  const parsed = await readJsonBody(request)
  if (!parsed.ok) return nothingSaved(NextResponse.json({ error: parsed.error }, { status: parsed.status }))
  const act = parse(parsed.body)
  if (typeof act === 'string') return refuse(act, 400)
  if (act.do === 'open') return open(act)

  // Is it there at all? Asked before the lock, which is made inside its folder.
  let dir: string
  try { dir = readThread(THREADS, act.thread).dir } catch (e) {
    if (e instanceof ThreadRefusal) return refuse(e.message, e.status)
    throw e
  }
  return withRunLock(dir, saving(() => {
    const { thread } = readThread(THREADS, act.thread)
    if (act.do === 'say') {
      const { turns, lastSeq, freshLine } = readTurns(dir)
      const first = act.clientId === null ? undefined : turns.find((t) => t.clientId === act.clientId && t.by?.person === 'rafiul')
      // The same words sent again are one turn. Other words under a used id are not dropped in silence.
      if (first && first.text !== act.text) return refuse('This was not saved, because other words were already sent under the same clientId. Send it again under a new one.', 409)
      if (first) return NextResponse.json({ thread, turn: first }, NO_STORE)
      if (thread.state !== 'open') return refuse('This conversation is closed, so nothing was saved. Open it again to go on.', 409)
      return NextResponse.json({ thread, turn: addHisTurn(dir, act.text, act.clientId, lastSeq, freshLine) }, NO_STORE)
    }
    const state = act.do === 'close' ? 'closed' : 'open'
    if (thread.state !== state) {
      thread.state = state
      thread.closedAt = state === 'closed' ? new Date().toISOString() : null
      writeJson(path.join(dir, 'thread.json'), thread)
    }
    return NextResponse.json({ thread }, NO_STORE)
  }), 'this conversation')
}

/** Open a conversation with somebody, or give back the one that is open with them. */
async function open(act: Extract<Act, { do: 'open' }>): Promise<Response> {
  if (act.runId && !safeRun(act.runId)) return refuse(`There is no project ${act.runId}.`, 400)
  const company = readJsonForWrite<Partial<Company>>(path.join(path.dirname(RUNS), 'company.json'), {})
  if (!company.ok || (company.data.employees !== undefined && !Array.isArray(company.data.employees))) {
    return refuse(`The list of employees cannot be read, so no conversation was opened: ${company.ok ? 'company.json has no list of employees' : company.error}.`, 500)
  }
  const employee = company.data.employees?.find((e) => e?.id === act.with)
  if (!employee) return refuse(`${act.with} is not the id of anybody in the company, so no conversation was opened.`, 400)

  // The folder is made by the first conversation, never by reading.
  try { fs.mkdirSync(THREADS, { recursive: true }) } catch (e) {
    return refuse(`No conversation was opened, because the folder for them could not be made: ${(e as Error).message}`, 500)
  }
  // The lock on the whole folder, so that two presses at once open one conversation.
  return withRunLock(THREADS, saving(() => {
    const { threads = [] } = threadsForFeed(THREADS)
    // More than one can be open when he reopened an old one: the one last spoken in comes first.
    const theirs = threads.filter((t) => t.with === act.with && t.state === 'open')
      .sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? '') || b.id.localeCompare(a.id))
    for (const t of theirs) {
      const { thread } = readThread(THREADS, t.id)
      if (thread.state === 'open') return NextResponse.json({ thread, created: false }, NO_STORE)
    }
    const thread: Thread = {
      id: `th-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
      with: act.with, title: act.title ?? `Conversation with ${employee.name}`, state: 'open',
      openedAt: new Date().toISOString(), closedAt: null, runId: act.runId, seen: {},
    }
    // Built under a name every reader passes over, then renamed, so nobody reads one half made.
    const half = path.join(THREADS, `.new-${thread.id}`)
    try {
      writeJson(path.join(half, 'thread.json'), thread)
      fs.renameSync(half, path.join(THREADS, thread.id))
    } catch (e) {
      fs.rmSync(half, { recursive: true, force: true })
      throw e
    }
    return NextResponse.json({ thread, created: true }, NO_STORE)
  }), 'this conversation')
}
