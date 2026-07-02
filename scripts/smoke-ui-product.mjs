#!/usr/bin/env node
import { pathToFileURL } from "node:url";

const UI_BLOCKER_REASON =
  "smoke:ui foreground packaged-app lane is disabled in the quiet Repair Gate.";

function parseUiSmokeArgs(argv) {
  const options = {
    requirePassed: false,
    help: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--app":
      case "--port":
      case "--timeout-ms":
      case "--settle-ms":
        readValue(argv, index, arg);
        index += 1;
        break;
      case "--require-passed":
        options.requirePassed = true;
        break;
      case "--hidden":
      case "--keep-existing":
      case "--keep-open":
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown UI smoke option: ${arg}`);
    }
  }

  return options;
}

function createUiHelpText() {
  return `Usage: npm run smoke:ui -- [options]

Reports the foreground packaged-app UI lane as a typed Repair Gate blocker.

Options:
  --app <path>          Accepted for compatibility; not used by the quiet lane.
  --port <number>       Accepted for compatibility; not used by the quiet lane.
  --timeout-ms <ms>     Accepted for compatibility; not used by the quiet lane.
  --settle-ms <ms>      Accepted for compatibility; not used by the quiet lane.
  --require-passed      Exit non-zero unless the lane is passed.
  --hidden              Accepted for compatibility; the quiet lane launches nothing.
  --keep-existing       Accepted for compatibility; the quiet lane launches nothing.
  --keep-open           Accepted for compatibility; the quiet lane launches nothing.
  -h, --help            Show this help.
`;
}

function readValue(argv, index, arg) {
  const value = argv[index + 1];

  if (!value || value.startsWith("--")) {
    throw new Error(`${arg} requires a value.`);
  }

  return value;
}

async function main() {
  const options = parseUiSmokeArgs(process.argv.slice(2));

  if (options.help) {
    process.stdout.write(createUiHelpText());
    return;
  }

  process.stdout.write(`${JSON.stringify({
    lane: "ui",
    result: "blocked",
    reason: UI_BLOCKER_REASON
  }, null, 2)}\n`);

  if (options.requirePassed) {
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
