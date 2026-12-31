// Conversations, Rafiul's side (step S9 of docs/PLAN-CONVERSATION.md). Node runtime only.
//
//   threads/<threadId>/thread.json    who it is with, open or closed, who has seen how far
//   threads/<threadId>/turns.ndjson   one line per turn, only ever added to
//
// bin/thread-lib.mjs is the agents' side of the same files. Its shapes and its reading of a
// damaged file are copied here, not imported, so the Next build never reaches outside
// dashboard/ (as in lib/late.ts); test/thread-route.test.ts writes with one and reads with the
// other. Change one, change both.

import fs from 'node:fs'
import path from 'node:path'
import { stillLocked } from './lock'
import type { Snapshot, Thread, ThreadLine, Turn } from './types'

/** It is a folder name: THREAD_ID in bin/thread-lib.mjs. */
const THREAD_ID = /^[a-z0-9][a-z0-9-]{0,80}$/
export const isThreadId = (v: unknown): v is string => typeof v === 'string' && THREAD_ID.test(v)

/** Nothing in it that anybody could see. */
export const isEmptyText = (s: string): boolean => !s.replace(/[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}\s\u2800]/gu, '')

/** Why a conversation cannot be read or written, in words for him. Thrown before anything is written. */
export class ThreadRefusal extends Error {
  readonly status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const damaged = (id: string, file: string, why: string) =>
  new ThreadRefusal(`The record of this conversation is damaged: threads/${id}/${file} (${why}). Nothing was written over it. It has to be repaired by hand.`, 500)

/** A file's text, or null when it is not there. A link could lead out of the folder. */
function textOf(dir: string, id: string, name: string): string | null {
  const file = path.join(dir, name)
  try {
    const s = fs.lstatSync(file, { throwIfNoEntry: false })
    if (!s) return null
    if (!s.isFile()) throw damaged(id, name, s.isSymbolicLink() ? 'it is a link' : 'it is not a file')
    return fs.readFileSync(file, 'utf8')
  } catch (e) {
    if (e instanceof ThreadRefusal) throw e
    throw damaged(id, name, (e as Error).message)
  }
}

/** One conversation's folder and record. What other fields it holds are kept, so writing it back loses none. */
export function readThread(root: string, id: string): { dir: string; thread: Thread } {
  const dir = path.join(root, id)
  const s = fs.lstatSync(dir, { throwIfNoEntry: false })
  if (s && !s.isDirectory()) throw new ThreadRefusal(`threads/${id} is ${s.isSymbolicLink() ? 'a link' : 'not a folder'}, and a conversation is kept in its own folder.`, 500)
  const raw = s ? textOf(dir, id, 'thread.json') : null
  if (raw === null) throw new ThreadRefusal(`There is no conversation ${id}.`, 404)
  const bad = (why: string) => damaged(id, 'thread.json', why)
  let t: unknown
  try { t = JSON.parse(raw) } catch (e) { throw bad((e as Error).message) }
  if (!isObject(t)) throw bad('not an object')
  if (t.id !== id) throw bad(`its id is ${JSON.stringify(t.id)}, and its folder is ${id}`)
  if (t.state !== 'open' && t.state !== 'closed') throw bad(`its state is ${JSON.stringify(t.state)}, not open or closed`)
  if (t.seen !== undefined && !isObject(t.seen)) throw bad('seen is not an object')
  if (typeof t.with !== 'string' || !t.with) throw bad('it does not say who the conversation is with')
  return { dir, thread: t as unknown as Thread }
}

/**
 * The turns, and what the next line needs. A line that does not parse is one its writer never
 * finished: it is passed over and counted. A whole last line without its line end is a turn.
 */
export function readTurns(dir: string): { turns: Turn[]; torn: number; lastSeq: number; freshLine: boolean } {
  const raw = textOf(dir, path.basename(dir), 'turns.ndjson') ?? ''
  const turns: Turn[] = []
  let torn = 0
  for (const line of raw.split('\n')) {
    if (!line) continue
    let t: unknown = null
    try { t = JSON.parse(line) } catch { /* counted below */ }
    if (isObject(t) && Number.isSafeInteger(t.seq) && (t.seq as number) > 0) turns.push(t as unknown as Turn)
    else torn++
  }
  return { turns, torn, lastSeq: turns.reduce((top, t) => Math.max(top, t.seq), 0), freshLine: raw !== '' && !raw.endsWith('\n') }
}

/**
 * Add one turn by Rafiul, who is named here and nowhere else. Call it with the conversation's
 * lock held: `seq` is counted from what is on disk now.
 */
export function addHisTurn(dir: string, text: string, clientId: string | null, lastSeq: number, freshLine: boolean): Turn {
  const turn: Turn = { seq: lastSeq + 1, at: new Date().toISOString(), clientId, kind: 'say', by: { person: 'rafiul' }, text }
  stillLocked()
  // One write, on the disk before he is told it is kept.
  fs.appendFileSync(path.join(dir, 'turns.ndjson'), `${freshLine ? '\n' : ''}${JSON.stringify(turn)}\n`, { flush: true })
  return turn
}

/** The names in threads/, or null when there is no such folder. One that begins with a dot is never a conversation. */
function names(root: string): string[] | null {
  if (!fs.lstatSync(root, { throwIfNoEntry: false })) return null
  return fs.readdirSync(root).filter((n) => !n.startsWith('.')).sort()
}

/** The short list for the live feed. Nothing at all without a threads folder. It never throws: the feed carries the runs too. */
export function threadsForFeed(root: string): Pick<Snapshot, 'threads' | 'threadsDamaged'> {
  const threads: ThreadLine[] = []
  const bad: { file: string; why: string }[] = []
  let ids: string[] | null = []
  try { ids = names(root) } catch (e) { bad.push({ file: 'threads', why: (e as Error).message }) }
  if (!ids) return {}
  for (const id of ids) {
    try {
      if (!isThreadId(id)) throw new ThreadRefusal(`threads/${id} is not a conversation: its name is no conversation id.`, 500)
      const { dir, thread } = readThread(root, id)
      const { turns, lastSeq } = readTurns(dir)
      const at = turns.find((t) => t.seq === lastSeq)?.at
      threads.push({ id, with: thread.with, title: typeof thread.title === 'string' ? thread.title : '', state: thread.state, lastSeq, lastAt: typeof at === 'string' ? at : null })
    } catch (e) {
      bad.push({ file: `threads/${id}`, why: (e as Error).message })
    }
  }
  return bad.length ? { threads, threadsDamaged: bad } : { threads }
}

/** Changes when a conversation does; '' without a threads folder. Read once a second, so it opens no file. */
export function threadsStamp(root: string): string {
  let ids: string[] | null
  try { ids = names(root) } catch { return '|threads:unreadable' }
  if (!ids) return ''
  const stamp = (file: string) => {
    try { const s = fs.lstatSync(file, { throwIfNoEntry: false }); return s ? `${s.mtimeMs}:${s.size}` : '-' } catch { return '?' }
  }
  return `|threads${ids.map((id) => `|${id}:${stamp(path.join(root, id, 'thread.json'))}:${stamp(path.join(root, id, 'turns.ndjson'))}`).join('')}`
}
