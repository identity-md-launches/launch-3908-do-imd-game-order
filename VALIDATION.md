# Validation record

Worker's own report on the final source and `dist/` export, 2026-12-26. It is not an independent certification.
This is the second round: a revision of the accepted first version after a reviewer's ten findings.

## Scope and assumptions

- Product: Zing Field, a single-page canvas game (Vite 5, React 18, TypeScript 5). Export in `dist/`, relative paths (`base: "./"`).
- Screens reviewed: the first screen (menu and level choice), play with the top bar, pause, the end screen for a win and for a loss.
- Assumptions: English only (RTL and localisation not applicable); dark theme only by design; "task" = one finished chain.
- Browser checks used scripted headless Chromium 161 and Playwright's WebKit build. Requests were answered from `dist/` under a fake origin and subpath (`http://zing.test/sub/path/`), so broken relative URLs would have shown up. The system font was Liberation Sans. The scripts lived in `test/scratch/`, which is not submitted.

## Commands and results

| Command | Result |
| --- | --- |
| `npm run build` (runs `tsc --noEmit`, then `vite build`) | Passed. No type errors. JS 171 kB (56 kB gzip), CSS 7.4 kB. |
| `npm run validate-levels` | `ok` for first-spark, static-storm, overdrive. |
| `node tools/validate-level.mjs` on scratch files | The valid file printed `ok`, exit 0. `chainMax` 8 with `taskSeconds` 6 named the problem, exit 1. Invalid JSON exit 1. |
| Finding checks (58) on the **previous** export, Chromium | 30 failed: every finding reproduced. |
| Finding checks (58) on the final `dist/` | Chromium 58/58, WebKit 58/58. |
| Play test (24) on the final `dist/` | Chromium 24/24, WebKit 24/24. |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 16/16 checks passed: render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion, share. |

Play test coverage:
- **Real rounds:** a scripted player using only mouse moves cleared First Spark, Static Storm and Overdrive with the static on, in both browsers. Those rounds were worth 850 to 1000 of the 1000 cap (48 to 70 coins, 5 to 8 chains). `start` and `end` were sent once each, and `coin` and `task` counts matched the end screen.
- **Lost round:** static placed on the spark through the `#debug` hook until no lives were left: "Out of lives", one `end`.
- **Input:** Enter starts, arrow keys steer, Escape pauses and resumes, R restarts, M mutes and is stored. Touch taps at 360 wide finished chains.
- **Audio:** no `AudioContext` before the first click, one after Start.
- **Data:** a broken `static-storm.json` was skipped with a warning; the other two levels stayed playable.
- **Without `window.PlayToEarn`** the game plays the same.
- **Errors:** no console errors, page errors, missing files or external requests.
- **Frame rate:** about 60 fps in Chromium and 37 to 42 fps in WebKit at 1280x800, both in software rendering.

## Revision: reviewer findings

All ten reproduced on the previous export and are fixed.

| Finding | Fix | Recheck |
| --- | --- | --- |
| High: Start cut off on landscape phones and with long level lists | Start is sticky in the menu panel (`src/styles.css`, `.menu .button.primary`); a shadow in the panel color hides rows around it; the focused row is kept clear of it | Fully visible at 844x390, 640x360 and 568x320 with 3 levels, 360x740 with 5 and 8, 390x844 with 6, 1440x900, 640x360 and 320x568 with 8. |
| Bad or repeated id disabled the game | `src/levels.ts` skips the entry with a warning; only an index without a `levels` list is an error. `npm run validate-levels` stays strict | Valid levels listed, Start enabled |
| Best score lost on Restart or Choose level | Saved before the early return in `onEnd`; Restart ends the running round first (`src/App.tsx`) | 3000 kept in both cases; still one `end` per round |
| "Chain done" cut off at the edge | Floating text is clamped inside the canvas and below the top bar (`src/game/engine.ts`, `draw`) | Whole text inside at spark x 40 and 325 of 360 |
| Validator accepted unbeatable clocks | `taskSeconds` must be at least 1.5 x `chainMax` (`tools/level-rules.mjs`, `LEVELS.md`) | See the simulation below |
| "Gems" against "Coins"; clock not mentioned | New lead line; "coins" in the page, `index.html` and all documents | Read on screen |
| Ctrl+R, Ctrl+P taken over | Keys with Ctrl, Cmd or Alt are ignored, in `src/App.tsx` and also for movement in the engine | `defaultPrevented` false |
| Arrow keys did not reach the level list | The first arrow on the menu focuses the checked level | First arrow focuses, second moves the choice |
| Round ran on after the frame lost focus | Window `blur` pauses. The pause panel does not take focus back from the host page | Tested in a real iframe with a field outside it |
| Resize kept old sizes and speeds | Radii and static speed are recomputed from the new unit, and objects are kept inside. Recomputing avoids the drift that scaling a value at its minimum size would cause | Four sizes in a row in one chain |

Clock simulation: 1500 generated chains for each of 2, 5, 6, 7 and 8 bubbles on six screen sizes, straight lines at top speed without reaction time. At 1.5 seconds per bubble (never under 6 s) at most 2.0% of the 5 to 8 bubble chains cannot be finished (844x390; 0.1% or less on the other five sizes).

Found while checking, and fixed:
- **The end screen had the same fault as the menu:** at 640x360 and 568x320 "Play again" was cut off or out of sight. Short screens now use compact tiles and buttons side by side.
- **Start could hide more levels without a hint:** the legend now reads "Level 1 of 3".
- **Unhandled promise rejection without an audio device** (seen in WebKit): now ignored, the game plays silently.
- **A frame hidden by its host measures 0 px,** which would have pushed all objects into a corner: the last arena is kept.

## Better Interface review

| Domain | Status | Evidence |
| --- | --- | --- |
| Accessibility | Checked, partly | Native buttons and radio inputs. `:focus-visible` 3px outline (`src/styles.css:70`). The Sound toggle uses `aria-pressed` (`src/App.tsx:244`). A polite live region announces chains, hits and the result (`src/App.tsx:262`). A focused level row is never behind Start. Reduced motion turns off shake, drift and pulses and cuts particles. Hit targets are 44px or more. **Not verified:** a screen reader session, 200% browser zoom, forced colours. Canvas objects are not exposed to assistive technology; state is announced through the live region instead. |
| Layout | Checked | Main action of every panel in view from 568x320 to 1440x900. Safe areas respected. RTL is not applicable. |
| Writing | Checked | One name per thing (coins, chains, static). Verb-first buttons, sentence case, errors that say what to do. |
| Typography | Checked | Five-token scale with four sizes rendered on the first screen. Weights 400, 700 and 800. Tabular figures for numbers. |
| Colors | Checked | Semantic tokens. The probe measured all first-screen text at 4.5:1 or better. Canvas pairs were not measured. |
| UI | Checked | Transitions name their properties. Press scale is 0.96. Icons use `currentColor`. No border and shadow on the same surface. |

Findings of the first round, all fixed then: bubbles that looked like static or like the spark (hue ranges, `tools/level-rules.mjs:24` and `:71`; chroma, `src/game/engine.ts:483`), Start below the fold at 320x568, 15 fps at 1440 (`buildLayers()`, `src/game/engine.ts:637`), a tap that did not move the spark (`src/game/engine.ts:255`), a stray focus ring at page load (`src/App.tsx:188`), an unused token.

## Limitations

- Not tested: Safari itself (only Playwright's WebKit build), Firefox, physical phones, real multitouch hardware.
- Sounds were not listened to. Only the `AudioContext` timing and the mute storage were checked.
- Difficulty was checked with a scripted player that reacts faster than a person, not with user testing.
- Hosting is not part of this delivery; the committed `dist/` is the export.

## Completion

Complete for the stated scope, with the limitations above.
