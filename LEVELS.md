# Level format

Levels are data. Each level is one file, `levels/<id>.json`, and `levels/index.json` lists the
ids in the order the first screen shows them. The game reads only that list, then each listed
file. A level that fails a check, or an id in the index that is malformed or repeated, is skipped
with a console warning; the others still play.

Check a file before adding it:

```sh
node tools/validate-level.mjs levels/<id>.json   # prints "ok" and exits 0, or names each problem and exits 1
npm run validate-levels                          # checks the index and every listed level
```

The checks live in `tools/level-rules.mjs` and are the same code the game runs.

## levels/index.json

```json
{ "levels": ["first-spark", "static-storm", "overdrive"] }
```

`levels` is a non-empty array of ids, no repeats. Each id must have a matching `levels/<id>.json`.

## Fields

Every field is required and no other field is allowed. "Whole" means an integer.

| Field | Type | Allowed | What it does |
| --- | --- | --- | --- |
| `version` | whole | `1` | Format version. |
| `id` | string | 1 to 32 characters, lowercase letters, digits and single hyphens (`first-spark`); must equal the file name without `.json` | Identifies the level and its best score. |
| `name` | string | 1 to 28 characters | Shown in the level list. |
| `blurb` | string | 1 to 90 characters (keep it to one short line) | Shown under the name. |
| `tasks` | whole | 3 to 12 | Chains to finish to clear the level. Each finished chain is one task. |
| `chainStart` | whole | 2 to 6 | Bubbles in the first chain. |
| `chainMax` | whole | 2 to 8, and at least `chainStart` | Each finished chain adds one bubble, up to this many. |
| `coins` | whole | 0 to 100 | Total coins that appear during the round. Coins come in rows of 3 to 5 and fade after 7 seconds. |
| `lives` | whole | 1 to 5 | Hits or timeouts the player can take. |
| `taskSeconds` | number | 6 to 40, and at least 1.5 x `chainMax` (12 for 8 bubbles) | Seconds on the clock for each chain. Running out costs a life and deals a new chain. The 1.5 seconds per bubble leave time to reach the longest chain on any screen. |
| `hazardsStart` | whole | 0 to 8 | Red static at the start. |
| `hazardsPerTask` | number | 0 to 2 | Static added per finished chain (rounded down overall, so `0.5` adds one every two chains). |
| `hazardSpeed` | number | 8 to 60 | Static speed in percent of the arena's short side per second. |
| `speedGrowth` | number | 0 to 0.25 | Extra static speed per finished chain, as a fraction (`0.1` = 10% faster each chain). |
| `hue` | whole | 45 to 170 or 225 to 320 | OKLCH hue for the bubbles and background light. 321 to 44 is kept for the red static and 171 to 224 for the cyan spark, so bubbles never look like either. |

### Round cap

A coin reports 10 and a chain 50 to the arcade, and one round may pay at most 1000. So every
level must satisfy `coins x 10 + tasks x 50 <= 1000`. Plan a good round near the cap; for
example 6 tasks and 70 coins is exactly 1000.

## Complete example

`levels/static-storm.json`:

```json
{
  "version": 1,
  "id": "static-storm",
  "name": "Static Storm",
  "blurb": "More static after every chain.",
  "tasks": 6,
  "chainStart": 3,
  "chainMax": 6,
  "coins": 70,
  "lives": 3,
  "taskSeconds": 16,
  "hazardsStart": 2,
  "hazardsPerTask": 1,
  "hazardSpeed": 18,
  "speedGrowth": 0.1,
  "hue": 255
}
```

To add a level: write `levels/<id>.json`, run the validator, add the id to `levels/index.json`
in the order it should appear, and run `npm run build` so `dist/levels/` gets the new file.
