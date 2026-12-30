# The Nexxorex design tokens

Read off the live nexxorex.com CSS bundles on 29 December 2026, not from memory and
not from `brand.json`. `brand.json` in `connectx-style-pdf/starter/` holds eight
colours for PDFs. This is the full system the website actually runs on, and it is what
anything that should look like Nexxorex builds against.

```
curl -sL https://nexxorex.com
  /_next/static/css/3e614baed2652b1e.css
  /_next/static/css/ee2dea8903f56816.css
```

---

## The thing to understand before using any of it

**Nexxorex is a light brand.** The ground is white, the ink is near-black, and the
purple is used sparingly as a text colour. Measured across both bundles:

| | uses | what it actually is |
|---|---|---|
| `#110229` | 362 | the dominant colour: body text, headlines, and the dark CTA button's **background** |
| `#5b0dd5` | 120 | the purple, and in the rules that set it, it is `color:` four times and `background:` **zero** times |
| `#fff`, `#fbfbfd`, `#f6f5f9`, `#fbfaff` | 110+ | the ground |

So a page is not "Nexxorex" because it is purple. It is Nexxorex because it is white
and quiet, with near-black type, one purple accent, and soft purple-tinted shadow.

**The premium signature is the shadow, not the colour.** Four stacked layers, all
tinted `rgba(68,48,126,…)` — a purple shadow on white paper. That is the detail that
is hard to copy and easy to leave out.

---

## Colour

```css
--nx-paper:        #fff;              /* the ground */
--nx-surface:      #fff;              /* cards sit on paper, separated by shadow not fill */
--nx-ink:          #110229;           /* text, and dark button backgrounds */
--nx-ink-80:       rgba(20,20,22,.8);
--nx-ink-70:       rgba(20,20,22,.7);
--nx-ink-45:       rgba(20,20,22,.62);
--nx-muted:        #52525b;
--nx-line:         #e4e0ea;           /* hairlines */

--nx-brand:        #5b0dd5;           /* the purple. a text colour */
--nx-brand-text:   #5b0dd5;
--nx-brand-deep:   #3d0a8f;
--nx-brand-bright: #b69cff;
--nx-tint:         #f6f3ff;           /* pale lavender wash */
--nx-warm:         #efe9fd;

--nx-ok:           #047857;           /* the one success green */

--nx-dark:         #101010;           /* the dark surface, when one is needed */
--nx-dark-fg:      #eceff3;
```

Note `--nx-dark` is `#101010`, a neutral near-black. It is **not** built from
`--nx-ink`. A dark Nexxorex surface is `#101010` with `#eceff3` on it, and the purple
still does the accenting.

## Type

```css
--nx-fs-h1-display: clamp(64px, 6vw, 96px);
--nx-fs-h1:         clamp(44px, 4.2vw, 56px);
--nx-fs-h2:         40px;
--nx-fs-h3:         24px;
--nx-fs-h4:         18px;
--nx-fs-stat:       30px;
--nx-fs-body:       16px;
--nx-fs-body-sm:    14px;
--nx-fs-ui:         12px;
--nx-fs-eyebrow:    11px;
```

Families on the live site: **Geist Sans**, **DM Sans**, and **Hind Siliguri** for
Bangla.

## Measure

```css
--nx-meas-h1:    600px;
--nx-meas-h2:    896px;
--nx-meas-h3:    560px;
--nx-meas-prose: 65ch;
```

A headline is capped narrower than the column it sits in. That is a large part of why
the site reads calm.

## Radius and control height

```css
--nx-radius-card:    20px;
--nx-radius-chip:    12px;
--nx-radius-btn:     10px;
--nx-radius-btn-sm:  8px;

--nx-btn-h-hero: 44px;
--nx-btn-h:      36px;
--nx-btn-h-sm:   32px;
```

## Shadow — the part that carries the premium feel

```css
--nx-shadow-card:
  rgba(68,48,126,.07) 0 8px   18px 0,
  rgba(68,48,126,.06) 0 32px  32px 0,
  rgba(68,48,126,.04) 0 73px  44px 0,
  rgba(68,48,126,.01) 0 130px 52px 0;

--nx-shadow-lift:
  rgba(68,48,126,.09) 0 10px 24px 0,
  rgba(68,48,126,.08) 0 40px 40px 0,
  rgba(68,48,126,.05) 0 90px 54px 0;

--nx-shadow-ring: 0 0 0 1px rgba(17,19,26,.06);
```

Four layers, widening and fading, every one purple-tinted. Cards are separated from
the paper by this, not by a fill or a border. `--nx-shadow-lift` is the hover state.

## Motion

```css
--nx-dur:         0.15s;
--nx-dur-reveal:  0.3s;
--nx-ease:        cubic-bezier(0.2, 0.8, 0.2, 1);
--nx-ease-reveal: cubic-bezier(0.215, 0.61, 0.355, 1);
```

Two durations and two curves for the whole site. Interaction is 150ms, a reveal is
300ms. Nothing else.

The one hover transform found on the live CTA:

```css
{ background:#110229; color:#fff; transform:translateX(3px) }
```

Three pixels. That is the register.

---

## What the site also has that is not in this list

A handful of one-off hexes appear once each: `#7c3aed`, `#8b5cf6` (Tailwind violets),
`#16a34a`, `#9a94a6`, `#8a8597`, `#141416`. They are strays, not part of the system —
do not copy them into anything new. `--nx-ok: #047857` is the real success green.

The `:root` block also carries Tailwind's entire default palette (`--slate-*`,
`--gray-*`, `--zinc-*`, `--neutral-*`). That is the framework shipping its defaults,
not a brand decision. Ignore it.

---

<!-- read off the live site 29 Dec 2026, after Rafiul said the colours looked wrong -->

---

## Dashboard extension: two state colours (not on the live site)

Added 29 Dec 2026 by `th-ux`, run `2026-12-29-army-one-board-one-office-you-can-walk`
(qa-r3 CH12). nexxorex.com has no warning or failure colour, and an operations board needs
both. These two are the only colours outside the list above that Army chrome may use. They
live in `dashboard/app/globals.css` and are referenced as `var(--nx-warn)` / `var(--nx-fail)`,
never as raw hex. The full rules are in `design-system/army/MASTER.md` section 2.

```css
--nx-state-warn: #b45309;  /* alias --nx-warn. waiting, blocked, over-ETA. 5.02:1 on paper, 4.59 on tint, 4.24 on warm (no warn text on --nx-warm) */
--nx-state-fail: #b91c1c;  /* alias --nx-fail. escalated, failed. 6.47:1 on paper, 5.91 on tint, 5.47 on warm */
```

Measured with `node design-system/army/contrast.mjs` (WCAG 2.x relative luminance).
Colour is never the only signal: the state word is always beside it.
