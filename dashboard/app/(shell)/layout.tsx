import { Suspense } from 'react'
import Shell from '@/components/shell/Shell'
import './board/board.css'
import './board/drill.css'
import './shell.css'
import './views.css'

// The app shell (BRIEF.md "THE SHELL"): every section in this group renders inside
// the same sidebar and live feed, so moving between sections never reloads state.
export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="shell-loading">Opening the command room.</p>}>
      <Shell>{children}</Shell>
    </Suspense>
  )
}
