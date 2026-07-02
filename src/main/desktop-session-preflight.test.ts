import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("desktop session preflight script", () => {
  it.each([
    [
      "controllable desktop",
      {
        controllable: true,
        frontmostBundleId: "com.openai.codex",
        frontmostLocalizedName: "Codex",
        frontmostProcessIdentifier: 4744,
        mainDisplayAsleep: false
      },
      "passed",
      "Desktop session preflight passed."
    ],
    [
      "loginwindow even when a screenshot exists",
      {
        frontmostBundleId: "com.apple.loginwindow",
        frontmostProcessIdentifier: 591,
        mainDisplayAsleep: true
      },
      "blocked",
      "Main display is asleep and loginwindow is active (pid 591). Wake and unlock the Mac, then retry."
    ],
    [
      "console lock even when frontmost app is visible",
      {
        frontmostBundleId: "com.openai.codex",
        frontmostLocalizedName: "Codex",
        frontmostProcessIdentifier: 4744,
        mainDisplayAsleep: false,
        ioConsoleLocked: true,
        cgSessionScreenIsLocked: true
      },
      "blocked",
      "Desktop console is locked. Unlock the Mac and keep the display awake, then retry."
    ]
  ])("classifies %s", async (_name, desktopSessionStatus, expectedResult, expectedReason) => {
    const {
      explainDesktopSessionPreflight
    } = await importPreflightScript();

    const report = await runPreflightReport({
      desktopSessionStatus
    });

    expect(report.result).toBe(expectedResult);
    expect(explainDesktopSessionPreflight(report)).toBe(expectedReason);
  });
});

async function runPreflightReport({
  desktopSessionStatus,
  screenshotPath = "/tmp/skfiy-session.png",
  screenshotSize = 1200
}: {
  desktopSessionStatus: Record<string, unknown>;
  screenshotPath?: string;
  screenshotSize?: number;
}) {
  const { runDesktopSessionPreflight } = await importPreflightScript();

  return runDesktopSessionPreflight({
    appPath: "/repo/dist/skfiy.app",
    helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
    screenshotOutputPath: screenshotPath
  }, {
    exists: () => true,
    async mkdir() {},
    async execFile(_file: string, args: string[]) {
      switch (args[0]) {
        case "desktop-session-status":
          return helperEnvelope(desktopSessionStatus);
        case "screenshot":
          return helperEnvelope({ output: screenshotPath });
        default:
          throw new Error(`unexpected helper command: ${args[0]}`);
      }
    },
    async stat() {
      return { size: screenshotSize };
    }
  });
}

async function importPreflightScript() {
  return import(
    pathToFileURL(path.join(process.cwd(), "scripts", "desktop-session-preflight.mjs")).href
  );
}

function helperEnvelope(data: unknown) {
  return { stdout: JSON.stringify({ ok: true, data }), stderr: "" };
}
