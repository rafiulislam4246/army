'use client'

// r3-avatar: the board card's avatar. The office person at a desk with a laptop, in the
// pose of the agent's live state, as a still image. The office palette inside the
// picture; the tile around it is Nexxorex light (the canvas line).
//
//   import { DeskAvatar } from '@/components/character'
//   <DeskAvatar agentId={a.id} role={a.role} state={a.state} lastBeat={a.lastBeat} size={88} />
//   <DeskAvatar agentId="rafiul" role="rafiul" size={88} />      // Rafiul: a person, not a worker
//
// Holds no WebGL context of its own: snapshot.tsx renders each distinct look once on
// one shared canvas and every card with that look shows the same image.

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { MATERIAL as M } from '@/lib/office/palette'
import { restPose } from '@/lib/office/movement'
import type { AgentState } from '@/lib/types'
import { useBrandColours } from '@/components/office/brand'
import { CARD_POSE, POSE_WORD, RAFIUL, avatarKey, shirt, tones, type AvatarRole, type CardPose } from './pose'

export interface DeskAvatarProps {
  /** Agent id: picks the same skin and hair the office gives this person. */
  agentId: string
  role: AvatarRole
  /** Live state from army.json. Ignored for Rafiul. */
  state?: AgentState
  /** Last heartbeat: working with no beat for 20m+ is drawn leaning back (office 'quiet'). */
  lastBeat?: string | null
  /** CSS pixels, square. Default 88. */
  size?: number
  /** Accessible name, e.g. the agent's display name. */
  name?: string
  /** Said in place of the pose's own word, when the page knows better: the pose is for the eye only. */
  word?: string
  /** Clock for the 20m rule; defaults to now. Pass the page clock to stay in step with the office. */
  now?: number
  className?: string
  style?: CSSProperties
}

/** The pose a card shows for this role and state. Same rule as the office (movement.ts restPose). */
export function cardPoseFor(role: AvatarRole, state: AgentState | undefined, lastBeat: string | null | undefined, now: number): CardPose {
  if (role === 'rafiul') return 'rafiul'
  return restPose({ state: state ?? 'idle', lastBeat: lastBeat ?? null }, now)
}

export function DeskAvatar({ agentId, role, state, lastBeat, size = 88, name, word: said, now, className, style }: DeskAvatarProps) {
  const colours = useBrandColours()
  const pose = cardPoseFor(role, state, lastBeat, now ?? Date.now())
  const look = useMemo(() => {
    if (!colours) return null
    const isRafiul = role === 'rafiul'
    const t = isRafiul ? { skin: M.skin[RAFIUL.skinIndex], hair: M.hair[RAFIUL.hairIndex] } : tones(agentId, M.skin, M.hair)
    const cloth = isRafiul ? M.paper : shirt(role, colours)
    const tie = isRafiul ? colours.brand : undefined
    return { ...t, shirt: cloth, tie, key: avatarKey({ pose, shirt: cloth, skin: t.skin, hair: t.hair, tie }) }
  }, [colours, role, agentId, pose])

  const [src, setSrc] = useState<{ key: string; url: string } | null>(null)
  useEffect(() => {
    if (!look || !colours) return
    let live = true
    Promise.all([import('./snapshot'), import('./DeskScene')]).then(([{ shoot }, { DeskScene, viewFor }]) => {
      const scene = (
        <DeskScene spec={CARD_POSE[pose]} id={agentId} shirt={look.shirt} skin={look.skin} hair={look.hair} tie={look.tie}
          colours={{ brandDeep: colours.brandDeep, brandBright: colours.brandBright, fail: colours.fail, ink: colours.ink }} />
      )
      return shoot(look.key, scene, viewFor(CARD_POSE[pose]))
    }).then((url) => { if (live) setSrc({ key: look.key, url }) }).catch(() => undefined)
    return () => { live = false }
  }, [look, colours, pose, agentId])

  const word = said ?? POSE_WORD[pose]
  const label = role === 'rafiul' ? `${name ?? 'Rafiul'}, at his desk` : `${name ?? agentId}, ${word}`
  const ready = src && look && src.key === look.key
  return (
    <span
      className={className}
      role="img"
      aria-label={label}
      title={label}
      data-avatar-pose={pose}
      data-avatar-key={look?.key ?? ''}
      data-avatar-ready={ready ? 'true' : 'false'}
      style={{
        display: 'inline-block', flex: 'none', width: size, height: size, borderRadius: 12, overflow: 'hidden',
        background: 'var(--nx-tint)', border: '1px solid var(--nx-line)', ...style,
      }}
    >
      {ready ? <img src={src!.url} alt="" width={size} height={size} draggable={false} style={{ display: 'block', width: size, height: size }} /> : null}
    </span>
  )
}
