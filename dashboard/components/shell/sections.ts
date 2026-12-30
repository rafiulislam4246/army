import type { LucideIcon } from 'lucide-react'
import {
  Activity, Box, Building2, CircleDollarSign, FileCheck2, Flag, GitFork, Inbox, LayoutDashboard,
  ListChecks, Send, ShieldCheck, UserSquare2, UsersRound,
} from 'lucide-react'

// The sidebar, as BRIEF.md "THE SHELL" settles it: four groups, one URL per section.
// A badge is a real count computed from state, or it is absent.

export type SectionId =
  | 'overview' | 'chart' | 'office'
  | 'approvals' | 'orders' | 'capabilities'
  | 'activity' | 'reports' | 'costs' | 'flags'
  | 'departments' | 'roles' | 'runs' | 'staffing'

export type BadgeKind = 'approvals' | 'flags'

export interface Section {
  id: SectionId
  label: string
  href: string
  icon: LucideIcon
  /** What the main area shows, one line under the title. */
  blurb: string
  badge?: BadgeKind
  /** A fixed label beside the name. Not a count. */
  tag?: string
}

export const GROUPS: { label: string; sections: Section[] }[] = [
  {
    label: 'Command',
    sections: [
      { id: 'overview', label: 'Overview', href: '/overview', icon: LayoutDashboard, blurb: 'The project you picked, at a glance. Every number opens the page it comes from.' },
      { id: 'chart', label: 'Org chart', href: '/chart', icon: GitFork, blurb: 'Who reports to whom on this run, with Rafiul at the top.' },
      { id: 'office', label: 'Office', href: '/office', icon: Box, blurb: 'The same people at their desks, one floor per department.', tag: '3D' },
    ],
  },
  {
    label: 'Control',
    sections: [
      { id: 'approvals', label: 'Approvals', href: '/approvals', icon: ShieldCheck, blurb: 'Everything waiting for your answer, and the work that has been checked and accepted.', badge: 'approvals' },
      { id: 'orders', label: 'Orders', href: '/orders', icon: Send, blurb: 'Give an order or ask a question, and read the replies.' },
      { id: 'capabilities', label: 'Capabilities', href: '/capabilities', icon: ListChecks, blurb: 'What each person may do on their own, what needs your yes first, and what is never allowed.' },
    ],
  },
  {
    label: 'Observe',
    sections: [
      { id: 'activity', label: 'Activity', href: '/activity', icon: Activity, blurb: 'Everything the team logged on this run, newest first.' },
      { id: 'reports', label: 'Reports', href: '/reports', icon: FileCheck2, blurb: 'Every piece of work handed in on this run: waiting to be checked, accepted, or sent back for changes.' },
      { id: 'costs', label: 'Costs', href: '/costs', icon: CircleDollarSign, blurb: 'What the run has cost so far. Every figure names its source; an unmeasured one says unknown.' },
      { id: 'flags', label: 'Flags', href: '/flags', icon: Flag, blurb: 'Problems the supervisor noticed, such as someone going quiet. It can suggest a fix but never makes one.', badge: 'flags' },
    ],
  },
  {
    label: 'Company',
    sections: [
      { id: 'departments', label: 'Departments', href: '/departments', icon: Building2, blurb: 'Department, then project, then person. A department opens its own page.' },
      { id: 'staffing', label: 'Staffing', href: '/staffing', icon: UsersRound, blurb: 'Who a project needs: the team we recommend, and your changes to it. Saving keeps a plan and starts nothing.' },
      { id: 'roles', label: 'Roles', href: '/roles', icon: UserSquare2, blurb: 'What each kind of role is for, as written on its role card.' },
      { id: 'runs', label: 'Runs', href: '/runs', icon: Inbox, blurb: 'Every run on this machine. Pick one to put it in front.' },
    ],
  },
]

export const SECTIONS: Section[] = GROUPS.flatMap((g) => g.sections)

export function sectionOf(pathname: string): Section | null {
  if (pathname.startsWith('/board')) return SECTIONS.find((s) => s.id === 'departments') ?? null
  return SECTIONS.find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`)) ?? null
}
