# Design System Master File: Army dashboard

> **LOGIC:** When building a specific page, first check `design-system/army/pages/[page-name].md`.
> If that file exists, its rules override this Master file **except colour**: colour comes from
> this file and `docs/NEXXOREX-TOKENS.md` everywhere outside the 3D canvas, and no page file may
> override it.

---

**Project:** Army
**Corrected:** 2026-12-29, run `2026-12-29-army-one-board-one-office-you-can-walk`, by `th-ux`
**Replaces:** the run-2 file (stone `#1C1917` / amber `#A16207`, Cormorant + Montserrat,
"Luxury/Premium", "Liquid Glass"). That palette had no Nexxorex in it and is withdrawn.
A copy of the withdrawn file is not kept in the repo.
**Source of truth for every colour, size, radius, shadow and motion value:**
`docs/NEXXOREX-TOKENS.md` (read off the live nexxorex.com CSS on 29 Dec). If this file and
that one ever disagree, that one wins and this one is wrong.
**Implemented in:** `dashboard/app/globals.css` (`:root` block, `--nx-*`). Components use the
CSS variables, never raw hex.

### How this was generated

```
python ~/.claude/skills/ui-ux-pro-max/scripts/search.py \
  "light premium SaaS operations dashboard, white ground near-black ink single purple accent, org chart agent cards, dense data" \
  --design-system --persist -p "Army" --output-dir "/Users/rafiulislam/Work/n8n/army"
```

Kept from the skill's answer: **style = Data-Dense Dashboard** (light supported, KPI cards,
minimal padding, maximum data visibility; a11y requires 4.5:1 text, keyboard, visible focus,
reduced motion) and its pre-delivery checklist.
Rejected from the skill's answer, by rule: its palette (blue `#1E40AF` + amber `#D97706`),
its fonts (Fira Code / Fira Sans) and its page pattern (Enterprise Gateway, a marketing
landing shape). The brand is settled; the skill supplies layout and density, not colour.
Layout target: the ACME Corp "Active Agents" reference. **The layout, density and
information design of the references; never their dark palette** (Rafiul, 29 Dec).

---

## 1. The canvas line

| Where | Palette |
|---|---|
| Inside the 3D office canvas: floor, walls, furniture, people, rugs | its own. `dashboard/lib/office/palette.ts` stays the source. Do not repaint it, do not brand-grep it |
| The avatar figure on a card (the office person at a desk) | the **office palette** (shirt colour by role), because it is a piece of the office |
| Everything else: sidebar, cards, pills, drawer, labels over the scene, buttons, full-screen chrome | Nexxorex light, this file |

A label floating over the 3D scene is chrome, so it follows this file.

---

## 2. Colour

Nexxorex is a **light** brand: white ground, near-black ink, one purple used sparingly as a
text colour, and a purple-tinted four-layer shadow as the premium signature.

### Brand tokens (verbatim from NEXXOREX-TOKENS.md)

| Token | Value | Role |
|---|---|---|
| `--nx-paper` | `#fff` | the ground |
| `--nx-surface` | `#fff` | cards: on paper, separated by shadow, not fill |
| `--nx-ink` | `#110229` | text, headings, and the dark primary button **background** |
| `--nx-ink-80` | `rgba(20,20,22,.8)` | secondary text |
| `--nx-ink-70` | `rgba(20,20,22,.7)` | tertiary text |
| `--nx-ink-45` | `rgba(20,20,22,.62)` | quiet meta text (still 5.16:1 on paper) |
| `--nx-muted` | `#52525b` | muted text |
| `--nx-line` | `#e4e0ea` | hairlines, dashed tree connectors |
| `--nx-brand` | `#5b0dd5` | the purple. **A text colour**: links, the active nav item, one accent per view |
| `--nx-brand-text` | `#5b0dd5` | same, when used as text explicitly |
| `--nx-brand-deep` | `#3d0a8f` | purple on hover/pressed text |
| `--nx-brand-bright` | `#b69cff` | decorative only, never text (fails contrast on paper) |
| `--nx-tint` | `#f6f3ff` | pale lavender wash: app background behind cards, selected row |
| `--nx-warm` | `#efe9fd` | a second wash, chips and hover fills |
| `--nx-ok` | `#047857` | the one success green |
| `--nx-dark` | `#101010` | a dark surface only when one is unavoidable (not built from ink) |
| `--nx-dark-fg` | `#eceff3` | text on `--nx-dark` |

### State tokens (dashboard extension, already in `globals.css`)

The live site has no warning or failure colour, and an operations board needs both. These two
were added in run 2 and measured on paper and on tint:

| Token | Value | Contrast paper / tint | Use |
|---|---|---|---|
| `--nx-state-warn` (alias `--nx-warn`) | `#b45309` | 5.02 / 4.59 | waiting, blocked, over-ETA, stalled |
| `--nx-state-fail` (alias `--nx-fail`) | `#b91c1c` | 6.47 | **escalated**, failed. The escalated card's border is this |

They are the only colours outside NEXXOREX-TOKENS.md allowed in chrome. Reference them as
`var(--nx-warn)` / `var(--nx-fail)`; never paste the hex into a component.

### Measured contrast (WCAG 2.x, `node design-system/army/contrast.mjs`)

```
on #fff:     ink 19.73 · brand-deep 12.82 · ink-80 9.87 · brand 8.53 · muted 7.73
             ink-70 6.78 · fail 6.47 · ok 5.48 · ink-45 5.16 · warn 5.02
on #f6f3ff:  ink 18.02 · brand 7.79 · muted 7.06 · fail 5.91 · ok 5.01 · ink-45 4.97 · warn 4.59
on #efe9fd:  ink 16.67 · brand 7.20 · fail 5.47 · ok 4.63 · warn 4.24 (FAILS: no warn text on --nx-warm)
on #101010:  brand 2.23 · muted 2.46 · ok 3.47 · ink 1.04   (all fail: this is why the board is light)
floor for body text: 4.5:1
```

### Rules

- Purple is accent, not fill. No purple backgrounds behind text, no purple gradients,
  no gradient text, no glow. The four-layer shadow is the light equivalent of a reference's
  neon edge or glow.
- Primary action: `--nx-ink` background, `--nx-paper` text (19.73:1). Not purple.
- Colour is never the only signal (WCAG 1.4.1). Every state pill carries its word; the
  escalated card also carries a border and the word **Escalated**. It must survive a
  greyscale copy of the screenshot.
- **Grep rule for chrome code:** `grep -rhoE "#[0-9a-fA-F]{3,8}" <component dir>` returns only
  values listed in NEXXOREX-TOKENS.md. Best is none at all: use `var(--nx-…)`.
- Tailwind's default palette (`--slate-*`, `--zinc-*`, …) and the site's stray hexes
  (`#7c3aed`, `#8b5cf6`, `#16a34a`, `#9a94a6`, `#8a8597`, `#141416`) are not brand. Never use them.

---

## 3. Typography

| Token | Value |
|---|---|
| `--nx-font-sans` | `"Geist Sans", Geist, "DM Sans", -apple-system, …, system-ui, sans-serif` |
| `--nx-font-bn` | `"Hind Siliguri", var(--nx-font-sans)` (Bangla) |
| `--nx-fs-h1` | `clamp(44px, 4.2vw, 56px)` (rare in a dashboard) |
| `--nx-fs-h3` | `24px` (section title) |
| `--nx-fs-h4` | `18px` (card title / agent name) |
| `--nx-fs-stat` | `30px` (KPI figure) |
| `--nx-fs-body` | `16px` |
| `--nx-fs-body-sm` | `14px` (card body, table cells) |
| `--nx-fs-ui` | `12px` (pills, meta, tool titles) |
| `--nx-fs-eyebrow` | `11px` (smallest; never smaller anywhere) |

No uppercase tracked labels as decoration. Sentence case. Numbers in `font-variant-numeric:
tabular-nums` where they update (ETA, counts). Description text wraps; it is never truncated
to one line with an ellipsis on a card (run-2 radial failure).

## 4. Radius, control height, spacing

| Token | Value |
|---|---|
| `--nx-radius-card` | `20px` |
| `--nx-radius-chip` | `12px` (pills, tool chips) |
| `--nx-radius-btn` / `-sm` | `10px` / `8px` |
| `--nx-btn-h-hero` / `--nx-btn-h` / `-sm` | `44px` / `36px` / `32px` |

Density is a dashboard's (the skill's Data-Dense style), on a 4px grid:
`4 · 8 · 12 · 16 · 24 · 32`. Card padding 16px; gap between cards 16 to 24px. Tap targets on
touch are at least 44px even when the visual control is smaller.

## 5. Shadow: the premium signature

```css
--nx-shadow-card:  rgba(68,48,126,.07) 0 8px 18px 0, rgba(68,48,126,.06) 0 32px 32px 0,
                   rgba(68,48,126,.04) 0 73px 44px 0, rgba(68,48,126,.01) 0 130px 52px 0;
--nx-shadow-lift:  rgba(68,48,126,.09) 0 10px 24px 0, rgba(68,48,126,.08) 0 40px 40px 0,
                   rgba(68,48,126,.05) 0 90px 54px 0;       /* hover */
--nx-shadow-ring:  0 0 0 1px rgba(17,19,26,.06);           /* hairline edge */
```

Cards are separated from the ground by `--nx-shadow-card` + `--nx-shadow-ring`, not by a
grey fill or a heavy border. In a dense tree with many cards, the full four-layer shadow may
be reduced to its first layer plus the ring; it stays purple-tinted.

## 6. Motion

| Token | Value |
|---|---|
| `--nx-dur` | `0.15s` (every interaction) |
| `--nx-dur-reveal` | `0.3s` (a reveal) |
| `--nx-ease` | `cubic-bezier(0.2, 0.8, 0.2, 1)` |
| `--nx-ease-reveal` | `cubic-bezier(0.215, 0.61, 0.355, 1)` |

Two durations, two curves. The hover register is 3px (`translateX(3px)` on the CTA); a card
hover is the shadow going from card to lift, not a scale. No pulsing, no stagger bounce
(`back.out` is withdrawn), no animated avatars on the board: the avatar is a still frame,
motion lives in the office. `prefers-reduced-motion: reduce` removes every transition.

---

## 7. Component specs

### Agent card (Org chart, Job 1), ACME layout in Nexxorex light

```
┌──────────────────────────────────────────┐  bg --nx-surface, radius 20,
│ (● Working)                    sonnet    │  shadow card + ring
│  ┌────────┐  Staff board                 │  pill: word + colour, top-left
│  │ figure │  Technical head · th-ux      │  avatar: office person at desk + laptop,
│  │ @ desk │  One org chart, ACME card…   │  pose = live state, still frame
│  └────────┘  (description wraps, 2 lines)│
│  [icon][icon][icon]                      │  tools row: icons with title; absent if none
│  ETA 20m · over by 12m · 5/14 working    │  the ETA line from Chain, on the card
└──────────────────────────────────────────┘
```

| Element | Spec |
|---|---|
| Card | `background: var(--nx-surface)`, `border-radius: var(--nx-radius-card)`, `box-shadow: var(--nx-shadow-card), var(--nx-shadow-ring)`; hover `--nx-shadow-lift`, `var(--nx-dur) var(--nx-ease)`; min height 40px at any viewport (Job 1 check 6) |
| Status pill | radius `--nx-radius-chip`, `--nx-fs-ui`, a dot + the state word. Working/active: `--nx-ok` text on `--nx-paper` with ok-tinted hairline. Waiting/blocked: `--nx-warn`. Failed/escalated: `--nx-fail`. Idle/done: `--nx-muted` on `--nx-tint` |
| Escalated card | `border: 2px solid var(--nx-fail)` and the pill word **Escalated**. Distinguishable in greyscale by the border weight and the word, not by hue |
| Name | `--nx-fs-h4`, weight 600, `--nx-ink` |
| Role line | `--nx-fs-body-sm`, `--nx-muted` |
| Description | `--nx-fs-body-sm`, `--nx-ink-80`, wraps; no single-line ellipsis |
| Tools row | inline SVG icons (Lucide-style, 16px, 1.5 stroke, `currentColor` = `--nx-ink-70`), each with `title` and `aria-label`. No tools: the row is not rendered. No sentence saying it is absent |
| ETA line | `--nx-fs-ui`, tabular nums, `--nx-ink-70`; "over by Nm" in `--nx-warn` with the words, not colour alone |
| Rafiul's card | a person, visibly not a worker (distinct figure / no laptop-desk worker pose), same card frame |

### Tree (Org chart)

- `d3-hierarchy` tree layout, **horizontal**: root centred at the top, children spread either
  side. Left edge of the tree within 120px of the content box at 1920.
- Connectors: dashed, `stroke: var(--nx-line)` (or `--nx-border-strong` if too faint),
  1.5px, `stroke-dasharray: 4 4`. No curves.
- No tab control, no view toggle: one view.
- Every width, 390px included: the tree never scrolls on load. It opens fitted, with every
  person on one screen at any headcount (Rafiul's order `msg-my8gu2sm-c21k`). Zoom is his to
  change from there, and a tree he has zoomed in on may pan inside its own container.
- The 11px text floor is about what the system ships. Zooming in never puts text under 11px;
  the fitted view and zooming out may go smaller.

### Buttons

```css
.btn-primary   { background: var(--nx-ink); color: var(--nx-paper); height: var(--nx-btn-h);
                 border-radius: var(--nx-radius-btn); padding: 0 16px; font-weight: 600;
                 transition: transform var(--nx-dur) var(--nx-ease); cursor: pointer; }
.btn-primary:hover { transform: translateX(3px); }
.btn-secondary { background: var(--nx-paper); color: var(--nx-ink);
                 box-shadow: var(--nx-shadow-ring); border-radius: var(--nx-radius-btn); }
.btn-link      { color: var(--nx-brand); } .btn-link:hover { color: var(--nx-brand-deep); }
```

### Inputs and selects (Staffing, Job 4)

```css
.input { height: var(--nx-btn-h); padding: 0 12px; border: 1px solid var(--nx-line);
         border-radius: var(--nx-radius-btn-sm); font-size: var(--nx-fs-body-sm);
         color: var(--nx-ink); background: var(--nx-paper); }
.input:focus-visible { outline: 2px solid var(--nx-brand); outline-offset: 2px; }
```

- A row Rafiul changed is marked the way the capabilities matrix marks an overridden cell
  (a mark + the word "changed"), not by colour alone.
- The verifier-weaker-than-verified warning: an inline alert with `--nx-warn` or `--nx-fail`
  text, an icon and a sentence, next to the offending row, and Save is refused or the warning
  is unmissable.
- Cost line: a real figure with its source named, or the words "not measured". Never a guess.

### Focus

Every interactive element: `:focus-visible { outline: 2px solid var(--nx-brand);
outline-offset: 2px; }`. Never `outline: none` without a replacement.

---

## 8. Anti-patterns (do not use)

- The run-2 stone/amber palette, Cormorant/Montserrat, Liquid Glass, Fira fonts, blue/amber
  "data" palettes. Anything not in section 2.
- Dark reskins of the references; glows, neon edges, glassmorphism, backdrop blur on cards.
- Purple backgrounds, gradients, gradient text, `New ✨` badges, emoji as icons.
- Uppercase letter-spaced eyebrow labels as decoration; pulsing dots; stagger-bounce entrances.
- Monograms (two letters in a box) where an avatar belongs.
- Sentences that announce emptiness ("No tools on record") where the element should be absent.
- Raw hex in component files.
- Tabs over a section that has one view.

## 9. Pre-delivery checklist

- [ ] `grep -rhoE "#[0-9a-fA-F]{3,8}"` over the component dir: only NEXXOREX-TOKENS.md values (ideally none)
- [ ] Text contrast 4.5:1 on its actual ground (paper or tint), measured
- [ ] State shown by word + colour; greyscale copy still distinguishes escalated
- [ ] SVG icons from one set, each with a title; no emoji
- [ ] `cursor: pointer` on clickables; hover via shadow or 3px, 150ms, `--nx-ease`
- [ ] Visible `:focus-visible` on every control; keyboard reachable
- [ ] `prefers-reduced-motion` respected
- [ ] 390px and 1920px screenshots taken, opened and described; no page-level horizontal scroll at 390
- [ ] Nothing inside the 3D canvas repainted
