# Zing Field

A fast, bright browser game made for quick bursts of stimulation. Steer a glowing spark
through numbered bubbles in order, grab gold gems on the way and dodge the red static.
Every touch gives a sound, a burst and a number, and each finished chain makes the next one
longer and the static faster.

- **Goal:** finish every chain in the level (touch bubbles 1, 2, 3… in order before the clock bar empties).
- **Lose:** touching red static or letting the clock run out costs a life; no lives left ends the round.
- **Score:** gems give 10 points, more with a quick streak (x2 to x5); each bubble 20; each chain 100 plus 10 per second left. The best score per level is kept in this browser (`localStorage`).
- **Levels:** First Spark, Static Storm and Overdrive, read from `levels/index.json`. See [LEVELS.md](LEVELS.md).

## Controls

| Action | Mouse | Touch | Keyboard |
| --- | --- | --- | --- |
| Move the spark | Point where it should go | Tap or drag; it glides to your finger | Arrow keys or W A S D |
| Start a round | Click **Start** | Tap **Start** | Enter |
| Pause / resume | Pause button (top right) | Pause button | Esc or P |
| Restart | **Restart** (pause) or **Play again** (end) | Same | R on the end or pause screen |
| Sound on / off | Speaker button (top right) | Speaker button | M |

Choose a level on the first screen with a click, a tap or the arrow keys. Sound is made in
code with the Web Audio API and nothing plays before the first click, tap or key press.

## Play to earn

The arcade that hosts the game can put `window.PlayToEarn` on the page. The game only
reports events and works the same without it:

- `window.PlayToEarn?.start()` when a round starts, including restarts;
- `window.PlayToEarn?.coin()` for each gem collected;
- `window.PlayToEarn?.task()` for each finished chain;
- `window.PlayToEarn?.end()` once when a round ends: won, lost, restarted or left for the menu.

Gems are spawned from a fixed per-level budget, away from the spark, and fade after seven
seconds, so nothing counts for waiting. Every level must keep `coins x 10 + tasks x 50 <= 1000`,
which `tools/validate-level.mjs` and the game both enforce. Coins and chains for the round are
shown in the top bar while playing and on the end screen. The game holds no money, addresses
or wallet code and makes no network requests beyond its own level files.

## Install, preview and rebuild

Needs Node 18 or newer (checked with Node 24.21 and npm 11.19).

```sh
npm ci                 # install from package-lock.json
npm run dev            # development server with hot reload
npm run build          # typecheck (tsc --noEmit) and build the static export into dist/
npm run preview        # serve dist/ locally to try the production build
npm run validate-levels  # check levels/index.json and every listed level
node tools/validate-level.mjs levels/overdrive.json   # check one level: prints ok, exits 0 or 1
```

`dist/` is committed and is what gets hosted. It uses relative paths only (`base: "./"` in
`vite.config.ts`), so it works from any folder, gateway subpath or domain with no server. The
build copies `levels/*.json` into `dist/levels/` and `public/` (favicon, `cover.webp`) into `dist/`.

## Project layout

| Path | What it is |
| --- | --- |
| `src/game/engine.ts` | Canvas game loop, rules, input and drawing |
| `src/game/audio.ts` | Synthesized sound effects and the mute setting |
| `src/App.tsx`, `src/styles.css` | Menu, top bar, pause and end screens |
| `src/levels.ts` | Loads `levels/index.json`, skips any level that fails the checks |
| `tools/level-rules.mjs` | The level checks, shared by the game and the validator |
| `tools/validate-level.mjs` | Command-line validator for one level file |
| `levels/` | Level data, one JSON file per level |
| `cover.webp` | 1280x800 picture of the game in play (also in `public/` and `dist/`) |
| `DESIGN.md`, `LEVELS.md`, `VALIDATION.md` | Design system, level format, check results |

## Checks run for this delivery

All run on 2026-12-26 against the final source; details and limitations are in
[VALIDATION.md](VALIDATION.md).

- `npm run build` (includes `tsc --noEmit`): passed, no type errors.
- `npm run validate-levels`: all three levels `ok`. Nine bad-level cases rejected with exit 1.
- Headless Chromium play test of the built `dist/` (40 checks): passed 40/40. It covers the first screen at 320, 360, 390
  and 1440 wide, a full won round, a lost round, keyboard, mouse and touch input, pause, restart, mute,
  PlayToEarn call counts, a broken level being skipped, no page scroll and no console errors.
- Design probe `taste.mjs` on `dist/`: 16/16 checks passed.
- Not run: Safari/WebKit, physical phones, a screen reader session, listening to the audio.
