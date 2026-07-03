#!/usr/bin/env node

const BLOCKER_REASONS = {
  chrome: "smoke:chrome app/browser control lane is disabled in the quiet Repair Gate.",
  finder: "smoke:finder field lane requires manual desktop control and is disabled in the quiet Repair Gate.",
  ghostty: "smoke:ghostty field lane requires manual desktop control and is disabled in the quiet Repair Gate.",
  "money-run": "smoke:money-run packaged-app control lane is disabled in the quiet Repair Gate.",
  ui: "smoke:ui packaged-app control lane is disabled in the quiet Repair Gate."
};

const args = process.argv.slice(2);
const lane = args[1];

if (args.includes("--help") || args.includes("-h")) {
  process.stdout.write("Usage: npm run smoke:<chrome|finder|ghostty|money-run|ui>\n");
} else if (args.length !== 2 || args[0] !== "--lane" || !Object.hasOwn(BLOCKER_REASONS, lane)) {
  console.error("Usage requires --lane <chrome|finder|ghostty|money-run|ui>.");
  process.exitCode = 1;
} else {
  process.stdout.write(`${JSON.stringify({
    lane,
    result: "blocked",
    reason: BLOCKER_REASONS[lane]
  }, null, 2)}\n`);
}
