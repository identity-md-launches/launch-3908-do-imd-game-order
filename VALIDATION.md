# Validation record

Worker's own report on the final source and `dist/` export, 2026-12-26. It is not an independent certification.

## Scope and assumptions

- Product: Zing Field, a single-page canvas game (Vite 5, React 18, TypeScript 5). Export in `dist/`, relative paths (`base: "./"`).
- Screens reviewed: the first screen (menu and level choice), play with the top bar, pause, the end screen for a win and for a loss.
- Assumptions: English only (RTL and localisation not applicable); dark theme only by design; "task" = one finished chain, "coin" = one gem.
- Browser checks used a scripted headless Chromium (Playwright 1.x headless shell) that answered requests from `dist/` under a fake origin and subpath (`http://zing.test/sub/path/`), so broken relative URLs would have shown up. No interactive browser tool was available in this assignment.

## Commands and results

| Command | Result |
| --- | --- |
| `npm run build` (runs `tsc --noEmit`, then `vite build`) | Passed. No type errors. JS 169 kB (55 kB gzip), CSS 6.6 kB. |
| `npm run validate-levels` | `ok` for first-spark, static-storm, overdrive. |
| `node tools/validate-level.mjs` on 9 scratch cases | Passed 9/9: the valid file printed `ok` with exit 0. Wrong id, payout over 1000, a reserved hue, fractional tasks, an unknown field, chainMax below chainStart, missing fields and invalid JSON each exited 1 and named the problem. |
| Headless Chromium play test of `dist/` (scratch script, 40 checks) | Passed 40/40 (details below). |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 16/16 checks passed: render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes (4 sizes: 13, 15, 18, 44px), type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion, share. |

Play test coverage:
- **First screen at 390x844:** title, three levels and Start all in view; no page scroll. **At 320x568, 360x740 and 1440x900:** Start in view, no scroll.
- **Audio:** no `AudioContext` exists before the first click, and exactly one is created after Start.
- **Won round (First Spark):** steered with real mouse moves (hazard hits turned off through the `#debug` hook so the win path could be reached reliably). The level ended with "Level clear". PlayToEarn counts were start 1, task 5, coin 24, end 1. The end screen showed "Coins collected 24" and "Chains done 5 of 5". The best score was stored.
- **Restart and pause:** R restarts and sends one more `start`. Escape pauses. "Choose level" sends `end` (start 2, end 2).
- **Lost round (Overdrive):** static placed on the spark until no lives were left. "Out of lives", start 1, end 1.
- **Input:** arrow keys move the spark. Touch taps at 360 wide (`hasTouch`, `isMobile`) steered through 2 full chains. Enter starts from the menu. Mute is stored.
- **Level loading:** a broken `static-storm.json` served in its place was skipped, with a warning naming the problems; the other two levels stayed playable.
- **Errors:** no console errors, page errors, failed local requests or external requests in any run.
- **Frame rate:** 58.5 fps at 1440x900 in headless software rendering after the fix below (15 fps before it).

Screenshots were viewed for: menu at 390 (probe shot), menu at 320, play at 320, play at 1440, and the cover. They were saved under `test/scratch/`, which is not submitted.

## Better Interface review

| Domain | Status | Evidence |
| --- | --- | --- |
| Accessibility | Checked, partly | Native buttons and radio inputs. `:focus-visible` 3px outline (`src/styles.css:70`). The Sound toggle uses `aria-pressed` (`src/App.tsx:218`). A polite live region announces chains, hits and the result (`src/App.tsx:236`). Reduced motion turns off shake, drift and pulses and cuts particles. Hit targets are 44px or more. **Not verified:** a screen reader session, 200% browser zoom, forced colours. Canvas objects are not exposed to assistive technology; state is announced through the live region instead. |
| Layout | Checked | Checked at 320, 360, 390, 1280 and 1440 widths plus 568 high. Stats sit at the leading edge and tools at the trailing edge, and safe areas are respected. RTL is not applicable. |
| Writing | Checked | Verb-first buttons (Start, Resume, Restart, Play again, Choose level). Sentence case. Plain errors that say what to do ("Unable to load levels… Reload the page to try again."). |
| Typography | Checked | Five-token scale with four sizes rendered on the first screen. Weights 400, 700 and 800. Tabular figures for numbers. |
| Colors | Checked | Semantic tokens only. The probe measured all DOM text at 4.5:1 or better. Canvas pairs were not measured. |
| UI | Checked | Transitions name their properties (no `transition: all`). Press scale is 0.96. Icons use `currentColor`. No border and shadow on the same surface. |

### Findings and fixes

1. **High, colors: bubbles in a red level looked like hazards.** `src/game/engine.ts:453` divided chroma by 250, giving out-of-gamut colours. With hue 25 (Overdrive) every bubble rendered pure red, the hazard colour (seen in the 1440 play screenshot). **Fix:** the divisor is now 1000. Levels may no longer use hue 321 to 44 (`tools/level-rules.mjs:22`), and Overdrive now uses hue 125. **Recheck:** the screenshot shows green bubbles, and a level with a red hue is now rejected.
2. **Medium, colors: the next bubble looked like the player.** At hue 190 (Static Storm) the highlighted bubble was the same cyan as the spark (cover draft). **Fix:** hues 171 to 224 are now reserved (`tools/level-rules.mjs:65`), and Static Storm uses hue 255. **Recheck:** the cover shows blue bubbles and a cyan spark.
3. **High, layout: Start was below the fold at 320x568.** The level rows and lead pushed the button off screen (play test FAIL). **Fix:** a `@media (max-height: 40rem)` block in `src/styles.css` hides the blurbs and shrinks the title and lead. **Recheck:** PASS.
4. **Medium, UI/performance: 15 fps at 1440.** The gradients and dot grid were redrawn every frame. **Fix:** they are pre-rendered once per size in `buildLayers()` (`src/game/engine.ts:606`) and the background drifts by moving the cached image. **Recheck:** 58.5 fps.
5. **Medium, accessibility/input: a tap did not move the spark.** Lifting the finger cleared the target. **Fix:** the spark now glides to the last touched point (`src/game/engine.ts:242`). **Recheck:** touch taps finish chains.
6. **Low, accessibility: a focus ring showed on Start at page load** because Start was focused by code. **Fix:** focus moves only on later screen changes, and Enter starts from the menu (`src/App.tsx:141`, `src/App.tsx:166`). **Recheck:** the probe's 390 shot shows no stray ring, and Enter starts a round.
7. **Low, colors: an unused `--color-border` token.** Removed.

## Limitations

- Not tested: WebKit/Safari, Firefox, physical phones, real multitouch hardware.
- Sounds were not listened to. Only the `AudioContext` timing and the mute storage were checked.
- The won-round test protected the spark from hazards. Difficulty balance comes from my judgement and short runs, not from user testing.
- Frame rate was measured in headless software rendering only.
- Hosting is not part of this delivery; the committed `dist/` is the export.

## Completion

Complete for the stated scope, with the limitations above.
