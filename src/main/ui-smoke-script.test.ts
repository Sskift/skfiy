import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

async function loadUiSmokePlan() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-ui-plan.mjs")).href);
}

describe("packaged UI product smoke script", () => {
  it("parses UI smoke options without stealing focus by default", async () => {
    const {
      createDefaultUiSmokeOptions,
      formatUiLaunchCommand,
      parseUiSmokeArgs
    } = await loadUiSmokePlan();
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
    } = await loadUiSmokePlan();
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

});
