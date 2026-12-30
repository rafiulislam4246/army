'use client'

import { useEffect, useState } from 'react'

// Brand colours for WebGL. three.js cannot read a CSS variable, so the office reads
// the Nexxorex tokens from globals.css once at mount and hands the resolved values
// to the scene. globals.css stays the only source: change a token there and the
// office follows. Everything that carries meaning in the room (shirts by role, the
// chamber lamp, lit screens, the "sent back" stamp) is coloured from here.

export interface BrandColours {
  brand: string
  brandDeep: string
  brandBright: string
  ink: string
  paper: string
  tint: string
  warm: string
  line: string
  ok: string
  warn: string
  fail: string
}

const NAMES: Record<keyof BrandColours, string> = {
  brand: '--nx-brand', brandDeep: '--nx-brand-deep', brandBright: '--nx-brand-bright',
  ink: '--nx-ink', paper: '--nx-paper', tint: '--nx-tint', warm: '--nx-warm', line: '--nx-line',
  ok: '--nx-ok', warn: '--nx-warn', fail: '--nx-fail',
}

export function useBrandColours(): BrandColours | null {
  const [c, setC] = useState<BrandColours | null>(null)
  useEffect(() => {
    const css = getComputedStyle(document.documentElement)
    const out = {} as BrandColours
    for (const [k, v] of Object.entries(NAMES) as [keyof BrandColours, string][]) {
      out[k] = css.getPropertyValue(v).trim()
    }
    // A token that failed to resolve would draw black and look like a decision.
    // Refuse to render rather than guess.
    if (Object.values(out).some((v) => !v)) return
    setC(out)
  }, [])
  return c
}
