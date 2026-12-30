'use client'

import type { ReactNode } from 'react'
import Empty from '@/components/shell/Empty'
import type { FlagsView } from './shape'

// The supervisor's daily digest, docs/proposals/digest-<day>.md, printed as written.
// Only the three constructs it uses are rendered: "## " headings, "- " items, lines.

function render(md: string): ReactNode[] {
  const out: ReactNode[] = []
  let items: string[] = []
  const flush = () => {
    if (items.length) out.push(<ul key={`u${out.length}`}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>)
    items = []
  }
  for (const line of md.split('\n')) {
    if (line.startsWith('# ')) continue
    if (line.startsWith('## ')) { flush(); out.push(<h3 key={`h${out.length}`}>{line.slice(3)}</h3>); continue }
    if (line.startsWith('- ')) { items.push(line.slice(2)); continue }
    flush()
    if (line.trim()) out.push(<p key={`p${out.length}`}>{line}</p>)
  }
  flush()
  return out
}

export default function Digest({ digest, today }: { digest: FlagsView['digest']; today: string }) {
  return (
    <section className="ob-card" aria-labelledby="flags-digest">
      <div className="ob-card-head">
        <h2 className="ob-h2" id="flags-digest">Today&apos;s digest</h2>
        <p className="ob-note ob-mono">{digest ? digest.file : `docs/proposals/digest-${today}.md`}</p>
      </div>
      {!digest || !digest.text ? (
        <Empty title="No digest yet">The supervisor writes one page a day on its first scan. None exists in docs/proposals/.</Empty>
      ) : (
        <>
          {!digest.today ? <p className="ob-lede">No digest for {today} yet. This is the newest one, from {digest.day}.</p> : null}
          <div className="ob-md" data-testid="flags-digest">{render(digest.text)}</div>
        </>
      )}
    </section>
  )
}
