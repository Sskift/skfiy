import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const LOGINWINDOW_BUNDLE_ID = "com.apple.loginwindow";
const COMPUTER_USE_REQUIRED_PERMISSIONS = ["screenRecording", "accessibility"];

export function createDefaultDesktopSessionPreflightOptions(rootDir) {
  const appPath = path.join(rootDir, "dist", "skfiy.app");
  return {
    appPath,
    helperPath: path.join(appPath, "Contents", "MacOS", "skfiy-helper"),
    screenshotOutputPath: path.join(
      os.tmpdir(),
      "skfiy",
      `desktop-session-${Date.now()}.png`
    ),
    requirePassed: false,
    help: false
  };
}

export function parseDesktopSessionPreflightArgs(argv, defaults) {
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
      case "--require-passed":
        options.requirePassed = true;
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

export function createDesktopSessionPreflightHelpText(defaults) {
  return [
    "Usage: npm run smoke:desktop-session -- [options]",
    "",
    "Checks whether the active macOS desktop session is controllable before quiet smoke lanes.",
    "It uses the packaged skfiy helper to read permissions, active app, and a screenshot,",
    "then classifies locked or sleeping sessions as environment-blocked.",
    "",
    "Options:",
    `  --app <path>                 Packaged app bundle. Default: ${defaults.appPath}`,
    "  --helper <path>              Override helper path.",
    "  --screenshot-output <path>   Screenshot path for the probe.",
    "  --require-passed             Exit 2 unless the desktop session preflight passes.",
    "  --help                       Show this help."
  ].join("\n");
}

export async function runDesktopSessionPreflight(options, io = defaultIo) {
  assertDesktopSessionPreflightReady(options, io);

  const report = {
    permissionProbe: {
      scope: "direct-helper",
      computerUseRequiredPermissions: COMPUTER_USE_REQUIRED_PERMISSIONS
    },
    result: "not-run"
  };

  await io.mkdir(path.dirname(options.screenshotOutputPath), { recursive: true });
  report.permissions = await runHelperJson(options.helperPath, ["permissions-status"], io);
  report.permissionInterpretation = interpretPermissionStatus(report.permissions);
  const desktopSessionStatus = await runHelperJson(
    options.helperPath,
    ["desktop-session-status"],
    io
  );
  report.desktopSessionStatus = desktopSessionStatus;
  report.display = readDisplayStatusFromDesktopSessionStatus(desktopSessionStatus);
  report.consoleLock = readConsoleLockStatusFromDesktopSessionStatus(desktopSessionStatus);
  report.activeApp = readActiveAppFromDesktopSessionStatus(desktopSessionStatus);
  const screenshotPayload = await runHelperJson(
    options.helperPath,
    ["screenshot", "--output", options.screenshotOutputPath],
    io
  );
  const screenshotPath = readScreenshotOutput(screenshotPayload, options.screenshotOutputPath);
  const screenshotStats = await io.stat(screenshotPath);

  report.screenshot = {
    path: screenshotPath,
    exists: true,
    bytes: screenshotStats.size
  };
  report.result = classifyDesktopSessionPreflight(report);

  return report;
}

function interpretPermissionStatus(permissions) {
  const blockers = COMPUTER_USE_REQUIRED_PERMISSIONS.flatMap((permission) => {
    const status = readPermissionStatus(permissions?.[permission]);

    if (isGrantedPermissionStatus(permissions?.[permission], status)) {
      return [];
    }

    return [{
      permission,
      status
    }];
  });

  return {
    computerUseReady: blockers.length === 0,
    blockers
  };
}

export function classifyDesktopSessionPreflight(report) {
  if (report.activeApp?.bundleId === LOGINWINDOW_BUNDLE_ID) {
    return "blocked";
  }

  if (readConsoleLocked(report)) {
    return "blocked";
  }

  if (report.screenshot?.exists === true && report.screenshot?.bytes > 0) {
    return "passed";
  }

  return "blocked";
}

export function explainDesktopSessionPreflight(report) {
  const mainDisplayAsleep = readMainDisplayAsleep(report);

  if (report.activeApp?.bundleId === LOGINWINDOW_BUNDLE_ID) {
    const pid = Number.isInteger(report.activeApp.pid) ? ` (pid ${report.activeApp.pid})` : "";

    if (mainDisplayAsleep) {
      return `Main display is asleep and loginwindow is active${pid}. Wake and unlock the Mac, then retry.`;
    }

    return `Desktop session is not controllable because loginwindow is active${pid}. Unlock the Mac and keep the display awake, then retry.`;
  }

  if (readConsoleLocked(report)) {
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

function readActiveAppFromDesktopSessionStatus(status) {
  return {
    bundleId: typeof status?.frontmostBundleId === "string"
      ? status.frontmostBundleId
      : undefined,
    name: typeof status?.frontmostLocalizedName === "string"
      ? status.frontmostLocalizedName
      : undefined,
    pid: Number.isInteger(status?.frontmostProcessIdentifier)
      ? status.frontmostProcessIdentifier
      : undefined,
    controllable: status?.controllable === true
  };
}

function readDisplayStatusFromDesktopSessionStatus(status) {
  return typeof status?.mainDisplayAsleep === "boolean"
    ? { mainDisplayAsleep: status.mainDisplayAsleep }
    : undefined;
}

function readConsoleLockStatusFromDesktopSessionStatus(status) {
  const hasIoConsoleLocked = typeof status?.ioConsoleLocked === "boolean";
  const hasCgSessionScreenIsLocked = typeof status?.cgSessionScreenIsLocked === "boolean";

  if (!hasIoConsoleLocked && !hasCgSessionScreenIsLocked) {
    return undefined;
  }

  return {
    ioConsoleLocked: hasIoConsoleLocked ? status.ioConsoleLocked : undefined,
    cgSessionScreenIsLocked: hasCgSessionScreenIsLocked ? status.cgSessionScreenIsLocked : undefined
  };
}

function readMainDisplayAsleep(report) {
  return report?.display?.mainDisplayAsleep === true
    || report?.desktopSessionStatus?.mainDisplayAsleep === true;
}

function readConsoleLocked(report) {
  return report?.consoleLock?.ioConsoleLocked === true
    || report?.consoleLock?.cgSessionScreenIsLocked === true
    || report?.desktopSessionStatus?.ioConsoleLocked === true
    || report?.desktopSessionStatus?.cgSessionScreenIsLocked === true;
}

function readPermissionStatus(permission) {
  if (typeof permission?.state === "string" && permission.state.length > 0) {
    return permission.state;
  }

  if (typeof permission?.status === "string" && permission.status.length > 0) {
    return permission.status;
  }

  return "unknown";
}

function isGrantedPermissionStatus(permission, status) {
  return permission?.granted === true
    || status === "authorized"
    || status === "granted";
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
  stat
};
