'use client'

import { useId, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Send } from 'lucide-react'
import { rankOf } from '@/lib/format'
import NotSaved from '@/components/NotSaved'
import { postWrite, type Posted } from '@/lib/postWrite'
import { markWords, sentWords, useKeptWords, useLastPerson, useWaitingWords, useWordsGoing, wordsGoing } from './keptWords'
import { useShell } from './ShellContext'
import { runEnded } from '@/lib/reports'
import './front.css'
import type { Run } from '@/lib/types'

// Dispatch: give an order or ask a question of anyone on the run in the picker.
// Approvals are answered in the chamber, never here, so there is one place for them.
// Typed only: voice is deferred (BRIEF "M8 VOICE IS DEFERRED"). Posts to /api/msg, which the CLI's `inbox` reads.
// `run` overrides the picker: the office drawer passes the run its project filter names.
// `to` starts the box on one person: the agent panel passes the agent it is open on (r3-plain).
export default function OrderBox({ run: forRun, to: forTo, compact }: { run?: Run | null; to?: string; compact?: boolean } = {}) {
  const uid = useId()
  const shell = useShell()
  const run = forRun === undefined ? shell.run : forRun
  const people = useMemo(() => (run ? [...run.agents].sort((a, b) => rankOf(a) - rankOf(b)) : []), [run])
  const search = useSearchParams()
  // ?to=<agentId>&kind=question arrives from the roster's Ask button.
  // His own pick first, then the address, then who he was writing to here before, then the top of the chain.
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [last, setLast] = useLastPerson(run?.runId ?? '')
  const wanted = forTo ?? picks[run?.runId ?? ''] ?? search.get('to') ?? last ?? ''
  const to = !people.length || people.some((a) => a.id === wanted) ? wanted : people[0].id
  const setTo = (id: string) => { if (run) { setPicks((all) => ({ ...all, [run.runId]: id })); setLast(id) } }
  // What he types is kept under this person on this project, and under nobody else (keptWords.ts).
  const { text, kind, unclear, setText, setKind } = useKeptWords(run?.runId ?? '', to, search.get('kind') === 'question' ? 'question' : 'order')
  const waiting = useWaitingWords(run?.runId ?? '', people.map((a) => a.id)).filter((id) => id !== to)
  const sending = useWordsGoing(run?.runId ?? '', to)
  // What came of the last send on each run, and who it went to. It belongs to the run it was
  // sent on, so it shows only while that run is in front. That words may have been sent is kept
  // with the words instead (`unclear`), so it outlives this box.
  const [results, setResults] = useState<Record<string, { posted: Posted; to: string; name: string }>>({})
  const result = run ? results[run.runId] : undefined
  const forget = (runId: string) => setResults(({ [runId]: _gone, ...others }) => others)

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const question = text.trim()
    if (!run || !to || !question || sending) return
    const name = people.find((a) => a.id === to)?.name ?? to
    forget(run.runId)
    wordsGoing(run.runId, to, true)
    // From here until an answer says otherwise they may have gone, also when the page is loaded again now.
    markWords(run.runId, to, question, 'unknown')
    const posted = await postWrite('/api/msg', { runId: run.runId, to, question, kind })
    // What he typed stays in the box until it is saved, and so does anything he typed since.
    if (posted === 'saved') sentWords(run.runId, to, question)
    // Refused: this try did not go. A try before it may have, and that stays as it was.
    else markWords(run.runId, to, question, posted === 'refused' ? unclear : posted)
    setResults((all) => ({ ...all, [run.runId]: { posted, to, name } }))
    wordsGoing(run.runId, to, false)
  }

  if (!run) return <p className="order-empty">No run on this machine to give an order to.</p>

  const who = people.find((a) => a.id === to)
  return (
    <form className="order" onSubmit={send} aria-labelledby={`${uid}-title`}>
      {compact ? <h2 id={`${uid}-title`} className="sr-only">Ask or tell {who?.name ?? 'them'}</h2> : (
        <div className="order-head">
          <h2 id={`${uid}-title`} className="order-title">Give an order or ask a question</h2>
          <span className="order-run mono">{run.project || run.runId}</span>
        </div>
      )}
      <div className="order-row">
        {compact ? null : <label className="order-field">
          <span className="shell-label">To</span>
          <select value={to} onChange={(e) => setTo(e.target.value)} data-testid="order-to">
            {people.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.title || a.role}</option>)}
          </select>
        </label>}
        <div className="order-kind" role="radiogroup" aria-label="Kind">
          {(['order', 'question'] as const).map((k) => (
            <label key={k} className={`order-kind-item ${kind === k ? 'is-on' : ''}`}>
              <input type="radio" name={`${uid}-kind`} value={k} checked={kind === k} onChange={() => setKind(k)} />
              {k === 'order' ? 'Order' : 'Question'}
            </label>
          ))}
        </div>
      </div>
      <label className="order-field order-text">
        <span className="shell-label">{kind === 'order' ? 'What should they do' : 'What do you want to know'}</span>
        <textarea
          value={text}
          onChange={(e) => { setText(e.target.value); if (!forTo) setLast(to); forget(run.runId) }}
          rows={3}
          placeholder={who ? `${kind === 'order' ? 'Tell' : 'Ask'} ${who.name}…` : ''}
          data-testid="order-text"
        />
      </label>
      {compact || runEnded(run) ? (
        <p className="front-on" data-testid="order-on">
          {compact ? <>This goes to {who?.name ?? 'them'} on <strong>{run.project || run.runId}</strong>. </> : null}
          {runEnded(run) ? 'This project has ended, so there may be nobody left to read it.' : null}
        </p>
      ) : null}
      {!compact && waiting.length ? (
        <p className="front-on" data-testid="order-waiting">
          Still kept under their name: what you wrote to {waiting.map((id) => people.find((a) => a.id === id)?.name ?? id).join(', ')}.
        </p>
      ) : null}
      <div className="order-actions">
        <span className="order-state" role="status">
          {result?.posted === 'saved' ? `Sent to ${result.name}. They see it the next time they check their messages. ` : null}
          {unclear && !sending ? (
            <>
              {result?.posted === 'refused' && result.to === to ? 'The last try was not saved. The try before it had no clear answer. ' : null}
              <NotSaved posted={unclear} kind="message" runId={run.runId} />
            </>
          ) : result?.posted === 'refused' || (result && result.to === to) ? <NotSaved posted={result.posted} kind="message" runId={run.runId} /> : null}
        </span>
        <button className="order-send" type="submit" disabled={!text.trim() || sending}>
          <Send size={14} strokeWidth={1.5} aria-hidden="true" />
          {sending ? 'Sending' : kind === 'order' ? 'Send order' : 'Send question'}
        </button>
      </div>
    </form>
  )
}
