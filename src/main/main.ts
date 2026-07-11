import { app, BrowserWindow, globalShortcut, ipcMain, screen, systemPreferences } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DesktopHelperClient } from "./computer-use/desktop-helper.js";
import {
  createTurnReplayStore,
  type TurnReplay
} from "./computer-use/turn-replay-store.js";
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
  createAssistantAgentSettingsStore,
  readInitialAssistantAgentSettingsFromConfig
} from "./assistant-agent-settings.js";
import {
  createPersonalMemoryStore,
  createSkfiyApplicationSupportPath
} from "./personal-memory.js";
import { createPersonalMemoryJournalStore } from "./personal-memory-journal.js";
import { createPendingPersonalMemoryStore } from "./personal-memory-pending.js";
import { createPersonalSkillSettingsStore } from "./personal-skills.js";
import {
  recordCompletedAssistantTurnForPersonalization
} from "./personalization-learning-loop.js";
import {
  createSessionMemoryStore,
  searchSessionMemory
} from "./session-memory.js";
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
import type { BrowserPageContext } from "./browser-page-context.js";
import { readLatestBrowserPageContext } from "./main-browser-context-reader.js";
import {
  createAssistantComputerUseExecutor,
  type AssistantComputerUseToolIdentity,
  type AssistantComputerUseToolResult
} from "./assistant-computer-use-executor.js";
import { applyApprovedChromeTaskHostPolicy } from "./chrome-approval-policy.js";
import { createChromeTurnHostGrantStore } from "./chrome-turn-host-grant.js";
import { createChromeCdpClient } from "./chrome-cdp-client.js";
import { readChromeCdpEndpoint } from "./chrome-cdp-settings.js";
import { readChromeExtensionConnectionStatus } from "./chrome-native-host.js";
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
import { runChromePageTask } from "./orchestrator/chrome-task.js";
import { runFinderOrganizationTask } from "./orchestrator/finder-task.js";
import { runGhosttyCommandTask } from "./orchestrator/ghostty-task.js";
import {
  assertDesktopActionResult,
  createChromeDesktopClient,
  createFinderDesktopClient,
  createGhosttyDesktopClient
} from "./main-desktop-clients.js";
import { runTmuxSupervisionTask } from "./orchestrator/tmux-supervision-task.js";
import {
  readPermissionsForRenderer
} from "./permissions.js";
import type { CommandRoute } from "./task-routing.js";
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
  applyPetWindowMode
} from "./main-window-controls.js";
import {
  persistMainRuntimeSnapshot
} from "./main-runtime-snapshot-writer.js";
import { readDefaultLocalOriginPetSkin } from "./pet-skin.js";
import { readDefaultApprovalBypass } from "./approval-bypass.js";
import {
  createAutomationMonitorManager,
  createAutomationMonitorStatePath,
  createAutomationMonitorStore,
  type AutomationMonitorStoreIo
} from "./automation-monitor.js";
import {
  isEnabledEnvFlag,
  readConversationRenameRequest,
  readConversationRetryRequest,
  readConversationSessionId,
  readPermissionSettingsTarget,
  readRunCommandRequest,
  readTmuxMonitorInput
} from "./main-ipc-payload.js";
import {
  createToolResult
} from "./main-computer-use-tool-result.js";
import {
  createAppPolicyPreflightDecision,
  createChromeHostPolicyPreflightDecision
} from "./main-computer-use-preflight.js";
import { createRunCommandRouteDecision } from "./main-command-routing.js";
import { createComputerUseTaskEventDispatch } from "./main-task-event-dispatch.js";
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
import { readBrowserReadinessEvidence } from "./main-browser-readiness.js";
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
  readComputerUseRouteForToolCallState,
  readComputerUseToolCallIdentityToCancel,
  USER_DENIED_COMPUTER_USE_REASON,
  type ComputerUseCommandRoute,
  type PendingApproval
} from "./main-pending-approval.js";
import {
  createAssistantChatRouteTaskEvent,
  createAssistantToolPlanRouteTaskEvent,
  createAssistantTurnFailedRouteTaskEvent,
  createComputerUseFailureTaskEvent,
  createNeedsClarificationRouteTaskEvent,
  createNeedsConfirmationRouteTaskEvent,
  createPlannerResolvedTaskEvent,
  createPlannerUnavailableTaskEvent,
  createTerminalRouteTaskEvent
} from "./main-route-task-events.js";
import { createStopTaskEventDecision } from "./main-stop-task.js";
import { createSmokeAssistantAgentTaskTurn } from "./main-smoke-assistant-turn.js";
import {
  readTurnReplayTaskEvent,
  type ComputerUseTaskEvent,
  type ManualMode,
  type TaskEvent
} from "./task-event-view.js";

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
  readInitialAssistantAgentSettingsFromConfig(process.env, { cwd: process.cwd() })
);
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
  })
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
const automationMonitorManager = createAutomationMonitorManager({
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
let mainWindow: BrowserWindow | null = null;
let currentPetAnchor: Point | null = null;
let currentPetSize: Size | null = null;
let currentTaskId = 0;
const createScreenshotPath = createScreenshotPathFactory({
  readTempDir: () => os.tmpdir()
});
let activeTaskController: AbortController | null = null;
let activeComputerUseToolIdentity: AssistantComputerUseToolIdentity | null = null;
let activeComputerUseRoute: ComputerUseCommandRoute | null = null;
let activeConversationTurn: (ConversationTurnReference & { toolCallId?: string }) | null = null;
let activeAssistantTurnController: AbortController | null = null;
let conversationRetryInProgress = false;
let pendingApproval: PendingApproval | null = null;
let stopTurnHotkeyRegistered = false;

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
  void persistMainRuntimeSnapshot({
    homeDir: os.homedir(),
    replay,
    ...(currentTurnEvent ? { currentTurnEvent } : {})
  }).catch(() => {
    // Dashboard runtime evidence is best-effort and must not block Computer Use turns.
  });
}

function emitTaskEvent(window: BrowserWindow | null, event: TaskEvent) {
  persistRuntimeSnapshot(turnReplayStore.getReplay(), event);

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

function recordConversationTaskEvent(event: TaskEvent): boolean {
  const context = activeConversationTurn;
  const store = conversationSessionStore;
  if (!context?.toolCallId || !store) {
    return false;
  }

  if (event.status === "approval_required" || event.status === "needs_confirmation") {
    store.recordApproval({
      ...context,
      toolCallId: context.toolCallId,
      decision: "required",
      text: event.message ?? "Computer Use approval required.",
      reason: event.routeReason ?? event.message
    });
    return false;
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
    provider,
    signal,
    sessionId,
    schedulePersonalization = true,
    isRetry = false
  }: {
    createTurnId?: () => string;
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

  const browserPageContext = isRetry
    ? undefined
    : await readLatestBrowserPageContext({
        homeDir: os.homedir(),
        readConnectionStatus: readChromeExtensionConnectionStatus
      });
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
      ...(browserPageContext ? { browserPageContext } : {}),
      ...(createTurnId ? { createTurnId } : {}),
      personalMemory,
      personalSkillSettings,
      recalledSessions,
      signal
    });
    if (turn.status === "completed" && schedulePersonalization && browserPageContext) {
      schedulePersonalMemoryPostTurnReview(input, turn, browserPageContext);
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
  route: CommandRoute
): void {
  const event = createAssistantToolPlanRouteTaskEvent({ command, route, turn });
  if (!event) {
    return;
  }

  emitTurnReplayTaskEvent(window, event);
}

function dispatchComputerUseTaskEvent({
  approved,
  command,
  mode,
  planApproved,
  route,
  taskEvent,
  toolIdentity,
  window
}: {
  approved: boolean;
  command: string;
  mode: ManualMode;
  planApproved: boolean;
  route: ComputerUseCommandRoute;
  taskEvent: ComputerUseTaskEvent;
  toolIdentity: AssistantComputerUseToolIdentity;
  window: BrowserWindow | null;
}): void {
  const dispatch = createComputerUseTaskEventDispatch({
    approved,
    command,
    event: taskEvent,
    mode,
    planApproved,
    route
  });

  if (dispatch.approvalRequest) {
    requireComputerUseApproval({
      command: dispatch.approvalRequest.command,
      mode,
      route,
      toolIdentity,
      reason: dispatch.approvalRequest.reason,
      planApproved: dispatch.approvalRequest.planApproved,
      approvedPlanPreview: dispatch.approvalRequest.approvedPlanPreview
    });
  }

  if (dispatch.toolResult) {
    completeComputerUseToolCall(toolIdentity, dispatch.toolResult);
    emitTurnReplayTaskEvent(window, dispatch.taskStatus);
    return;
  }

  emitTurnReplayTaskEvent(window, dispatch.taskStatus);
}

function requireComputerUseApproval({
  command,
  mode,
  route,
  toolIdentity,
  reason,
  planApproved = false,
  approvedPlanPreview
}: {
  command: string;
  mode: ManualMode;
  route: ComputerUseCommandRoute;
  toolIdentity: AssistantComputerUseToolIdentity;
  reason: string;
  planApproved?: boolean;
  approvedPlanPreview?: import("./orchestrator/finder-task.js").FinderPlanPreview;
}): void {
  assistantComputerUseExecutor.requireApproval({
    ...toolIdentity,
    reason
  });
  pendingApproval = createPendingApproval(
    command,
    mode,
    toolIdentity,
    route,
    planApproved,
    approvedPlanPreview
  );
  activeComputerUseToolIdentity = toolIdentity;
  activeComputerUseRoute = route;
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
  pendingApproval = null;
  assistantComputerUseExecutor.resumeApproval({
    turnId: approval.turnId,
    toolCallId: approval.toolCallId,
    decision: "approved",
    reason: "User approved this Computer Use turn."
  });
  if (conversationSessionStore && activeConversationTurn?.turnId === approval.turnId) {
    conversationSessionStore.recordApproval({
      ...activeConversationTurn,
      toolCallId: approval.toolCallId,
      decision: "approved",
      text: "Computer Use approved.",
      reason: "User approved this Computer Use turn."
    });
    emitConversationHistoryChanged(window);
  }

  await continueComputerUseTask({
    window,
    command: approval.command,
    mode: approval.mode,
    approved: true,
    planApproved: approval.planApproved === true,
    approvedPlanPreview: approval.approvedPlanPreview,
    route: approval.route,
    toolIdentity: {
      turnId: approval.turnId,
      toolCallId: approval.toolCallId
    }
  });
}

async function continueComputerUseTask({
  window,
  command,
  mode,
  approved,
  planApproved,
  approvedPlanPreview,
  route,
  toolIdentity
}: {
  window: BrowserWindow | null;
  command: string;
  mode: ManualMode;
  approved: boolean;
  planApproved: boolean;
  approvedPlanPreview?: import("./orchestrator/finder-task.js").FinderPlanPreview;
  route: ComputerUseCommandRoute;
  toolIdentity: AssistantComputerUseToolIdentity;
}): Promise<void> {
  activeComputerUseToolIdentity = toolIdentity;
  activeComputerUseRoute = route;
  const conversationStore = conversationSessionStore;
  const markConversationDispatching = () => {
    if (conversationStore && activeConversationTurn?.turnId === toolIdentity.turnId) {
      conversationStore.markComputerUseDispatching(activeConversationTurn);
      emitConversationHistoryChanged(window);
    }
  };

  if (route.kind === "tmux_supervision") {
    markConversationDispatching();
    await runTmuxSupervisionCommandTask(window, {
      command,
      mode,
      approved,
      route,
      toolIdentity
    });
    return;
  }

  const appPolicyPreflight = createAppPolicyPreflightDecision({
    appPolicy: decideAppPolicy(appPolicySettingsStore.get(), route.bundleId),
    approved,
    command,
    mode,
    route
  });

  if (appPolicyPreflight.kind === "blocked") {
    clearPendingComputerUseTask();
    completeComputerUseToolCall(toolIdentity, appPolicyPreflight.toolResult);
    emitTurnReplayTaskEvent(window, appPolicyPreflight.taskEvent);
    return;
  }

  if (appPolicyPreflight.kind === "approval_required") {
    clearPendingComputerUseTask();
    requireComputerUseApproval({
      ...appPolicyPreflight.approvalRequest,
      toolIdentity
    });
    emitTurnReplayTaskEvent(window, appPolicyPreflight.taskEvent);
    return;
  }

  if (approved && route.kind === "chrome") {
    const hostPolicyApproval = await applyApprovedChromeTaskHostPolicy({
      command,
      route,
      homeDir: os.homedir(),
      toolIdentity,
      turnGrantStore: chromeTurnHostGrantStore
    });
    const chromeHostPolicyPreflight = createChromeHostPolicyPreflightDecision({
      command,
      result: hostPolicyApproval,
      route
    });

    if (chromeHostPolicyPreflight.kind === "blocked" || chromeHostPolicyPreflight.kind === "failed") {
      clearPendingComputerUseTask();
      completeComputerUseToolCall(toolIdentity, chromeHostPolicyPreflight.toolResult);
      emitTurnReplayTaskEvent(window, chromeHostPolicyPreflight.taskEvent);
      return;
    }

    if (chromeHostPolicyPreflight.kind === "allowed_current_turn") {
      emitTurnReplayTaskEvent(window, chromeHostPolicyPreflight.taskEvent);
    }
  }

  markConversationDispatching();
  const { controller, taskId } = startComputerUseTaskEpoch();

  try {
    if (route.kind === "finder") {
      const helper = createDesktopHelper();
      const desktopClient = createFinderDesktopClient(helper);

      for await (const taskEvent of runFinderOrganizationTask(command, {
        approved,
        planApproved,
        approvedPlanPreview,
        desktopClient,
        createScreenshotPath: () => createScreenshotPath("finder-before")
      })) {
        if (controller.signal.aborted || taskId !== currentTaskId) {
          return;
        }

        turnReplayStore.recordComputerUseEvent(taskEvent);
        dispatchComputerUseTaskEvent({
          approved,
          command,
          mode,
          planApproved,
          route,
          taskEvent,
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
        approved,
        desktopClient,
        createScreenshotPath: () => createScreenshotPath("chrome-fallback")
      })) {
        if (controller.signal.aborted || taskId !== currentTaskId) {
          return;
        }

        turnReplayStore.recordComputerUseEvent(taskEvent);
        dispatchComputerUseTaskEvent({
          approved,
          command,
          mode,
          planApproved,
          route,
          taskEvent,
          toolIdentity,
          window
        });
      }
      return;
    }

    const plannerRuntime = decidePlannerProviderRuntime(plannerProviderSettingsStore.get());

    if (plannerRuntime.decision === "unavailable") {
      clearPendingComputerUseTask();
      completeComputerUseToolCall(toolIdentity, createToolResult("failed", plannerRuntime.message));
      emitTurnReplayTaskEvent(window, createPlannerUnavailableTaskEvent({
        command,
        message: plannerRuntime.message,
        route,
        status: plannerRuntime.status
      }));
      return;
    }

    const plannedCommand = await resolvePlannerCommand({
      input: command,
      runtime: plannerRuntime,
      signal: controller.signal,
      createExternalPlanner: () => createExternalCuaTerminalPlannerFromEnv(process.env)
    });

    if (plannedCommand.providerLabel) {
      turnReplayStore.recordComputerUseEvent({
        type: "planner_resolved",
        providerLabel: plannedCommand.providerLabel,
        input: command,
        command: plannedCommand.command,
        rationale: plannedCommand.rationale
      });
      emitTurnReplayTaskEvent(window, createPlannerResolvedTaskEvent({
        command,
        plannedCommand,
        providerLabel: plannedCommand.providerLabel,
        route
      }));
    }

    const helper = createDesktopHelper();
    const desktopClient = createGhosttyDesktopClient(helper);

    for await (const taskEvent of runGhosttyCommandTask(desktopClient, plannedCommand.command, {
      approved,
      createScreenshotPath: (stage) => createScreenshotPath(`ghostty-${stage}`),
      signal: controller.signal
    })) {
      if (controller.signal.aborted || taskId !== currentTaskId) {
        return;
      }

      turnReplayStore.recordComputerUseEvent(taskEvent);
      dispatchComputerUseTaskEvent({
        approved,
        command,
        mode,
        planApproved,
        route,
        taskEvent,
        toolIdentity,
        window
      });
    }
  } catch (error) {
    if (controller.signal.aborted || taskId !== currentTaskId) {
      return;
    }

    const message = error instanceof Error ? error.message : "Task failed.";
    completeComputerUseToolCall(toolIdentity, createToolResult("failed", message));
    emitTurnReplayTaskEvent(window, createComputerUseFailureTaskEvent({
      command,
      message,
      route
    }));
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
    approved,
    route,
    toolIdentity
  }: {
    command: string;
    mode: ManualMode;
    approved: boolean;
    route: Extract<ComputerUseCommandRoute, { kind: "tmux_supervision" }>;
    toolIdentity: AssistantComputerUseToolIdentity;
  }
): Promise<void> {
  const { controller, taskId } = startComputerUseTaskEpoch();

  try {
    for await (const taskEvent of runTmuxSupervisionTask(
      route.sessionName,
      createTmuxSupervisionClient(),
      { approved }
    )) {
      if (controller.signal.aborted || taskId !== currentTaskId) {
        return;
      }

      const replayEvent = createTmuxSupervisionReplayEvent(taskEvent);
      if (replayEvent) {
        turnReplayStore.recordComputerUseEvent(replayEvent);
      }
      dispatchComputerUseTaskEvent({
        approved,
        command,
        mode,
        planApproved: false,
        route,
        taskEvent,
        toolIdentity,
        window
      });
    }
  } catch (error) {
    if (controller.signal.aborted || taskId !== currentTaskId) {
      return;
    }

    const message = error instanceof Error ? error.message : "tmux supervision failed.";
    completeComputerUseToolCall(toolIdentity, createToolResult("failed", message));
    emitTurnReplayTaskEvent(window, createComputerUseFailureTaskEvent({
      command,
      message,
      route
    }));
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
  approved: boolean,
  planApproved = false
) {
  if (activeConversationTurn || conversationRetryInProgress) {
    emitTaskEvent(window, createRejectedRunCommandTaskEvent(
      "Finish or stop the current conversation turn before starting another."
    ));
    return;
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

  if (!approved) {
    turnReplayStore.startTurn();
  }

  const providerController = new AbortController();
  activeAssistantTurnController = providerController;
  let assistantTurn: AssistantAgentTurnResult;
  try {
    assistantTurn = await createAssistantAgentTaskTurn(command, {
      createTurnId: () => conversationTurn.turnId,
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
    approved,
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

  const computerUsePlan = createAssistantComputerUseToolPlan(assistantTurn);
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
  assistantComputerUseExecutor.planToolCall(computerUsePlan.planInput);

  emitAssistantToolPlanTaskEvent(window, assistantTurn, plannedCommand, route);

  if (routeDecision.kind === "needs_confirmation") {
    clearPendingComputerUseTask();
    requireComputerUseApproval({
      command: plannedCommand,
      mode,
      route: routeDecision.executionRoute,
      toolIdentity,
      reason: routeDecision.route.reason
    });
    emitTurnReplayTaskEvent(window, createNeedsConfirmationRouteTaskEvent({
      command: plannedCommand,
      route: routeDecision.route
    }));
    return;
  }

  if (approved) {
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
    command: plannedCommand,
    mode,
    approved,
    planApproved,
    route: routeDecision.executionRoute,
    toolIdentity
  });
}

async function createWindow() {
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

ipcMain.on("skfiy:set-window-mode", (event, mode: unknown) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  applyPetWindowMode({
    currentPetAnchor,
    currentPetSize,
    displays: screen.getAllDisplays(),
    mode,
    window
  });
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

ipcMain.handle("skfiy:approve-task", async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const approval = pendingApproval;

  if (!approval) {
    emitTaskEvent(window, createPendingApprovalDeniedTaskEvent(null));
    return;
  }

  await resumePendingApprovalTask(window, approval);
});

ipcMain.handle("skfiy:deny-task", async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  const approval = pendingApproval;

  if (approval) {
    assistantComputerUseExecutor.resumeApproval({
      turnId: approval.turnId,
      toolCallId: approval.toolCallId,
      decision: "denied",
      reason: USER_DENIED_COMPUTER_USE_REASON
    });
    if (conversationSessionStore && activeConversationTurn?.turnId === approval.turnId) {
      conversationSessionStore.recordApproval({
        ...activeConversationTurn,
        toolCallId: approval.toolCallId,
        decision: "denied",
        text: "Computer Use denied.",
        reason: USER_DENIED_COMPUTER_USE_REASON
      });
      emitConversationHistoryChanged(window);
    }
  }

  clearActiveComputerUseTask();

  const denialEvent = createPendingApprovalDeniedTaskEvent(approval);
  if (approval) {
    emitTurnReplayTaskEvent(window, denialEvent);
  } else {
    emitTaskEvent(window, denialEvent);
  }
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
  const stopTask = createStopTaskEventDecision({ activeRoute: activeComputerUseRoute, pendingApproval });
  activeAssistantTurnController?.abort(new Error(stopTask.cancellationReason));
  activeAssistantTurnController = null;
  stopActiveConversationTurn(window, stopTask.cancellationReason);
  cancelActiveComputerUseToolCall(stopTask.cancellationReason);
  clearActiveComputerUseTask();

  if (stopTask.delivery === "turn-replay") {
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
  firstRunReadinessController.resetBackgroundAgentTest();
  return updateAssistantAgentSettingsResponse({
    store: assistantAgentSettingsStore,
    update
  });
});

ipcMain.handle("skfiy:get-first-run-readiness", () => {
  return firstRunReadinessController.read();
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
    emitConversationHistoryChanged(window, result.snapshot);
    return result;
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

ipcMain.handle("skfiy:get-automation-monitors", () => {
  return automationMonitorManager.readSnapshot();
});

ipcMain.handle("skfiy:upsert-tmux-monitor", async (_event, input: unknown) => {
  const definition = automationMonitorManager.upsertTmuxSessionMonitor(readTmuxMonitorInput(input));
  await automationMonitorManager.runMonitorNow(definition.id);
  return automationMonitorManager.readSnapshot();
});

ipcMain.handle("skfiy:run-automation-monitor-now", async (_event, id: unknown) => {
  if (typeof id !== "string" || !id.trim()) {
    throw new Error("Automation monitor id must be text.");
  }

  await automationMonitorManager.runMonitorNow(id.trim());
  return automationMonitorManager.readSnapshot();
});

ipcMain.handle("skfiy:get-runtime-status", () => {
  return createRuntimeStatusResponse(stopTurnHotkeyRegistered);
});

ipcMain.handle("skfiy:get-pet-skin", async () => {
  return readDefaultLocalOriginPetSkin({ homeDir: os.homedir() });
});

app.whenReady().then(async () => {
  automationMonitorManager.start();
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
