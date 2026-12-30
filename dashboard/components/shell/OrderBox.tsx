'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Send } from 'lucide-react'
import { rankOf } from '@/lib/format'
import { useShell } from './ShellContext'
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
  const [to, setTo] = useState(forTo ?? search.get('to') ?? '')
  const [kind, setKind] = useState<'order' | 'question'>(search.get('kind') === 'question' ? 'question' : 'order')
  const [text, setText] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')

  // Default to the top of the chain; follow the picker when the run changes.
  useEffect(() => {
    if (!people.some((a) => a.id === to)) setTo(people[0]?.id ?? '')
  }, [people, to])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const question = text.trim()
    if (!run || !to || !question) return
    setState('sending')
    try {
      const r = await fetch('/api/msg', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: run.runId, to, question, kind }),
      })
      if (!r.ok) throw new Error(String(r.status))
      setText('')
      setState('sent')
    } catch {
      setState('failed')
    }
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
          onChange={(e) => { setText(e.target.value); if (state !== 'sending') setState('idle') }}
          rows={3}
          placeholder={who ? `${kind === 'order' ? 'Tell' : 'Ask'} ${who.name}…` : ''}
          data-testid="order-text"
        />
      </label>
      <div className="order-actions">
        <span className="order-state" role="status">
          {state === 'sent' ? `Sent to ${who?.name ?? to}. They see it the next time they check their messages.` : state === 'failed' ? 'Not sent. Something went wrong on this machine; try again.' : ''}
        </span>
        <button className="order-send" type="submit" disabled={!text.trim() || state === 'sending'}>
          <Send size={14} strokeWidth={1.5} aria-hidden="true" />
          {state === 'sending' ? 'Sending' : kind === 'order' ? 'Send order' : 'Send question'}
        </button>
      </div>
    </form>
  )
}
