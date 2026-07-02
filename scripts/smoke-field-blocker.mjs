#!/usr/bin/env node
import { pathToFileURL } from "node:url";

const BLOCKER_REASONS = {
  chrome: "smoke:chrome app/browser control lane is disabled in the quiet Repair Gate.",
  finder: "smoke:finder field lane requires manual desktop control and is disabled in the quiet Repair Gate.",
  ghostty: "smoke:ghostty field lane requires manual desktop control and is disabled in the quiet Repair Gate.",
  "money-run": "smoke:money-run packaged-app control lane is disabled in the quiet Repair Gate.",
  ui: "smoke:ui packaged-app control lane is disabled in the quiet Repair Gate."
};

const HELP_TEXT = `Usage: npm run smoke:<chrome|finder|ghostty|money-run|ui> -- [options]

Reports the selected quiet smoke lane as a typed Repair Gate blocker.

Options:
  --lane <chrome|finder|ghostty|money-run|ui>  Quiet lane. Default: (required)
  --require-passed                            Exit non-zero unless the lane is passed.
  -h, --help                                  Show this help.
`;

function parseFieldBlockerArgs(argv) {
  let lane;
  let requirePassed = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--lane":
        lane = argv[index + 1];
        if (!lane || lane.startsWith("--")) {
          throw new Error("--lane requires a value.");
        }
        index += 1;
        break;
      case "--require-passed":
        requirePassed = true;
        break;
      case "--help":
      case "-h":
        return { help: true, lane, requirePassed };
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!Object.hasOwn(BLOCKER_REASONS, lane)) {
    throw new Error(`Unknown quiet smoke lane: ${lane ?? ""}`);
  }

  return { lane, requirePassed };
}

function main() {
  const options = parseFieldBlockerArgs(process.argv.slice(2));

  if (options.help) {
    process.stdout.write(HELP_TEXT);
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
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
