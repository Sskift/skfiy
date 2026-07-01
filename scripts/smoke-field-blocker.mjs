#!/usr/bin/env node
import { pathToFileURL } from "node:url";

const FIELD_BLOCKER_TARGETS = ["ghostty", "finder"];

function parseFieldBlockerArgs(argv) {
  const options = {
    lane: undefined,
    requirePassed: false,
    help: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--lane":
        options.lane = readValue(argv, index, arg);
        index += 1;
        break;
      case "--require-passed":
        options.requirePassed = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (options.help) {
    return options;
  }

  if (!isFieldBlockerTarget(options.lane)) {
    throw new Error(`Unknown field blocker lane: ${options.lane ?? ""}`);
  }

  return options;
}

function createFieldBlockerHelpText() {
  return `Usage: npm run smoke:<ghostty|finder> -- [options]

Reports the selected field lane as a typed Repair Gate blocker.

Options:
  --lane <ghostty|finder>  Field lane. Default: (required)
  --require-passed         Exit non-zero unless the lane is passed.
  -h, --help               Show this help.
`;
}

function isFieldBlockerTarget(value) {
  return FIELD_BLOCKER_TARGETS.includes(value);
}

function readValue(argv, index, name) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${name} requires a value.`);
  }

  return value;
}

async function main() {
  const options = parseFieldBlockerArgs(process.argv.slice(2));

  if (options.help) {
    process.stdout.write(createFieldBlockerHelpText());
    return;
  }

  process.stdout.write(`${JSON.stringify({
    lane: options.lane,
    result: "blocked",
    reason: `smoke:${options.lane} field lane requires manual desktop control and is disabled in the quiet Repair Gate.`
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
