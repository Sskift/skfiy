/**
 * generate-preload-contract.mjs
 *
 * Reads the canonical vocabulary arrays from src/shared/route-outcome.ts
 * and generates a CJS-compatible module at src/main/preload-contract-generated.cts
 * that preload.cts can require().
 *
 * Run: node scripts/generate-preload-contract.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const rootDir = path.resolve(import.meta.dirname, "..");
const sourcePath = path.join(rootDir, "src/shared/route-outcome.ts");
const outputPath = path.join(rootDir, "src/main/preload-contract-generated.cts");

const source = readFileSync(sourcePath, "utf8");

function extractArray(name) {
  const pattern = new RegExp(
    `export const ${name}[^=]*=\\s*\\[([^\\]]+)\\]`,
    "s"
  );
  const match = source.match(pattern);
  if (!match) {
    throw new Error(`Could not find ${name} in ${sourcePath}`);
  }
  const items = match[1]
    .split(",")
    .map((s) => s.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
  return items;
}

const taskStatuses = extractArray("TASK_STATUSES");
const turnTranscriptOutcomes = extractArray("TURN_TRANSCRIPT_OUTCOMES");
const routeOutcomeKinds = extractArray("ROUTE_OUTCOME_KINDS");
const routeOutcomeTones = extractArray("ROUTE_OUTCOME_TONES");

const output = `/**
 * AUTO-GENERATED — do not edit manually.
 * Source: src/shared/route-outcome.ts
 * Generator: scripts/generate-preload-contract.mjs
 *
 * This file provides the canonical route/outcome vocabulary as CJS constants
 * for preload.cts, which cannot import ES modules directly.
 */

export const TASK_STATUSES = [
${taskStatuses.map((s) => `  "${s}"`).join(",\n")}
] as const;

export const TURN_TRANSCRIPT_OUTCOMES = [
${turnTranscriptOutcomes.map((s) => `  "${s}"`).join(",\n")}
] as const;

export const ROUTE_OUTCOME_KINDS = [
${routeOutcomeKinds.map((s) => `  "${s}"`).join(",\n")}
] as const;

export const ROUTE_OUTCOME_TONES = [
${routeOutcomeTones.map((s) => `  "${s}"`).join(",\n")}
] as const;

export type TaskStatus = typeof TASK_STATUSES[number];
export type TurnTranscriptOutcome = typeof TURN_TRANSCRIPT_OUTCOMES[number];
export type RouteOutcomeKind = typeof ROUTE_OUTCOME_KINDS[number];
export type RouteOutcomeTone = typeof ROUTE_OUTCOME_TONES[number];
`;

writeFileSync(outputPath, output, "utf8");
console.log(`Generated ${path.relative(rootDir, outputPath)} from canonical source.`);
