---
name: LifeOS Design Specification
version: 1.0.0
standard: Two-Layer UI Drift Shield
source_of_truth: src/css/newtab/base.css
theme:
  mode: dark
  palette:
    canvas: "#0d0d12"          # app background (--bg-color)
    surface: "#161622"         # solid cards, popovers, drawers
    surfaceGlass: "rgba(30, 41, 59, 0.55)"  # --card-bg
    borderSubtle: "rgba(255, 255, 255, 0.08)" # --card-border
    primaryAccent: "#8b5cf6"   # --accent-color
    primaryAccentHover: "#7c3aed"
    accentGlow: "rgba(139, 92, 246, 0.35)"
    textMain: "#f8fafc"        # --text-primary
    textMuted: "#94a3b8"       # --text-secondary
    textFaint: "#64748b"       # --text-muted
    success: "#10b981"
    danger: "#ef4444"
    warning: "#f59e0b"
    info: "#3b82f6"
typography:
  family: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  mono: '"Fira Code", monospace'
  sizes:
    display: 28px
    h1: 22px
    h2: 18px
    body: 14px
    small: 12px
    micro: 11px
  numbers: tabular-nums   # all counters, timers, BIST prices, KPSS net scores
spacing:
  unit: 4px
  scale: [4, 8, 12, 16, 20, 24, 32, 40, 60]
radii:
  sm: 4px
  md: 8px
  lg: 12px
  pill: 999px
motion:
  fast: 120ms
  base: 200ms
  slow: 320ms
  easing: cubic-bezier(0.4, 0, 0.2, 1)
---

# Design Specification — LifeOS

> Single visual contract for every surface: new tab dashboard, popup, side panel,
> settings drawer, content-script overlays. Values above map 1:1 to CSS custom
> properties in `src/css/newtab/base.css`. If a hex code is not in this file,
> it does not exist.

## 1. Visual Atmosphere & Philosophy

**Calm instrument panel, not a launchpad.** LifeOS is a private, local-first
life OS opened dozens of times a day. It must read instantly, never shout.

- **Dark by default, glass as optics.** Canvas `#0d0d12` is the only true
  background. Surfaces are translucent slate lifted with a 16px backdrop blur,
  never a solid white box. Glass is a *layering* tool, not decoration.
- **One accent, earned.** Violet `#8b5cf6` belongs to the active state, the
  primary action and the current sidebar item — nothing else. Two accents on
  screen at once is a bug.
- **Density with air.** This is a data-dense app (KPSS nets, BIST candles,
  prayer times, pomodoro rings). Every dense block gets breathing room at the
  container edge; the density lives inside the card, not between cards.
- **Quiet motion.** 200ms fades and 4–8px lifts. Timers and rings may pulse;
  layouts never bounce.
- **Turkish-first typography.** Inter handles `ı İ ğ ş ç ö ü` cleanly. Never
  rely on a fallback font for Turkish glyphs — no condensed display fonts.

## 2. Component Guidelines

### Cards & Surfaces
- Base card: `surfaceGlass`, `borderSubtle` 1px, `radii.md`, `16px` inner padding.
- Hover: `--card-bg-hover`, border opacity `0.14`, **no** scale transform.
- Never nest more than one glass layer; inner regions use flat `surface`.

### Navigation
- Sidebar item: 8px vertical / 12px horizontal padding, `radii.md`, muted text.
- Active item: accent text + left 2px accent bar + `rgba(139,92,246,0.12)` fill.
- Icons 18px, stroke 1.75, always paired with a label above 1024px.

### Buttons
- Primary: accent gradient (`#8b5cf6 → #6d28d9`), white text, `radii.md`, 34px height.
- Secondary: transparent, `borderSubtle` border, `textMain` label.
- Destructive: `danger` text, transparent fill until hover.
- One primary button per view section; if two compete, demote one.

### Forms & Inputs
- Background `rgba(15, 23, 42, 0.4)`, 1px `borderSubtle`, `radii.sm`.
- Focus: accent border + 3px `accentGlow` ring. Focus is never removed.
- Labels 12px `textMuted`, above the field, never placeholder-only.

### Data Display
- All numerals: `font-variant-numeric: tabular-nums` so prices and timers stop
  jittering.
- Gains `#4ade80`, losses `#f87171` — colour **plus** an explicit `+`/`−` sign.
- Charts: accent for the primary series, `textFaint` for gridlines, no shadows.

### Feedback
- Toasts: bottom-right, `surface`, left 3px status bar, 4s auto-dismiss.
- Errors are inline near the failed action; never a bare modal alert.
- Loading uses skeletons in `rgba(255,255,255,0.04)`, not spinners, for lists.

### Empty States
- One 20px icon, one sentence, one action. No illustrations, no marketing copy.

## 3. Do's & Don'ts

**Do**
- Reference tokens (`var(--accent-color)`), never raw hex in a component file.
- Keep a single visual hierarchy per view: title → primary control → content.
- Test every new surface at 320px (popup), 400px (side panel) and 1440px.
- Give interactive elements a visible `:focus-visible` state.
- Use `rgba(255,255,255,0.08)` borders on dark — pure white borders vibrate.

**Don't**
- Don't introduce a second accent colour, gradient hue or neon glow.
- Don't use glassmorphism for readability-critical text (KPSS questions, verse text).
- Don't animate `width`/`height`/`top`; animate `transform` and `opacity` only.
- Don't ship light-mode styles as an afterthought — this app is dark-only by contract.
- Don't hardcode px spacing outside the 4px scale (6/10/14px are legacy tokens).
- Don't add decorative illustrations, emoji-heavy headings or AI-slop gradients.
- Don't let a card grow past 200 lines of CSS — split by responsibility instead.
