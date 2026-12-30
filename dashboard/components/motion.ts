// Nexxorex motion, the only values framer-motion may use in these components.
// Mirrors --nx-dur, --nx-dur-reveal, --nx-ease and --nx-ease-reveal in
// app/globals.css (docs/NEXXOREX-TOKENS.md): two durations, two curves.

/** Interaction feedback: hover, press, a value changing. */
export const NX_DUR = 0.15
/** Something entering or leaving. */
export const NX_DUR_REVEAL = 0.3
export const NX_EASE = [0.2, 0.8, 0.2, 1] as const
export const NX_EASE_REVEAL = [0.215, 0.61, 0.355, 1] as const

export const nxReveal = { duration: NX_DUR_REVEAL, ease: NX_EASE_REVEAL }
export const nxTap = { duration: NX_DUR, ease: NX_EASE }
