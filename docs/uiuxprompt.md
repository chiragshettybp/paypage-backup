# UI/UX Design System Specification

> **This document is the single source of truth for the application's UI/UX.**
> It is a **portable design-system specification**: every value below is a real,
> measured value extracted from the reference implementation. An agent given only
> this file can rebuild or extend the product and produce a pixel-consistent UI.
>
> This is **not** a redesign brief. It documents what exists. Where the existing
> product is internally inconsistent, the inconsistency is recorded explicitly in
> §31 rather than silently normalised.

---

## Table of contents

1. [Design philosophy](#1-design-philosophy)
2. [Design tokens (quick reference)](#2-design-tokens-quick-reference)
3. [Color system](#3-color-system)
4. [Typography system](#4-typography-system)
5. [Spacing system](#5-spacing-system)
6. [Border & radius system](#6-border--radius-system)
7. [Shadow & elevation system](#7-shadow--elevation-system)
8. [Iconography](#8-iconography)
9. [Button system](#9-button-system)
10. [Input & form system](#10-input--form-system)
11. [Card & container system](#11-card--container-system)
12. [Navigation system](#12-navigation-system)
13. [Page layout system](#13-page-layout-system)
14. [Status, badge & data-display system](#14-status-badge--data-display-system)
15. [Feedback system — toasts, banners, modals, drawers](#15-feedback-system)
16. [Loading, empty & error states](#16-loading-empty--error-states)
17. [Images & media](#17-images--media)
18. [Motion & animation system](#18-motion--animation-system)
19. [Micro-interactions](#19-micro-interactions)
20. [Responsive design](#20-responsive-design)
21. [Mobile UX](#21-mobile-ux)
22. [Scrolling & overflow](#22-scrolling--overflow)
23. [Accessibility](#23-accessibility)
24. [Component inventory](#24-component-inventory)
25. [Composition patterns (recipes)](#25-composition-patterns-recipes)
26. [Themeable surfaces (per-tenant theming)](#26-themeable-surfaces-per-tenant-theming)
27. [Z-index & layering](#27-z-index--layering)
28. [Page archetypes](#28-page-archetypes)
29. [Copy & voice rules](#29-copy--voice-rules)
30. [Visual consistency rules](#30-visual-consistency-rules)
31. [Known inconsistencies (record, do not "fix" silently)](#31-known-inconsistencies-record-do-not-fix-silently)
32. [What must not change](#32-what-must-not-change)
33. [AI implementation rules](#33-ai-implementation-rules)
34. [Fidelity checklist](#34-fidelity-checklist)

---

## 1. Design philosophy

### 1.1 Style

A **calm, utilitarian, single-accent SaaS system** with a marketing surface layered
on top. The product UI is restrained to near-neutrality so that a single brand
colour (a bright lemon yellow, `#fef004`) carries all emphasis. Marketing pages
are permitted one expressive exception: a dark, editorial hero.

Reference the two coexisting modes explicitly — they are intentional:

| Surface | Mode | Character |
|---|---|---|
| Product UI (dashboard, admin, auth, checkout, settings) | **Light, neutral, high-density** | White cards on a near-white grey canvas, 1px hairline borders, tiny shadows |
| Storefront (tenant-branded) | **Theme-driven** | Per-creator colours drive header/accent/tabs; layout is fixed |
| Marketing (landing) | **Dark editorial hero + light body** | Near-black type, oversized extrabold headline, phone mockup, yellow glow |

### 1.2 Personality

- **Confident, not playful.** Rounded and friendly in shape, but never toy-like.
  Corners are 12–24px; buttons are fully pill-shaped. Copy is plain and factual.
- **Trust-first.** Data surfaces carry explicit provenance labels
  ("Authoritative" / "Derived" / "Ledger-derived") and money is always
  `tabular-nums`. This is a financial product; the UI performs its own audit.
- **Restrained motion.** 150–300ms only. Nothing bounces except two named
  marketing moments. Motion exists to explain state change, never to entertain.
- **Honest states.** Every async surface has a designed loading, empty and error
  state. Nothing renders a bare spinner over a blank page.

### 1.3 Density

Medium-to-high. This is an operations tool.

- Base body text 16/24, but most UI text is 14/20 (`text-sm`) or 12/16 (`text-xs`).
- Table cells are 12px uppercase headers + 14px body, 12px/16px cell padding.
- Card padding is 16px mobile → 24px desktop. Row padding 16px.
- Whitespace is used as **grouping**, not decoration: the canonical vertical
  rhythm between page sections is 24px (`.section-stack > * + *`).
- Marketing pages are the only place generous whitespace appears: 64px → 80px
  block padding per section.

### 1.4 Hierarchy model

1. **Accent yellow** = the single most privileged thing on screen (primary CTA,
   active nav item, selected tab pill, focus-adjacent brand moment).
2. **Size + weight** carry the rest. `font-extrabold` (800) is reserved for
   marketing display type only; in-product headings cap at `font-bold` (700).
3. **Elevation** is nearly flat. Cards sit at `shadow-sm`; the hover lift to
   `shadow-md` is the *only* depth cue for interactivity. Modals/drawers are the
   only genuinely raised surfaces.
4. **Muted text** (`--muted`) is the workhorse for all secondary copy — page
   descriptions, helper text, table headers, timestamps.

### 1.5 Modern vs. traditional

Modern in structure (CSS variables, token-driven, 8px grid, no image assets for
chrome), traditional in tone (serif-free, Inter everywhere, no gradients in the
product UI). Gradients and glows appear **only** in the landing hero
(`btn-sheen`, `qr-badge-halo`, mascot `drop-shadow`).

---

## 2. Design tokens (quick reference)

The complete machine-readable token file lives at `src/lib/design-tokens.ts`.
CSS custom properties live in `src/index.css` under `@theme` and `:root`.

```
SPACING      4 8 12 16 20 24 32 40 48 64 80 96        (base unit 4px)
RADIUS       6 8 12 16 20 24 9999
SHADOW       xs sm md lg xl
TYPE         12 14 16 18 20 24 30 36 48 60          (line-heights below)
WEIGHT       400 500 600 700 800
MOTION       fast 150ms · normal 200ms · slow 300ms
PRESS        subtle 0.99 · strong 0.96
STAGGER      40ms, capped at 5 items
BREAKPOINTS  640 · 768 · 1024 · 1280 · 1536
CONTAINERS   page 1152 · narrow 672 · form 896 · reading 768 · auth 448 · phone 390
```

### Breakpoints

Authored in `rem` (16px root) so they scale with user font size:

| Token | rem | px | Tailwind name |
|---|---|---|---|
| `sm` | 40rem | 640 | `sm:` |
| `md` | 48rem | 768 | `md:` |
| `lg` | 64rem | 1024 | `lg:` |
| `xl` | 80rem | 1280 | `xl:` |
| `2xl` | 96rem | 1536 | `2xl:` |

Also present from the component library: `420px` (min) and `40rem` (max) helpers.

### Container widths

| Name | rem | px | Use |
|---|---|---|---|
| `page` | 72rem | 1152 | App shell main + all marketing (single shared measure) |
| `narrow` | 42rem | 672 | Checkout, payment result, detail empty/error states |
| `form` | 56rem | 896 | Long settings forms |
| `reading` | 48rem | 768 | Legal articles |
| `auth` | 28rem | 448 | Auth column |
| `phone` | 390px | 390 | Storefront preview device frame |

**Rule:** app pages and marketing share the *same* 72rem measure so left and right
edges align across the whole product. Narrow/reading/auth are the only exceptions
and each is used for exactly one content class.

---

## 3. Color system

### 3.1 Architecture

Two layers, both required:

1. **Semantic layer** — `--background`, `--surface`, `--foreground`, `--muted`,
   `--border`, `--accent`, `--danger`, etc. **All product UI references this
   layer.** Never hardcode a hex in a component.
2. **Tenant/theme layer** — `--storefront-*` variables injected at runtime by the
   storefront theme provider. Scoped to the storefront subtree only.

Both layers are declared as `oklch()` for perceptual uniformity, with a light and
a dark block. **Light is the default and currently the only reachable mode**
(see §31).

### 3.2 Light mode — full table

| Token | oklch | ≈ hex | Role |
|---|---|---|---|
| `--background` | `97.02% 0.0015 225` | `#f4f5f6` | Page canvas |
| `--surface` | `100% 0.0008 225` | `#feffff` | Card / raised surface |
| `--surface-secondary` | `95.24% 0.0012 225` | `#eeeff0` | Inset fills, hover rows, skeleton wash |
| `--surface-tertiary` | `93.73% 0.0012 225` | `#e9eaeb` | Skeleton base, deepest inset |
| `--foreground` | `21.03% 0.0015 225` | `#181819` | Primary text |
| `--muted` | `55.17% 0.0030 225` | `#707273` | Secondary text, placeholders, table headers |
| `--border` | `90.00% 0.0015 225` | `#dddedf` | Card & input border |
| `--separator` | `92.00% 0.0015 225` | `#e3e5e5` | Dividers, nav borders |
| `--field-background` | `100% 0.0008 225` | `#feffff` | Input fill |
| `--field-foreground` | `21.03% 0.0015 225` | `#181819` | Input text |
| `--field-placeholder` | `55.17% 0.0030 225` | `#707273` | Placeholder |
| `--field-border` | `transparent` | — | Inputs are borderless; depth comes from shadow |
| `--default` | `94.00% 0.0015 225` | `#eaebec` | Secondary button fill, neutral chips |
| `--default-foreground` | `21.03% 0.0059 225` | `#16191a` | Text on `--default` |
| `--overlay` | `100% 0.0004 225` | `#ffffff` | Modal / drawer / popover surface |
| `--segment` | `100% 0.0015 225` | `#feffff` | Tab bar / segmented track |
| `--scrollbar` | `87.10% 0.0015 225` | `#d3d5d5` | Scrollbar thumb |
| `--focus` | `76.00% 0.1700 105` | `#c2b500` | Focus ring |
| `--accent` | `92.00% 0.1800 105` | `#f7ea3c` | **Brand** — primary CTA, active nav |
| `--accent-foreground` | `21.03% 0.0059 105` | `#191915` | Text on accent |
| `--success` | `73.29% 0.1941 147.35` | `#36c85a` | Success / positive |
| `--success-foreground` | `21.03% 0.0059 147.35` | `#171917` | Text on success |
| `--warning` | `78.19% 0.1590 68.87` | `#f9a22a` | Warning / pending |
| `--warning-foreground` | `21.03% 0.0059 68.87` | `#1a1815` | Text on warning |
| `--danger` | `65.32% 0.2335 22.28` | `#ff3549` | Error / destructive |
| `--danger-foreground` | `99.11% 0 0` | `#fcfcfc` | Text on danger |
| `--link` | `21.03% 0.0015 225` | `#181819` | Links are foreground-coloured, not blue |

### 3.3 Derived soft states (the `-soft` family)

Every status colour has a 15%-alpha soft fill plus a mixed foreground. These are
the workhorses for banners, chips, icon wells and stat-card icon chips.

| Token | Recipe | Approx |
|---|---|---|
| `--accent-soft` | `color-mix(in oklab, var(--accent) 15%, transparent)` | yellow @ 15% α |
| `--accent-soft-foreground` | `color-mix(in oklab, var(--accent) 70%, var(--foreground) 30%)` | olive `#a08a12`-ish |
| `--accent-soft-hover` | `… 20%, transparent` | yellow @ 20% α |
| `--danger-soft` | `color-mix(in oklab, var(--danger) 15%, transparent)` | red @ 15% α |
| `--danger-soft-foreground` | `… 70%, var(--foreground) 40%` (≈60/40 after normalisation) | deep red |
| `--success-soft` | `color-mix(in oklab, var(--success) 15%, transparent)` | green @ 15% α |
| `--success-soft-foreground` | `… 80%, var(--foreground) 60%` | deep green |
| `--warning-soft` | `color-mix(in oklab, var(--warning) 15%, transparent)` | amber @ 15% α |
| `--warning-soft-foreground` | `… 80%, var(--foreground) 70%` | brown |
| `--default-soft` | `color-mix(in oklab, var(--default) 50%, transparent)` | grey @ 50% α |
| `--default-soft-foreground` | `= var(--default-foreground)` | `#16191a` |
| `--border-secondary` | `color-mix(in oklab, var(--surface) 78%, var(--foreground) 22%)` | |
| `--border-tertiary` | `… 66% / 34%` | |
| `--separator-secondary` | `color-mix(in oklab, var(--surface) 85%, var(--foreground) 15%)` | |
| `--separator-tertiary` | `… 81% / 19%` | |

**Hover derivation rule:** every solid status colour has a `-hover` =
`color-mix(in oklab, <colour> 90%, <its-foreground> 10%)`. Pressed uses the same
value as hover. There are no bespoke hover hexes.

### 3.4 Brand ramp (yellow)

A full 50→950 yellow ramp is registered for charts, badges and illustrations.
**Step 500 is the single source of the brand colour.**

| 50 | 100 | 200 | 300 | 400 | **500** | 600 | 700 | 800 | 900 | 950 |
|---|---|---|---|---|---|---|---|---|---|---|
| `#ffffea` | `#ffffc2` | `#ffff63` | `#fff52a` | `#fdf02b` | **`#fef004`** | `#f5de00` | `#c7b800` | `#8f8500` | `#6b6300` | `#4a4400` |

### 3.5 Marketing-only neutral scale

The landing hero deliberately bypasses the semantic layer and uses a true
neutral (hue 0, chroma 0) scale. **Do not migrate this to semantic tokens** — the
contrast is intentional.

| Token | oklch | hex |
|---|---|---|
| `neutral-950` | `14.5% 0 0` | `#0a0a0a` — hero headline, CTA fill |
| `neutral-900` | `20.5% 0 0` | `#171717` — mobile hero headline, footer text |
| `neutral-800` | `26.9% 0 0` | `#262626` — phone chassis inner |
| `neutral-600` | `44.6% 0 0` | `#545454` — hero body copy |
| `neutral-100` | `92.2% 0 0` | `#e5e5e5` — QR badge border |

### 3.6 Gradients, transparency, blur, glow

Gradients are **forbidden in the product UI**. The five that exist:

| Name | Recipe | Where |
|---|---|---|
| `btn-sheen::after` | `linear-gradient(115deg, transparent 32%, rgb(255 255 255 / 0.22) 50%, transparent 68%)`, `translateX(-130%)` → `130%` on hover, 300ms | Primary marketing CTA only |
| `qr-badge-halo` | `radial-gradient(closest-side, rgb(250 204 21 / 0.22), rgb(250 204 21 / 0.07) 55%, transparent 78%)` + `blur(3px)`, `inset: -20px` | Landing QR badge idle aura |
| `qr-badge-scan` | `linear-gradient(to bottom, transparent, rgb(250 204 21 / 0.55), transparent)`, 16% height band | One-shot scan sweep on the QR badge |
| `qr-badge-flash` | `radial-gradient(circle at 50% 35%, rgb(255 255 255 / 0.95), transparent 70%)` | One-shot scan confirmation |
| `editor-canvas-bg` | `radial-gradient(color-mix(in oklab, var(--foreground) 10%, transparent) 1px, transparent 1px)` on `background-size: 1.5rem 1.5rem` | Storefront editor canvas (dotted grid) |

Additional transparency usage:

- **Frosted headers:** `bg-surface/90` + `backdrop-blur` (8px) — public navbar
  and app shell header. `backdrop-filter: blur(8px)`.
- **Frosted bottom nav:** `bg-surface/95` + `backdrop-blur`.
- **Overlays:** modal/drawer backdrops use the library default; sheets use an
  opacity transition that trails the panel by design.

### 3.7 Colour usage rules

1. One accent colour. If a new colour is needed, add a **token** first.
2. Status colour is only ever applied to: a status pill, a soft banner, an icon
   well, or text that *is* the status. Never as a large fill.
3. Money: `--foreground` by default, `--success` for credits, `--danger` for
   debits/refunds. Always `tabular-nums`.
4. Green is never used for "good news" copy in marketing — keep semantic colour
   inside data surfaces.

---

## 4. Typography system

### 4.1 Families

| Role | Stack |
|---|---|
| Everything | `"Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif` |

**Loading strategy** (in `index.html`):

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
```

Five weights only: 400 / 500 / 600 / 700 / 800. `display=swap`. No serif, no
monospace in chrome (`font-mono` appears only for raw config values, e.g. a
currency code chip).

### 4.2 The scale

Declared in `@theme`. **Size and line-height are a matched pair — never override
one alone.**

| Token | Size | Line height | Tracking | Weight(s) used | Typical role |
|---|---|---|---|---|---|
| `text-xs` | 12px | 16px | — | 500 / 600 | Table headers, helper text, labels, chips, timestamps |
| `text-sm` | 14px | 20px | — | 400 / 500 / 600 | **Default UI text.** Buttons, nav, inputs, card body |
| `text-base` | 16px | 24px | — | 400 / 600 | Card titles, field headings, body copy |
| `text-lg` | 18px | 28px | — | 700 | Logo wordmark, large numerals |
| `text-xl` | 20px | 28px | — | 700 | Section sub-headings |
| `text-2xl` | 24px | 32px | `-0.025em` | **700** | **Page `h1` (mobile)** |
| `text-3xl` | 30px | 36px | `-0.025em` | **700** | **Page `h1` (≥640px)** |
| `text-4xl` | 36px | 44px | `-0.025em` | 800 | Marketing hero (mobile→tablet) |
| `text-5xl` | 48px | 52px | `-0.025em` | 800 | Marketing hero (tablet) |
| `text-6xl` | 60px | 67.2px (`1.12`) | `-0.02em` | 800 | Marketing hero (desktop) — the largest type in the product |

### 4.3 Heading hierarchy

```css
h1, h2, h3, h4 { text-wrap: balance; letter-spacing: -0.02em; }
p             { text-wrap: pretty; }
```

- **Page `h1`** — `text-2xl font-bold leading-8 tracking-tight` →
  `sm:text-3xl sm:leading-9`. Always via the `PageHeader` component.
- **Section `h2`** — same scale (`text-2xl font-bold leading-8 sm:text-3xl sm:leading-9`).
- **Card `h2`/`h3`** — `text-base font-semibold leading-6 tracking-tight`.
- **Marketing hero `h1`** — `font-extrabold` (`800`) at `text-4xl`/`5xl`/`6xl`.
  The **only** place 800 is used for text.
- **Eyebrow / step label** — `text-xs font-semibold uppercase leading-4 tracking-wider` (0.05em).

### 4.4 Text utilities

| Utility | Value | Use |
|---|---|---|
| `tracking-tight` | `-0.025em` | All headings |
| `tracking-wide` | `0.025em` | Tab labels (`-0.01em` on `.t-tab`) |
| `tracking-wider` | `0.05em` | Uppercase eyebrows, source chips |
| `tracking-widest` | `0.1em` | Error-page status codes (`403`, `404`, `500`) |
| `tabular-nums` | — | **Mandatory** on all money, counts and figures |
| `truncate` | — | Single-line nav labels, table cells |
| `line-clamp-2` | — | Card descriptions, theme previews |

### 4.5 Truncation & wrapping

- Nav items, table cells, stat values: `truncate` (single line, ellipsis).
- Card descriptions: 2-line clamp.
- Paragraphs: `text-wrap: pretty` — no orphan words.
- Headings: `text-wrap: balance`.
- Body copy measure: `max-w-2xl` (42rem) for page descriptions, `max-w-md` (28rem)
  inside empty/error states, `max-w-xl` in the marketing CTA.

---

## 5. Spacing system

**Base unit 4px.** Tailwind's numeric scale is the spacing scale; the token file
documents the values the product actually uses.

```
0 · 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 · 80 · 96
```

The **only** non-4px-multiple values in the codebase are documented here as
intentional optical adjustments:

| Value | Where | Why |
|---|---|---|
| 6px (`gap-1.5`) | Chip internals, icon+label pairs, strength meter, stat-card icon→label | Optical gap for a 20px icon next to 12/14px text |
| 2px | `.t-tabs` gap, `.t-tabs-pill` border | Hairline separation inside a 3px-padded pill track |
| 3px | `.t-tabs` padding | Pill inset so the active pill floats inside the track |
| 10px | Radio dot inset | Centre alignment |
| 18px | Hero badge → phone gap | Optical |

### Canonical spacing recipes

| Context | Value | Implementation |
|---|---|---|
| Page gutters | 16 → 24 (≥640) → 32 (≥1024) | `.container-app`, `.shell-main`, `.container-marketing` |
| Vertical page rhythm | 24 between header / filters / content | `.section-stack > * + * { margin-top: 1.5rem }` |
| Card padding | `none` 0 · `sm` 16 · `md` 16/24 · `lg` 24/32 | `Card padding` prop |
| Card grid gap | 16 | `grid gap-4` |
| Stat grid gap | 16 | `gap-4` |
| Form field gap | 16 | `space-y-4` |
| Label → input | 0 (label is a block above) | Label then Input, no margin |
| Input → helper/error | 6 | `mt-1.5 text-xs` |
| Button row gap | 8 | `gap-2` in `PageHeader actions` |
| Button icon gap | 8 | `.button { gap: 8px }` |
| Chip internal gap | 2 | `.chip { gap: 2px }` |
| Nav item padding | 12 x 8, min-height 44 | `px-3 py-2 min-h-11` |
| Table cell padding | 16 x 12 | `px-4 py-3` |
| Modal padding | 24 | `.modal__dialog` |
| Modal footer gap | 8, margin-top 20 | `.modal__footer` |
| Marketing section padding | 64 → 80 (≥640) | `py-16 sm:py-20` |
| App shell main padding | 24 top / 16 x-gutter / **112 bottom on mobile** | `.shell-main` |
| Field reserve for errors | 16 min-height | `.field-error-reserve` |

**The 112px mobile bottom padding is mandatory** — it clears the fixed bottom
navigation bar. At ≥1024px the bottom nav is hidden and padding drops to 48px.

---

## 6. Border & radius system

### 6.1 Radius scale

| Token | Value | Assigned role |
|---|---|---|
| `rounded-sm` | 6px | Skeletons, tiny chips |
| `rounded-md` | 8px | Small controls, icon-only buttons, focus-ring fallback radius |
| `rounded-lg` | 12px | **Inputs**, list rows, small buttons, icon wells, editor frames |
| `rounded-xl` | 16px | **Cards**, link hover radius |
| `rounded-2xl` | 20px | Large cards, chips, empty/error states, store custom cards |
| `rounded-3xl` | 24px | **Buttons (pill-ish)**, hero panels, modal/drawer/popover/alert/badge/avatar |
| `rounded-full` | 9999px | Fully circular: avatars, icon buttons, dots, tab pills, status dots, QR badge |

### 6.2 Radius assignment rules

| Component | Radius | Note |
|---|---|---|
| Button (all variants/sizes) | **24px** (`--radius-3xl`) | Reads as a soft pill without being fully round |
| Chip | 20px (`--radius-2xl`); `sm` shrinks padding only | |
| Input / Select / Textarea | **12px** | `--field-radius: 0.75rem` |
| Card | **16px** | |
| Empty / Error state | 20px | |
| Modal / Drawer / Popover / Alert | 24px | `min(32px, var(--radius-3xl))` |
| Nav item | 12px | |
| Nav section label | 0 | |
| Table wrapper | 16px | |
| Sidebar | 0 (flush) | |
| Icon well (stat card, step icon) | 12px | |
| Icon-only circular button | full | 44px box |
| Avatar | 24px (40px box) | |
| Status dot | full (6px) | |
| Strength meter segment | full (4px tall) | |
| Skeleton | 6px | |
| Storefront product card image | 12px | |

### 6.3 Borders

| Token | Light value | Use |
|---|---|---|
| `--border` | `oklch(90% 0.0015 225)` ≈ `#dddedf` | Card border, input border, outline button |
| `--separator` | `oklch(92% 0.0015 225)` ≈ `#e3e5e5` | Dividers, sticky header bottom, sticky nav bottom, tab pill border |
| `--field-border` | `transparent` (width 0) | **Inputs have no visible border** — depth comes from `--field-shadow` |
| `--border-secondary` | surface 78% / fg 22% | Secondary outlines |

- Global `--border-width: 1px`. There are **no 2px borders** in the product.
- Input borders are `1px solid transparent` — the visual edge is the field shadow.
- Dividers inside lists are `border-t border-separator` on the *following* element,
  never a standalone `<hr>`.

---

## 7. Shadow & elevation system

Restrained, single light source, slate-tinted (`rgb(16 24 40)`).

| Level | Token | Value | Applied to |
|---|---|---|---|
| **0** | `shadow-none` | `none` | Flat elements, table cells, inputs (use field shadow) |
| **1** | `shadow-xs` | `0 1px 2px 0 rgb(16 24 40 / 0.05)` | Icon-only buttons, tiny chips, `ThemePreview` accent dot |
| **2** | `shadow-sm` | `0 1px 3px 0 rgb(16 24 40 / 0.08), 0 1px 2px -1px rgb(16 24 40 / 0.08)` | **Cards at rest**, table wrapper, alert, empty/error state, marketing CTA panel |
| **3** | `shadow-md` | `0 4px 8px -2px rgb(16 24 40 / 0.1), 0 2px 4px -2px rgb(16 24 40 / 0.06)` | **Card hover / focus lift**, editor drag ghost |
| **4** | `shadow-lg` | `0 12px 24px -8px rgb(16 24 40 / 0.14), 0 4px 8px -4px rgb(16 24 40 / 0.06)` | Popovers, dropdowns, large hover |
| **5** | `shadow-xl` | `0 20px 40px -12px rgb(16 24 40 / 0.18)` | Modals, drawers, hero CTA hover |

Library-internal elevations (inherited, do not restate):

| Token | Light value | Applied to |
|---|---|---|
| `--field-shadow` | `0 2px 4px 0 #0000000a, 0 1px 2px 0 #0000000f, 0 0 1px 0 #0000000f` | **Every input, select, textarea** |
| `--surface-shadow` | `0 2px 4px 0 #0000000a, 0 1px 2px 0 #0000000f, 0 0 1px 0 #0000000f` | HeroUI Card / Alert (overridden by `.card`) |
| `--overlay-shadow` | `0 2px 8px 0 #0000000f, 0 -6px 12px 0 #00000008, 0 14px 28px 0 #00000014` | **Modals, drawers, popovers** |

Marketing-only shadows: `.iphone-chassis` (layered 1px/3.5px/5px rings + two
drop shadows), `.qr-badge-shadow` (`0 20px 40px -8px rgba(0,0,0,.18)` +
`0 6px 16px -4px rgba(0,0,0,.08)`).

**Rules:** never skip a level. Cards rest at `sm` and lift to `md` on hover — that
is the entire interactive depth vocabulary. Only modals/drawers/popovers reach
`overlay-shadow`/`xl`.

---

## 8. Iconography

| Property | Value |
|---|---|
| Library | **lucide-react** (MIT, tree-shakeable) — outline style |
| Stroke width | **`1.75`** for all navigation + app-shell icons |
| Sizes used | 12, 14, 16, 18, 20, 24, 32, 40, 48, 56px |
| Default colour | `currentColor` |
| Alignment | Inline in flex rows; `shrink-0` on every icon inside a text row |
| Filled icons | **None.** All icons are outlined. The QR code SVG is custom (`shapeRendering="crispEdges"`, `fill="black"` on white) |

### Size map

| Size | Class | Use |
|---|---|---|
| 12px | `size-3` | Requirement-check marks |
| 14px | `size-3.5` | Requirement-check marks |
| 16px | `size-4` | Button icons, banner icons, link icons |
| 18px | `size-4.5` | **Nav icons (sidebar + bottom nav + sheet)** |
| 20px | `size-5` | Feature/step icons inside 40px icon wells |
| 24px | `size-6` | Empty/error state icons inside 44px circles |
| 32px | `size-8` | Payment-failure alert icon |
| 40px | `size-10` | Storefront preview device |
| 48px | `size-12` | Storefront-unavailable icon |
| 56px | `size-14` | Error-page icon well |

### Rules

1. `strokeWidth={1.75}` is the app's icon weight. Do not mix 1.5 / 2 / default.
2. **Decorative icons get `aria-hidden="true"`.** Only icon-*only* buttons carry
   an `aria-label`.
3. Icon+label pairing gap: 8px inside buttons (`gap: 8px` on `.button`), 6px
   elsewhere (`gap-1.5`) for optical balance with 12/14px text.
4. Icon wells: 40px box, `rounded-xl`, `bg-accent-soft text-accent-soft-foreground`
   (or `-danger-soft text-danger` in error states).
5. Status dots are 6px (`size-1.5`) circles, not icons.

---

## 9. Button system

All buttons are pill-shaped (`border-radius: 24px`), `display: inline-flex`,
`width: fit-content`, `white-space: nowrap`, `gap: 8px`, `user-select: none`,
`-webkit-tap-highlight-color: transparent`.

### 9.1 Sizes

**Heights are responsive - buttons are 4px taller below 768px.** This is
measured behaviour, verified in a browser at 375/639/640/767/768/1024/1280px.

| Size | Height `<768px` | Height `>=768px` | Padding-x | Font | Line height | Icon `<640px` | Icon `>=640px` | Press scale |
|---|---|---|---|---|---|---|---|---|
| `sm` | **36px** | **32px** | 12px | 14px | 20px | 16px | 16px | `scale(0.98)` |
| `md` (default) | **40px** | **36px** | 16px | 14px | 20px | 20px | 16px | `scale(0.97)` |
| `lg` | **44px** | **40px** | 16px | 16px | 24px | 20px | 16px | `scale(0.96)` |
| icon-only | = height | = height | 0 | — | — | 16px | 16px | — |
| full-width | = height | = height | 16px | — | — | — | — | — |

Source of truth:

```css
.button                { height: calc(var(--spacing) * 10); }  /* 40px */
@media (min-width: 48rem) { .button { height: calc(var(--spacing) * 9); } }  /* 36px */
.button--sm            { height: calc(var(--spacing) * 9); padding-inline: calc(var(--spacing) * 3); }
@media (min-width: 48rem) { .button--sm { height: calc(var(--spacing) * 8); } }  /* 32px */
.button--lg            { height: calc(var(--spacing) * 11); font-size: var(--text-base); }
@media (min-width: 48rem) { .button--lg { height: calc(var(--spacing) * 10); } }  /* 40px */
```

Icons inside a button follow their own breakpoint: 20px below 640px, 16px from
640px up. `sm` is pinned to 16px at every width.

**There is no `md` class.** `md` *is* the base `.button` rule, so
`class="button button--md"` silently does nothing. Do not write `--md`.

**Press scale:** the base rule is `transform: scale(0.97)`; `sm` overrides to
`0.98` and `lg` to `0.96`. The base `.button` transitions `transform` over
250ms with the smooth easing, and background/shadow over 100ms.

**Floor overrides in use:** `min-h-11` (44px) on header/navbar/toolbar buttons;
`min-h-12` (48px) on auth form submits; `size-10`/`size-11` (40/44px) on
icon-only buttons. A `min-h-*` floor is what keeps a button at 44px on desktop
once the responsive height shrinks. Always prefer the size prop plus a
`min-h-*` floor rather than a one-off height.

### 9.2 Variants

| Variant | Background | Text | Border | Hover bg | Use |
|---|---|---|---|---|---|
| `primary` | `--accent` | `--accent-foreground` | none | `--accent-hover` (accent 90% + fg 10%) | **The** main CTA. One per view. |
| `secondary` | `--default` | `--accent-soft-foreground` | none | `--default-hover` | Secondary action, cancel, neutral emphasis |
| `tertiary` | `--default` | *inherits `currentColor`* | none | `--default-hover` | Tertiary / low emphasis; confirm-dialog cancel |
| `ghost` | transparent | `--default-foreground` | none | `--default` | Navbar links, inline actions, dialog close |
| `outline` | transparent | `--default-foreground` | 1px `--border` | `color-mix(in srgb, var(--default) 60%, transparent)` | Bordered secondary |
| `danger` | `--danger` | `--danger-foreground` | none | `--danger-hover` | Destructive confirm |
| `danger-soft` | `--danger-soft` | `--danger-soft-foreground` | none | `--danger-soft-hover` | Destructive but reversible (archive, hide) |

All buttons: `box-shadow: none` at rest.

`tertiary` is the only variant that sets **no** `--button-fg`, so its label
inherits `currentColor` from the surrounding text. That is why it reads as
"quieter" than `secondary` even though both fill with `--default`. Do not
"fix" it by adding `--button-fg`.

Supporting values behind the hover column:

- `--accent-hover` → `color-mix(in oklab, var(--accent) 90%, var(--accent-foreground) 10%)`
- `--default-hover` → `color-mix(in oklab, var(--default) 90%, var(--default-foreground) 10%)`
- `--danger-hover` → `color-mix(in oklab, var(--danger) 90%, var(--danger-foreground) 10%)`
- `--danger-soft` → `color-mix(in oklab, var(--danger) 15%, transparent)`
- `--danger-soft-hover` → `--danger-soft` @ 24%
- `--accent-soft-foreground` → `color-mix(in oklab, var(--accent) 70%, var(--foreground) 30%)`

Every one of these has a `var(--token)` fallback for engines without
`color-mix()`. Pressed background always equals the hover background -
`--button-bg-pressed` mirrors `--button-bg-hover` in all seven variants, so
"pressed" is communicated by scale and nothing else.

### 9.3 States

| State | Treatment |
|---|---|
| Hover | Background → `--*-hover`; no shadow change |
| Active/pressed | `transform: scale(0.96–0.98)` per size |
| Focus-visible | `outline: 2px solid var(--focus); outline-offset: 2px` |
| Disabled | `opacity: 0.5` (`--disabled-opacity`), `pointer-events: none` on labels, `cursor: not-allowed` |
| Loading | `isPending` — button enters pending state, keeps its width, shows an inline spinner, label stays for context. **Never** swap the button for a spinner. |
| Icon-only | Fixed square box, centred icon, must have `aria-label` |

### 9.4 App-level button utilities

| Utility | Effect |
|---|---|
| `.press-subtle` | `active: scale(0.99)` — cards, rows, nav links |
| `.press-strong` | `active: scale(0.96)` — icon-only buttons, bottom nav, carousel arrows |
| `.press-spring` | `hover: translateY(-2px) scale(1.02)`; `active: translateY(0) scale(0.96)`, spring curve — **marketing CTA only** |
| `.btn-sheen` | Sheen sweep on hover, 300ms — **marketing CTA only** |
| `.transition-standard` | The canonical multi-property transition (see §18) |

### 9.5 Link buttons

Links are `foreground`-coloured, `font-medium`, `text-decoration: none`,
`text-underline-offset: 4px`, `text-decoration-thickness: 1.5px`, radius 16px.
Inline text links (footer, auth footer, recovery links) use:

```css
font-weight: 600;
color: var(--foreground);
text-decoration: underline;
text-decoration-color: var(--border);
text-underline-offset: 4px;
/* hover */ text-decoration-color: var(--foreground);
```

`.link-comfort` adds `min-height: 44px` + `inline-flex` to text-only links so
they meet the touch-target minimum **without changing visual size**.

---

## 10. Input & form system

### 10.1 Text input

| Property | Value |
|---|---|
| Height | **40px below 640px, 36px from 640px** (8px block padding + 24/20px line box) |
| Border width | **0px** - `border-width: var(--border-width-field)` resolves to 0 because `--field-border` is `transparent`. The field is *not* a 1px box. |
| Minimum touch height | 44px via `min-h-11` on any standalone field |
| Padding | 12px inline, 8px block |
| Radius | **12px** (`--field-radius`) |
| Background | `--field-background` = `#feffff` |
| Border colour | `--field-border` = **transparent** (width 0, so invisible either way) |
| Depth | `--field-shadow` (see §7) - this is what makes the field visible |
| Font | 16px/24px below 640px, **14px/20px from 640px** (`.input` steps down at `min-width: 40rem`) |
| Placeholder | `--field-placeholder` ~ `#707273` |
| Focus | `outline: 2px solid var(--focus); outline-offset: 2px` |
| Invalid | `is-invalid` → danger border/ring; message below in danger |
| Disabled | `opacity: 0.5` |
| Motion | `background-color`/`border-color` 150ms, `box-shadow` ease-out 150ms |

Two separate mobile adjustments stack on the same element:

1. `.input` itself drops to `text-sm` (14px) at `min-width: 40rem`.
2. A global `@media (max-width: 40rem)` floor lifts every field back to
   `font-size: max(1em, 16px)` so iOS Safari never auto-zooms (see §20.5).

Net result: 16px text and a 40px-tall field on phones, 14px text and a 36px
field from 640px up. Do not "fix" the 16px phone value - it is deliberate.

### 10.2 Field anatomy

```html
<label class="text-sm font-medium leading-5 text-foreground">Label<span class="text-danger"> *</span></label>
<input class="..." />
<p class="mt-1.5 text-xs leading-4 text-muted">Helper text</p>          <!-- OR -->
<p id="{id}-error" role="alert" class="mt-1.5 text-xs font-medium leading-4 text-danger">Error</p>
```

- Required marker is a space + `*` in `--danger`, `aria-hidden`.
- **Helper and error are mutually exclusive** — error replaces helper.
- `.field-error-reserve { min-height: 16px }` on fields with inline validation so
  appearing errors never shift layout.
- `endAdornment` renders in an absolutely-positioned right slot with `pr-10` on
  the input and `pr-1.5` on the wrapper.

### 10.3 Select

| Property | Value |
|---|---|
| Min height | 36px (`min-height: calc(var(--spacing) * 9)`) |
| Padding | 12px inline, 8px block |
| Radius | 12px |
| Background / border / shadow | Same as input |
| Font | 14px / 20px |
| Trigger transition | `background-color .15s var(--ease-smooth), border-color .15s, box-shadow .15s var(--ease-out)` |
| Custom chevron | App-drawn (not native) — always render one |

Filter-bar selects in data views: `h-11` (44px), `min-w-40`, `w-full`, label above
in a `flex flex-col gap-1.5` wrapper, with a leading `<option value="">All</option>`.

### 10.4 Textarea

- Rows default 4.
- Label row is `flex items-baseline justify-between` so a character counter
  (`{len}/{max}`, `text-xs tabular-nums text-muted`) sits right-aligned on the
  same baseline as the label.
- Same radius/background/border/shadow as input.

### 10.5 Password input

`FormField` with a right `endAdornment` icon-only ghost button
(`min-h-10 min-w-10`, 16px `Eye`/`EyeOff`), `aria-label` toggling between
"Show password" / "Hide password".

### 10.6 Search input

```html
<div class="relative w-full max-w-xs">
  <input type="search" role="searchbox" aria-label="Search …"
         class="… pl-9 pr-9" />
  <!-- 16px search icon absolutely positioned left -->
  <!-- clear button absolutely positioned right, aria-label="Clear search" -->
</div>
```

**300ms debounce** on every search input. Value is `.trim()`-ed before dispatch.

### 10.7 Checkbox, radio, switch

| Control | Layout | Notes |
|---|---|---|
| Checkbox | `flex flex-col gap-4px`, label below or beside | `accent` colour; never a custom-drawn box |
| Radio | same | Same |
| Switch | `flex flex-col items-start gap-4px` | Track `--default`, on-state `--accent` |
| Slider | track `--default`, filled `--accent` | — |

All three: `cursor: pointer`, `-webkit-tap-highlight-color: transparent`, and
`gap: var(--spacing)` between control and label.

### 10.8 Form layout

- Vertical form: `space-y-4` (16px between fields).
- Two-column field row: `grid gap-4 sm:grid-cols-2`.
- Submit button: `fullWidth` + `min-h-12` + `rounded-xl` + `text-sm font-semibold`.
- Required-asterisk convention and the error/helper exclusivity rule apply to
  every form in the product, including admin forms.

### 10.9 Validation

| Type | Presentation |
|---|---|
| Client field error | Inline, `--danger`, 12px/16px, `role="alert"`, `aria-describedby` |
| Form-level / server error | `Alert` with `status="danger"`, `Alert.Indicator` + description |
| Destructive confirm requiring typing | See §15.3 |
| Field-level success | Green text only (e.g. `Creator keeps ₹…`); no green border |
| Password strength | 4-segment meter + 5-item requirement checklist, `aria-live="polite"` |

---

## 11. Card & container system

### 11.1 The `.card` primitive

```css
.card {
  background-color: var(--surface);   /* #feffff */
  border: 1px solid var(--border);    /* #dddedf */
  border-radius: var(--radius-xl);    /* 16px */
  box-shadow: var(--shadow-sm);
}
```

**Inherited library behaviour (do not fight it):** `.card` is
`display: flex; flex-direction: column; gap: 12px; position: relative;`.
This is why cards lay out their children in a 12px vertical stack for free.

### 11.2 Padding variants

| Prop | Classes | Mobile | `>=640px` | Use |
|---|---|---|---|---|
| `none` | *(none)* | **16px** | **16px** | Card that manages its own inner padding (list cards, tables) |
| `sm` | `p-4` | 16px | 16px | Dense cards, filter panels |
| `md` *(default)* | `p-4 sm:p-6` | 16px | **24px** | The default. Feature cards, forms, settings |
| `lg` | `p-6 sm:p-8` | 24px | **32px** | Hero panels, spacious detail cards |

> **`padding="none"` does not produce 0px.** It emits no padding class, so the
> library's base `.card { padding: calc(var(--spacing) * 4) }` (16px) survives -
> the app's `.card` rule never resets padding. Verified in a browser: a bare
> `class="card"` computes to `padding: 16px`. If you genuinely need a flush
> card, add `p-0` explicitly; that is the only thing that wins.

**Radius and shadow are also owned by `.card`, not by a size prop.** Do not
pass `rounded-*` to `<Card>`: the app's `.card` rule sits in `@layer utilities`
*after* every `rounded-*` utility, so `<Card className="rounded-2xl">` still
renders **16px**. Verified: `class="card rounded-2xl"` → `border-radius: 16px`.
Reach for a wrapper element if a card genuinely needs a different radius.

### 11.3 Interactive cards

`.card-hover` adds:

| State | Treatment |
|---|---|
| Rest | `shadow-sm`, `--border` |
| Hover | `shadow-md`, border → `--separator` |
| **Focus-visible / focus-within** | **Identical to hover** — keyboard parity is mandatory |
| Active | `transform: scale(0.99)` |
| Transition | `box-shadow / transform / border-color`, 200ms, `--motion-ease` |

### 11.4 Card anatomy

```
┌─ Card padding=md ─────────────────────┐
│ Header row   [icon well 40px] Title   │  ← flex items-start justify-between gap-4
│                              [actions]│
│ Subtitle / description (text-sm muted)│
│ ────────────────────────────────────  │  ← border-t border-separator, or space-y
│ Body rows                              │
│ ────────────────────────────────────  │
│ Footer        [meta]      [buttons]   │  ← text-xs muted left, actions right
└────────────────────────────────────────┘
```

### 11.5 Other containers

| Container | Treatment |
|---|---|
| Table wrapper | `overflow-x-auto rounded-xl border border-border bg-surface shadow-sm` |
| Section | No chrome — vertical rhythm only (24px stack) |
| Panel (settings) | `Card padding=lg` + `SettingsSection` header + rows + optional save bar |
| Key/value row | `flex items-center justify-between gap-4 py-3` + `border-t border-separator` on subsequent rows; label `text-sm text-muted`, value `text-sm font-medium text-foreground` |
| Stat card | `card p-5` — see §14.2 |
| Empty / Error | See §16 |
| Editor canvas | `editor-canvas-bg` dotted grid, `--surface-secondary` base |

---

## 12. Navigation system

### 12.1 App shell (creator dashboard + admin)

One shell serves both. Anatomy:

```
┌────────────────────────────────────────────────────────┐
│ ┌──────────┬─────────────────────────────────────────┐ │
│ │          │ Header  h-16  sticky z-20  blur         │ │
│ │ Sidebar  ├─────────────────────────────────────────┤ │
│ │ w-64     │ [VerifyEmailNotice]                     │ │
│ │ fixed    │ Main  .shell-main                       │ │
│ │ z-30     │                                         │ │
│ └──────────┴─────────────────────────────────────────┘ │
│ BottomNav  fixed bottom z-40  (lg:hidden)              │
└────────────────────────────────────────────────────────┘
```

| Element | Spec |
|---|---|
| Sidebar | `fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-separator bg-surface lg:flex` |
| Sidebar logo row | `flex h-16 items-center px-5` |
| Content offset | `lg:pl-64` |
| Header | `sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-separator bg-surface/90 px-4 backdrop-blur sm:px-6` |
| Header left | Mobile: 44px menu button + mark-only logo. Desktop: nothing (sidebar has the logo). |
| Header right | `flex items-center gap-2` — header actions + `ProfileMenu` |
| Main | `.shell-main` → `max-width: 1152px; padding: 24px 16px 112px` (→ `24/112/48` at ≥1024px) |

### 12.2 Nav item

```
height  ≥44px (min-h-11)
padding 12px x 8px  (px-3 py-2)
radius  12px
gap     10px (gap-2.5)
icon    18px, strokeWidth 1.75, shrink-0
text    14px / 20px
label   truncate
```

| State | Text | Background | Weight |
|---|---|---|---|
| Active | `--accent-soft-foreground` | `--accent-soft` | **600** |
| Rest | `--muted` | transparent | 500 |
| Hover | `--foreground` | `--surface-secondary` | 500 |
| Pressed | `transform: scale(0.99)` | | |
| Focus | `outline: 2px solid var(--focus); offset 2px` | | |

`aria-current="page"` on the active item. Nav section labels:
`px-3 pb-1 text-xs font-semibold uppercase leading-4 tracking-wider text-muted`.
Sections are separated by 20px (`space-y-5`); the nav list itself scrolls.

### 12.3 Nav registry shape

Navigation is data-driven, not hardcoded:

```ts
interface NavItem     { key; label; to; icon: LucideIcon; view?: string }
interface NavSection  { label: string; items: NavItem[] }
```

Four lists per shell: `sections` (sidebar), `mobileItems` (bottom bar),
`moreItems` (bottom sheet), plus `brandTo` and `moreTitle`.

Active resolution: a dashboard item is active when the `view` query param equals
its `view` (defaulting to `overview`), **or** when the pathname is
`/admin/<view>` / `/dashboard/<view>` — so detail routes keep their parent lit.

### 12.4 Mobile bottom navigation

```
position  fixed inset-x-0 bottom-0 z-40 lg:hidden
bg        bg-surface/95 + backdrop-blur
border    border-t border-separator
inner     mx-auto flex max-w-lg items-stretch justify-between
          px-3 pt-1.5 pb-[env(safe-area-inset-bottom)]
```

Each item:

```
min-h-14 (56px) · flex-1 · flex flex-col items-center justify-center gap-1
px-1 py-1.5 · rounded-xl · text-xs/4 · truncate
icon well: h-6 min-w-12 rounded-full px-4
```

| State | Icon well | Text |
|---|---|---|
| Active | `bg-accent-soft` + `--accent-soft-foreground` icon | `--foreground`, **600** |
| Rest | transparent | `--muted`, 500 |
| Pressed | `transform: scale(0.96)` (`.press-strong`) | |

Always exactly **4 items + a "More" button** = 5 columns. The More button is a
`<button>` with `aria-haspopup="dialog"` and `aria-expanded`.

### 12.5 Mobile "More" bottom sheet

- `Drawer.Content placement="bottom"`, `Drawer.Handle`, `Drawer.Header`
  (heading + inline close trigger, `size-11 rounded-full`), `Drawer.Body`.
- Dialog: `padding: 0`, `max-height: 80vh`, `transform-origin: bottom center`.
- Handle padding `12px 0 4px`; header `4px 16px 4px`; heading `14px/20px 600,
  -0.01em`; body `padding: 4px 12px max(env(safe-area-inset-bottom), 12px)`.
- Sheet items: `min-h-12`, `px-3 py-2.5`, `rounded-lg`, 18px icon,
  `group-active:translate-x-0.5 group-active:scale-[0.99]`, icon `group-active:scale-110`.

### 12.6 Mobile navigation drawer (left)

- `Drawer.Dialog.drawer__dialog--app-nav`: `padding: 0`,
  `width: min(78vw, 320px)`, `max-width: 85vw`, flex column.
  → ~281px at 360vp, ~304px at 390vp, capped 320px at 430vp+.
- Own header row `h-14` with logo + 40px close button; scrollable body
  (`px-2 pt-2 pb-[max(env(safe-area-inset-bottom), 8px)]`); compact nav spacing
  (`space-y-4`).

### 12.7 Public navbar

```
sticky top-0 z-30 border-b border-separator bg-surface/90 backdrop-blur
inner: .container-marketing flex h-16 items-center justify-between gap-4
```

- Logo left (mark + `text-lg font-bold tracking-tight` wordmark).
- Right: ghost "Log in" (hidden < 640px) + primary "Get started", or
  ghost "Dashboard" + `ProfileMenu` when signed in.
- A `skeleton-wash h-11 w-28 rounded-full` stands in while auth resolves.

### 12.8 Profile menu

A 44px round trigger (`rounded-full border shadow-xs press-strong`) with a
44px avatar image, opening a `Dropdown`. The signed-out variant is a 44px round
`--neutral-950` button containing a white glyph.

### 12.9 Tabs (the sliding pill)

A measured pill, not a static background. Structure:

```
.t-tabs            inline-flex items-center gap-2px
                   padding: 3px · radius: 9999px · background: --surface-secondary
.t-tabs-scroll     max-width:100% · overflow-x:auto · overscroll-behavior-x:contain
                   scrollbar hidden
.t-tabs-pill       absolute, top:3px, height:40px (44px on lg)
                   1px solid --separator · background: --surface
                   box-shadow: 0 1px 2px color-mix(in oklab, var(--foreground) 8%, transparent)
                   pointer-events: none · will-change: transform, width
                   transitions transform + width
.t-tab             z-1 · min-height 40px · padding: 4px 14px · radius 9999px
                   14px/20px 500, -0.01em, nowrap
                   inactive: --muted · active & hover: --foreground
```

**Critical:** the pill is the only element that moves. Tab labels transition
**colour only**.

| Modifier | Change |
|---|---|
| `.t-tabs-lg` | height 44px, padding-x 16px, label **12px/16px** |
| `.t-tabs-storefront` | transparent track; pill uses `--storefront-tab-active-bg` / border same / no shadow; text uses storefront tokens |

Keyboard: `role="tablist"`, roving `tabIndex` (selected = 0, rest = -1),
`ArrowLeft/Right` move + focus, `Home`/`End` jump, `preventDefault` on handled
keys, modifier keys ignored. A `ResizeObserver` + `resize` listener re-snaps the
pill with transitions disabled.

### 12.10 Breadcrumbs

Back-links only. Pattern:
`inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground`
with a 16px `ChevronLeft`, plus `focus-visible` ring and `.link-comfort` for
touch. Used at the top of every detail page.

---

## 13. Page layout system

### 13.1 Standard app page

```html
<main class="shell-main">
  <div class="space-y-6">
    <PageHeader title="…" description="…" actions={…} />
    <PageMetaBar sources={…} />
    <FilterBar … />              <!-- data views only -->
    <DataTable … />              <!-- or list, or card grid -->
  </div>
</main>
```

- Page-level vertical rhythm: **24px** between header / meta bar / filters /
  content. Use `.section-stack` or `space-y-6` consistently — not ad-hoc margins.
- `PageHeader` collapses to a column below 640px, actions wrap below the title.

### 13.2 Layout patterns

| Pattern | Implementation |
|---|---|
| Full-width page | `.shell-main` / `.container-marketing` (1152px) |
| Centered narrow page | `.page-narrow` (672px) + `.page-pad-comfort` (32/48) |
| Airy state page | `.page-pad-airy` (48/64) — empty & error results |
| Dashboard | `max-w-6xl` → `PeriodSelector` → stats grid → `lg:grid-cols-3` (2fr content + 1fr rail) |
| Sidebar + content | App shell (sidebar 256px + sticky header 64px) |
| Stat grid | `grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5` |
| Card grid | `grid gap-4 sm:grid-cols-2 xl:grid-cols-3` (theme library) · `md:grid-cols-2 xl:grid-cols-3` (activity panels) |
| 3-step list | `grid gap-4 md:grid-cols-3` |
| Data table | Full-bleed inside `overflow-x-auto` rounded container |
| Form page | `.container-app` + `max-w-3xl`/`max-w-6xl` inner, `space-y-6` |
| Auth page | `min-h-screen`, `max-w-md` (28rem) centred column, `p-5 sm:p-6` card |
| Reading page | `.page-narrow` or `max-w-3xl` (48rem), `prose`-like `space-y-8` |
| Editor (viewport-locked) | `fixed inset-0 z-50 flex flex-col overflow-hidden`, body scroll locked |

### 13.3 Vertical rhythm rules

| Level | Value |
|---|---|
| Between page sections | 24px |
| Between cards in a grid | 16px |
| Inside a card | 12px (inherited `.card` gap) |
| Label → control | 0 |
| Control → helper | 6px |
| Between form fields | 16px |
| Between table rows | 0 (padding does the work) |
| Marketing sections | 64 → 80px |

### 13.4 Alignment

- All full-width containers share the 1152px measure so page edges align.
- Text is left-aligned everywhere except marketing sections and status pages.
- Numerals, money and counts are always `tabular-nums` and right-aligned in
  tables (`text-right`).
- Actions are right-aligned in page headers and card footers.

---

## 14. Status, badge & data-display system

### 14.1 Status pill

HeroUI `Chip variant="soft"` with a manual coloured dot. The dot — not the
library `color` prop — is the primary signal.

```
Chip  : radius 20px · padding 8px 2px · font 12px/20px · weight 500 · gap 2px
Label : inline-flex items-center gap-1.5 text-xs font-medium leading-4
Dot   : size-1.5 (6px) rounded-full shrink-0
```

| Tone | Chip colour | Dot class | Meaning |
|---|---|---|---|
| `green` | `success` | `bg-success` | Active, paid, confirmed, published, captured, approved |
| `amber` | `warning` | `bg-warning` | Pending, draft, reserved, awaiting action |
| `red` | `danger` | `bg-danger` | Failed, suspended, archived-with-error, refunded, rejected |
| `blue` | `accent` | `bg-accent` | Informational, ledger-derived, admin, promoted |
| `slate` | `default` | `bg-muted` | Neutral, inactive, unknown, adjustment |

**Unknown status values fall back to `slate`** — never render a blank chip.

Domain tone maps that exist in the product:

| Domain | Mapping |
|---|---|
| Payments | `captured`→green · `created`/`pending`/`authorized`→amber · `failed`→red · `refunded`→red · `unknown`→slate |
| Orders | `paid`→green · `pending`→amber · `failed`/`refunded`→red |
| Bookings | `confirmed`→green · `pending`→amber · `cancelled`→red |
| Withdrawals | `approved`/`completed`→green · `pending`→amber · `rejected`→red |
| Products | `active`→green · `draft`→amber · `archived`→red |
| Sessions | `active`→green · `inactive`→amber · `archived`→red |
| Creators | `active`→green · `suspended`→red · role `admin`→blue / `creator`→slate |
| Storefront visibility | `visible`→green · `hidden`→amber |
| Themes | `published`→green · `draft`→amber · `archived`→slate |
| Ledger entries | `sale`→green · `withdrawal`→blue · `withdrawal_reversal`→amber · `adjustment`→slate |
| Reconciliation | `open`→amber · `resolved`→green · `dismissed`→slate |

### 14.2 Stat card

```
.card.p-5
  row:  [icon well 40px rounded-xl bg-accent-soft text-accent-soft-foreground]  [label text-sm text-muted]
  value: text-2xl font-bold leading-8 tabular-nums
  hint:  text-xs text-muted
  source chip: rounded-full border border-separator/70 bg-surface-secondary
               px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider
```

The **source chip is mandatory** on financial stat cards. Two values:

| Chip | Dot | Text | Use |
|---|---|---|---|
| Authoritative | `--success` | "Authoritative" | Read from the ledger/payment record |
| Derived | `--warning` | "Derived" / "Ledger-derived" | Computed |

### 14.3 Provenance meta bar

A single row beneath the page header stating where the numbers came from.

```
flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted
item: [6px dot: bg-success | bg-warning] [label] [optional <time>]
```

Dot colour encodes authority: green = authoritative, amber = derived.

### 14.4 Amount

```html
<span class="tabular-nums text-foreground">₹1,23,456.00</span>
```

| Tone | Class |
|---|---|
| default | `text-foreground` |
| positive | `text-success` |
| negative | `text-danger` |
| muted | `text-muted` |

`signed` adds a `+` prefix for positive values and sets `title` to the absolute
value. Formatting: `₹` + `toLocaleString('en-IN')` with the sign outside the
symbol. Zero decimals when the value is an integer.

### 14.5 Data table

```html
<div class="overflow-x-auto rounded-xl border border-border bg-surface shadow-sm">
  <table>
    <caption class="sr-only">{ariaLabel}</caption>
    <thead><tr>
      <th scope="col" class="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted"
          aria-sort="ascending|descending|none">Column</th>
    </tr></thead>
    <tbody><tr class="odd:bg-surface hover:bg-surface-secondary/50">
      <td class="px-4 py-3 whitespace-nowrap">…</td>
    </tr></tbody>
  </table>
</div>
```

| Property | Value |
|---|---|
| Header cell | 12px / 500 / uppercase / `tracking-wide` / `--muted` / `px-4 py-3` |
| Body cell | 14px / `--foreground` / `px-4 py-3` / `whitespace-nowrap` |
| Row height | ~52px (12+20+12 + 1px) |
| Hover | `bg-surface-secondary/50` (only on clickable rows) |
| Stripe | `odd:bg-surface` — effectively none; do not introduce visible zebra |
| Row link | Full-row `<Link class="contents">` inside `<th scope="row" class="contents">` |
| Row cursor | `cursor-pointer` **only** when the row is clickable |
| Sort icons | `ArrowUp` / `ArrowDown` / `ArrowUpDown`; idle state `opacity-50`; `aria-sort` on the `th` |
| Numeric cells | `text-right` + `tabular-nums` |
| Mobile | Horizontal scroll inside the container. **Never** collapse to cards. |
| Page size | 20 rows |

### 14.6 Pagination

- `aria-label="Pagination, {total} {itemLabel}"`.
- Summary line: `Showing 1–20 of 137 creators` with `aria-live="polite"`.
- Controls: "Previous" / "Page N of M" / "Next", each `min-h-11`.
- Current page carries `aria-current="page"`.
- Renders `null` when `total <= 0`.
- Internal indices are 0-based; the label is 1-based.

### 14.7 Filter bar

```html
<div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
  <SearchInput />                               <!-- max-w-xs, 300ms debounce -->
  <div class="flex flex-wrap gap-3">
    <div class="flex min-w-40 flex-col gap-1.5"> label + select </div>
    …
    <!-- optional From/To date pair -->
  </div>
</div>
```

Every select renders a leading `<option value="">All</option>`. Count line:
`{total} creator(s)` with `role="status"`.

### 14.8 Filter & search state in the URL

List views keep `q`, status/role filters and `page` in the query string, applied
with `{ replace: true }` so back-navigation doesn't walk filter states. Invalid
values silently fall back to "all".

### 14.9 Charts

Dependency-free inline SVG bar chart.

| Property | Value |
|---|---|
| Grid lines | 4 horizontal, `stroke: var(--border)`, `stroke-opacity: 0.45` |
| Axis labels | 10px, `fill: var(--muted)` |
| Bar | `rx: 2`, width `min(20, max(4, slot × 0.3))`, series colour as fill |
| Plot slot | 48px; value gutter 42px; label pad 22px; gutters 10px |
| Default height | 240px |
| `role="img"` + `<title>` | Mandatory |
| Accessibility | A visually-hidden `<table>` with the exact values, plus `<caption>` |
| Legend | `size-2.5 rounded-sm` swatch + 12px muted label, `gap-x-4 gap-y-1` |
| Loading | `animate-pulse rounded-xl border border-border bg-surface-secondary` at the same height |

### 14.10 Badges, avatars, media chips

| Element | Spec |
|---|---|
| Avatar | 40px box, `rounded-3xl` (24px), `--default` fill, `overflow-hidden` |
| Fallback avatar | 2-letter initials, `text-sm font-semibold` |
| Badge (numeric) | min 28px, `rounded-3xl`, 12px, 1px border in `--background` |
| Storefront product image | 96px (64px compact), `rounded-lg`, `object-cover` |
| Session icon | 64px `rounded-xl` well |

---

## 15. Feedback system

### 15.1 Toasts

Bottom-right stack, `z-index: calc(var(--z-index-overlay) + 1)`.

| Property | Value |
|---|---|
| Position | Fixed bottom-right, stacked with 8px gap |
| Radius | 24px |
| Background | `--overlay` (white) |
| Shadow | `--overlay-shadow` |
| Border | 1px `--border` |
| Icon | 16px, per-variant colour |
| Title | 14px / 500 / `--foreground` |
| Description | 12px / `--muted` |
| Duration | ~4s for success/info; errors persist until dismissed |
| Animation | Slide + fade in from the bottom-right, `--motion-normal` |

**Variants:** `success` (green icon) · `danger` (red) · `warning` (amber) ·
`info`/`default` (foreground).

**Copy rules:** describe the *outcome*, not the action. State what changed and
what it means for the user.

- ✅ `"Creator restored. They can publish and sell again."`
- ✅ `"That PIN isn't correct. Please try again."`
- ❌ `"Request failed"` · ❌ `"Success"` · ❌ Raw server strings

No-op results are reported honestly rather than silently: `"No change — this
moderation was already applied."`

### 15.2 Inline banners

Full-width, directly under the header, above content.

```
flex min-h-10 items-center justify-center gap-2
border-b px-4 py-2 text-center text-sm font-medium leading-5
```

| Type | Classes | Animation |
|---|---|---|
| Offline | `border-warning/30 bg-warning-soft text-warning-soft-foreground` + `WifiOff` 16px | `.notice-in` |
| Verify email | `bg-accent-soft text-accent-soft-foreground` + dismissible close | `.notice-in` |
| Realtime update | success-tinted, transient, auto-dismisses | `.notice-in` |
| Destructive state | `bg-danger-soft text-danger-soft-foreground` | `.fade-up` |
| Settings conflict | `ErrorState` nested in a card | — |

All banners: `role="status" aria-live="polite"`, entry animation `notice-in`
(opacity 0→1, `translateY(-6px)→0`, 150ms, ease-out).

### 15.3 Modals

```html
<Modal.Container placement="center" size="sm">
  <Modal.Backdrop />
  <Modal.Dialog>
    <Modal.Header>  <Modal.Icon />  <Modal.Title />  <Modal.CloseTrigger /> </Modal.Header>
    <Modal.Body />
    <Modal.Footer> [tertiary Cancel] [primary|danger Confirm] </Modal.Footer>
  </Modal.Dialog>
</Modal.Container>
```

| Property | Value |
|---|---|
| Placement | `center` (all modals in this product) |
| Size | `sm` — every modal is narrow and single-purpose |
| Width | `100%` of a small container; content maxes at ~28rem of text |
| Padding | 24px |
| Radius | 24px |
| Background | `--overlay` |
| Shadow | `--overlay-shadow` |
| Overlay | Full-bleed, `--z-index-overlay`, dismissable unless pending |
| Header | `flex flex-direction: column; gap: 12px` |
| Body | 14px / 1.43, `--muted`, `margin-top: 8px` |
| Footer | `flex flex-row; gap: 8px; justify-content: flex-end; margin-top: 20px` |
| Modal icon | 44px circle, `bg-accent-soft text-accent-soft-foreground` (or `-danger-soft text-danger`) |
| Close | Ghost icon-only, `min-h-10 min-w-10`; `position: static` inside the header row |
| Backdrop dismiss | `isDismissable={!isPending}` — a submitting dialog cannot be dismissed |

**Typed-confirmation variant** (destructive, high-risk): an extra
`autoFocus spellCheck={false}` text input. The confirm button stays disabled
until the input matches exactly. Live hint below:

- Mismatch: `"The text does not match yet — confirm stays disabled until it does."`
- Match: `"Confirm is enabled once the text matches exactly."`

**Animation:** overlay fades; dialog scales from 0.96 + fades in, 200ms
ease-out; exit is faster (150ms) and eases in. Focus is trapped and restored.

### 15.4 Drawers

| Placement | Use | Spec |
|---|---|---|
| `left` | Mobile navigation | `width: min(78vw, 320px)`, `max-width: 85vw`, `padding: 0` |
| `bottom` | "More" menu | `padding: 0`, `max-height: 80vh`, radius 24px top |

Base `.drawer__dialog`: `--overlay` background, `--overlay-shadow`,
`padding: 24px` (overridden to 0), flex column, `will-change: translate`,
transition `translate`.

**Bottom sheet motion** (overridden for a native feel):

| Phase | Duration | Easing | Transform |
|---|---|---|---|
| Enter | 300ms | `cubic-bezier(0.16, 1, 0.3, 1)` | `translate 0 100%` → `0`, `scale 0.98` → `1`, opacity 0 → 1 |
| Exit | 200ms | `cubic-bezier(0.4, 0, 1, 1)` | reverse |
| Backdrop | 300ms in / 200ms out | as above | opacity only, **trails** the sheet |

**Side drawer motion:** `translate` only, 250ms enter / 200ms exit,
`cubic-bezier(0.32, 0.72, 0, 1)`. Backdrop opacity 250ms.

### 15.5 Bottom-sheet specific rules

- Always render `Drawer.Handle` on `placement="bottom"`.
- Body padding bottom must respect the home indicator:
  `max(env(safe-area-inset-bottom), 12px)`.
- Sheet items are `min-h-12` (48px) — larger than the 44px minimum, because
  vertical lists in a sheet are thumb targets.
- `overscroll-behavior: contain` on the body so scrolling never chains to the page.

### 15.6 Tooltips

- Delay 1500ms, close delay 500ms.
- `size-9 rounded-lg` circular trigger slots.
- Content: `--overlay`, 24px radius, `--overlay-shadow`, 14px, `padding: 0`
  (inner padding supplied by the child).
- Used to explain *disabled* actions rather than hiding them.

---

## 16. Loading, empty & error states

### 16.1 Loading — the rules

1. **Never** a bare centred spinner on a page that has structure.
2. Skeletons must **match the shape of the real content**.
3. Wrapping swaps in `.skeleton-crossfade` so the swap is a 300ms fade-up, not a
   hard cut. This also masks minor shape mismatches.
4. All skeletons are `aria-hidden="true"`.
5. `FullPageLoader` (`min-h-[60vh]`, `role="status" aria-live="polite"`,
   24px accent spinner + 14px muted label) is reserved for route-level waits
   where nothing is known yet.

### 16.2 Skeleton catalogue

| Skeleton | Geometry |
|---|---|
| `PageSkeleton` | 2 header bars (`h-8 w-52 rounded-lg`, `h-4 w-80 rounded-md`) + 6 cards `h-28 rounded-xl` in `sm:2 / lg:3` |
| `ListSkeleton` (`rows=5`) | `h-16 rounded-xl` rows, `space-y-3` |
| `StatCardSkeleton` | `card p-5` containing `size-10 rounded-xl`, `h-4 w-24 rounded-md`, `mt-5 h-7 w-28 rounded-md`, `mt-2 h-3 w-20 rounded` |
| Toolbar/button | `h-11 w-28 rounded-full` |
| Storefront product | `160 × 208 rounded-xl` |
| Storefront session | `112px` stacked row |
| Storefront avatar | 96px circle |
| Chart | `animate-pulse rounded-xl border border-border bg-surface-secondary` |

**Skeleton surface:** `.skeleton-wash { background-color: var(--surface-secondary) }`
is applied to **every** skeleton so it never flashes pure white. Radius default
is 6px unless overridden per skeleton.

### 16.3 Spinner

| Size | Dimensions | Use |
|---|---|---|
| `sm` | 16px | `InlineLoader`, inside buttons |
| `lg` | 24px | `FullPageLoader` |

`animation: spin 0.75s linear infinite`. Colour `accent`.

### 16.4 Empty state

```html
<div class="flex flex-col items-center justify-center gap-4
            rounded-2xl border border-dashed border-border bg-surface
            px-6 py-12 sm:px-8 shadow-sm text-center">
  <span class="inline-flex size-11 items-center justify-center rounded-full
               bg-surface-secondary text-muted"><Icon class="size-5" /></span>
  <div class="space-y-1.5">
    <h2 class="text-base font-semibold leading-6 tracking-tight text-foreground">{title}</h2>
    <p class="mx-auto max-w-md text-sm leading-5 text-muted">{description}</p>
  </div>
  <div class="mt-1">{action}</div>
</div>
```

| Property | Value |
|---|---|
| Container | `rounded-2xl` (20px), **dashed** 1px `--border`, `--surface`, `shadow-sm` |
| Padding | 48px block, 24→32px inline |
| Icon well | 44px circle, `--surface-secondary`, `--muted`, 20px icon |
| Title | 16px / 24px / 600 / `-0.025em` |
| Description | 14px / 20px / `--muted` / `max-w-md` |
| Action | Optional, `secondary` button, `min-h-11` |
| Gap | 16px between the three groups |

**Empty states have two copy variants — always both:**
- *Filtered-empty:* "No X match your filters" → "Try a different search or clear the filters."
- *First-run-empty:* "No X yet" → "X appear here as soon as …"

### 16.5 Error state

Identical geometry to `EmptyState` with two changes:

| Property | Value |
|---|---|
| Border | **Solid** 1px `--border` (not dashed) |
| Icon | `AlertTriangle` in `bg-danger-soft text-danger` |
| `role` | `alert` |
| Defaults | Title `"Something went wrong"` · Description `"We could not load this right now. Please try again."` · Button label `"Try again"` |
| Retry button | `secondary`, `min-h-11`, `isPending` while retrying |

**Copy rules for errors:** say what failed, then what the user can do. Never blame
the user, never show a raw stack or status code as the headline.

- ✅ `"We couldn't load this session"` / `"It may no longer exist, or something went wrong while fetching the record. Please go back and try again."`
- ✅ `"Another admin saved new values while you were editing"` + "Review latest values"
- ❌ `"Error 500"` · ❌ `"Failed to fetch"` · ❌ `"Invalid token"`

A secondary `action` slot renders below the retry button (e.g. "Go to home").

### 16.6 Full-page status pages

For 403 / 404 / 500 and unhandled render errors.

```
min-h-screen flex flex-col bg-background
  header: flex h-16 items-center px-4 sm:px-6  → Logo
  main:   flex flex-1 items-center justify-center px-4 pb-16 sm:px-6
    inner: mx-auto flex max-w-md flex-col items-center gap-4 text-center
      icon well: size-14 rounded-xl border border-border bg-surface text-muted shadow-sm
      code:      text-xs font-semibold uppercase leading-4 tracking-widest text-muted
      h1:        text-2xl font-bold leading-8 tracking-tight sm:text-3xl sm:leading-9
      p:         max-w-md text-sm leading-5 text-muted
      actions:   mt-2 flex flex-wrap items-center justify-center gap-2
```

Default primary action: `primary` "Go to home", `min-h-11`.
The error boundary adds a `secondary` "Try again" beside it.

### 16.7 Storefront "unavailable"

Distinguished from a generic empty state — this is a public, non-recoverable
state.

```
max-w-md · py-20 (80px) · text-center
56px icon · text-xl font-bold heading · centered body
primary "Go to PayPage" button
```

### 16.8 Slow / degraded states

- After **45s** of a pending payment check, swap the skeleton for reassurance
  copy rather than spinning indefinitely.
- Realtime-driven lists use `placeholderData: keepPreviousData` so filter/page
  changes render the **previous** page while loading instead of flashing empty.
- Admin lists additionally re-render the previous page during refetch.

---

## 17. Images & media

| Property | Value |
|---|---|
| Global guard | `img, video, svg { max-width: 100% }`; `img { user-select: none }` |
| Object-fit | `object-cover` for avatars/thumbnails · `object-contain` for logos/mascots · `object-top` for phone-screen mockups |
| Card thumbnails | 96px square, `rounded-lg` (12px); 64px when compact |
| Session thumbnails | 64px, `rounded-xl` |
| Avatars | 40px `rounded-3xl`; store header avatar 96px circle |
| Hero mascot | `h-20` (80px) mobile / `h-24` (96px) desktop, `w-auto`, `object-contain` |
| Phone mockup | `w-[270px]` → `290px` → `310px`; `rounded-[46px]`, `p-[6px]`; mobile `w-[290px]`/`rounded-[44px]`/`p-[5px]` |
| Logo | `/logo.png`, intrinsic 256×256, `h-6`/`h-8`/`h-10`, `w-auto object-contain` |
| Lazy loading | `loading="lazy"` on storefront product imagery |
| Error fallback | `onError` swaps to a gradient placeholder block |
| Storefront background image | Full-bleed; validated as an `https://…/storage/v1/object/public/storefront-images/…` URL |
| Editor preview frames | 390 / 768 / 1024px device widths |

**Aspect ratios:** thumbnails are square (1:1). The hero phone mockup uses the
image's natural ratio with `h-auto`. The editor theme preview swatch is a fixed
`h-32`.

---

## 18. Motion & animation system

### 18.1 Duration tokens

| Token | Value | Use |
|---|---|---|
| `--motion-fast` | **150ms** | Hover, press, chevron rotation, tab colour, icon swaps, banner entry |
| `--motion-normal` | **200ms** | Cards, entrances, expand/collapse, modal body, skeleton crossfade |
| `--motion-slow` | **300ms** | Sheen sweep, bottom-sheet enter, editor panel transitions |

Library-internal: 100ms for background/shadow, 150ms for bg/border,
250ms for transform (button press, dropdown trigger).

### 18.2 Easing tokens

| Token | Curve | Character |
|---|---|---|
| `--motion-ease` | `cubic-bezier(0.32, 0.72, 0, 1)` | **The product curve.** Decelerating, confident, "settles" |
| `--motion-ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Stronger deceleration — entrances, pill movement |
| `--motion-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Slight overshoot. Marketing + QR only |
| `--ease-smooth` | `ease` | Library field/select transitions |
| `--ease-out` | `cubic-bezier(0, 0, 0.2, 1)` | Library shadow transitions |
| `--ease-out-quart` | `cubic-bezier(0.165, 0.84, 0.44, 1)` | Library dropdown transform |
| Sheet enter | `cubic-bezier(0.16, 1, 0.3, 1)` | |
| Sheet exit | `cubic-bezier(0.4, 0, 1, 1)` | Accelerating |

**Rule:** one easing family. Do not introduce `ease-in-out`, `linear` (except
spinners and infinite loops), or bounce curves.

### 18.3 The canonical transition

Prefer this over ad-hoc `transition-all` / `hover:opacity-90`:

```css
transition-standard {
  transition:
    background-color var(--motion-fast) var(--motion-ease),
    border-color     var(--motion-fast) var(--motion-ease),
    color            var(--motion-fast) var(--motion-ease),
    box-shadow       var(--motion-normal) var(--motion-ease),
    transform        var(--motion-fast) var(--motion-ease);
}
```

Colour and transform are fast; shadow is normal. That asymmetry is deliberate.

### 18.4 Named animations

| Name | Duration / easing | Transform | Use |
|---|---|---|---|
| `fade-up` | 200ms `--motion-ease`, fill `both` | `translateY(8px) → 0`, opacity 0 → 1 | **Default entrance.** Pages, cards, lists, sections |
| `notice-in` | 150ms `--motion-ease-out` | `translateY(-6px) → 0` | Banners dropping from the top |
| `check-pop` | 350ms `--motion-ease-out` | `scale(0.4) → 1.15 → 1`, opacity 0 → 1 | Success confirmation |
| `skeleton-crossfade` | 300ms `--motion-ease` | `fade-up` | Skeleton → content |
| `hero-reveal` | 200ms `--motion-ease-out`, fill **`backwards`** | `fade-up` | Marketing hero stagger (0 / 80 / 160 / 240ms) |
| `animate-mascot` | 4.5s infinite ease-in-out | `translateY 0 → -8px`, `rotate 0 → 2deg` | Landing mascot idle float |
| `qr-jump` | 7s infinite ease-in-out | Double-hop: 0 → `-12px scale 1.03` → `0 scale .98` → `-6px` → 0 | Landing QR badge idle |
| `qr-breathe` | 4.5s infinite | halo `scale .97 → 1.05`, opacity .5 → .9 | QR halo |
| `qr-scan` | 1000ms ease-out, one-shot | sweep band `translateY(-130%) → 740%` | QR scan feedback |
| `qr-flash` | 650ms ease-out, one-shot | opacity 0 → 1 (at 22%) → 0 | QR scan confirm |
| `editor-save-pulse` | 1.1s infinite | opacity 1 → 0.35 | "Saving…" dot |
| `spin` | 750ms linear infinite | rotate | Spinner |

**`hero-reveal` uses `backwards`, not `both`** — after the entrance the element
returns to its natural styles so the browser doesn't retain a compositor layer
that can leave images blurry.

### 18.5 Interaction tokens

| Token | Value | Use |
|---|---|---|
| `--press-subtle` | `0.99` | Cards, table rows, sidebar links — a 1% press |
| `--press-strong` | `0.96` | Icon-only buttons, bottom nav, carousel arrows — a 4% press |
| `--motion-stagger` | `40ms` | List entrances |
| stagger cap | **5 items** | `Math.min(index, 4) * 40` — never stagger long lists |
| entrance distance | `8px` | `fade-up` |
| notice distance | `6px` | `notice-in` |

### 18.6 Staggering

```jsx
// hero
style={{ animationDelay: '0ms' }}   // then 80 / 160 / 240

// lists
className="fade-up"
style={{ animationDelay: `${Math.min(index, 4) * 40}ms` }}
```

### 18.7 Expand / collapse

Shared by breakdowns, FAQ answers, payout details and inspector groups.

```css
.expand-animated {
  display: grid;
  grid-template-rows: 1fr;
  opacity: 1;
  transition:
    grid-template-rows var(--motion-normal) var(--motion-ease),
    opacity          var(--motion-normal) var(--motion-ease);
}
.expand-animated[data-open="false"] { grid-template-rows: 0fr; opacity: 0; }
.expand-animated > * { overflow: hidden; min-height: 0; }
```

Content mounts with `.fade-up`; the height change stays calm instead of snapping.
Chevrons use `.chevron-rotate` (150ms `--motion-ease` `transform`).

### 18.8 Carousels

```css
.carousel-track {
  display: flex; gap: 12px;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}
.carousel-track > * { scroll-snap-align: start; }
```

Native touch scrolling + snap, hidden scrollbar, full keyboard scrollability.
**Never** use `overflow-x: hidden` for a carousel — it kills swipe and keyboard
scrolling.

### 18.9 Reduced motion

`@media (prefers-reduced-motion: reduce)` is honoured **globally and
unconditionally**:

```css
*, *::before, *::after {
  transition-duration: 0.01ms !important;
  animation-duration: 0.01ms !important;
  animation-iteration-count: 1 !important;
}
html { scroll-behavior: auto; }
```

Explicitly neutralised: `fade-up` / `notice-in` / `animate-enter` /
`skeleton-crossfade` / `hero-reveal` / `check-pop` (removed, opacity 1);
`expand-animated`, tab pill, chevron, `.qr-badge`, `.press-spring`,
`.btn-sheen`, `.editor-frame` (transition: none); all press transforms
(`transform: none`); infinite loops (mascot float, QR halo/scan/flash/jump,
save pulse) — animation: none; `--motion-spring` collapses to `--motion-ease`;
`--motion-stagger` → `0ms`.

**Never gate entrance animations behind a JS media query** — the CSS block
handles it. (The one exception is the QR scan/flash one-shot, which is skipped in
JS *and* hidden in CSS.)

---

## 19. Micro-interactions

| Interaction | Exact behaviour |
|---|---|
| **Button hover** | Background → `--*-hover` (a 10% mix toward its own foreground). 100ms. No lift, no shadow. |
| **Button press** | `scale(0.96–0.98)` over 250ms |
| **Marketing CTA hover** | `translateY(-2px) scale(1.02)` (spring) + `shadow-md → shadow-xl` + sheen sweep across 300ms |
| **Marketing CTA press** | `translateY(0) scale(0.96)` |
| **Card hover** | `shadow-sm → shadow-md` + border → `--separator`, 200ms |
| **Card press** | `scale(0.99)` |
| **Card keyboard focus** | Identical to hover — `focus-visible` **and** `focus-within` |
| **Nav link hover** | Text → `--foreground`, bg → `--surface-secondary`, 150ms |
| **Nav link press** | `scale(0.99)` |
| **Bottom nav press** | `scale(0.96)`; icon well colour crossfades 150ms |
| **Tab change** | Pill `translate3d` + `width` tween, 200ms ease-out. Labels only crossfade colour. |
| **Tab keyboard** | Arrow keys move selection **and** focus; pill follows |
| **Tab resize** | Pill snaps with transitions disabled via `ResizeObserver` |
| **Chevron expand** | `rotate(180deg)`, 150ms |
| **Expand section** | `grid-template-rows 1fr → 0fr` + opacity, 200ms |
| **Input focus** | 2px `--focus` outline, 2px offset, radius 8px |
| **Search typing** | 300ms debounce; clear button appears on input |
| **Password toggle** | `Eye` ⇄ `EyeOff`, `aria-label` flips |
| **Copy to clipboard** | Label swaps to "Copied" for 2000ms, then reverts; danger toast on failure |
| **Checkbox / radio / switch** | Control colour transitions 150ms; label colour follows |
| **Modal open** | Backdrop fades 200ms; dialog `scale .96 → 1` + fade, 200ms ease-out. Exit 150ms ease-in. |
| **Modal close** | Focus returns to the trigger |
| **Drawer open** | `translate` slide, 250ms; backdrop opacity 250ms |
| **Bottom sheet open** | `translate 0 100% → 0` + `scale .98 → 1` + fade, 300ms; backdrop trails at 300ms |
| **Toast in** | Slide + fade from bottom-right, 200ms |
| **Copy / cut / paste blocking** | Blocked on non-editable surfaces; inputs keep native behaviour |
| **Realtime update** | `notice-in` banner drops in, auto-dismisses |
| **Save indicator** | Dot pulses `opacity 1 → 0.35` at 1.1s while saving; solid when saved |
| **Skeleton → content** | 300ms `fade-up` crossfade |
| **Success confirmation** | `check-pop` scale overshoot once |
| **Drag & drop (editor)** | 6px activation threshold; source row `opacity 0.55`; ghost gets `shadow-md`; 2px accent insertion line with a 8px dot; edge autoscroll within 56px at speed 10; `Alt+Arrow` keyboard reorder with `aria-live="polite"` announcements |
| **Offline** | Amber banner slides in from the top |
| **Pull-to-safe scroll** | `overscroll-behavior-x: contain` on tab strips and sheet bodies |

### 19.1 Interaction parity rule

Every hover affordance **must** have a keyboard equivalent. Cards, rows, nav
items and icon buttons all respond to `:focus-visible` with the same visual
change as `:hover`. Never remove an outline without replacing it.

---

## 20. Responsive design

### 20.1 Breakpoint behaviour summary

| Component | <640 | 640–1023 | ≥1024 | ≥1280 |
|---|---|---|---|---|
| Sidebar | hidden | hidden | **visible**, 256px | visible |
| Bottom nav | **visible** | visible | hidden | hidden |
| Content gutter | 16px | 24px | 32px | 32px |
| Main bottom pad | 112px | 112px | 48px | 48px |
| Page `h1` | 24px | **30px** | 30px | 30px |
| Page description | `max-w-2xl` | `max-w-2xl` | `max-w-2xl` | `max-w-2xl` |
| Page header layout | stacked | row, actions wrap | row | row |
| Stat grid | 1 col | 2 col | 3 col | **5 col** |
| Card grid | 1 col | 2 col | 2 col | **3 col** |
| Marketing section pad | 64px | **80px** | 80px | 80px |
| Marketing hero | stacked, centred | stacked | **split 6/6, left-aligned** | split |
| Activity panels | stacked | `md:2` | `md:2` | **`xl:3`** |
| Filter bar | stacked | row, `items-end` | row | row |
| Auth card padding | 20px | 24px | 24px | 24px |
| Editor | single mobile view (Sections / Preview / Design) | single view | single view | **3-pane** |
| Input font-size | **16px floor** | 14px | 14px | 14px |

### 20.2 Grid recipes

```css
/* stat cards */
grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5

/* card grid (theme library) */
grid gap-4 sm:grid-cols-2 xl:grid-cols-3

/* activity panels */
grid gap-4 md:grid-cols-2 xl:grid-cols-3

/* 3-step list */
grid gap-4 md:grid-cols-3

/* two-column form row */
grid gap-4 sm:grid-cols-2

/* admin overview */
grid gap-6 lg:grid-cols-3      /* content lg:col-span-2 + rail */
```

### 20.3 Navigation switching

- **<1024px:** hamburger opens the left drawer; bottom nav (4 + More) is the
  primary navigation; the More sheet holds everything else.
- **≥1024px:** sidebar becomes permanent; header hamburger and bottom nav are
  removed; the More sheet is unreachable.
- Sidebar and bottom nav are **never both visible**.

### 20.4 Overflow rules

- `body { overflow-x: clip }` — `clip`, not `hidden`, so sticky positioning keeps
  working. This is the guard against accidental horizontal overflow.
- Tables scroll horizontally inside their container.
- Tab strips scroll horizontally with `overscroll-behavior-x: contain` and a
  hidden scrollbar.
- Carousels use native scroll + snap.
- Marketing hero uses `overflow-x-hidden` on the mobile section only.
- `text-wrap: balance` on headings, `pretty` on paragraphs.

### 20.5 iOS input zoom guard

```css
@media (max-width: 40rem) {
  .input-group { font-size: 1rem; }
  input:not([type=checkbox]):not([type=radio]):not([type=range]):
      not([type=file]):not([type=hidden]):not([type=submit]):not([type=button]),
  textarea, select { font-size: max(1em, 16px); }
}
```

Library fields render at 14px; below 40rem they are floored to 16px so iOS Safari
doesn't auto-zoom and leave the page stuck. `max()` only ever raises the value,
so larger sizes and desktop are untouched.

### 20.6 Safe areas

```html
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
```

- `viewport-fit=cover` is **required**.
- Bottom nav: `pb-[env(safe-area-inset-bottom)]`.
- Main content: 112px bottom padding clears the nav on mobile.
- Bottom sheet body: `max(env(safe-area-inset-bottom), 12px)`.
- Nav drawer body: `max(env(safe-area-inset-bottom), 8px)`.

---

## 21. Mobile UX

Mobile is a **first-class redesign of each screen**, not a squeezed desktop.

### 21.1 Mobile app bar

```
sticky top-0 z-20 · h-16 · px-4 · gap-2
border-b border-separator · bg-surface/90 · backdrop-blur
[44px menu button, rounded-xl] [mark-only logo] [flex-1 spacer] [actions] [avatar]
```

- The menu button is `size-11` (44px), `rounded-xl`, `hover:bg-surface-secondary`.
- The logo shows **mark only** (`showWordmark={false}`, `sr-only` "PayPage home").
- Header action buttons collapse: text buttons are `hidden sm:inline-flex`.

### 21.2 Mobile bottom navigation

Full spec in §12.4. Key principles:

- Exactly 4 destinations + More = 5 equal columns, `max-w-lg` centred.
- Each target is 56px tall — **above** the 44px minimum, because these are
  thumb-reachable primary actions.
- The active state is a **filled icon well**, not just a colour change, so it
  reads at a glance.
- Labels are `text-xs` and `truncate`; never wrap.
- The bar is frosted so content scrolling under it stays legible.

### 21.3 Mobile sheets & drawers

- **More menu** → bottom sheet, `max-height: 80vh`, drag handle, 48px rows.
- **Navigation** → left drawer, ~78vw capped at 320px, own header with a 40px
  close button.
- **Primary dialogs** → still centred modals at `size="sm"`. A modal is used when
  the decision is blocking; a sheet when it is navigation.

### 21.4 Mobile touch targets

| Target | Size |
|---|---|
| Bottom nav item | 56px |
| Header icon button | 44px |
| Sheet nav row | 48px |
| Sheet close button | 44px |
| Drawer close button | 40px |
| Password toggle | 40px |
| Form submit | 48px |
| Filter controls | 44px |
| Pagination controls | 44px |
| Text-only links | 44px via `.link-comfort` (visual size unchanged) |

Anything under 44px must be wrapped in `.touch-target` (`min-height/min-width:
44px`) or padded out.

### 21.5 Mobile forms

- Full-width fields, 48px submits.
- Inputs floored to 16px font.
- `inputMode` is set on every field (`email`, `tel`, `numeric`, `decimal`).
- `autoComplete` is set on every auth field (`email`, `current-password`,
  `new-password`).
- Character counters stay visible (right-aligned on the label baseline).
- Error messages appear inline; layout must not shift (`.field-error-reserve`).
- Typed-confirmation inputs are `autoFocus` + `spellCheck={false}`.

### 21.6 Mobile tables

**Tables scroll horizontally. They are never converted to cards.** The wrapper
provides `overflow-x-auto`, cells are `whitespace-nowrap`, and the horizontal
scrollbar is the interaction. Pagination moves below the table.

### 21.7 Mobile landing hero

Completely separate markup from the desktop hero:

| Property | Mobile | Desktop |
|---|---|---|
| Layout | Vertical stack, centred, `text-center` | 12-col grid, `col-span-6` each, left-aligned text |
| Order | Mascot → headline → CTA → phone | Phone → mascot → headline → CTA |
| `h1` | `text-3xl` (30px) / `leading-tight`, `text-neutral-900` | `text-6xl` (60px) / `leading-[1.12]`, `text-neutral-950` |
| Body | `text-sm` (14px) | `text-xl` (20px) |
| CTA | `px-8 py-3.5 text-sm` | `px-9 py-4 text-base sm:text-lg` |
| QR badge | 112px, `qr-badge-shadow-compact` | 96→112px, `qr-badge-shadow` |
| Phone | 290→315px, `rounded-[44px]`, `p-[5px]` | 270→310px, `rounded-[46px]`, `p-[6px]`, `max-h-[72vh]` |
| Section padding | `px-4 pb-12 pt-8` | `h-[calc(100dvh-4rem)]`, `px-6 sm:px-8 lg:px-12` |
| Mascot shadow | `0 4px 16px rgba(229,172,0,.25)` | `0 8px 24px rgba(250,204,21,.35)` |

Desktop uses `100dvh` with a `100vh` fallback so mobile browser chrome never
clips the hero.

### 21.8 Mobile editor

Below 1280px the editor is a **single-view switcher**, not a squeezed desktop:

```
[ Sections ] [ Preview ] [ Design ]
```

Selecting a section below 1280px auto-switches to the inspector. The side panels
only coexist at `xl`. The editor is viewport-locked (`fixed inset-0`) and locks
body scroll while mounted.

---

## 22. Scrolling & overflow

| Aspect | Behaviour |
|---|---|
| Page scroll | Native. `html { scroll-behavior: smooth }` (auto under reduced motion) |
| Route change | Scroll to top on navigation (instant, not smooth) |
| Body overflow-x | `clip` — blocks accidental horizontal scroll, preserves `position: sticky` |
| Header | `sticky top-0 z-20` (app) / `z-30` (public) |
| Sidebar | `fixed`, own internal `overflow-y-auto` nav list |
| Bottom nav | `fixed`, `env(safe-area-inset-bottom)` padded |
| Tables | `overflow-x-auto` inside a rounded bordered container |
| Tab strips | `overflow-x: auto`, `overscroll-behavior-x: contain`, hidden scrollbar |
| Carousels | `overflow-x: auto`, `scroll-snap-type: x mandatory`, hidden scrollbar |
| Sheet / drawer bodies | `overflow-y: auto`, `overscroll-behavior: contain`, `-webkit-overflow-scrolling: touch` |
| Editor canvas | Internal scroll region; body scroll locked |
| Text selection | Disabled globally (`user-select: none`) — re-enabled on inputs, textareas, selects, contenteditable |
| Touch callout | Suppressed globally; re-enabled on editable fields |
| Scrollbars | **Thin, quiet, everywhere:** `scrollbar-width: thin`, `scrollbar-color: var(--scrollbar) transparent`; WebKit 8px track, `--scrollbar` thumb, `9999px` radius, transparent track |
| Overscroll | `contain` on all horizontal scrollers and sheet bodies — no scroll chaining |
| Infinite scroll | **Not used.** Lists are paginated at 20 with a real pagination control |

---

## 23. Accessibility

### 23.1 Focus

```css
:where(a, button, [role="button"], input, select, textarea, [tabindex]):focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
  border-radius: var(--radius-md);
}
```

- **One focus language app-wide.** 2px `--focus` (`#c2b500`), 2px offset, 8px
  radius. Never `outline: none` without a replacement.
- Interactive cards lift on `:focus-visible` **and** `:focus-within` — a whole
  card containing a link must read as focusable.
- `:focus-visible` only — never show rings on mouse press.

### 23.2 Contrast (light mode, measured)

| Pair | Ratio | Verdict |
|---|---|---|
| `--foreground` on `--background` | **16.3:1** | AAA |
| `--foreground` on `--surface` | **17.7:1** | AAA |
| `--muted` on `--background` | **4.43:1** | AA (normal text) |
| `--muted` on `--surface` | **4.83:1** | AA |
| `--accent-foreground` on `--accent` | **14.1:1** | AAA |
| `--border` on `--surface` | 1.34:1 | Non-text — **decorative only** |
| `--separator` on `--surface` | 1.26:1 | Non-text — **decorative only** |
| `--success` on `--surface` | 2.19:1 | **Non-text only** — always paired with a label |
| `--warning` on `--surface` | 2.05:1 | **Non-text only** |
| `--danger` on `--surface` | 3.58:1 | **Non-text only** |

**Rule:** status colours never carry meaning alone. Every status pill pairs its
colour with a **text label** and a **shape cue** (the 6px dot). Colour is
reinforcement, not the signal.

Body text and controls are AA or better. Status hues are used for icons, dots,
borders and large display numerals only.

### 23.3 Touch targets

WCAG 2.2 AA §2.5.8 minimum is 24px; the product targets **44px** (Apple HIG) for
everything primary, 48–56px for bottom navigation and forms. Sub-44px controls
must be padded with `.touch-target`.

### 23.4 Keyboard

| Pattern | Support |
|---|---|
| Tabs | Roving tabindex; `ArrowLeft/Right`, `Home`, `End`; selection follows focus |
| Drawers/modals | Focus trapped; `Escape` closes; focus restored to the trigger |
| Sheet | `Escape` closes; background scroll locked |
| Editor structure list | `Alt+ArrowUp/Down` reorders; `aria-live="polite"` announces each move |
| Icon-only buttons | `aria-label` mandatory |
| Skip patterns | Every interactive element is a real `<button>` or `<a>` |

### 23.5 ARIA

- `role="status" aria-live="polite"` — loading, counts, password strength, offline
- `role="alert"` — form errors, error states, destructive banners
- `aria-current="page"` — active nav; `aria-current="page"` — current pagination
- `aria-expanded` + `aria-haspopup="dialog"` — the More button
- `aria-sort` — sortable table headers
- `aria-pressed` — toggle button groups (e.g. period selector)
- `aria-describedby` — input → its error id
- `aria-invalid` — invalid inputs and mismatched typed confirmations
- `aria-label` — icon-only buttons, search inputs, `role="group"` label sets
- Decorative icons: `aria-hidden="true"`
- Tables: `<caption class="sr-only">`, `scope="col"` / `scope="row"`
- Charts: `role="img"` + `<title>` + a visually-hidden data `<table>`

### 23.6 Screen reader

- `.visually-hidden` and `sr-only` for labels and data tables.
- Skeletons are `aria-hidden="true"` — they must not be announced.
- `alt` text is descriptive: `"PayPage creator storefront preview"`,
  `"PayPage creator QR code"`, `"PayPage Mascot"`. Decorative images take `alt=""`.
- Live regions are correct: `polite` for progress, `assertive` (`alert`) for errors.

### 23.7 Forms

- Every input has a `<label>` (not a placeholder-as-label).
- Required fields: visible `*` in `--danger` + `isRequired`.
- Errors are `role="alert"`, linked by `aria-describedby`, 12px/16px.
- Helper text is `aria-describedby`-linked too; helper and error are exclusive.
- `inputMode` and `autoComplete` on every field.
- Never rely on colour alone for validity.

### 23.8 Motion & zoom

- `prefers-reduced-motion` fully honoured (§18.9).
- No `user-scalable=no`; `text-size-adjust: 100%`.
- Inputs floored to 16px on mobile (§20.5).

---

## 24. Component inventory

### 24.1 Foundations

| Component | Purpose | Variants / props | States | Notes |
|---|---|---|---|---|
| `Card` | The single surface | `as`, `padding: none\|sm\|md\|lg`, `hover` | rest / hover / focus / press | 16px, `--surface`, 1px border, `shadow-sm` |
| `PageHeader` | Page title block | `title`, `description`, `actions` | — | Stacks <640px |
| `Eyebrow` | Pill label above a heading | `icon`, `children` | — | 12px pill, 20px icon slot |
| `StatusPill` | Status chip | `tone: green\|amber\|red\|blue\|slate`, `label`, `size` | — | Soft chip + 6px dot; unknown → slate |
| `Amount` | Currency | `value`, `decimals`, `tone`, `signed`, `title` | — | `tabular-nums` mandatory |
| `FormField` | Labelled text input | see §10 | default / invalid / disabled | + `description`, `endAdornment` |
| `TextareaField` | Labelled textarea | `rows`, `maxLength` | + counter | Counter on the label baseline |
| `PasswordInput` | Password + reveal | `autoComplete` | visible / hidden | 40px ghost toggle |
| `SlidingTabs` | Pill tab bar | `size: md\|lg`, `variant: default\|storefront`, `scrollable` | active / hover / focus | Full keyboard support |
| `Logo` | Brand lockup | `to`, `size: sm\|md\|lg`, `showWordmark` | — | `size="sm"` = 24px mark + 16px wordmark |
| `StatusPage` | 403/404/500 page | `code`, `title`, `description`, `icon`, actions | — | See §16.6 |
| `ConfirmDialog` | Destructive confirm | `tone`, `confirmLabel`, `confirmType` | + typed-confirm | See §15.3 |
| `EmptyState` | Empty | `icon`, `title`, `description`, `action` | — | Dashed border |
| `ErrorState` | Error | `title`, `description`, `onRetry`, `retryLabel`, `isRetrying`, `action` | — | Solid border, `role="alert"` |
| `LoadingState` | 5 skeletons + 2 loaders | `FullPageLoader`, `InlineLoader`, `PageSkeleton`, `ListSkeleton`, `StatCardSkeleton` | — | All `aria-hidden` except loaders |
| `Chart` / `ChartSkeleton` | Bar chart | `labels`, `series`, `ariaLabel`, `height` | loading | Accessible data table |
| `ErrorBoundary` | Render-error catch | — | error / reset | Renders a 500 status page |
| `OfflineBanner` | Connection loss | — | visible when offline | Amber, `notice-in` |
| `ContentProtection` | Copy deterrent | — | — | Global; **never** blocks inputs |

### 24.2 Data-display

| Component | Purpose | Key props |
|---|---|---|
| `DataTable` | Admin table | `columns`, `rows`, `ariaLabel`, `rowHref`/`onRowClick`, `sort`, `caption` |
| `FilterBar` | Search + filters | search, status/role selects, optional date range |
| `SearchInput` | Debounced search | `value`, `onChange`, `label`, `placeholder` — 300ms debounce |
| `Pagination` | Page control | `page`, `pageCount`, `total`, `onPageChange`, `itemLabel` |
| `PageMetaBar` | Data provenance | `sources[]`, `updatedAt` — dot + label + optional `<time>` |
| `TabPanel` | Tabs + panel | `items`, `active`, `ariaLabel` — wraps `SlidingTabs` + `role="tabpanel"` |
| `AuditStampChip` | Audit actor + time | actor label, timestamp |
| `TraceChain` | Payment trace | ordered steps |

### 24.3 Navigation & layout

`AppShell` · `PublicLayout` · `PublicNavbar` · `PublicFooter` · `AuthLayout` ·
`LegalLayout` · `CreatorLayout` · `AdminLayout` · `StorefrontLayout` ·
`ProfileMenu` · `VerifyEmailNotice` · `ScrollToTop` · `RealtimeNotice`

### 24.4 Feature-scoped (do not recreate — extend)

| Area | Components |
|---|---|
| Dashboard | `DashboardOverview`, `StatCard`, `QuickActions`, `RecentActivity` |
| Products | `ProductForm`, `ProductRow`, `ProductsListView`, `ProductStatusActions`, `FileUploader`, `ThumbnailUploader` |
| Sessions | `SessionForm`, `SessionRow`, `SessionsListView`, `SessionStatusActions`, `SlotEditor` |
| Orders / Bookings | `OrderCard`, `OrdersView`, `BookingCard`, `BookingsView` |
| Finance | `EarningsView`, `TransactionItem`, `SaleBreakdown`, `WithdrawalRequestForm`, `WithdrawalsView` |
| Profile | `ProfileSection`, `AccountSection`, `SocialLinksSection`, `PayoutDetailsSection`, `PayPageSection`, `SettingsSection`, `AvatarUploader` |
| Auth | `AuthScaffold`, `AuthHero`, `AuthCard`, `AuthField`, `LoginForm`, `SignupForm`, `ForgotPasswordForm`, `ResetPasswordForm`, `PasswordRequirements`, `StrengthMeter`, `PhoneField`, `UsernameField`, `FieldBadge`, `VerifyEmailPanel` |
| Onboarding | `OnboardingWizard`, `OnboardingStepper`, `OnboardingStepProfile`, `OnboardingStepUsername`, `OnboardingStepPayPage`, `OnboardingStepFinish` |
| Storefront | `StorefrontRenderer`, `StorefrontProfileHeader`, `StorefrontMiniHeader`, `StorefrontProductsSection`, `StorefrontSessionsSection`, `StorefrontDigitalProductCard`, `StorefrontSessionCard`, `StorefrontCustomCard`, `StorefrontTextBlock`, `StorefrontFaqAccordion`, `StorefrontFooter`, `StorefrontSocialLinks`, `StorefrontBadges`, `StorefrontMerchBadges`, `StorefrontCategoryTabs`, `TestimonialsCarousel`, `StorefrontSkeleton`, `StorefrontUnavailable`, `StorefrontTheme`, `SlotPicker` |
| Editor | `StorefrontBuilderView`, `EditorToolbar`, `EditorCanvas`, `InspectorPanel`, `StructurePanel`, `ThemesModal` |
| Checkout | `BuyerDetailsForm`, `OrderSummaryCard`, `BookingConfirmationCard`, `DownloadAccessCard`, `ProcessingModal` |
| Admin | `ActivityPanels`, `AlertsPane`, `PeriodSelector`, `StatsGrid`, `AuditDetailDrawer`, `AdjustmentModal`, `ResolutionModal`, `FindingsTable`, `HealthPane`, `WithdrawalsManagement`, `AdminSettingsPanel`, `AdminPinModal`, `AdminPinPanel`, `AdminForbiddenGate`, `ThemePreview`, `ThemeWorkspaceView` |
| Landing | `LandingHero`, `HowItWorks`, `PricingSection`, `LandingCta`, `StorefrontExample` |

### 24.5 Reuse policy

Before writing a component, check this list twice:

1. **Does a shared primitive already do it?** `Card`, `FormField`, `StatusPill`,
   `EmptyState`, `ErrorState`, `SlidingTabs` cover most cases.
2. **Does a feature already own it?** If `ProductsListView` renders a row list,
   do not build a second row list for sessions — extend `SessionRow`'s pattern.

Duplicated style strings are a defect. If you need a variant, add a prop to the
shared component.

---

## 25. Composition patterns (recipes)

### 25.1 Data list page (the workhorse)

```html
<main class="shell-main">
  <div class="space-y-6">
    <PageHeader
      title="Creators"
      description="Directory of every PayPage account. …"
      actions={<Button variant="secondary" size="md" className="min-h-11">Export</Button>} />

    <PageMetaBar sources={[
      { label: 'Balance = ledger available', kind: 'derived' },
      { label: 'GTV = paid orders + confirmed bookings', kind: 'derived' },
    ]} />

    <FilterBar
      search={{ value, onChange, label: 'Search creators',
                placeholder: 'Search name, username or email…' }}
      selects={[{ label: 'Status', value, options, onChange }, …]}
      count={`${total} creator(s)`} />

    <DataTable ariaLabel="Creator directory" columns={…} rows={…} rowH={…} />

    <Pagination page={page} total={total} itemLabel="creators" onPageChange={…} />
  </div>
</main>
```

### 25.2 Stat row

```html
<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
  <StatCard icon={Icon} label="Gross volume" value={<Amount …/>} hint="…" source={{label:'Authoritative', kind:'authoritative'}} />
  …
</div>
```

### 25.3 Detail page

```html
<div class="space-y-6">
  <Link to="/admin?view=products" class="…link-comfort text-sm text-muted">
    <ChevronLeft class="size-4" /> Back to products
  </Link>

  <PageHeader title={title} description={subtitle}
              actions={<StatusPill tone={…} label={…} />} />

  {/* optional destructive-state banner */}
  {suspended && <div class="rounded-2xl bg-danger-soft p-4 text-sm text-danger-soft-foreground">…</div>}

  <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">4 × StatCard</div>

  <div class="grid gap-6 lg:grid-cols-3">
    <div class="lg:col-span-2 space-y-6">…panels…</div>
    <div class="space-y-6">…rail…</div>
  </div>
</div>
```

### 25.4 Form section

```html
<Card padding="lg" className="space-y-4">
  <div>
    <h2 class="text-base font-semibold tracking-tight">Profile</h2>
    <p class="text-sm text-muted">Shown on your storefront and in search.</p>
  </div>
  <div class="grid gap-4 sm:grid-cols-2">
    <FormField id="name" label="Display name" required … />
    <UsernameField … />
  </div>
  <TextareaField label="Bio" maxLength={280} rows={4} … />
  {/* save bar only when dirty */}
</Card>
```

### 25.5 Empty / error / loading trio

Every async region implements all three, in this order:

```jsx
if (isError)  return <ErrorState title="We couldn't load this X" description="…" onRetry={refetch} />
if (isLoading) return <ListSkeleton rows={6} />
if (!items.length) return <EmptyState icon={Icon} title="No X yet" description="…" action={…} />
return <List … />
```

Wrap the swap in `.skeleton-crossfade` when the shapes differ.

### 25.6 Marketing section

```html
<section class="container-marketing py-16 sm:py-20">
  <div class="mx-auto max-w-2xl text-center">
    <Eyebrow>How it works</Eyebrow>
    <h2 class="mt-4 text-balance text-2xl font-bold leading-8 tracking-tight sm:text-3xl sm:leading-9">How PayPage works</h2>
    <p class="mt-2 text-sm leading-5 text-muted sm:text-base sm:leading-6">Everything you need …</p>
  </div>
  <ol class="mt-10 grid gap-4 md:grid-cols-3">…</ol>
</section>
```

### 25.7 Step card

```html
<Card as="li" padding="md">
  <span class="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
    <Icon class="size-5" aria-hidden="true" />
  </span>
  <p class="mt-4 text-xs font-semibold uppercase leading-4 tracking-wider text-muted">Step 1</p>
  <h3 class="mt-1.5 text-base font-semibold leading-6 tracking-tight">Create your PayPage</h3>
  <p class="mt-2 text-sm leading-5 text-muted">Claim your username …</p>
</Card>
```

### 25.8 Key/value panel

```html
<Card padding="md" className="p-0">
  <div class="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
    <span class="text-sm text-muted">Email</span>
    <span class="text-sm font-medium text-foreground">a@b.com</span>
  </div>
  <div class="flex items-center justify-between gap-4 border-t border-separator px-4 py-3 sm:px-6">…</div>
</Card>
```

---

## 26. Themeable surfaces (per-tenant theming)

Some surfaces are themed per tenant (a creator's storefront). **Theme tokens
live in a scoped subtree only. The product UI must never read them.**

### 26.1 Token namespace

| Variable | Default | Consumed by |
|---|---|---|
| `--storefront-header-background` | `#f5b301` | Profile header background |
| `--storefront-header-text` | `#1a1a1a` | Header text, muted text, dividers |
| `--storefront-header-muted` | `headerText @ 82%` | Header subtitle |
| `--storefront-header-bio` | `headerText @ 90%` | Bio copy |
| `--storefront-header-chip-bg` | `headerText @ 14%` | Header chip fill |
| `--storefront-header-chip-border` | `headerText @ 24%` | Header chip border |
| `--storefront-page-background` | `#faf7f0` | Storefront page canvas |
| `--storefront-card-background` | `#ffffff` | Product/session cards |
| `--storefront-card-border` | `#f0e6cc` | Card border |
| `--storefront-primary-text` | `#161616` | Body text, inactive tab text |
| `--storefront-secondary-text` | `#6b7280` | Supporting copy |
| `--storefront-button-background` | `#f5b301` | CTA blocks |
| `--storefront-button-text` | `#1a1a1a` | CTA label |
| `--storefront-badge-background` | `#f5b301` | Badge fill |
| `--storefront-badge-text` | `#1a1a1a` | Badge label |
| `--storefront-accent` | `#f5b301` | Accent touches |
| `--storefront-tab-active-bg` | `#f5b301` | Active tab pill |
| `--storefront-tab-active-text` | `#1a1a1a` | Active tab label |
| `--storefront-font-family` | `Inter, ui-sans-serif, system-ui, sans-serif` | Storefront type |

### 26.2 Theme → HeroUI bridge

When a tenant theme is active, four HeroUI tokens are remapped **inside the
storefront subtree only**:

```css
--accent:                   <theme.accent>
--accent-foreground:       readableForeground(<theme.accent>)
--accent-soft:             color-mix(in oklab, <accent> 16%, white)
--accent-soft-foreground:  #0b0b0f
--focus:                   <theme.accent>
```

`readableForeground()` uses a relative-luminance threshold of `0.179`:
`> 0.179` → `#0b0b0f` (near-black), `<= 0.179` → `#ffffff`.

### 26.3 Themable component set

`fontFamily` (5 options), `contentType: products | grid`, and 16 colour keys.
`backgroundUrl` must be an `https://…/storage/v1/object/public/storefront-images/…`
URL. All 16 colour values must be `#rrggbb`.

Component kinds (13): `profile · stats · badges · categories · products ·
sessions · testimonials · custom_card · text · button · testimonial_cta · faq ·
footer`. Each has an optional `visible` flag and a per-kind payload.

### 26.4 Storefront layout invariants

Fixed regardless of theme:

- Max width 1152px, gutters 16/24/32px.
- Profile header: full-bleed themed band, avatar 96px, name, bio, social row,
  stat row with `divide-x`.
- Category tabs: `SlidingTabs variant="storefront" size="lg"` (44px pill, 12px labels).
- Products: `products` → 1-col list; `grid` → 2-col grid. Card image 96px.
- Sessions: stacked cards with duration, optional rating, title, description, price.
- Custom card: 20px radius, 44px themed icon, title, description, link.
- Text/Button blocks: `align: left | center | right`.
- Testimonials: snap carousel, per-card expand, "show all" responsive grid;
  reduced-motion falls back to a static grid.
- Testimonial CTA: centred prompt block between testimonials.
- FAQ: native `<details>`/`<summary>`, 48px min rows, chevron `rotate(180deg)` when open.
- Badges: max 4 visible, horizontal overflow with a `+N` expander; kinds `accent | outline | gold`.
- Footer: "Verified & Secure Payments" + "Powered by PayPage".
- Text blocks support `contentType` and always use the theme's type scale.

### 26.5 Storefront states

| State | Treatment |
|---|---|
| Loading | `StorefrontSkeleton` — 96px avatar circle, filter bar, `160×208` cards, 112px session rows |
| Error | `ErrorState` |
| Unavailable | Centred `max-w-md py-20`, 56px icon, `text-xl font-bold`, "Go to PayPage" |
| Image fallback | Gradient placeholder block |

---

## 27. Z-index & layering

Authored values in the product, highest first:

| Layer | z-index | Element |
|---|---|---|
| Toast | `calc(var(--z-index-overlay) + 1)` = **100001** | Toast stack |
| Modal overlay / Drawer backdrop | `--z-index-overlay` = **100000** | Scrim |
| Editor shell | `z-50` (50) | Viewport-locked workspace |
| Bottom nav | `z-40` (40) | Fixed mobile nav |
| Public navbar | `z-30` (30) | Sticky public header |
| App shell sidebar | `z-30` (30) | Fixed sidebar |
| App shell header | `z-20` (20) | Sticky app header |
| Section label | `z-5` (5) | Editor floating section label |
| Tab pill / tab | `z-0` / `z-1` | Inside the tab bar only |
| Editor frame label | `z-5` | Editor-only chrome |

**Documented ladder (reserved, not currently emitted — do not rely on it):**
`base 0 · dropdown 1000 · sticky 1100 · banner 1200 · overlay 1300 · modal 1400 ·
popover 1500 · toast 1600 · tooltip 1700`. If you need a new layer, extend the
authored values above rather than inventing an in-between number.

**Rule:** overlays live at 100000+ and are managed by the component library.
Product chrome lives at 20–50. Never put product UI above an open overlay.

---

## 28. Page archetypes

### 28.1 Marketing landing

Full-viewport split hero (dark editorial), then light sections:
`HowItWorks` (3 step cards) → `PricingSection` → `StorefrontExample` (live
storefront preview) → `LandingCta` (accent-soft panel, 20px radius, 24→48px
padding, primary "Create your PayPage"). Marketing sections use
`container-marketing py-16 sm:py-20` and a centred `max-w-2xl` header block with
an `Eyebrow`.

### 28.2 Auth

`min-h-screen bg-background`, centred `max-w-md` (28rem) column. Structure:
brand/hero block (icon + title + subtitle) → card (`p-5 sm:p-6`) → footer link.
Submit is `fullWidth min-h-12 rounded-xl text-sm font-semibold` with a trailing
16px `ArrowRight`. Guest-only; an active session redirects away.

### 28.3 Legal / reading

`max-w-3xl` (48rem) measure, `space-y-8` between blocks, 12–16px between
paragraphs, `text-sm`/`text-base` body at `--muted`→`--foreground` for headings.
`h1` uses the standard page scale.

### 28.4 Creator/admin dashboard

App shell + `shell-main`. Overview: period selector → meta bar → 10-card stat
grid → `lg:grid-cols-3` with a 2fr activity region and a 1fr alert rail.

### 28.5 Data list

§25.1. Search + filters in the URL, 20/page, sortable where useful, full-row
links, provenance meta bar.

### 28.6 Detail

§25.3. Back link → header with status pill → 4 stat cards → 2fr/1fr panels →
optional moderation card (PIN-gated) with confirm dialogs.

### 28.7 Form

`container-app` with an inner `max-w-3xl`/`max-w-6xl`, sections as `Card
padding="lg"`, `space-y-4` inside and `space-y-6` between, dirty-only save bars,
inline typed-confirmation for high-risk writes.

### 28.8 Checkout / payment

`page-narrow` (672px) + `page-pad-comfort` (32/48). Order summary card →
buyer-details form (no account required) → payment. A non-dismissable centred
`ProcessingModal` covers gateway round-trips. Result pages use
`page-pad-airy` (48/64). Payment status polling adapts its interval by state and
stops on any terminal status.

### 28.9 Storefront (public)

Bare shell — **no navbar, no footer, no container**. The tenant's own header,
sections and footer are the entire page. Detail pages for products and sessions
follow. This is intentionally chrome-free so the tenant's brand is the only
chrome.

### 28.10 Storefront / theme editor

Viewport-locked (`fixed inset-0 z-50`), body scroll locked. Toolbar (56px) →
optional secondary bar → three panes: structure (280px) · canvas · inspector
(320px). Below 1280px it collapses to a single-view switcher. Device frames at
390/768/1024px. Save state is a pulsing dot plus a label.

### 28.11 Status pages

§16.6.

### 28.12 Onboarding

A centred wizard with a stepper. Steps are full-width cards; progress is a
stepper, not a percentage bar. The final step is a success state using
`check-pop`.

---

## 29. Copy & voice rules

The UI writes the same way everywhere.

1. **Plain, concrete, second person.** "Add products & sessions", not
   "Effortlessly expand your catalogue".
2. **Sentence case everywhere.** No Title Case, no ALL CAPS except eyebrows,
   step labels and status codes.
3. **Explain the consequence, not the mechanism.** "Creator restored. They can
   publish and sell again." — not "PATCH /admin/… → 200".
4. **Errors: what failed + what to do.** Never blame the user. Never surface raw
   server strings.
5. **Report no-ops honestly.** "No change — this moderation was already applied."
6. **Label the authority of financial numbers.** "Authoritative" vs "Derived".
7. **Enumerate safely.** "If an account exists for {email}, we sent a password
   reset link."
8. **Explain irreversible actions before they happen.** Archive confirm: "Booking
   history and revenue are preserved."
9. **One primary action per view.** Everything else is secondary, tertiary or ghost.
10. **Never blame, never shame, never joke in error copy.**
11. **Numbers use `en-IN` grouping** and `tabular-nums` so columns align.
12. **Missing values render `—`** (em dash), never `null`, `undefined` or `0`.

---

## 30. Visual consistency rules

### 30.1 Colour

1. Never introduce a colour that is not a token. Add the token first, in
   `index.css`, then use it.
2. Never hardcode a hex in a component. The only sanctioned hardcoded palettes
   are the brand ramp and the marketing neutral scale.
3. Never use a raw Tailwind palette name (`bg-blue-500`) in product UI. Status
   tone must go through `--success` / `--warning` / `--danger` / `--accent`.
4. One accent. If a second accent is genuinely needed, it must be a tenant theme
   variable scoped to the storefront — never a product-UI colour.
5. Status colour is never the sole carrier of meaning.
6. Gradients and glows are marketing-only. The product UI is flat.

### 30.2 Typography

7. Never introduce a font. Inter only, five weights.
8. Never use a size/line-height pair that is not in the scale. If you need
   something between `text-2xl` and `text-3xl`, use one of them.
9. `font-extrabold` (800) is marketing-only. Product headings cap at 700.
10. `tabular-nums` on every number that can change or be compared.
11. Never set `line-height` independently of `font-size`.

### 30.3 Spacing

12. Spacing is a multiple of 4px. No arbitrary `px-[13px]`.
13. The two sanctioned optical values are 6px (`gap-1.5` for icon+label) and
    2–3px inside the tab pill. Nothing else.
14. Section rhythm is 24px. Card gaps are 16px. Form gaps are 16px.
15. Mobile main content keeps 112px bottom padding.

### 30.4 Radius

16. Radius comes from the 6-step scale. No new values.
17. Buttons are 24px. Inputs are 12px. Cards are 16px. Modals/drawers are 24px.
    Learn these four and you never have to guess.
18. `rounded-full` is for genuinely circular things and pills — not for cards.

### 30.5 Elevation & borders

19. Cards rest at `shadow-sm`, lift to `shadow-md`. Nothing sits between.
20. Only modals, drawers and popovers use `--overlay-shadow`.
21. Border width is 1px. Never 2px, never 3px (except the tab track inset).
22. Inputs are borderless — depth comes from `--field-shadow`. Do not add a
    visible input border.

### 30.6 Components

23. Reuse before you build. Check the inventory (§24) and feature components (§24.4).
24. Update the shared component instead of duplicating a style string.
25. Never re-implement `SlidingTabs`, `StatusPill`, `FormField`, `EmptyState`,
    `ErrorState`, `Pagination` or `DataTable` locally.

### 30.7 Motion

26. Never exceed 300ms. There is no exception except the two marketing idles
    (`animate-mascot` 4.5s, `qr-jump` 7s) and the one-shot QR scan.
27. `--motion-ease` (`cubic-bezier(0.32, 0.72, 0, 1)`) is the default for every
    state change. `--motion-ease-out` is only for entrances that come *from*
    outside the viewport.
28. Every animation must have a `prefers-reduced-motion: reduce` escape hatch.
    The global block at the end of `index.css` neutralises all of them.
29. Never animate layout properties. Animate `transform` and `opacity`.

### 30.8 Accessibility

30. Never remove an outline without replacing it. The global `:focus-visible`
    rule is the single focus language - do not add a second one per component.
31. Any clickable non-button element needs `role`/`tabindex` **and** a
    `:focus-visible` state that matches its `:hover` state.
32. Status is never colour-only. Every pill, dot and row state carries text or
    an `aria-label` too.
33. Async surfaces announce themselves: `role="alert"` on errors, `aria-busy`
    on loading, `aria-hidden` on decorative skeletons.

---

## 31. Known inconsistencies (record, do not "fix" silently)

These are real properties of the reference implementation. Some are deliberate,
some are latent bugs. Either way, **reproducing the UI means reproducing them.**
If you believe one should change, that is a separate, explicitly-scoped decision
- never a drive-by cleanup inside a UI task.

### 31.1 The authored brand yellow is not the rendered accent

| | Value |
|---|---|
| Authored | `--brand-yellow: #fef004`, `--color-yellow: #fef004`, `--color-brand-500: #fef004` |
| Rendered | `--accent: oklch(92% 0.18 105)` ≈ **`#f7ea3c`** |

`--brand-yellow` and `--color-yellow` are declared once in `@theme` and
**referenced by nothing**. Every yellow the user actually sees comes from
HeroUI's `--accent`. `#fef004` only survives in `src/lib/color.ts`,
`src/lib/constants.ts`, `src/lib/validators.ts` (as a default/validation
value) and the storefront badge default. Do not "unify" these.

### 31.2 Dark mode is fully specified but unreachable

`index.css` declares a complete `.dark, [data-theme="dark"]` block (~30 tokens,
`--background` ≈ `#050606`, `--surface` ≈ `#171919`, `--accent` ≈ `#f5e717`).
Nothing in the application ever sets `.dark`, `[data-theme="dark"]` or
`prefers-color-scheme`, and there is no theme toggle. **Light is the only
reachable mode.** The dark block is aspirational; it is not a second design.

### 31.3 `Card padding="none"` renders 16px, not 0

Documented in §11.2. The library's `.card` sets `padding: calc(var(--spacing)*4)`
and the app's `.card` never resets it. Every "flush" card in the codebase
(`padding="none" className="overflow-hidden"` around tables) is in fact
16px-padded. Verified in a browser.

### 31.4 `rounded-*` utilities are dead on `<Card>`

The app's `.card` rule lives in `@layer utilities` *after* all `rounded-*`
utilities, so it always wins on `border-radius`. `<Card className="rounded-2xl">`
renders 16px. Verified in a browser.

### 31.5 `design-tokens.ts` is documentation, not code

`src/lib/design-tokens.ts` exports `spacing`, `radius`, `shadow`, `fontSize`,
`layout`, `editor`, `semanticColors` and friends. **Nothing imports it.** The
only references to it in the entire source are two comments in `index.css`. It
mirrors the CSS; it is not the CSS. Its `semanticColors` block also disagrees
with reality (`success: #059669` vs the rendered `#36c85a`, `danger: #ef4444`
vs `#ff3549`, `warning: #f59e0b` vs `#f9a22a`) because it uses a different
(Tailwind-style) ramp. Treat `index.css` as the only source of truth.

### 31.6 `rounded-full` is not 9999px

`design-tokens.ts` says `full: '9999px'`; Tailwind v4 actually compiles
`.rounded-full` to `border-radius: 3.40282e38px` (its infinity clamp). Both
render as a full circle, so this is cosmetic - but do not quote `9999px` as
the emitted value.

### 31.7 The marketing page runs on a second palette

The landing hero uses a chroma-0 neutral scale (`#0a0a0a`, `#171717`, `#262626`,
`#545454`, `#e5e5e5`) instead of the semantic tokens, plus two off-brand yellows
(`rgb(250 204 21)` in the QR halo/scan gradients). Intentional contrast, but it
means "the palette" is not one palette.

### 31.8 Two different card systems are both in use

`src/components/ui/Card.tsx` is the app primitive. `src/pages/Placeholder.tsx`
imports `Card` **from `@heroui/react` instead**, so placeholder routes render a
24px-radius, 12px-gap, `--surface-shadow` card instead of the 16px app card.
One file, but it proves the two systems coexist in the same build.

### 31.9 `--border-secondary` is defined twice

`--border-secondary: var(--surface)` as a no-`color-mix` fallback, then
`--border-secondary: color-mix(in oklab, var(--surface) 78%, var(--surface-foreground) 22%)`
inside `@supports (color: color-mix(in lab, red, red))`. Both are correct; the
second only applies where `color-mix` exists. Modern browsers get the 78/22 mix.

### 31.10 Storefront chrome is intentionally its own system

The storefront uses `--storefront-*` variables with its own default palette
**Golden Yellow × Soft White** (golden-yellow header `#f5b301`, soft-white page
`#faf7f0`, golden accent `#f5b301`, dark readable text). This is the platform
default every new creator storefront resolves to before customisation. It is
not the product palette and must never be reused in product UI - see §26.

### 31.11 Small ones worth knowing

- `.t-tabs-pill` has a 1px border in `--separator` and `padding: 0`; the pill
  position is driven by an inline `transform`/`width`, not by padding.
- `--motion-spring` is redefined to `--motion-ease` under reduced motion.
- Scrollbar thumbs use a literal `9999px` radius (that one *is* a real 9999px,
  in the WebKit scrollbar rule).
- `font-extrabold` (800) leaks outside marketing: two storefront card titles
  and two product-card price lines use it.

---

## 32. What must not change

The load-bearing decisions. Changing any of these breaks the product's identity
or its accessibility, even if it looks "cleaner".

1. **The single accent.** One brand colour, used sparingly. A second product-UI
   accent is the fastest way to make this look like a different product.
2. **Pill-shaped buttons at 24px radius.** Rounded, friendly, unmistakably this
   system. Squaring them off is a redesign.
3. **Cards rest at `shadow-sm`, lift to `shadow-md`.** Two states, one step.
   No third level, no coloured glows.
4. **Borderless inputs.** Depth comes from `--field-shadow`. Adding a visible
   input border is the single most common way to break the look.
5. **The 4px spacing grid** with exactly three sanctioned optical exceptions
   (6px, 2px, 3px - see §5).
6. **One typeface: Inter**, five weights, one size/line-height scale.
7. **The responsive control-size rule.** Controls are *taller on mobile*
   (40/36/44 below 768px). Flattening that removes the thumb-friendly
   affordance.
8. **The 16px mobile input font.** It exists solely to stop iOS auto-zoom.
9. **112px of bottom padding** on mobile app content, so the bottom nav never
   covers the last row.
10. **`tabular-nums` on every comparable number.** Financial tables depend on
    digit alignment.
11. **Keyboard parity.** Every hover affordance has a matching focus-visible
    affordance. `.card-hover:focus-visible` lifting exactly like `:hover` is
    intentional and load-bearing.
12. **Designed loading, empty and error states** for every async surface.
    Never a bare spinner over an empty page.
13. **Sentence case copy** that explains consequences, not mechanisms.
14. **Data provenance labels** on financial figures (Authoritative / Derived).
15. **The reduced-motion escape hatch** on every animation.
16. **44px minimum touch targets**, achieved with `min-h-*` floors or
    `.link-comfort` rather than by enlarging the visual design.
17. **Storefront theming stays scoped.** `--storefront-*` never leaks into
    product UI; `--accent` is only remapped inside the storefront subtree.
18. **No inline page-level colour decisions.** Tokens only, always.

---

## 33. AI implementation rules

Instructions for an agent (human or model) building or changing UI in a project
that follows this system. Follow them in order; later rules never override
earlier ones.

### 33.1 Before you write anything

1. **Read this document first.** Do not start from a screenshot.
2. **Search the inventory (§24) before building.** If a component exists, use
   it. If a feature already owns the pattern, extend it rather than forking it.
3. **Find the existing token** before introducing a value. The token almost
   always exists. If it genuinely does not, add it in `index.css` *and* mirror
   it in `design-tokens.ts`, in the same change.
4. **Check whether the surface is themed.** Storefront components read
   `--storefront-*`; everything else reads the semantic layer.

### 33.2 While you build

5. **Use semantic variables, never literals.** `var(--surface)`, not `#feffff`.
   The only sanctioned literal palettes are the brand ramp and the marketing
   neutral scale (§3.4, §3.5).
6. **Never mix the two colour layers.** No `var(--storefront-*)` outside the
   storefront subtree.
7. **Compose from the scale.** Spacing from the 4px grid, radius from the
   6-step scale, shadows from the 5-level scale, type from the 10-step scale.
   If you cannot find a value, the design probably does not want it.
8. **Let the component own its own styling.** Do not restate a border radius on
   a `<Card>`; do not add `p-0` hoping it beats the base class; do not pass
   `rounded-*` to `<Card>` (§11.2, §31.4).
9. **Reach for `min-h-*` floors, not one-off heights.** Sizes are responsive
   (§9.1); a floor is the sanctioned way to hold a control at 44px.
10. **Use the existing interaction utilities** - `.card-hover`, `.press-subtle`,
    `.press-strong`, `.transition-standard`, `.fade-up`, `.animate-enter`,
    `.skeleton-crossfade`, `.notice-in`, `.chevron-rotate`, `.expand-animated`,
    `.link-comfort`, `.field-error-reserve`, `.carousel-track` - instead of
    hand-rolled `transition-all` / `hover:opacity-90` / `active:scale-95`.
11. **Every async surface ships three states.** Loading, empty, error. Use the
    catalogue in §16.
12. **Every interactive element ships four.** Rest, hover, focus-visible,
    disabled. Plus pressed where it is a button or a card.
13. **Match keyboard to pointer.** If it lifts on hover, it lifts on
    focus-visible. If it opens on click, it opens on Enter and Space.
14. **Respect the layers.** Utilities beat components beat base. When a
    library class and an app class disagree, the app class wins - design
    around that rather than fighting it with `!important`.
15. **No new colour, no new font, no new radius, no new shadow.** Each of those
    is a system-wide decision, not a component-level one.

### 33.3 Motion and accessibility

16. **150ms for state, 200ms for entrances, 300ms maximum.** Anything longer
    needs a reason in the PR description.
17. **Animate `transform` and `opacity` only.**
18. **Every animation gets a `prefers-reduced-motion` branch.** The global
    block already neutralises most of them; check before you add a new one.
19. **Never remove an outline** without providing an equally visible
    replacement.
20. **Status is never colour alone.** Pair every colour with text, an icon, or
    an `aria-label`.
21. **Touch targets are 44px**, even when the visual is smaller.
22. **Money and counts use `tabular-nums`.** Missing values render `-`.

### 33.4 Fidelity discipline

23. **Do not redesign.** If a task seems to require a different look, stop and
    ask. This document describes the target; it is not a starting point.
24. **Do not normalise the inconsistencies in §31.** They are the reference
    behaviour. Fixing one is a separate, deliberate change.
25. **Do not add a second accent, a second font, or a second card system.**
26. **Verify at 375, 640, 768, 1024 and 1280px** before calling a UI task done.
    Several behaviours (control heights, input font, card padding, gutters,
    bottom padding) change across those breakpoints.
27. **Verify computed styles, not intentions.** A one-off `getComputedStyle`
    probe catches cascade surprises that reading the JSX never will - §31.3
    and §31.4 are both invisible in source and obvious in the browser.
28. **Prefer editing a shared component over adding a variant string** in a
    feature. Duplicated style strings are a defect.
29. **Leave the build green.** Type-check, lint, and the test suite before you
    report done.
30. **If you deviate, write down why** - in the PR, next to the code. Silent
    drift is how a design system dies.

---

## 34. Fidelity checklist

Run this before declaring any UI task complete. Every line is a real, measured
property of the reference implementation.

### 34.1 Foundations

- [ ] Font is Inter (400/500/600/700/800), loaded once, with the system fallback stack.
- [ ] Background is `--background`; raised surfaces are `--surface`; there is no third "card white".
- [ ] Exactly one accent, and it is `--accent` (not `--brand-yellow`, see §31.1).
- [ ] All spacing is a multiple of 4px, with only the 6px / 2px / 3px optical exceptions.
- [ ] All radius values come from the 6-step scale.
- [ ] All shadows come from the 5-level scale; cards are at `sm`/`md` only.
- [ ] Numbers that can change use `tabular-nums`.

### 34.2 Controls

- [ ] Button radius is 24px; gap is 8px; `box-shadow: none` at rest.
- [ ] Button heights are responsive: 40/36/44 below 768px, 36/32/40 from 768px.
- [ ] `sm` is 32–36px, `md` 36–40px, `lg` 40–44px - and the icon steps 20px→16px at 640px.
- [ ] No `button--md` class was written (it does not exist).
- [ ] Touch-critical buttons carry a `min-h-11` (or `min-h-12`) floor.
- [ ] Inputs are 12px radius, 8/12px padding, transparent border, `--field-shadow` depth.
- [ ] Input font is 16px below 640px and 14px from 640px; height 40px → 36px.
- [ ] One primary action per view.

### 34.3 Surfaces

- [ ] Cards are 16px radius, 1px `--border`, `--surface` fill, `shadow-sm`.
- [ ] Card gap is 12px (inherited from the library) - not hand-set to 16px.
- [ ] Card padding matches the prop: `none` 16px, `sm` 16px, `md` 16/24px, `lg` 24/32px.
- [ ] No `rounded-*` class was passed to `<Card>`.
- [ ] Dividers are `border-t border-separator` on the following element, never an `<hr>`.

### 34.4 Layout

- [ ] Page container is 1152px with 16/24/32px gutters at the three breakpoints.
- [ ] App shell is a 256px sidebar, 64px header, 1152px main measure.
- [ ] Vertical page rhythm is 24px between header / filters / content.
- [ ] Mobile main content has 112px bottom padding; 48px from 1024px.
- [ ] Nav switches to the bottom bar below 1024px, and the bottom bar is `safe-area` padded.

### 34.5 Motion

- [ ] Every duration is 150/200/300ms (marketing idles excepted).
- [ ] `--motion-ease` is the default curve; `--motion-ease-out` is entrance-only.
- [ ] Only `transform` and `opacity` are animated.
- [ ] Every animation has a `prefers-reduced-motion` branch.

### 34.6 States

- [ ] Loading, empty and error exist for every async surface.
- [ ] `role="alert"` on errors, `aria-busy` on loading, `aria-hidden` on skeletons.
- [ ] Empty states use a dashed border; error states a solid one.
- [ ] Nothing renders a bare spinner over an empty page.

### 34.7 Accessibility

- [ ] Every interactive element has rest / hover / focus-visible / disabled.
- [ ] Keyboard focus is the global 2px `--focus` outline, never removed.
- [ ] Status is never communicated by colour alone.
- [ ] Touch targets are at least 44px.
- [ ] Zoom to 200% does not break layout; nothing depends on hover alone.
- [ ] Landmarks, headings and labels are in order.

### 34.8 Fidelity discipline

- [ ] No hex literal was added to a component.
- [ ] No new accent, font, radius or shadow was introduced.
- [ ] No shared component was duplicated inside a feature.
- [ ] No inconsistency from §31 was silently "fixed".
- [ ] Checked at 375, 640, 768, 1024 and 1280px.
- [ ] Type-check, lint and tests pass.

---

*End of specification. Every value above was read from the implementation or
measured in a browser. Where the two disagreed, the browser won.*