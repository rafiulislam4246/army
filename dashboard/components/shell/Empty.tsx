'use client'

import { useShell } from './ShellContext'

// The one empty state: says what is missing and where it would come from.
export default function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="v-empty" role="status">
      <p className="v-empty-title">{title}</p>
      {children ? <p className="v-empty-text">{children}</p> : null}
    </div>
  )
}

// Before the first snapshot arrives nothing is known, so a section says it is
// reading instead of claiming there is no run.
export function NoRun({ children }: { children?: React.ReactNode }) {
  const { lastUpdate, feedFailedAt } = useShell()
  if (!lastUpdate) return feedFailedAt
    ? <Empty title="Could not read the runs">The live feed has not answered in 10 s. It keeps trying.</Empty>
    : <Empty title="Reading the runs on this machine">The live feed is connecting.</Empty>
  return <Empty title="No run on this machine yet">{children}</Empty>
}

// Gate for a section that lists things from the live feed: until the first
// snapshot arrives an empty list would be a false "nothing here".
export function UntilFirstSnapshot({ children }: { children: React.ReactNode }) {
  const { lastUpdate, feedFailedAt } = useShell()
  if (lastUpdate) return <>{children}</>
  if (feedFailedAt) return <Empty title="Could not read the runs">The live feed has not answered in 10 s. It keeps trying; this page fills in when it answers.</Empty>
  return <Empty title="Reading the runs on this machine">The live feed is connecting.</Empty>
}
