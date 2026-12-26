# Zing Field design system

## Overview

Zing Field is a one-screen arcade game for players who want quick, high-feedback play. The
look is a dark night field with saturated light: a cyan player spark, gold coins, red static and
level-tinted bubbles. Interface chrome stays quiet and sits at the edges of the scene so the
canvas carries the energy. The DOM layer (menu, top bar, pause and end panels) is defined in
`src/styles.css` and `src/App.tsx`; the canvas art is drawn in `src/game/engine.ts`.

Rules for the whole product: one filled gold action per panel, sentence case everywhere, no
caps labels, numbers in tabular figures, and nothing that scrolls the page.

## Colors

Semantic tokens in `src/styles.css` (`:root`, hex notation). Components use only these.

| Token | Value | Use |
| --- | --- | --- |
| `--color-bg` | `#0d0b1e` | Page and arena base |
| `--color-surface` | `#1a1636` | Panels (menu, pause, end) |
| `--color-surface-raised` | `#241f48` | Level rows, secondary buttons, summary tiles |
| `--color-text` | `#f4f1ff` | Primary text |
| `--color-text-muted` | `#bdb6e0` | Labels, notes, blurbs |
| `--color-accent` | `#ffd23f` | The one primary button, the title and the final score; same gold as coins |
| `--color-on-accent` | `#1d1600` | Text on the accent |
| `--color-spark` | `#7cf3ff` | Clock bar, selected level ring; same cyan as the player |
| `--color-danger` | `#ff6b8e` | Low lives, low clock |
| `--color-focus` | `#7cf3ff` | Focus outline |

One-off hover values: `.button:hover` `#322b63`, `.button.primary:hover` `#ffe070`, selected level
row `#2f2860`. The menu background is two radial glows over `--color-bg` (`.app`).

Canvas colors (`src/game/engine.ts`): player `#7cf3ff` with white highlight, coins `#ffd23f`
outlined `#fff4c2`, static `#ff4f7b` outlined `#ffc2d1`, bubbles `oklch(L C <level hue>)` via
`hue()`. The level hue range excludes red (static) and cyan (player), enforced in
`tools/level-rules.mjs`. The probe measured all DOM text pairs at 4.5:1 or better (see VALIDATION.md);
canvas text was not measured.

## Typography

System stack only, no web fonts: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
Weights 400, 700 and 800. Body line-height 1.5; headings and numbers 1.1 to 1.15.

| Token | Size | Role |
| --- | --- | --- |
| `--text-xs` | 13px | Stat labels, best score in level rows |
| `--text-sm` | 15px | Notes, blurbs, legend, summary labels |
| `--text-md` | 18px | Lead line, buttons, level names, stat values |
| `--text-lg` | 24px | Pause/end headings, summary values; title and final score on short screens |
| `--text-xl` | 44px | Game title (weight 800, `-0.03em`) and final score |

Canvas text: bubble numbers at 95% of the bubble radius, floating score pops at 16px, both 700. Pops are
clamped inside the canvas (8px from the sides, below the top bar), so no message is cut off.

## Layout

- The app is a fixed full-window frame (`html, body, #root` with `overflow: hidden`, `body` fixed),
  so nothing scrolls during play. The canvas fills the frame (`.arena`, `touch-action: none`).
- Top bar (`.topbar`, 72px, `--hud-height`): stats at the leading edge, 44px round tools at the
  trailing edge, clock bar along its bottom. Safe-area insets are respected. The engine keeps
  the same 72px band free of game objects (`TOP_BAND`).
- Panels (`.panel`) are centered, `min(26rem, 100% - 2rem)` wide, and scroll internally when the
  content is taller than the window. On the menu, Start is `position: sticky` at the panel's bottom
  edge, so a long level list scrolls behind it; a shadow in the panel color hides the rows around it,
  and `scroll-padding` plus `scrollIntoView` keep the focused row clear of it. The legend
  ("Level 1 of 8") says how many levels there are when some are scrolled out of view. Spacing uses `--space-1` to `--space-6` (4 to 32px).
- Game sizes scale with the arena: one unit is 1/100 of the short side below the top bar, with
  pixel minimums for touch (bubbles at least 20px radius, spark and static 12px, coins 9px). On a resize or rotation
  the running round is rescaled at once: positions, radii and static speed.
- Breakpoints: `max-width: 24rem` tightens stat gaps and panel padding; `max-height: 40rem`
  (landscape phones, 320x568) hides level blurbs, uses `--text-lg` for the title and final score,
  puts label and value of a summary tile on one line and lays `.actions` out in columns
  (`auto-fit, minmax(8rem, 1fr)`, an odd last button spans the row).
- Checked at 568x320, 640x360, 844x390, 320x568, 360x740, 390x844, 1280x800 and 1440x900.

## Elevation & Depth

Flat surfaces on a dark field. Panels use a 1px white 8% ring plus one soft drop shadow
(`box-shadow` on `.panel`), never a border. Level rows mark the level hue with an inset 4px
stripe and the selection with an inset 2px cyan ring. Canvas depth comes from translucent glows
behind the spark and coins and additive-looking particles.

## Shapes

Radii `--radius-sm` 10px, `--radius-md` 14px (buttons, rows, tiles), `--radius-lg` 22px (panels).
Icon buttons are circles. Canvas shapes: circles (spark, bubbles), diamonds (coins), seven-point
stars (static), dashed star outline while static warms up and cannot hurt.

## Components

- **Button** (`.button`, `.button.primary`; `src/styles.css`): 48px high (primary 52px), weight 700,
  `scale: 0.96` on press, 150ms transitions on background and scale only. One primary per panel.
- **Icon button** (`.icon-button`): 44px circle, 24px SVG in `currentColor`. Pause/Resume changes
  its `aria-label`; Sound is a toggle with `aria-pressed`.
- **Level row** (`.level-option`): a native radio input inside a label, so arrow keys and screen
  readers work; on the menu the first arrow key moves focus to the list from anywhere; focus ring drawn on the row with `:has(input:focus-visible)`.
- **Pause panel**: opens on Esc, P, the pause button, a hidden tab or when the window loses focus. Its
  main button takes focus, but only once the game's own frame has focus.
- **Stats** (`.stats`, a `<dl>`): label above value; `.is-low` turns lives red at one life.
- **Clock bar** (`.timer`, `.timer-fill`): scaleX transform, red under 25%.
- **Summary tiles** (`.summary`): coins collected and chains done on the end screen.
- **Live region**: a visually hidden `role="status"` paragraph announces chain progress, hits and
  the result.

## Do's and Don'ts

- Do add new screens as a `.panel` with one `h1`, one `.button.primary` and `.button` peers.
- Do reuse the color tokens; gold means "the action" or "coins", cyan means "you" or "time".
- Do keep new level hues inside the allowed ranges so bubbles never read as static or the spark.
- Don't add text inside the 72px top band of the canvas; it belongs to the top bar.
- Don't use `transition: all`, caps labels, or a second filled button in one panel.
- Recipe for another screen: add a `screen` value in `src/App.tsx`, render a `<main className="panel">`
  with a heading and `.actions`, focus its primary button through `primaryRef`.
