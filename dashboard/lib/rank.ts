// Rank sets the build and the scale of a unit (components/Unit.tsx). These lived in
// lib/wall.ts with the radial wall; the wall was removed in run 3, the unit stayed.

import type { AgentRole } from './types'

export const UNIT_HEIGHT: Record<AgentRole, number> = {
  commander: 68,
  manager: 56,
  'tech-head': 50,
  qa: 50,
  staff: 44,
}

export const RANK_PIPS: Record<AgentRole, number> = {
  commander: 4,
  manager: 3,
  'tech-head': 2,
  qa: 2,
  staff: 1,
}
