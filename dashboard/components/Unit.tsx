'use client'

// One construction kit, five ranks. Every unit is built from the same parts —
// visor, head, collar, body, rank pips, mounts — so a wall of them reads as one
// manufactured family. Rank shows in the build and the scale, never in random
// differences. State lives in the visor and nowhere else, so the shells stay
// one material with lights in them.

import type { AgentRole, AgentState } from '@/lib/types'
import { RANK_PIPS, UNIT_HEIGHT } from '@/lib/rank'

const VISOR_CLASS: Record<AgentState, string> = {
  working: 'is-working',
  verifying: 'is-verifying',
  waiting: 'is-waiting',
  blocked: 'is-waiting',
  done: 'is-done',
  failed: 'is-failed',
  idle: 'is-idle',
}

export interface UnitProps {
  role: AgentRole
  state: AgentState
  /** Overrides the height that rank would give it. */
  size?: number
  facing?: 'left' | 'right'
  selected?: boolean
  focused?: boolean
}

export function UnitShape({
  role,
  state,
  size,
  facing = 'right',
  selected = false,
  focused = false,
}: UnitProps) {
  const h = size ?? UNIT_HEIGHT[role] ?? 40
  const f = (n: number) => n * h

  // Below this the small parts turn to mush, so they come off instead of the
  // unit growing.
  const detailed = h >= 26

  const headW = f(0.6)
  const headH = f(0.33)
  const headR = Math.max(2, f(0.085))
  const collarW = f(0.7)
  const collarH = f(0.085)
  const bodyW = f(0.54)
  const bodyH = f(0.34)
  const bodyR = Math.max(2.5, f(0.1))
  const gap = f(0.025)

  const headTop = f(-0.4375)
  const headBot = headTop + headH
  const collarTop = headBot + gap
  const collarBot = collarTop + collarH
  const bodyTop = collarBot + gap
  const bodyBot = bodyTop + bodyH

  const visorW = f(0.4)
  const visorH = Math.max(2, f(0.095))
  const visorCy = headTop + headH / 2
  const visorX = -visorW / 2 + f(0.02)

  const pipCount = RANK_PIPS[role] ?? 1
  const pipSize = f(0.075)
  const pipGap = f(0.05)
  const pipRowW = pipCount * pipSize + (pipCount - 1) * pipGap
  const pipY = (collarTop + collarBot) / 2 - pipSize / 2

  const mountW = f(0.085)
  const mountH = f(0.07)
  const mountInset = f(0.02)

  const boxW = Math.max(collarW, headW) + f(0.16)
  const boxH = h + f(0.1)
  const bracket = Math.max(5, f(0.14))

  const edge = 1
  const hairline = 0.75

  return (
    <g className="unit" transform={facing === 'left' ? 'scale(-1 1)' : undefined}>
      {/* The commander alone carries a ring collar behind the head. */}
      {role === 'commander' && detailed ? (
        <path
          className="unit-ring"
          d={`M ${-f(0.3)} ${visorCy} A ${f(0.3)} ${f(0.3)} 0 0 1 ${f(0.3)} ${visorCy}`}
          fill="none"
          strokeWidth={hairline}
        />
      ) : null}

      {/* A technical head alone carries an antenna. */}
      {role === 'tech-head' && detailed ? (
        <g className="unit-antenna">
          <line
            x1={f(0.18)} y1={headTop + f(0.02)}
            x2={f(0.18)} y2={headTop - f(0.1)}
            strokeWidth={hairline}
          />
          <rect
            x={f(0.18) - f(0.022)} y={headTop - f(0.13)}
            width={f(0.044)} height={f(0.044)}
          />
        </g>
      ) : null}

      {/* A soft neutral shadow under the mounts, so the unit sits on something. */}
      {detailed ? (
        <ellipse
          className="unit-shadow"
          cx={0} cy={bodyBot + mountH + 1}
          rx={bodyW * 0.46} ry={Math.max(1, f(0.03))}
        />
      ) : null}

      {/* Mounts */}
      {detailed ? (
        <>
          <rect
            className="unit-plate"
            x={-bodyW / 2 + mountInset} y={bodyBot}
            width={mountW} height={mountH} rx={1}
            strokeWidth={hairline}
          />
          <rect
            className="unit-plate"
            x={bodyW / 2 - mountInset - mountW} y={bodyBot}
            width={mountW} height={mountH} rx={1}
            strokeWidth={hairline}
          />
        </>
      ) : null}

      {/* Body */}
      <rect
        className="unit-plate"
        x={-bodyW / 2} y={bodyTop}
        width={bodyW} height={bodyH} rx={bodyR}
        strokeWidth={edge}
      />
      <path
        className="unit-highlight"
        d={`M ${-bodyW / 2 + bodyR} ${bodyTop + 0.5} L ${bodyW / 2 - bodyR} ${bodyTop + 0.5}`}
        strokeWidth={1}
      />

      {/* Collar */}
      <rect
        className="unit-plate"
        x={-collarW / 2} y={collarTop}
        width={collarW} height={collarH} rx={1.5}
        strokeWidth={hairline}
      />
      {detailed
        ? Array.from({ length: pipCount }, (_, i) => (
            <rect
              key={i}
              className="unit-pip"
              x={-pipRowW / 2 + i * (pipSize + pipGap)}
              y={pipY}
              width={pipSize}
              height={pipSize}
            />
          ))
        : null}

      {/* Head */}
      <rect
        className="unit-plate"
        x={-headW / 2} y={headTop}
        width={headW} height={headH} rx={headR}
        strokeWidth={edge}
      />
      <path
        className="unit-highlight"
        d={`M ${-headW / 2 + headR} ${headTop + 0.5} L ${headW / 2 - headR} ${headTop + 0.5}`}
        strokeWidth={1}
      />

      {/* The visor is the only lit part. */}
      <rect
        className={`unit-visor ${VISOR_CLASS[state] ?? 'is-idle'}`}
        x={visorX} y={visorCy - visorH / 2}
        width={visorW} height={visorH} rx={visorH / 2}
        strokeWidth={1}
      />

      {/* Selection and keyboard focus target the unit like an instrument. */}
      {selected || focused ? (
        <g
          className={`unit-brackets ${focused ? 'is-focused' : ''}`}
          transform={facing === 'left' ? 'scale(-1 1)' : undefined}
          strokeWidth={1}
          fill="none"
        >
          <path d={`M ${-boxW / 2} ${-boxH / 2 + bracket} L ${-boxW / 2} ${-boxH / 2} L ${-boxW / 2 + bracket} ${-boxH / 2}`} />
          <path d={`M ${boxW / 2 - bracket} ${-boxH / 2} L ${boxW / 2} ${-boxH / 2} L ${boxW / 2} ${-boxH / 2 + bracket}`} />
          <path d={`M ${boxW / 2} ${boxH / 2 - bracket} L ${boxW / 2} ${boxH / 2} L ${boxW / 2 - bracket} ${boxH / 2}`} />
          <path d={`M ${-boxW / 2 + bracket} ${boxH / 2} L ${-boxW / 2} ${boxH / 2} L ${-boxW / 2} ${boxH / 2 - bracket}`} />
        </g>
      ) : null}
    </g>
  )
}

/** The same unit as a standalone mark, for use inside ordinary HTML. */
export default function Unit({ role, state, size = 20, label }: UnitProps & { label?: string }) {
  const h = size
  const w = Math.round(h * 0.86)
  return (
    <svg
      className="unit-inline"
      width={w}
      height={h}
      viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
    >
      <UnitShape role={role} state={state} size={h} />
    </svg>
  )
}
