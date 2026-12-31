'use client'

import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { nxReveal } from '@/components/motion'
import { X } from 'lucide-react'
import NotSaved from '@/components/NotSaved'
import { postWrite, type Posted } from '@/lib/postWrite'
import type { Agent, Run } from '@/lib/types'
import { since, stampOf, timeLeft } from '@/lib/format'
import { lastAndOpen } from '@/lib/reports'


export default function AgentDrawer({
  run,
  agent,
  now,
  autoFocus,
  onClose,
}: {
  run: Run
  agent: Agent
  now: number
  autoFocus: 'question' | 'order' | null
  onClose: () => void
}) {
  const [kind, setKind] = useState<'question' | 'order'>(autoFocus === 'order' ? 'order' : 'question')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<Posted>('saved')
  const boxRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    setKind(autoFocus === 'order' ? 'order' : 'question')
    if (autoFocus) boxRef.current?.focus()
  }, [autoFocus, agent.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const question = text.trim()
    if (!question) return
    setBusy(true)
    setFailed('saved')
    const posted = await postWrite('/api/msg', { runId: run.runId, to: agent.id, question, kind })
    setFailed(posted)
    if (posted === 'saved') setText('')   // what he typed stays in the box until it is saved
    setBusy(false)
  }

  const boss = agent.reportsTo ? run.agents.find((a) => a.id === agent.reportsTo) : undefined
  const thread = run.messages.filter((m) => m.to === agent.id).slice(-12).reverse()
  const reports = lastAndOpen(agent, 5).reverse()
  const left = timeLeft(agent.etaAt, now)

  return (
    <motion.aside
      className="drawer"
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={nxReveal}
      aria-label={`${agent.name} detail`}
    >
      <div className="drawer-head">
        <div>
          <div className="drawer-name">{agent.name}</div>
          <div className="drawer-title mono muted">{agent.title || agent.role}</div>
        </div>
        <button className="icon-btn" type="button" onClick={onClose} aria-label="Close">
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>

      <div className="drawer-body">
        <div className="dl">
          <Row k="Role" v={agent.role} />
          <Row k="Reports to" v={boss ? boss.name : 'Rafiul'} />
          {/* A fact about the agent, not a status: no colour, no badge. A
              record written before the field existed gets a dash, because the
              dashboard reports what is on disk. */}
          <Row k="Model" v={agent.model ?? '—'} mono />
          <Row k="State" v={agent.state} />
          <Row k="Doing now" v={agent.task || 'Waiting for an assignment'} />
          <Row k="Started" v={stampOf(agent.startedAt)} />
          <Row k="Time left" v={left.text} />
          <Row k="Last report" v={since(agent.lastBeat, now)} />
          <Row k="Tasks done" v={`${agent.counts?.done ?? 0} done, ${agent.counts?.failed ?? 0} failed`} />
        </div>

        {agent.skills.length > 0 || agent.tools.length > 0 ? (
          <div>
            <div className="sub-head">Skills and tools</div>
            <div className="chiplist">
              {agent.skills.map((s) => <span className="chip" key={`s-${s}`}>{s}</span>)}
              {agent.tools.map((t) => <span className="chip" key={`t-${t}`}>{t}</span>)}
            </div>
          </div>
        ) : null}

        <div>
          <div className="sub-head">Reports</div>
          {reports.length === 0 ? (
            <div className="empty">Nothing reported yet</div>
          ) : (
            <div className="thread">
              {reports.map((r) => (
                <div className="report-item" key={`${r.at}-${r.summary.slice(0, 12)}`}>
                  <div className="report-sum">{r.summary || 'No summary given'}</div>
                  <div className={`report-meta is-${r.verdict}`}>
                    {stampOf(r.at)} · to {r.to || 'commander'} · {r.verdict || 'submitted'}
                    {r.reason ? ` · ${r.reason}` : ''}
                  </div>
                  {r.evidence ? <div className="report-meta">{r.evidence}</div> : null}
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="sub-head">Your questions and orders</div>
          {thread.length === 0 ? (
            <div className="empty">You have not asked this one anything</div>
          ) : (
            <div className="thread">
              {thread.map((m) => (
                <div className={`thread-item ${m.kind === 'order' ? 'is-order' : ''}`} key={m.id}>
                  <div className="thread-kind">{m.kind} · {stampOf(m.at)}</div>
                  <div className="thread-q">{m.question}</div>
                  {m.state === 'answered'
                    ? <div className="thread-a">{m.answer}</div>
                    : <div className="thread-pending">waiting for an answer</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <form className="drawer-ask" onSubmit={send}>
        <div className="segmented" role="group" aria-label="Message kind">
          <button type="button" aria-pressed={kind === 'question'} onClick={() => setKind('question')}>
            Question
          </button>
          <button type="button" aria-pressed={kind === 'order'} onClick={() => setKind('order')}>
            Order
          </button>
        </div>

        <label className="field-label" htmlFor="askInput">
          {kind === 'order' ? `Tell ${agent.name} what to do` : `Ask ${agent.name} a question`}
        </label>
        <textarea
          id="askInput"
          ref={boxRef}
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={kind === 'order'
            ? 'Drop the Stripe work and finish the migration first'
            : 'Why is the migration task still open'}
        />
        <button className="btn btn-primary" type="submit" disabled={busy || !text.trim()}>
          Send
        </button>
        {failed !== 'saved' ? <div className="ask-failed" role="alert"><NotSaved posted={failed} kind="message" runId={run.runId} /></div> : null}
      </form>
    </motion.aside>
  )
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="dl-row">
      <span className="dl-key">{k}</span>
      <span className={`dl-val ${mono ? 'is-mono' : ''}`}>{v}</span>
    </div>
  )
}
