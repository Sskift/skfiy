import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");
const LOGINWINDOW_BUNDLE_ID = "com.apple.loginwindow";

function createDefaultDesktopSessionPreflightOptions(rootDir) {
  const appPath = path.join(rootDir, "dist", "skfiy.app");
  return {
    appPath,
    helperPath: path.join(appPath, "Contents", "MacOS", "skfiy-helper"),
    screenshotOutputPath: path.join(
      os.tmpdir(),
      "skfiy",
      `desktop-session-${Date.now()}.png`
    ),
    help: false
  };
}

function parseDesktopSessionPreflightArgs(argv, defaults) {
  const options = { ...defaults };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--app":
        options.appPath = readValue(argv, index, arg);
        options.helperPath = path.join(options.appPath, "Contents", "MacOS", "skfiy-helper");
        index += 1;
        break;
      case "--helper":
        options.helperPath = readValue(argv, index, arg);
        index += 1;
        break;
      case "--screenshot-output":
        options.screenshotOutputPath = readValue(argv, index, arg);
        index += 1;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown desktop-session preflight option: ${arg}`);
    }
  }

  return options;
}

function createDesktopSessionPreflightHelpText(defaults) {
  return [
    "Usage: npm run smoke:desktop-session -- [options]",
    "",
    "Checks whether the active macOS desktop session is controllable before quiet smoke lanes.",
    "It uses the packaged skfiy helper to read the active app and a screenshot,",
    "then classifies locked or sleeping sessions as typed blockers.",
    "",
    "Options:",
    `  --app <path>                 Packaged app bundle. Default: ${defaults.appPath}`,
    "  --helper <path>              Override helper path.",
    "  --screenshot-output <path>   Screenshot path for the probe.",
    "  --help                       Show this help."
  ].join("\n");
}

export async function runDesktopSessionPreflight(options, io = defaultIo) {
  assertDesktopSessionPreflightReady(options, io);

  await io.mkdir(path.dirname(options.screenshotOutputPath), { recursive: true });
  const desktopSessionStatus = await runHelperJson(
    options.helperPath,
    ["desktop-session-status"],
    io
  );
  const screenshotPayload = await runHelperJson(
    options.helperPath,
    ["screenshot", "--output", options.screenshotOutputPath],
    io
  );
  const screenshotPath = readScreenshotOutput(screenshotPayload, options.screenshotOutputPath);
  const screenshotStats = await io.stat(screenshotPath);
  await io.rm?.(screenshotPath, { force: true });

  return {
    result: classifyDesktopSessionPreflight(desktopSessionStatus, screenshotStats.size),
    desktopSessionStatus,
    screenshotBytes: screenshotStats.size
  };
}

function classifyDesktopSessionPreflight(desktopSessionStatus, screenshotBytes) {
  if (desktopSessionStatus?.frontmostBundleId === LOGINWINDOW_BUNDLE_ID) {
    return "blocked";
  }

  if (readConsoleLocked(desktopSessionStatus)) {
    return "blocked";
  }

  if (screenshotBytes > 0) {
    return "passed";
  }

  return "blocked";
}

export function explainDesktopSessionPreflight(report) {
  const desktopSessionStatus = report?.desktopSessionStatus;
  const mainDisplayAsleep = desktopSessionStatus?.mainDisplayAsleep === true;

  if (desktopSessionStatus?.frontmostBundleId === LOGINWINDOW_BUNDLE_ID) {
    const pid = Number.isInteger(desktopSessionStatus.frontmostProcessIdentifier)
      ? ` (pid ${desktopSessionStatus.frontmostProcessIdentifier})`
      : "";

    if (mainDisplayAsleep) {
      return `Main display is asleep and loginwindow is active${pid}. Wake and unlock the Mac, then retry.`;
    }

    return `Desktop session is not controllable because loginwindow is active${pid}. Unlock the Mac and keep the display awake, then retry.`;
  }

  if (readConsoleLocked(desktopSessionStatus)) {
    return "Desktop console is locked. Unlock the Mac and keep the display awake, then retry.";
  }

  if (mainDisplayAsleep) {
    return "Main display is asleep. Wake and unlock the Mac, then retry.";
  }

  if (report.result === "passed") {
    return "Desktop session preflight passed.";
  }

  return "Desktop session preflight did not produce a usable screenshot.";
}

async function runHelperJson(helperPath, args, io) {
  const result = await io.execFile(helperPath, args, { maxBuffer: 1024 * 1024 * 8 });

  if (result.stderr.trim().length > 0) {
    throw new Error(`skfiy-helper ${args[0]} wrote stderr: ${result.stderr.trim()}`);
  }

  const parsed = JSON.parse(result.stdout);
  if (parsed?.ok !== true) {
    throw new Error(`skfiy-helper ${args[0]} failed: ${result.stdout}`);
  }

  return parsed.data;
}

function assertDesktopSessionPreflightReady(options, io) {
  if (!io.exists(options.appPath)) {
    throw new Error(`App bundle is missing at ${options.appPath}. Run npm run build first.`);
  }

  if (!io.exists(options.helperPath)) {
    throw new Error(`Packaged helper is missing at ${options.helperPath}. Run npm run build first.`);
  }
}

function readConsoleLocked(desktopSessionStatus) {
  return desktopSessionStatus?.ioConsoleLocked === true
    || desktopSessionStatus?.cgSessionScreenIsLocked === true;
}

function readScreenshotOutput(payload, fallback) {
  return typeof payload?.output === "string" && payload.output.length > 0
    ? payload.output
    : fallback;
}

function readValue(argv, index, name) {
  const value = argv[index + 1];

  if (!value || value.startsWith("--")) {
    throw new Error(`${name} requires a value.`);
  }

  return value;
}

const defaultIo = {
  exists: existsSync,
  execFile: execFileAsync,
  mkdir,
  rm,
  stat
};

async function main() {
  const defaults = createDefaultDesktopSessionPreflightOptions(ROOT_DIR);
  const options = parseDesktopSessionPreflightArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(`${createDesktopSessionPreflightHelpText(defaults)}\n`);
    return;
  }

  let output = {
    result: "not-run"
  };

  try {
    const report = await runDesktopSessionPreflight(options);
    output = {
      result: report.result,
      reason: explainDesktopSessionPreflight(report)
    };

  } catch (error) {
    output = {
      result: "error",
      error: error instanceof Error ? error.message : String(error)
    };
    process.exitCode = 1;
  } finally {
    process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
  });
}
