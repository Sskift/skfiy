import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Notification as ElectronNotification,
  powerMonitor,
  screen,
  systemPreferences,
  type OpenDialogOptions
} from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DesktopHelperClient } from "./computer-use/desktop-helper.js";
import {
  resolveComputerUseDesktopTarget,
  runComputerUseAgentLoop
} from "./computer-use/agent-loop.js";
import { createCodexComputerUsePlanner } from "./computer-use/agent-loop-planner.js";
import { buildCdpCommand } from "./computer-use/browser-control.js";
import {
  createTurnReplayStore,
  type TurnReplay
} from "./computer-use/turn-replay-store.js";
import { createFinderExecutionLedger } from "./computer-use/finder-execution-ledger.js";
import {
  createAppPolicyBoundComputerUsePlanPreview,
  createComputerUsePlanPreview,
  createDerivedComputerUsePlanId
} from "./computer-use-plan-preview.js";
import {
  createAppPolicySettingsStore,
  decideAppPolicy,
  readInitialAppPolicySettings
} from "./app-policy-settings.js";
import {
  AssistantAgentTurnRuntimeError,
  runAssistantAgentTurn,
  type AssistantAgentTurnResult
} from "./assistant-agent.js";
import {
  createAssistantAgentSettingsFingerprint,
  createAssistantAgentSettingsStore,
  readInitialAssistantAgentSettingsFromConfig
} from "./assistant-agent-settings.js";
import {
  createPersonalMemoryStore,
  createSkfiyApplicationSupportPath
} from "./memory/personal-memory.js";
import { createPersonalMemoryJournalStore } from "./memory/personal-memory-journal.js";
import { createPendingPersonalMemoryStore } from "./memory/personal-memory-pending.js";
import { createPersonalMemorySettingsStore } from "./memory/personal-memory-settings.js";
import { createPersonalSkillSettingsStore } from "./memory/personal-skills.js";
import {
  recordCompletedAssistantTurnForPersonalization
} from "./memory/personalization-learning-loop.js";
import {
  createSessionMemoryStore,
  searchSessionMemory
} from "./memory/session-memory.js";
import {
  createConversationSessionStore,
  type ConversationTurnReference
} from "./conversation-session-store.js";
import { runConversationSafeRetry as retryConversationProviderTurn } from "./conversation-safe-retry.js";
import {
  CONVERSATION_HISTORY_SCHEMA_VERSION,
  type ConversationHistorySnapshot,
  type ConversationProviderIdentity
} from "../shared/conversation-history.js";
import type { BrowserPageContext } from "./chrome/browser-page-context.js";
import { createBrowserContextSourceRuntime } from "./chrome/browser-context-source-runtime.js";
import { createBrowserContextTurnController } from "./chrome/browser-context-turn-controller.js";
import {
  createAssistantComputerUseExecutor,
  type AssistantComputerUseToolIdentity,
  type AssistantComputerUseToolResult
} from "./assistant-computer-use-executor.js";
import {
  applyApprovedChromeTaskHostPolicy,
  inspectChromeTaskHostPolicy
} from "./chrome/chrome-approval-policy.js";
import { createChromeTurnHostGrantStore } from "./chrome/chrome-turn-host-grant.js";
import { createChromeCdpClient } from "./chrome/chrome-cdp-client.js";
import { readChromeCdpEndpoint } from "./chrome/chrome-cdp-settings.js";
import { readChromeExtensionConnectionStatus } from "./chrome/chrome-native-host.js";
import { createTmuxSupervisionClient } from "./tmux-supervision-client.js";
import { createTmuxSupervisionReplayEvent } from "./tmux-supervision-replay.js";
import {
  createPlannerProviderSettingsStore,
  readInitialPlannerProviderSettings
} from "./planner-provider-settings.js";
import { decidePlannerProviderRuntime } from "./planner-provider-runtime.js";
import { resolvePlannerCommand } from "./planner-command.js";
import { createExternalCuaTerminalPlannerFromEnv } from "./external-cua-planner.js";
import { readDesktopSessionDiagnosticsForRenderer } from "./desktop-session-diagnostics.js";
import { resolveHelperPath as resolveDesktopHelperPath } from "./helper-path.js";
import {
  requiresChromeSubmitConfirmation,
  runChromePageTask
} from "./orchestrator/chrome-task.js";
import {
  requiresFinderPlanConfirmation,
  runFinderOrganizationTask,
  type FinderCollisionPolicy,
  type FinderExecutionPlanBinding,
  type FinderPlanPreview
} from "./orchestrator/finder-task.js";
import {
  areFinderExecutionPlanIntentsEquivalent,
  prepareFinderExecutionReadiness
} from "./finder-execution-readiness.js";
import { createFinderCollisionPolicyBasePlan } from "./finder-collision-policy-plan.js";
import { runGhosttyCommandTask } from "./orchestrator/ghostty-task.js";
import {
  assertDesktopActionResult,
  createChromeDesktopClient,
  createFinderDesktopClient,
  createFinderFileClient,
  createGhosttyDesktopClient
} from "./main-desktop-clients.js";
import { runTmuxSupervisionTask } from "./orchestrator/tmux-supervision-task.js";
import {
  readPermissionsForRenderer
} from "./permissions.js";
import { readStartupWarnings } from "./startup-guard.js";
import {
  registerStopTurnHotkey,
  STOP_TURN_ACCELERATOR
} from "./stop-turn-hotkey.js";
import { createScreenshotPathFactory } from "./screenshot-path.js";
import {
  calculatePetWindowBounds,
  readWindowPositionOverride,
  type Point,
  type Size
} from "./window-position.js";
import {
  COMPACT_WINDOW_SIZE
} from "./main-window-state.js";
import {
  applyPetWindowDragMove,
  applyPetWindowMode,
  applyPetWindowRehome
} from "./main-window-controls.js";
import {
  createMainRuntimeSnapshotPersistenceQueue
} from "./main-runtime-snapshot-writer.js";
import { preserveActiveTaskControlRuntimeEvent } from "./main-runtime-snapshot-payload.js";
import { createPetSkinController } from "./pet-skin-controller.js";
import { createPetNotificationCoordinator } from "./pet-notification.js";
import {
  createAutomationMonitorNotificationCoordinator
} from "./automation-monitor-notification.js";
import { readDefaultApprovalBypass } from "./approval-bypass.js";
import {
  createAutomationMonitorManager,
  createAutomationMonitorStatePath,
  createAutomationMonitorStore,
  type AutomationMonitorNotificationEvent,
  type AutomationMonitorStoreIo
} from "./automation-monitor.js";
import {
  isEnabledEnvFlag,
  readAutomationMonitorId,
  readConversationRenameRequest,
  readConversationRetryRequest,
  readConversationSessionId,
  readBrowserContextTabId,
  readPermissionSettingsTarget,
  readFinderCollisionPolicySelectionRequest,
  readRunCommandRequest,
  readTaskApprovalDecisionRequest,
  readTmuxMonitorInput
} from "./main-ipc-payload.js";
import {
  createToolResult
} from "./main-computer-use-tool-result.js";
import {
  createAppPolicyPreflightDecision,
  createChromeHostPolicyPreflightDecision,
  createComputerUseExecutionReadinessPreflightDecision,
  createFinderExecutionReadinessPreflightDecision,
  createTmuxSupervisionExecutionReadinessPreflightDecision,
  type ComputerUseExecutionReadinessPreflightDecision
} from "./main-computer-use-preflight.js";
import { createRunCommandRouteDecision } from "./main-command-routing.js";
import { createComputerUseTaskEventDispatch } from "./task-control/main-task-event-dispatch.js";
import {
  createAssistantAgentTaskMessage,
  createRuntimeStatusResponse
} from "./main-renderer-payload.js";
import { createMainPermissionDiagnosticsResponse } from "./main-permission-diagnostics.js";
import { createAssistantComputerUseToolPlan } from "./main-assistant-computer-use-plan.js";
import {
  readAssistantAgentSettingsResponse,
  testSelectedAssistantAgentSettingsResponse,
  updateAssistantAgentSettingsResponse
} from "./main-assistant-agent-settings-response.js";
import { createFirstRunReadinessController } from "./first-run-readiness.js";
import { createFirstRunReadinessProgressStore } from "./first-run-readiness-progress.js";
import { readBrowserReadinessEvidence } from "./chrome/main-browser-readiness.js";
import { testFinderAutomationReadiness } from "./main-finder-automation-readiness.js";
import { readAppPolicySettingsUpdate, readPlannerProviderSettingsUpdate } from "./main-settings-updates.js";
import {
  createManualScreenshotCompletedTaskEvent,
  createManualScreenshotFailedTaskEvent,
  createManualScreenshotStartedTaskEvent,
  createPermissionSettingsFailedTaskEvent,
  createUnknownPermissionSettingsTargetTaskEvent,
  createRejectedRunCommandTaskEvent
} from "./main-manual-task-events.js";
import {
  cancelComputerUseToolCallState,
  completeComputerUseToolCallState,
  createClearedActiveComputerUseTaskState,
  createClearedPendingComputerUseTaskState,
  createPendingApproval,
  createPendingApprovalDeniedTaskEvent,
  createStartedComputerUseTaskState,
  readApprovedPendingApprovalContinuation,
  readComputerUseRouteForToolCallState,
  readComputerUseToolCallIdentityToCancel,
  USER_DENIED_COMPUTER_USE_REASON,
  type ComputerUseApprovalGate,
  type ComputerUseCommandRoute,
  type PendingApproval
} from "./main-pending-approval.js";
import {
  createAssistantChatRouteTaskEvent,
  createAssistantToolPlanRouteTaskEvent,
  createAssistantTurnFailedRouteTaskEvent,
  createComputerUseFailureTaskEvent,
  createComputerUsePlanApprovalRequiredTaskEvent,
  createComputerUsePlanBlockedTaskEvent,
  createConversationRetryResultTaskEvent,
  createConversationRetryStartedTaskEvent,
  createConversationRetryUnexpectedFailureTaskEvent,
  createNeedsClarificationRouteTaskEvent,
  createPlannerResolvedTaskEvent,
  createPlannerUnavailableTaskEvent,
  createTerminalRouteTaskEvent
} from "./task-control/main-route-task-events.js";
import {
  advanceComputerUseTaskControl,
  createTaskControlExecutionId,
  createTaskControlStopMessage,
  decorateTaskEventWithTaskControl,
  readComputerUseTaskFailureStage,
  readComputerUseTaskSideEffectState,
  readFinderExecutionPlanPreMutationSideEffectState,
  startComputerUseTaskControl
} from "./task-control/main-task-control.js";
import { runClaimedTaskApprovalContinuation } from "./task-control/main-task-approval-resolution.js";
import { createTaskControlStore } from "./task-control/task-control-store.js";
import { createTaskRecoveryRegistry } from "./task-control/task-recovery-registry.js";
import { startTaskRecoveryDispatch } from "./task-control/task-recovery-dispatch.js";
import {
  readTaskRecoveryChromePageSnapshot,
  runTaskRecoveryStage
} from "./task-control/task-recovery-stage.js";
import { readTaskRecoveryPathStatus } from "./task-control/task-recovery-stage-runtime.js";
import {
  createFinalizedFinderStopDecision,
  createStopTaskEventDecision,
  shouldDeferFinderStopFinalization
} from "./task-control/main-stop-task.js";
import { createSmokeAssistantAgentTaskTurn } from "./main-smoke-assistant-turn.js";
import {
  readTurnReplayTaskEvent,
  withRouteTaskEventMetadata,
  type ComputerUseTaskEvent,
  type ManualMode,
  type TaskEvent
} from "./task-control/task-event-view.js";
import type {
  ComputerUsePlanPreview,
  TaskControlApproval,
  TaskControlFailureStage,
  TaskControlSideEffectState,
  TaskControlSnapshot
} from "../shared/task-control.js";
import type { FinderExecutionReport } from "../shared/finder-execution-report.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const devServerUrl = process.env.SKFIY_DEV_SERVER_URL;
const smokeWindowHidden = process.env.SKFIY_SMOKE_WINDOW_MODE === "hidden";
app.setName("skfiy");
const PERSONAL_MEMORY_REVIEW_TIMEOUT_MS = 15_000;
const smokeAppSupportDir = process.env.SKFIY_SMOKE_APP_SUPPORT_DIR?.trim();
const skfiyAppSupportDir = smokeAppSupportDir
  ? path.resolve(smokeAppSupportDir)
  : createSkfiyApplicationSupportPath(os.homedir());
const appPolicySettingsStore = createAppPolicySettingsStore(readInitialAppPolicySettings());
const chromeCdpEndpoint = readChromeCdpEndpoint({
  argv: process.argv,
  env: process.env
});
const plannerProviderSettingsStore = createPlannerProviderSettingsStore(
  readInitialPlannerProviderSettings(process.env)
);
const assistantAgentSettingsStore = createAssistantAgentSettingsStore(
  readInitialAssistantAgentSettingsFromConfig(process.env, { cwd: process.cwd() }),
  { baseDir: skfiyAppSupportDir }
);
const firstRunReadinessProgressStore = createFirstRunReadinessProgressStore({
  baseDir: skfiyAppSupportDir
});
const firstRunReadinessController = createFirstRunReadinessController({
  readProviderReadiness: async () => readSelectedProviderReadiness(
    await readAssistantAgentSettingsResponse({ store: assistantAgentSettingsStore })
  ),
  testBackgroundAgentReadiness: async () => readSelectedProviderReadiness(
    await testSelectedAssistantAgentSettingsResponse({ store: assistantAgentSettingsStore })
  ),
  readPermissions: () => readPermissionsForRenderer({ helper: createDesktopHelper() }),
  readDesktopSession: () => readDesktopSessionDiagnosticsForRenderer({ helper: createDesktopHelper() }),
  readBrowserReadiness: () => readBrowserReadinessEvidence({
    homeDir: os.homedir(),
    cliShimPath: resolveCliShimPath()
  }),
  testFinderAutomation: () => testFinderAutomationReadiness({
    getFinderSelection: () => createDesktopHelper().getFinderSelection()
  }),
  progressStore: firstRunReadinessProgressStore,
  readProviderEvidenceIdentity: () => {
    const settings = assistantAgentSettingsStore.get();
    return {
      providerId: settings.mode,
      fingerprint: createAssistantAgentSettingsFingerprint(settings)
    };
  }
});
const browserContextSourceRuntime = createBrowserContextSourceRuntime({
  homeDir: os.homedir(),
  cliShimPath: resolveCliShimPath()
});
const browserContextTurnController = createBrowserContextTurnController({
  discoverTabs: browserContextSourceRuntime.discoverTabs,
  observeTab: browserContextSourceRuntime.observeTab
});
const personalMemoryStore = createPersonalMemoryStore({
  baseDir: skfiyAppSupportDir
});
const personalMemoryJournalStore = createPersonalMemoryJournalStore({
  baseDir: skfiyAppSupportDir
});
const pendingPersonalMemoryStore = createPendingPersonalMemoryStore({
  baseDir: skfiyAppSupportDir
});
const personalMemorySettingsStore = createPersonalMemorySettingsStore({
  baseDir: skfiyAppSupportDir
});
const personalMemoryWriteApprovalEnabled = isEnabledEnvFlag(process.env.SKFIY_PERSONAL_MEMORY_WRITE_APPROVAL);
const personalSkillSettingsStore = createPersonalSkillSettingsStore({
  baseDir: skfiyAppSupportDir
});
const sessionMemoryStore = createSessionMemoryStore({
  baseDir: skfiyAppSupportDir
});
type ConversationSessionStore = ReturnType<typeof createConversationSessionStore>;
let conversationSessionStore: ConversationSessionStore | null = null;
let conversationSessionStorageError: unknown;
try {
  conversationSessionStore = createConversationSessionStore({
    baseDir: skfiyAppSupportDir
  });
} catch (error) {
  conversationSessionStorageError = error;
}
const turnReplayStore = createTurnReplayStore({
  onReplayChanged: (replay) => {
    persistRuntimeSnapshot(replay);
  }
});
const taskRecoveryRegistry = createTaskRecoveryRegistry();
const taskControlStore = createTaskControlStore({
  onChanged: (snapshot) => taskRecoveryRegistry.sync(snapshot)
});
const automationMonitorNotificationCoordinator = createAutomationMonitorNotificationCoordinator();
const automationMonitorManager = createAutomationMonitorManager({
  onRunTerminal: showAutomationMonitorNotification,
  store: createAutomationMonitorStore({
    filePath: createAutomationMonitorStatePath(os.homedir()),
    io: createNodeAutomationMonitorStoreIo()
  }),
  tmuxClient: createTmuxSupervisionClient()
});
const assistantComputerUseExecutor = createAssistantComputerUseExecutor({
  replayStore: turnReplayStore
});
const chromeTurnHostGrantStore = createChromeTurnHostGrantStore();
const petNotificationCoordinator = createPetNotificationCoordinator();
let mainWindow: BrowserWindow | null = null;

function showAutomationMonitorNotification(event: AutomationMonitorNotificationEvent) {
  if (smokeWindowHidden) {
    return;
  }

  const window = mainWindow;
  const notice = automationMonitorNotificationCoordinator.take(event, {
    windowFocused: Boolean(window && !window.isDestroyed() && window.isFocused())
  });
  if (!notice || !ElectronNotification.isSupported()) {
    return;
  }

  const notification = new ElectronNotification({
    title: notice.title,
    body: notice.body,
    silent: true
  });
  notification.on("click", () => {
    if (!window || window.isDestroyed()) return;
    window.show();
    window.focus();
  });
  notification.show();
}

const petSkinController = createPetSkinController({
  homeDir: process.env.HOME?.trim() || os.homedir(),
  chooseSourcePath: async () => {
    const smokeSourcePath = process.env.SKFIY_SMOKE_PET_SKIN_SOURCE?.trim();
    if (smokeSourcePath) return smokeSourcePath;

    const options: OpenDialogOptions = {
      title: "选择本地 Pet skin 图片",
      buttonLabel: "预览",
      properties: ["openFile"],
      filters: [{
        name: "Pet skin 图片",
        extensions: ["png", "gif", "svg", "jpg", "jpeg"]
      }]
    };
    const owner = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
    const selection = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    return selection.canceled ? null : selection.filePaths[0] ?? null;
  }
});
let currentPetAnchor: Point | null = null;
let currentPetSize: Size | null = null;
let currentTaskId = 0;
const createScreenshotPath = createScreenshotPathFactory({
  readTempDir: () => os.tmpdir()
});
let activeTaskController: AbortController | null = null;
let pendingFinderStopFinalizationTaskId: number | null = null;
let activeComputerUseToolIdentity: AssistantComputerUseToolIdentity | null = null;
let activeComputerUseRoute: ComputerUseCommandRoute | null = null;
let activeConversationTurn: (ConversationTurnReference & { toolCallId?: string }) | null = null;
let activeAssistantTurnController: AbortController | null = null;
let conversationRetryInProgress = false;
let pendingApproval: PendingApproval | null = null;
let stopTurnHotkeyRegistered = false;
const runtimeSnapshotPersistenceQueue = createMainRuntimeSnapshotPersistenceQueue();

function createNodeAutomationMonitorStoreIo(): AutomationMonitorStoreIo {
  return {
    exists: fs.existsSync,
    mkdir: (dirPath) => {
      fs.mkdirSync(dirPath, { recursive: true });
    },
    readFile: (filePath) => fs.readFileSync(filePath, "utf8"),
    rename: fs.renameSync,
    writeFile: (filePath, content) => {
      fs.writeFileSync(filePath, content, "utf8");
    }
  };
}

function persistRuntimeSnapshot(
  replay: TurnReplay | null,
  currentTurnEvent?: TaskEvent
): void {
  runtimeSnapshotPersistenceQueue.enqueue({
    homeDir: os.homedir(),
    replay,
    ...(currentTurnEvent ? { currentTurnEvent } : {})
  });
}

function emitTaskEvent(window: BrowserWindow | null, event: TaskEvent) {
  persistRuntimeSnapshot(
    turnReplayStore.getReplay(),
    preserveActiveTaskControlRuntimeEvent(event, taskControlStore.read())
  );

  if (!window || window.isDestroyed()) {
    return;
  }

  window.webContents.send("skfiy:task-event", event);
}

function createUnavailableConversationHistorySnapshot(): ConversationHistorySnapshot {
  return {
    schemaVersion: CONVERSATION_HISTORY_SCHEMA_VERSION,
    lastActiveSessionId: null,
    sessions: []
  };
}

function requireConversationSessionStore(): ConversationSessionStore {
  if (conversationSessionStore) {
    return conversationSessionStore;
  }

  const reason = conversationSessionStorageError instanceof Error
    ? conversationSessionStorageError.message
    : "Conversation history storage is unavailable.";
  throw new Error(reason);
}

function emitConversationHistoryChanged(
  window: BrowserWindow | null,
  snapshot = conversationSessionStore?.read()
): void {
  if (!snapshot || !window || window.isDestroyed()) {
    return;
  }

  window.webContents.send("skfiy:conversation-history-changed", snapshot);
}

function emitBrowserContextSourceChanged(
  window: BrowserWindow | null,
  snapshot = browserContextTurnController.read()
): void {
  if (!window || window.isDestroyed()) {
    return;
  }

  window.webContents.send("skfiy:browser-context-source-changed", snapshot);
}

function recordConversationTaskEvent(event: TaskEvent): boolean {
  const context = activeConversationTurn;
  const store = conversationSessionStore;
  if (!context?.toolCallId || !store) {
    return false;
  }

  if (event.status === "approval_required") {
    store.recordApproval({
      ...context,
      toolCallId: context.toolCallId,
      decision: "required",
      text: event.message ?? "Computer Use approval required.",
      reason: event.routeReason ?? event.message
    });
    return false;
  }

  if (event.status === "needs_confirmation") {
    const summary = event.message ?? "Computer Use verification needs user confirmation.";
    store.recordComputerUseResult({
      ...context,
      toolCallId: context.toolCallId,
      status: "failed",
      summary,
      text: summary
    });
    return true;
  }

  if (event.status === "cancelled") {
    store.stopTurn({
      ...context,
      reason: event.message ?? "Task stopped."
    });
    return true;
  }

  if (
    event.status === "completed"
    || event.status === "denied"
    || event.status === "blocked"
    || event.status === "failed"
  ) {
    const status = event.status;
    const summary = event.message ?? `Computer Use ${status}.`;
    store.recordComputerUseResult({
      ...context,
      toolCallId: context.toolCallId,
      status,
      summary,
      text: summary
    });
    return true;
  }

  return false;
}

function emitTurnReplayTaskEvent(window: BrowserWindow | null, event: TaskEvent): void {
  let conversationTerminal = false;
  try {
    conversationTerminal = recordConversationTaskEvent(event);
  } catch (error) {
    conversationSessionStorageError = error;
  }
  turnReplayStore.recordTaskEvent(readTurnReplayTaskEvent(event));
  emitTaskEvent(window, event);
  emitConversationHistoryChanged(window);
  if (conversationTerminal) {
    activeConversationTurn = null;
  }
}

function recordConversationRetryTerminalTaskEvent(
  event: TaskEvent
): void {
  const latestStatus = turnReplayStore.getReplay()?.timeline.at(-1)?.status;
  if (
    latestStatus === "completed"
    || latestStatus === "failed"
    || latestStatus === "denied"
    || latestStatus === "blocked"
    || latestStatus === "cancelled"
    || latestStatus === "needs_confirmation"
    || latestStatus === "needs_clarification"
  ) {
    return;
  }

  turnReplayStore.recordTaskEvent(readTurnReplayTaskEvent(event));
  persistRuntimeSnapshot(turnReplayStore.getReplay(), event);
}

function startTaskControlForComputerUse({
  command,
  forceApproval,
  route,
  toolIdentity
}: {
  command: string;
  forceApproval: boolean;
  route: ComputerUseCommandRoute;
  toolIdentity: AssistantComputerUseToolIdentity;
}): TaskControlSnapshot {
  const plan = createComputerUsePlanPreview({ command, route, forceApproval });
  return startComputerUseTaskControl({
    store: taskControlStore,
    identity: toolIdentity,
    plan,
    message: `Plan ready for ${plan.appName}: ${plan.target}.`
  });
}

function readTaskControlForTool(
  toolIdentity: AssistantComputerUseToolIdentity
): TaskControlSnapshot {
  const snapshot = taskControlStore.read();
  const executionId = createTaskControlExecutionId(toolIdentity);
  if (!snapshot || snapshot.executionId !== executionId) {
    throw new Error(`Task Control execution ${executionId} is not active.`);
  }

  return snapshot;
}

function emitTaskControlTurnReplayTaskEvent(
  window: BrowserWindow | null,
  event: TaskEvent,
  {
    executionId,
    sideEffectState,
    approval,
    failureStage
  }: {
    executionId: string;
    sideEffectState?: TaskControlSideEffectState;
    approval?: TaskControlApproval;
    failureStage?: TaskControlFailureStage;
  }
): TaskControlSnapshot {
  const snapshot = advanceComputerUseTaskControl({
    store: taskControlStore,
    executionId,
    event,
    sideEffectState,
    approval,
    failureStage
  });
  emitTurnReplayTaskEvent(window, decorateTaskEventWithTaskControl(event, snapshot));
  return snapshot;
}

function emitTaskControlEventForTool(
  window: BrowserWindow | null,
  event: TaskEvent,
  toolIdentity: AssistantComputerUseToolIdentity,
  sideEffectState?: TaskControlSideEffectState,
  approval?: TaskControlApproval,
  failureStage?: TaskControlFailureStage
): TaskControlSnapshot {
  return emitTaskControlTurnReplayTaskEvent(window, event, {
    executionId: createTaskControlExecutionId(toolIdentity),
    ...(sideEffectState ? { sideEffectState } : {}),
    ...(approval ? { approval } : {}),
    ...(failureStage ? { failureStage } : {})
  });
}

function createTaskControlApproval(
  approval: PendingApproval
): TaskControlApproval {
  return {
    gate: approval.gate,
    planId: approval.planId,
    ...(approval.approvedPlanPreview ? {
      finderPlanPreview: {
        ...approval.approvedPlanPreview,
        createFolders: [...approval.approvedPlanPreview.createFolders],
        moveFiles: approval.approvedPlanPreview.moveFiles.map((move) => ({ ...move })),
        ...(approval.approvedPlanPreview.copyFiles ? {
          copyFiles: approval.approvedPlanPreview.copyFiles.map((copy) => ({ ...copy }))
        } : {}),
        ...(approval.approvedPlanPreview.collisions ? {
          collisions: approval.approvedPlanPreview.collisions.map((collision) => ({ ...collision }))
        } : {})
      }
    } : {}),
    ...(approval.approvedChromeSubmitBinding ? {
      chromeSubmitBinding: {
        ...approval.approvedChromeSubmitBinding,
        fieldSelectors: [...approval.approvedChromeSubmitBinding.fieldSelectors]
      }
    } : {})
  };
}

function stopActiveConversationTurn(window: BrowserWindow | null, reason: string): void {
  const context = activeConversationTurn;
  if (context && conversationSessionStore) {
    try {
      conversationSessionStore.stopTurn({ ...context, reason });
      emitConversationHistoryChanged(window);
    } catch (error) {
      conversationSessionStorageError = error;
    }
  }
  activeConversationTurn = null;
}

function clearPendingComputerUseTask(): void {
  pendingFinderStopFinalizationTaskId = null;
  const nextState = createClearedPendingComputerUseTaskState({
    currentTaskId,
    pendingApproval
  });
  pendingApproval = nextState.pendingApproval;
  activeTaskController?.abort();
  activeTaskController = null;
  currentTaskId = nextState.currentTaskId;
}

function clearActiveComputerUseTask(): void {
  pendingFinderStopFinalizationTaskId = null;
  if (activeComputerUseToolIdentity) {
    chromeTurnHostGrantStore.clear(activeComputerUseToolIdentity);
  }
  const nextState = createClearedActiveComputerUseTaskState({
    currentTaskId,
    pendingApproval,
    activeToolIdentity: activeComputerUseToolIdentity,
    activeRoute: activeComputerUseRoute
  });
  pendingApproval = nextState.pendingApproval;
  activeComputerUseToolIdentity = nextState.activeToolIdentity;
  activeComputerUseRoute = nextState.activeRoute;
  activeTaskController?.abort();
  activeTaskController = null;
  currentTaskId = nextState.currentTaskId;
}

function startComputerUseTaskEpoch() {
  pendingFinderStopFinalizationTaskId = null;
  const nextState = createStartedComputerUseTaskState({
    currentTaskId,
    pendingApproval,
    activeToolIdentity: activeComputerUseToolIdentity,
    activeRoute: activeComputerUseRoute
  });
  currentTaskId = nextState.currentTaskId;
  pendingApproval = nextState.pendingApproval;
  activeTaskController?.abort();

  const controller = new AbortController();
  activeTaskController = controller;

  return { controller, taskId: nextState.taskId };
}

function finalizePendingFinderStop({
  report,
  route,
  taskId,
  toolIdentity,
  window
}: {
  report: FinderExecutionReport;
  route: Extract<ComputerUseCommandRoute, { kind: "finder" }>;
  taskId: number;
  toolIdentity: AssistantComputerUseToolIdentity;
  window: BrowserWindow | null;
}): boolean {
  if (
    pendingFinderStopFinalizationTaskId !== taskId
    || currentTaskId !== taskId
  ) {
    return false;
  }
  const taskControl = taskControlStore.read();
  const executionId = createTaskControlExecutionId(toolIdentity);
  if (
    !taskControl
    || taskControl.executionId !== executionId
    || taskControl.phase === "terminal"
  ) {
    pendingFinderStopFinalizationTaskId = null;
    return false;
  }

  pendingFinderStopFinalizationTaskId = null;
  const decision = createFinalizedFinderStopDecision({ report, route });
  try {
    completeComputerUseToolCall(toolIdentity, decision.toolResult);
  } catch {
    // The detailed Task Control result remains authoritative if the tool projection is unavailable.
  }
  emitTaskControlTurnReplayTaskEvent(window, decision.event, {
    executionId,
    ...(decision.sideEffectState === "occurred" ? { sideEffectState: "occurred" } : {})
  });
  return true;
}

function resolveHelperPath(): string {
  return resolveDesktopHelperPath({
    env: process.env,
    appPath: app.getAppPath(),
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath
  });
}

function createDesktopHelper(): DesktopHelperClient {
  return new DesktopHelperClient({
    helperPath: resolveHelperPath()
  });
}

function resolveCliShimPath(): string {
  return app.isPackaged
    ? path.join(path.resolve(app.getAppPath(), "../../../.."), "skfiy")
    : path.join(app.getAppPath(), "dist", "skfiy");
}

function readSelectedProviderReadiness(
  response: Awaited<ReturnType<typeof readAssistantAgentSettingsResponse>>
) {
  return response.providers.find((provider) => provider.selected)?.readiness ?? "unknown";
}

function readSelectedConversationProvider(): ConversationProviderIdentity {
  const mode = assistantAgentSettingsStore.get().mode;
  return {
    id: mode,
    label: mode === "claude-code" ? "Claude Code" : mode === "hermes" ? "Hermes" : "Codex"
  };
}

async function createAssistantAgentTaskTurn(
  input: string,
  {
    createTurnId,
    browserPageContext,
    provider,
    signal,
    sessionId,
    schedulePersonalization = true,
    isRetry = false
  }: {
    createTurnId?: () => string;
    browserPageContext?: BrowserPageContext;
    provider?: ConversationProviderIdentity;
    signal?: AbortSignal;
    sessionId?: string;
    schedulePersonalization?: boolean;
    isRetry?: boolean;
  } = {}
): Promise<AssistantAgentTurnResult> {
  const smokeTurn = createSmokeAssistantAgentTaskTurn(input, {
    createId: createTurnId,
    isRetry
  });
  if (smokeTurn) {
    return smokeTurn;
  }

  const attachedBrowserPageContext = isRetry ? undefined : browserPageContext;
  const personalMemory = personalMemoryStore.read();
  const personalSkillSettings = personalSkillSettingsStore.read();
  const recallableRecords = conversationSessionStore?.readRecallableRecords()
    ?? sessionMemoryStore.readAll();
  const currentSessionRecords = sessionId && conversationSessionStore
    ? conversationSessionStore.readRecallableRecords({ sessionId }).slice(-3)
    : [];
  const currentTurnIds = new Set(currentSessionRecords.map((record) => record.turnId));
  const recalledSessions = [
    ...currentSessionRecords,
    ...searchSessionMemory(recallableRecords, input, 3)
      .filter((record) => !currentTurnIds.has(record.turnId))
  ].slice(0, 3);

  try {
    const currentSettings = assistantAgentSettingsStore.get();
    const requestedMode = provider?.id;
    const providerMode: typeof currentSettings.mode | undefined = requestedMode === "codex"
      || requestedMode === "claude-code"
      || requestedMode === "hermes"
      ? requestedMode as typeof currentSettings.mode
      : undefined;
    const settings = providerMode ? { ...currentSettings, mode: providerMode } : currentSettings;
    const turn = await runAssistantAgentTurn(input, {
      settings,
      ...(attachedBrowserPageContext ? { browserPageContext: attachedBrowserPageContext } : {}),
      ...(createTurnId ? { createTurnId } : {}),
      personalMemory,
      personalSkillSettings,
      recalledSessions,
      signal
    });
    if (turn.status === "completed" && schedulePersonalization) {
      schedulePersonalMemoryPostTurnReview(
        input,
        turn,
        attachedBrowserPageContext ?? { state: "missing" }
      );
    }
    return turn;
  } catch (error) {
    if (error instanceof AssistantAgentTurnRuntimeError) {
      return error.turn;
    }

    throw error;
  }
}

function schedulePersonalMemoryPostTurnReview(
  userInput: string,
  turn: AssistantAgentTurnResult,
  browserPageContext: BrowserPageContext
): void {
  const settings = assistantAgentSettingsStore.get();
  void recordCompletedAssistantTurnForPersonalization({
    userInput,
    turn,
    browserPageContext,
    memoryStore: personalMemoryStore,
    memoryJournalStore: personalMemoryJournalStore,
    pendingMemoryStore: pendingPersonalMemoryStore,
    sessionMemoryStore,
    memoryWriteApprovalEnabled: personalMemoryWriteApprovalEnabled,
    postTurnLearningEnabled: personalMemorySettingsStore.read().postTurnLearningEnabled,
    runReviewTurn: (reviewPrompt, { personalMemory }) => runAssistantAgentTurn(reviewPrompt, {
      settings: {
        ...settings,
        timeoutMs: Math.min(settings.timeoutMs, PERSONAL_MEMORY_REVIEW_TIMEOUT_MS)
      },
      personalMemory
    })
  });
}

function emitAssistantToolPlanTaskEvent(
  window: BrowserWindow | null,
  turn: AssistantAgentTurnResult,
  command: string,
  route: ComputerUseCommandRoute,
  toolIdentity: AssistantComputerUseToolIdentity
): void {
  const event = createAssistantToolPlanRouteTaskEvent({ command, route, turn })
    ?? withRouteTaskEventMetadata({
      status: "waiting",
      message: "Computer Use plan is ready.",
      command
    }, route);

  emitTaskControlEventForTool(window, event, toolIdentity);
}

async function bindGhosttyPlannerCommand({
  command,
  forceApproval,
  route,
  toolIdentity,
  window
}: {
  command: string;
  forceApproval: boolean;
  route: Extract<ComputerUseCommandRoute, { kind: "ghostty" }>;
  toolIdentity: AssistantComputerUseToolIdentity;
  window: BrowserWindow | null;
}): Promise<string | null> {
  const plannerRuntime = decidePlannerProviderRuntime(plannerProviderSettingsStore.get());
  if (plannerRuntime.decision === "unavailable") {
    completeComputerUseToolCall(toolIdentity, createToolResult("failed", plannerRuntime.message));
    emitTaskControlEventForTool(window, createPlannerUnavailableTaskEvent({
      command,
      message: plannerRuntime.message,
      route,
      status: plannerRuntime.status
    }), toolIdentity);
    return null;
  }

  const { controller, taskId } = startComputerUseTaskEpoch();
  try {
    const plannedCommand = await resolvePlannerCommand({
      input: command,
      runtime: plannerRuntime,
      signal: controller.signal,
      createExternalPlanner: () => createExternalCuaTerminalPlannerFromEnv(process.env)
    });
    if (controller.signal.aborted || taskId !== currentTaskId) {
      return null;
    }

    const latestAppPolicy = decideAppPolicy(
      appPolicySettingsStore.get(),
      route.bundleId
    );
    const plan = createAppPolicyBoundComputerUsePlanPreview({
      appPolicy: latestAppPolicy.decision,
      command: plannedCommand.command,
      route,
      forceApproval
    });
    taskControlStore.bindPlan({
      executionId: createTaskControlExecutionId(toolIdentity),
      message: `Bound exact ${plan.appName} plan for ${plan.target}.`,
      plan
    });

    if (plannedCommand.providerLabel) {
      turnReplayStore.recordComputerUseEvent({
        type: "planner_resolved",
        providerLabel: plannedCommand.providerLabel,
        input: command,
        command: plannedCommand.command,
        rationale: plannedCommand.rationale
      });
      emitTaskControlEventForTool(window, createPlannerResolvedTaskEvent({
        command: plannedCommand.command,
        plannedCommand,
        providerLabel: plannedCommand.providerLabel,
        route
      }), toolIdentity);
    }

    return plannedCommand.command;
  } catch (error) {
    if (controller.signal.aborted || taskId !== currentTaskId) {
      return null;
    }

    const message = error instanceof Error ? error.message : "Computer Use Planner failed.";
    completeComputerUseToolCall(toolIdentity, createToolResult("failed", message));
    emitTaskControlEventForTool(window, createPlannerUnavailableTaskEvent({
      command,
      message,
      route,
      status: "failed"
    }), toolIdentity);
    return null;
  } finally {
    if (activeTaskController === controller) {
      activeTaskController = null;
    }
  }
}

function dispatchComputerUseTaskEvent({
  actionApproved,
  chromeSubmitApproved = false,
  command,
  finderPlanApproved,
  mode,
  route,
  taskEvent,
  toolIdentity,
  window
}: {
  actionApproved: boolean;
  chromeSubmitApproved?: boolean;
  command: string;
  finderPlanApproved: boolean;
  mode: ManualMode;
  route: ComputerUseCommandRoute;
  taskEvent: ComputerUseTaskEvent;
  toolIdentity: AssistantComputerUseToolIdentity;
  window: BrowserWindow | null;
}): boolean {
  const taskControl = readTaskControlForTool(toolIdentity);
  const dispatch = createComputerUseTaskEventDispatch({
    actionApproved,
    chromeSubmitApproved,
    command,
    event: taskEvent,
    finderPlanApproved,
    mode,
    route
  });
  let approvalContext: TaskControlApproval | undefined;

  if (dispatch.approvalRequest) {
    const approvalPlanId = dispatch.approvalRequest.gate === "action-plan"
      ? taskControl.plan.planId
      : createDerivedComputerUsePlanId(
        taskControl.plan.planId,
        dispatch.approvalRequest.gate === "finder-plan"
          ? dispatch.approvalRequest.approvedPlanPreview
          : dispatch.approvalRequest.approvedChromeSubmitBinding
      );
    const approval = requireComputerUseApproval({
      command: dispatch.approvalRequest.command,
      gate: dispatch.approvalRequest.gate,
      mode,
      planId: approvalPlanId,
      route,
      toolIdentity,
      reason: dispatch.approvalRequest.reason,
      actionApproved,
      chromeSubmitApproved,
      finderPlanApproved,
      approvedPlanPreview: dispatch.approvalRequest.approvedPlanPreview,
      approvedChromeSubmitBinding: dispatch.approvalRequest.approvedChromeSubmitBinding
    });
    approvalContext = createTaskControlApproval(approval);
  }

  const sideEffectState = readComputerUseTaskSideEffectState(
    taskEvent,
    taskControl.plan,
    {
      actionApproved,
      chromeSubmitApproved,
      finderPlanApproved,
      chromeSubmitConfirmationRequired: route.kind === "chrome"
        && requiresChromeSubmitConfirmation(command),
      ...(route.kind === "finder" ? {
        finderPlanConfirmationRequired: requiresFinderPlanConfirmation(command)
      } : {})
    }
  );
  const failureStage = readComputerUseTaskFailureStage(taskEvent);

  if (dispatch.toolResult) {
    completeComputerUseToolCall(toolIdentity, dispatch.toolResult);
    emitTaskControlEventForTool(
      window,
      dispatch.taskStatus,
      toolIdentity,
      sideEffectState,
      approvalContext,
      failureStage
    );
    return true;
  }

  emitTaskControlEventForTool(
    window,
    dispatch.taskStatus,
    toolIdentity,
    sideEffectState,
    approvalContext,
    failureStage
  );
  return false;
}

function requireComputerUseApproval({
  actionApproved,
  chromeSubmitApproved,
  command,
  finderPlanApproved,
  gate,
  mode,
  planId,
  route,
  toolIdentity,
  reason,
  approvedPlanPreview,
  approvedExecutionPlan,
  approvedChromeSubmitBinding,
  basePlan
}: {
  actionApproved: boolean;
  chromeSubmitApproved: boolean;
  command: string;
  finderPlanApproved: boolean;
  gate: ComputerUseApprovalGate;
  mode: ManualMode;
  planId: string;
  route: ComputerUseCommandRoute;
  toolIdentity: AssistantComputerUseToolIdentity;
  reason: string;
  approvedPlanPreview?: import("./orchestrator/finder-task.js").FinderPlanPreview;
  approvedExecutionPlan?: FinderExecutionPlanBinding;
  approvedChromeSubmitBinding?: import("./orchestrator/chrome-task.js").ChromeSubmitConfirmationBinding;
  basePlan?: ComputerUsePlanPreview;
}): PendingApproval {
  const taskControl = readTaskControlForTool(toolIdentity);
  if (taskControl.phase === "terminal" || taskControl.plan.risk.level === "blocked") {
    throw new Error("A terminal or blocked Computer Use plan cannot request approval.");
  }
  if (gate === "action-plan") {
    if (!taskControl.plan.approvalRequired || planId !== taskControl.plan.planId) {
      throw new Error("Computer Use action approval is not bound to the active plan.");
    }
  } else if (gate === "finder-plan") {
    if (
      route.kind !== "finder"
      || !approvedPlanPreview
      || planId !== createDerivedComputerUsePlanId(
        taskControl.plan.planId,
        approvedExecutionPlan ?? approvedPlanPreview
      )
    ) {
      throw new Error("Finder approval is not bound to the active Finder plan preview.");
    }
  } else if (
    route.kind !== "chrome"
    || !approvedChromeSubmitBinding
    || planId !== createDerivedComputerUsePlanId(
      taskControl.plan.planId,
      approvedChromeSubmitBinding
    )
  ) {
    throw new Error("Chrome submit approval is not bound to the active form submission.");
  }

  assistantComputerUseExecutor.requireApproval({
    ...toolIdentity,
    reason
  });
  pendingApproval = createPendingApproval({
    command,
    mode,
    identity: toolIdentity,
    route,
    gate,
    planId,
    actionApproved,
    chromeSubmitApproved,
    finderPlanApproved,
    ...(approvedPlanPreview ? { approvedPlanPreview } : {}),
    ...(approvedExecutionPlan ? { approvedExecutionPlan } : {}),
    ...(basePlan ? { basePlan } : {}),
    ...(approvedChromeSubmitBinding ? { approvedChromeSubmitBinding } : {})
  });
  activeComputerUseToolIdentity = toolIdentity;
  activeComputerUseRoute = route;
  return pendingApproval;
}

function completeComputerUseToolCall(
  identity: AssistantComputerUseToolIdentity,
  result: AssistantComputerUseToolResult
): void {
  chromeTurnHostGrantStore.clear(identity);
  assistantComputerUseExecutor.completeToolCall({
    ...identity,
    result
  });
  const state = { pendingApproval, activeToolIdentity: activeComputerUseToolIdentity };
  const nextState = completeComputerUseToolCallState(state, identity);
  pendingApproval = nextState.pendingApproval;
  activeComputerUseToolIdentity = nextState.activeToolIdentity;
  activeComputerUseRoute = readComputerUseRouteForToolCallState({
    pendingApproval,
    activeToolIdentity: activeComputerUseToolIdentity,
    activeRoute: activeComputerUseRoute
  });
}

function cancelActiveComputerUseToolCall(reason: string): void {
  const state = { pendingApproval, activeToolIdentity: activeComputerUseToolIdentity };
  const identity = readComputerUseToolCallIdentityToCancel(state);
  if (!identity) {
    return;
  }

  chromeTurnHostGrantStore.clear(identity);
  assistantComputerUseExecutor.cancelToolCall({
    turnId: identity.turnId,
    toolCallId: identity.toolCallId,
    reason
  });
  const nextState = cancelComputerUseToolCallState(state, identity);
  pendingApproval = nextState.pendingApproval;
  activeComputerUseToolIdentity = nextState.activeToolIdentity;
  activeComputerUseRoute = readComputerUseRouteForToolCallState({
    pendingApproval,
    activeToolIdentity: activeComputerUseToolIdentity,
    activeRoute: activeComputerUseRoute
  });
}

async function resumePendingApprovalTask(
  window: BrowserWindow | null,
  approval: PendingApproval
): Promise<void> {
  const taskControl = readTaskControlForTool(approval);
  const approvalMatchesPlan = approval.gate === "action-plan"
    ? approval.planId === taskControl.plan.planId
    : approval.gate === "finder-plan"
      ? approval.route.kind === "finder"
        && Boolean(approval.approvedPlanPreview)
        && approval.planId === createDerivedComputerUsePlanId(
          taskControl.plan.planId,
          approval.approvedExecutionPlan ?? approval.approvedPlanPreview
        )
      : approval.route.kind === "chrome"
        && Boolean(approval.approvedChromeSubmitBinding)
        && approval.planId === createDerivedComputerUsePlanId(
          taskControl.plan.planId,
          approval.approvedChromeSubmitBinding
        );
  if (!approvalMatchesPlan || taskControl.phase !== "approval") {
    throw new Error("Pending Computer Use approval no longer matches the active plan.");
  }
  const continuation = readApprovedPendingApprovalContinuation(approval);
  assistantComputerUseExecutor.resumeApproval({
    turnId: approval.turnId,
    toolCallId: approval.toolCallId,
    decision: "approved",
    reason: "User approved this Computer Use turn."
  });
  pendingApproval = null;

  await runClaimedTaskApprovalContinuation({
    announceClaimed: () => {
      emitTaskControlEventForTool(window, withRouteTaskEventMetadata({
        status: "executing",
        message: `Approval accepted. Rechecking ${taskControl.plan.appName} readiness before execution.`,
        command: approval.command
      }, approval.route), approval);

      if (conversationSessionStore && activeConversationTurn?.turnId === approval.turnId) {
        try {
          conversationSessionStore.recordApproval({
            ...activeConversationTurn,
            toolCallId: approval.toolCallId,
            decision: "approved",
            text: "Computer Use approved.",
            reason: "User approved this Computer Use turn."
          });
          emitConversationHistoryChanged(window);
        } catch (error) {
          conversationSessionStorageError = error;
        }
      }
    },
    continueTask: () => continueComputerUseTask({
      window,
      command: approval.command,
      mode: approval.mode,
      actionApproved: continuation.actionApproved,
      chromeSubmitApproved: continuation.chromeSubmitApproved,
      finderPlanApproved: continuation.finderPlanApproved,
      approvedPlanPreview: approval.approvedPlanPreview,
      approvedExecutionPlan: approval.approvedExecutionPlan,
      route: approval.route,
      toolIdentity: {
        turnId: approval.turnId,
        toolCallId: approval.toolCallId
      }
    }),
    finishFailure: (error) => finishClaimedApprovalFailure({ approval, error, window })
  });
}

async function selectPendingFinderCollisionPolicy(
  window: BrowserWindow | null,
  request: {
    executionId: string;
    planId: string;
    policy: "skip" | "rename" | "replace";
  }
): Promise<void> {
  const expectedApproval = pendingApproval;
  const expectedTaskControl = taskControlStore.read();
  if (
    !expectedApproval
    || !expectedTaskControl
    || expectedApproval.route.kind !== "finder"
    || expectedApproval.gate !== "finder-plan"
    || expectedTaskControl.phase !== "approval"
    || expectedTaskControl.executionId !== request.executionId
    || expectedApproval.planId !== request.planId
    || expectedTaskControl.approval?.planId !== request.planId
    || (expectedApproval.approvedPlanPreview?.collisionCount ?? 0) < 1
  ) {
    throw new Error("Finder collision policy no longer matches the displayed plan.");
  }

  const readiness = await readComputerUseExecutionReadiness({
    collisionPolicy: request.policy,
    command: expectedApproval.command,
    route: expectedApproval.route
  });
  if (
    readiness.kind === "blocked"
    || !readiness.finderPlanPreview
    || !readiness.finderExecutionPlan
    || readiness.finderPlanPreview.collisionPolicy !== request.policy
    || (readiness.finderPlanPreview.collisionCount ?? 0) < 1
    || !expectedApproval.approvedExecutionPlan
    || !areFinderExecutionPlanIntentsEquivalent(
      expectedApproval.approvedExecutionPlan,
      readiness.finderExecutionPlan
    )
  ) {
    throw new Error("Finder collision policy could not be prepared safely. Review readiness and retry.");
  }

  const currentApproval = pendingApproval;
  const currentTaskControl = taskControlStore.read();
  if (
    currentApproval !== expectedApproval
    || !currentTaskControl
    || currentTaskControl.phase !== "approval"
    || currentTaskControl.executionId !== request.executionId
    || currentTaskControl.approval?.planId !== request.planId
  ) {
    throw new Error("Finder collision policy became stale while it was being prepared.");
  }

  const basePlan = expectedApproval.basePlan ?? currentTaskControl.plan;
  const nextBasePlan = createFinderCollisionPolicyBasePlan(
    basePlan,
    readiness.finderPlanPreview
  );
  const nextPlanId = createDerivedComputerUsePlanId(
    nextBasePlan.planId,
    readiness.finderExecutionPlan
  );
  const nextApproval = createPendingApproval({
    command: expectedApproval.command,
    mode: expectedApproval.mode,
    identity: expectedApproval,
    route: expectedApproval.route,
    gate: "finder-plan",
    planId: nextPlanId,
    actionApproved: expectedApproval.actionApproved,
    finderPlanApproved: false,
    approvedPlanPreview: readiness.finderPlanPreview,
    approvedExecutionPlan: readiness.finderExecutionPlan,
    basePlan
  });
  const approvalContext = createTaskControlApproval(nextApproval);
  const snapshot = taskControlStore.replaceApproval({
    executionId: request.executionId,
    currentApprovalPlanId: request.planId,
    message: `Finder ${request.policy} collision plan is ready for approval.`,
    plan: nextBasePlan,
    approval: approvalContext
  });
  pendingApproval = nextApproval;

  turnReplayStore.recordComputerUseEvent({
    type: "plan_preview",
    preview: readiness.finderPlanPreview
  });

  const event = {
    ...createComputerUsePlanApprovalRequiredTaskEvent({
      command: nextApproval.command,
      reason: `Finder ${request.policy} collision policy needs approval for the newly bound plan.`,
      route: nextApproval.route
    }),
    finderPlanPreview: readiness.finderPlanPreview
  };
  emitTurnReplayTaskEvent(window, decorateTaskEventWithTaskControl(event, snapshot));
}

function finishClaimedApprovalFailure({
  approval,
  error: _error,
  window
}: {
  approval: PendingApproval;
  error: unknown;
  window: BrowserWindow | null;
}): void {
  const executionId = createTaskControlExecutionId(approval);
  const taskControl = taskControlStore.read();
  if (
    !taskControl
    || taskControl.executionId !== executionId
    || taskControl.phase === "terminal"
  ) {
    return;
  }

  const message = "Approved Computer Use continuation failed before it could complete. Review readiness and replay, then revise the plan.";
  try {
    completeComputerUseToolCall(approval, createToolResult("failed", message));
  } catch {
    // Task Control remains the authoritative terminal state if the legacy tool projection already settled.
  }
  clearActiveComputerUseTask();
  emitTaskControlTurnReplayTaskEvent(window, createComputerUseFailureTaskEvent({
    command: approval.command,
    message,
    route: approval.route
  }), { executionId, failureStage: "preflight" });
}

async function readComputerUseExecutionReadiness({
  approvedExecutionPlan,
  approvedPlanPreview,
  collisionPolicy,
  command,
  route
}: {
  approvedExecutionPlan?: FinderExecutionPlanBinding;
  approvedPlanPreview?: FinderPlanPreview;
  collisionPolicy?: FinderCollisionPolicy;
  command: string;
  route: ComputerUseCommandRoute;
}): Promise<ComputerUseExecutionReadinessPreflightDecision> {
  if (route.kind === "tmux_supervision") {
    let probe;
    try {
      probe = await createTmuxSupervisionClient().probeSession(route.sessionName);
    } catch {
      probe = {
        state: "unknown" as const,
        sessionName: route.sessionName,
        reason: "tmux readiness probe failed unexpectedly. Check tmux readiness, then retry.",
        mutatesSession: false as const
      };
    }
    return createTmuxSupervisionExecutionReadinessPreflightDecision({
      command,
      probe,
      route
    });
  }

  const helper = createDesktopHelper();
  const [permissions, desktopSession] = await Promise.all([
    readPermissionsForRenderer({ helper }),
    readDesktopSessionDiagnosticsForRenderer({ helper })
  ]);
  const desktopReadiness = createComputerUseExecutionReadinessPreflightDecision({
    command,
    desktopSession,
    permissions,
    route
  });
  if (desktopReadiness.kind === "blocked" || route.kind !== "finder") {
    return desktopReadiness;
  }

  let preparation: Awaited<ReturnType<typeof prepareFinderExecutionReadiness>>;
  try {
    const automationStatus = await helper.getFinderAutomationStatus();
    preparation = await prepareFinderExecutionReadiness({
      automationStatus,
      ...((collisionPolicy ?? approvedExecutionPlan?.collisionPolicy)
        ? { collisionPolicy: collisionPolicy ?? approvedExecutionPlan!.collisionPolicy }
        : {}),
      command,
      getFinderSelection: () => helper.getFinderSelection(),
      io: {
        checkAccess: (candidatePath, mode) => fs.promises.access(candidatePath, mode),
        readDirectoryEntries: (rootPath) => fs.promises.readdir(rootPath, { withFileTypes: true }),
        statPath: (candidatePath) => fs.promises.lstat(candidatePath)
      }
    });
  } catch {
    preparation = {
      kind: "blocked",
      blocker: {
        code: "finder_automation_unproven",
        reason: "Finder readiness could not be inspected with the no-prompt helper probe.",
        nextAction: "Open readiness details and retry the read-only Finder test."
      }
    };
  }

  return createFinderExecutionReadinessPreflightDecision({
    approvedExecutionPlan,
    approvedPlanPreview,
    command,
    preparation,
    route
  });
}

async function continueComputerUseTask({
  window,
  command,
  mode,
  actionApproved,
  chromeSubmitApproved,
  finderPlanApproved,
  approvedPlanPreview,
  approvedExecutionPlan,
  approvalReason,
  route,
  toolIdentity
}: {
  window: BrowserWindow | null;
  command: string;
  mode: ManualMode;
  actionApproved: boolean;
  chromeSubmitApproved: boolean;
  finderPlanApproved: boolean;
  approvedPlanPreview?: import("./orchestrator/finder-task.js").FinderPlanPreview;
  approvedExecutionPlan?: FinderExecutionPlanBinding;
  approvalReason?: string;
  route: ComputerUseCommandRoute;
  toolIdentity: AssistantComputerUseToolIdentity;
}): Promise<void> {
  activeComputerUseToolIdentity = toolIdentity;
  activeComputerUseRoute = route;
  let taskControl = readTaskControlForTool(toolIdentity);
  taskRecoveryRegistry.bindExecutionContext({
    executionId: taskControl.executionId,
    command,
    mode,
    route,
    ...(approvedExecutionPlan ? { finderExecutionPlan: approvedExecutionPlan } : {})
  });
  const conversationStore = conversationSessionStore;
  const markConversationDispatching = () => {
    if (conversationStore && activeConversationTurn?.turnId === toolIdentity.turnId) {
      conversationStore.markComputerUseDispatching(activeConversationTurn);
      emitConversationHistoryChanged(window);
    }
  };

  if (
    route.kind === "desktop"
    && plannerProviderSettingsStore.get().mode !== "codex-vision"
  ) {
    const reason = "Generic desktop Computer Use requires the Codex vision planner. Select codex-vision in Computer Use Planner settings, then retry.";
    clearPendingComputerUseTask();
    completeComputerUseToolCall(toolIdentity, createToolResult("blocked", reason));
    emitTaskControlEventForTool(window, createComputerUsePlanBlockedTaskEvent({
      command,
      reason,
      route
    }), toolIdentity);
    return;
  }

  let appPolicyPreflight = route.kind === "tmux_supervision"
    ? { kind: "continue" as const }
    : createAppPolicyPreflightDecision({
      appPolicy: decideAppPolicy(appPolicySettingsStore.get(), route.bundleId),
      approved: actionApproved,
      command,
      mode,
      route
    });

  if (appPolicyPreflight.kind === "blocked") {
    clearPendingComputerUseTask();
    completeComputerUseToolCall(toolIdentity, appPolicyPreflight.toolResult);
    emitTaskControlEventForTool(window, appPolicyPreflight.taskEvent, toolIdentity);
    return;
  }

  if (taskControl.plan.risk.level === "blocked") {
    clearPendingComputerUseTask();
    const event = createComputerUsePlanBlockedTaskEvent({
      command,
      reason: taskControl.plan.risk.reason,
      route
    });
    completeComputerUseToolCall(toolIdentity, createToolResult("blocked", taskControl.plan.risk.reason));
    emitTaskControlEventForTool(window, event, toolIdentity);
    return;
  }

  if (route.kind === "chrome") {
    const { controller, taskId } = startComputerUseTaskEpoch();
    let hostPolicyInspection: Awaited<ReturnType<typeof inspectChromeTaskHostPolicy>>;
    try {
      hostPolicyInspection = await inspectChromeTaskHostPolicy({
        command,
        route,
        homeDir: os.homedir()
      });
    } finally {
      if (activeTaskController === controller) {
        activeTaskController = null;
      }
    }
    if (controller.signal.aborted || taskId !== currentTaskId) {
      return;
    }
    if (hostPolicyInspection.status === "blocked" || hostPolicyInspection.status === "failed") {
      const chromeHostPolicyPreflight = createChromeHostPolicyPreflightDecision({
        command,
        result: hostPolicyInspection,
        route
      });
      if (chromeHostPolicyPreflight.kind === "blocked" || chromeHostPolicyPreflight.kind === "failed") {
        clearPendingComputerUseTask();
        completeComputerUseToolCall(toolIdentity, chromeHostPolicyPreflight.toolResult);
        emitTaskControlEventForTool(window, chromeHostPolicyPreflight.taskEvent, toolIdentity);
        return;
      }
    }
  }

  appPolicyPreflight = route.kind === "tmux_supervision"
    ? { kind: "continue" as const }
    : createAppPolicyPreflightDecision({
      appPolicy: decideAppPolicy(appPolicySettingsStore.get(), route.bundleId),
      approved: actionApproved,
      command,
      mode,
      route
    });
  if (appPolicyPreflight.kind === "blocked") {
    clearPendingComputerUseTask();
    completeComputerUseToolCall(toolIdentity, appPolicyPreflight.toolResult);
    emitTaskControlEventForTool(window, appPolicyPreflight.taskEvent, toolIdentity);
    return;
  }

  const { controller: readinessController, taskId: readinessTaskId } = startComputerUseTaskEpoch();
  let executionReadiness: ComputerUseExecutionReadinessPreflightDecision;
  try {
    executionReadiness = await readComputerUseExecutionReadiness({
      approvedExecutionPlan,
      approvedPlanPreview,
      command,
      route
    });
  } finally {
    if (activeTaskController === readinessController) {
      activeTaskController = null;
    }
  }
  if (readinessController.signal.aborted || readinessTaskId !== currentTaskId) {
    return;
  }
  if (executionReadiness.kind === "blocked") {
    clearPendingComputerUseTask();
    completeComputerUseToolCall(toolIdentity, executionReadiness.toolResult);
    emitTaskControlEventForTool(window, executionReadiness.taskEvent, toolIdentity);
    return;
  }
  const preparedFinderPlanPreview = route.kind === "finder"
    ? executionReadiness.finderPlanPreview
    : undefined;
  const preparedFinderExecutionPlan = route.kind === "finder"
    ? executionReadiness.finderExecutionPlan
    : undefined;
  if (preparedFinderExecutionPlan) {
    taskRecoveryRegistry.bindExecutionContext({
      executionId: taskControl.executionId,
      command,
      mode,
      route,
      finderExecutionPlan: preparedFinderExecutionPlan
    });
  }
  if (route.kind === "finder" && (!preparedFinderPlanPreview || !preparedFinderExecutionPlan)) {
    const reason = "Finder readiness did not produce an exact plan preview. Open readiness details and retry.";
    clearPendingComputerUseTask();
    completeComputerUseToolCall(toolIdentity, createToolResult("blocked", reason));
    emitTaskControlEventForTool(window, createComputerUsePlanBlockedTaskEvent({
      command,
      reason,
      route
    }), toolIdentity);
    return;
  }

  if (
    !actionApproved
    && appPolicyPreflight.kind === "approval_required"
    && !taskControl.plan.approvalRequired
  ) {
    const reboundPlan = createAppPolicyBoundComputerUsePlanPreview({
      appPolicy: "ask",
      command,
      route
    });
    taskControl = taskControlStore.bindPlan({
      executionId: taskControl.executionId,
      message: `Updated ${reboundPlan.appName} plan for the latest app policy.`,
      plan: reboundPlan
    });
  }

  if (
    !actionApproved
    && (
      taskControl.plan.approvalRequired
      || appPolicyPreflight.kind === "approval_required"
    )
  ) {
    const baseEvent = appPolicyPreflight.kind === "approval_required"
      ? appPolicyPreflight.taskEvent
      : createComputerUsePlanApprovalRequiredTaskEvent({
        command,
        reason: approvalReason ?? taskControl.plan.risk.reason,
        route
      });
    const event = preparedFinderPlanPreview
      ? { ...baseEvent, finderPlanPreview: preparedFinderPlanPreview }
      : baseEvent;
    const reason = appPolicyPreflight.kind === "approval_required"
      ? appPolicyPreflight.approvalRequest.reason
      : approvalReason ?? taskControl.plan.risk.reason;
    const approvalGate = preparedFinderPlanPreview ? "finder-plan" : "action-plan";
    const approvalPlanId = preparedFinderPlanPreview
      ? createDerivedComputerUsePlanId(
        taskControl.plan.planId,
        preparedFinderExecutionPlan ?? preparedFinderPlanPreview
      )
      : taskControl.plan.planId;
    clearPendingComputerUseTask();
    const approval = requireComputerUseApproval({
      actionApproved,
      chromeSubmitApproved,
      command,
      finderPlanApproved,
      gate: approvalGate,
      mode,
      planId: approvalPlanId,
      route,
      toolIdentity,
      reason,
      ...(preparedFinderPlanPreview ? { approvedPlanPreview: preparedFinderPlanPreview } : {}),
      ...(preparedFinderExecutionPlan ? { approvedExecutionPlan: preparedFinderExecutionPlan } : {}),
      ...(preparedFinderPlanPreview ? { basePlan: taskControl.plan } : {})
    });
    emitTaskControlEventForTool(
      window,
      event,
      toolIdentity,
      undefined,
      createTaskControlApproval(approval)
    );
    return;
  }

  const effectiveFinderPlanApproved = route.kind === "finder"
    && actionApproved
    && preparedFinderPlanPreview
    ? true
    : finderPlanApproved;

  const preMutationSideEffectState = route.kind === "finder"
    && preparedFinderExecutionPlan
    && readFinderExecutionPlanPreMutationSideEffectState(preparedFinderExecutionPlan) === "possible"
    ? "possible"
    : taskControl.sideEffectState;
  emitTaskControlEventForTool(window, withRouteTaskEventMetadata({
    status: "executing",
    message: `Executing ${taskControl.plan.appName} plan for ${taskControl.plan.target}.`,
    command
  }, route), toolIdentity, preMutationSideEffectState);

  if (route.kind === "tmux_supervision") {
    markConversationDispatching();
    await runTmuxSupervisionCommandTask(window, {
      command,
      mode,
      actionApproved,
      route,
      toolIdentity
    });
    return;
  }

  if (actionApproved && route.kind === "chrome") {
    const { controller: hostPolicyController, taskId: hostPolicyTaskId } = startComputerUseTaskEpoch();
    let hostPolicyApproval: Awaited<ReturnType<typeof applyApprovedChromeTaskHostPolicy>>;
    try {
      hostPolicyApproval = await applyApprovedChromeTaskHostPolicy({
        command,
        route,
        homeDir: os.homedir(),
        toolIdentity,
        turnGrantStore: chromeTurnHostGrantStore
      });
    } finally {
      if (activeTaskController === hostPolicyController) {
        activeTaskController = null;
      }
    }
    if (hostPolicyController.signal.aborted || hostPolicyTaskId !== currentTaskId) {
      chromeTurnHostGrantStore.clear(toolIdentity);
      return;
    }
    const chromeHostPolicyPreflight = createChromeHostPolicyPreflightDecision({
      command,
      result: hostPolicyApproval,
      route
    });

    if (chromeHostPolicyPreflight.kind === "blocked" || chromeHostPolicyPreflight.kind === "failed") {
      clearPendingComputerUseTask();
      completeComputerUseToolCall(toolIdentity, chromeHostPolicyPreflight.toolResult);
      emitTaskControlEventForTool(
        window,
        chromeHostPolicyPreflight.taskEvent,
        toolIdentity,
        undefined,
        undefined,
        "preflight"
      );
      return;
    }

    if (chromeHostPolicyPreflight.kind === "allowed_current_turn") {
      emitTaskControlEventForTool(window, chromeHostPolicyPreflight.taskEvent, toolIdentity);
    }
  }

  markConversationDispatching();
  const { controller, taskId } = startComputerUseTaskEpoch();
  let latestFinderExecutionReport = route.kind === "finder" && preparedFinderExecutionPlan
    ? createFinderExecutionLedger(preparedFinderExecutionPlan).read()
    : undefined;

  try {
    if (route.kind === "desktop") {
      const agentSettings = assistantAgentSettingsStore.get();
      const planner = await createCodexComputerUsePlanner({
        codexBinary: agentSettings.codexBinary,
        timeoutMs: Math.min(agentSettings.timeoutMs, 45_000)
      });
      const result = await runComputerUseAgentLoop({
        goal: command,
        route,
        client: createDesktopHelper(),
        planner,
        createScreenshotPath: (step) => createScreenshotPath(`desktop-agent-${step}`),
        removeScreenshot: (screenshotPath) => fs.promises.rm(screenshotPath, { force: true }),
        signal: controller.signal,
        onProgress: (progress) => {
          if (controller.signal.aborted || taskId !== currentTaskId) {
            return;
          }
          emitTaskControlEventForTool(window, withRouteTaskEventMetadata({
            status: progress.status,
            message: progress.message,
            command
          }, route), toolIdentity, progress.sideEffectState);
        }
      }).finally(() => planner.dispose().catch(() => undefined));
      if (controller.signal.aborted || taskId !== currentTaskId) {
        return;
      }
      const summary = result.status === "completed"
        ? `${result.summary} Verified with ${result.observationCount} fresh observations and ${result.actionCount} actions.`
        : result.summary;
      completeComputerUseToolCall(toolIdentity, createToolResult(result.status, summary));
      emitTaskControlEventForTool(window, withRouteTaskEventMetadata({
        status: result.status,
        message: summary,
        command
      }, route), toolIdentity, result.sideEffectState);
      return;
    }

    if (route.kind === "finder") {
      const helper = createDesktopHelper();
      const desktopClient = createFinderDesktopClient(helper);
      const fileClient = createFinderFileClient(helper);

      for await (const taskEvent of runFinderOrganizationTask(command, {
        approved: actionApproved,
        planApproved: effectiveFinderPlanApproved,
        approvedPlanPreview: preparedFinderPlanPreview,
        executionPlan: preparedFinderExecutionPlan,
        desktopClient,
        fileClient,
        createScreenshotPath: () => createScreenshotPath("finder-before"),
        signal: controller.signal,
        onExecutionReport: (report) => {
          latestFinderExecutionReport = report;
        }
      })) {
        if (taskId !== currentTaskId) {
          return;
        }
        if (controller.signal.aborted) {
          if (
            taskEvent.type === "cancelled"
            && pendingFinderStopFinalizationTaskId === taskId
          ) {
            turnReplayStore.recordComputerUseEvent(taskEvent);
            if (finalizePendingFinderStop({
              report: taskEvent.finderExecutionReport,
              route,
              taskId,
              toolIdentity,
              window
            })) {
              return;
            }
          }
          continue;
        }

        turnReplayStore.recordComputerUseEvent(taskEvent);
        const terminal = dispatchComputerUseTaskEvent({
          actionApproved,
          chromeSubmitApproved,
          command,
          finderPlanApproved: effectiveFinderPlanApproved,
          mode,
          route,
          taskEvent,
          toolIdentity,
          window
        });
        if (terminal) {
          return;
        }
      }
      if (
        controller.signal.aborted
        && latestFinderExecutionReport
      ) {
        finalizePendingFinderStop({
          report: latestFinderExecutionReport,
          route,
          taskId,
          toolIdentity,
          window
        });
      }
      return;
    }

    if (route.kind === "chrome") {
      const chromeClient = chromeCdpEndpoint
        ? createChromeCdpClient({ endpoint: chromeCdpEndpoint })
        : undefined;
      const helper = createDesktopHelper();
      const desktopClient = createChromeDesktopClient(helper);

      for await (const taskEvent of runChromePageTask(command, chromeClient, {
        approved: actionApproved,
        submitApproved: chromeSubmitApproved,
        desktopClient,
        createScreenshotPath: () => createScreenshotPath("chrome-fallback")
      })) {
        if (controller.signal.aborted || taskId !== currentTaskId) {
          return;
        }

        turnReplayStore.recordComputerUseEvent(taskEvent);
        const terminal = dispatchComputerUseTaskEvent({
          actionApproved,
          chromeSubmitApproved,
          command,
          finderPlanApproved,
          mode,
          route,
          taskEvent,
          toolIdentity,
          window
        });
        if (terminal) {
          return;
        }
      }
      return;
    }

    const helper = createDesktopHelper();
    const desktopClient = createGhosttyDesktopClient(helper);

    for await (const taskEvent of runGhosttyCommandTask(desktopClient, command, {
      approved: actionApproved,
      createScreenshotPath: (stage) => createScreenshotPath(`ghostty-${stage}`),
      signal: controller.signal
    })) {
      if (controller.signal.aborted || taskId !== currentTaskId) {
        return;
      }

      turnReplayStore.recordComputerUseEvent(taskEvent);
      const terminal = dispatchComputerUseTaskEvent({
        actionApproved,
        command,
        finderPlanApproved,
        mode,
        route,
        taskEvent,
        toolIdentity,
        window
      });
      if (terminal) {
        return;
      }
    }
  } catch (error) {
    if (controller.signal.aborted || taskId !== currentTaskId) {
      if (
        route.kind === "finder"
        && taskId === currentTaskId
        && latestFinderExecutionReport
      ) {
        finalizePendingFinderStop({
          report: latestFinderExecutionReport,
          route,
          taskId,
          toolIdentity,
          window
        });
      }
      return;
    }

    const message = error instanceof Error ? error.message : "Task failed.";
    completeComputerUseToolCall(toolIdentity, createToolResult("failed", message));
    emitTaskControlEventForTool(window, createComputerUseFailureTaskEvent({
      command,
      message,
      route
    }), toolIdentity);
  } finally {
    if (activeTaskController === controller) {
      activeTaskController = null;
    }
  }
}

async function runTmuxSupervisionCommandTask(
  window: BrowserWindow | null,
  {
    command,
    mode,
    actionApproved,
    route,
    toolIdentity
  }: {
    command: string;
    mode: ManualMode;
    actionApproved: boolean;
    route: Extract<ComputerUseCommandRoute, { kind: "tmux_supervision" }>;
    toolIdentity: AssistantComputerUseToolIdentity;
  }
): Promise<void> {
  const { controller, taskId } = startComputerUseTaskEpoch();

  try {
    for await (const taskEvent of runTmuxSupervisionTask(
      route.sessionName,
      createTmuxSupervisionClient(),
      { approved: actionApproved }
    )) {
      if (controller.signal.aborted || taskId !== currentTaskId) {
        return;
      }

      const replayEvent = createTmuxSupervisionReplayEvent(taskEvent);
      if (replayEvent) {
        turnReplayStore.recordComputerUseEvent(replayEvent);
      }
      const terminal = dispatchComputerUseTaskEvent({
        actionApproved,
        command,
        finderPlanApproved: false,
        mode,
        route,
        taskEvent,
        toolIdentity,
        window
      });
      if (terminal) {
        return;
      }
    }
  } catch (error) {
    if (controller.signal.aborted || taskId !== currentTaskId) {
      return;
    }

    const message = error instanceof Error ? error.message : "tmux supervision failed.";
    completeComputerUseToolCall(toolIdentity, createToolResult("failed", message));
    emitTaskControlEventForTool(window, createComputerUseFailureTaskEvent({
      command,
      message,
      route
    }), toolIdentity);
  } finally {
    if (activeTaskController === controller) {
      activeTaskController = null;
    }
  }
}

async function runCommandTask(
  window: BrowserWindow | null,
  command: string,
  mode: ManualMode,
  actionApproved: boolean
) {
  if (activeConversationTurn || conversationRetryInProgress) {
    emitTaskEvent(window, createRejectedRunCommandTaskEvent(
      "Finish or stop the current conversation turn before starting another."
    ));
    return;
  }

  if (taskControlStore.read()?.phase === "terminal") {
    taskControlStore.clear();
  }

  const conversationStore = requireConversationSessionStore();
  const conversationProvider = readSelectedConversationProvider();
  const conversationTurn = conversationStore.beginTurn({
    userInput: command,
    provider: conversationProvider
  });
  activeConversationTurn = {
    sessionId: conversationTurn.sessionId,
    turnId: conversationTurn.turnId
  };
  emitConversationHistoryChanged(window, conversationTurn.snapshot);

  const browserPageContext = browserContextTurnController.consumeForTurn();
  emitBrowserContextSourceChanged(window);

  turnReplayStore.startTurn();

  const providerController = new AbortController();
  activeAssistantTurnController = providerController;
  let assistantTurn: AssistantAgentTurnResult;
  try {
    assistantTurn = await createAssistantAgentTaskTurn(command, {
      createTurnId: () => conversationTurn.turnId,
      browserPageContext,
      provider: conversationProvider,
      signal: providerController.signal,
      sessionId: conversationTurn.sessionId
    });
  } catch {
    const message = `${conversationProvider.label} failed to complete this reply. Check Background Agent readiness and retry.`;
    conversationStore.failProviderTurn({
      ...conversationTurn,
      text: message
    });
    activeConversationTurn = null;
    emitConversationHistoryChanged(window);
    emitTaskEvent(window, createRejectedRunCommandTaskEvent(message));
    return;
  } finally {
    if (activeAssistantTurnController === providerController) {
      activeAssistantTurnController = null;
    }
  }

  if (
    providerController.signal.aborted
    || activeConversationTurn?.turnId !== conversationTurn.turnId
  ) {
    return;
  }

  if (assistantTurn.status === "completed") {
    conversationStore.recordProviderSuccess({
      ...conversationTurn,
      text: assistantTurn.message,
      provider: {
        id: conversationProvider.id,
        label: assistantTurn.providerLabel
      }
    });
  } else if (assistantTurn.status === "cancelled") {
    conversationStore.stopTurn({
      ...conversationTurn,
      reason: `${assistantTurn.providerLabel} turn stopped.`
    });
    activeConversationTurn = null;
    emitConversationHistoryChanged(window);
    return;
  } else {
    conversationStore.failProviderTurn({
      ...conversationTurn,
      text: createAssistantAgentTaskMessage(assistantTurn)
    });
  }
  emitConversationHistoryChanged(window);

  const route = assistantTurn.route;
  const routeDecision = createRunCommandRouteDecision({
    approved: actionApproved,
    assistantTurnStatus: assistantTurn.status,
    route
  });

  if (routeDecision.kind === "chat") {
    clearPendingComputerUseTask();
    emitTurnReplayTaskEvent(window, createAssistantChatRouteTaskEvent({
      status: assistantTurn.status,
      message: createAssistantAgentTaskMessage(assistantTurn)
    }));
    activeConversationTurn = null;
    return;
  }

  if (routeDecision.kind === "assistant_failed") {
    clearPendingComputerUseTask();
    emitTurnReplayTaskEvent(window, createAssistantTurnFailedRouteTaskEvent({
      command,
      message: createAssistantAgentTaskMessage(assistantTurn),
      route: routeDecision.route
    }));
    activeConversationTurn = null;
    return;
  }

  if (routeDecision.kind === "needs_clarification") {
    clearPendingComputerUseTask();
    emitTurnReplayTaskEvent(window, createNeedsClarificationRouteTaskEvent(routeDecision.route));
    activeConversationTurn = null;
    return;
  }

  if (routeDecision.kind === "terminal_route_state") {
    clearPendingComputerUseTask();
    emitTurnReplayTaskEvent(window, createTerminalRouteTaskEvent({
      command,
      route: routeDecision.route
    }));
    activeConversationTurn = null;
    return;
  }

  const initialExecutionRoute = routeDecision.executionRoute;
  const desktopTarget = initialExecutionRoute.kind === "desktop"
    ? await resolveComputerUseDesktopTarget(
      assistantTurn.toolCalls[0]?.input.command ?? command,
      createDesktopHelper(),
      { excludedProcessIds: [process.pid] }
    )
    : undefined;
  if (desktopTarget?.kind === "blocked") {
    clearPendingComputerUseTask();
    emitTurnReplayTaskEvent(window, createNeedsClarificationRouteTaskEvent({
      kind: "needs_clarification",
      reason: desktopTarget.reason
    }));
    activeConversationTurn = null;
    return;
  }
  const executionRoute = desktopTarget?.kind === "resolved"
    ? desktopTarget.route
    : initialExecutionRoute;
  const computerUsePlan = createAssistantComputerUseToolPlan(assistantTurn, executionRoute);
  const plannedCommand = computerUsePlan.planInput.command;
  const toolIdentity = computerUsePlan.identity;
  conversationStore.recordComputerUseRequest({
    ...conversationTurn,
    toolCallId: toolIdentity.toolCallId,
    command: plannedCommand,
    route: computerUsePlan.planInput.route.kind,
    text: assistantTurn.message
  });
  activeConversationTurn = {
    ...conversationTurn,
    toolCallId: toolIdentity.toolCallId
  };
  emitConversationHistoryChanged(window);
  activeComputerUseToolIdentity = toolIdentity;
  activeComputerUseRoute = executionRoute;
  assistantComputerUseExecutor.planToolCall(computerUsePlan.planInput);
  const appPolicyRequiresApproval = executionRoute.kind !== "tmux_supervision"
    && decideAppPolicy(appPolicySettingsStore.get(), executionRoute.bundleId).decision === "ask";
  const forceApproval = !actionApproved && (
    routeDecision.kind === "needs_confirmation" || appPolicyRequiresApproval
  );
  startTaskControlForComputerUse({
    command: plannedCommand,
    forceApproval,
    route: executionRoute,
    toolIdentity
  });

  emitAssistantToolPlanTaskEvent(
    window,
    assistantTurn,
    plannedCommand,
    executionRoute,
    toolIdentity
  );

  const boundCommand = executionRoute.kind === "ghostty"
    ? await bindGhosttyPlannerCommand({
      command: plannedCommand,
      forceApproval,
      route: executionRoute,
      toolIdentity,
      window
    })
    : plannedCommand;
  if (!boundCommand) {
    return;
  }

  if (actionApproved) {
    assistantComputerUseExecutor.bypassApproval({
      ...toolIdentity,
      reason: "Explicit approval bypass enabled for this Computer Use turn."
    });
    conversationStore.recordApproval({
      ...conversationTurn,
      toolCallId: toolIdentity.toolCallId,
      decision: "bypassed",
      text: "Computer Use approval bypassed by explicit local configuration.",
      reason: "Explicit local approval bypass."
    });
    emitConversationHistoryChanged(window);
  }

  await continueComputerUseTask({
    window,
    command: boundCommand,
    mode,
    actionApproved,
    chromeSubmitApproved: false,
    finderPlanApproved: false,
    ...(routeDecision.kind === "needs_confirmation"
      ? { approvalReason: routeDecision.route.reason }
      : {}),
    route: executionRoute,
    toolIdentity
  });
}

async function createWindow() {
  currentPetAnchor = null;
  currentPetSize = null;
  const initialBounds = calculatePetWindowBounds({
    cursorPoint: screen.getCursorScreenPoint(),
    displays: screen.getAllDisplays(),
    windowSize: COMPACT_WINDOW_SIZE,
    margin: 28,
    positionOverride: readWindowPositionOverride(process.env)
  });

  mainWindow = new BrowserWindow({
    width: COMPACT_WINDOW_SIZE.width,
    height: COMPACT_WINDOW_SIZE.height,
    x: initialBounds.x,
    y: initialBounds.y,
    minWidth: COMPACT_WINDOW_SIZE.width,
    minHeight: COMPACT_WINDOW_SIZE.height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    show: !smokeWindowHidden,
    focusable: !smokeWindowHidden,
    paintWhenInitiallyHidden: true,
    hasShadow: false,
    backgroundColor: "#00000000",
    title: "skfiy",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.setAlwaysOnTop(true, "floating");
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  if (devServerUrl) {
    await mainWindow.loadURL(devServerUrl);
  } else {
    await mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
}

function rehomePetWindow() {
  const nextAnchorState = applyPetWindowRehome({
    currentPetAnchor,
    currentPetSize,
    displays: screen.getAllDisplays(),
    window: mainWindow
  });
  currentPetAnchor = nextAnchorState.currentPetAnchor;
  currentPetSize = nextAnchorState.currentPetSize;

  if (
    mainWindow
    && !mainWindow.isDestroyed()
    && !mainWindow.webContents.isDestroyed()
  ) {
    mainWindow.webContents.send("skfiy:pet-window-layout-invalidated");
  }
}

ipcMain.on("skfiy:move-window-by", (event, deltaX: unknown, deltaY: unknown, visibleRectValue: unknown) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const nextAnchorState = applyPetWindowDragMove({
    currentPetAnchor,
    currentPetSize,
    deltaX,
    deltaY,
    displays: screen.getAllDisplays(),
    visibleRectValue,
    window
  });
  currentPetAnchor = nextAnchorState.currentPetAnchor;
  currentPetSize = nextAnchorState.currentPetSize;
});

ipcMain.handle("skfiy:set-window-mode", (event, mode: unknown, visibleRectValue: unknown, panelSizeValue: unknown) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const nextAnchorState = applyPetWindowMode({
    currentPetAnchor,
    currentPetSize,
    displays: screen.getAllDisplays(),
    mode,
    panelSizeValue,
    visibleRectValue,
    window
  });
  if (nextAnchorState) {
    currentPetAnchor = nextAnchorState.currentPetAnchor;
    currentPetSize = nextAnchorState.currentPetSize;
  }
  return nextAnchorState
    ? {
        placement: nextAnchorState.placement ?? "below-right",
        petOffset: nextAnchorState.petOffset,
        windowSize: nextAnchorState.windowSize
      }
    : null;
});

ipcMain.handle("skfiy:get-window-bounds", (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);

  if (!window || window.isDestroyed()) {
    return null;
  }

  return window.getBounds();
});

ipcMain.handle(
  "skfiy:run-command",
  async (event, command: unknown, options: unknown = {}) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const request = readRunCommandRequest(command, options);

    if (!request.ok) {
      emitTaskEvent(window, createRejectedRunCommandTaskEvent(request.message));
      return;
    }

    await runCommandTask(window, request.command, request.mode, readDefaultApprovalBypass(process.env));
  }
);

ipcMain.handle("skfiy:approve-task", async (event, value: unknown) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const request = readTaskApprovalDecisionRequest(value);
  const approval = pendingApproval;
  const taskControl = taskControlStore.read();
  if (
    !request
    || !approval
    || !taskControl
    || taskControl.phase !== "approval"
    || taskControl.executionId !== request.executionId
    || approval.planId !== request.planId
    || taskControl.approval?.planId !== request.planId
    || taskControl.approval.gate !== approval.gate
    || (
      (approval.approvedPlanPreview?.collisionCount ?? 0) > 0
      && approval.approvedPlanPreview?.collisionPolicy === "cancel"
    )
  ) {
    throw new Error("Task approval no longer matches the displayed Task Control plan.");
  }

  await resumePendingApprovalTask(window, approval);
});

ipcMain.handle("skfiy:select-finder-collision-policy", async (event, value: unknown) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const request = readFinderCollisionPolicySelectionRequest(value);
  if (!request) {
    throw new Error("Finder collision policy selection requires an exact execution, plan, and policy.");
  }
  await selectPendingFinderCollisionPolicy(window, request);
});

ipcMain.handle("skfiy:deny-task", async (event, value: unknown) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const request = readTaskApprovalDecisionRequest(value);
  const approval = pendingApproval;
  const taskControl = taskControlStore.read();

  if (
    !request
    || !approval
    || !taskControl
    || taskControl.phase !== "approval"
    || taskControl.executionId !== request.executionId
    || approval.planId !== request.planId
    || taskControl.approval?.planId !== request.planId
    || taskControl.approval.gate !== approval.gate
  ) {
    throw new Error("Task denial no longer matches the displayed Task Control plan.");
  }

  assistantComputerUseExecutor.resumeApproval({
    turnId: approval.turnId,
    toolCallId: approval.toolCallId,
    decision: "denied",
    reason: USER_DENIED_COMPUTER_USE_REASON
  });
  clearActiveComputerUseTask();

  if (conversationSessionStore && activeConversationTurn?.turnId === approval.turnId) {
    try {
      conversationSessionStore.recordApproval({
        ...activeConversationTurn,
        toolCallId: approval.toolCallId,
        decision: "denied",
        text: "Computer Use denied.",
        reason: USER_DENIED_COMPUTER_USE_REASON
      });
      emitConversationHistoryChanged(window);
    } catch (error) {
      conversationSessionStorageError = error;
    }
  }

  const denialEvent = createPendingApprovalDeniedTaskEvent(approval);
  emitTaskControlTurnReplayTaskEvent(window, denialEvent, {
    executionId: taskControl.executionId
  });
});

ipcMain.handle("skfiy:prepare-task-recovery", (_event, value: unknown) => {
  return taskRecoveryRegistry.prepare(value, taskControlStore.read());
});

ipcMain.handle("skfiy:dispatch-task-recovery", (event, value: unknown) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const helper = createDesktopHelper();
  let recoveryController: AbortController | null = null;
  let recoveryTaskId: number | null = null;
  const dispatch = startTaskRecoveryDispatch({
    registry: taskRecoveryRegistry,
    request: value,
    store: taskControlStore,
    runStage: (input) => {
      const epoch = startComputerUseTaskEpoch();
      recoveryController = epoch.controller;
      recoveryTaskId = epoch.taskId;
      return runTaskRecoveryStage(input, {
        readPathStatus: (candidatePath) => readTaskRecoveryPathStatus(candidatePath),
        listRunningAppBundleIds: async () => (await helper.listApps())
          .map((candidate) => candidate.bundleId),
        ...(chromeCdpEndpoint ? {
          observeChromePage: async () => {
            const result = await createChromeCdpClient({ endpoint: chromeCdpEndpoint })
              .sendCdpCommand(buildCdpCommand({ type: "extract_page_snapshot" }));
            return readTaskRecoveryChromePageSnapshot(result);
          }
        } : {}),
        probeTmuxSession: async (sessionName) => {
          const probe = await createTmuxSupervisionClient().probeSession(sessionName);
          return { state: probe.state };
        }
      });
    },
    isCurrent: () => Boolean(
      recoveryController
      && !recoveryController.signal.aborted
      && recoveryTaskId === currentTaskId
    ),
    onLifecycle: ({ status, message, snapshot }) => {
      emitTurnReplayTaskEvent(window, decorateTaskEventWithTaskControl(
        { status, message, route: snapshot.plan.route },
        snapshot
      ));
    }
  });

  if (dispatch.completion) {
    void dispatch.completion.catch(() => undefined).finally(() => {
      if (activeTaskController === recoveryController) {
        activeTaskController = null;
      }
    });
  }
  return dispatch.result;
});

ipcMain.handle("skfiy:take-screenshot", async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const helper = createDesktopHelper();

  emitTaskEvent(window, createManualScreenshotStartedTaskEvent());

  try {
    const screenshot = await helper.screenshot(createScreenshotPath("manual"));
    emitTaskEvent(window, createManualScreenshotCompletedTaskEvent(screenshot.outputPath));
  } catch (error) {
    emitTaskEvent(window, createManualScreenshotFailedTaskEvent(error));
  }
});

ipcMain.handle("skfiy:stop-task", async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const taskControl = taskControlStore.read();
  if (
    pendingFinderStopFinalizationTaskId === currentTaskId
    && taskControl
    && taskControl.phase !== "terminal"
  ) {
    return taskControl;
  }
  const hasLiveProviderTurn = activeAssistantTurnController !== null
    || conversationRetryInProgress
    || activeConversationTurn !== null;
  if (taskControl?.phase === "terminal" && !hasLiveProviderTurn) {
    return taskControl;
  }
  const activeTaskControl = taskControl?.phase === "terminal" ? null : taskControl;
  const hadActiveConversationTurn = hasLiveProviderTurn;
  const stopTask = createStopTaskEventDecision({
    activeRoute: activeComputerUseRoute,
    pendingApproval,
    ...(activeTaskControl ? { message: createTaskControlStopMessage(activeTaskControl) } : {})
  });
  const deferFinderFinalization = shouldDeferFinderStopFinalization({
    activeRoute: activeComputerUseRoute,
    hasActiveTaskController: activeTaskController !== null,
    taskControl: activeTaskControl
  });
  activeAssistantTurnController?.abort(new Error(stopTask.cancellationReason));
  activeAssistantTurnController = null;

  if (deferFinderFinalization && stopTask.route?.kind === "finder" && activeTaskControl) {
    pendingFinderStopFinalizationTaskId = currentTaskId;
    activeTaskController?.abort(new Error(stopTask.cancellationReason));
    return emitTaskControlTurnReplayTaskEvent(window, withRouteTaskEventMetadata({
      status: "verifying",
      message: "Stop requested. Finalizing the current Finder file operation and cleanup results."
    }, stopTask.route), {
      executionId: activeTaskControl.executionId,
      sideEffectState: activeTaskControl.sideEffectState
    });
  }

  cancelActiveComputerUseToolCall(stopTask.cancellationReason);
  stopActiveConversationTurn(window, stopTask.cancellationReason);
  clearActiveComputerUseTask();

  if (activeTaskControl) {
    emitTaskControlTurnReplayTaskEvent(window, stopTask.event, {
      executionId: activeTaskControl.executionId
    });
    return;
  }

  if (stopTask.delivery === "turn-replay" || hadActiveConversationTurn) {
    emitTurnReplayTaskEvent(window, stopTask.event);
    return;
  }

  emitTaskEvent(window, stopTask.event);
});

ipcMain.handle("skfiy:get-permissions", async (event) => {
  return readPermissionsForRenderer({ helper: createDesktopHelper() });
});

ipcMain.handle("skfiy:get-permission-diagnostics", async () => {
  const helper = createDesktopHelper();
  const active = await readPermissionsForRenderer({ helper });

  return createMainPermissionDiagnosticsResponse({
    active,
    appProcess: {
      screenRecording: systemPreferences.getMediaAccessStatus("screen"),
      accessibilityTrusted: systemPreferences.isTrustedAccessibilityClient(false)
    },
    identity: {
      appPath: app.getAppPath(),
      executablePath: process.execPath,
      helperPath: resolveHelperPath(),
      resourcesPath: process.resourcesPath,
      isPackaged: app.isPackaged
    }
  });
});

ipcMain.handle("skfiy:get-desktop-session-diagnostics", async () => {
  return readDesktopSessionDiagnosticsForRenderer({ helper: createDesktopHelper() });
});

ipcMain.handle("skfiy:open-permission-settings", async (event, permission: unknown) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const target = readPermissionSettingsTarget(permission);

  if (!target) {
    emitTaskEvent(window, createUnknownPermissionSettingsTargetTaskEvent());
    return;
  }

  try {
    const result = await createDesktopHelper().openPermissionSettings(target);
    assertDesktopActionResult(result, "open permission settings");
  } catch (error) {
    emitTaskEvent(window, createPermissionSettingsFailedTaskEvent(error));
  }
});

ipcMain.handle("skfiy:get-startup-warnings", () => {
  return readStartupWarnings({
    appPath: app.getAppPath(),
    devServerUrl,
    env: process.env,
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath
  });
});

ipcMain.handle("skfiy:get-app-policy-settings", () => {
  return appPolicySettingsStore.get();
});

ipcMain.handle("skfiy:set-app-policy", (_event, update: unknown) => {
  return appPolicySettingsStore.set(readAppPolicySettingsUpdate(update));
});

ipcMain.handle("skfiy:get-planner-provider-settings", () => {
  return plannerProviderSettingsStore.get();
});

ipcMain.handle("skfiy:set-planner-provider-settings", (_event, update: unknown) => {
  return plannerProviderSettingsStore.set(readPlannerProviderSettingsUpdate(update));
});

ipcMain.handle("skfiy:get-assistant-agent-settings", async () => {
  return readAssistantAgentSettingsResponse({
    store: assistantAgentSettingsStore
  });
});

ipcMain.handle("skfiy:set-assistant-agent-settings", async (_event, update: unknown) => {
  const previousProviderFingerprint = createAssistantAgentSettingsFingerprint(
    assistantAgentSettingsStore.get()
  );
  const response = await updateAssistantAgentSettingsResponse({
    store: assistantAgentSettingsStore,
    update
  });
  const nextProviderFingerprint = createAssistantAgentSettingsFingerprint(
    assistantAgentSettingsStore.get()
  );
  if (nextProviderFingerprint !== previousProviderFingerprint) {
    firstRunReadinessController.resetBackgroundAgentTest();
  }
  return response;
});

ipcMain.handle("skfiy:get-first-run-readiness", () => {
  return firstRunReadinessController.read();
});

ipcMain.handle("skfiy:get-browser-context-source", () => {
  return browserContextTurnController.read();
});

ipcMain.handle("skfiy:refresh-browser-context-source", async (event) => {
  const snapshot = await browserContextTurnController.refresh();
  emitBrowserContextSourceChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:select-browser-context-tab", async (event, value: unknown) => {
  const tabId = readBrowserContextTabId(value);
  if (tabId === undefined) {
    throw new Error("Browser Context tab id must be a positive bounded integer.");
  }
  const snapshot = await browserContextTurnController.selectTab(tabId);
  emitBrowserContextSourceChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:pause-browser-context-source", (event) => {
  const snapshot = browserContextTurnController.pause();
  emitBrowserContextSourceChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:resume-browser-context-source", (event) => {
  const snapshot = browserContextTurnController.resume();
  emitBrowserContextSourceChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:clear-browser-context-source", (event) => {
  const snapshot = browserContextTurnController.clear();
  emitBrowserContextSourceChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:disconnect-browser-context-source", (event) => {
  const snapshot = browserContextTurnController.disconnect();
  emitBrowserContextSourceChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:test-background-agent", () => {
  return firstRunReadinessController.testBackgroundAgent();
});

ipcMain.handle("skfiy:test-finder-automation", () => {
  return firstRunReadinessController.testFinderAutomation();
});

ipcMain.handle("skfiy:get-conversation-history", () => {
  return requireConversationSessionStore().read();
});

ipcMain.handle("skfiy:start-conversation-session", (event) => {
  const snapshot = requireConversationSessionStore().startSession();
  emitConversationHistoryChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:switch-conversation-session", (event, value: unknown) => {
  const sessionId = readConversationSessionId(value);
  if (!sessionId) throw new Error("Conversation session id must be bounded text.");
  const snapshot = requireConversationSessionStore().switchSession(sessionId);
  emitConversationHistoryChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:rename-conversation-session", (event, value: unknown) => {
  const request = readConversationRenameRequest(value);
  if (!request) throw new Error("Conversation rename request is invalid.");
  const snapshot = requireConversationSessionStore().renameSession(request.sessionId, request.title);
  emitConversationHistoryChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:archive-conversation-session", (event, value: unknown) => {
  const sessionId = readConversationSessionId(value);
  if (!sessionId) throw new Error("Conversation session id must be bounded text.");
  const snapshot = requireConversationSessionStore().archiveSession(sessionId);
  emitConversationHistoryChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:delete-conversation-session", (event, value: unknown) => {
  const sessionId = readConversationSessionId(value);
  if (!sessionId) throw new Error("Conversation session id must be bounded text.");
  const snapshot = requireConversationSessionStore().deleteSession(sessionId);
  emitConversationHistoryChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:restore-conversation-session", (event, value: unknown) => {
  const sessionId = readConversationSessionId(value);
  if (!sessionId) throw new Error("Conversation session id must be bounded text.");
  const snapshot = requireConversationSessionStore().restoreSession(sessionId);
  emitConversationHistoryChanged(BrowserWindow.fromWebContents(event.sender), snapshot);
  return snapshot;
});

ipcMain.handle("skfiy:retry-conversation-turn", async (event, value: unknown) => {
  const request = readConversationRetryRequest(value);
  const window = BrowserWindow.fromWebContents(event.sender);
  const snapshot = conversationSessionStore?.read() ?? createUnavailableConversationHistorySnapshot();
  if (!request) {
    return {
      status: "unsafe-retry-blocked" as const,
      message: "Conversation retry request is invalid.",
      snapshot
    };
  }
  if (!conversationSessionStore) {
    return {
      status: "storage-error" as const,
      message: "Conversation history storage is unavailable.",
      snapshot
    };
  }
  if (activeConversationTurn || conversationRetryInProgress) {
    return {
      status: "retry-in-progress" as const,
      message: "Another conversation turn is already active.",
      snapshot
    };
  }

  conversationRetryInProgress = true;
  if (taskControlStore.read()?.phase === "terminal") {
    taskControlStore.clear();
  }
  turnReplayStore.startTurn();
  const retryStartedEvent = createConversationRetryStartedTaskEvent();
  turnReplayStore.recordTaskEvent(readTurnReplayTaskEvent(retryStartedEvent));
  persistRuntimeSnapshot(turnReplayStore.getReplay(), retryStartedEvent);
  const controller = new AbortController();
  activeAssistantTurnController = controller;
  try {
    const result = await retryConversationProviderTurn({
      ...request,
      store: conversationSessionStore,
      signal: controller.signal,
      runProvider: (input, context) => createAssistantAgentTaskTurn(input, {
        createTurnId: () => context.turnId,
        provider: context.provider,
        isRetry: true,
        schedulePersonalization: false,
        sessionId: request.sessionId,
        signal: controller.signal
      })
    });
    recordConversationRetryTerminalTaskEvent(
      createConversationRetryResultTaskEvent(result)
    );
    emitConversationHistoryChanged(window, result.snapshot);
    return result;
  } catch (error) {
    recordConversationRetryTerminalTaskEvent(
      createConversationRetryUnexpectedFailureTaskEvent()
    );
    throw error;
  } finally {
    conversationRetryInProgress = false;
    if (activeAssistantTurnController === controller) {
      activeAssistantTurnController = null;
    }
  }
});

ipcMain.handle("skfiy:get-turn-replay", () => {
  return turnReplayStore.getReplay();
});

ipcMain.handle("skfiy:get-task-control", () => {
  return taskControlStore.read();
});

ipcMain.handle("skfiy:get-automation-monitors", () => {
  return automationMonitorManager.readSnapshot();
});

ipcMain.handle("skfiy:upsert-tmux-monitor", async (_event, input: unknown) => {
  const monitorId = input && typeof input === "object" && !Array.isArray(input)
    ? (input as Record<string, unknown>).monitorId
    : undefined;
  if (monitorId !== undefined && !readAutomationMonitorId(monitorId)) {
    throw new Error("Automation monitor id is invalid.");
  }
  const definition = automationMonitorManager.upsertTmuxSessionMonitor(readTmuxMonitorInput(input));
  await automationMonitorManager.runMonitorNow(definition.id);
  return automationMonitorManager.readSnapshot();
});

ipcMain.handle("skfiy:duplicate-automation-monitor", (_event, id: unknown) => {
  const monitorId = readAutomationMonitorId(id);
  if (!monitorId) {
    throw new Error("Automation monitor id is invalid.");
  }

  automationMonitorManager.duplicateMonitor(monitorId);
  return automationMonitorManager.readSnapshot();
});

ipcMain.handle("skfiy:run-automation-monitor-now", async (_event, id: unknown) => {
  const monitorId = readAutomationMonitorId(id);
  if (!monitorId) {
    throw new Error("Automation monitor id is invalid.");
  }

  await automationMonitorManager.runMonitorNow(monitorId);
  return automationMonitorManager.readSnapshot();
});

ipcMain.handle("skfiy:stop-automation-monitor-run", (_event, id: unknown) => {
  const monitorId = readAutomationMonitorId(id);
  if (!monitorId) {
    throw new Error("Automation monitor id is invalid.");
  }

  automationMonitorManager.stopMonitorRun(monitorId);
  return automationMonitorManager.readSnapshot();
});

ipcMain.handle("skfiy:set-automation-monitor-enabled", (_event, id: unknown, enabled: unknown) => {
  const monitorId = readAutomationMonitorId(id);
  if (!monitorId || typeof enabled !== "boolean") {
    throw new Error("Automation monitor lifecycle request is invalid.");
  }

  automationMonitorManager.setMonitorEnabled(monitorId, enabled);
  return automationMonitorManager.readSnapshot();
});

ipcMain.handle("skfiy:delete-automation-monitor", (_event, id: unknown) => {
  const monitorId = readAutomationMonitorId(id);
  if (!monitorId) {
    throw new Error("Automation monitor id is invalid.");
  }
  if (!automationMonitorManager.deleteMonitor(monitorId)) {
    throw new Error(`Unknown automation monitor: ${monitorId}`);
  }

  return automationMonitorManager.readSnapshot();
});

ipcMain.handle("skfiy:get-runtime-status", () => {
  return createRuntimeStatusResponse(stopTurnHotkeyRegistered);
});

ipcMain.handle("skfiy:notify-pet-attention", (event, input: unknown) => {
  if (smokeWindowHidden) {
    return;
  }

  const window = BrowserWindow.fromWebContents(event.sender);
  const notice = petNotificationCoordinator.take(input, {
    windowFocused: Boolean(window && !window.isDestroyed() && window.isFocused())
  });
  if (!notice || !ElectronNotification.isSupported()) {
    return;
  }

  const notification = new ElectronNotification({
    title: notice.title,
    body: notice.body,
    silent: true
  });
  notification.on("click", () => {
    if (!window || window.isDestroyed()) return;
    window.show();
    window.focus();
  });
  notification.show();
});

ipcMain.handle("skfiy:get-pet-skin", async () => {
  return (await petSkinController.getState()).installedSkin;
});

ipcMain.handle("skfiy:get-pet-skin-state", () => {
  return petSkinController.getState();
});

ipcMain.handle("skfiy:begin-pet-skin-import", () => {
  return petSkinController.beginImport();
});

ipcMain.handle("skfiy:confirm-pet-skin-import", (_event, previewId: unknown) => {
  return petSkinController.confirmImport(readPetSkinIpcIdentifier(previewId));
});

ipcMain.handle("skfiy:cancel-pet-skin-import", (_event, previewId: unknown) => {
  return petSkinController.cancelImport(readPetSkinIpcIdentifier(previewId));
});

ipcMain.handle("skfiy:select-pet-skin", (_event, skinId: unknown) => {
  return petSkinController.select(readPetSkinIpcIdentifier(skinId));
});

ipcMain.handle("skfiy:reset-pet-skin", () => {
  return petSkinController.reset();
});

function readPetSkinIpcIdentifier(value: unknown): string {
  if (typeof value !== "string") return "";
  const normalized = value.trim();
  return /^[a-zA-Z0-9._-]{1,128}$/.test(normalized) ? normalized : "";
}

app.whenReady().then(async () => {
  automationMonitorManager.start();
  powerMonitor.on("resume", () => {
    void automationMonitorManager.handleLocalStateChange("app-resume");
  });
  screen.on("display-added", rehomePetWindow);
  screen.on("display-removed", rehomePetWindow);
  screen.on("display-metrics-changed", rehomePetWindow);
  await createWindow();
  if (!stopTurnHotkeyRegistered) {
    stopTurnHotkeyRegistered = registerStopTurnHotkey({
      registry: globalShortcut,
      getWindow: () => mainWindow
    });
  }

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});

app.on("before-quit", () => {
  automationMonitorManager.stop();
  void petSkinController.dispose();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("will-quit", () => {
  if (stopTurnHotkeyRegistered) {
    globalShortcut.unregister(STOP_TURN_ACCELERATOR);
    stopTurnHotkeyRegistered = false;
  }
});
