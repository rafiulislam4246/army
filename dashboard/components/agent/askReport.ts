'use client'

import { useState } from 'react'

// "Ask for a report" (plan.md T4.4) rides the existing msg route: it is a
// question from Rafiul, and the agent answers it with `reply` like any other.
export const REPORT_REQUEST =
  'Send me a report now: what you finished, the command that proves it, and what is still open.'

export function useAskReport(runId: string, agentId: string) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  const [at, setAt] = useState<string | null>(null)

  const ask = async () => {
    setState('sending')
    try {
      const r = await fetch('/api/msg', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId, to: agentId, question: REPORT_REQUEST, kind: 'question' }),
      })
      if (!r.ok) throw new Error(String(r.status))
      const item = (await r.json()) as { at?: string }
      setAt(item.at ?? new Date().toISOString())
      setState('sent')
    } catch {
      setState('failed')
    }
  }

  return { ask, state, at }
}
