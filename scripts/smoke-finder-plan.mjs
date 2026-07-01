import path from "node:path";

export const FINDER_FIELD_LANE_BLOCKER =
  "smoke:finder field lane requires manual desktop control and is disabled in the quiet Repair Gate.";

export function createDefaultFinderSmokeOptions(rootDir) {
  return {
    appPath: path.join(rootDir, "dist", "skfiy.app"),
    requirePassed: false,
    outputPath: undefined,
    help: false
  };
}

export function parseFinderSmokeArgs(argv, defaults) {
  const options = { ...defaults };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--app":
        options.appPath = path.resolve(readValue(argv, index, arg));
        index += 1;
        break;
      case "--require-passed":
        options.requirePassed = true;
        break;
      case "--output":
        options.outputPath = path.resolve(readValue(argv, index, arg));
        index += 1;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

export function readFinderFieldLaneBlocker() {
  return FINDER_FIELD_LANE_BLOCKER;
}

export function createHelpText(defaults) {
  return `Usage: npm run smoke:finder -- [options]

Reports the Finder field lane as a typed Repair Gate blocker.

Options:
  --app <path>          App bundle path. Default: ${defaults.appPath}
  --output <path>       Persist blocker JSON.
  --require-passed      Exit non-zero unless the lane is passed.
  -h, --help            Show this help.
`;
}

function readValue(argv, index, arg) {
  const value = argv[index + 1];

  if (!value) {
    throw new Error(`${arg} requires a value.`);
  }

  return value;
}
