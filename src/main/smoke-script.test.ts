import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

async function loadFieldBlockerSmoke() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-field-blocker.mjs")).href);
}

async function loadChromeSmokePlan() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs")).href);
}

async function loadUiSmokeProduct() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-ui-product.mjs")).href);
}

async function loadSmokeLock() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts", "smoke-lock.mjs")).href);
}

describe("product smoke scripts", () => {
  it("reports quiet typed blockers for field lanes", async () => {
    const {
      createDefaultFieldBlockerOptions,
      createFieldBlockerOutput,
      parseFieldBlockerArgs
    } = await loadFieldBlockerSmoke();
    const defaults = createDefaultFieldBlockerOptions();
    const ghostty = parseFieldBlockerArgs(["--lane", "ghostty"], defaults);
    const finder = parseFieldBlockerArgs(["--lane", "finder", "--require-passed"], defaults);

    expect(ghostty).toMatchObject({
      lane: "ghostty"
    });
    expect(finder).toMatchObject({
      lane: "finder",
      requirePassed: true
    });

    expect(createFieldBlockerOutput(ghostty)).toEqual({
      lane: "ghostty",
      result: "blocked",
      reason: "smoke:ghostty field lane requires manual desktop control and is disabled in the quiet Repair Gate."
    });
    expect(createFieldBlockerOutput(finder)).toEqual({
      lane: "finder",
      result: "blocked",
      reason: "smoke:finder field lane requires manual desktop control and is disabled in the quiet Repair Gate."
    });
  });

  it("keeps Chrome smoke in the quiet launch lane", async () => {
    const {
      createDefaultChromeSmokeOptions
    } = await loadChromeSmokePlan();
    const defaults = createDefaultChromeSmokeOptions("/repo");

    expect(defaults).toMatchObject({
      launchMode: "quiet-background"
    });
  });

  it("parses UI smoke options without stealing focus by default", async () => {
    const {
      createDefaultUiSmokeOptions,
      formatUiLaunchCommand,
      parseUiSmokeArgs
    } = await loadUiSmokeProduct();
    const defaults = createDefaultUiSmokeOptions("/repo");

    expect(defaults).toMatchObject({
      appPath: path.join("/repo", "dist", "skfiy.app"),
      requiredPermissionLabels: ["屏幕录制", "辅助功能"],
      launchMode: "hidden",
      smokeAssistantPrompt: "你好 skfiy，请用一句话回复。",
      smokeAssistantReply: "你好，我是 skfiy。"
    });
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_BYPASS_APPROVAL=strict");
    expect(formatUiLaunchCommand(defaults)).toContain("open -n -g -a");
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_WINDOW_MODE=hidden");
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_ASSISTANT_PROMPT=");
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_ASSISTANT_REPLY=");
    expect(() => parseUiSmokeArgs(["--debug-window-mode"], defaults)).toThrow(/Unknown UI smoke option/);
  });

  it("accepts visible pet edge checks when renderer display and usable bounds use different global origins", async () => {
    const {
      isVisibleEdgeAligned
    } = await loadUiSmokeProduct();
    const snapshot = {
      visiblePet: {
        top: 2359,
        right: 2129,
        bottom: 2422,
        left: 2042
      },
      screenBounds: {
        displayBounds: {
          x: 617,
          y: 0,
          width: 1512,
          height: 982
        },
        usableBounds: {
          x: 617,
          y: 1473,
          width: 1512,
          height: 949
        }
      }
    };

    expect(isVisibleEdgeAligned("bottom", snapshot)).toBe(true);
  });

  it("keeps packaged-app smoke locks out of the repo and releases cleanly", async () => {
    const { acquireSmokeLock } = await loadSmokeLock();
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "skfiy-smoke-lock-"));
    let smokeLockParent: string | undefined;

    try {
      const first = await acquireSmokeLock({ rootDir, scriptName: "ghostty" });
      smokeLockParent = path.dirname(first.lockPath);

      expect(first.lockPath).not.toContain(rootDir);
      await expect(
        acquireSmokeLock({ rootDir, scriptName: "finder" })
      ).rejects.toThrow(/Another packaged-app smoke run is already active/);

      await first.release();
      const second = await acquireSmokeLock({ rootDir, scriptName: "finder" });
      expect(second).toMatchObject({
        lockPath: first.lockPath
      });
      await second.release();
    } finally {
      await rm(rootDir, { force: true, recursive: true });
      if (smokeLockParent) {
        await rm(smokeLockParent, { force: true, recursive: true });
      }
    }
  });

});
