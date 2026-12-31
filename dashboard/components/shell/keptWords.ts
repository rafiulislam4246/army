'use client'

// Words Rafiul typed to somebody and has not sent. They are kept per project and per person, so
// that closing a drawer, changing a tab, a save that failed or a refresh never costs him what he
// wrote, and so that they never stand under anybody else. They go when they are sent.
//
// When a send got no clear answer, that is kept with the words too, so no box ever offers him
// words that may have gone as if they had not.
//
// Every box that writes to a person uses this: the order box and the Conversation tab. Two boxes
// that are open on the same person show the same words. A conversation belongs to no project, so
// its words are kept under CONVERSATION and its own id, which no order box ever reads. Kept for the browser tab, in its
// sessionStorage; where that is blocked or full, until the page is loaded again.

import { useCallback, useState, useSyncExternalStore } from 'react'

export type WordsKind = 'order' | 'question'
/** No clear answer to a send: Posted in lib/postWrite.ts, without the two that are clear. */
export type Unclear = 'maybe' | 'unknown'
export interface Words {
  text: string
  kind: WordsKind
  /** Set when these very words may have been sent. Other words do not have it. */
  unclear?: Unclear
}

const memory = new Map<string, string | null>()
const listeners = new Set<() => void>()

const keyOf = (what: string, ...ids: string[]) => [`army.${what}`, ...ids.map(encodeURIComponent)].join(':')

function read(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null
  let v: string | null = null
  try { v = window.sessionStorage.getItem(key) } catch { /* blocked: only what this page remembers */ }
  memory.set(key, v)
  return v
}
function write(key: string, v: string | null) {
  memory.set(key, v)
  try { if (v === null) window.sessionStorage.removeItem(key); else window.sessionStorage.setItem(key, v) } catch { /* blocked or full: this page still remembers */ }
  for (const f of [...listeners]) f()
}

const parse = (raw: string | null): Words | null => {
  if (!raw) return null
  try {
    const w = JSON.parse(raw) as Partial<Words> | null
    if (!w || typeof w.text !== 'string' || !w.text) return null
    return { text: w.text, kind: w.kind === 'question' ? 'question' : 'order', ...(w.unclear === 'maybe' || w.unclear === 'unknown' ? { unclear: w.unclear } : {}) }
  } catch { return null }
}

export const subscribeWords = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const keptWords = (runId: string, personId: string): Words | null => parse(read(keyOf('words', runId, personId)))
export const keepWords = (runId: string, personId: string, w: Words) => write(keyOf('words', runId, personId), w.text ? JSON.stringify(w) : null)
/** The words for that person, when they are still the ones that were sent. */
const stillThese = (runId: string, personId: string, text: string): Words | null => {
  const w = keptWords(runId, personId)
  return w && w.text.trim() === text.trim() ? w : null
}
/** They were sent. Anything he typed there since then stays. */
export function sentWords(runId: string, personId: string, text: string) {
  if (stillThese(runId, personId, text)) write(keyOf('words', runId, personId), null)
}
/** These words may have been sent, or, with undefined, they were not. Words he typed since then are not marked. */
export function markWords(runId: string, personId: string, text: string, unclear: Unclear | undefined) {
  const w = stillThese(runId, personId, text)
  if (w) keepWords(runId, personId, { text: w.text, kind: w.kind, ...(unclear ? { unclear } : {}) })
}
/** While they are on their way, no box may send to that person again: not the one he opened since, either. */
const going = new Set<string>()
export function wordsGoing(runId: string, personId: string, on: boolean) {
  const key = keyOf('words', runId, personId)
  if (on) going.add(key); else going.delete(key)
  for (const f of [...listeners]) f()
}
export const useWordsGoing = (runId: string, personId: string): boolean =>
  useSyncExternalStore(subscribeWords, () => going.has(keyOf('words', runId, personId)), () => false)

/** For the test: as after the page is loaded again. */
export const forgetMemory = () => memory.clear()

/** The words for one person on one project, and whether they are an order or a question. */
export function useKeptWords(runId: string, personId: string, firstKind: WordsKind = 'order') {
  const raw = useSyncExternalStore(subscribeWords, () => read(keyOf('words', runId, personId)), () => null)
  const [chosen, setChosen] = useState<WordsKind>(firstKind)   // while there are no words to keep it with
  const words = parse(raw)
  const text = words?.text ?? '', kind = words?.kind ?? chosen, unclear = words?.unclear
  const setText = useCallback((t: string) => { setChosen(kind); keepWords(runId, personId, { text: t, kind }) }, [runId, personId, kind])
  const setKind = useCallback((k: WordsKind) => { setChosen(k); if (text) keepWords(runId, personId, { text, kind: k, ...(unclear ? { unclear } : {}) }) }, [runId, personId, text, unclear])
  return { text, kind, unclear, setText, setKind }
}

/** Who he was writing to on a project, for a box where he picks the person. */
export function useLastPerson(runId: string): [string | null, (personId: string) => void] {
  const key = keyOf('writing-to', runId)
  const who = useSyncExternalStore(subscribeWords, () => read(key), () => null)
  return [who, useCallback((personId: string) => { if (read(key) !== personId) write(key, personId) }, [key])]
}

/** Which of these people have words waiting, as one string of ids, so that it only changes when they do. */
export function useWaitingWords(runId: string, personIds: string[]): string[] {
  const ids = useSyncExternalStore(subscribeWords, () => JSON.stringify(personIds.filter((id) => keptWords(runId, id)?.text.trim())), () => '[]')
  return JSON.parse(ids) as string[]
}

/** Stands where the project does, for words in a conversation. No project can have it as its id. */
export const CONVERSATION = '#conversation'

/**
 * A send in a conversation whose words may still be sent again. The server takes a clientId once,
 * for these very words: the same id again adds no second turn, and other words under it are
 * refused. So the id belongs to the words, not to the box: they find it again after he typed
 * something else in between.
 */
export interface Try { text: string; clientId: string; unclear?: Unclear }

const triesKey = (threadId: string) => keyOf('tries', threadId)
const parseTries = (raw: string | null): Try[] => {
  try {
    const all = JSON.parse(raw ?? '[]') as Partial<Try>[]
    return (Array.isArray(all) ? all : []).filter((t): t is Try => !!t && typeof t.text === 'string' && typeof t.clientId === 'string' && !!t.clientId)
  } catch { return [] }
}
export const keptTries = (threadId: string): Try[] => parseTries(read(triesKey(threadId)))
const keepTries = (threadId: string, all: Try[]) => write(triesKey(threadId), all.length ? JSON.stringify(all.slice(-20)) : null)

/** At the press: the id these words go under. From here until an answer says otherwise they may have gone. */
export function startTry(threadId: string, text: string, newId: () => string): string {
  const all = keptTries(threadId)
  const clientId = all.find((t) => t.text === text)?.clientId ?? newId()
  keepTries(threadId, [...all.filter((t) => t.text !== text), { text, clientId, unclear: 'unknown' }])
  return clientId
}
/** No clear answer, or, with undefined, this try and those before it are known not to have gone. */
export function markTry(threadId: string, clientId: string, unclear: Unclear | undefined) {
  keepTries(threadId, keptTries(threadId).map((t) => (t.clientId === clientId ? { text: t.text, clientId, ...(unclear ? { unclear } : {}) } : t)))
}
/** It is in the conversation: the server said so, or the turn is there to read. Its words go, and nothing he typed since. */
export function endTry(threadId: string, clientId: string) {
  const all = keptTries(threadId)
  const it = all.find((t) => t.clientId === clientId)
  if (!it) return
  keepTries(threadId, all.filter((t) => t !== it))
  sentWords(CONVERSATION, threadId, it.text)
}
export function useTries(threadId: string): Try[] {
  return parseTries(useSyncExternalStore(subscribeWords, () => read(triesKey(threadId)), () => null))
}

/** The conversation he has open in the drawer, or null for the list of them. */
export function useOpenConversation(): [string | null, (threadId: string | null) => void] {
  const key = keyOf('conversation')
  const id = useSyncExternalStore(subscribeWords, () => read(key), () => null)
  return [id, useCallback((threadId: string | null) => write(key, threadId), [key])]
}
