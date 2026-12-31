'use client'

import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { nxReveal } from '@/components/motion'
import NotSaved from '@/components/NotSaved'
import { postWrite, type Posted } from '@/lib/postWrite'
import type { Run } from '@/lib/types'
import { since } from '@/lib/format'


export default function Dispatch({
  run,
  now,
  onOrder,
}: {
  run: Run | null
  now: number
  onOrder: () => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState<{ id: string; posted: Posted } | null>(null)
  const open = (run?.approvals ?? []).filter((a) => a.state === 'open')

  const answer = async (id: string, value: string) => {
    if (!run) return
    setBusy(id)
    setFailed(null)
    const posted = await postWrite('/api/answer', { runId: run.runId, id, answer: value })
    setFailed(posted === 'saved' ? null : { id, posted })
    setBusy(null)
  }

  return (
    <section className="panel panel-dispatch">
      <div className="panel-head">
        <h2>Waiting on you</h2>
        <div className="panel-head-actions">
          <span className="panel-note mono">{open.length}</span>
          <button className="btn btn-small" type="button" onClick={onOrder} disabled={!run}>
            Give an order
          </button>
        </div>
      </div>

      <div className="dispatch">
        <AnimatePresence initial={false}>
          {open.map((item) => (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={nxReveal}
              className={`dispatch-item ${item.risky ? 'is-risky' : ''}`}
            >
              <div className="dispatch-top">
                <span className={`lamp ${item.risky ? 'lamp-waiting' : 'lamp-idle'}`} aria-hidden="true" />
                <span>{item.agent || 'commander'}</span>
                <span>·</span>
                <span>{since(item.at, now)}</span>
                {item.risky ? <span className="dispatch-tag">approval</span> : null}
              </div>

              <div className="dispatch-q">{item.question}</div>
              {item.detail ? <div className="dispatch-detail">{item.detail}</div> : null}

              <div className="dispatch-actions">
                {item.options.map((option, i) => (
                  <button
                    key={option}
                    type="button"
                    className={`btn btn-small ${i === 0 ? 'btn-primary' : ''}`}
                    disabled={busy === item.id}
                    onClick={() => answer(item.id, option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
              {run && failed?.id === item.id ? <div className="ask-failed" role="alert"><NotSaved posted={failed.posted} kind="answer" runId={run.runId} /></div> : null}
            </motion.div>
          ))}
        </AnimatePresence>

        {open.length === 0 ? (
          <div className="empty">Nothing is held up on you</div>
        ) : null}
      </div>
    </section>
  )
}
