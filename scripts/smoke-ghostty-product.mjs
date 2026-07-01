#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createDefaultSmokeOptions,
  createHelpText,
  formatLaunchCommand,
  parseSmokeArgs,
  readGhosttyFocusStealBlocker,
  writeSmokeEvidence
} from "./smoke-ghostty-plan.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");

async function main() {
  const defaults = createDefaultSmokeOptions(ROOT_DIR);
  const options = parseSmokeArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createHelpText(defaults));
    return;
  }

  const evidence = {
    timestamp: new Date().toISOString(),
    appPath: options.appPath,
    command: options.matrix ? undefined : options.command,
    matrix: options.matrix || undefined,
    plannerMode: options.plannerMode,
    launch: formatLaunchCommand(options),
    appLaunchViaOpen: false,
    launchSkipped: true,
    result: "blocked",
    reason: readGhosttyFocusStealBlocker()
  };

  if (options.outputPath) {
    await writeSmokeEvidence(options.outputPath, evidence);
  }

  process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
  if (options.requirePassed) {
    process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
