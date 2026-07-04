#!/usr/bin/env node

const BLOCKED_LANES = new Set(["chrome", "finder", "ghostty", "money-run", "ui"]);

const args = process.argv.slice(2);
const lane = args[1];

if (args.includes("--help") || args.includes("-h")) {
  process.stdout.write("Usage: npm run smoke:<chrome|finder|ghostty|money-run|ui>\n");
} else if (args.length !== 2 || args[0] !== "--lane" || !BLOCKED_LANES.has(lane)) {
  console.error("Usage requires --lane <chrome|finder|ghostty|money-run|ui>.");
  process.exitCode = 1;
} else {
  process.stdout.write(`${JSON.stringify({
    lane,
    result: "blocked",
    reason: `smoke:${lane} is disabled in the quiet Repair Gate because it would require foreground control.`
  }, null, 2)}\n`);
}
