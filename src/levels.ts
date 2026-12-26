import { checkIndex, checkLevel } from "../tools/level-rules.mjs";

export interface Level {
  version: 1;
  id: string;
  name: string;
  blurb: string;
  tasks: number;
  chainStart: number;
  chainMax: number;
  coins: number;
  lives: number;
  taskSeconds: number;
  hazardsStart: number;
  hazardsPerTask: number;
  hazardSpeed: number;
  speedGrowth: number;
  hue: number;
}

async function readJson(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

/**
 * Reads levels/index.json, then each listed level. A level that fails the shared
 * checks in tools/level-rules.mjs is skipped with a warning, never played.
 */
export async function loadLevels(): Promise<Level[]> {
  const index = await readJson("./levels/index.json");
  const indexProblems = checkIndex(index);
  if (indexProblems.length > 0) throw new Error(`levels/index.json: ${indexProblems.join("; ")}`);
  const ids = (index as { levels: string[] }).levels;
  const results = await Promise.all(
    ids.map(async (id) => {
      try {
        const level = await readJson(`./levels/${id}.json`);
        const problems = checkLevel(level, id);
        if (problems.length === 0) return level as Level;
        console.warn(`Skipped level "${id}": ${problems.join("; ")}`);
      } catch (error) {
        console.warn(`Skipped level "${id}": ${(error as Error).message}`);
      }
      return null;
    })
  );
  return results.filter((level): level is Level => level !== null);
}

const bestKey = (id: string) => `zing-field:best:${id}`;

export function readBest(id: string): number {
  try {
    return Number(localStorage.getItem(bestKey(id))) || 0;
  } catch {
    return 0;
  }
}

export function writeBest(id: string, score: number): void {
  try {
    localStorage.setItem(bestKey(id), String(score));
  } catch {
    /* storage can be unavailable in private modes */
  }
}
