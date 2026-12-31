'use client'

// The Conversation tab (step S10 of docs/PLAN-CONVERSATION.md): Rafiul picks a person, opens a
// conversation, reads, writes, closes it and opens it again. The live feed says which
// conversations there are; the words come from GET /api/thread, asked for again
// only when that conversation changed. What he types is kept in keptWords.ts.
//
// Opening one calls nobody (that is step S13), so nothing here says that somebody is coming. Who
// listens is not in the feed yet, so the page says that it cannot show it.

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Send } from 'lucide-react'
import NotSaved from '@/components/NotSaved'
import { postForReply, type Posted } from '@/lib/postWrite'
import type { Run, Thread, ThreadLine, Turn } from '@/lib/types'
import { CONVERSATION, endTry, keptTries, markTry, startTry, useKeptWords, useOpenConversation, useTries, useWaitingWords, useWordsGoing, wordsGoing } from './keptWords'
import { byLastSpoken, peopleToPick, spokenBy, whoIsThere, type NameOf } from './conversationModel'
import { useShell } from './ShellContext'
import './conversation.css'

const API = '/api/thread'
/** After a read that failed: not asked again sooner than this. */
const AGAIN_MS = 5000
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
const errorOf = (reply: unknown) => {
  const e = (reply as { error?: unknown } | null)?.error
  return typeof e === 'string' ? e : undefined
}
const when = (at: string | null) => {
  const d = new Date(at ?? '')
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** What came of the last press, with the server's own sentence. */
interface Result { posted: Posted; reason?: string }

export default function Conversation({ runs }: { runs: Run[] }) {
  const { snap, company } = useShell()
  const [openId, setOpenId] = useOpenConversation()
  const employees = company?.employees
  const nameOf: NameOf = useCallback(
    (id) => runs.flatMap((r) => r.agents).find((a) => a.employeeId === id)?.name ?? employees?.find((e) => e.id === id)?.name ?? null,
    [runs, employees],
  )
  const bad = snap.threadsDamaged ?? []
  // The button he pressed goes away with its view. Without this the focus leaves the drawer, and
  // Escape no longer closes it.
  const root = useRef<HTMLDivElement>(null)
  const go = useCallback((id: string | null) => { root.current?.focus(); setOpenId(id) }, [setOpenId])
  return (
    <div ref={root} className="talk" tabIndex={-1} data-testid="conversation">
      {bad.length ? (
        <div className="talk-bad" role="status" data-testid="talk-damaged">
          <strong>{bad.length === 1 ? 'One conversation cannot be read.' : `${bad.length} conversations cannot be read.`}</strong>
          <ul>{bad.map((b) => <li key={b.file}><span className="mono">{b.file}</span>: {b.why}</li>)}</ul>
        </div>
      ) : null}
      {openId
        ? <One key={openId} id={openId} line={snap.threads?.find((t) => t.id === openId)} nameOf={nameOf} onBack={() => go(null)} />
        : <All runs={runs} threads={snap.threads ?? []} nameOf={nameOf} onOpen={go} />}
    </div>
  )
}

// ---------------------------------------------------------------- the list, and opening one

function All({ runs, threads, nameOf, onOpen }: { runs: Run[]; threads: ThreadLine[]; nameOf: NameOf; onOpen: (id: string) => void }) {
  const { people, without } = useMemo(() => peopleToPick(runs, threads, nameOf), [runs, threads, nameOf])
  const [picked, setPicked] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const who = people.some((p) => p.id === picked) ? picked : ''
  const list = useMemo(() => byLastSpoken(threads), [threads])
  const waiting = useWaitingWords(CONVERSATION, threads.map((t) => t.id))
  // An answer that comes after he has gone somewhere else must not pull him back.
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  const open = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!who || busy) return
    setBusy(true); setResult(null)
    const runId = runs.length === 1 && runs[0].agents.some((a) => a.employeeId === who) ? runs[0].runId : undefined
    const { posted, reply } = await postForReply(API, { do: 'open', with: who, ...(runId ? { runId } : {}) })
    if (!here.current) return
    setBusy(false)
    const id = (reply as { thread?: Partial<Thread> } | null)?.thread?.id
    if (posted === 'saved' && typeof id === 'string') onOpen(id)
    else setResult({ posted: posted === 'saved' ? 'maybe' : posted, reason: errorOf(reply) })
  }

  return (
    <>
      <form className="talk-new" onSubmit={open}>
        <label className="order-field">
          <span className="shell-label">Talk to</span>
          <select value={who} onChange={(e) => { setPicked(e.target.value); setResult(null) }} data-testid="talk-to">
            <option value="">Pick a person</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.title && p.title !== p.name ? `${p.name} · ${p.title}` : p.name}</option>)}
            {without.map((p) => <option key={p.key} value={p.key} disabled>{p.name} (no employee id)</option>)}
          </select>
        </label>
        <button type="submit" className="order-send" disabled={!who} aria-disabled={busy} data-testid="talk-open">{busy ? 'Opening' : 'Open conversation'}</button>
      </form>
      {result ? <p className="drw-note" role="status" data-testid="talk-open-state"><NotSaved posted={result.posted} kind="conversation" runId="" reason={result.reason} /></p> : null}
      {without.length ? (
        <p className="drw-note" data-testid="talk-without">
          {without.length === 1 ? `${without[0].name} cannot be picked.` : `${without.length} people here cannot be picked.`} A conversation is kept under a person’s employee id, and {without.length === 1 ? 'this person has none' : 'these people have none'} yet.
        </p>
      ) : null}
      {list.length ? (
        <ul className="talk-list" aria-label="Your conversations" data-testid="talk-list">
          {list.map((t) => {
            const name = nameOf(t.with) ?? t.with
            return (
              <li key={t.id}>
                <button type="button" className="talk-row" onClick={() => onOpen(t.id)} data-testid="talk-row" data-thread={t.id}>
                  <span className="talk-row-name">{name}</span>
                  <span className={`talk-state ${t.state === 'open' ? 'is-open' : ''}`}>{t.state === 'open' ? 'Open' : 'Closed'}</span>
                  {t.title && t.title !== `Conversation with ${name}` ? <span className="talk-row-title">{t.title}</span> : null}
                  <span className="talk-row-meta">{t.lastSeq ? `Last said ${when(t.lastAt) ?? 'at a time that is not on record'}` : 'Nothing said yet'}</span>
                  {waiting.includes(t.id) ? <span className="talk-row-meta">What you typed here is still kept.</span> : null}
                </button>
              </li>
            )
          })}
        </ul>
      ) : <p className="drw-note">No conversations yet. Pick a person to begin one.</p>}
    </>
  )
}

// ---------------------------------------------------------------- one conversation

interface Got { thread: Thread; turns: Turn[]; torn: number }

/**
 * One conversation, whole. Read again when the feed tells of something that is not on the screen,
 * or `again` is called. A read that fails leaves what is there, says why, and is tried again by
 * itself. This lives and dies with one id (the key on <One>), so an answer that comes late has
 * nothing else to land in.
 */
function useThread(id: string, line: ThreadLine | undefined) {
  const [got, setGot] = useState<Got | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const s = useRef({ got: null as Got | null, asked: 0, shown: 0, flying: '', unlisted: false, failedAt: 0, gone: false, timer: undefined as ReturnType<typeof setTimeout> | undefined })

  const ask = useCallback(async () => {
    const c = s.current, n = ++c.asked
    try {
      const r = await fetch(`${API}?thread=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15000) })
      const body = await r.json().catch(() => null) as Partial<Got> | null
      if (!r.ok || !body?.thread || !Array.isArray(body.turns)) throw new Error(errorOf(body) ?? '')
      if (c.gone || n < c.shown) return   // a newer one is on the screen already
      c.shown = n; c.failedAt = 0
      clearTimeout(c.timer)
      c.got = { thread: body.thread, turns: [...body.turns].sort((a, b) => a.seq - b.seq), torn: Number(body.torn) || 0 }
      setGot(c.got); setFailed(null)
    } catch (e) {
      if (c.gone || n < c.shown) return
      c.failedAt = Date.now()
      setFailed(e instanceof Error && e.name === 'Error' ? e.message : '')
      clearTimeout(c.timer)
      c.timer = setTimeout(ask, AGAIN_MS)
    } finally {
      if (n === c.asked) c.flying = ''
    }
  }, [id])
  useEffect(() => { const c = s.current; c.gone = false; return () => { c.gone = true; c.flying = ''; clearTimeout(c.timer) } }, [])

  // `line` is a new object with every frame. Compared with what is on the screen, not with the
  // line before it: closed and opened again between two frames looks like no change at all.
  useEffect(() => {
    const c = s.current
    const want = line ? `${line.lastSeq}:${line.state}` : 'not in the feed'
    const have = c.got && `${c.got.turns.at(-1)?.seq ?? 0}:${c.got.thread.state}`
    if (want === have || want === c.flying || c.failedAt) return   // after a failure the timer asks
    if (!line && c.got && c.unlisted) return
    c.unlisted = !line
    c.flying = want
    ask()
  }, [line, ask])
  return { got, failed, again: ask }
}

function One({ id, line, nameOf, onBack }: { id: string; line: ThreadLine | undefined; nameOf: NameOf; onBack: () => void }) {
  const { snap } = useShell()
  const { got, failed, again } = useThread(id, line)
  const [mine, setMine] = useState<Turn[]>([])   // kept by the server, and not read back yet
  const turns = useMemo(() => {
    const read = got?.turns ?? []
    const extra = mine.filter((m) => !read.some((t) => t.seq === m.seq))
    return extra.length ? [...read, ...extra].sort((a, b) => a.seq - b.seq) : read
  }, [got, mine])
  const about = got?.thread ?? line
  const withId = about?.with ?? null
  const name = withId ? nameOf(withId) ?? withId : 'this person'
  const closed = about?.state === 'closed'

  // A try that had no clear answer and is there to read was saved. It ends by itself.
  const tries = useTries(id)
  useEffect(() => {
    for (const t of tries) if (turns.some((x) => x.clientId === t.clientId && x.by?.person === 'rafiul')) endTry(id, t.clientId)
  }, [id, tries, turns])

  const [moving, setMoving] = useState(false)
  const [moved, setMoved] = useState<Result | null>(null)
  const move = async () => {
    if (moving) return
    setMoving(true); setMoved(null)
    const { posted, reply } = await postForReply(API, { do: closed ? 'reopen' : 'close', thread: id })
    setMoving(false); setMoved({ posted, reason: errorOf(reply) })
    if (posted !== 'refused') again()
  }

  const hisIsLast = turns.at(-1)?.by?.person === 'rafiul'

  return (
    <section className="talk-one" aria-label={`Conversation with ${name}`} data-testid="talk-one" data-thread={id}>
      <div className="talk-bar">
        <button type="button" className="btn talk-btn" onClick={onBack} data-testid="talk-back"><ArrowLeft size={16} aria-hidden="true" />All conversations</button>
        {about ? <button type="button" className="btn talk-btn" onClick={move} aria-disabled={moving} data-testid="talk-move">{closed ? (moving ? 'Opening' : 'Open again') : moving ? 'Closing' : 'Close conversation'}</button> : null}
      </div>
      <div className="talk-title">
        <h3 data-testid="talk-name">{name}</h3>
        {about?.title && about.title !== `Conversation with ${name}` ? <p className="drw-note">{about.title}</p> : null}
      </div>
      {moved && moved.posted !== 'saved' ? <p className="drw-note" role="status" data-testid="talk-move-state"><NotSaved posted={moved.posted} kind="conversation" runId="" reason={moved.reason} /></p> : null}
      {failed !== null ? (
        <p className="talk-warn" role="status" data-testid="talk-failed">
          {got ? 'This conversation could not be read again, so what you see may be old.' : 'This conversation could not be read.'} {failed ? `${failed} ` : ''}This page tries again by itself.
        </p>
      ) : null}
      {got?.torn ? <p className="talk-warn" data-testid="talk-torn">{got.torn === 1 ? 'One turn was only half written and cannot be shown.' : `${got.torn} turns were only half written and cannot be shown.`}</p> : null}
      {got ? <Said turns={turns} nameOf={nameOf} runs={snap.runs} /> : failed === null ? <p className="drw-note">Reading the conversation.</p> : null}
      {closed
        ? <Closed id={id} />
        : (
          <>
            {got ? <p className="talk-there" role="status" data-testid="talk-there">{whoIsThere(hisIsLast)}</p> : null}
            {about ? <Write id={id} name={name} onSaved={(t) => setMine((all) => [...all, t])} /> : null}
          </>
        )}
    </section>
  )
}

function Closed({ id }: { id: string }) {
  const { text } = useKeptWords(CONVERSATION, id)
  return (
    <p className="talk-there" data-testid="talk-closed">
      This conversation is closed. Open it again to write.{text.trim() ? ' What you had typed is kept, and is there when you do.' : ''}
    </p>
  )
}

// ---------------------------------------------------------------- what was said

const NEAR = 24   // so close to the end counts as at the end

function Said({ turns, nameOf, runs }: { turns: Turn[]; nameOf: NameOf; runs: Run[] }) {
  const box = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const [up, setUp] = useState(false)
  const toEnd = () => { if (box.current) box.current.scrollTop = box.current.scrollHeight }
  const last = turns.at(-1)?.seq
  // At the end he stays at the end. Further up, nothing moves under what he reads.
  useLayoutEffect(() => { if (atEnd.current) toEnd() }, [last, turns.length])
  useEffect(() => {
    if (!box.current) return
    const o = new ResizeObserver(() => { if (atEnd.current) toEnd() })
    o.observe(box.current)
    return () => o.disconnect()
  }, [])
  const onScroll = () => {
    const b = box.current
    if (!b) return
    atEnd.current = b.scrollHeight - b.scrollTop - b.clientHeight <= NEAR
    setUp(!atEnd.current)
  }
  if (!turns.length) return <p className="drw-note" data-testid="talk-empty">Nothing has been said here yet.</p>
  return (
    <div className="talk-said">
      <div ref={box} className="talk-turns" role="log" aria-label="What was said" tabIndex={0} onScroll={onScroll} data-testid="talk-turns">
        {turns.map((t, i) => {
          const { who, his, note } = spokenBy(t, nameOf, runs)
          return <Line key={`${t.seq}:${i}`} who={who} his={his} note={note} at={t.at} text={t.text} />
        })}
      </div>
      {up ? <button type="button" className="btn talk-btn talk-newest" onClick={toEnd} data-testid="talk-newest">Go to the newest</button> : null}
    </div>
  )
}

const Line = memo(function Line({ who, his, note, at, text }: { who: string; his: boolean; note: string | null; at: string; text: string }) {
  return (
    <article className={`talk-turn ${his ? 'is-his' : ''}`} data-testid="talk-turn">
      <header>
        <strong>{who}</strong>
        {when(at) ? <time dateTime={at}>{when(at)}</time> : null}
        {note ? <span>{note}</span> : null}
      </header>
      <p>{typeof text === 'string' ? text : ''}</p>
    </article>
  )
})

// ---------------------------------------------------------------- writing

function Write({ id, name, onSaved }: { id: string; name: string; onSaved: (t: Turn) => void }) {
  const { text, setText } = useKeptWords(CONVERSATION, id)
  const tries = useTries(id)
  const sending = useWordsGoing(CONVERSATION, id)
  const unclear = tries.find((t) => t.text === text.trim())?.unclear
  const [result, setResult] = useState<Result | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const words = text.trim()
    if (!words || sending) return
    setResult(null)
    wordsGoing(CONVERSATION, id, true)
    const before = keptTries(id).find((t) => t.text === words)?.unclear
    const clientId = startTry(id, words, newId)
    const { posted, reply } = await postForReply(API, { do: 'say', thread: id, text: words, clientId })
    if (posted === 'saved') {
      const turn = (reply as { turn?: Turn } | null)?.turn
      if (turn && Number.isSafeInteger(turn.seq)) onSaved(turn)
      // The button he pressed is switched off when the box is empty, and would lose the focus.
      if (field.current?.form?.contains(document.activeElement)) field.current.focus()
      endTry(id, clientId)
    } else {
      // Refused: this try did not go. One before it may have, and that stays as it was.
      markTry(id, clientId, posted === 'refused' ? before : posted)
    }
    setResult({ posted, reason: errorOf(reply) })
    wordsGoing(CONVERSATION, id, false)
  }

  return (
    <form className="talk-write" onSubmit={send}>
      <label className="order-field order-text">
        <span className="shell-label">Write to {name}</span>
        <textarea ref={field} value={text} rows={3} onChange={(e) => { setText(e.target.value); setResult(null) }} data-testid="talk-text" />
      </label>
      <div className="order-actions">
        <span className="order-state" role="status" data-testid="talk-state">
          {sending ? null : unclear ? (
            <>
              {result?.posted === 'refused' ? `The last try was not saved. ${result.reason ? `${result.reason} ` : ''}The try before it had no clear answer. ` : null}
              <NotSaved posted={unclear} kind="turn" runId="" />
            </>
          ) : result?.posted === 'refused' ? <NotSaved posted="refused" kind="turn" runId="" reason={result.reason} /> : null}
        </span>
        <button className="order-send" type="submit" disabled={!text.trim()} aria-disabled={sending} data-testid="talk-send">
          <Send size={14} strokeWidth={1.5} aria-hidden="true" />{sending ? 'Sending' : 'Send'}
        </button>
      </div>
      <p className="drw-note" data-testid="talk-approvals">A yes written here approves nothing. Approvals are given in the Approvals tab.</p>
    </form>
  )
}
