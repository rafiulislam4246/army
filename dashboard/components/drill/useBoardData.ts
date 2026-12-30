'use client'

import { useEffect, useMemo } from 'react'
import type { Company, Department } from '@/lib/types'
import { buildBoard } from '@/lib/board'
import { useShell } from '@/components/shell/ShellContext'

// What every drill-down page needs: the live snapshot, company.json, and the board
// model built from both, read from the shell's one feed. Nothing is invented: until
// the first frame arrives the page says it is loading, never "no projects".

/** One row of the designations index catalogue-check writes into company.json (#28). */
export interface DesignationEntry {
  slug: string
  name: string
  scale?: string
  /** roles/<slug>/ROLE.md exists */
  role: boolean
}
export type DepartmentIndexed = Department & { designations?: DesignationEntry[] }
export type CompanyIndexed = Omit<Company, 'departments'> & { departments: DepartmentIndexed[] }

export function useBoardData() {
  const { snap, connected, lastUpdate, company, companyState } = useShell()
  const model = useMemo(() => buildBoard(snap.runs, company as Company | null), [snap.runs, company])
  // A frame has arrived when lastUpdate moved off zero.
  const loaded = lastUpdate > 0 && companyState !== 'loading'
  return { snap, connected, company, companyState, model, loaded }
}

/** The shell's "Pause motion" choice, held for the tab across every view. */
export function useMotionPaused(): [boolean, () => void] {
  const { motionPaused, toggleMotion } = useShell()
  return [motionPaused, toggleMotion]
}

/**
 * Start a drill-down page at its top. Arriving from a long board scrolled far down,
 * the browser clamps the old offset onto the shorter page and lands mid-way, past
 * the back control and the heading.
 */
export function useStartAtTop(key: string) {
  // The section header is the page top at every width now (the sidebar is beside
  // the main area, or a sheet on a phone), so a drill page opens at the top.
  useEffect(() => { window.scrollTo(0, 0) }, [key])
}
