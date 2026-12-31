'use client'

import { useState } from 'react'
import { postForReply, type Posted } from '@/lib/postWrite'

// "Ask for a report" (plan.md T4.4) rides the existing msg route: it is a
// question from Rafiul, and the agent answers it with `reply` like any other.
export const REPORT_REQUEST =
  'Send me a report now: what you finished, the command that proves it, and what is still open.'

export function useAskReport(runId: string, agentId: string) {
  const [state, setState] = useState<'idle' | 'sending' | Posted>('idle')
  const [at, setAt] = useState<string | null>(null)

  const ask = async () => {
    setState('sending')
    const { posted, reply } = await postForReply('/api/msg', { runId, to: agentId, question: REPORT_REQUEST, kind: 'question' })
    if (posted === 'saved') setAt((reply as { at?: string } | null)?.at ?? new Date().toISOString())
    setState(posted)
  }

  return { ask, state, at }
}
