#!/usr/bin/env node
// Checks levels/index.json and every level it lists. Exits 1 on the first failing file.
import { readFileSync } from "node:fs";
import { checkIndex, checkLevel } from "./level-rules.mjs";

const index = JSON.parse(readFileSync("levels/index.json", "utf8"));
const indexProblems = checkIndex(index);
if (indexProblems.length > 0) {
  for (const problem of indexProblems) console.error(`levels/index.json: ${problem}`);
  process.exit(1);
}
let failed = false;
for (const id of index.levels) {
  const file = `levels/${id}.json`;
  let problems;
  try {
    problems = checkLevel(JSON.parse(readFileSync(file, "utf8")), id);
  } catch (error) {
    problems = [error.message];
  }
  for (const problem of problems) console.error(`${file}: ${problem}`);
  if (problems.length === 0) console.log(`${file}: ok`);
  else failed = true;
}
process.exit(failed ? 1 : 0);
