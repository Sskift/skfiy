#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { acquireSmokeLock } from "./smoke-lock.mjs";
import {
  createDefaultDesktopSessionPreflightOptions,
  createDesktopSessionPreflightHelpText,
  createGenericDesktopCapabilityReadiness,
  explainDesktopSessionPreflight,
  parseDesktopSessionPreflightArgs,
  runDesktopSessionPreflight
} from "./desktop-session-preflight.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");

async function main() {
  const defaults = createDefaultDesktopSessionPreflightOptions(ROOT_DIR);
  const options = parseDesktopSessionPreflightArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(`${createDesktopSessionPreflightHelpText(defaults)}\n`);
    return;
  }

  let smokeLock;
  let report = {
    timestamp: new Date().toISOString(),
    appPath: options.appPath,
    helperPath: options.helperPath,
    screenshotOutputPath: options.screenshotOutputPath,
    result: "not-run"
  };

  try {
    smokeLock = await acquireSmokeLock({
      rootDir: ROOT_DIR,
      scriptName: "smoke:desktop-session"
    });
    report = await runDesktopSessionPreflight(options);
    report.reason = explainDesktopSessionPreflight(report);
    report.capabilityReadiness = createGenericDesktopCapabilityReadiness({
      permissions: report.permissions,
      desktopSession: report.desktopSessionStatus
    });

    if (options.requirePassed && report.result !== "passed") {
      process.exitCode = 2;
    }
  } catch (error) {
    report.result = "error";
    report.error = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  } finally {
    await smokeLock?.release();

    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
