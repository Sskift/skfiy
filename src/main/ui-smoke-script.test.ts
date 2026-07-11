import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("packaged UI product smoke script", () => {
  it("is exposed as an npm script for packaged-app UI smoke", () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    ) as { scripts?: Record<string, string> };

    expect(packageJson.scripts).toMatchObject({
      "smoke:ui": "node scripts/smoke-ui-product.mjs"
    });
  });

  it("parses product-path UI smoke options", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-ui-plan.mjs");

    expect(existsSync(modulePath)).toBe(true);

    const {
      createDefaultUiSmokeOptions,
      formatUiLaunchCommand,
      parseUiSmokeArgs
    } = await import(pathToFileURL(modulePath).href) as {
      createDefaultUiSmokeOptions: (rootDir: string) => Record<string, unknown>;
      formatUiLaunchCommand: (options: Record<string, unknown>) => string;
      parseUiSmokeArgs: (
        argv: string[],
        defaults: Record<string, unknown>
      ) => Record<string, unknown>;
    };
    const defaults = createDefaultUiSmokeOptions("/repo");

    expect(defaults).toMatchObject({
      appPath: path.join("/repo", "dist", "skfiy.app"),
      outputPath: undefined,
      productPath: "LaunchServices -> renderer DOM -> React first-run readiness",
      requiredFirstRunSteps: [
        { id: "background-agent", requirement: "required-for-chat" },
        { id: "screen-recording", requirement: "computer-use" },
        { id: "accessibility", requirement: "computer-use" },
        { id: "finder-automation", requirement: "optional" },
        { id: "browser-context", requirement: "optional" }
      ],
      launchMode: "hidden",
      stealsFocus: false,
      smokeAssistantPrompt: "你好 skfiy，请用一句话回复。",
      smokeAssistantReply: "你好，我是 skfiy。",
      smokePetSkinSourcePath: undefined
    });
    expect(parseUiSmokeArgs([], defaults)).toMatchObject({
      outputPath: undefined,
      requirePassed: false
    });
    expect(parseUiSmokeArgs([
      "--app",
      "dist/skfiy.app",
      "--output",
      "artifacts/ui.json",
      "--settle-ms",
      "1500",
      "--require-passed"
    ], defaults)).toMatchObject({
      appPath: path.resolve("dist/skfiy.app"),
      outputPath: path.resolve("artifacts/ui.json"),
      settleMs: 1500,
      requirePassed: true
    });
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_BYPASS_APPROVAL=strict");
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_ASSISTANT_COMPUTER_USE=1");
    expect(formatUiLaunchCommand(defaults)).toContain("open -n -g -a");
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_WINDOW_MODE=hidden");
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_ASSISTANT_PROMPT=");
    expect(formatUiLaunchCommand(defaults)).toContain("--env SKFIY_SMOKE_ASSISTANT_REPLY=");
    const isolatedLaunch = formatUiLaunchCommand({
      ...defaults,
      smokeAppSupportDir: "/tmp/skfiy ui smoke",
      smokeHomeDir: "/tmp/skfiy smoke home",
      smokePetSkinSourcePath: "/tmp/skfiy smoke home/pet-skin.png"
    });
    expect(isolatedLaunch).toContain("--env SKFIY_SMOKE_APP_SUPPORT_DIR='/tmp/skfiy ui smoke'");
    expect(isolatedLaunch).toContain("--env HOME='/tmp/skfiy smoke home'");
    expect(isolatedLaunch).toContain(
      "--env SKFIY_SMOKE_PET_SKIN_SOURCE='/tmp/skfiy smoke home/pet-skin.png'"
    );
    expect(parseUiSmokeArgs(["--visible"], defaults)).toMatchObject({
      launchMode: "visible",
      stealsFocus: true
    });
    expect(formatUiLaunchCommand(parseUiSmokeArgs(["--visible"], defaults))).toContain("open -n -a");
    expect(formatUiLaunchCommand(parseUiSmokeArgs(["--visible"], defaults))).not.toContain("-g -a");
    expect(formatUiLaunchCommand(parseUiSmokeArgs(["--visible"], defaults))).not.toContain("SKFIY_SMOKE_WINDOW_MODE=hidden");
    expect(formatUiLaunchCommand({
      ...parseUiSmokeArgs(["--visible"], defaults),
      smokeAppSupportDir: "/tmp/skfiy-visible-smoke"
    })).toContain("--env SKFIY_SMOKE_APP_SUPPORT_DIR='/tmp/skfiy-visible-smoke'");
  });

  it("lets packaged UI smoke launch the app hidden without focusing the user's desktop", () => {
    const mainSource = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");
    const planSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-plan.mjs"), "utf8");

    expect(mainSource).toContain("SKFIY_SMOKE_WINDOW_MODE");
    expect(mainSource).toContain("show: !smokeWindowHidden");
    expect(mainSource).toContain("focusable: !smokeWindowHidden");
    expect(mainSource).toContain("paintWhenInitiallyHidden: true");
    expect(planSource).toContain("SKFIY_SMOKE_WINDOW_MODE=hidden");
    expect(smokeSource).toContain("options.launchMode === \"hidden\"");
    expect(smokeSource).toContain("\"-g\"");
    expect(smokeSource).toContain("HIDDEN_WINDOW_ENV");
  });

  it("keeps hidden UI smoke independent from live Background Agent quota", () => {
    const mainSource = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const helperSource = readFileSync(path.join(process.cwd(), "src/main/main-smoke-assistant-turn.ts"), "utf8");
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");
    const planSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-plan.mjs"), "utf8");

    expect(planSource).toContain("SKFIY_SMOKE_ASSISTANT_REPLY");
    expect(smokeSource).toContain("SMOKE_ASSISTANT_REPLY_ENV");
    expect(smokeSource).toContain("options.smokeAssistantReply");
    expect(helperSource).toContain("SKFIY_SMOKE_ASSISTANT_REPLY");
    expect(mainSource).toContain("createSmokeAssistantAgentTaskTurn");
  });

  it("limits deterministic UI smoke replies to the assistant chat prompt", () => {
    const helperSource = readFileSync(path.join(process.cwd(), "src/main/main-smoke-assistant-turn.ts"), "utf8");
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");
    const planSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-plan.mjs"), "utf8");

    expect(planSource).toContain("SKFIY_SMOKE_ASSISTANT_PROMPT");
    expect(smokeSource).toContain("SMOKE_ASSISTANT_PROMPT_ENV");
    expect(smokeSource).toContain("options.smokeAssistantPrompt");
    expect(helperSource).toContain("SKFIY_SMOKE_ASSISTANT_PROMPT");
    expect(helperSource).toContain("input.trim() === smokePrompt");
    expect(helperSource.indexOf("input.trim() === smokePrompt"))
      .toBeLessThan(helperSource.indexOf("SKFIY_SMOKE_ASSISTANT_COMPUTER_USE"));
  });

  it("isolates conversation data and exercises provider-only retry in packaged UI smoke", () => {
    const mainSource = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");
    const planSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-plan.mjs"), "utf8");

    expect(mainSource).toContain("SKFIY_SMOKE_APP_SUPPORT_DIR");
    expect(smokeSource).toContain("exerciseConversationContinuity.toString()");
    expect(smokeSource).toContain("verifyConversationRestart(");
    expect(smokeSource).toContain("安全重试失败回复");
    expect(smokeSource).toContain("providerAttributions");
    expect(smokeSource).toContain("nonAgentProviderAttributionCount");
    expect(smokeSource).toContain("currentProviderStatusVisible");
    expect(smokeSource).toContain("SMOKE_APP_SUPPORT_DIR_ENV");
    expect(smokeSource).toContain("SMOKE_HOME_ENV");
    expect(planSource).toContain("SKFIY_SMOKE_ASSISTANT_RETRY_PROMPT");
    expect(planSource).toContain("missing-conversation-continuity");
  });

  it("captures the packaged turn-scoped Browser Context source without refreshing Chrome", () => {
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");
    const planSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-plan.mjs"), "utf8");

    expect(smokeSource).toContain("inspectBrowserContextSource.toString()");
    expect(smokeSource).toContain('aria-label="Browser Context source"');
    expect(smokeSource).toContain('aria-label="展开 Browser Context 来源"');
    expect(smokeSource).toContain('aria-label="Browser Context controls"');
    expect(smokeSource).toContain("rawContextVisible");
    expect(smokeSource).not.toContain('button[aria-label="刷新 Browser Context"]?.click()');
    expect(planSource).toContain("missing-browser-context-source");
    expect(planSource).toContain("hasBrowserContextSourceEvidence");
  });

  it("records stop-turn task event summaries for product smoke diagnosis", () => {
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");

    expect(smokeSource).toContain("summarizeTaskEvents.toString()");
    expect(smokeSource).toContain("taskEvents: summarizeTaskEvents(events)");
  });

  it("cleans only Ghostty sessions created by the packaged UI smoke", () => {
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");

    expect(smokeSource).toContain("baselineGhosttyProcessLines = await readSkfiyGhosttyProcesses()");
    expect(smokeSource).toContain("freezeProvenProcessIdentities({");
    expect(smokeSource).toContain("cleanupTrackedProcesses({");
    expect(smokeSource).toContain("trackedProcessLines: ownedGhosttyProcessLines");
    expect(smokeSource).toContain("createGhosttyOwnershipBindingExpression({");
    expect(smokeSource).toContain("skfiyGhosttyOwnedProcessIdsAfterCleanup");
    expect(smokeSource).toContain("ghostty-cleanup-failed");
    expect(smokeSource).toContain("installSmokeSignalCleanup");
    expect(smokeSource).toContain("forceCleanup: true");
    expect(smokeSource).toContain("signalCleanup.dispose()");
    expect(smokeSource).not.toContain("cleanupOwnedProcesses({");
    expect(smokeSource).not.toContain('evidence.skfiyGhosttyCleanup = "kept-open"');
  });

  it("preserves pre-existing skfiy instances and cleans only frozen smoke-owned app processes", () => {
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");
    const cleanupStart = smokeSource.indexOf("async function performRunCleanup");
    const cleanupEnd = smokeSource.indexOf("const signalCleanup", cleanupStart);
    const cleanupSource = smokeSource.slice(cleanupStart, cleanupEnd);

    expect(smokeSource).toContain("skfiyAppBaselineProcessIds");
    expect(smokeSource).toContain("skfiyAppCdpPortConflictProcessIds");
    expect(smokeSource).toContain("skfiyAppLaunchRootProcessIds");
    expect(smokeSource).toContain("skfiyAppOwnedProcessIds");
    expect(smokeSource).toContain("skfiyAppTargetedProcessIds");
    expect(smokeSource).toContain("skfiyAppOwnedProcessIdsAfterCleanup");
    expect(smokeSource).toContain("freezeOwnedSkfiyProcesses");
    expect(smokeSource).toContain("waitForOwnedSkfiyLaunch");
    expect(smokeSource).toContain("filterSkfiyLaunchRootProcessLines");
    expect(smokeSource).toContain("findProcessTreeLines");
    expect(smokeSource).toContain("cleanupTrackedProcesses");
    expect(smokeSource).toContain("skfiy-app-cleanup-failed");
    expect(cleanupSource).toContain("await freezeSkfiyOwnership();");
    expect(cleanupSource.indexOf("await freezeSkfiyOwnership();"))
      .toBeLessThan(cleanupSource.indexOf("await cleanupSkfiyOwnership();"));
    expect(smokeSource).not.toContain("tell application id");
  });

  it("exercises local skin preview, apply, and reset through the packaged product API", () => {
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");
    const planSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-plan.mjs"), "utf8");

    expect(planSource).toContain("SKFIY_SMOKE_PET_SKIN_SOURCE");
    expect(planSource).toContain("missing-pet-skin-experience");
    expect(smokeSource).toContain("exercisePetSkinExperience.toString()");
    expect(smokeSource).toContain("petSkinExperience");
    expect(smokeSource).toContain("previewDidNotApply");
    expect(smokeSource).toContain("skinIdAfterApply");
    expect(smokeSource).toContain("skinIdAfterReset");
    expect(smokeSource).toContain("cancelledPreview");
    expect(smokeSource).toContain("skinIdAfterCancel");
  });

  it("captures packaged Task Control plan, stop, replay, and blocked-route DOM evidence", () => {
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");
    const planSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-plan.mjs"), "utf8");

    expect(smokeSource).toContain("readTaskControlDomEvidence.toString()");
    expect(smokeSource).toContain('aria-label="Computer Use task control"');
    expect(smokeSource).toContain('aria-label="Approve task plan"');
    expect(smokeSource).toContain('aria-label="Stop task"');
    expect(smokeSource).toContain('aria-label="Open task replay"');
    expect(smokeSource).toContain('aria-label="本地回放"');
    expect(smokeSource).toContain("Dispatched or completed actions, if any, were not undone.");
    expect(smokeSource).toContain("blockedApproveVisible");
    expect(planSource).toContain("approvalTaskControl");
    expect(planSource).toContain("terminalTaskControl");
    expect(planSource).toContain("blockedRoute");
  });

  it("opens pet settings by context menu and reads stable first-run step hooks", () => {
    const smokeSource = readFileSync(path.join(process.cwd(), "scripts/smoke-ui-product.mjs"), "utf8");
    const componentSource = readFileSync(path.join(process.cwd(), "src/renderer/app-components.tsx"), "utf8");

    expect(smokeSource).toContain('new MouseEvent("contextmenu"');
    expect(smokeSource).toContain('new KeyboardEvent("keydown"');
    expect(smokeSource).toContain("exercisePetKeyboard.toString()");
    expect(smokeSource).toContain('[aria-label="首次运行就绪检查"]');
    expect(smokeSource).toContain('step.getAttribute("data-step-id")');
    expect(smokeSource).toContain("Math.max(30_000, settleMs)");
    expect(componentSource).toContain("data-step-id={step.id}");
  });

  it("passes canonical pet-first readiness while optional steps remain unready", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-ui-plan.mjs");
    const {
      classifyUiSmokeEvidence
    } = await import(pathToFileURL(modulePath).href) as {
      classifyUiSmokeEvidence: (input: Record<string, unknown>) => string;
    };
    const passedEvidence = {
      appLaunchViaOpen: true,
      isolatedAppSupport: true,
      isolatedHome: true,
      runnerHasTmux: false,
      productPath: "LaunchServices -> renderer DOM -> React first-run readiness",
      petClicked: true,
      petKeyboard: {
        result: "passed",
        source: "renderer-keyboard-pet-entry",
        nativeButton: true,
        chatShortcutFocused: true,
        chatOpened: true,
        settingsShortcutFocused: true,
        settingsOpened: true,
        restoredCompact: true,
        shortcuts: "Enter Space Shift+F10"
      },
      petDrag: {
        result: "passed",
        source: "renderer-pointer-events-window-bounds",
        beforeBounds: { x: 1200, y: 820, width: 320, height: 224 },
        afterBounds: { x: 1212, y: 732, width: 320, height: 224 },
        visibleEdgeChecks: [
          {
            edge: "top",
            passed: true,
            visiblePet: { x: 1212, y: 25, width: 90, height: 66, top: 25, right: 1302, bottom: 91, left: 1212 },
            displayBounds: { x: 0, y: 0, width: 1440, height: 900 },
            usableBounds: { x: 48, y: 25, width: 1344, height: 835 }
          },
          {
            edge: "bottom",
            passed: true,
            visiblePet: { x: 1212, y: 794, width: 90, height: 66, top: 794, right: 1302, bottom: 860, left: 1212 },
            displayBounds: { x: 0, y: 0, width: 1440, height: 900 },
            usableBounds: { x: 48, y: 25, width: 1344, height: 835 }
          },
          {
            edge: "left",
            passed: true,
            visiblePet: { x: 48, y: 732, width: 90, height: 66, top: 732, right: 138, bottom: 798, left: 48 },
            displayBounds: { x: 0, y: 0, width: 1440, height: 900 },
            usableBounds: { x: 48, y: 25, width: 1344, height: 835 }
          },
          {
            edge: "right",
            passed: true,
            visiblePet: { x: 1302, y: 732, width: 90, height: 66, top: 732, right: 1392, bottom: 798, left: 1302 },
            displayBounds: { x: 0, y: 0, width: 1440, height: 900 },
            usableBounds: { x: 48, y: 25, width: 1344, height: 835 }
          }
        ],
        moveEvents: [
          { deltaX: 12, deltaY: -58 },
          { deltaX: 0, deltaY: -30 }
        ],
        totalDeltaX: 12,
        totalDeltaY: -88,
        upwardMovement: true,
        suppressedClickAfterDrag: true
      },
      petSkinExperience: {
        result: "passed",
        source: "renderer-pet-skin-settings-product-path",
        initialSkinId: "skfiy-black-cat",
        previewSkinId: "luoxiaohei-local",
        skinIdBeforeApply: "skfiy-black-cat",
        previewDidNotApply: true,
        skinIdAfterApply: "luoxiaohei-local",
        skinIdAfterReset: "skfiy-black-cat",
        cancelledPreview: true,
        skinIdAfterCancel: "skfiy-black-cat",
        installedOptionPreserved: true,
        localOnlyNoticeVisible: true,
        controlsFocusable: true
      },
      settingsOpenedViaContextMenu: true,
      firstRunReadinessVisible: true,
      firstRunSummary: {
        chatStatus: "普通聊天可用",
        computerUseStatus: "Computer Use 可稍后设置",
        resumeStepId: "screen-recording"
      },
      firstRunSteps: [
        {
          id: "background-agent",
          requirement: "required-for-chat",
          state: "ready",
          stateText: "已就绪",
          reason: "",
          nextAction: "",
          actionLabels: []
        },
        {
          id: "screen-recording",
          requirement: "computer-use",
          state: "unknown",
          stateText: "未知",
          reason: "Screen Recording permission is unknown.",
          nextAction: "Open Screen Recording settings.",
          actionLabels: ["打开屏幕录制设置"]
        },
        {
          id: "accessibility",
          requirement: "computer-use",
          state: "blocked",
          stateText: "受阻",
          reason: "Accessibility permission is blocked.",
          nextAction: "Open Accessibility settings.",
          actionLabels: ["打开辅助功能设置"]
        },
        {
          id: "finder-automation",
          requirement: "optional",
          state: "unknown",
          stateText: "未知",
          reason: "Finder Automation has not been tested.",
          nextAction: "Run the read-only Finder test.",
          actionLabels: ["只读测试 Finder Automation"]
        },
        {
          id: "browser-context",
          requirement: "optional",
          state: "action-required",
          stateText: "需操作",
          reason: "Browser Context is not connected.",
          nextAction: "Connect the Chrome extension bridge.",
          actionLabels: ["刷新 Browser Context"]
        }
      ],
      firstRunActions: [
        "刷新首次运行就绪状态",
        "打开屏幕录制设置",
        "打开辅助功能设置",
        "只读测试 Finder Automation",
        "刷新 Browser Context"
      ],
      stopTurnBehavior: {
        result: "passed",
        source: "renderer-escape-key-product-path",
        command: "在 Ghostty 执行 mkdir skfiy-stop-smoke",
        beforeStatus: "approval_required",
        afterStatus: "cancelled",
        afterMessage: "Task stopped. Dispatched or completed actions, if any, were not undone.",
        sideEffectStateBeforeStop: "possible",
        approvalTaskControl: {
          visible: true,
          phase: "approval",
          status: "approval_required",
          message: "Approval required: Command can create or modify local state.",
          app: "Ghostty",
          target: "skfiy-shell · 在 Ghostty 执行 mkdir skfiy-stop-smoke",
          risk: "MediumCommand can create or modify local state.",
          approval: "Required",
          expectedVerification: "Confirm the owned Ghostty session remains active and observe the command completion marker.",
          stopVisible: true,
          approveVisible: true,
          completionSummaryVisible: false,
          completionSummaryText: "",
          replayEntryVisible: false
        },
        terminalTaskControl: {
          visible: true,
          phase: "terminal",
          status: "cancelled",
          message: "Task stopped. Dispatched or completed actions, if any, were not undone.",
          app: "Ghostty",
          target: "skfiy-shell · 在 Ghostty 执行 mkdir skfiy-stop-smoke",
          risk: "MediumCommand can create or modify local state.",
          approval: "Required",
          expectedVerification: "Confirm the owned Ghostty session remains active and observe the command completion marker.",
          stopVisible: false,
          approveVisible: false,
          completionSummaryVisible: true,
          completionSummaryText: "CancelledDispatched or completed actions, if any, were not undone.",
          replayEntryVisible: true
        },
        replay: {
          visible: true,
          text: "cancelled: Task stopped. Dispatched or completed actions, if any, were not undone."
        },
        blockedRoute: {
          command: "在 Ghostty 执行 rm -rf ~/Desktop/demo",
          status: "blocked",
          message: "Route policy blocks destructive or sensitive terminal commands before Computer Use.",
          blockedApproveVisible: false,
          legacyApproveVisible: false
        }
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
      },
      browserContextSource: {
        result: "passed",
        source: "renderer-browser-context-source-product-path",
        visible: true,
        expanded: true,
        state: "disconnected",
        freshness: "unknown",
        dataReady: false,
        readyClaimVisible: false,
        rawContextVisible: false,
        actionLabels: ["刷新 Browser Context", "暂停 Browser Context", "清除当前轮 Browser Context", "断开 Browser Context"],
        pauseDisabled: true,
        clearDisabled: true,
        disconnectDisabled: true,
        tabListVisible: true
      },
      conversationContinuity: {
        result: "passed",
        source: "renderer-conversation-continuity-product-path",
        typedMessageKinds: ["user-text", "agent-reply"],
        sessionOperations: ["start", "switch", "rename", "archive", "restore", "delete", "restore"],
        navigatorVisible: true,
        safeRetryButtonVisible: true,
        providerAttributions: [{
          providerId: "codex",
          providerLabel: "Codex",
          matchesPersistedIdentity: true
        }],
        nonAgentProviderAttributionCount: 0,
        currentProviderStatusVisible: true,
        retryStatus: "completed",
        retryAttemptCount: 1,
        computerUseMessageCount: 0,
        restartRestored: true
      }
    };

    expect(classifyUiSmokeEvidence(passedEvidence)).toBe("passed");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      petKeyboard: undefined
    })).toBe("missing-pet-keyboard");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      runnerHasTmux: true
    })).toBe("failed");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      petDrag: undefined
    })).toBe("missing-pet-drag");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      petSkinExperience: undefined
    })).toBe("missing-pet-skin-experience");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      browserContextSource: undefined
    })).toBe("missing-browser-context-source");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      browserContextSource: {
        ...passedEvidence.browserContextSource,
        rawContextVisible: true
      }
    })).toBe("missing-browser-context-source");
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
      stopTurnBehavior: {
        ...passedEvidence.stopTurnBehavior,
        approvalTaskControl: {
          ...passedEvidence.stopTurnBehavior.approvalTaskControl,
          approveVisible: false
        }
      }
    })).toBe("missing-stop-turn-behavior");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      stopTurnBehavior: {
        ...passedEvidence.stopTurnBehavior,
        terminalTaskControl: {
          ...passedEvidence.stopTurnBehavior.terminalTaskControl,
          completionSummaryText: "Cancelled"
        }
      }
    })).toBe("missing-stop-turn-behavior");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      stopTurnBehavior: {
        ...passedEvidence.stopTurnBehavior,
        blockedRoute: {
          ...passedEvidence.stopTurnBehavior.blockedRoute,
          blockedApproveVisible: true
        }
      }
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
      conversationContinuity: undefined
    })).toBe("missing-conversation-continuity");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      conversationContinuity: {
        ...passedEvidence.conversationContinuity,
        providerAttributions: [{
          providerId: "codex",
          providerLabel: "Hermes",
          matchesPersistedIdentity: false
        }]
      }
    })).toBe("missing-conversation-continuity");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      conversationContinuity: {
        ...passedEvidence.conversationContinuity,
        nonAgentProviderAttributionCount: 1
      }
    })).toBe("missing-conversation-continuity");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      conversationContinuity: {
        ...passedEvidence.conversationContinuity,
        currentProviderStatusVisible: false
      }
    })).toBe("missing-conversation-continuity");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      isolatedAppSupport: false
    })).toBe("unsafe-conversation-smoke-storage");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      isolatedHome: false
    })).toBe("unsafe-conversation-smoke-storage");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      petDrag: {
        result: "passed",
        source: "renderer-pointer-events-window-bounds",
        beforeBounds: { x: 1200, y: 820, width: 320, height: 224 },
        afterBounds: { x: 1212, y: 844, width: 320, height: 224 },
        visibleEdgeChecks: (passedEvidence.petDrag as { visibleEdgeChecks: unknown }).visibleEdgeChecks,
        moveEvents: [{ deltaX: 12, deltaY: 24 }],
        totalDeltaX: 12,
        totalDeltaY: 24,
        upwardMovement: false,
        suppressedClickAfterDrag: true
      }
    })).toBe("missing-pet-drag");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      firstRunReadinessVisible: false
    })).toBe("missing-first-run-readiness");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      settingsOpenedViaContextMenu: false
    })).toBe("missing-first-run-readiness");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      firstRunSteps: [
        passedEvidence.firstRunSteps[0],
        passedEvidence.firstRunSteps[2],
        passedEvidence.firstRunSteps[1],
        passedEvidence.firstRunSteps[3],
        passedEvidence.firstRunSteps[4]
      ]
    })).toBe("missing-first-run-steps");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      firstRunSteps: passedEvidence.firstRunSteps.map((step, index) => index === 3
        ? { ...step, requirement: "computer-use" }
        : step)
    })).toBe("missing-first-run-steps");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      firstRunSteps: passedEvidence.firstRunSteps.map((step, index) => index === 1
        ? { ...step, state: "unknown", stateText: "已就绪" }
        : step)
    })).toBe("missing-first-run-steps");
    expect(classifyUiSmokeEvidence({
      ...passedEvidence,
      firstRunSteps: passedEvidence.firstRunSteps.map((step, index) => index === 1
        ? { ...step, actionLabels: [] }
        : step)
    })).toBe("missing-first-run-actions");

    const providerTestRequired = {
      ...passedEvidence,
      firstRunSummary: {
        ...passedEvidence.firstRunSummary,
        chatStatus: "Background Agent 需要处理",
        resumeStepId: "background-agent"
      },
      firstRunSteps: passedEvidence.firstRunSteps.map((step, index) => index === 0
        ? {
            ...step,
            state: "action-required",
            stateText: "需操作",
            reason: "Background Agent needs a safe test.",
            nextAction: "Run a safe test turn.",
            actionLabels: ["安全测试 Background Agent"]
          }
        : step),
      firstRunActions: [
        ...passedEvidence.firstRunActions,
        "安全测试 Background Agent"
      ]
    };
    expect(classifyUiSmokeEvidence(providerTestRequired)).toBe("passed");

    const blockedFinder = {
      ...passedEvidence,
      firstRunSteps: passedEvidence.firstRunSteps.map((step, index) => index === 3
        ? {
            ...step,
            state: "blocked",
            stateText: "受阻",
            actionLabels: ["只读测试 Finder Automation"]
          }
        : step)
    };
    expect(classifyUiSmokeEvidence(blockedFinder)).toBe("missing-first-run-actions");
    expect(classifyUiSmokeEvidence({
      ...blockedFinder,
      firstRunSteps: blockedFinder.firstRunSteps.map((step, index) => index === 3
        ? {
            ...step,
            actionLabels: ["打开 Finder Automation 设置", "只读测试 Finder Automation"]
          }
        : step),
      firstRunActions: [
        ...blockedFinder.firstRunActions,
        "打开 Finder Automation 设置"
      ]
    })).toBe("passed");
  });

  it("infers full display origin from inset available screen bounds", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-ui-product.mjs");
    const source = readFileSync(modulePath, "utf8");
    const {
      inferDisplayOrigin
    } = await import(pathToFileURL(modulePath).href) as {
      inferDisplayOrigin: (usableStart: number, usableSize: number, displaySize: number) => number;
    };

    expect(inferDisplayOrigin(30, 1410, 1440)).toBe(0);
    expect(inferDisplayOrigin(0, 2504, 2560)).toBe(0);
    expect(inferDisplayOrigin(1473, 949, 982)).toBe(1440);
    expect(inferDisplayOrigin(-1512, 949, 982)).toBe(-1545);
    expect(source).toContain("inferDisplayOrigin.toString()");
  });

  it("requires all visible pet edges to align with usable screen bounds", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-ui-product.mjs");
    const {
      isVisibleEdgeAligned
    } = await import(pathToFileURL(modulePath).href) as {
      isVisibleEdgeAligned: (edge: string, snapshot: Record<string, unknown>) => boolean;
    };
    const screenBounds = {
      displayBounds: { x: 0, y: 0, width: 1440, height: 900 },
      usableBounds: { x: 48, y: 25, width: 1344, height: 835 }
    };
    const edgeCases = [
      {
        edge: "top",
        usablePet: { top: 25, right: 290, bottom: 91, left: 200 },
        displayPet: { top: 0, right: 290, bottom: 66, left: 200 }
      },
      {
        edge: "bottom",
        usablePet: { top: 794, right: 290, bottom: 860, left: 200 },
        displayPet: { top: 834, right: 290, bottom: 900, left: 200 }
      },
      {
        edge: "left",
        usablePet: { top: 200, right: 138, bottom: 266, left: 48 },
        displayPet: { top: 200, right: 90, bottom: 266, left: 0 }
      },
      {
        edge: "right",
        usablePet: { top: 200, right: 1392, bottom: 266, left: 1302 },
        displayPet: { top: 200, right: 1440, bottom: 266, left: 1350 }
      }
    ];

    for (const { edge, usablePet, displayPet } of edgeCases) {
      expect(isVisibleEdgeAligned(edge, { visiblePet: usablePet, screenBounds }), edge).toBe(true);
      expect(isVisibleEdgeAligned(edge, { visiblePet: displayPet, screenBounds }), edge).toBe(false);
    }
  });

  it("requires pet hitboxes and visuals to remain inside the native window", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-ui-product.mjs");
    const {
      isLocalRectContainedInWindow
    } = await import(pathToFileURL(modulePath).href) as {
      isLocalRectContainedInWindow: (
        rect: Record<string, number>,
        windowBounds: Record<string, number>
      ) => boolean;
    };
    const compactBounds = { x: 1200, y: 700, width: 90, height: 90 };

    expect(isLocalRectContainedInWindow(
      { top: 1, right: 89, bottom: 89, left: 1 },
      compactBounds
    )).toBe(true);
    expect(isLocalRectContainedInWindow(
      { top: 1, right: 51, bottom: 89, left: -37 },
      compactBounds
    )).toBe(false);
    expect(isLocalRectContainedInWindow(
      { top: 7, right: 85, bottom: 91, left: 5 },
      compactBounds
    )).toBe(false);

    const smokeSource = readFileSync(modulePath, "utf8");
    expect(smokeSource).toContain('pet.querySelector(".pet-sprite-frame")');
    expect(smokeSource).toContain("petContainedInWindow");
    expect(smokeSource).toContain("visualContainedInWindow");
  });

  it("checks panel open and close without moving the screen-space pet anchor", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-ui-product.mjs");
    const {
      isLocalRectContainedInWorkArea,
      isPetAnchorStable
    } = await import(pathToFileURL(modulePath).href) as {
      isLocalRectContainedInWorkArea: (
        rect: Record<string, number>,
        windowBounds: Record<string, number>,
        workArea: Record<string, number>
      ) => boolean;
      isPetAnchorStable: (
        before: Record<string, number>,
        after: Record<string, number>
      ) => boolean;
    };

    expect(isPetAnchorStable(
      { left: 1200, top: 700 },
      { left: 1201.5, top: 698.5 }
    )).toBe(true);
    expect(isPetAnchorStable(
      { left: 1200, top: 700 },
      { left: 1203, top: 700 }
    )).toBe(false);
    expect(isLocalRectContainedInWorkArea(
      { left: 6, top: 10, right: 274, bottom: 410 },
      { x: 680, y: 320, width: 320, height: 500 },
      { x: 0, y: 20, width: 1000, height: 800 }
    )).toBe(true);
    expect(isLocalRectContainedInWorkArea(
      { left: 6, top: 10, right: 326, bottom: 410 },
      { x: 680, y: 320, width: 320, height: 500 },
      { x: 0, y: 20, width: 1000, height: 800 }
    )).toBe(false);
  });
});
