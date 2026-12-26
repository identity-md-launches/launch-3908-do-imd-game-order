// Level rules shared by the game (src/levels.ts) and tools/validate-level.mjs.
// Plain JavaScript with no imports, so it runs in the browser and in plain Node.

export const COIN_VALUE = 10;
export const TASK_VALUE = 50;
export const ROUND_CAP = 1000;
// The clock must leave time to reach the longest chain's bubbles on wide and tall screens alike.
export const SECONDS_PER_BUBBLE = 1.5;

// [field, kind, min, max]. "int" must be a whole number, "num" any finite number.
export const NUMBER_FIELDS = [
  ["version", "int", 1, 1],
  ["tasks", "int", 3, 12],
  ["chainStart", "int", 2, 6],
  ["chainMax", "int", 2, 8],
  ["coins", "int", 0, 100],
  ["lives", "int", 1, 5],
  ["taskSeconds", "num", 6, 40],
  ["hazardsStart", "int", 0, 8],
  ["hazardsPerTask", "num", 0, 2],
  ["hazardSpeed", "num", 8, 60],
  ["speedGrowth", "num", 0, 0.25],
  // Hues 321 to 44 are kept for the red static, so bubbles never look like hazards.
  ["hue", "int", 45, 320],
];

export const STRING_FIELDS = [
  ["id", 1, 32],
  ["name", 1, 28],
  ["blurb", 1, 90],
];

export const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const KNOWN = new Set([...NUMBER_FIELDS.map((f) => f[0]), ...STRING_FIELDS.map((f) => f[0])]);

/**
 * Check one parsed level. Returns a list of problems; an empty list means the level is valid.
 * expectedId: the id the file name or index promises, or undefined to skip that check.
 */
export function checkLevel(level, expectedId) {
  const problems = [];
  if (level === null || typeof level !== "object" || Array.isArray(level)) {
    return ["the level must be a JSON object"];
  }
  for (const key of Object.keys(level)) {
    if (!KNOWN.has(key)) problems.push(`unknown field "${key}"`);
  }
  for (const [key, min, max] of STRING_FIELDS) {
    const value = level[key];
    if (typeof value !== "string") problems.push(`"${key}" must be a string`);
    else if (value.trim().length < min || value.length > max)
      problems.push(`"${key}" must be ${min} to ${max} characters`);
  }
  if (typeof level.id === "string" && !ID_PATTERN.test(level.id))
    problems.push('"id" may use only lowercase letters, digits and single hyphens');
  if (expectedId !== undefined && level.id !== expectedId)
    problems.push(`"id" is "${level.id}" but the file or index expects "${expectedId}"`);
  for (const [key, kind, min, max] of NUMBER_FIELDS) {
    const value = level[key];
    if (typeof value !== "number" || !Number.isFinite(value)) problems.push(`"${key}" must be a number`);
    else if (kind === "int" && !Number.isInteger(value)) problems.push(`"${key}" must be a whole number`);
    else if (value < min || value > max) problems.push(`"${key}" must be between ${min} and ${max}`);
  }
  if (problems.length === 0) {
    if (level.chainMax < level.chainStart) problems.push('"chainMax" must be at least "chainStart"');
    if (level.taskSeconds < level.chainMax * SECONDS_PER_BUBBLE)
      problems.push(
        `"taskSeconds" must be at least ${SECONDS_PER_BUBBLE} x "chainMax", here ${level.chainMax * SECONDS_PER_BUBBLE}`
      );
    if (level.hue > 170 && level.hue < 225)
      problems.push('"hue" 171 to 224 is kept for the cyan player spark; use 45 to 170 or 225 to 320');
    const payout = level.coins * COIN_VALUE + level.tasks * TASK_VALUE;
    if (payout > ROUND_CAP)
      problems.push(
        `coins x ${COIN_VALUE} + tasks x ${TASK_VALUE} is ${payout}, more than the round cap of ${ROUND_CAP}`
      );
  }
  return problems;
}

/** Check levels/index.json. Returns problems; an empty list means the index is valid. */
export function checkIndex(index) {
  if (index === null || typeof index !== "object" || !Array.isArray(index.levels))
    return ['the index must be an object with a "levels" array of ids'];
  const problems = [];
  const seen = new Set();
  index.levels.forEach((id, i) => {
    if (typeof id !== "string" || !ID_PATTERN.test(id)) problems.push(`levels[${i}] is not a valid id`);
    else if (seen.has(id)) problems.push(`levels[${i}] repeats "${id}"`);
    seen.add(id);
  });
  if (index.levels.length === 0) problems.push('"levels" is empty');
  return problems;
}
