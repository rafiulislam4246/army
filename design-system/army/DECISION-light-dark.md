# Decision: light or dark

Decided by `th-ux`, 29 Dec 2026, run `2026-12-28-army-command-center-complete-it`.

## Decision: LIGHT

The whole dashboard goes light, on `--nx-paper #fff`, like nexxorex.com. One shell,
every view (Board, Wall, Office), every drill-down page, the CEO chamber and the
feed. No page stays dark and no page is half converted.

This supersedes the "Decided, do not reopen" row in BRIEF.md that says "the dashboard
stays dark, built from ink". The 29 Dec correction in the same brief says a scale built
from `--nx-ink` is not acceptable and hands this choice to `th-ux`. This file is that
choice.

## Why

1. **The brand's tokens only work on light. Measured, not eyeballed.** I ran
   `node design-system/army/contrast.mjs` (WCAG 2.x relative luminance). On
   `--nx-dark #101010`:
   - `--nx-brand #5b0dd5`: **2.23:1**, so the purple fails as text
   - `--nx-muted #52525b`: **2.46:1**
   - `--nx-ok #047857`: **3.47:1**
   - `--nx-ink-*` text: 1.02 to 1.04:1

   Going dark would mean swapping almost every colour token for a stand-in, which is
   the "neither" this run exists to remove. On `--nx-paper` every text token passes
   4.5:1: ink 19.73, muted 7.73, brand 8.53, brand-deep 12.82, ok 5.48, ink-80 9.87,
   ink-70 6.78, ink-45 5.16. They also pass on `--nx-tint`: ink 18.02, muted 7.06,
   brand 7.79, ok 5.01, ink-45 4.97.
2. **The premium signature is invisible on dark.** `--nx-shadow-card` is four
   `rgba(68,48,126,…)` layers. On `#101010` they put a dark purple shadow on near-black,
   which you cannot see. A dark build could pass `grep "68,48,126"` while showing
   nothing on screen. That is shape B from MISTAKES.md, a proof that cannot fail. On
   white paper the shadow is what separates a card from the ground, which is what the
   brand intends.
3. **Rafiul judges it against the live site.** Mistake #29 was caught because he put
   the brief next to nexxorex.com and said the colours looked wrong. The site is white
   and quiet with near-black type. If the command room looks like the site, it passes
   the test he actually runs.
4. **The office interior is warm and light.** The view he picked (Agent Office 3D: wood
   floor, glass meeting room, plants) sits naturally on a light shell and clashes with
   a black one.
5. **The ops-surface argument for dark is weaker than it looks.** It is a local,
   single-user room on a laptop, not a wall display in a dark NOC. Long sessions are
   served by low ink density, calm type and a single motion slot with a pause control,
   all of which are already in the brief. Rafiul's own preferences also point light
   ("no dark colours" for post media). The brief says that rule does not govern this
   dashboard, so I count it as taste only, not as a rule.

Before-state screenshots (dark ink-scale, the "neither"), taken 29 Dec at 1920 and read:
`design-system/army/before-home-1920.png` (command room: purple-black `#110229`-family
ground, lavender text, purple-tinted card borders, no shadow) and
`design-system/army/before-board-1920.png` (company board, same scale). These are the
"before" half of the before/after pair the premium bar requires.

## Directive to staff

LIGHT, everywhere, starting now. Canonical token names are exactly those in `docs/NEXXOREX-TOKENS.md`. `staff-brand` declares all of them in `dashboard/app/globals.css` `:root` with their exact values, and owns one alias block beneath them so existing code keeps working. The commander-contract names exist **only** as `var()` aliases, never with a hex of their own:

- `--nx-primary` → `--nx-brand`
- `--nx-accent` → `--nx-brand`
- `--nx-mid` → `--nx-brand-deep`
- `--nx-text` → `--nx-ink-80`
- `--nx-soft` → `--nx-tint`
- `--nx-bg-0` → `--nx-tint`
- `--nx-bg-1` → `--nx-paper`
- `--nx-bg-2` → `--nx-surface`
- `--nx-bg-3` → `--nx-tint`
- `--nx-bg-4` → `--nx-warm`
- `--nx-border` → `--nx-line`
- `--nx-fg` → `--nx-ink`
- `--nx-fg-dim` → `--nx-muted`
- `--nx-info` → `--nx-brand`
- `--nx-warn` → `--nx-state-warn`
- `--nx-fail` → `--nx-state-fail`

Delete the ink-derived dark hexes (`#0b0119 #1a0b38 #241547 #2e1c58 #c3bad6 #9b90b5 #4fd1a1 #f2b84b #ff6b7a` and the old `--nx-text #4a4458`, `--nx-muted #6b6575`, `--nx-line #efe9fd` values). The legacy names (`--bg --card --text --accent --pos --neg --line --ease`, etc.) follow the same aliases.

Two semantic state colours are added, because the token file has only `--nx-ok #047857`:

- `--nx-state-warn: #b45309` (5.02:1 on paper, 4.59:1 on tint; never on `--nx-warm`)
- `--nx-state-fail: #b91c1c` (6.47:1 on paper)

Each state still carries its word (WCAG 1.4.1).

Ground and surface:

- The page is `--nx-paper`. Cards are `--nx-surface` (also white) with `box-shadow: var(--nx-shadow-card)` and **no border and no fill tint**. That shadow is the separation.
- Hover or selected lifts to `--nx-shadow-lift`.
- Items nested inside a card use `--nx-shadow-ring` or a `--nx-line` hairline, never a second card shadow.
- `--nx-tint` is for the rail, a selected row, and a quiet wash. `--nx-warm` is for hover on tint only.
- `--nx-dark #101010` / `--nx-dark-fg #eceff3` are not used as a page ground anywhere.

Text:

- Body and headlines: `--nx-ink`. Secondary: `--nx-muted`. Tertiary and meta: `--nx-ink-45`, and only on paper or tint.
- `--nx-brand` is a text and mark colour only: links, the active view-switch label, the selected indicator, state dots, the focus ring. It is **never a large background fill**, because on the site it sets `background:` zero times.
- `--nx-brand-bright` is not used on light grounds (2.29:1).
- The primary action is the site's dark CTA: `background: var(--nx-ink); color: var(--nx-paper)` (19.73:1). The autopilot toggle's on-track is `--nx-ink` too.
- Radius: `--nx-radius-card` 20px, `--nx-radius-chip` 12px, `--nx-radius-btn` 10px, `--nx-radius-btn-sm` 8px.
- Control heights: `--nx-btn-h*`.
- Type sizes come from `--nx-fs-*`. The dense dashboard mostly uses body-sm 14, ui 12 and eyebrow 11.
- Font stack is Geist Sans, then DM Sans, then system-ui. No new font package is installed.

Motion:

- Exactly `--nx-dur: 0.15s` for interaction and `--nx-dur-reveal: 0.3s` for reveals.
- Exactly two curves: `--nx-ease: cubic-bezier(0.2,0.8,0.2,1)` and `--nx-ease-reveal: cubic-bezier(0.215,0.61,0.355,1)`.
- CSS references them only through those vars.
- framer-motion uses only `{ duration: 0.15 | 0.3, ease: [0.2,0.8,0.2,1] | [0.215,0.61,0.355,1] }`. No springs, no `linear`, `ease-in-out` or `ease`, and no other duration in s or ms.
- A forward-arrow CTA's hover is `transform: translateX(3px)`. Other hovers are the shadow-lift or tint change at 0.15s.
- Anything that loops sits in the one motion slot, stops on "Pause motion", and respects `prefers-reduced-motion`.

What I will rerun before accepting:

- `grep -rhoE "#[0-9a-fA-F]{3,8}" dashboard/app dashboard/components | sort -u` must return only hexes from `NEXXOREX-TOKENS.md` plus `#b45309 #b91c1c`, all inside `globals.css`. A component hex fails.
- `grep -r "68,48,126" dashboard/` must hit `--nx-shadow-card` and `--nx-shadow-lift`, and those vars must be used on cards.
- A motion grep for any duration or easing other than the four values must return nothing.
- Every page at 1920 and 390, read, light on every one.
- A before/after pair for every improvement claim.
