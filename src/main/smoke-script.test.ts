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
  it("can set planner provider mode through the product preload API", async () => {
    const {
      createDefaultSmokeOptions,
      formatLaunchCommand,
      parseSmokeArgs
    } = await loadGhosttySmokePlan();
    const defaults = createDefaultSmokeOptions(process.cwd());

    expect(parseSmokeArgs(
      ["--planner-mode", "disabled"],
      defaults
    )).toMatchObject({
      plannerMode: "disabled"
    });
    expect(formatLaunchCommand(defaults)).toContain("--env SKFIY_BYPASS_APPROVAL=strict");
    expect(formatLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_RUNTIME=1");
  });

  it("requires an explicit focus-steal opt-in before running Ghostty product smoke", async () => {
    const {
      assertGhosttyFocusStealAllowed,
      createDefaultSmokeOptions,
      parseSmokeArgs
    } = await loadGhosttySmokePlan();
    const defaults = createDefaultSmokeOptions("/repo");

    expect(defaults).toMatchObject({ allowFocusSteal: false });
    expect(parseSmokeArgs(["--allow-focus-steal"], defaults)).toMatchObject({
      allowFocusSteal: true
    });
    expect(() => assertGhosttyFocusStealAllowed(defaults)).toThrow(/frontmost app control/i);
    expect(() => assertGhosttyFocusStealAllowed({
      ...defaults,
      allowFocusSteal: true
    })).not.toThrow();
  });

  it("classifies required Computer Use permission failures as blocked", async () => {
    const {
      classifySmokeResult
    } = await loadGhosttySmokePlan();

    expect(classifySmokeResult([
      {
        status: "failed",
        message: "Computer Use permissions required: Screen Recording is denied."
      }
    ])).toBe("blocked");
    expect(classifySmokeResult([
      {
        status: "failed",
        message: "Computer Use permissions required: Accessibility is denied."
      }
    ])).toBe("blocked");
  });

  it("classifies a denial event as denied even if a later idle event is emitted", async () => {
    const {
      classifySmokeResult
    } = await loadGhosttySmokePlan();

    expect(classifySmokeResult([
      {
        status: "approval_required",
        message: "Approval required (high): destructive terminal command."
      },
      {
        status: "denied",
        message: "Task denied."
      },
      {
        status: "idle",
        message: "No task is waiting for approval."
      }
    ])).toBe("denied");
  });

  it("classifies destructive route-policy blocks as denial evidence even if idle follows", async () => {
    const {
      classifySmokeResult
    } = await loadGhosttySmokePlan();

    expect(classifySmokeResult([
      {
        status: "blocked",
        message: "Route policy blocks destructive or sensitive terminal commands before Computer Use."
      },
      {
        status: "idle",
        message: "No task is waiting for approval."
      }
    ])).toBe("denied");
  });

  it("classifies locked or unavailable desktop sessions as blocked", async () => {
    const {
      classifySmokeResult
    } = await loadGhosttySmokePlan();

    expect(classifySmokeResult([
      {
        status: "failed",
        message: "Desktop session is not controllable because loginwindow is frontmost. Unlock the Mac and keep the display awake, then try again."
      }
    ])).toBe("blocked");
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

  it("lets desktop preflight block Ghostty smoke classification", async () => {
    const {
      classifySmokeRunEvidence
    } = await loadGhosttySmokePlan();

    expect(classifySmokeRunEvidence({
      desktopPreflight: {
        result: "blocked",
        reason: "Desktop session is not controllable because loginwindow is frontmost."
      },
      events: []
    })).toBe("blocked");
  });

  it("requires screenshot and action verification evidence before classifying a completed run as passed", async () => {
    const {
      classifySmokeRunEvidence,
      summarizeSmokeRunArtifact
    } = await loadGhosttySmokePlan();
    const completedEvents = [{ status: "completed", message: "Command submitted to Ghostty." }];
    const verifiedEvents = [
      { status: "executing", message: "Verified type_text: type_text helper result accepted." },
      { status: "executing", message: "Verified press_key: press_key helper result accepted." },
      { status: "completed", message: "Command submitted to Ghostty." }
    ];

    expect(classifySmokeRunEvidence({
      events: completedEvents,
      appLaunchViaOpen: true,
      screenshots: []
    })).toBe("failed");
    expect(classifySmokeRunEvidence({
      events: completedEvents,
      appLaunchViaOpen: true,
      screenshots: [
        { stage: "before", exists: true, nonEmpty: true, bytes: 2048 },
        { stage: "after", exists: true, nonEmpty: true, bytes: 4096 }
      ]
    })).toBe("failed");
    expect(classifySmokeRunEvidence({
      events: verifiedEvents,
      appLaunchViaOpen: true,
      screenshots: [
        { stage: "before", exists: true, nonEmpty: true, bytes: 2048 },
        { stage: "after", exists: true, nonEmpty: true, bytes: 4096 }
      ]
    })).toBe("passed");
    expect(summarizeSmokeRunArtifact({
      id: "single-command",
      command: "打开 Ghostty 执行 pwd 并截图",
      expectedResults: ["passed"],
      events: verifiedEvents,
      replayRecords: [{ screenshotPath: "/tmp/before.png" }],
      screenshots: [
        { stage: "before", exists: true, nonEmpty: true, bytes: 2048 },
        { stage: "after", exists: true, nonEmpty: true, bytes: 4096 }
      ],
      result: "passed"
    })).toEqual({
      id: "single-command",
      command: "打开 Ghostty 执行 pwd 并截图",
      expectedResults: ["passed"],
      result: "passed",
      computerUseChecks: {
        beforeScreenshot: true,
        afterScreenshot: true,
        typeText: true,
        pressKey: true
      }
    });
  });

  it("classifies completed non-Computer-Use route guards without requiring screenshots", async () => {
    const {
      classifySmokeRunEvidence
    } = await loadGhosttySmokePlan();

    expect(classifySmokeRunEvidence({
      requiresComputerUseEvidence: false,
      events: [
        {
          status: "completed",
          message: "我是 skfiy，可以把明确的桌面意图转成受控的 Computer Use 操作。"
        }
      ]
    })).toBe("answered-without-computer-use");
  });
});
