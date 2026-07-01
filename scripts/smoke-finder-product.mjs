#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createDefaultFinderSmokeOptions,
  createHelpText,
  parseFinderSmokeArgs,
  readFinderFocusStealBlocker
} from "./smoke-finder-plan.mjs";
import { writeSmokeEvidence } from "./smoke-ghostty-plan.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");

async function main() {
  const defaults = createDefaultFinderSmokeOptions(ROOT_DIR);
  const options = parseFinderSmokeArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createHelpText(defaults));
    return;
  }

  const evidence = {
    timestamp: new Date().toISOString(),
    appPath: options.appPath,
    appLaunchViaOpen: false,
    launchSkipped: true,
    targetMode: options.targetMode,
    targetDir: options.targetDir,
    result: "blocked",
    reason: readFinderFocusStealBlocker()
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
