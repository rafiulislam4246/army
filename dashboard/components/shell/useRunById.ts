'use client'

import { useEffect, useRef } from 'react'
import type { Run } from '@/lib/types'

/**
 * The run an address or a filter names. When a snapshot comes without it (its file was being
 * written, say) the last copy stays, so nothing he is typing is dropped or sent to another run.
 */
export function useRunById(runs: Run[], id: string | null | undefined): Run | null {
  const last = useRef<Run | null>(null)
  const run = id ? runs.find((r) => r.runId === id) ?? (last.current?.runId === id ? last.current : null) : null
  useEffect(() => { last.current = run }, [run])
  return run
}
