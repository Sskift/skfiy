import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

async function loadGhosttySmokePlan() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-ghostty-plan.mjs")).href);
}

async function loadDesktopPreflightPlan() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-desktop-preflight.mjs")).href);
}

describe("Ghostty product smoke script", () => {
  it("reports a quiet typed blocker", async () => {
    const {
      createDefaultSmokeOptions,
      createHelpText,
      parseSmokeArgs,
      readGhosttyFieldLaneBlocker
    } = await loadGhosttySmokePlan();
    const defaults = createDefaultSmokeOptions("/repo");

    expect(parseSmokeArgs(["--command", "pwd"], defaults)).toMatchObject({
      command: "pwd"
    });
    expect(Object.keys(defaults).some((key) => /focus|matrix|planner/i.test(key))).toBe(false);
    expect(createHelpText(defaults)).not.toMatch(/focus|foreground|matrix|planner/i);
    expect(readGhosttyFieldLaneBlocker()).toMatch(/quiet Repair Gate/i);
  });

  it("collects blocked desktop preflight evidence before launching target apps", async () => {
    const {
      createDesktopSessionPreflightEvidence
    } = await loadDesktopPreflightPlan();
    const calls: Array<{ file: string; args: readonly string[] }> = [];

    await expect(createDesktopSessionPreflightEvidence({
      appPath: "/Applications/skfiy.app",
      async runner(file: string, args: readonly string[]) {
        calls.push({ file, args });
        return {
          stdout: JSON.stringify({
            ok: true,
            command: "desktop-session-status",
            data: {
              frontmostBundleId: "com.apple.loginwindow",
              frontmostLocalizedName: "loginwindow",
              frontmostProcessIdentifier: 88,
              mainDisplayAsleep: true,
              controllable: false
            }
          }),
          stderr: ""
        };
      }
    })).resolves.toMatchObject({
      result: "blocked",
      helperPath: "/Applications/skfiy.app/Contents/MacOS/skfiy-helper",
      frontmost: {
        bundleId: "com.apple.loginwindow",
        localizedName: "loginwindow",
        processIdentifier: 88
      },
      display: {
        mainDisplayAsleep: true
      },
      reason: "Main display is asleep before target app launch and frontmostBundleId=com.apple.loginwindow frontmostProcessIdentifier=88. Wake and unlock the Mac, then retry."
    });
    expect(calls).toEqual([
      {
        file: "/Applications/skfiy.app/Contents/MacOS/skfiy-helper",
        args: ["desktop-session-status"]
      }
    ]);
  });
});
