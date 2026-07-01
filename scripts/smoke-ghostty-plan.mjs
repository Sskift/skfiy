import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";

export const DEFAULT_COMMAND = "打开 Ghostty 执行 pwd 并截图";
export const GHOSTTY_FIELD_LANE_BLOCKER =
  "smoke:ghostty field lane requires manual desktop control and is disabled in the quiet Repair Gate.";

export function createDefaultSmokeOptions(rootDir) {
  return {
    appPath: path.join(rootDir, "dist", "skfiy.app"),
    command: DEFAULT_COMMAND,
    requirePassed: false,
    outputPath: undefined,
    help: false
  };
}

export function parseSmokeArgs(argv, defaults) {
  const options = { ...defaults };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--app":
        options.appPath = path.resolve(readValue(argv, index, arg));
        index += 1;
        break;
      case "--command":
        options.command = readValue(argv, index, arg);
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

export function readGhosttyFieldLaneBlocker() {
  return GHOSTTY_FIELD_LANE_BLOCKER;
}

export function createHelpText(defaults) {
  return `Usage: npm run smoke:ghostty -- [options]

Reports the Ghostty field lane as a typed Repair Gate blocker.

Options:
  --app <path>          App bundle path. Default: ${defaults.appPath}
  --command <text>      Task command text. Default: ${DEFAULT_COMMAND}
  --require-passed      Exit non-zero unless the lane is passed.
  --output <path>       Write the blocker JSON to this file.
  -h, --help            Show this help.
`;
}

export async function writeSmokeEvidence(
  outputPath,
  evidence,
  io = { mkdir, writeFile }
) {
  const artifactPath = path.resolve(outputPath);

  await io.mkdir(path.dirname(artifactPath), { recursive: true });
  await io.writeFile(artifactPath, `${JSON.stringify(evidence, null, 2)}\n`);
}

function readValue(argv, index, name) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${name} requires a value.`);
  }

  return value;
}
