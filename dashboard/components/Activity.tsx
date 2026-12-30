'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { nxReveal } from '@/components/motion'
import type { Run } from '@/lib/types'
import { clockOf } from '@/lib/format'


export default function Activity({ run }: { run: Run | null }) {
  const events = [...(run?.events ?? [])].reverse().slice(0, 60)

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Activity</h2>
        <span className="panel-note mono">{events.length === 0 ? '' : `last ${events.length}`}</span>
      </div>

      {events.length === 0 ? (
        <div className="empty">Nothing logged yet</div>
      ) : (
        <ol className="log">
          <AnimatePresence initial={false}>
            {events.map((event, i) => (
              <motion.li
                key={`${event.at}-${i}-${event.kind}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={nxReveal}
                className={`log-row is-${event.level || 'info'}`}
              >
                <span className="log-time">{clockOf(event.at)}</span>
                <span className={`lamp lamp-${event.level || 'info'}`} aria-hidden="true" />
                <span className="log-msg">{event.msg}</span>
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}
    </section>
  )
}
