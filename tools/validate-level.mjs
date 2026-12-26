#!/usr/bin/env node
// Usage: node tools/validate-level.mjs levels/<id>.json
// Prints "ok" and exits 0 when the level passes the same checks the game uses,
// otherwise names each problem and exits 1.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { checkLevel } from "./level-rules.mjs";

const file = process.argv[2];
if (!file) {
  console.error("usage: node tools/validate-level.mjs levels/<id>.json");
  process.exit(1);
}

let level;
try {
  level = JSON.parse(readFileSync(file, "utf8"));
} catch (error) {
  console.error(`${file}: ${error.code === "ENOENT" ? "file not found" : `not valid JSON (${error.message})`}`);
  process.exit(1);
}

const problems = checkLevel(level, basename(file).replace(/\.json$/, ""));
if (problems.length > 0) {
  for (const problem of problems) console.error(`${file}: ${problem}`);
  process.exit(1);
}
console.log("ok");
