#!/usr/bin/env node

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
  -h, --help                                  Show this help.
`;

const args = process.argv.slice(2);

try {
  if (args.includes("--help") || args.includes("-h")) {
    process.stdout.write(HELP_TEXT);
  } else {
    const lane = readLane(args);

    process.stdout.write(`${JSON.stringify({
      lane,
      result: "blocked",
      reason: BLOCKER_REASONS[lane]
    }, null, 2)}\n`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

function readLane(args) {
  if (args.length !== 2 || args[0] !== "--lane") {
    throw new Error("Usage requires --lane <chrome|finder|ghostty|money-run|ui>.");
  }

  const lane = args[1];
  if (!Object.hasOwn(BLOCKER_REASONS, lane)) {
    throw new Error(`Unknown quiet smoke lane: ${lane ?? ""}`);
  }

  return lane;
}
