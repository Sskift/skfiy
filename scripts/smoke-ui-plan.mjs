import fs from "node:fs/promises";
import path from "node:path";

export const UI_PRODUCT_PATH = "LaunchServices -> renderer DOM -> React first-run readiness";
export const STRICT_APPROVAL_ENV = "SKFIY_BYPASS_APPROVAL=strict";
export const HIDDEN_WINDOW_ENV = "SKFIY_SMOKE_WINDOW_MODE=hidden";
export const SMOKE_ASSISTANT_COMPUTER_USE_ENV = "SKFIY_SMOKE_ASSISTANT_COMPUTER_USE=1";
export const SMOKE_ASSISTANT_PROMPT_ENV = "SKFIY_SMOKE_ASSISTANT_PROMPT";
export const SMOKE_ASSISTANT_REPLY_ENV = "SKFIY_SMOKE_ASSISTANT_REPLY";
export const SMOKE_ASSISTANT_RETRY_PROMPT_ENV = "SKFIY_SMOKE_ASSISTANT_RETRY_PROMPT";
export const SMOKE_ASSISTANT_RETRY_REPLY_ENV = "SKFIY_SMOKE_ASSISTANT_RETRY_REPLY";
export const SMOKE_APP_SUPPORT_DIR_ENV = "SKFIY_SMOKE_APP_SUPPORT_DIR";
export const SMOKE_PET_SKIN_SOURCE_ENV = "SKFIY_SMOKE_PET_SKIN_SOURCE";
export const SMOKE_HOME_ENV = "HOME";
export const DEFAULT_SMOKE_ASSISTANT_PROMPT = "你好 skfiy，请用一句话回复。";
export const DEFAULT_SMOKE_ASSISTANT_REPLY = "你好，我是 skfiy。";
export const DEFAULT_SMOKE_ASSISTANT_RETRY_PROMPT = "请重试这次 Background Agent 回复。";
export const DEFAULT_SMOKE_ASSISTANT_RETRY_REPLY = "Background Agent 安全重试已恢复。";
export const REQUIRED_FIRST_RUN_STEPS = [
  { id: "background-agent", requirement: "required-for-chat" },
  { id: "screen-recording", requirement: "computer-use" },
  { id: "accessibility", requirement: "computer-use" },
  { id: "finder-automation", requirement: "optional" },
  { id: "browser-context", requirement: "optional" }
];
export const FIRST_RUN_READINESS_STATES = ["ready", "action-required", "blocked", "unknown"];
const FIRST_RUN_STATE_TEXT = {
  ready: "已就绪",
  "action-required": "需操作",
  blocked: "受阻",
  unknown: "未知"
};
const FIRST_RUN_ACTION_LABELS = {
  "background-agent": "安全测试 Background Agent",
  "screen-recording": "打开屏幕录制设置",
  accessibility: "打开辅助功能设置",
  "finder-automation": "只读测试 Finder Automation",
  "browser-context": "刷新 Browser Context"
};
const FIRST_RUN_REFRESH_ACTION_LABEL = "刷新首次运行就绪状态";
const FINDER_AUTOMATION_SETTINGS_ACTION_LABEL = "打开 Finder Automation 设置";
const REQUIRED_VISIBLE_PET_EDGE_CHECKS = ["top", "bottom", "left", "right"];
const DEFAULT_PET_SKIN_ID = "skfiy-black-cat";

export function createDefaultUiSmokeOptions(rootDir) {
  return {
    appPath: path.join(rootDir, "dist", "skfiy.app"),
    outputPath: undefined,
    port: 9310,
    timeoutMs: 10_000,
    settleMs: 1_200,
    productPath: UI_PRODUCT_PATH,
    requiredFirstRunSteps: REQUIRED_FIRST_RUN_STEPS.map((step) => ({ ...step })),
    smokeAssistantPrompt: DEFAULT_SMOKE_ASSISTANT_PROMPT,
    smokeAssistantReply: DEFAULT_SMOKE_ASSISTANT_REPLY,
    smokeAssistantRetryPrompt: DEFAULT_SMOKE_ASSISTANT_RETRY_PROMPT,
    smokeAssistantRetryReply: DEFAULT_SMOKE_ASSISTANT_RETRY_REPLY,
    smokeAppSupportDir: undefined,
    smokeHomeDir: undefined,
    smokePetSkinSourcePath: undefined,
    launchMode: "hidden",
    stealsFocus: false,
    requirePassed: false,
    keepExisting: false,
    keepOpen: false,
    help: false
  };
}

export function parseUiSmokeArgs(argv, defaults) {
  const options = { ...defaults };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--app":
        options.appPath = path.resolve(readRequiredValue(argv, ++index, arg));
        break;
      case "--output":
        options.outputPath = path.resolve(readRequiredValue(argv, ++index, arg));
        break;
      case "--port":
        options.port = readPositiveInteger(readRequiredValue(argv, ++index, arg), arg);
        break;
      case "--timeout-ms":
        options.timeoutMs = readPositiveInteger(readRequiredValue(argv, ++index, arg), arg);
        break;
      case "--settle-ms":
        options.settleMs = readPositiveInteger(readRequiredValue(argv, ++index, arg), arg);
        break;
      case "--require-passed":
        options.requirePassed = true;
        break;
      case "--hidden":
        options.launchMode = "hidden";
        options.stealsFocus = false;
        break;
      case "--visible":
        options.launchMode = "visible";
        options.stealsFocus = true;
        break;
      case "--keep-existing":
        options.keepExisting = true;
        break;
      case "--keep-open":
        options.keepOpen = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown UI smoke option: ${arg}`);
    }
  }

  return options;
}

export function classifyUiSmokeEvidence(evidence) {
  if (!evidence?.appLaunchViaOpen || evidence.runnerHasTmux) {
    return "failed";
  }

  if (evidence.productPath !== UI_PRODUCT_PATH) {
    return "failed";
  }

  if (!evidence.petClicked) {
    return "failed";
  }

  if (!hasPetKeyboardEvidence(evidence.petKeyboard)) {
    return "missing-pet-keyboard";
  }

  if (!hasPetDragEvidence(evidence.petDrag)) {
    return "missing-pet-drag";
  }

  if (!hasPetSkinExperienceEvidence(evidence.petSkinExperience)) {
    return "missing-pet-skin-experience";
  }

  if (!hasBrowserContextSourceEvidence(evidence.browserContextSource)) {
    return "missing-browser-context-source";
  }

  if (hasBlockedDesktopSessionEvidence(evidence.desktopSessionDiagnostics)) {
    return "desktop-session-blocked";
  }

  if (!hasStopTurnBehaviorEvidence(evidence.stopTurnBehavior)) {
    return "missing-stop-turn-behavior";
  }

  if (!hasAssistantConversationEvidence(evidence.assistantConversation)) {
    return "missing-assistant-conversation";
  }

  if (evidence.isolatedAppSupport !== true || evidence.isolatedHome !== true) {
    return "unsafe-conversation-smoke-storage";
  }

  if (!hasConversationContinuityEvidence(evidence.conversationContinuity)) {
    return "missing-conversation-continuity";
  }

  if (!evidence.firstRunReadinessVisible || !evidence.settingsOpenedViaContextMenu) {
    return "missing-first-run-readiness";
  }

  if (!hasCanonicalFirstRunReadinessSteps(evidence.firstRunSteps, evidence.firstRunSummary)) {
    return "missing-first-run-steps";
  }

  return hasRelevantFirstRunActions(evidence.firstRunSteps, evidence.firstRunActions)
    ? "passed"
    : "missing-first-run-actions";
}

export async function writeUiSmokeEvidence(outputPath, evidence, io = fs) {
  await io.mkdir(path.dirname(outputPath), { recursive: true });
  await io.writeFile(outputPath, `${JSON.stringify(evidence, null, 2)}\n`);
}

export function formatUiLaunchCommand(options) {
  const noFocusFlag = options.launchMode === "hidden" ? " -g" : "";
  const hiddenEnv = options.launchMode === "hidden" ? ` --env ${HIDDEN_WINDOW_ENV}` : "";
  const smokeAssistantPromptEnv = options.smokeAssistantPrompt
    ? ` --env ${SMOKE_ASSISTANT_PROMPT_ENV}=${shellEscapeEnvValue(options.smokeAssistantPrompt)}`
    : "";
  const smokeAssistantEnv = options.smokeAssistantReply
    ? ` --env ${SMOKE_ASSISTANT_REPLY_ENV}=${shellEscapeEnvValue(options.smokeAssistantReply)}`
    : "";
  const smokeAssistantRetryPromptEnv = options.smokeAssistantRetryPrompt
    ? ` --env ${SMOKE_ASSISTANT_RETRY_PROMPT_ENV}=${shellEscapeEnvValue(options.smokeAssistantRetryPrompt)}`
    : "";
  const smokeAssistantRetryReplyEnv = options.smokeAssistantRetryReply
    ? ` --env ${SMOKE_ASSISTANT_RETRY_REPLY_ENV}=${shellEscapeEnvValue(options.smokeAssistantRetryReply)}`
    : "";
  const smokeAppSupportDirEnv = options.smokeAppSupportDir
    ? ` --env ${SMOKE_APP_SUPPORT_DIR_ENV}=${shellEscapeEnvValue(options.smokeAppSupportDir)}`
    : "";
  const smokeHomeEnv = options.smokeHomeDir
    ? ` --env ${SMOKE_HOME_ENV}=${shellEscapeEnvValue(options.smokeHomeDir)}`
    : "";
  const smokePetSkinSourceEnv = options.smokePetSkinSourcePath
    ? ` --env ${SMOKE_PET_SKIN_SOURCE_ENV}=${shellEscapeEnvValue(options.smokePetSkinSourcePath)}`
    : "";
  return `open -n${noFocusFlag} -a ${options.appPath} --env ${STRICT_APPROVAL_ENV} --env ${SMOKE_ASSISTANT_COMPUTER_USE_ENV}${hiddenEnv}${smokeAssistantPromptEnv}${smokeAssistantEnv}${smokeAssistantRetryPromptEnv}${smokeAssistantRetryReplyEnv}${smokeAppSupportDirEnv}${smokeHomeEnv}${smokePetSkinSourceEnv} --args --remote-debugging-port=${options.port}`;
}

export function createUiHelpText(defaults) {
  return `Usage: npm run smoke:ui -- [options]

Runs the packaged skfiy app through the real desktop UI path:
  LaunchServices -> renderer DOM -> React first-run readiness

Options:
  --app <path>          App bundle path. Default: ${defaults.appPath}
  --output <path>       Optional: write the full JSON result to a file.
  --port <number>       Electron remote debugging port. Default: ${defaults.port}
  --timeout-ms <ms>     Wait time for the renderer CDP page. Default: ${defaults.timeoutMs}
  --settle-ms <ms>      Wait after clicking the pet. Default: ${defaults.settleMs}
  --require-passed      Exit 2 unless the UI smoke result is passed.
  --hidden              Launch skfiy hidden and without focusing the desktop. Default.
  --visible             Launch skfiy visibly for frontmost app evidence.
  --keep-existing       Do not quit an existing skfiy app before launch.
  --keep-open           Leave skfiy open after the smoke run.
  -h, --help            Show this help.
`;
}

function readRequiredValue(argv, index, flag) {
  const value = argv[index];

  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires a value.`);
  }

  return value;
}

function readPositiveInteger(value, flag) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive integer.`);
  }

  return parsed;
}

function shellEscapeEnvValue(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function hasBlockedDesktopSessionEvidence(diagnostics) {
  return Boolean(
    diagnostics &&
      typeof diagnostics === "object" &&
      diagnostics.state === "blocked"
  );
}

function hasCanonicalFirstRunReadinessSteps(steps, summary) {
  if (!Array.isArray(steps) || steps.length !== REQUIRED_FIRST_RUN_STEPS.length) {
    return false;
  }

  const validSteps = REQUIRED_FIRST_RUN_STEPS.every((required, index) => {
    const step = steps[index];

    if (
      step?.id !== required.id
      || step?.requirement !== required.requirement
      || !FIRST_RUN_READINESS_STATES.includes(step?.state)
      || step?.stateText !== FIRST_RUN_STATE_TEXT[step.state]
    ) {
      return false;
    }

    return step.state === "ready"
      || (hasNonEmptyText(step.reason) && hasNonEmptyText(step.nextAction));
  });

  if (!validSteps || !summary || typeof summary !== "object") {
    return false;
  }

  const backgroundAgentReady = steps[0].state === "ready";
  const computerUseReady = steps[1].state === "ready" && steps[2].state === "ready";
  const nonReadyStepIds = new Set(
    steps.filter((step) => step.state !== "ready").map((step) => step.id)
  );
  const resumeStepValid = summary.resumeStepId === "complete"
    ? nonReadyStepIds.size === 0
    : nonReadyStepIds.has(summary.resumeStepId);

  return summary.chatStatus === (
    backgroundAgentReady ? "普通聊天可用" : "Background Agent 需要处理"
  )
    && summary.computerUseStatus === (
      computerUseReady ? "Computer Use 已就绪" : "Computer Use 可稍后设置"
    )
    && resumeStepValid;
}

function hasRelevantFirstRunActions(steps, actionLabels) {
  if (!Array.isArray(steps) || !Array.isArray(actionLabels)) {
    return false;
  }

  if (!actionLabels.includes(FIRST_RUN_REFRESH_ACTION_LABEL)) {
    return false;
  }

  return steps.every((step) => {
    if (step?.state === "ready") {
      return true;
    }

    if (!Array.isArray(step?.actionLabels)) {
      return false;
    }

    if (!step.actionLabels.includes(FIRST_RUN_ACTION_LABELS[step.id])) {
      return false;
    }

    return step.id !== "finder-automation"
      || step.state !== "blocked"
      || step.actionLabels.includes(FINDER_AUTOMATION_SETTINGS_ACTION_LABEL);
  });
}

function hasNonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function hasPetKeyboardEvidence(value) {
  return value?.result === "passed"
    && value.source === "renderer-keyboard-pet-entry"
    && value.nativeButton === true
    && value.chatShortcutFocused === true
    && value.chatOpened === true
    && value.settingsShortcutFocused === true
    && value.settingsOpened === true
    && value.restoredCompact === true
    && typeof value.shortcuts === "string"
    && value.shortcuts.includes("Enter")
    && value.shortcuts.includes("Shift+F10");
}

function hasPetDragEvidence(petDrag) {
  if (!petDrag || petDrag.result !== "passed") {
    return false;
  }

  return petDrag.source === "renderer-pointer-events-window-bounds"
    && hasWindowBounds(petDrag.beforeBounds)
    && hasWindowBounds(petDrag.afterBounds)
    && hasVisiblePetEdgeChecks(petDrag.visibleEdgeChecks)
    && Array.isArray(petDrag.moveEvents)
    && petDrag.moveEvents.length > 0
    && Number.isFinite(petDrag.totalDeltaX)
    && Number.isFinite(petDrag.totalDeltaY)
    && petDrag.totalDeltaY < 0
    && petDrag.upwardMovement === true
    && petDrag.suppressedClickAfterDrag === true;
}

function hasPetSkinExperienceEvidence(value) {
  return value?.result === "passed"
    && value.source === "renderer-pet-skin-settings-product-path"
    && value.initialSkinId === DEFAULT_PET_SKIN_ID
    && value.previewSkinId === "luoxiaohei-local"
    && value.skinIdBeforeApply === DEFAULT_PET_SKIN_ID
    && value.previewDidNotApply === true
    && value.skinIdAfterApply === "luoxiaohei-local"
    && value.skinIdAfterReset === DEFAULT_PET_SKIN_ID
    && value.cancelledPreview === true
    && value.skinIdAfterCancel === DEFAULT_PET_SKIN_ID
    && value.installedOptionPreserved === true
    && value.localOnlyNoticeVisible === true
    && value.controlsFocusable === true;
}

function hasBrowserContextSourceEvidence(value) {
  const requiredActions = [
    "刷新 Browser Context",
    "暂停 Browser Context",
    "清除当前轮 Browser Context",
    "断开 Browser Context"
  ];

  return value?.result === "passed"
    && value.source === "renderer-browser-context-source-product-path"
    && value.visible === true
    && value.expanded === true
    && value.state === "disconnected"
    && value.freshness === "unknown"
    && value.dataReady === false
    && value.readyClaimVisible === false
    && value.rawContextVisible === false
    && Array.isArray(value.actionLabels)
    && requiredActions.every((label) => value.actionLabels.includes(label))
    && value.pauseDisabled === true
    && value.clearDisabled === true
    && value.disconnectDisabled === true
    && value.tabListVisible === true;
}

function hasVisiblePetEdgeChecks(edgeChecks) {
  if (!Array.isArray(edgeChecks)) {
    return false;
  }

  return REQUIRED_VISIBLE_PET_EDGE_CHECKS.every((edge) =>
    edgeChecks.some((check) =>
      check?.edge === edge
      && check.passed === true
      && hasVisibleRectBounds(check.visiblePet)
      && hasWindowBounds(check.displayBounds)
      && hasWindowBounds(check.usableBounds)
    )
  );
}

function hasStopTurnBehaviorEvidence(value) {
  if (!value || value.result !== "passed") {
    return false;
  }

  return value.source === "renderer-escape-key-product-path"
    && typeof value.command === "string"
    && value.command.trim().length > 0
    && value.beforeStatus === "approval_required"
    && value.afterStatus === "cancelled"
    && typeof value.afterMessage === "string"
    && value.afterMessage.includes("Task stopped")
    && value.afterMessage.includes("Dispatched or completed actions, if any, were not undone.")
    && (value.sideEffectStateBeforeStop === "possible" || value.sideEffectStateBeforeStop === "occurred")
    && hasApprovalTaskControlEvidence(value.approvalTaskControl)
    && hasTerminalTaskControlEvidence(value.terminalTaskControl)
    && value.replay?.visible === true
    && typeof value.replay.text === "string"
    && value.replay.text.includes("Task stopped")
    && value.replay.text.includes("cancelled")
    && value.blockedRoute?.status === "blocked"
    && typeof value.blockedRoute.message === "string"
    && value.blockedRoute.message.trim().length > 0
    && value.blockedRoute.blockedApproveVisible === false
    && value.blockedRoute.legacyApproveVisible === false;
}

function hasApprovalTaskControlEvidence(value) {
  return value?.visible === true
    && value.phase === "approval"
    && value.status === "approval_required"
    && value.app === "Ghostty"
    && value.target.startsWith("skfiy-shell ·")
    && typeof value.risk === "string"
    && value.risk.startsWith("Medium")
    && value.approval === "Required"
    && typeof value.expectedVerification === "string"
    && value.expectedVerification.includes("owned Ghostty session")
    && value.stopVisible === true
    && value.approveVisible === true;
}

function hasTerminalTaskControlEvidence(value) {
  return value?.visible === true
    && value.phase === "terminal"
    && value.status === "cancelled"
    && typeof value.message === "string"
    && value.message.includes("Task stopped")
    && value.message.includes("Dispatched or completed actions, if any, were not undone.")
    && value.stopVisible === false
    && value.approveVisible === false
    && value.completionSummaryVisible === true
    && typeof value.completionSummaryText === "string"
    && value.completionSummaryText.includes("Dispatched or completed actions, if any, were not undone.")
    && value.replayEntryVisible === true;
}

function hasAssistantConversationEvidence(value) {
  if (!value || value.result !== "passed") {
    return false;
  }

  return value.source === "renderer-assistant-conversation-product-path"
    && typeof value.prompt === "string"
    && value.prompt.trim().length > 0
    && value.eventStatus === "completed"
    && value.panelVisibleAfterReply === true
    && value.inputReadyAfterReply === true
    && value.replyVisible === true
    && typeof value.replyText === "string"
    && value.replyText.trim().length > 0;
}

function hasConversationContinuityEvidence(value) {
  if (!value || value.result !== "passed") {
    return false;
  }

  const requiredOperations = ["start", "switch", "rename", "archive", "restore", "delete"];
  const hasPersistedProviderAttributions = Array.isArray(value.providerAttributions)
    && value.providerAttributions.length > 0
    && value.providerAttributions.every((attribution) => attribution
      && typeof attribution.providerId === "string"
      && attribution.providerId.trim().length > 0
      && attribution.providerId.length <= 100
      && typeof attribution.providerLabel === "string"
      && attribution.providerLabel.trim().length > 0
      && attribution.providerLabel.length <= 100
      && attribution.matchesPersistedIdentity === true);
  return value.source === "renderer-conversation-continuity-product-path"
    && Array.isArray(value.typedMessageKinds)
    && value.typedMessageKinds.includes("user-text")
    && value.typedMessageKinds.includes("agent-reply")
    && Array.isArray(value.sessionOperations)
    && requiredOperations.every((operation) => value.sessionOperations.includes(operation))
    && value.navigatorVisible === true
    && value.safeRetryButtonVisible === true
    && hasPersistedProviderAttributions
    && value.nonAgentProviderAttributionCount === 0
    && value.currentProviderStatusVisible === true
    && value.retryStatus === "completed"
    && value.retryAttemptCount === 1
    && value.computerUseMessageCount === 0
    && value.restartRestored === true;
}

function hasWindowBounds(bounds) {
  return bounds
    && typeof bounds === "object"
    && Number.isFinite(bounds.x)
    && Number.isFinite(bounds.y)
    && Number.isFinite(bounds.width)
    && Number.isFinite(bounds.height);
}

function hasVisibleRectBounds(bounds) {
  return hasWindowBounds(bounds)
    && Number.isFinite(bounds.top)
    && Number.isFinite(bounds.right)
    && Number.isFinite(bounds.bottom)
    && Number.isFinite(bounds.left);
}
