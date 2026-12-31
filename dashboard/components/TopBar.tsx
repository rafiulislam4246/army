'use client'

import { useState } from 'react'
import Link from 'next/link'
import NotSaved from '@/components/NotSaved'
import { postWrite, type Posted } from '@/lib/postWrite'
import type { Run } from '@/lib/types'

export default function TopBar({ run }: { run: Run | null }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<Posted>('saved')

  if (!run) {
    return (
      <header className="topbar">
        <div className="topbar-id">
          <h1>No run open</h1>
          <div className="meta-row">
            <span className="chip">idle</span>
            <span className="mono muted">Start one with the myarmy skill</span>
          </div>
        </div>
      </header>
    )
  }

  const post = async (patch: Record<string, boolean>) => {
    setBusy(true)
    setFailed('saved')
    setFailed(await postWrite('/api/control', { runId: run.runId, ...patch }))
    setBusy(false)
  }

  const autopilot = !!run.control?.autopilot
  const paused = !!run.control?.paused
  const liveish = run.phase === 'running' || run.phase === 'verify'

  return (
    <header className="topbar">
      <div className="topbar-id">
        <h1>{run.project || run.runId}</h1>
        <div className="meta-row">
          <span className={`chip ${liveish ? 'chip-live' : ''}`}>{run.phase}</span>
          <span className="mono muted">{run.projectRoot}</span>
        </div>
      </div>

      <div className="topbar-controls">
        <label className="switch" htmlFor="autopilot">
          <input
            id="autopilot"
            type="checkbox"
            checked={autopilot}
            disabled={busy}
            onChange={(e) => post({ autopilot: e.target.checked })}
          />
          <span className="track"><span className="knob" /></span>
          <span className="switch-text">
            <span className="switch-name">Autopilot</span>
            <span className="switch-hint">
              {autopilot
                ? 'Deploys and client work still wait for you'
                : 'Safe steps answer themselves'}
            </span>
          </span>
        </label>

        <button
          className="btn"
          type="button"
          disabled={busy}
          onClick={() => post({ paused: !paused })}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>

        <Link className="btn" href={`/wall?run=${encodeURIComponent(run.runId)}`}>
          Command wall
        </Link>
        {failed !== 'saved' ? <div className="ask-failed" role="alert"><NotSaved posted={failed} kind="control" runId={run.runId} /></div> : null}
      </div>
    </header>
  )
}
