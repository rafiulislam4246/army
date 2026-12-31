'use client'

import { useEffect, useState } from 'react'
import OrderBox from '../OrderBox'
import { isOpenMessage, sentId } from '@/lib/late'
import { stampOf } from '@/lib/format'
import { useShell } from '../ShellContext'
import '@/components/late.css'

// Orders: give one, and read what came back. Messages are the run's messages.json.
export default function OrdersView() {
  const { run } = useShell()
  const msgs = [...(run?.messages ?? [])].sort((a, b) => String(b.at).localeCompare(String(a.at)))
  const name = (id: string) => run?.agents.find((a) => a.id === id)?.name || id || 'nobody by name'
  // A link to one message (#sent-<id>, from the CEO room). The list arrives after the page, so
  // the browser cannot go to it by itself: go once, when the message is there.
  const [aim, setAim] = useState<string | null>(null)
  useEffect(() => { setAim(decodeURIComponent(window.location.hash.slice(1)) || null) }, [])
  const here = !!aim && msgs.some((m) => sentId(m.id) === aim)
  useEffect(() => {
    if (!here || !aim) return
    const el = document.getElementById(aim)
    el?.focus({ preventScroll: true })
    el?.scrollIntoView({ block: 'center' })
  }, [here, aim])
  return (
    <div className="v-two">
      <OrderBox />
      <section className="v-card" aria-labelledby="orders-sent">
        <div className="v-card-head">
          <h2 className="v-h2" id="orders-sent">Sent</h2>
          <span className="v-muted mono">{msgs.length} on this run · {msgs.filter(isOpenMessage).length} not answered</span>
        </div>
        {msgs.length === 0 ? <p className="v-muted">Nothing sent on this run yet.</p> : (
          <ol className="or-list">
            {msgs.map((m) => (
              <li key={m.id ?? m.at} id={m.id ? sentId(m.id) : undefined} className="or-item" tabIndex={-1} aria-current={m.id && sentId(m.id) === aim ? 'true' : undefined}>
                <p className="or-meta mono">
                  {m.kind === 'order' ? 'Order' : 'Question'} to {name(m.to)} · {stampOf(m.at)} ·{' '}
                  <span className={isOpenMessage(m) ? 'v-warn' : 'v-ok'}>{isOpenMessage(m) ? 'not answered yet' : 'answered'}</span>
                </p>
                <p className="or-q">{m.question}</p>
                {m.answer ? <p className="or-a"><span className="v-muted">Reply · </span>{m.answer}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
