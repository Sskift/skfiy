#!/usr/bin/env node
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT_DIR = path.resolve(SCRIPT_DIR, "..");
const MONEY_RUN_PACKAGED_APP_BLOCKER =
  "smoke:money-run desktop-control lane requires manual control and is disabled in the quiet Repair Gate.";

function createDefaultMoneyRunSupervisionOptions(rootDir = DEFAULT_ROOT_DIR) {
  return {
    rootDir,
    sessionName: "money-run",
    tailLines: 120,
    modulePath: path.join(rootDir, "dist/main/tmux-supervision-client.js"),
    requirePassed: false,
    directTmux: false,
    help: false
  };
}

function parseMoneyRunSupervisionArgs(argv, defaults) {
  const options = { ...defaults };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--session":
        options.sessionName = readValue(argv, index, arg);
        index += 1;
        break;
      case "--tail-lines":
        options.tailLines = readPositiveInteger(readValue(argv, index, arg), arg);
        index += 1;
        break;
      case "--require-passed":
        options.requirePassed = true;
        break;
      case "--module":
        options.modulePath = path.resolve(readValue(argv, index, arg));
        index += 1;
        break;
      case "--direct-tmux":
        options.directTmux = true;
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

function createMoneyRunSupervisionHelpText(defaults) {
  return [
    "Usage: npm run smoke:money-run -- [--session <name>] [--tail-lines <count>] [--require-passed] [--direct-tmux]",
    "",
    "Read-only supervision smoke for the money-run session.",
    "By default the desktop-control lane reports a quiet Repair Gate blocker.",
    "Use --direct-tmux for the read-only tmux diagnostic path without launching skfiy.app.",
    "",
    "Options:",
    `  --session <name>       tmux session to supervise (default: ${defaults.sessionName})`,
    `  --tail-lines <count>   recent lines captured per pane (default: ${defaults.tailLines})`,
    "  --require-passed       exit non-zero unless the selected lane result is passed",
    `  --module <path>        compiled tmux supervision client module (default: ${defaults.modulePath})`,
    "  --direct-tmux          run the read-only tmux diagnostic path without launching skfiy.app",
    "  --help, -h             show this help",
    "",
    "This script does not create sessions, send keys, kill panes, attach, detach, or otherwise mutate tmux."
  ].join("\n");
}

async function runMoneyRunSupervision(options, io = createDefaultIo()) {
  const { createTmuxSupervisionClient } = await loadSupervisionClientModule(options.modulePath);
  const sessionName = readSessionName(options);
  const tailLines = readTailLines(options);
  return createTmuxSupervisionClient({
    tailLines,
    runTmux: io.tmux
  }).observeSession(sessionName);
}

function createDefaultIo() {
  return {
    async tmux(args, options = {}) {
      try {
        const result = await execFileAsync("tmux", args, {
          maxBuffer: 4 * 1024 * 1024
        });

        return {
          exitCode: 0,
          stdout: result.stdout,
          stderr: result.stderr
        };
      } catch (error) {
        const result = {
          exitCode: readExitCode(error),
          stdout: typeof error?.stdout === "string" ? error.stdout : "",
          stderr: typeof error?.stderr === "string" ? error.stderr : String(error?.message ?? error)
        };

        if (options.allowFailure) {
          return result;
        }

        throw error;
      }
    }
  };
}

async function loadSupervisionClientModule(modulePath) {
  try {
    return await import(pathToFileURL(modulePath).href);
  } catch (error) {
    throw new Error(
      `Unable to load compiled tmux supervision client module at ${modulePath}. `
      + "Run npm run build or tsc -p tsconfig.electron.json first, "
      + "or pass --module <path> to a compiled tmux-supervision-client.js. "
      + `Original error: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function readValue(argv, index, arg) {
  const value = argv[index + 1];

  if (!value) {
    throw new Error(`${arg} requires a value.`);
  }

  return value;
}

function readPositiveInteger(value, arg) {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${arg} must be a positive integer.`);
  }

  return parsed;
}

function readSessionName(options) {
  if (typeof options.sessionName !== "string" || options.sessionName.trim().length === 0) {
    throw new Error("--session must be a non-empty tmux session name.");
  }

  return options.sessionName;
}

function readTailLines(options) {
  if (!Number.isInteger(options.tailLines) || options.tailLines <= 0) {
    throw new Error("--tail-lines must be a positive integer.");
  }

  return options.tailLines;
}

function readExitCode(error) {
  if (typeof error?.code === "number") {
    return error.code;
  }

  return 1;
}

async function runMoneyRunProductSmoke(options) {
  return {
    sessionName: readSessionName(options),
    result: "blocked",
    reason: MONEY_RUN_PACKAGED_APP_BLOCKER
  };
}

function readMoneyRunProcessExitCode(report, options = {}) {
  if (options.requirePassed === true) {
    return report?.result === "passed" ? 0 : 2;
  }

  if (report?.result === "blocked") {
    return 0;
  }

  return report?.status === "observing" || report?.result === "passed" ? 0 : 2;
}

async function main() {
  const defaults = createDefaultMoneyRunSupervisionOptions();
  const options = parseMoneyRunSupervisionArgs(process.argv.slice(2), defaults);

  if (options.help) {
    console.log(createMoneyRunSupervisionHelpText(defaults));
    return;
  }

  const report = options.directTmux
    ? await runMoneyRunSupervision(options)
    : await runMoneyRunProductSmoke(options);

  console.log(JSON.stringify(report, null, 2));

  process.exitCode = readMoneyRunProcessExitCode(report, options);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
