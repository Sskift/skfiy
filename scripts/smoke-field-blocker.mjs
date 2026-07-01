#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const FIELD_BLOCKER_TARGETS = ["ghostty", "finder"];
export const DEFAULT_GHOSTTY_COMMAND = "打开 Ghostty 执行 pwd 并截图";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");

export function createDefaultFieldBlockerOptions(rootDir) {
  return {
    lane: undefined,
    appPath: path.join(rootDir, "dist", "skfiy.app"),
    command: DEFAULT_GHOSTTY_COMMAND,
    requirePassed: false,
    outputPath: undefined,
    help: false
  };
}

export function parseFieldBlockerArgs(argv, defaults) {
  const options = { ...defaults };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--lane":
        options.lane = readValue(argv, index, arg);
        index += 1;
        break;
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

  if (options.help) {
    return options;
  }

  if (!isFieldBlockerTarget(options.lane)) {
    throw new Error(`Unknown field blocker lane: ${options.lane ?? ""}`);
  }

  return options;
}

export function createFieldBlockerHelpText(defaults) {
  return `Usage: npm run smoke:<ghostty|finder> -- [options]

Reports the selected field lane as a typed Repair Gate blocker.

Options:
  --lane <ghostty|finder>  Field lane. Default: ${defaults.lane ?? "(required)"}
  --app <path>             App bundle path. Default: ${defaults.appPath}
  --command <text>         Ghostty command text. Default: ${DEFAULT_GHOSTTY_COMMAND}
  --require-passed         Exit non-zero unless the lane is passed.
  --output <path>          Write the blocker JSON to this file.
  -h, --help               Show this help.
`;
}

export function createFieldBlockerOutput(options, generatedAt = new Date().toISOString()) {
  return {
    timestamp: generatedAt,
    lane: options.lane,
    appPath: options.appPath,
    ...(options.lane === "ghostty" ? { command: options.command } : {}),
    appLaunchViaOpen: false,
    launchSkipped: true,
    result: "blocked",
    reason: readFieldLaneBlocker(options.lane)
  };
}

export function readFieldLaneBlocker(lane) {
  return `smoke:${lane} field lane requires manual desktop control and is disabled in the quiet Repair Gate.`;
}

export async function writeSmokeOutput(outputPath, output, io = { mkdir, writeFile }) {
  const resolvedPath = path.resolve(outputPath);

  await io.mkdir(path.dirname(resolvedPath), { recursive: true });
  await io.writeFile(resolvedPath, `${JSON.stringify(output, null, 2)}\n`);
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
  const defaults = createDefaultFieldBlockerOptions(ROOT_DIR);
  const options = parseFieldBlockerArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createFieldBlockerHelpText(defaults));
    return;
  }

  const output = createFieldBlockerOutput(options);

  if (options.outputPath) {
    await writeSmokeOutput(options.outputPath, output);
  }

  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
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
