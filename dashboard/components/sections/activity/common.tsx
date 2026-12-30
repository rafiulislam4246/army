'use client'

import Empty from '@/components/shell/Empty'
import './observe.css'

// Shared by the five OBSERVE sections: one time format, one state mark (a dot and a
// word, never the dot alone), and the empty state for "no run to show".

export type Tone = 'ok' | 'warn' | 'fail' | 'info' | 'brand'

export function StateMark({ tone, word, testId }: { tone: Tone; word: string; testId?: string }) {
  return (
    <span className={`ob-state is-${tone}`} data-testid={testId}>
      <span className="ob-dot" aria-hidden="true" />
      {word}
    </span>
  )
}

const FMT = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

/** "29 Dec, 02:59:01" in this machine's time zone, or a dash for a missing or bad stamp. */
export function stamp(at: string | null | undefined): string {
  if (!at) return '—'
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? '—' : FMT.format(d)
}

export function NoRun({ connected }: { connected: boolean }) {
  return (
    <Empty title={connected ? 'No run on this machine' : 'Reading the runs'}>
      {connected
        ? 'No project has been started on this machine yet. It shows up here as soon as one starts.'
        : 'The live feed has not answered yet. This section fills in as soon as it does.'}
    </Empty>
  )
}

export function Loading({ what }: { what: string }) {
  return <p className="ob-note" role="status">Reading {what}.</p>
}

export function Failed({ what, from }: { what: string; from: string }) {
  return (
    <div className="v-alert" role="alert">
      <strong>Could not read {what}.</strong> The request to <span className="ob-mono">{from}</span> failed, so nothing is shown rather than an empty list. It retries every 15 seconds.
    </div>
  )
}
