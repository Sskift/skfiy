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
      stealsFocus: false,
      smokeAssistantPrompt: "你好 skfiy，请用一句话回复。",
      smokeAssistantReply: "你好，我是 skfiy。"
    });
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_BYPASS_APPROVAL=strict");
    expect(formatUiLaunchCommand(defaults)).toContain("open -n -g -a");
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_WINDOW_MODE=hidden");
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_ASSISTANT_PROMPT=");
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_ASSISTANT_REPLY=");
    expect(parseUiSmokeArgs(["--visible"], defaults)).toMatchObject({
      launchMode: "visible",
      stealsFocus: true
    });
    expect(formatUiLaunchCommand(parseUiSmokeArgs(["--visible"], defaults))).toContain("open -n -a");
    expect(formatUiLaunchCommand(parseUiSmokeArgs(["--visible"], defaults))).not.toContain("-g -a");
    expect(formatUiLaunchCommand(parseUiSmokeArgs(["--visible"], defaults))).not.toContain("SKFIY_SMOKE_WINDOW_MODE=hidden");
  });

  it("classifies a real permission onboarding click by behavior", async () => {
    const {
      classifyUiSmokeEvidence
    } = await loadUiSmokePlan();
    const passedEvidence = {
      appLaunchViaOpen: true,
      petClicked: true,
      petDrag: createPassedPetDragEvidence(),
      onboardingVisible: true,
      permissionRows: [
        { label: "屏幕录制", stateText: "未授权" },
        { label: "辅助功能", stateText: "未授权" }
      ],
      permissionSettingTargets: [
        { label: "屏幕录制", target: "screen-recording", buttonLabel: "打开屏幕录制设置" },
        { label: "辅助功能", target: "accessibility", buttonLabel: "打开辅助功能设置" }
      ],
      requiredPermissionLabels: ["屏幕录制", "辅助功能"],
      stopTurnBehavior: {
        result: "passed",
        source: "renderer-escape-key-product-path",
        command: "在 Ghostty 执行 mkdir skfiy-stop-smoke",
        beforeStatus: "approval_required",
        afterStatus: "cancelled",
        afterMessage: "Task stopped."
      },
      assistantConversation: {
        result: "passed",
        source: "renderer-assistant-conversation-product-path",
        prompt: "你好 skfiy",
        eventStatus: "completed",
        panelVisibleAfterReply: true,
        inputReadyAfterReply: true,
        replyVisible: true,
        replyText: "你好，我在。"
      }
    };

    expect(classifyUiSmokeEvidence(passedEvidence)).toBe("passed");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      petDrag: undefined
    })).toBe("missing-pet-drag");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      petDrag: {
        ...(passedEvidence.petDrag as Record<string, unknown>),
        visibleEdgeChecks: []
      }
    })).toBe("missing-pet-drag");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      stopTurnBehavior: undefined
    })).toBe("missing-stop-turn-behavior");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      desktopSessionDiagnostics: {
        state: "blocked",
        reason: "Desktop session is locked by loginwindow",
        frontmostBundleId: "com.apple.loginwindow",
        mainDisplayAsleep: true
      },
      stopTurnBehavior: undefined
    })).toBe("desktop-session-blocked");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      assistantConversation: undefined
    })).toBe("missing-assistant-conversation");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      petDrag: {
        ...createPassedPetDragEvidence(),
        afterBounds: { x: 1212, y: 844, width: 320, height: 224 },
        moveEvents: [{ deltaX: 12, deltaY: 24 }],
        totalDeltaX: 12,
        totalDeltaY: 24,
        upwardMovement: false,
        suppressedClickAfterDrag: true
      }
    })).toBe("missing-pet-drag");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      permissionRows: [
        { label: "屏幕录制", stateText: "未授权" }
      ]
    })).toBe("missing-permission-rows");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      permissionSettingTargets: [
        { label: "屏幕录制", target: "screen-recording", buttonLabel: "打开屏幕录制设置" }
      ]
    })).toBe("missing-permission-settings");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      onboardingVisible: false,
      permissions: {
        screenRecording: { state: "granted" },
        accessibility: { state: "granted" }
      }
    })).toBe("no-onboarding");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      onboardingVisible: false,
      permissions: {
        screenRecording: { state: "granted" },
        accessibility: { state: "denied" }
      }
    })).toBe("missing-onboarding");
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

function createPassedPetDragEvidence() {
  const displayBounds = { x: 0, y: 0, width: 1440, height: 900 };
  const usableBounds = { x: 0, y: 25, width: 1440, height: 875 };
  const edgeRects = {
    top: { x: 1212, y: 0, top: 0, right: 1302, bottom: 66, left: 1212 },
    bottom: { x: 1212, y: 834, top: 834, right: 1302, bottom: 900, left: 1212 },
    left: { x: 0, y: 732, top: 732, right: 90, bottom: 798, left: 0 },
    right: { x: 1350, y: 732, top: 732, right: 1440, bottom: 798, left: 1350 }
  };

  return {
    result: "passed",
    source: "renderer-pointer-events-window-bounds",
    beforeBounds: { x: 1200, y: 820, width: 320, height: 224 },
    afterBounds: { x: 1212, y: 732, width: 320, height: 224 },
    visibleEdgeChecks: Object.entries(edgeRects).map(([edge, visiblePet]) => ({
      edge,
      passed: true,
      visiblePet: { ...visiblePet, width: 90, height: 66 },
      displayBounds,
      usableBounds
    })),
    moveEvents: [
      { deltaX: 12, deltaY: -58 },
      { deltaX: 0, deltaY: -30 }
    ],
    totalDeltaX: 12,
    totalDeltaY: -88,
    upwardMovement: true,
    suppressedClickAfterDrag: true
  };
}
