#!/usr/bin/env node
import { pathToFileURL } from "node:url";

const BLOCKER_REASONS = {
  chrome: "smoke:chrome foreground Chrome/skfiy lane is disabled in the quiet Repair Gate.",
  finder: "smoke:finder field lane requires manual desktop control and is disabled in the quiet Repair Gate.",
  ghostty: "smoke:ghostty field lane requires manual desktop control and is disabled in the quiet Repair Gate.",
  ui: "smoke:ui foreground packaged-app lane is disabled in the quiet Repair Gate."
};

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
      case "--app":
      case "--cli":
      case "--chrome-app":
      case "--extension-chrome-app":
      case "--extension-id":
      case "--port":
      case "--chrome-port":
      case "--timeout-ms":
      case "--settle-ms":
      case "--current-page-endpoint":
        readValue(argv, index, arg);
        index += 1;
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
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (options.help) {
    return options;
  }

  if (!Object.hasOwn(BLOCKER_REASONS, options.lane)) {
    throw new Error(`Unknown quiet smoke lane: ${options.lane ?? ""}`);
  }

  return options;
}

function createFieldBlockerHelpText() {
  return `Usage: npm run smoke:<chrome|finder|ghostty|ui> -- [options]

Reports the selected quiet smoke lane as a typed Repair Gate blocker.

Options:
  --lane <chrome|finder|ghostty|ui>  Quiet lane. Default: (required)
  --require-passed                  Exit non-zero unless the lane is passed.
  -h, --help                        Show this help.
`;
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
    reason: BLOCKER_REASONS[options.lane]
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
