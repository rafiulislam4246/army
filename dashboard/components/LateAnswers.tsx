'use client'

import Link from 'next/link'
import { Clock3, Pause } from 'lucide-react'
import { answerHref, lateAnswers, type LateItem } from '@/lib/late'
import { useNow } from '@/lib/useSnapshot'
import type { Run } from '@/lib/types'
import './late.css'

/** As many as the CLI prints before it says how many more. */
const SHOWN = 5

/**
 * What Rafiul asked or ordered that has waited five minutes or more, the oldest first, over
 * every run: one left waiting on a project he is not looking at is the one he would miss.
 * It is in the page's own flow, so no control of the 3D room can lie over it. Nothing late
 * and nothing paused: it is not there at all.
 */
export default function LateAnswers({ runs }: { runs: Run[] }) {
  const now = useNow()
  const { late, paused } = lateAnswers(runs, now)
  if (!late.length && !paused.length) return null
  const rest = late.slice(SHOWN)
  return (
    <section className="late" data-testid="late-answers" data-late={late.length} aria-label="Your questions and orders without an answer">
      {late.length ? (
        <>
          <h2 className="late-h">
            <Clock3 size={16} aria-hidden="true" />
            {late.length === 1 ? 'Nobody has answered you yet' : `${late.length} of your messages have no answer yet`}
          </h2>
          <ol className="late-list" role="list">{late.slice(0, SHOWN).map((x) => <Item key={x.key} x={x} />)}</ol>
          {rest.length ? (
            <details className="late-more">
              <summary>Show {rest.length} more</summary>
              <ol className="late-list" role="list">{rest.map((x) => <Item key={x.key} x={x} />)}</ol>
            </details>
          ) : null}
        </>
      ) : null}
      {paused.map((p) => (
        <p key={p.runId} className="late-paused" data-paused-run={p.runId}>
          <Pause size={14} aria-hidden="true" />
          <span>
            <strong>{p.project}</strong> is paused. {p.open === 1 ? 'One message of yours waits' : `${p.open} messages of yours wait`} there until it goes on.{' '}
            <Link className="late-link" href={answerHref(p.runId, null)}>See {p.open === 1 ? 'it' : 'them'}</Link>
          </span>
        </p>
      ))}
    </section>
  )
}

function Item({ x }: { x: LateItem }) {
  return (
    <li className="late-item" data-late-item={x.messageId ?? ''}>
      <p className="late-who">
        <strong>{x.who}</strong> owes you an answer. {x.waited ? <>You have waited <strong className="late-time">{x.waited}</strong>.</> : 'When you sent it was not recorded.'}
      </p>
      <p className="late-q"><span className="late-kind">{x.kind === 'order' ? 'Your order:' : 'Your question:'}</span> {x.text || 'the words were not recorded'}</p>
      {x.instead ? <p className="late-note">{x.who} has finished, so {x.instead} can answer for them.</p> : null}
      <p className="late-foot">
        <span className="late-note">{x.project}</span>
        <Link className="late-link" href={answerHref(x.runId, x.messageId)}>Go to where the answer will appear</Link>
      </p>
    </li>
  )
}
