#!/usr/bin/env node
import { pathToFileURL } from "node:url";

const CHROME_BLOCKER_REASON =
  "smoke:chrome foreground Chrome/skfiy lane is disabled in the quiet Repair Gate.";

function parseChromeSmokeArgs(argv) {
  const options = {
    requirePassed: false,
    help: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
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
      case "--require-passed":
        options.requirePassed = true;
        break;
      case "--keep-existing":
      case "--keep-open":
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown Chrome smoke option: ${arg}`);
    }
  }

  return options;
}

function createChromeHelpText() {
  return `Usage: npm run smoke:chrome -- [options]

Reports the foreground Chrome/skfiy lane as a typed Repair Gate blocker.

Options:
  --app <path>                  Accepted for compatibility; not used by the quiet lane.
  --cli <path>                  Accepted for compatibility; not used by the quiet lane.
  --chrome-app <name>           Accepted for compatibility; not used by the quiet lane.
  --extension-chrome-app <name> Accepted for compatibility; not used by the quiet lane.
  --extension-id <id>           Accepted for compatibility; not used by the quiet lane.
  --port <number>               Accepted for compatibility; not used by the quiet lane.
  --chrome-port <number>        Accepted for compatibility; not used by the quiet lane.
  --timeout-ms <number>         Accepted for compatibility; not used by the quiet lane.
  --settle-ms <number>          Accepted for compatibility; not used by the quiet lane.
  --current-page-endpoint <url> Accepted for compatibility; not used by the quiet lane.
  --require-passed              Exit non-zero unless the lane is passed.
  --keep-existing               Accepted for compatibility; the quiet lane launches nothing.
  --keep-open                   Accepted for compatibility; the quiet lane launches nothing.
  -h, --help                    Show this help.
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
  const options = parseChromeSmokeArgs(process.argv.slice(2));

  if (options.help) {
    process.stdout.write(createChromeHelpText());
    return;
  }

  process.stdout.write(`${JSON.stringify({
    lane: "chrome",
    result: "blocked",
    reason: CHROME_BLOCKER_REASON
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
