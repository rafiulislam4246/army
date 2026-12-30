'use client'

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import AgentDetail, { TABS, type Tab } from '@/components/agent/AgentDetail'
import type { Run } from '@/lib/types'
import { useNow } from '@/lib/useSnapshot'

// ?agent=<id> opens the agent detail panel over any section, for the run in front.
// It is written with the History API so it is instant, and back closes it.
export function useAgentParam(): { openId: string | null; open: (id: string) => void; close: () => void } {
  const search = useSearchParams()
  const openId = search.get('agent')
  const write = useCallback((id: string | null) => {
    const q = new URLSearchParams(window.location.search)
    if (id) q.set('agent', id)
    else { q.delete('agent'); q.delete('tab') }
    const s = q.toString()
    window.history.pushState(null, '', `${window.location.pathname}${s ? `?${s}` : ''}`)
  }, [])
  return { openId, open: (id) => write(id), close: () => write(null) }
}

export function AgentPanel({ run, openId, onClose }: { run: Run | null; openId: string | null; onClose: () => void }) {
  const now = useNow()
  const search = useSearchParams()
  const tabParam = search.get('tab')
  const tab: Tab = tabParam && (TABS as readonly string[]).includes(tabParam) ? (tabParam as Tab) : 'Overview'
  const agent = run && openId ? run.agents.find((a) => a.id === openId) ?? null : null
  return (
    <AnimatePresence>
      {run && agent ? <AgentDetail key={`${run.runId}:${agent.id}`} run={run} agent={agent} now={now} initialTab={tab} onClose={onClose} /> : null}
    </AnimatePresence>
  )
}
