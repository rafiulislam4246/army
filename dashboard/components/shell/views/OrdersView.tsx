'use client'

import OrderBox from '../OrderBox'
import { stampOf } from '@/lib/format'
import { useShell } from '../ShellContext'

// Orders: give one, and read what came back. Messages are the run's messages.json.
export default function OrdersView() {
  const { run } = useShell()
  const msgs = [...(run?.messages ?? [])].sort((a, b) => String(b.at).localeCompare(String(a.at)))
  const name = (id: string) => run?.agents.find((a) => a.id === id)?.name ?? id
  return (
    <div className="v-two">
      <OrderBox />
      <section className="v-card" aria-labelledby="orders-sent">
        <div className="v-card-head">
          <h2 className="v-h2" id="orders-sent">Sent</h2>
          <span className="v-muted mono">{msgs.length} on this run · {msgs.filter((m) => m.state === 'open').length} not answered</span>
        </div>
        {msgs.length === 0 ? <p className="v-muted">Nothing sent on this run yet.</p> : (
          <ol className="or-list">
            {msgs.map((m) => (
              <li key={m.id} className="or-item">
                <p className="or-meta mono">
                  {m.kind === 'order' ? 'Order' : 'Question'} to {name(m.to)} · {stampOf(m.at)} ·{' '}
                  <span className={m.state === 'open' ? 'v-warn' : 'v-ok'}>{m.state === 'open' ? 'not answered yet' : 'answered'}</span>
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
