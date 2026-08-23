import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { createFirstRunReadinessSnapshot } from "../shared/first-run-readiness";
import type {
  ConversationHistorySnapshot,
  ConversationMessage,
  ConversationSession,
  ConversationTurn
} from "../shared/conversation-history";
import { createEmptyConversationHistorySnapshot } from "./app-conversation-state";
import type {
  AppPolicySettings,
  AssistantAgentMode,
  AssistantAgentSettingsResponse,
  DesktopApi,
  PlannerProviderSettings,
  TaskEvent
} from "./app-types";
import type { PetAtlasManifest } from "./pet-atlas";
import type {
  TaskControlRecoveryDescriptor,
  TaskControlRecoveryDispatchResult,
  TaskControlRecoveryPreparationResult,
  TaskControlSnapshot
} from "../shared/task-control";
import {
  BROWSER_CONTEXT_SOURCE_FRESHNESS_MS,
  type BrowserContextSourceSnapshot
} from "../shared/browser-context-source";

let emitTaskEvent: (event: TaskEvent) => void;
let emitStopTurnHotkey: () => void;
let emitConversationHistoryChanged: (snapshot: ConversationHistorySnapshot) => void;
let emitPetWindowLayoutInvalidated: () => void;
let emitBrowserContextSourceChanged: (snapshot: BrowserContextSourceSnapshot) => void;

function createBrowserContextSourceFixture(
  overrides: Partial<BrowserContextSourceSnapshot> = {}
): BrowserContextSourceSnapshot {
  return {
    state: "disconnected",
    tabs: [],
    freshness: { state: "unknown" },
    ...overrides
  };
}

const LOCAL_LUOXIAOHEI_SKIN = {
  displayName: "Luo Xiaohei local",
  slug: "luoxiaohei-local",
  asset: "file:///Users/tester/Library/Application%20Support/skfiy/skins/luoxiaohei-local/source.png",
  frameWidth: 192,
  frameHeight: 208,
  columns: 1,
  rows: 1,
  source: "custom-user",
  states: {
    idle: { row: 0, frames: 1, frameMs: 170 },
    "running-right": { row: 0, frames: 1, frameMs: 90 },
    "running-left": { row: 0, frames: 1, frameMs: 90 },
    waving: { row: 0, frames: 1, frameMs: 120 },
    jumping: { row: 0, frames: 1, frameMs: 95 },
    failed: { row: 0, frames: 1, frameMs: 150 },
    waiting: { row: 0, frames: 1, frameMs: 190 },
    running: { row: 0, frames: 1, frameMs: 85 },
    review: { row: 0, frames: 1, frameMs: 135 }
  }
} satisfies PetAtlasManifest;

const PREVIEW_LUOXIAOHEI_SKIN = {
  ...LOCAL_LUOXIAOHEI_SKIN,
  asset: "file:///Users/tester/Library/Application%20Support/skfiy/skins/.previews/preview-1/origin.png"
} satisfies PetAtlasManifest;

type PetSkinStateFixture = {
  selectedSkinId: string;
  installedSkin: PetAtlasManifest | null;
};

type PetSkinDesktopApiFixture = DesktopApi & {
  getPetSkinState: () => Promise<PetSkinStateFixture>;
  beginPetSkinImport: () => Promise<
    | { result: "cancelled" }
    | { result: "preview-ready"; previewId: string; manifest: PetAtlasManifest }
    | { result: "blocked"; reason: string; message: string }
  >;
  confirmPetSkinImport: (previewId: string) => Promise<
    | { result: "imported"; state: PetSkinStateFixture }
    | { result: "blocked"; reason: string; message: string }
  >;
  cancelPetSkinImport: (previewId: string) => Promise<
    | { result: "cancelled" }
    | { result: "blocked"; reason: string; message: string }
  >;
  selectPetSkin: (skinId: string) => Promise<
    | { result: "selected"; state: PetSkinStateFixture }
    | { result: "blocked"; reason: string; message: string }
  >;
  resetPetSkin: () => Promise<
    | { result: "reset"; state: PetSkinStateFixture }
    | { result: "blocked"; reason: string; message: string }
  >;
};

function createAssistantAgentFixture(mode: AssistantAgentMode): AssistantAgentSettingsResponse {
  return {
    settings: {
      mode,
      codexBinary: "codex",
      codexBinarySource: "default",
      claudeCodeBinary: "claude",
      claudeCodeBinarySource: "default",
      hermesBinary: "hermes",
      hermesBinarySource: "default",
      cwd: "/repo",
      timeoutMs: 45_000
    },
    providers: [
      {
        provider: "assistant",
        id: "codex",
        label: "Codex",
        selected: mode === "codex",
        configured: true,
        executablePath: "codex",
        executableSource: "default",
        resolvedExecutablePath: "/opt/homebrew/bin/codex",
        readiness: "chat-ready"
      },
      {
        provider: "assistant",
        id: "claude-code",
        label: "Claude Code",
        selected: mode === "claude-code",
        configured: true,
        executablePath: "claude",
        executableSource: "default",
        resolvedExecutablePath: "/opt/homebrew/bin/claude",
        readiness: "chat-ready"
      },
      {
        provider: "assistant",
        id: "hermes",
        label: "Hermes",
        selected: mode === "hermes",
        configured: true,
        executablePath: "hermes",
        executableSource: "default",
        resolvedExecutablePath: "/Users/tester/.local/bin/hermes",
        readiness: "chat-ready"
      }
    ]
  };
}

function createConversationHistoryFixture({
  activeSessionId = "session-a",
  sessions = [createConversationSessionFixture({ id: "session-a", title: "Project notes" })]
}: {
  activeSessionId?: string | null;
  sessions?: ConversationSession[];
} = {}): ConversationHistorySnapshot {
  return {
    schemaVersion: 1,
    lastActiveSessionId: activeSessionId,
    sessions
  };
}

function createConversationSessionFixture({
  id,
  title,
  updatedAt = "2026-07-11T02:00:00.000Z",
  archivedAt,
  deletedAt,
  turns = []
}: {
  id: string;
  title: string;
  updatedAt?: string;
  archivedAt?: string;
  deletedAt?: string;
  turns?: ConversationTurn[];
}): ConversationSession {
  return {
    id,
    title,
    titleSource: "user",
    createdAt: "2026-07-11T01:00:00.000Z",
    updatedAt,
    ...(archivedAt ? { archivedAt } : {}),
    ...(deletedAt ? { deletedAt } : {}),
    turns
  };
}

function createConversationTurnFixture({
  id,
  status = "completed",
  computerUseState = "none",
  messages = []
}: {
  id: string;
  status?: ConversationTurn["status"];
  computerUseState?: ConversationTurn["computerUseState"];
  messages?: ConversationMessage[];
}): ConversationTurn {
  return {
    id,
    submissionId: `submission-${id}`,
    attempt: 1,
    createdAt: "2026-07-11T01:30:00.000Z",
    updatedAt: "2026-07-11T01:31:00.000Z",
    status,
    provider: { id: "codex", label: "Codex" },
    computerUseState,
    messages
  };
}

function createTaskControlFixture(
  overrides: Partial<TaskControlSnapshot> = {}
): TaskControlSnapshot {
  return {
    schemaVersion: 1,
    executionId: "execution-1",
    phase: "executing",
    status: "executing",
    message: "Running the approved action.",
    plan: {
      planId: "plan-1",
      route: "ghostty",
      appName: "Ghostty",
      target: "skfiy-shell",
      risk: {
        level: "medium",
        reason: "This command can change local state.",
        requiresApproval: true
      },
      approvalRequired: true,
      expectedVerification: "Confirm the bounded command result.",
      mutating: true
    },
    sideEffectState: "possible",
    replayAvailable: false,
    recoveryActions: [],
    ...overrides
  };
}

function createTaskControlApprovalFixture({
  finderPlanPreview,
  gate = "action-plan"
}: {
  finderPlanPreview?: NonNullable<TaskControlSnapshot["approval"]>["finderPlanPreview"];
  gate?: NonNullable<TaskControlSnapshot["approval"]>["gate"];
} = {}): TaskControlSnapshot {
  const snapshot = createTaskControlFixture({
    phase: "approval",
    status: "approval_required",
    sideEffectState: "none"
  });
  return {
    ...snapshot,
    approval: {
      gate,
      planId: gate === "finder-plan" ? `${snapshot.plan.planId}:finder-1` : snapshot.plan.planId,
      ...(finderPlanPreview ? { finderPlanPreview } : {})
    }
  };
}

function createTaskControlRecoveryDescriptor(
  action: TaskControlRecoveryDescriptor["action"],
  overrides: Partial<TaskControlRecoveryDescriptor> = {}
): TaskControlRecoveryDescriptor {
  return {
    recoveryId: `task-recovery-${action}`,
    action,
    mode: action === "open_readiness"
      ? "navigation"
      : action === "revise_plan"
        ? "draft_only"
        : "prepare_only",
    executionId: "execution-1",
    planId: "plan-1",
    route: "ghostty",
    outcome: "failed",
    failureStage: "verification",
    ...overrides
  };
}

function createTaskControlRecoveryFixture(
  descriptors: TaskControlRecoveryDescriptor[],
  overrides: Partial<TaskControlSnapshot> = {}
): TaskControlSnapshot {
  const descriptor = descriptors[0];
  if (!descriptor) throw new Error("A recovery fixture requires at least one descriptor.");
  const base = createTaskControlFixture();
  return createTaskControlFixture({
    executionId: descriptor.executionId,
    phase: "terminal",
    status: descriptor.outcome,
    outcome: descriptor.outcome,
    plan: {
      ...base.plan,
      planId: descriptor.planId,
      route: descriptor.route
    },
    executionPlanId: descriptor.planId,
    failureStage: descriptor.failureStage,
    recoveryActions: descriptors.map((candidate) => candidate.action),
    recoveryDescriptors: descriptors,
    ...overrides
  });
}

beforeEach(() => {
  emitTaskEvent = () => undefined;
  emitStopTurnHotkey = () => undefined;
  emitConversationHistoryChanged = () => undefined;
  emitPetWindowLayoutInvalidated = () => undefined;
  emitBrowserContextSourceChanged = () => undefined;
  const appPolicySettings: AppPolicySettings = {
    apps: [
      { name: "Ghostty", bundleId: "com.mitchellh.ghostty", policy: "allow" },
      { name: "Chrome", bundleId: "com.google.Chrome", policy: "ask" },
      { name: "Finder", bundleId: "com.apple.finder", policy: "ask" }
    ]
  };
  const plannerProviderSettings: PlannerProviderSettings = {
    mode: "local-deterministic",
    externalProviderLabel: "External CUA",
    externalEndpoint: undefined,
    externalApiKeyConfigured: false
  };

  window.skfiy = {
    runCommand: vi.fn<DesktopApi["runCommand"]>().mockResolvedValue(undefined),
    approveTask: vi.fn<DesktopApi["approveTask"]>().mockResolvedValue(undefined),
    denyTask: vi.fn<DesktopApi["denyTask"]>().mockResolvedValue(undefined),
    selectFinderCollisionPolicy: vi.fn<DesktopApi["selectFinderCollisionPolicy"]>()
      .mockResolvedValue(undefined),
    prepareTaskRecovery: vi.fn<DesktopApi["prepareTaskRecovery"]>().mockResolvedValue({
      state: "rejected",
      code: "recovery-unknown",
      message: "No recovery was prepared."
    }),
    dispatchTaskRecovery: vi.fn<DesktopApi["dispatchTaskRecovery"]>().mockResolvedValue({
      state: "rejected",
      code: "recovery-dispatch-unavailable",
      message: "No recovery stage was dispatched."
    }),
    takeScreenshot: vi.fn<DesktopApi["takeScreenshot"]>().mockResolvedValue(undefined),
    stopTask: vi.fn<DesktopApi["stopTask"]>().mockResolvedValue(undefined),
    getPermissions: vi.fn<DesktopApi["getPermissions"]>().mockResolvedValue({
      screenRecording: { state: "unknown" },
      accessibility: { state: "unknown" },
    }),
    getPermissionDiagnostics: vi.fn<DesktopApi["getPermissionDiagnostics"]>().mockResolvedValue({
      active: {
        screenRecording: { state: "unknown" },
        accessibility: { state: "unknown" },
      },
      appProcess: {
        screenRecording: { state: "unknown" },
        accessibility: { state: "unknown" },
      },
      helperProcess: {
        screenRecording: { state: "unknown" },
        accessibility: { state: "unknown" },
      },
      mismatches: [],
      identity: {
        appPath: "",
        executablePath: "",
        helperPath: "",
        resourcesPath: "",
        isPackaged: false
      }
    }),
    getDesktopSessionDiagnostics: vi
      .fn<DesktopApi["getDesktopSessionDiagnostics"]>()
      .mockResolvedValue({
        state: "unknown",
        status: null,
        reason: "Desktop session status is unknown."
      }),
    openPermissionSettings: vi.fn<DesktopApi["openPermissionSettings"]>().mockResolvedValue(
      undefined
    ),
    getStartupWarnings: vi.fn<DesktopApi["getStartupWarnings"]>().mockResolvedValue([]),
    getAppPolicySettings: vi.fn<DesktopApi["getAppPolicySettings"]>().mockResolvedValue(
      appPolicySettings
    ),
    setAppPolicy: vi.fn<DesktopApi["setAppPolicy"]>().mockImplementation(async (update) => ({
      apps: appPolicySettings.apps.map((entry) =>
        entry.bundleId === update.bundleId
          ? { ...entry, policy: update.policy }
          : entry
      )
    })),
    getAssistantAgentSettings: vi
      .fn<DesktopApi["getAssistantAgentSettings"]>()
      .mockResolvedValue(createAssistantAgentFixture("codex")),
    setAssistantAgentSettings: vi
      .fn<DesktopApi["setAssistantAgentSettings"]>()
      .mockImplementation(async (update) => createAssistantAgentFixture(update.mode ?? "codex")),
    getBrowserContextSource: vi.fn().mockResolvedValue(createBrowserContextSourceFixture()),
    refreshBrowserContextSource: vi.fn().mockResolvedValue(createBrowserContextSourceFixture()),
    selectBrowserContextTab: vi.fn().mockResolvedValue(createBrowserContextSourceFixture()),
    pauseBrowserContextSource: vi.fn().mockResolvedValue(createBrowserContextSourceFixture()),
    resumeBrowserContextSource: vi.fn().mockResolvedValue(createBrowserContextSourceFixture()),
    clearBrowserContextSource: vi.fn().mockResolvedValue(createBrowserContextSourceFixture()),
    disconnectBrowserContextSource: vi.fn().mockResolvedValue(createBrowserContextSourceFixture()),
    getFirstRunReadiness: vi.fn<DesktopApi["getFirstRunReadiness"]>().mockResolvedValue(
      createFirstRunReadinessSnapshot({
        providerReadiness: "chat-ready",
        permissions: {
          screenRecording: "granted",
          accessibility: "granted"
        },
        desktopSession: { state: "controllable" },
        finderAutomation: { state: "proven-by-test" },
        chrome: {
          nativeHostState: "installed",
          liveConnectionState: "connected",
          browserContext: { state: "ready" }
        }
      })
    ),
    testBackgroundAgent: vi.fn<DesktopApi["testBackgroundAgent"]>().mockResolvedValue(
      createFirstRunReadinessSnapshot({ providerReadiness: "chat-ready" })
    ),
    testFinderAutomation: vi.fn<DesktopApi["testFinderAutomation"]>().mockResolvedValue(
      createFirstRunReadinessSnapshot({
        providerReadiness: "chat-ready",
        finderAutomation: { state: "proven-by-test" }
      })
    ),
    getPlannerProviderSettings: vi
      .fn<DesktopApi["getPlannerProviderSettings"]>()
      .mockResolvedValue(plannerProviderSettings),
    setPlannerProviderSettings: vi
      .fn<DesktopApi["setPlannerProviderSettings"]>()
      .mockImplementation(async (update) => ({
        ...plannerProviderSettings,
        mode: update.mode ?? plannerProviderSettings.mode
      })),
    getConversationHistory: vi
      .fn<DesktopApi["getConversationHistory"]>()
      .mockRejectedValue(new Error("Conversation history preload is unavailable.")),
    startConversationSession: vi
      .fn<DesktopApi["startConversationSession"]>()
      .mockResolvedValue(createEmptyConversationHistorySnapshot()),
    switchConversationSession: vi
      .fn<DesktopApi["switchConversationSession"]>()
      .mockResolvedValue(createEmptyConversationHistorySnapshot()),
    renameConversationSession: vi
      .fn<DesktopApi["renameConversationSession"]>()
      .mockResolvedValue(createEmptyConversationHistorySnapshot()),
    archiveConversationSession: vi
      .fn<DesktopApi["archiveConversationSession"]>()
      .mockResolvedValue(createEmptyConversationHistorySnapshot()),
    deleteConversationSession: vi
      .fn<DesktopApi["deleteConversationSession"]>()
      .mockResolvedValue(createEmptyConversationHistorySnapshot()),
    restoreConversationSession: vi
      .fn<DesktopApi["restoreConversationSession"]>()
      .mockResolvedValue(createEmptyConversationHistorySnapshot()),
    retryConversationTurn: vi
      .fn<DesktopApi["retryConversationTurn"]>()
      .mockResolvedValue({
        status: "storage-error",
        message: "Conversation history is unavailable.",
        snapshot: createEmptyConversationHistorySnapshot()
      }),
    getTaskControl: vi.fn<DesktopApi["getTaskControl"]>().mockResolvedValue(null),
    getTurnReplay: vi.fn<DesktopApi["getTurnReplay"]>().mockResolvedValue(null),
    getAutomationMonitors: vi.fn<DesktopApi["getAutomationMonitors"]>().mockResolvedValue({
      schemaVersion: 1,
      generatedAt: new Date(0).toISOString(),
      activeCount: 0,
      attentionCount: 0,
      schedulerInactiveCount: 0,
      scheduler: {
        state: "inactive",
        scope: "app-process",
        owner: "skfiy",
        activeTimerCount: 0,
        mutatesSession: false,
        reason: "Open skfiy to resume interval checks."
      },
      monitors: []
    }),
    upsertTmuxMonitor: vi.fn<DesktopApi["upsertTmuxMonitor"]>().mockResolvedValue({
      schemaVersion: 1,
      generatedAt: new Date(0).toISOString(),
      activeCount: 0,
      attentionCount: 0,
      schedulerInactiveCount: 0,
      scheduler: {
        state: "inactive",
        scope: "app-process",
        owner: "skfiy",
        activeTimerCount: 0,
        mutatesSession: false,
        reason: "Open skfiy to resume interval checks."
      },
      monitors: []
    }),
    duplicateAutomationMonitor: vi.fn<DesktopApi["duplicateAutomationMonitor"]>().mockResolvedValue({
      schemaVersion: 1,
      generatedAt: new Date(0).toISOString(),
      activeCount: 0,
      attentionCount: 0,
      schedulerInactiveCount: 0,
      scheduler: {
        state: "inactive",
        scope: "app-process",
        owner: "skfiy",
        activeTimerCount: 0,
        mutatesSession: false,
        reason: "Open skfiy to resume interval checks."
      },
      monitors: []
    }),
    runAutomationMonitorNow: vi.fn<DesktopApi["runAutomationMonitorNow"]>().mockResolvedValue({
      schemaVersion: 1,
      generatedAt: new Date(0).toISOString(),
      activeCount: 0,
      attentionCount: 0,
      schedulerInactiveCount: 0,
      scheduler: {
        state: "inactive",
        scope: "app-process",
        owner: "skfiy",
        activeTimerCount: 0,
        mutatesSession: false,
        reason: "Open skfiy to resume interval checks."
      },
      monitors: []
    }),
    stopAutomationMonitorRun: vi.fn<DesktopApi["stopAutomationMonitorRun"]>().mockResolvedValue({
      schemaVersion: 1,
      generatedAt: new Date(0).toISOString(),
      activeCount: 0,
      attentionCount: 0,
      schedulerInactiveCount: 0,
      scheduler: {
        state: "inactive",
        scope: "app-process",
        owner: "skfiy",
        activeTimerCount: 0,
        mutatesSession: false,
        reason: "Open skfiy to resume interval checks."
      },
      monitors: []
    }),
    setAutomationMonitorEnabled: vi.fn<DesktopApi["setAutomationMonitorEnabled"]>().mockResolvedValue({
      schemaVersion: 1,
      generatedAt: new Date(0).toISOString(),
      activeCount: 0,
      attentionCount: 0,
      schedulerInactiveCount: 0,
      scheduler: {
        state: "inactive",
        scope: "app-process",
        owner: "skfiy",
        activeTimerCount: 0,
        mutatesSession: false,
        reason: "Open skfiy to resume interval checks."
      },
      monitors: []
    }),
    deleteAutomationMonitor: vi.fn<DesktopApi["deleteAutomationMonitor"]>().mockResolvedValue({
      schemaVersion: 1,
      generatedAt: new Date(0).toISOString(),
      activeCount: 0,
      attentionCount: 0,
      schedulerInactiveCount: 0,
      scheduler: {
        state: "inactive",
        scope: "app-process",
        owner: "skfiy",
        activeTimerCount: 0,
        mutatesSession: false,
        reason: "Open skfiy to resume interval checks."
      },
      monitors: []
    }),
    getRuntimeStatus: vi.fn<DesktopApi["getRuntimeStatus"]>().mockResolvedValue({
      stopTurnHotkey: {
        accelerator: "Control+Alt+Shift+Esc",
        label: "Ctrl Opt Shift Esc",
        registered: true
      }
    }),
    notifyPetAttention: vi.fn<DesktopApi["notifyPetAttention"]>().mockResolvedValue(undefined),
    getPetSkin: vi.fn<DesktopApi["getPetSkin"]>().mockResolvedValue(null),
    getPetSkinState: vi.fn<DesktopApi["getPetSkinState"]>().mockResolvedValue({
      selectedSkinId: "skfiy-black-cat",
      installedSkin: null
    }),
    beginPetSkinImport: vi.fn<DesktopApi["beginPetSkinImport"]>().mockResolvedValue({
      result: "cancelled"
    }),
    confirmPetSkinImport: vi.fn<DesktopApi["confirmPetSkinImport"]>().mockResolvedValue({
      result: "blocked",
      reason: "unknown-preview",
      message: "皮肤预览已失效，请重新选择本地图片。"
    }),
    cancelPetSkinImport: vi.fn<DesktopApi["cancelPetSkinImport"]>().mockResolvedValue({
      result: "cancelled"
    }),
    selectPetSkin: vi.fn<DesktopApi["selectPetSkin"]>().mockResolvedValue({
      result: "blocked",
      reason: "selection-unavailable",
      message: "此皮肤当前不可用。"
    }),
    resetPetSkin: vi.fn<DesktopApi["resetPetSkin"]>().mockResolvedValue({
      result: "reset",
      state: {
        selectedSkinId: "skfiy-black-cat",
        installedSkin: null
      }
    }),
    getWindowBounds: vi.fn<DesktopApi["getWindowBounds"]>().mockResolvedValue({
      x: 100,
      y: 100,
      width: 90,
      height: 66
    }),
    moveWindowBy: vi.fn<DesktopApi["moveWindowBy"]>(),
    setWindowMode: vi.fn<DesktopApi["setWindowMode"]>().mockResolvedValue(null),
    onPetWindowLayoutInvalidated: vi.fn((callback: () => void) => {
      emitPetWindowLayoutInvalidated = callback;
      return vi.fn();
    }),
    onStopTurnHotkey: vi.fn((callback: () => void) => {
      emitStopTurnHotkey = callback;
      return vi.fn();
    }),
    onTaskEvent: vi.fn((callback: (event: TaskEvent) => void) => {
      emitTaskEvent = callback;
      return vi.fn();
    }),
    onConversationHistoryChanged: vi.fn((callback: (snapshot: ConversationHistorySnapshot) => void) => {
      emitConversationHistoryChanged = callback;
      return vi.fn();
    }),
    onBrowserContextSourceChanged: vi.fn((callback: (snapshot: BrowserContextSourceSnapshot) => void) => {
      emitBrowserContextSourceChanged = callback;
      return vi.fn();
    })
  } satisfies DesktopApi;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("App", () => {
  it("hydrates Task Control after a renderer refresh", async () => {
    const api = window.skfiy as DesktopApi & {
      getTaskControl: () => Promise<TaskControlSnapshot | null>;
    };
    api.getTaskControl = vi.fn().mockResolvedValue(createTaskControlFixture({
      phase: "waiting",
      status: "waiting",
      sideEffectState: "none"
    }));

    render(<App />);

    const card = await screen.findByLabelText("Computer Use task control");
    expect(card).toHaveAttribute("data-phase", "waiting");
    expect(card).toHaveTextContent("Ghostty");
    expect(api.getTaskControl).toHaveBeenCalledTimes(1);
  });

  it("moves focus from the composer to a newly arrived plan-bound approval", async () => {
    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    const composer = screen.getByRole("textbox", { name: /ask skfiy/i });
    await waitFor(() => expect(composer).toHaveFocus());

    act(() => emitTaskEvent({
      status: "approval_required",
      taskControl: createTaskControlApprovalFixture()
    } as TaskEvent));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Approve task plan" })).toHaveFocus();
    });
    expect(screen.getByRole("status", { name: "Task status" })).toHaveAttribute(
      "aria-live",
      "off"
    );
    expect(within(screen.getByLabelText("Computer Use task control")).getByRole("status"))
      .toHaveAttribute("aria-live", "polite");
    expect(composer).not.toBeInTheDocument();
  });

  it("does not steal approval focus from another still-available control", async () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    pet.focus();
    expect(pet).toHaveFocus();
    act(() => emitTaskEvent({
      status: "approval_required",
      taskControl: createTaskControlApprovalFixture()
    } as TaskEvent));

    expect(await screen.findByRole("button", { name: "Approve task plan" })).toBeEnabled();
    expect(pet).toHaveFocus();
  });

  it("keeps keyboard focus continuous from approval through execution and terminal replay", async () => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "approval_required",
      taskControl: createTaskControlApprovalFixture()
    } as TaskEvent));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Approve task plan" })).toHaveFocus();
    });

    act(() => emitTaskEvent({
      status: "executing",
      taskControl: createTaskControlFixture()
    } as TaskEvent));
    await waitFor(() => expect(screen.getByRole("button", { name: "Stop task" })).toHaveFocus());

    act(() => emitTaskEvent({
      status: "completed",
      taskControl: createTaskControlFixture({
        phase: "terminal",
        status: "completed",
        outcome: "completed",
        replayAvailable: true
      })
    } as TaskEvent));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Open task replay" })).toHaveFocus();
    });
  });

  it.each([
    {
      label: "first recovery action",
      snapshot: createTaskControlFixture({
        phase: "terminal",
        status: "failed",
        outcome: "failed",
        executionPlanId: "plan-1",
        failureStage: "verification",
        recoveryActions: ["retry_verification", "revise_plan"],
        recoveryDescriptors: [
          createTaskControlRecoveryDescriptor("retry_verification"),
          createTaskControlRecoveryDescriptor("revise_plan")
        ]
      }),
      target: "Prepare verification retry"
    },
    {
      label: "card fallback",
      snapshot: createTaskControlFixture({
        phase: "terminal",
        status: "user_denied",
        outcome: "user_denied"
      }),
      target: "Computer Use task control"
    }
  ])("moves terminal focus to the $label when replay is unavailable", async ({ snapshot, target }) => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "executing",
      taskControl: createTaskControlFixture()
    } as TaskEvent));
    screen.getByRole("button", { name: "Stop task" }).focus();
    act(() => emitTaskEvent({
      status: snapshot.status === "user_denied" ? "denied" : "failed",
      taskControl: snapshot
    } as TaskEvent));

    const focusTarget = target === "Computer Use task control"
      ? screen.getByLabelText(target)
      : screen.getByRole("button", { name: target });
    await waitFor(() => expect(focusTarget).toHaveFocus());
  });

  it("uses Escape from approval once and waits for the authoritative terminal snapshot", async () => {
    const api = window.skfiy as DesktopApi;
    render(<App />);

    act(() => emitTaskEvent({
      status: "approval_required",
      taskControl: createTaskControlApprovalFixture()
    } as TaskEvent));
    const approve = await screen.findByRole("button", { name: "Approve task plan" });
    await waitFor(() => expect(approve).toHaveFocus());

    fireEvent.keyDown(approve, { key: "Escape" });
    fireEvent.keyDown(approve, { key: "Escape" });

    expect(api.stopTask).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Computer Use task control")).toHaveAttribute(
      "data-status",
      "approval_required"
    );
    expect(screen.getByRole("button", { name: "Stopping task" })).toBeDisabled();

    act(() => emitTaskEvent({
      status: "cancelled",
      taskControl: createTaskControlFixture({
        phase: "terminal",
        status: "cancelled",
        outcome: "cancelled",
        replayAvailable: true
      })
    } as TaskEvent));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Open task replay" })).toHaveFocus();
    });
  });

  it("hydrates the bound Finder preview before enabling its decision controls", async () => {
    const finderPlanPreview = {
      rootPath: "/Users/tester/Private/Downloads",
      operationCount: 2,
      destructiveOperationCount: 0,
      createFolders: ["Images"],
      moveFiles: [{
        from: "/Users/tester/Private/Downloads/photo.png",
        to: "/Users/tester/Private/Downloads/Images/photo.png"
      }]
    };
    const snapshot = createTaskControlApprovalFixture({
      gate: "finder-plan",
      finderPlanPreview
    });
    snapshot.plan = {
      ...snapshot.plan,
      route: "finder",
      appName: "Finder",
      target: "Selected Finder folder"
    };
    const api = window.skfiy as DesktopApi;
    api.getTaskControl = vi.fn().mockResolvedValue(snapshot);

    render(<App />);

    expect(await screen.findByLabelText("Finder plan preview")).toHaveTextContent(
      "photo.png -> Images/photo.png"
    );
    expect(screen.getByRole("button", { name: "Approve task plan" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Approve task plan" }));
    expect(api.approveTask).toHaveBeenCalledWith({
      executionId: snapshot.executionId,
      planId: snapshot.approval?.planId
    });
  });

  it("reprepares Finder collisions separately and approves only the new plan id", async () => {
    const unresolvedPreview = {
      rootPath: "/Users/tester/Private/Downloads",
      operationCount: 1,
      destructiveOperationCount: 0,
      itemCount: 1,
      collisionPolicy: "cancel" as const,
      collisionCount: 1,
      skippedItemCount: 0,
      replacementCount: 0,
      createFolders: [],
      moveFiles: [{
        operationId: "finder-op-0001",
        from: "/Users/tester/Private/Downloads/photo.png",
        requestedTo: "/Users/tester/Private/Downloads/Images/photo.png",
        to: "/Users/tester/Private/Downloads/Images/photo.png",
        resolution: "unresolved" as const
      }],
      collisions: [{
        operationId: "finder-op-0001",
        from: "/Users/tester/Private/Downloads/photo.png",
        requestedTo: "/Users/tester/Private/Downloads/Images/photo.png",
        resolution: "unresolved" as const,
        replaceEligible: true
      }]
    };
    const snapshot = createTaskControlApprovalFixture({
      gate: "finder-plan",
      finderPlanPreview: unresolvedPreview
    });
    snapshot.plan = { ...snapshot.plan, route: "finder", appName: "Finder" };
    const api = window.skfiy as DesktopApi;
    api.getTaskControl = vi.fn().mockResolvedValue(snapshot);

    render(<App />);

    expect(await screen.findByRole("button", { name: "Approve task plan" })).toBeDisabled();
    const renamePolicy = screen.getByRole("radio", { name: "Keep both (rename)" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "Skip existing" })).toHaveFocus());
    fireEvent.click(renamePolicy);
    expect(api.selectFinderCollisionPolicy).toHaveBeenCalledWith({
      executionId: snapshot.executionId,
      planId: snapshot.approval?.planId,
      policy: "rename"
    });
    fireEvent.click(screen.getByRole("radio", { name: "Skip existing" }));
    expect(api.selectFinderCollisionPolicy).toHaveBeenCalledTimes(1);

    const renamedSnapshot = structuredClone(snapshot);
    renamedSnapshot.executionPlanId = `${snapshot.plan.planId}:rename`;
    renamedSnapshot.approval!.planId = `${snapshot.plan.planId}:rename`;
    renamedSnapshot.approval!.finderPlanPreview = {
      ...unresolvedPreview,
      collisionPolicy: "rename",
      collisions: [{
        ...unresolvedPreview.collisions[0],
        resolution: "rename",
        resolvedTo: "/Users/tester/Private/Downloads/Images/photo (1).png"
      }],
      moveFiles: [{
        ...unresolvedPreview.moveFiles[0],
        resolution: "rename",
        to: "/Users/tester/Private/Downloads/Images/photo (1).png"
      }]
    };
    act(() => emitTaskEvent({ status: "approval_required", taskControl: renamedSnapshot } as TaskEvent));

    expect(screen.getByRole("button", { name: "Approve task plan" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Approve task plan" }));
    expect(api.approveTask).toHaveBeenCalledWith({
      executionId: renamedSnapshot.executionId,
      planId: renamedSnapshot.approval?.planId
    });
  });

  it("shows completed and failed Finder items beside a terminal Task Control card", async () => {
    render(<App />);
    const finderExecutionReport = {
      schemaVersion: 1 as const,
      outcome: "partial" as const,
      counts: { planned: 3, completed: 1, failed: 1, skipped: 0, notRun: 1 },
      completedItems: [{
        operationId: "finder-op-0001",
        kind: "create_folder" as const,
        destinationRelativePath: "Images"
      }],
      failedItems: [{
        operationId: "finder-op-0002",
        kind: "move_file" as const,
        sourceRelativePath: "photo.png",
        destinationRelativePath: "Images/photo.png",
        failureCode: "collision" as const
      }],
      omittedItems: { completed: 0, failed: 0 }
    };
    const taskControl = createTaskControlFixture({
      phase: "terminal",
      status: "failed",
      outcome: "failed",
      replayAvailable: true
    });
    taskControl.plan = { ...taskControl.plan, route: "finder", appName: "Finder" };

    act(() => emitTaskEvent({
      status: "failed",
      taskControl,
      finderExecutionReport
    }));

    const report = await screen.findByLabelText("Finder execution report");
    expect(report).toHaveTextContent("partial: 1 completed, 1 failed");
    expect(screen.getByLabelText("Finder completed items")).toHaveTextContent("Images");
    expect(screen.getByLabelText("Finder failed items"))
      .toHaveTextContent("Images/photo.png · collision");
    expect(report).not.toHaveTextContent("/Users/");
  });

  it("does not let a late hydration response replace a newer task event", async () => {
    let resolveHydration: (snapshot: TaskControlSnapshot | null) => void = () => undefined;
    const api = window.skfiy as DesktopApi;
    api.getTaskControl = vi.fn(() => new Promise<TaskControlSnapshot | null>((resolve) => {
      resolveHydration = resolve;
    }));

    render(<App />);
    act(() => emitTaskEvent({ status: "completed", message: "Newer task event" }));
    await act(async () => resolveHydration(createTaskControlFixture()));

    expect(screen.getByText("Newer task event")).toBeInTheDocument();
    expect(screen.queryByLabelText("Computer Use task control")).not.toBeInTheDocument();
  });

  it("waits for an authoritative Task Control event before showing a stopped result", async () => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "executing",
      message: "Running the approved action.",
      taskControl: createTaskControlFixture()
    } as TaskEvent));
    fireEvent.click(screen.getByRole("button", { name: "Stop task" }));

    expect((window.skfiy as DesktopApi).stopTask).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Computer Use task control")).toHaveAttribute(
      "data-status",
      "executing"
    );
    expect(screen.queryByText("cancelled")).not.toBeInTheDocument();

    act(() => emitTaskEvent({
      status: "cancelled",
      message: "Task stopped. Dispatched or completed actions, if any, were not undone.",
      taskControl: createTaskControlFixture({
        phase: "terminal",
        status: "cancelled",
        outcome: "cancelled",
        message: "Task stopped. Dispatched or completed actions, if any, were not undone.",
        replayAvailable: true
      })
    } as TaskEvent));

    expect(screen.getByLabelText("Computer Use task control")).toHaveAttribute(
      "data-status",
      "cancelled"
    );
    expect(screen.getByLabelText("Task Control completion summary")).toHaveTextContent(
      /were not undone/
    );
  });

  it("keeps a plan-bound approval visible when the approval request fails", async () => {
    const api = window.skfiy as DesktopApi;
    api.approveTask = vi.fn().mockRejectedValue(new Error("approval IPC failed"));
    render(<App />);

    act(() => emitTaskEvent({
      status: "approval_required",
      message: "Review this plan.",
      taskControl: createTaskControlApprovalFixture()
    } as TaskEvent));
    fireEvent.click(screen.getByRole("button", { name: "Approve task plan" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Approval request failed");
    expect(screen.getByLabelText("Computer Use task control")).toHaveAttribute(
      "data-status",
      "approval_required"
    );
  });

  it("keeps active Task Control authoritative when an unrelated raw failure arrives", () => {
    const snapshot = createTaskControlApprovalFixture();
    render(<App />);

    act(() => emitTaskEvent({
      status: "approval_required",
      message: "Review this plan.",
      taskControl: snapshot
    } as TaskEvent));
    act(() => emitTaskEvent({
      status: "failed",
      message: "A settings readiness check failed."
    }));

    const card = screen.getByLabelText("Computer Use task control");
    expect(card).toHaveAttribute("data-status", "approval_required");
    expect(card).toHaveTextContent("Running the approved action.");
    expect(screen.getByRole("button", { name: "Approve task plan" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Stop task" })).toBeEnabled();
    expect(screen.queryByText("A settings readiness check failed.")).not.toBeInTheDocument();
  });

  it("serializes plan decisions and sends the exact displayed binding", async () => {
    let finishApproval: (() => void) | undefined;
    const api = window.skfiy as DesktopApi;
    api.approveTask = vi.fn(() => new Promise<void>((resolve) => {
      finishApproval = resolve;
    }));
    const snapshot = createTaskControlApprovalFixture();
    render(<App />);

    act(() => emitTaskEvent({
      status: "approval_required",
      message: "Review this plan.",
      taskControl: snapshot
    } as TaskEvent));
    const approve = screen.getByRole("button", { name: "Approve task plan" });
    const deny = screen.getByRole("button", { name: "Deny task plan" });
    act(() => {
      approve.click();
      approve.click();
      deny.click();
    });

    expect(api.approveTask).toHaveBeenCalledTimes(1);
    expect(api.approveTask).toHaveBeenCalledWith({
      executionId: snapshot.executionId,
      planId: snapshot.approval?.planId
    });
    expect(api.denyTask).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Task Control actions")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Approve task plan" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Deny task plan" })).toBeDisabled();

    await act(async () => finishApproval?.());
  });

  it("rejects a stale approval click after a newer bound snapshot arrives", () => {
    const api = window.skfiy as DesktopApi;
    const first = createTaskControlApprovalFixture();
    const second = createTaskControlApprovalFixture();
    second.executionId = "execution-2";
    second.plan = { ...second.plan, planId: "plan-2", target: "new-target" };
    second.approval = { gate: "action-plan", planId: "plan-2" };
    render(<App />);

    act(() => emitTaskEvent({
      status: "approval_required",
      taskControl: first
    } as TaskEvent));
    const staleApprove = screen.getByRole("button", { name: "Approve task plan" });

    act(() => {
      emitTaskEvent({ status: "approval_required", taskControl: second } as TaskEvent);
      staleApprove.click();
    });

    expect(api.approveTask).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("This approval is stale and was not sent");
    expect(screen.getByLabelText("Computer Use task control")).toHaveTextContent("new-target");
  });

  it("rejects a stale recovery click before calling the preparation IPC", () => {
    const api = window.skfiy as DesktopApi;
    const firstDescriptor = createTaskControlRecoveryDescriptor("revise_plan");
    const secondDescriptor = createTaskControlRecoveryDescriptor("revise_plan", {
      recoveryId: "task-recovery-revise-next",
      executionId: "execution-2",
      planId: "plan-2"
    });
    const secondSnapshot = createTaskControlRecoveryFixture([secondDescriptor]);
    render(<App />);

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([firstDescriptor])
    } as TaskEvent));
    const staleRecovery = screen.getByRole("button", { name: "Prepare plan revision" });

    act(() => {
      emitTaskEvent({
        status: "failed",
        taskControl: {
          ...secondSnapshot,
          plan: { ...secondSnapshot.plan, target: "new-target" }
        }
      } as TaskEvent);
      staleRecovery.click();
    });

    expect(api.prepareTaskRecovery).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("recovery option is stale");
    expect(screen.getByLabelText("Computer Use task control")).toHaveTextContent("new-target");
  });

  it("keeps rejected recovery on the card with focus and no draft", async () => {
    const descriptor = createTaskControlRecoveryDescriptor("revise_plan");
    const api = window.skfiy as DesktopApi;
    vi.mocked(api.prepareTaskRecovery).mockResolvedValue({
      state: "rejected",
      code: "recovery-stale-execution",
      message: "The recovery request is stale."
    });
    render(<App />);

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([descriptor])
    } as TaskEvent));
    const recovery = screen.getByRole("button", { name: "Prepare plan revision" });
    await waitFor(() => expect(recovery).toHaveFocus());
    fireEvent.click(recovery);

    expect(await screen.findByRole("alert")).toHaveTextContent("recovery request is stale");
    expect(recovery).toHaveFocus();
    expect(screen.queryByRole("textbox", { name: /ask skfiy/i })).not.toBeInTheDocument();
    expect(api.runCommand).not.toHaveBeenCalled();
  });

  it("ignores a late recovery response after a newer execution without stealing focus", async () => {
    const firstDescriptor = createTaskControlRecoveryDescriptor("revise_plan");
    const secondDescriptor = createTaskControlRecoveryDescriptor("revise_plan", {
      recoveryId: "task-recovery-revise-next",
      executionId: "execution-2",
      planId: "plan-2"
    });
    const secondSnapshot = createTaskControlRecoveryFixture([secondDescriptor]);
    const api = window.skfiy as DesktopApi;
    let resolvePreparation: (result: TaskControlRecoveryPreparationResult) => void = () => undefined;
    api.prepareTaskRecovery = vi.fn<DesktopApi["prepareTaskRecovery"]>(() =>
      new Promise<TaskControlRecoveryPreparationResult>((resolve) => {
      resolvePreparation = resolve;
      }));
    render(<App />);

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([firstDescriptor])
    } as TaskEvent));
    fireEvent.click(screen.getByRole("button", { name: "Prepare plan revision" }));

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: {
        ...secondSnapshot,
        plan: { ...secondSnapshot.plan, target: "new-target" }
      }
    } as TaskEvent));
    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    pet.focus();

    await act(async () => resolvePreparation({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared old recovery. No Computer Use action has run.",
      descriptor: firstDescriptor,
      draft: "This stale draft must never appear."
    }));

    expect(screen.getByLabelText("Computer Use task control")).toHaveTextContent("new-target");
    expect(screen.queryByLabelText("Prepared Task Control recovery")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /ask skfiy/i })).not.toBeInTheDocument();
    expect(pet).toHaveFocus();
    expect(api.runCommand).not.toHaveBeenCalled();
  });

  it("moves recovery focus to a newer terminal execution when the old control is replaced", async () => {
    const firstDescriptor = createTaskControlRecoveryDescriptor("revise_plan");
    const secondDescriptor = createTaskControlRecoveryDescriptor("revise_plan", {
      recoveryId: "task-recovery-revise-next",
      executionId: "execution-2",
      planId: "plan-2"
    });
    const api = window.skfiy as DesktopApi;
    let resolvePreparation: (result: TaskControlRecoveryPreparationResult) => void = () => undefined;
    api.prepareTaskRecovery = vi.fn<DesktopApi["prepareTaskRecovery"]>(() =>
      new Promise<TaskControlRecoveryPreparationResult>((resolve) => {
        resolvePreparation = resolve;
      }));
    render(<App />);

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([firstDescriptor])
    } as TaskEvent));
    const oldRecovery = screen.getByRole("button", { name: "Prepare plan revision" });
    oldRecovery.focus();
    fireEvent.click(oldRecovery);

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([secondDescriptor])
    } as TaskEvent));

    const currentRecovery = screen.getByRole("button", { name: "Prepare plan revision" });
    expect(currentRecovery).not.toBe(oldRecovery);
    await waitFor(() => expect(currentRecovery).toHaveFocus());
    expect(api.prepareTaskRecovery).toHaveBeenCalledTimes(1);

    await act(async () => resolvePreparation({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared old recovery. No Computer Use action has run.",
      descriptor: firstDescriptor,
      draft: "This stale draft must never appear."
    }));
    expect(currentRecovery).toHaveFocus();
    expect(screen.queryByLabelText("Prepared Task Control recovery")).not.toBeInTheDocument();
  });

  it("keeps draft-only preparation visible when focus moved away from Task Control", async () => {
    const descriptor = createTaskControlRecoveryDescriptor("revise_plan");
    const api = window.skfiy as DesktopApi;
    let resolvePreparation: (result: TaskControlRecoveryPreparationResult) => void = () => undefined;
    api.prepareTaskRecovery = vi.fn<DesktopApi["prepareTaskRecovery"]>(() =>
      new Promise<TaskControlRecoveryPreparationResult>((resolve) => {
        resolvePreparation = resolve;
      }));
    render(<App />);

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([descriptor])
    } as TaskEvent));
    fireEvent.click(screen.getByRole("button", { name: "Prepare plan revision" }));
    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    pet.focus();

    await act(async () => resolvePreparation({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared a bounded plan revision draft. No Computer Use action has run.",
      descriptor,
      draft: "Review this bounded recovery draft before sending it."
    }));

    expect(pet).toHaveFocus();
    expect(screen.getByLabelText("Computer Use task control")).toHaveTextContent(
      "No Computer Use action has run"
    );
    expect(screen.queryByLabelText("Prepared Task Control recovery")).not.toBeInTheDocument();

    fireEvent.click(pet);
    expect(await screen.findByLabelText("Prepared Task Control recovery")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /ask skfiy/i })).toHaveValue(
      "Review this bounded recovery draft before sending it."
    );
    expect(api.runCommand).not.toHaveBeenCalled();
  });

  it("uses the main-prepared recovery draft without replaying the mutation", async () => {
    const descriptor = createTaskControlRecoveryDescriptor("revise_plan");
    const api = window.skfiy as DesktopApi;
    vi.mocked(api.prepareTaskRecovery).mockResolvedValue({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared a bounded plan revision draft. No Computer Use action has run.",
      descriptor,
      draft: "Revise the exact failed Ghostty plan before taking any action."
    });
    render(<App />);

    act(() => emitTaskEvent({
      status: "failed",
      message: "Verification did not pass.",
      taskControl: createTaskControlFixture({
        phase: "terminal",
        status: "failed",
        outcome: "failed",
        message: "Verification did not pass.",
        replayAvailable: true,
        executionPlanId: descriptor.planId,
        failureStage: descriptor.failureStage,
        recoveryActions: [descriptor.action],
        recoveryDescriptors: [descriptor]
      })
    } as TaskEvent));

    fireEvent.click(screen.getByRole("button", { name: "Prepare plan revision" }));

    const composer = await screen.findByRole("textbox", { name: /ask skfiy/i });
    expect(composer).toHaveValue(
      "Revise the exact failed Ghostty plan before taking any action."
    );
    await waitFor(() => expect(composer).toHaveFocus());
    expect(api.prepareTaskRecovery).toHaveBeenCalledWith({
      recoveryId: descriptor.recoveryId,
      action: descriptor.action,
      executionId: descriptor.executionId,
      planId: descriptor.planId,
      route: descriptor.route,
      outcome: descriptor.outcome,
      failureStage: descriptor.failureStage
    });
    expect(screen.getByLabelText("Prepared Task Control recovery")).toHaveTextContent(
      "no Computer Use action has run"
    );
    expect(composer).toHaveAttribute("aria-describedby", "skfiy-prepared-task-recovery-note");
    expect(screen.getByRole("button", { name: "发送给 skfiy" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "展开 Browser Context 来源" })).toBeDisabled();

    fireEvent.keyDown(composer, { key: "Enter", shiftKey: false });
    expect(api.runCommand).not.toHaveBeenCalled();

    fireEvent.change(composer, {
      target: { value: "Use these edited notes as a separate request." }
    });
    fireEvent.click(screen.getByRole("button", { name: "Use as new request" }));

    expect(screen.queryByLabelText("Prepared Task Control recovery")).not.toBeInTheDocument();
    expect(composer).toHaveValue("Use these edited notes as a separate request.");
    expect(screen.getByRole("button", { name: "发送给 skfiy" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "展开 Browser Context 来源" })).toBeEnabled();
    expect(api.runCommand).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));
    expect(api.runCommand).toHaveBeenCalledWith(
      "Use these edited notes as a separate request.",
      { mode: "active" }
    );
  });

  it("keeps prepare-only recovery on the card and serializes duplicate activation", async () => {
    const descriptor = createTaskControlRecoveryDescriptor("retry_verification");
    const api = window.skfiy as DesktopApi;
    let resolvePreparation: (result: TaskControlRecoveryPreparationResult) => void = () => undefined;
    api.prepareTaskRecovery = vi.fn<DesktopApi["prepareTaskRecovery"]>(() =>
      new Promise<TaskControlRecoveryPreparationResult>((resolve) => {
      resolvePreparation = resolve;
      }));
    render(<App />);

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([descriptor], { replayAvailable: true })
    } as TaskEvent));

    const recovery = screen.getByRole("button", { name: "Prepare verification retry" });
    recovery.focus();
    expect(recovery).toHaveFocus();
    fireEvent.click(recovery);
    fireEvent.click(recovery);

    expect(api.prepareTaskRecovery).toHaveBeenCalledTimes(1);
    expect(api.prepareTaskRecovery).toHaveBeenCalledWith({
      recoveryId: descriptor.recoveryId,
      action: descriptor.action,
      executionId: descriptor.executionId,
      planId: descriptor.planId,
      route: descriptor.route,
      outcome: descriptor.outcome,
      failureStage: descriptor.failureStage
    });
    expect(recovery).toHaveAttribute("aria-disabled", "true");
    expect(recovery).toHaveFocus();

    await act(async () => resolvePreparation({
      state: "prepared",
      code: "recovery-prepared",
      message: "Verification recovery is ready.",
      descriptor
    }));

    expect(screen.getByLabelText("Computer Use task control")).toHaveTextContent(
      "No Computer Use action has run"
    );
    expect(recovery).toHaveFocus();
    expect(screen.queryByRole("textbox", { name: /ask skfiy/i })).not.toBeInTheDocument();
    expect(api.runCommand).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Open task replay" }));
    expect(await screen.findByRole("region", { name: "本地回放" })).toBeInTheDocument();
    expect(screen.getByLabelText("Computer Use task control")).toHaveTextContent(
      "Verification recovery is ready"
    );

    const nextDescriptor = createTaskControlRecoveryDescriptor("retry_verification", {
      recoveryId: "task-recovery-verification-next",
      executionId: "execution-2",
      planId: "plan-2"
    });
    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([nextDescriptor])
    } as TaskEvent));
    expect(screen.queryByText(/Verification recovery is ready/)).not.toBeInTheDocument();
  });

  it("dispatches a prepared stage only after a distinct second activation", async () => {
    const descriptor = createTaskControlRecoveryDescriptor("retry_verification");
    const api = window.skfiy as DesktopApi;
    vi.mocked(api.prepareTaskRecovery).mockResolvedValue({
      state: "prepared",
      code: "recovery-prepared",
      message: "Verification recovery is ready.",
      descriptor
    });
    let resolveDispatch: (result: TaskControlRecoveryDispatchResult) => void = () => undefined;
    api.dispatchTaskRecovery = vi.fn<DesktopApi["dispatchTaskRecovery"]>(() =>
      new Promise<TaskControlRecoveryDispatchResult>((resolve) => {
        resolveDispatch = resolve;
      }));
    render(<App />);

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([descriptor])
    } as TaskEvent));

    fireEvent.click(screen.getByRole("button", { name: "Prepare verification retry" }));

    const runPrepared = await screen.findByRole("button", {
      name: "Run prepared verification retry"
    });
    expect(api.dispatchTaskRecovery).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Computer Use task control")).toHaveTextContent(
      "No Computer Use action has run"
    );

    fireEvent.click(runPrepared);
    fireEvent.click(runPrepared);

    expect(api.dispatchTaskRecovery).toHaveBeenCalledTimes(1);
    expect(api.dispatchTaskRecovery).toHaveBeenCalledWith({
      recoveryId: descriptor.recoveryId,
      action: descriptor.action,
      executionId: descriptor.executionId,
      planId: descriptor.planId,
      route: descriptor.route,
      outcome: descriptor.outcome,
      failureStage: descriptor.failureStage
    });
    expect(runPrepared).toHaveAttribute("aria-disabled", "true");
    expect(api.runCommand).not.toHaveBeenCalled();

    await act(async () => resolveDispatch({
      state: "dispatched",
      code: "recovery-dispatched",
      message: "Started the bound read-only verification recovery.",
      descriptor,
      recoveryExecutionId: "execution-1:recovery-verification"
    }));

    expect(screen.queryByRole("button", {
      name: "Run prepared verification retry"
    })).not.toBeInTheDocument();
    expect(api.runCommand).not.toHaveBeenCalled();
  });

  it("preserves an existing composer draft when preparing Task Control recovery", async () => {
    const descriptor = createTaskControlRecoveryDescriptor("retry_verification");
    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    const composer = screen.getByRole("textbox", { name: /ask skfiy/i });
    fireEvent.change(composer, { target: { value: "Keep this unfinished thought." } });

    act(() => emitTaskEvent({
      status: "failed",
      message: "Verification did not pass.",
      taskControl: createTaskControlFixture({
        phase: "terminal",
        status: "failed",
        outcome: "failed",
        message: "Verification did not pass.",
        executionPlanId: descriptor.planId,
        failureStage: descriptor.failureStage,
        recoveryActions: [descriptor.action],
        recoveryDescriptors: [descriptor]
      })
    } as TaskEvent));

    fireEvent.click(screen.getByRole("button", { name: "Prepare verification retry" }));

    const preservedComposer = screen.getByRole("textbox", { name: /ask skfiy/i });
    expect(preservedComposer).toHaveValue("Keep this unfinished thought.");
    await waitFor(() => expect(preservedComposer).toHaveFocus());
    expect(screen.getByText(/已有草稿，未覆盖/)).toBeInTheDocument();
    expect((window.skfiy as DesktopApi).prepareTaskRecovery).not.toHaveBeenCalled();
    expect((window.skfiy as DesktopApi).runCommand).not.toHaveBeenCalled();
  });

  it("preserves a composer draft entered while recovery preparation is pending", async () => {
    const descriptor = createTaskControlRecoveryDescriptor("revise_plan");
    const api = window.skfiy as DesktopApi;
    let resolvePreparation: (result: TaskControlRecoveryPreparationResult) => void = () => undefined;
    api.prepareTaskRecovery = vi.fn<DesktopApi["prepareTaskRecovery"]>(() =>
      new Promise<TaskControlRecoveryPreparationResult>((resolve) => {
        resolvePreparation = resolve;
      }));
    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    act(() => emitTaskEvent({
      status: "idle",
      message: "Execution did not finish.",
      taskControl: createTaskControlRecoveryFixture([descriptor])
    } as TaskEvent));

    const composer = screen.getByRole("textbox", { name: /ask skfiy/i });
    fireEvent.click(screen.getByRole("button", { name: "Prepare plan revision" }));
    fireEvent.change(composer, {
      target: { value: "Keep the draft I wrote while recovery was loading." }
    });
    composer.focus();

    await act(async () => resolvePreparation({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared a bounded plan revision draft. No Computer Use action has run.",
      descriptor,
      draft: "This generated recovery draft must not overwrite user text."
    }));

    const currentComposer = screen.getByRole("textbox", { name: /ask skfiy/i });
    expect(currentComposer).toHaveValue("Keep the draft I wrote while recovery was loading.");
    expect(currentComposer).toHaveFocus();
    expect(screen.queryByLabelText("Prepared Task Control recovery")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Composer changed while recovery was being prepared"
    );
    expect(api.runCommand).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "clears an unedited generated draft",
      editedDraft: undefined,
      expectedDraft: ""
    },
    {
      label: "preserves edited notes",
      editedDraft: "Keep these notes after clearing the recovery binding.",
      expectedDraft: "Keep these notes after clearing the recovery binding."
    }
  ])("$label when explicitly clearing prepared recovery", async ({ editedDraft, expectedDraft }) => {
    const descriptor = createTaskControlRecoveryDescriptor("revise_plan");
    const api = window.skfiy as DesktopApi;
    vi.mocked(api.prepareTaskRecovery).mockResolvedValue({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared a plan revision. No Computer Use action has run.",
      descriptor,
      draft: "Generated recovery draft."
    });
    render(<App />);

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([descriptor])
    } as TaskEvent));
    fireEvent.click(screen.getByRole("button", { name: "Prepare plan revision" }));

    const composer = await screen.findByRole("textbox", { name: /ask skfiy/i });
    if (editedDraft) {
      fireEvent.change(composer, { target: { value: editedDraft } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Clear prepared recovery" }));

    expect(screen.queryByLabelText("Prepared Task Control recovery")).not.toBeInTheDocument();
    expect(composer).toHaveValue(expectedDraft);
    expect(api.runCommand).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "clears generated text",
      editedDraft: undefined,
      expectedDraft: ""
    },
    {
      label: "preserves edited text",
      editedDraft: "Keep my notes when the execution binding changes.",
      expectedDraft: "Keep my notes when the execution binding changes."
    }
  ])("invalidates prepared recovery on a new execution and $label", async ({
    editedDraft,
    expectedDraft
  }) => {
    const firstDescriptor = createTaskControlRecoveryDescriptor("revise_plan");
    const secondDescriptor = createTaskControlRecoveryDescriptor("revise_plan", {
      recoveryId: "task-recovery-revise-next",
      executionId: "execution-2",
      planId: "plan-2"
    });
    const api = window.skfiy as DesktopApi;
    vi.mocked(api.prepareTaskRecovery).mockResolvedValue({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared a plan revision. No Computer Use action has run.",
      descriptor: firstDescriptor,
      draft: "Generated recovery draft."
    });
    render(<App />);

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([firstDescriptor])
    } as TaskEvent));
    fireEvent.click(screen.getByRole("button", { name: "Prepare plan revision" }));
    const composer = await screen.findByRole("textbox", { name: /ask skfiy/i });
    if (editedDraft) fireEvent.change(composer, { target: { value: editedDraft } });

    act(() => emitTaskEvent({
      status: "failed",
      taskControl: createTaskControlRecoveryFixture([secondDescriptor])
    } as TaskEvent));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    expect(screen.queryByLabelText("Prepared Task Control recovery")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /ask skfiy/i })).toHaveValue(expectedDraft);
    expect(api.runCommand).not.toHaveBeenCalled();
  });

  it("focuses readiness details from the Task Control recovery action", async () => {
    const descriptor = createTaskControlRecoveryDescriptor("open_readiness", {
      outcome: "blocked",
      failureStage: "preflight"
    });
    render(<App />);

    act(() => emitTaskEvent({
      status: "blocked",
      taskControl: createTaskControlFixture({
        phase: "terminal",
        status: "blocked",
        outcome: "blocked",
        executionPlanId: descriptor.planId,
        failureStage: descriptor.failureStage,
        recoveryActions: [descriptor.action],
        recoveryDescriptors: [descriptor]
      })
    } as TaskEvent));

    fireEvent.click(screen.getByRole("button", { name: "Open readiness details" }));

    const readiness = await screen.findByLabelText("首次运行就绪检查");
    await waitFor(() => expect(readiness).toHaveFocus());
    expect(readiness).toHaveAttribute("tabindex", "-1");
    expect((window.skfiy as DesktopApi).prepareTaskRecovery).not.toHaveBeenCalled();
  });

  it("does not apply a delayed readiness focus after the user moves elsewhere", async () => {
    const api = window.skfiy as DesktopApi;
    const descriptor = createTaskControlRecoveryDescriptor("open_readiness", {
      outcome: "blocked",
      failureStage: "preflight"
    });
    let resolveReadiness: (
      snapshot: ReturnType<typeof createFirstRunReadinessSnapshot>
    ) => void = () => undefined;
    api.getFirstRunReadiness = vi.fn(() => new Promise<
      ReturnType<typeof createFirstRunReadinessSnapshot>
    >((resolve) => {
      resolveReadiness = resolve;
    }));
    render(<App />);

    act(() => emitTaskEvent({
      status: "blocked",
      taskControl: createTaskControlFixture({
        phase: "terminal",
        status: "blocked",
        outcome: "blocked",
        executionPlanId: descriptor.planId,
        failureStage: descriptor.failureStage,
        recoveryActions: [descriptor.action],
        recoveryDescriptors: [descriptor]
      })
    } as TaskEvent));
    fireEvent.click(screen.getByRole("button", { name: "Open readiness details" }));
    await waitFor(() => expect(api.getFirstRunReadiness).toHaveBeenCalled());

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    pet.focus();
    await act(async () => resolveReadiness(createFirstRunReadinessSnapshot({})));

    expect(await screen.findByLabelText("首次运行就绪检查")).not.toHaveFocus();
    expect(pet).toHaveFocus();
  });

  it("opens the existing detailed replay surface from a terminal Task Control card", async () => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "completed",
      message: "Task completed and verified.",
      taskControl: createTaskControlFixture({
        phase: "terminal",
        status: "completed",
        outcome: "completed",
        message: "Task completed and verified.",
        sideEffectState: "occurred",
        replayAvailable: true
      })
    } as TaskEvent));

    fireEvent.click(screen.getByRole("button", { name: "Open task replay" }));

    expect(screen.getByLabelText("skfiy settings")).toBeInTheDocument();
    const replay = await screen.findByRole("region", { name: "本地回放" });
    await waitFor(() => expect(replay).toHaveFocus());
    expect(replay).toHaveAttribute("tabindex", "-1");
    expect((window.skfiy as DesktopApi).getTurnReplay).toHaveBeenCalled();
  });

  it("preserves prepared recovery source and draft through navigation, pet clicks, and drag", async () => {
    const revise = createTaskControlRecoveryDescriptor("revise_plan", {
      failureStage: "observation"
    });
    const readiness = createTaskControlRecoveryDescriptor("open_readiness", {
      failureStage: "observation"
    });
    const snapshot = createTaskControlRecoveryFixture([revise, readiness], {
      replayAvailable: true,
      message: "Observation failed for preserved-target."
    });
    snapshot.plan = { ...snapshot.plan, target: "preserved-target" };
    const api = window.skfiy as DesktopApi;
    vi.mocked(api.prepareTaskRecovery).mockResolvedValue({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared a plan revision. No Computer Use action has run.",
      descriptor: revise,
      draft: "Prepared draft that must survive panel navigation."
    });
    render(<App />);

    act(() => emitTaskEvent({ status: "failed", taskControl: snapshot } as TaskEvent));
    fireEvent.click(screen.getByRole("button", { name: "Prepare plan revision" }));
    expect(await screen.findByRole("textbox", { name: /ask skfiy/i })).toHaveValue(
      "Prepared draft that must survive panel navigation."
    );

    fireEvent.click(screen.getByRole("button", { name: "Open readiness details" }));
    expect(await screen.findByLabelText("首次运行就绪检查")).toBeInTheDocument();
    expect(screen.getByLabelText("Computer Use task control")).toHaveTextContent(
      "preserved-target"
    );

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    fireEvent.click(pet);
    expect(await screen.findByLabelText("Prepared Task Control recovery")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /ask skfiy/i })).toHaveValue(
      "Prepared draft that must survive panel navigation."
    );

    fireEvent.click(screen.getByRole("button", { name: "Open task replay" }));
    expect(await screen.findByRole("region", { name: "本地回放" })).toBeInTheDocument();
    fireEvent.click(pet);
    expect(await screen.findByLabelText("Prepared Task Control recovery")).toBeInTheDocument();

    fireEvent.pointerDown(pet, { button: 0, pointerId: 44, screenX: 100, screenY: 100 });
    fireEvent.pointerMove(pet, { pointerId: 44, screenX: 112, screenY: 112 });
    fireEvent.pointerUp(pet, { pointerId: 44, screenX: 112, screenY: 112 });
    expect(screen.queryByLabelText("Prepared Task Control recovery")).not.toBeInTheDocument();

    fireEvent.click(pet);
    expect(screen.queryByLabelText("Prepared Task Control recovery")).not.toBeInTheDocument();
    fireEvent.click(pet);

    expect(await screen.findByLabelText("Prepared Task Control recovery")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /ask skfiy/i })).toHaveValue(
      "Prepared draft that must survive panel navigation."
    );
    expect(screen.getByLabelText("Computer Use task control")).toHaveTextContent(
      "preserved-target"
    );
    expect(screen.getByRole("button", { name: "Open task replay" })).toBeInTheDocument();
    expect(api.runCommand).not.toHaveBeenCalled();
  });

  it("starts as a provider-neutral pet overlay with controls tucked away", () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    expect(pet).toBeInTheDocument();
    expect(pet).toHaveAttribute("data-pet-skin", "skfiy-black-cat");
    expect(pet).toHaveAttribute("data-atlas-state", "idle");
    expect(pet).toHaveAttribute("data-frame-count", "6");
    expect(pet.getAttribute("style")).toContain("--pet-frame-width: 192px");
    expect(pet).toHaveAttribute("data-agent-entry", "left-click");
    expect(pet).toHaveAttribute("data-settings-entry", "right-click");
    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Idle");
    expect(screen.queryByRole("textbox", { name: /command/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "执行" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/skfiy command capsule/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "语音" })).not.toBeInTheDocument();
  });

  it("prefers a local Luo Xiaohei skin loaded by the main process", async () => {
    (window.skfiy as DesktopApi).getPetSkinState = vi
      .fn<DesktopApi["getPetSkinState"]>()
      .mockResolvedValue({
        selectedSkinId: LOCAL_LUOXIAOHEI_SKIN.slug,
        installedSkin: LOCAL_LUOXIAOHEI_SKIN
      });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByLabelText(/skfiy desktop pet/i)).toHaveAttribute(
        "data-pet-skin",
        "luoxiaohei-local"
      );
    });
    expect(screen.getByLabelText(/skfiy desktop pet/i).getAttribute("style")).toContain(
      "source.png"
    );
  });

  it("previews an installed skin before applying it and can reset without deleting it", async () => {
    const api = window.skfiy as PetSkinDesktopApiFixture;
    api.getPetSkinState = vi.fn().mockResolvedValue({
      selectedSkinId: "skfiy-black-cat",
      installedSkin: LOCAL_LUOXIAOHEI_SKIN
    });
    api.beginPetSkinImport = vi.fn().mockResolvedValue({ result: "cancelled" });
    api.confirmPetSkinImport = vi.fn();
    api.cancelPetSkinImport = vi.fn().mockResolvedValue({ result: "cancelled" });
    api.selectPetSkin = vi.fn().mockResolvedValue({
      result: "selected",
      state: {
        selectedSkinId: LOCAL_LUOXIAOHEI_SKIN.slug,
        installedSkin: LOCAL_LUOXIAOHEI_SKIN
      }
    });
    api.resetPetSkin = vi.fn().mockResolvedValue({
      result: "reset",
      state: {
        selectedSkinId: "skfiy-black-cat",
        installedSkin: LOCAL_LUOXIAOHEI_SKIN
      }
    });

    render(<App />);
    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    fireEvent.contextMenu(pet);

    expect(await screen.findByLabelText("Pet skin 设置")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Luo Xiaohei local/ }));

    expect(await screen.findByLabelText("皮肤预览")).toHaveAttribute(
      "data-pet-skin",
      LOCAL_LUOXIAOHEI_SKIN.slug
    );
    expect(pet).toHaveAttribute("data-pet-skin", "skfiy-black-cat");
    expect(api.selectPetSkin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "应用并保存" }));
    await waitFor(() => {
      expect(pet).toHaveAttribute("data-pet-skin", LOCAL_LUOXIAOHEI_SKIN.slug);
    });
    expect(api.selectPetSkin).toHaveBeenCalledWith(LOCAL_LUOXIAOHEI_SKIN.slug);

    fireEvent.click(screen.getByRole("button", { name: "恢复默认外观" }));
    await waitFor(() => {
      expect(pet).toHaveAttribute("data-pet-skin", "skfiy-black-cat");
    });
    expect(api.resetPetSkin).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("radio", { name: /Luo Xiaohei local/ })).toBeInTheDocument();
    expect(screen.getByText(/不会删除已导入皮肤/)).toBeInTheDocument();
  });

  it("keeps a local import as a separate preview until the user applies it", async () => {
    const api = window.skfiy as PetSkinDesktopApiFixture;
    api.getPetSkinState = vi.fn().mockResolvedValue({
      selectedSkinId: "skfiy-black-cat",
      installedSkin: null
    });
    api.beginPetSkinImport = vi.fn().mockResolvedValue({
      result: "preview-ready",
      previewId: "preview-1",
      manifest: PREVIEW_LUOXIAOHEI_SKIN
    });
    api.confirmPetSkinImport = vi.fn().mockResolvedValue({
      result: "imported",
      state: {
        selectedSkinId: LOCAL_LUOXIAOHEI_SKIN.slug,
        installedSkin: LOCAL_LUOXIAOHEI_SKIN
      }
    });
    api.cancelPetSkinImport = vi.fn().mockResolvedValue({ result: "cancelled" });
    api.selectPetSkin = vi.fn();
    api.resetPetSkin = vi.fn();

    render(<App />);
    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    fireEvent.contextMenu(pet);
    await screen.findByLabelText("Pet skin 设置");

    fireEvent.click(screen.getByRole("button", { name: "选择本地图片" }));

    const preview = await screen.findByLabelText("皮肤预览");
    expect(preview).toHaveAttribute("data-pet-skin", PREVIEW_LUOXIAOHEI_SKIN.slug);
    expect(preview.getAttribute("style")).toContain(".previews/preview-1/origin.png");
    expect(screen.getByText("预览中，尚未应用")).toBeInTheDocument();
    expect(pet).toHaveAttribute("data-pet-skin", "skfiy-black-cat");

    fireEvent.click(screen.getByRole("button", { name: "应用并保存" }));
    await waitFor(() => {
      expect(api.confirmPetSkinImport).toHaveBeenCalledWith("preview-1");
      expect(pet).toHaveAttribute("data-pet-skin", LOCAL_LUOXIAOHEI_SKIN.slug);
    });
  });

  it("keeps a staged preview retryable when cancel cleanup fails", async () => {
    const api = window.skfiy as PetSkinDesktopApiFixture;
    api.getPetSkinState = vi.fn().mockResolvedValue({
      selectedSkinId: "skfiy-black-cat",
      installedSkin: null
    });
    api.beginPetSkinImport = vi.fn().mockResolvedValue({
      result: "preview-ready",
      previewId: "preview-cancel",
      manifest: PREVIEW_LUOXIAOHEI_SKIN
    });
    api.cancelPetSkinImport = vi.fn()
      .mockResolvedValueOnce({
        result: "blocked",
        reason: "write-failed",
        message: "无法在本机清理皮肤预览，请重试。"
      })
      .mockResolvedValueOnce({ result: "cancelled" });

    render(<App />);
    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    fireEvent.contextMenu(pet);
    await screen.findByLabelText("Pet skin 设置");
    fireEvent.click(screen.getByRole("button", { name: "选择本地图片" }));
    await screen.findByLabelText("皮肤预览");

    fireEvent.click(screen.getByRole("button", { name: "取消预览" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("无法在本机清理皮肤预览");
    expect(screen.getByLabelText("皮肤预览")).toBeInTheDocument();
    expect(pet).toHaveAttribute("data-pet-skin", "skfiy-black-cat");

    fireEvent.click(screen.getByRole("button", { name: "取消预览" }));
    await waitFor(() => {
      expect(screen.queryByLabelText("皮肤预览")).not.toBeInTheDocument();
    });
    expect(api.cancelPetSkinImport).toHaveBeenNthCalledWith(1, "preview-cancel");
    expect(api.cancelPetSkinImport).toHaveBeenNthCalledWith(2, "preview-cancel");
  });

  it("shows a bounded import error without changing the active skin", async () => {
    const api = window.skfiy as PetSkinDesktopApiFixture;
    api.getPetSkinState = vi.fn().mockResolvedValue({
      selectedSkinId: "skfiy-black-cat",
      installedSkin: null
    });
    api.beginPetSkinImport = vi.fn().mockResolvedValue({
      result: "blocked",
      reason: "invalid-content",
      message: "无法验证此皮肤文件，请选择有效的本地图像。"
    });
    api.confirmPetSkinImport = vi.fn();
    api.cancelPetSkinImport = vi.fn().mockResolvedValue({ result: "cancelled" });
    api.selectPetSkin = vi.fn();
    api.resetPetSkin = vi.fn();

    render(<App />);
    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    fireEvent.contextMenu(pet);
    await screen.findByLabelText("Pet skin 设置");
    fireEvent.click(screen.getByRole("button", { name: "选择本地图片" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "无法验证此皮肤文件，请选择有效的本地图像。"
    );
    expect(pet).toHaveAttribute("data-pet-skin", "skfiy-black-cat");
    expect(screen.queryByLabelText("皮肤预览")).not.toBeInTheDocument();
  });

  it("does not let late startup skin hydration overwrite a newer reset", async () => {
    const api = window.skfiy as PetSkinDesktopApiFixture;
    let resolveHydration: ((state: PetSkinStateFixture) => void) | undefined;
    api.getPetSkinState = vi.fn().mockReturnValue(new Promise<PetSkinStateFixture>((resolve) => {
      resolveHydration = resolve;
    }));
    api.resetPetSkin = vi.fn().mockResolvedValue({
      result: "reset",
      state: {
        selectedSkinId: "skfiy-black-cat",
        installedSkin: LOCAL_LUOXIAOHEI_SKIN
      }
    });

    render(<App />);
    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    fireEvent.contextMenu(pet);
    await screen.findByLabelText("Pet skin 设置");
    fireEvent.click(screen.getByRole("button", { name: "恢复默认外观" }));
    await waitFor(() => expect(api.resetPetSkin).toHaveBeenCalledTimes(1));

    resolveHydration?.({
      selectedSkinId: LOCAL_LUOXIAOHEI_SKIN.slug,
      installedSkin: LOCAL_LUOXIAOHEI_SKIN
    });
    await act(async () => Promise.resolve());

    expect(pet).toHaveAttribute("data-pet-skin", "skfiy-black-cat");
  });

  it("opens the agent panel from a plain left click on the pet without obsolete audio controls", async () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    fireEvent.click(pet);

    expect(pet).toHaveAttribute("data-drag-mode", "manual");
    expect(screen.queryByLabelText(/skfiy command capsule/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /command/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "执行" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("语音转写")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/skfiy audio status/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/skfiy agent status/i)).toHaveTextContent("agent");
  });

  it("loads local history while the selected Background Agent is offline and renders typed messages", async () => {
    const api = window.skfiy as DesktopApi;
    const offlineSettings = createAssistantAgentFixture("codex");
    offlineSettings.providers[0] = {
      ...offlineSettings.providers[0],
      readiness: "unavailable",
      lastError: "Codex is offline."
    };
    const turn = createConversationTurnFixture({
      id: "turn-taxonomy",
      status: "stopped",
      computerUseState: "finished",
      messages: [
        {
          id: "message-user",
          turnId: "turn-taxonomy",
          kind: "user-text",
          text: "整理这些文件",
          createdAt: "2026-07-11T01:30:00.000Z"
        },
        {
          id: "message-agent",
          turnId: "turn-taxonomy",
          kind: "agent-reply",
          text: "我先给出计划。",
          provider: { id: "codex", label: "Codex" },
          state: "completed",
          createdAt: "2026-07-11T01:30:10.000Z"
        },
        {
          id: "message-request",
          turnId: "turn-taxonomy",
          kind: "computer-use-request",
          text: "请求整理 Finder 选择项。",
          toolCallId: "tool-1",
          command: "organize selection",
          route: "finder",
          createdAt: "2026-07-11T01:30:20.000Z"
        },
        {
          id: "message-approval",
          turnId: "turn-taxonomy",
          kind: "approval",
          text: "等待批准文件移动。",
          toolCallId: "tool-1",
          decision: "required",
          createdAt: "2026-07-11T01:30:30.000Z"
        },
        {
          id: "message-result",
          turnId: "turn-taxonomy",
          kind: "result",
          text: "移动了 2 个文件。",
          toolCallId: "tool-1",
          status: "completed",
          summary: "2 files moved",
          createdAt: "2026-07-11T01:30:40.000Z"
        },
        {
          id: "message-stopped",
          turnId: "turn-taxonomy",
          kind: "stopped",
          text: "任务已停止。",
          reason: "user requested stop",
          createdAt: "2026-07-11T01:30:50.000Z"
        }
      ]
    });
    api.getAssistantAgentSettings = vi.fn().mockResolvedValue(offlineSettings);
    api.getConversationHistory = vi.fn().mockResolvedValue(createConversationHistoryFixture({
      sessions: [createConversationSessionFixture({
        id: "session-a",
        title: "离线也能查看",
        turns: [turn]
      })]
    }));

    render(<App />);
    await waitFor(() => expect(api.getConversationHistory).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    expect(await screen.findByRole("button", { name: "打开会话导航" })).toHaveTextContent(
      "离线也能查看"
    );
    expect(screen.getByRole("status", { name: "Background Agent 状态" })).toHaveAttribute(
      "data-readiness",
      "unavailable"
    );
    expect(screen.getByRole("textbox", { name: "Ask skfiy" })).toBeEnabled();

    for (const kind of [
      "user-text",
      "agent-reply",
      "computer-use-request",
      "approval",
      "result",
      "stopped"
    ]) {
      const row = document.querySelector(`[data-message-kind="${kind}"]`);
      expect(row).toHaveAttribute("data-turn-id", "turn-taxonomy");
      expect(row).toHaveAttribute("data-outcome", "stopped");
    }
    expect(screen.getByText("Computer Use 请求")).toBeInTheDocument();
    expect(screen.getByText("审批")).toBeInTheDocument();
    expect(screen.getByText("结果")).toBeInTheDocument();
    expect(screen.getByText("已停止")).toBeInTheDocument();
  });

  it("attributes mixed historical replies to their persisted providers while the header shows the current provider", async () => {
    const api = window.skfiy as DesktopApi;
    api.getAssistantAgentSettings = vi.fn().mockResolvedValue(createAssistantAgentFixture("hermes"));
    api.getConversationHistory = vi.fn().mockResolvedValue(createConversationHistoryFixture({
      sessions: [createConversationSessionFixture({
        id: "session-a",
        title: "Mixed providers",
        turns: [
          createConversationTurnFixture({
            id: "turn-codex",
            messages: [
              {
                id: "message-user",
                turnId: "turn-codex",
                kind: "user-text",
                text: "Compare the three replies.",
                createdAt: "2026-07-11T01:30:00.000Z"
              },
              {
                id: "message-codex",
                turnId: "turn-codex",
                kind: "agent-reply",
                text: "Codex reply",
                provider: { id: "codex", label: "Codex" },
                state: "completed",
                createdAt: "2026-07-11T01:30:10.000Z"
              },
              {
                id: "message-computer-use",
                turnId: "turn-codex",
                kind: "computer-use-request",
                text: "Computer Use request",
                toolCallId: "tool-1",
                command: "observe Finder",
                route: "finder",
                createdAt: "2026-07-11T01:30:20.000Z"
              }
            ]
          }),
          createConversationTurnFixture({
            id: "turn-claude",
            messages: [{
              id: "message-claude",
              turnId: "turn-claude",
              kind: "agent-reply",
              text: "Claude reply",
              provider: { id: "claude-code", label: "Claude Code" },
              state: "completed",
              createdAt: "2026-07-11T01:31:10.000Z"
            }]
          }),
          createConversationTurnFixture({
            id: "turn-hermes",
            messages: [{
              id: "message-hermes",
              turnId: "turn-hermes",
              kind: "agent-reply",
              text: "Hermes reply",
              provider: { id: "hermes", label: "Hermes" },
              state: "completed",
              createdAt: "2026-07-11T01:32:10.000Z"
            }]
          })
        ]
      })]
    }));

    render(<App />);
    await waitFor(() => expect(api.getConversationHistory).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    const currentProviderStatus = await screen.findByRole("status", {
      name: "Background Agent 状态"
    });
    expect(currentProviderStatus).toHaveTextContent("Hermes");
    expect(currentProviderStatus).toHaveAttribute("data-readiness", "chat-ready");
    for (const [providerId, providerLabel] of [
      ["codex", "Codex"],
      ["claude-code", "Claude Code"],
      ["hermes", "Hermes"]
    ]) {
      const row = document.querySelector(
        `[data-message-kind="agent-reply"][data-provider-id="${providerId}"]`
      ) as HTMLElement | null;
      expect(row).not.toBeNull();
      expect(within(row as HTMLElement).getByLabelText(
        `Background Agent identity: ${providerLabel}`
      )).toHaveTextContent(providerLabel);
    }

    for (const row of document.querySelectorAll(
      '[data-message-kind="user-text"], [data-message-kind="computer-use-request"]'
    )) {
      expect(row).not.toHaveAttribute("data-provider-id");
      expect(within(row as HTMLElement).queryByLabelText(/Background Agent identity:/)).toBeNull();
    }
  });

  it("does not let a stale bootstrap response overwrite a newer history event", async () => {
    const api = window.skfiy as DesktopApi;
    const stale = createConversationHistoryFixture({
      sessions: [createConversationSessionFixture({ id: "session-a", title: "Stale bootstrap" })]
    });
    const fresh = createConversationHistoryFixture({
      activeSessionId: "session-b",
      sessions: [createConversationSessionFixture({ id: "session-b", title: "Fresh event" })]
    });
    let finishBootstrap: (() => void) | undefined;
    api.getConversationHistory = vi.fn().mockImplementation(() => new Promise((resolve) => {
      finishBootstrap = () => resolve(stale);
    }));

    render(<App />);
    await waitFor(() => expect(api.onConversationHistoryChanged).toHaveBeenCalledTimes(1));
    act(() => emitConversationHistoryChanged(fresh));
    await act(async () => {
      finishBootstrap?.();
      await Promise.resolve();
    });
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    expect(await screen.findByRole("button", { name: "打开会话导航" })).toHaveTextContent(
      "Fresh event"
    );
  });

  it("moves focus into the session navigator and closes it with Escape while idle", async () => {
    const api = window.skfiy as DesktopApi;
    api.getConversationHistory = vi.fn().mockResolvedValue(createConversationHistoryFixture());

    render(<App />);
    await waitFor(() => expect(api.getConversationHistory).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    const picker = await screen.findByRole("button", { name: "打开会话导航" });
    fireEvent.click(picker);

    await waitFor(() => expect(screen.getByLabelText("会话导航")).toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).toHaveAttribute("data-conversation-focus"));
    fireEvent.keyDown(window, { key: "Escape" });

    expect(screen.queryByLabelText("会话导航")).not.toBeInTheDocument();
    await waitFor(() => expect(picker).toHaveFocus());
    expect(api.stopTask).not.toHaveBeenCalled();
  });

  it("starts, switches, and inline-renames sessions through dedicated history APIs", async () => {
    const api = window.skfiy as DesktopApi;
    const sessionA = createConversationSessionFixture({ id: "session-a", title: "Alpha" });
    const sessionB = createConversationSessionFixture({ id: "session-b", title: "Beta" });
    const initial = createConversationHistoryFixture({ sessions: [sessionA, sessionB] });
    const sessionC = createConversationSessionFixture({ id: "session-c", title: "新会话" });
    api.getConversationHistory = vi.fn().mockResolvedValue(initial);
    api.startConversationSession = vi.fn().mockResolvedValue(createConversationHistoryFixture({
      activeSessionId: "session-c",
      sessions: [sessionA, sessionB, sessionC]
    }));
    api.switchConversationSession = vi.fn().mockResolvedValue(initial);
    api.renameConversationSession = vi.fn().mockResolvedValue(createConversationHistoryFixture({
      sessions: [{ ...sessionA, title: "Renamed Alpha", titleSource: "user" }, sessionB, sessionC]
    }));

    render(<App />);
    await waitFor(() => expect(api.getConversationHistory).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    fireEvent.click(await screen.findByRole("button", { name: "新建会话" }));
    await waitFor(() => expect(api.startConversationSession).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "打开会话导航" })).toHaveTextContent("新会话");

    fireEvent.click(screen.getByRole("button", { name: "打开会话导航" }));
    const alphaRow = document.querySelector('[data-session-id="session-a"]') as HTMLElement;
    fireEvent.click(within(alphaRow).getByRole("button", { name: "切换会话 Alpha" }));
    await waitFor(() => expect(api.switchConversationSession).toHaveBeenCalledWith("session-a"));

    fireEvent.click(screen.getByRole("button", { name: "打开会话导航" }));
    const activeAlphaRow = document.querySelector('[data-session-id="session-a"]') as HTMLElement;
    expect(within(activeAlphaRow).getByRole("button", { name: "切换会话 Alpha" })).toHaveAttribute(
      "aria-current",
      "true"
    );
    fireEvent.click(within(activeAlphaRow).getByRole("button", { name: "管理会话" }));
    fireEvent.click(within(activeAlphaRow).getByRole("button", { name: "重命名会话" }));
    fireEvent.change(within(activeAlphaRow).getByRole("textbox", { name: "会话名称" }), {
      target: { value: "Renamed Alpha" }
    });
    fireEvent.click(within(activeAlphaRow).getByRole("button", { name: "保存会话名称" }));

    await waitFor(() => expect(api.renameConversationSession).toHaveBeenCalledWith({
      sessionId: "session-a",
      title: "Renamed Alpha"
    }));
    expect(screen.getByRole("button", { name: "打开会话导航" })).toHaveTextContent(
      "Renamed Alpha"
    );
  });

  it("archives, soft-deletes, and restores sessions without hiding the reversible states", async () => {
    const api = window.skfiy as DesktopApi;
    const sessionA = createConversationSessionFixture({ id: "session-a", title: "Alpha" });
    const sessionB = createConversationSessionFixture({ id: "session-b", title: "Beta" });
    const initial = createConversationHistoryFixture({ sessions: [sessionA, sessionB] });
    const archivedA = { ...sessionA, archivedAt: "2026-07-11T02:10:00.000Z" };
    const archivedSnapshot = createConversationHistoryFixture({
      activeSessionId: "session-b",
      sessions: [archivedA, sessionB]
    });
    const deletedA = { ...archivedA, deletedAt: "2026-07-11T02:11:00.000Z" };
    const deletedSnapshot = createConversationHistoryFixture({
      activeSessionId: "session-b",
      sessions: [deletedA, sessionB]
    });
    const restoredA = { ...sessionA, updatedAt: "2026-07-11T02:12:00.000Z" };
    api.getConversationHistory = vi.fn().mockResolvedValue(initial);
    api.archiveConversationSession = vi.fn().mockResolvedValue(archivedSnapshot);
    api.deleteConversationSession = vi.fn().mockResolvedValue(deletedSnapshot);
    api.restoreConversationSession = vi.fn().mockResolvedValue(createConversationHistoryFixture({
      sessions: [restoredA, sessionB]
    }));

    render(<App />);
    await waitFor(() => expect(api.getConversationHistory).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.click(await screen.findByRole("button", { name: "打开会话导航" }));

    let alphaRow = document.querySelector('[data-session-id="session-a"]') as HTMLElement;
    if (!within(alphaRow).queryByRole("button", { name: "删除会话" })) {
      fireEvent.click(within(alphaRow).getByRole("button", { name: "管理会话" }));
    }
    fireEvent.click(within(alphaRow).getByRole("button", { name: "归档会话" }));
    await waitFor(() => expect(api.archiveConversationSession).toHaveBeenCalledWith("session-a"));
    alphaRow = document.querySelector('[data-session-id="session-a"]') as HTMLElement;
    expect(alphaRow).toHaveAttribute("data-session-state", "archived");

    const archivedManageButton = within(alphaRow).getByRole("button", { name: "管理会话" });
    await waitFor(() => expect(archivedManageButton).toHaveAttribute("aria-expanded", "false"));
    await act(async () => {
      fireEvent.click(archivedManageButton);
      await Promise.resolve();
    });
    fireEvent.click(await within(alphaRow).findByRole("button", { name: "删除会话" }));
    await waitFor(() => expect(api.deleteConversationSession).toHaveBeenCalledWith("session-a"));
    alphaRow = document.querySelector('[data-session-id="session-a"]') as HTMLElement;
    expect(alphaRow).toHaveAttribute("data-session-state", "deleted");
    expect(screen.getByLabelText("最近删除的会话")).toContainElement(alphaRow);

    fireEvent.click(within(alphaRow).getByRole("button", { name: "恢复会话" }));
    await waitFor(() => expect(api.restoreConversationSession).toHaveBeenCalledWith("session-a"));
    alphaRow = document.querySelector('[data-session-id="session-a"]') as HTMLElement;
    expect(alphaRow).toHaveAttribute("data-session-state", "active");
  });

  it("uses dedicated safe retry and never replays original text through runCommand", async () => {
    const api = window.skfiy as DesktopApi;
    const safeTurn = createConversationTurnFixture({
      id: "turn-safe",
      status: "provider-failed",
      computerUseState: "none",
      messages: [{
        id: "message-safe",
        turnId: "turn-safe",
        kind: "agent-reply",
        text: "Provider unavailable.",
        provider: { id: "codex", label: "Codex" },
        state: "error",
        createdAt: "2026-07-11T01:31:00.000Z"
      }]
    });
    const unsafeTurn = createConversationTurnFixture({
      id: "turn-unsafe",
      status: "provider-failed",
      computerUseState: "finished",
      messages: [{
        id: "message-unsafe",
        turnId: "turn-unsafe",
        kind: "agent-reply",
        text: "Verification failed after Computer Use.",
        provider: { id: "codex", label: "Codex" },
        state: "error",
        createdAt: "2026-07-11T01:32:00.000Z"
      }]
    });
    const session = createConversationSessionFixture({
      id: "session-a",
      title: "Retry safety",
      turns: [safeTurn, unsafeTurn]
    });
    const snapshot = createConversationHistoryFixture({ sessions: [session] });
    api.getConversationHistory = vi.fn().mockResolvedValue(snapshot);
    let finishRetry: (() => void) | undefined;
    api.retryConversationTurn = vi.fn().mockImplementation(() => new Promise((resolve) => {
      finishRetry = () => resolve({
        status: "completed",
        message: "Retry completed.",
        snapshot
      });
    }));

    render(<App />);
    await waitFor(() => expect(api.getConversationHistory).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    const retryButton = await screen.findByRole("button", { name: "安全重试失败回复" });
    expect(retryButton).toHaveAttribute("data-retry-safety", "safe");
    expect(screen.getByText("此轮不能安全重试，避免重复 Computer Use。")).toBeInTheDocument();
    fireEvent.click(retryButton);

    await waitFor(() => expect(api.retryConversationTurn).toHaveBeenCalledWith({
      sessionId: "session-a",
      turnId: "turn-safe",
      requestId: expect.stringMatching(/^conversation-retry-/)
    }));
    expect(screen.getByRole("textbox", { name: "Ask skfiy" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "发送给 skfiy" })).toBeDisabled();
    expect(screen.getByText("安全重试中")).toBeInTheDocument();
    const retryStop = screen.getByRole("button", { name: "Stop Background Agent turn" });
    expect(retryStop).toBeEnabled();
    fireEvent.click(retryStop);
    await waitFor(() => expect(api.stopTask).toHaveBeenCalledTimes(1));
    expect(api.runCommand).not.toHaveBeenCalled();

    await act(async () => {
      finishRetry?.();
      await Promise.resolve();
    });
    expect(screen.getByRole("textbox", { name: "Ask skfiy" })).not.toBeDisabled();
  });

  it("does not append late task events into a newly switched canonical session", async () => {
    const api = window.skfiy as DesktopApi;
    let finishRunCommand: (() => void) | undefined;
    api.runCommand = vi.fn().mockImplementation(() => new Promise<void>((resolve) => {
      finishRunCommand = resolve;
    }));
    const sessionA = createConversationSessionFixture({ id: "session-a", title: "Alpha" });
    const sessionB = createConversationSessionFixture({
      id: "session-b",
      title: "Beta",
      turns: [createConversationTurnFixture({
        id: "turn-beta",
        messages: [{
          id: "message-beta",
          turnId: "turn-beta",
          kind: "agent-reply",
          text: "Beta stable reply",
          provider: { id: "codex", label: "Codex" },
          state: "completed",
          createdAt: "2026-07-11T01:31:00.000Z"
        }]
      })]
    });
    const initial = createConversationHistoryFixture({ sessions: [sessionA, sessionB] });
    const switched = createConversationHistoryFixture({
      activeSessionId: "session-b",
      sessions: [sessionA, sessionB]
    });
    api.getConversationHistory = vi.fn()
      .mockResolvedValueOnce(initial)
      .mockResolvedValue(switched);
    api.switchConversationSession = vi.fn().mockResolvedValue(switched);

    render(<App />);
    await waitFor(() => expect(api.getConversationHistory).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.change(screen.getByRole("textbox", { name: "Ask skfiy" }), {
      target: { value: "Alpha pending prompt" }
    });
    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));
    fireEvent.click(screen.getByRole("button", { name: "打开会话导航" }));
    const betaRow = document.querySelector('[data-session-id="session-b"]') as HTMLElement;
    fireEvent.click(within(betaRow).getByRole("button", { name: "切换会话 Beta" }));
    await waitFor(() => expect(api.switchConversationSession).toHaveBeenCalledWith("session-b"));

    act(() => emitTaskEvent({ status: "completed", message: "Late Alpha reply" }));

    expect(screen.getByText("Beta stable reply")).toBeInTheDocument();
    expect(screen.queryByText("Late Alpha reply")).not.toBeInTheDocument();
    await act(async () => finishRunCommand?.());
  });

  it("keeps left click on the agent entry even when Computer Use permissions are missing", async () => {
    const api = window.skfiy as DesktopApi;
    api.getPermissions = vi.fn<DesktopApi["getPermissions"]>().mockResolvedValue({
      screenRecording: { state: "denied" },
      accessibility: { state: "not-determined" },
    });

    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    expect(screen.getByLabelText(/skfiy agent status/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("权限引导")).not.toBeInTheDocument();
    expect(api.openPermissionSettings).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox", { name: "Ask skfiy" }), {
      target: { value: "没有 Computer Use 权限也请正常回复" }
    });
    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));
    await waitFor(() => expect(api.runCommand).toHaveBeenCalledWith(
      "没有 Computer Use 权限也请正常回复",
      { mode: "active" }
    ));
    act(() => emitTaskEvent({ status: "completed", message: "普通聊天仍然可用" }));
    expect(await screen.findByText("普通聊天仍然可用")).toBeInTheDocument();
  });

  it("opens settings details from a right click on the pet without starting legacy input capture", () => {
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    expect(screen.getByLabelText(/skfiy settings/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("语音转写")).not.toBeInTheDocument();
    expect(screen.queryByText("左键")).not.toBeInTheDocument();
    expect(screen.queryByText("右键")).not.toBeInTheDocument();
  });

  it("renders right-click settings as clear user sections before advanced diagnostics", async () => {
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const settings = await screen.findByLabelText(/skfiy settings/i);
    expect(within(settings).getByText("日常设置")).toBeInTheDocument();
    expect(within(settings).getByLabelText("Background Agent 设置")).toBeInTheDocument();
    expect(within(settings).getByLabelText("Computer Use 设置")).toBeInTheDocument();
    expect(within(settings).getByText("诊断/高级")).toBeInTheDocument();
    expect(within(settings).queryByText("偏好")).not.toBeInTheDocument();
  });

  it("shows a compact first-run checklist without blocking normal chat on optional setup", async () => {
    const api = window.skfiy as DesktopApi;
    api.getFirstRunReadiness = vi.fn<DesktopApi["getFirstRunReadiness"]>().mockResolvedValue(
      createFirstRunReadinessSnapshot({
        providerReadiness: "chat-ready",
        permissions: {
          screenRecording: "unknown",
          accessibility: "not-determined"
        },
        desktopSession: { state: "unknown" },
        finderAutomation: { state: "unknown" },
        chrome: {
          nativeHostState: "missing",
          liveConnectionState: "unknown",
          browserContext: { state: "missing" }
        }
      })
    );

    render(<App />);
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const checklist = await screen.findByLabelText("首次运行就绪检查");
    expect(within(checklist).getByText("普通聊天可用")).toBeInTheDocument();
    expect(within(checklist).getByText("Computer Use 可稍后设置")).toBeInTheDocument();
    const readyWorkflows = within(checklist).getByLabelText("当前可用工作流");
    expect(within(readyWorkflows).getByText("普通聊天")).toBeInTheDocument();
    expect(within(readyWorkflows).queryByText("Computer Use")).not.toBeInTheDocument();
    expect(within(checklist).getByLabelText("Background Agent 就绪项")).toHaveAttribute(
      "data-state",
      "ready"
    );
    expect(within(checklist).getByLabelText("屏幕录制 就绪项")).toHaveAttribute(
      "data-state",
      "unknown"
    );
    expect(within(checklist).getByLabelText("辅助功能 就绪项")).toHaveAttribute(
      "data-state",
      "action-required"
    );
    expect(within(checklist).getAllByText("可选增强")).toHaveLength(2);
    expect(screen.queryByRole("textbox", { name: /ask skfiy/i })).not.toBeInTheDocument();
  });

  it("runs explicit safe provider and read-only Finder readiness tests", async () => {
    const api = window.skfiy as DesktopApi;
    api.getFirstRunReadiness = vi.fn<DesktopApi["getFirstRunReadiness"]>().mockResolvedValue(
      createFirstRunReadinessSnapshot({
        providerReadiness: "version-ok",
        finderAutomation: { state: "unknown" }
      })
    );

    render(<App />);
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const checklist = await screen.findByLabelText("首次运行就绪检查");
    fireEvent.click(within(checklist).getByRole("button", { name: "安全测试 Background Agent" }));
    await waitFor(() => expect(api.testBackgroundAgent).toHaveBeenCalledTimes(1));

    fireEvent.click(within(checklist).getByRole("button", { name: "只读测试 Finder Automation" }));
    await waitFor(() => expect(api.testFinderAutomation).toHaveBeenCalledTimes(1));
    expect(api.runCommand).not.toHaveBeenCalled();
  });

  it("does not let an older readiness refresh overwrite a newer safe-test result", async () => {
    const api = window.skfiy as DesktopApi;
    const unproven = createFirstRunReadinessSnapshot({
      providerReadiness: "version-ok"
    });
    const proven = createFirstRunReadinessSnapshot({
      providerReadiness: "chat-ready"
    });
    let resolveSlowRefresh!: (snapshot: typeof unproven) => void;
    api.getFirstRunReadiness = vi.fn<DesktopApi["getFirstRunReadiness"]>()
      .mockResolvedValueOnce(unproven)
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveSlowRefresh = resolve;
      }));
    api.testBackgroundAgent = vi.fn<DesktopApi["testBackgroundAgent"]>()
      .mockResolvedValue(proven);

    render(<App />);
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const checklist = await screen.findByLabelText("首次运行就绪检查");
    fireEvent.click(within(checklist).getByRole("button", {
      name: "刷新首次运行就绪状态"
    }));
    fireEvent.click(within(checklist).getByRole("button", {
      name: "安全测试 Background Agent"
    }));
    await waitFor(() => {
      expect(within(checklist).getByText("普通聊天可用")).toBeInTheDocument();
    });

    await act(async () => {
      resolveSlowRefresh(unproven);
      await Promise.resolve();
    });

    expect(within(checklist).getByText("普通聊天可用")).toBeInTheDocument();
    expect(within(checklist).queryByRole("button", {
      name: "安全测试 Background Agent"
    })).not.toBeInTheDocument();
  });

  it("clears an older safe-test busy state when a newer readiness refresh wins", async () => {
    const api = window.skfiy as DesktopApi;
    const unproven = createFirstRunReadinessSnapshot({
      providerReadiness: "version-ok"
    });
    const proven = createFirstRunReadinessSnapshot({
      providerReadiness: "chat-ready"
    });
    let resolveSlowTest!: (snapshot: typeof proven) => void;
    api.getFirstRunReadiness = vi.fn<DesktopApi["getFirstRunReadiness"]>()
      .mockResolvedValue(unproven);
    api.testBackgroundAgent = vi.fn<DesktopApi["testBackgroundAgent"]>()
      .mockImplementation(() => new Promise((resolve) => {
        resolveSlowTest = resolve;
      }));

    render(<App />);
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const checklist = await screen.findByLabelText("首次运行就绪检查");
    fireEvent.click(within(checklist).getByRole("button", {
      name: "安全测试 Background Agent"
    }));
    expect(within(checklist).getByRole("button", {
      name: "安全测试 Background Agent"
    })).toHaveTextContent("测试中");

    fireEvent.click(within(checklist).getByRole("button", {
      name: "刷新首次运行就绪状态"
    }));
    await waitFor(() => {
      expect(within(checklist).getByRole("button", {
        name: "安全测试 Background Agent"
      })).toHaveTextContent("安全测试");
    });

    await act(async () => {
      resolveSlowTest(proven);
      await Promise.resolve();
    });

    expect(within(checklist).getByText("Background Agent 需要处理")).toBeInTheDocument();
    expect(within(checklist).getByRole("button", {
      name: "安全测试 Background Agent"
    })).toHaveTextContent("安全测试");
  });

  it("keeps the read-only Finder re-test visible after a successful proof", async () => {
    const api = window.skfiy as DesktopApi;
    api.getFirstRunReadiness = vi.fn<DesktopApi["getFirstRunReadiness"]>().mockResolvedValue(
      createFirstRunReadinessSnapshot({
        providerReadiness: "chat-ready",
        finderAutomation: { state: "proven-by-test" }
      })
    );

    render(<App />);
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const checklist = await screen.findByLabelText("首次运行就绪检查");
    fireEvent.click(within(checklist).getByRole("button", {
      name: "只读测试 Finder Automation"
    }));
    await waitFor(() => expect(api.testFinderAutomation).toHaveBeenCalledTimes(1));
  });

  it("shows the exact Browser Context blocker and refresh action", async () => {
    const api = window.skfiy as DesktopApi;
    api.getFirstRunReadiness = vi.fn<DesktopApi["getFirstRunReadiness"]>().mockResolvedValue(
      createFirstRunReadinessSnapshot({
        providerReadiness: "chat-ready",
        chrome: {
          nativeHostState: "installed",
          liveConnectionState: "connected",
          browserContext: {
            state: "blocked_by_chrome_host_permission",
            reason: "Chrome site access is missing.",
            nextAction: "Grant site access from the skfiy extension popup."
          }
        }
      })
    );

    render(<App />);
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const checklist = await screen.findByLabelText("首次运行就绪检查");
    expect(within(checklist).getByText("Chrome site access is missing.")).toBeInTheDocument();
    expect(within(checklist).getByText(
      "Grant site access from the skfiy extension popup."
    )).toBeInTheDocument();
    fireEvent.click(within(checklist).getByRole("button", { name: "刷新 Browser Context" }));
    await waitFor(() => expect(api.getFirstRunReadiness).toHaveBeenCalledTimes(2));
  });

  it("opens Finder Automation settings from a blocked Finder readiness step", async () => {
    const api = window.skfiy as DesktopApi;
    api.getFirstRunReadiness = vi.fn<DesktopApi["getFirstRunReadiness"]>().mockResolvedValue(
      createFirstRunReadinessSnapshot({
        providerReadiness: "chat-ready",
        finderAutomation: {
          state: "blocked",
          reason: "macOS denied skfiy permission to control Finder.",
          nextAction: "Open Privacy & Security > Automation and allow skfiy to control Finder."
        }
      })
    );

    render(<App />);
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const checklist = await screen.findByLabelText("首次运行就绪检查");
    fireEvent.click(within(checklist).getByRole("button", {
      name: "打开 Finder Automation 设置"
    }));
    await waitFor(() => expect(api.openPermissionSettings).toHaveBeenCalledWith("automation-finder"));
  });

  it("keeps the daily right-click settings lightweight until advanced is opened", async () => {
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const settings = await screen.findByLabelText(/skfiy settings/i);
    expect(within(settings).getByText("日常设置")).toBeInTheDocument();
    expect(within(settings).queryByText("Computer Use Planner")).not.toBeInTheDocument();
    expect(within(settings).queryByText("Release gate")).not.toBeInTheDocument();
    expect(within(settings).queryByText("Smoke evidence")).not.toBeInTheDocument();

    fireEvent.click(within(settings).getByText("诊断/高级"));

    expect(await within(settings).findByText("Computer Use Planner")).toBeInTheDocument();
  });

  it("previews, creates paused, and edits an automation definition from the pet", async () => {
    const api = window.skfiy as DesktopApi;
    let definition: {
      sessionName: string;
      label?: string;
      intervalMs: number;
      timeoutMs?: number;
      maxAttempts?: number;
      retryBackoffMs?: number;
      localStateTrigger?: "app-resume" | null;
      enabled?: boolean;
    } | undefined;
    const readSnapshot = () => ({
      schemaVersion: 1 as const,
      generatedAt: "2026-07-13T10:00:00.000Z",
      activeCount: definition?.enabled ? 1 : 0,
      attentionCount: 0,
      schedulerInactiveCount: 0,
      scheduler: {
        state: "active" as const,
        scope: "app-process" as const,
        owner: "skfiy" as const,
        activeTimerCount: definition?.enabled ? 1 : 0,
        mutatesSession: false as const,
        startedAt: "2026-07-13T09:55:00.000Z"
      },
      monitors: definition ? [{
        id: `tmux-session:${definition.sessionName}`,
        kind: "tmux-session" as const,
        label: definition.label ?? definition.sessionName,
        enabled: definition.enabled !== false,
        intervalMs: definition.intervalMs,
        timeoutMs: definition.timeoutMs ?? 30_000,
        maxAttempts: definition.maxAttempts ?? 1,
        retryBackoffMs: definition.retryBackoffMs ?? 5_000,
        ...(definition.localStateTrigger === "app-resume"
          ? { localStateTrigger: "app-resume" as const }
          : {}),
        sessionName: definition.sessionName,
        preview: {
          adapter: "tmux-supervision" as const,
          triggerModes: definition.localStateTrigger === "app-resume"
            ? ["manual", "scheduled", "local-state"] as ["manual", "scheduled", "local-state"]
            : ["manual", "scheduled"] as ["manual", "scheduled"],
          target: { kind: "tmux-session" as const, sessionName: definition.sessionName },
          requiredPermissions: [] as [],
          readWriteBehavior: "read-only" as const,
          approvalMode: "not-required" as const,
          timeoutMs: definition.timeoutMs ?? 30_000,
          maxAttempts: definition.maxAttempts ?? 1,
          retryBackoffMs: definition.retryBackoffMs ?? 5_000,
          ...(definition.localStateTrigger === "app-resume"
            ? { localStateTrigger: "app-resume" as const }
            : {}),
          verification: "tmux session, window, pane, and bounded recent pane-output observation",
          mutatesSession: false as const
        },
        status: definition.enabled ? "observing" as const : "disabled" as const,
        checkCount: 0,
        mutatesSession: false as const,
        runs: []
      }] : []
    });
    api.getAutomationMonitors = vi.fn(async () => readSnapshot());
    api.upsertTmuxMonitor = vi.fn(async (input) => {
      definition = input;
      return readSnapshot();
    });

    render(<App />);
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));
    const settings = await screen.findByLabelText(/skfiy settings/i);
    fireEvent.click(within(settings).getByText("诊断/高级"));

    const monitors = await within(settings).findByLabelText("Automation monitors");
    const form = within(monitors).getByRole("form", { name: "Automation monitor definition" });
    expect(within(form).getByText("target tmux session not selected")).toBeInTheDocument();
    expect(within(form).getByText("manual + scheduled trigger · read-only")).toBeInTheDocument();
    expect(within(form).getByText("no macOS permissions · approval not required")).toBeInTheDocument();

    fireEvent.change(within(form).getByLabelText("Automation tmux session"), {
      target: { value: "money-run-goal" }
    });
    fireEvent.change(within(form).getByLabelText("Automation monitor label"), {
      target: { value: "Goal observer" }
    });
    fireEvent.change(within(form).getByLabelText("Automation interval minutes"), {
      target: { value: "10" }
    });
    fireEvent.change(within(form).getByLabelText("Automation timeout seconds"), {
      target: { value: "12" }
    });
    fireEvent.change(within(form).getByLabelText("Automation total attempts"), {
      target: { value: "2" }
    });
    fireEvent.change(within(form).getByLabelText("Automation retry backoff seconds"), {
      target: { value: "4" }
    });
    fireEvent.click(within(form).getByRole("checkbox", {
      name: "Run after Mac resumes from sleep"
    }));

    expect(within(form).getByText("target tmux session money-run-goal")).toBeInTheDocument();
    expect(within(form).getByText("every 10m · timeout 12s")).toBeInTheDocument();
    expect(within(form).getByRole("checkbox", { name: "Enable automation after save" })).not.toBeChecked();
    fireEvent.click(within(form).getByRole("button", { name: "Save paused monitor" }));

    await waitFor(() => expect(api.upsertTmuxMonitor).toHaveBeenNthCalledWith(1, {
      sessionName: "money-run-goal",
      label: "Goal observer",
      intervalMs: 600_000,
      timeoutMs: 12_000,
      maxAttempts: 2,
      retryBackoffMs: 4_000,
      localStateTrigger: "app-resume",
      enabled: false
    }));
    expect(await within(monitors).findByText("监控定义已保存，当前保持暂停。")).toBeInTheDocument();
    expect(within(monitors).getByText("Goal observer")).toBeInTheDocument();

    fireEvent.click(within(monitors).getByRole("button", { name: "编辑监控 Goal observer" }));
    expect(within(form).getByLabelText("Automation tmux session")).toBeDisabled();
    fireEvent.change(within(form).getByLabelText("Automation monitor label"), {
      target: { value: "Goal observer edited" }
    });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Enable automation after save" }));
    fireEvent.click(within(form).getByRole("button", { name: "Save monitor changes" }));

    await waitFor(() => expect(api.upsertTmuxMonitor).toHaveBeenNthCalledWith(2, {
      monitorId: "tmux-session:money-run-goal",
      sessionName: "money-run-goal",
      label: "Goal observer edited",
      intervalMs: 600_000,
      timeoutMs: 12_000,
      maxAttempts: 2,
      retryBackoffMs: 4_000,
      localStateTrigger: "app-resume",
      enabled: true
    }));
    expect(await within(monitors).findByText("监控定义已保存并启用。")).toBeInTheDocument();
  });

  it("runs, pauses, resumes, and deletes an existing automation monitor from the pet", async () => {
    const api = window.skfiy as DesktopApi;
    let enabled = true;
    let deleted = false;
    let summary = "money-run-goal is running normally.";
    const readSnapshot = () => ({
      schemaVersion: 1 as const,
      generatedAt: "2026-07-13T10:00:00.000Z",
      activeCount: deleted || !enabled ? 0 : 1,
      attentionCount: 0,
      schedulerInactiveCount: 0,
      scheduler: {
        state: "active" as const,
        scope: "app-process" as const,
        owner: "skfiy" as const,
        activeTimerCount: deleted || !enabled ? 0 : 1,
        mutatesSession: false as const,
        startedAt: "2026-07-13T09:55:00.000Z"
      },
      monitors: deleted ? [] : [{
        id: "tmux-session:money-run-goal",
        kind: "tmux-session" as const,
        label: "money-run goal",
        enabled,
        intervalMs: 600_000,
        timeoutMs: 30_000,
        sessionName: "money-run-goal",
        preview: {
          adapter: "tmux-supervision" as const,
          triggerModes: ["manual", "scheduled"] as ["manual", "scheduled"],
          target: { kind: "tmux-session" as const, sessionName: "money-run-goal" },
          requiredPermissions: [] as [],
          readWriteBehavior: "read-only" as const,
          approvalMode: "not-required" as const,
          timeoutMs: 30_000,
          verification: "tmux session, window, pane, and bounded recent pane-output observation",
          mutatesSession: false as const
        },
        status: enabled ? "observing" as const : "disabled" as const,
        checkCount: 3,
        lastSummary: summary,
        mutatesSession: false as const,
        runs: [{
          id: "tmux-session:money-run-goal:run:3",
          monitorId: "tmux-session:money-run-goal",
          trigger: "manual" as const,
          status: "completed" as const,
          startedAt: "2026-07-13T09:59:59.000Z",
          completedAt: "2026-07-13T10:00:00.000Z",
          currentStep: "complete" as const,
          latestVerification: "Bounded tmux observation passed.",
          nextAction: "Wait for the next scheduled check.",
          timeline: [{
            id: "tmux-session:money-run-goal:run:3:event:1",
            at: "2026-07-13T10:00:00.000Z",
            status: "completed" as const,
            step: "complete" as const,
            detail: "Bounded tmux observation passed."
          }]
        }]
      }]
    });
    api.getAutomationMonitors = vi.fn(async () => readSnapshot());
    api.setAutomationMonitorEnabled = vi.fn(async (_id, nextEnabled) => {
      enabled = nextEnabled;
      return readSnapshot();
    });
    api.runAutomationMonitorNow = vi.fn(async () => {
      summary = "money-run-goal checked from the pet.";
      return readSnapshot();
    });
    api.duplicateAutomationMonitor = vi.fn(async () => {
      const current = readSnapshot();
      const source = current.monitors[0];
      return {
        ...current,
        monitors: source ? [
          source,
          {
            ...source,
            id: "tmux-session:money-run-goal:copy",
            label: "money-run goal copy",
            enabled: false,
            status: "disabled" as const,
            checkCount: 0,
            runs: []
          }
        ] : []
      };
    });
    api.deleteAutomationMonitor = vi.fn(async () => {
      deleted = true;
      return readSnapshot();
    });

    render(<App />);
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));
    const settings = await screen.findByLabelText(/skfiy settings/i);
    fireEvent.click(within(settings).getByText("诊断/高级"));

    const monitors = await within(settings).findByLabelText("Automation monitors");
    expect(within(monitors).getByText("money-run goal")).toBeInTheDocument();
    expect(within(monitors).getByText("observing · every 10m")).toBeInTheDocument();
    expect(within(monitors).getByText("target tmux session money-run-goal")).toBeInTheDocument();
    expect(within(monitors).getByText("read-only · timeout 30s · 1 total attempt · retry backoff 5s")).toBeInTheDocument();
    expect(within(monitors).getByText("run completed · manual · 1 event")).toBeInTheDocument();
    expect(within(monitors).getByText("verification Bounded tmux observation passed.")).toBeInTheDocument();
    expect(within(monitors).getByText("next Wait for the next scheduled check.")).toBeInTheDocument();
    fireEvent.click(within(monitors).getByRole("button", { name: "复制监控 money-run goal" }));
    await waitFor(() => expect(api.duplicateAutomationMonitor).toHaveBeenCalledWith(
      "tmux-session:money-run-goal"
    ));
    expect(await within(monitors).findByText("money-run goal copy")).toBeInTheDocument();
    expect(within(monitors).getByText("监控定义已复制，副本保持暂停。")).toBeInTheDocument();
    fireEvent.click(within(monitors).getByRole("button", { name: "暂停监控 money-run goal" }));

    await waitFor(() => expect(api.setAutomationMonitorEnabled).toHaveBeenCalledWith(
      "tmux-session:money-run-goal",
      false
    ));
    fireEvent.click(await within(monitors).findByRole("button", { name: "恢复监控 money-run goal" }));
    await waitFor(() => expect(api.setAutomationMonitorEnabled).toHaveBeenLastCalledWith(
      "tmux-session:money-run-goal",
      true
    ));

    fireEvent.click(await within(monitors).findByRole("button", { name: "运行监控 money-run goal" }));
    await waitFor(() => expect(api.runAutomationMonitorNow).toHaveBeenCalledWith(
      "tmux-session:money-run-goal"
    ));
    expect(await within(monitors).findByText("money-run-goal checked from the pet.")).toBeInTheDocument();

    fireEvent.click(within(monitors).getByRole("button", { name: "删除监控 money-run goal" }));
    await waitFor(() => expect(api.deleteAutomationMonitor).toHaveBeenCalledWith(
      "tmux-session:money-run-goal"
    ));
    expect(await within(monitors).findByText("暂无已配置的监控。")).toBeInTheDocument();
  });

  it("stops an active automation monitor run from the pet", async () => {
    const api = window.skfiy as DesktopApi;
    let running = true;
    const readSnapshot = () => ({
      schemaVersion: 1 as const,
      generatedAt: "2026-07-13T10:02:00.000Z",
      activeCount: 1,
      attentionCount: 0,
      schedulerInactiveCount: 0,
      scheduler: {
        state: "active" as const,
        scope: "app-process" as const,
        owner: "skfiy" as const,
        activeTimerCount: 1,
        mutatesSession: false as const,
        startedAt: "2026-07-13T09:55:00.000Z"
      },
      monitors: [{
        id: "tmux-session:money-run-goal",
        kind: "tmux-session" as const,
        label: "money-run goal",
        enabled: true,
        intervalMs: 600_000,
        timeoutMs: 30_000,
        sessionName: "money-run-goal",
        preview: {
          adapter: "tmux-supervision" as const,
          triggerModes: ["manual", "scheduled"] as ["manual", "scheduled"],
          target: { kind: "tmux-session" as const, sessionName: "money-run-goal" },
          requiredPermissions: [] as [],
          readWriteBehavior: "read-only" as const,
          approvalMode: "not-required" as const,
          timeoutMs: 30_000,
          verification: "tmux session, window, pane, and bounded recent pane-output observation",
          mutatesSession: false as const
        },
        status: running ? "observing" as const : "idle" as const,
        checkCount: 2,
        ...(running ? { activeRunId: "tmux-session:money-run-goal:run:3" } : {}),
        mutatesSession: false as const,
        runs: [{
          id: "tmux-session:money-run-goal:run:3",
          monitorId: "tmux-session:money-run-goal",
          trigger: "scheduled" as const,
          status: running ? "running" as const : "cancelled" as const,
          startedAt: "2026-07-13T10:01:00.000Z",
          ...(running ? {} : { completedAt: "2026-07-13T10:02:00.000Z" }),
          currentStep: running ? "observe_session" as const : "complete" as const,
          ...(running ? {} : {
            latestVerification: "The bounded tmux observation was stopped before completion."
          }),
          nextAction: running
            ? "Wait for the bounded tmux observation."
            : "Run the monitor again when ready.",
          timeline: running ? [{
            id: "tmux-session:money-run-goal:run:3:event:1",
            at: "2026-07-13T10:01:00.000Z",
            status: "running" as const,
            step: "observe_session" as const,
            detail: "Started bounded read-only observation."
          }] : [{
            id: "tmux-session:money-run-goal:run:3:event:1",
            at: "2026-07-13T10:01:00.000Z",
            status: "running" as const,
            step: "observe_session" as const,
            detail: "Started bounded read-only observation."
          }, {
            id: "tmux-session:money-run-goal:run:3:event:2",
            at: "2026-07-13T10:02:00.000Z",
            status: "cancelled" as const,
            step: "complete" as const,
            detail: "The bounded tmux observation was stopped before completion."
          }]
        }]
      }]
    });
    api.getAutomationMonitors = vi.fn(async () => readSnapshot());
    api.stopAutomationMonitorRun = vi.fn(async () => {
      running = false;
      return readSnapshot();
    });

    render(<App />);
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));
    const settings = await screen.findByLabelText(/skfiy settings/i);
    fireEvent.click(within(settings).getByText("诊断/高级"));
    const monitors = await within(settings).findByLabelText("Automation monitors");
    fireEvent.click(within(monitors).getByRole("button", {
      name: "停止运行监控 money-run goal"
    }));

    await waitFor(() => expect(api.stopAutomationMonitorRun).toHaveBeenCalledWith(
      "tmux-session:money-run-goal"
    ));
    expect(await within(monitors).findByText("监控运行已停止。")).toBeInTheDocument();
    expect(within(monitors).getByText("run cancelled · scheduled · 2 events")).toBeInTheDocument();
    expect(within(monitors).queryByRole("button", {
      name: "停止运行监控 money-run goal"
    })).not.toBeInTheDocument();
  });

  it("shows a user-mode dashboard summary before advanced diagnostics", async () => {
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const dashboard = await screen.findByLabelText("用户态 dashboard");
    expect(within(dashboard).getByText("助手状态")).toBeInTheDocument();
    expect(within(dashboard).getByText("当前任务")).toBeInTheDocument();
    expect(within(dashboard).getByText(/授权/)).toBeInTheDocument();
    expect(within(dashboard).getByText("未评估风险")).toBeInTheDocument();
    expect(within(dashboard).getByText("路由待命")).toBeInTheDocument();
    expect(within(dashboard).getByText("暂无最近执行")).toBeInTheDocument();
    expect(screen.getByText("诊断/高级")).toBeInTheDocument();
  });

  it("shows route denial detail in the user-mode dashboard", async () => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "blocked",
      message: "Ghostty cannot continue.",
      route: "ghostty",
      routeReason: "Configured app policy blocked Ghostty.",
      denialKind: "app_policy",
      policyKind: "app-policy"
    }));
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const dashboard = await screen.findByLabelText("用户态 dashboard");
    expect(within(dashboard).getByText("应用策略拒绝")).toBeInTheDocument();
    expect(within(dashboard).getByText(
      "ghostty · Configured app policy blocked Ghostty. · 拒绝 app_policy · 策略 app-policy"
    )).toBeInTheDocument();
  });

  it("shows explicit task-event route outcomes in the user-mode dashboard", async () => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "blocked",
      message: "Current Chrome route cannot continue.",
      routeOutcome: {
        kind: "chrome_host_policy_denied",
        title: "Chrome host policy denied route",
        value: "chrome_host_policy_denied",
        detail: "Chrome host policy blocked token=task-secret",
        tone: "danger",
        source: "task-event",
        routeLabel: "chrome",
        state: "blocked",
        policyKind: "chrome-host-policy"
      }
    }));
    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    const dashboard = await screen.findByLabelText("用户态 dashboard");
    expect(within(dashboard).getByText("Chrome 站点策略拒绝")).toBeInTheDocument();
    expect(within(dashboard).getByText(
      "chrome · Chrome host policy blocked token=[redacted] · 策略 chrome-host-policy"
    )).toBeInTheDocument();
  });

  it("shows startup guard warnings as a non-blocking pet bubble", async () => {
    const api = window.skfiy as DesktopApi;
    api.getStartupWarnings = vi.fn<DesktopApi["getStartupWarnings"]>().mockResolvedValue([
      {
        id: "tmux-launch",
        title: "tmux 启动会影响权限归属",
        message: "用户可见测试请通过 open -na dist/skfiy.app 启动。"
      }
    ]);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("tmux 启动会影响权限归属")).toBeInTheDocument();
    });
    expect(screen.getByText("用户可见测试请通过 open -na dist/skfiy.app 启动。")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /command/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "执行" })).not.toBeInTheDocument();
    expect(api.setWindowMode).toHaveBeenLastCalledWith("expanded");
  });

  it("shows only Computer Use permissions in settings and opens the matching macOS pane", async () => {
    const api = window.skfiy as DesktopApi & {
      getPermissions: () => Promise<{
        screenRecording: { state: "granted" | "denied" | "not-determined" | "unknown" };
        accessibility: { state: "granted" | "denied" | "not-determined" | "unknown" };
      }>;
      openPermissionSettings: (
        permission: "screen-recording" | "accessibility"
      ) => Promise<void>;
    };
    api.getPermissions = vi.fn().mockResolvedValue({
      screenRecording: { state: "denied" },
      accessibility: { state: "granted" },
    });
    api.openPermissionSettings = vi.fn().mockResolvedValue(undefined);

    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    await waitFor(() => {
      expect(screen.getByText("权限")).toBeInTheDocument();
    });
    const permissionPanel = screen.getByLabelText("权限");
    expect(within(permissionPanel).getByText("屏幕录制")).toBeInTheDocument();
    expect(within(permissionPanel).getByText("辅助功能")).toBeInTheDocument();
    expect(screen.queryByText("麦克风")).not.toBeInTheDocument();
    expect(screen.queryByText("语音识别")).not.toBeInTheDocument();
    expect(screen.getByText("未授权")).toBeInTheDocument();
    expect(screen.getByText("已授权")).toBeInTheDocument();

    fireEvent.click(within(permissionPanel).getByRole("button", { name: "打开屏幕录制设置" }));

    expect(api.openPermissionSettings).toHaveBeenCalledWith("screen-recording");
  });

  it("shows desktop session blockers in settings when permissions are granted", async () => {
    const api = window.skfiy as DesktopApi;
    api.getPermissions = vi.fn<DesktopApi["getPermissions"]>().mockResolvedValue({
      screenRecording: { state: "granted" },
      accessibility: { state: "granted" },
    });
    api.getDesktopSessionDiagnostics = vi
      .fn<DesktopApi["getDesktopSessionDiagnostics"]>()
      .mockResolvedValue({
        state: "blocked",
        status: {
          controllable: false,
          frontmostBundleId: "com.apple.loginwindow",
          frontmostLocalizedName: "loginwindow",
          frontmostProcessIdentifier: 591
        },
        reason: "Desktop session is locked by loginwindow (pid 591). Unlock the Mac and keep the display awake, then retry."
      });

    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    await waitFor(() => {
      expect(screen.getByText("桌面会话")).toBeInTheDocument();
    });
    expect(screen.getByText("不可控")).toBeInTheDocument();
    expect(screen.getByLabelText("桌面会话阻塞原因")).toHaveTextContent(
      "Desktop session is locked by loginwindow"
    );
  });

  it("does not load or expose obsolete audio provider settings in the pet settings bubble", async () => {
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    await waitFor(() => {
      expect(screen.getByText("日常设置")).toBeInTheDocument();
    });
    expect(screen.queryByText("语音入口")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Audio provider")).not.toBeInTheDocument();
    expect(screen.queryByText(/macOS 语音/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /语音/ })).not.toBeInTheDocument();
  });

  it("shows app policy choices and updates app allowlist decisions from settings", async () => {
    const api = window.skfiy as DesktopApi;
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    await waitFor(() => {
      expect(screen.getByText("应用策略")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "允许 Ghostty" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "询问 Chrome" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    fireEvent.click(screen.getByRole("button", { name: "拒绝 Chrome" }));

    await waitFor(() => {
      expect(api.setAppPolicy).toHaveBeenCalledWith({
        bundleId: "com.google.Chrome",
        policy: "deny"
      });
    });
    expect(screen.getByRole("button", { name: "拒绝 Chrome" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("shows planner provider choices and updates Computer Use planner mode from settings", async () => {
    const api = window.skfiy as DesktopApi;
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.click(screen.getByText("诊断/高级"));

    await waitFor(() => {
      expect(screen.getByText("Computer Use Planner")).toBeInTheDocument();
    });
    expect(screen.getByText("本地确定性")).toBeInTheDocument();
    expect(screen.getByText("External CUA")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "选择本地确定性规划" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    fireEvent.click(screen.getByRole("button", { name: "选择关闭规划" }));

    await waitFor(() => {
      expect(api.setPlannerProviderSettings).toHaveBeenCalledWith({ mode: "disabled" });
    });
    expect(screen.getByRole("button", { name: "选择关闭规划" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("shows background agent provider choices separately from Computer Use planner", async () => {
    const api = window.skfiy as DesktopApi;
    api.getAssistantAgentSettings = vi
      .fn<DesktopApi["getAssistantAgentSettings"]>()
      .mockResolvedValue(createAssistantAgentFixture("codex"));

    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    expect(await screen.findByText("Background Agent")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "选择 Codex background agent" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "选择 Claude Code background agent" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "选择 Hermes background agent" })).toBeInTheDocument();

    fireEvent.click(screen.getByText("诊断/高级"));
    expect(await screen.findByText("Computer Use Planner")).toBeInTheDocument();
  });

  it("selects Codex as the background agent provider", async () => {
    const api = window.skfiy as DesktopApi;
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.click(await screen.findByRole("button", { name: "选择 Codex background agent" }));

    await waitFor(() => {
      expect(api.setAssistantAgentSettings).toHaveBeenCalledWith({ mode: "codex" });
    });
    expect(screen.getByRole("button", { name: "选择 Codex background agent" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("selects Hermes as the background agent provider", async () => {
    const api = window.skfiy as DesktopApi;
    api.getAssistantAgentSettings = vi
      .fn<DesktopApi["getAssistantAgentSettings"]>()
      .mockResolvedValue(createAssistantAgentFixture("hermes"));
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.click(await screen.findByRole("button", { name: "选择 Hermes background agent" }));

    await waitFor(() => {
      expect(api.setAssistantAgentSettings).toHaveBeenCalledWith({ mode: "hermes" });
    });
    expect(screen.getByRole("button", { name: "选择 Hermes background agent" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("shows concise external CUA configuration status", async () => {
    const api = window.skfiy as DesktopApi;
    api.getPlannerProviderSettings = vi.fn<DesktopApi["getPlannerProviderSettings"]>()
      .mockResolvedValue({
        mode: "external-cua",
        externalProviderLabel: "External CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      });
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.click(screen.getByText("诊断/高级"));

    const planner = await screen.findByLabelText("Computer Use Planner");
    expect(within(planner).getAllByText("External CUA").length).toBeGreaterThan(0);
    expect(within(planner).getByText("External CUA 已配置")).toBeInTheDocument();
    expect(within(planner).getByText("在 dashboard 中配置")).toBeInTheDocument();
    expect(screen.queryByText("Endpoint 已配置")).not.toBeInTheDocument();
    expect(screen.queryByText("API Key 已配置")).not.toBeInTheDocument();
  });

  it("keeps heavy provider configuration out of the pet settings bubble", async () => {
    const api = window.skfiy as DesktopApi;
    api.getPlannerProviderSettings = vi.fn<DesktopApi["getPlannerProviderSettings"]>()
      .mockResolvedValue({
        mode: "external-cua",
        externalProviderLabel: "External CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      });
    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.click(screen.getByText("诊断/高级"));

    const planner = await screen.findByLabelText("Computer Use Planner");
    expect(within(planner).getAllByText("External CUA").length).toBeGreaterThan(0);
    expect(within(planner).getByText("在 dashboard 中配置")).toBeInTheDocument();
    expect(screen.queryByText("https://cua.example.test/plan")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("https://cua.example.test/plan")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /endpoint/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/api key/i)).not.toBeInTheDocument();
  });

  it("shows the latest local replay transcript in settings", async () => {
    const api = window.skfiy as DesktopApi & {
      getTurnReplay: () => Promise<{
        transcript: {
          command?: string;
          risk?: { level: string; reason: string; requiresApproval: boolean };
          planner?: {
            providerLabel: string;
            input: string;
            command: string;
            rationale?: string;
          };
          approvalRequired: boolean;
          apps: Array<{ name: string; bundleId?: string; pid?: number }>;
          screenshots: Array<{ stage: "before" | "after"; path: string }>;
          actions: Array<{
            type: string;
            text?: string;
            key?: string;
            actionType?: string;
            status?: string;
            message?: string;
          }>;
          outcome: string;
        };
        timeline: Array<{ status: string; message?: string }>;
      }>;
    };
    api.getTurnReplay = vi.fn().mockResolvedValue({
      transcript: {
        command: "pwd",
        risk: {
          level: "low",
          reason: "Read-only terminal command.",
          requiresApproval: false
        },
        planner: {
          providerLabel: "External CUA",
          input: "打开 Ghostty 执行 pwd 并截图",
          command: "pwd",
          rationale: "Read the current working directory."
        },
        approvalRequired: false,
        apps: [{ name: "Ghostty", bundleId: "com.mitchellh.ghostty", pid: 54502 }],
        screenshots: [
          {
            stage: "before",
            path: "/tmp/before.png",
            grounding: {
              recommendation: "structured_first",
              sources: [
                {
                  source: "macos_accessibility",
                  status: "covered",
                  observedElementCount: 1,
                  labelCount: 1,
                  notes: []
                }
              ]
            }
          },
          {
            stage: "after",
            path: "/tmp/after.png",
            grounding: {
              recommendation: "structured_first",
              sources: [
                {
                  source: "macos_accessibility",
                  status: "covered",
                  observedElementCount: 1,
                  labelCount: 1,
                  notes: []
                }
              ]
            }
          }
        ],
        actions: [
          { type: "type_text", text: "pwd" },
          { type: "press_key", key: "enter" },
          {
            type: "verify",
            actionType: "press_key",
            status: "passed",
            message: "press_key helper result accepted."
          }
        ],
        outcome: "completed"
      },
      timeline: [
        { status: "executing", message: "Typing command in Ghostty." },
        { status: "completed", message: "Command submitted to Ghostty." }
      ]
    });

    render(<App />);

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.click(screen.getByText("诊断/高级"));

    let replayPanel: HTMLElement | undefined;
    await waitFor(() => {
      replayPanel = screen.getByLabelText("本地回放");
      expect(replayPanel).toBeInTheDocument();
    });
    const replay = within(replayPanel as HTMLElement);
    expect(replay.getAllByText("pwd").length).toBeGreaterThan(0);
    expect(replay.getByText(/External CUA: pwd/)).toBeInTheDocument();
    expect(replay.getByText(/Read the current working directory/)).toBeInTheDocument();
    expect(replay.getByText("low")).toBeInTheDocument();
    expect(replay.getByText(/type_text/)).toBeInTheDocument();
    expect(replay.getByText(/verify: press_key passed/)).toBeInTheDocument();
    expect(replay.getByText(/\/tmp\/after\.png/)).toBeInTheDocument();
    expect(replay.getAllByText(/structured_first/).length).toBeGreaterThan(0);
    expect(replay.getByText(/Command submitted to Ghostty/)).toBeInTheDocument();
  });

  it("switches from the agent panel to settings on right click", async () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    fireEvent.click(pet);
    expect(screen.getByLabelText(/skfiy agent status/i)).toBeInTheDocument();

    fireEvent.contextMenu(pet);

    expect(screen.getByLabelText(/skfiy settings/i)).toBeInTheDocument();
    expect(screen.queryByLabelText("语音转写")).not.toBeInTheDocument();
  });

  it("renders each task status and switches pet animation from task events", () => {
    render(<App />);

    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Idle");

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    expect(pet).toHaveAttribute("data-atlas-state", "idle");

    const cases: Array<[TaskEvent["status"], string, string, string]> = [
      ["waiting", "Waiting", "Waiting for adapter readiness", "waiting"],
      ["observing", "Observing", "Reading the screen", "review"],
      ["executing", "Executing", "Typing in Ghostty", "running"],
      ["verifying", "Verifying", "Checking the requested result", "review"],
      ["approval_required", "Approval required", "Needs a human check", "waiting"],
      ["needs_confirmation", "Needs confirmation", "Verification failed", "waiting"],
      ["needs_clarification", "Needs clarification", "Clarify the target app", "waiting"],
      ["completed", "Completed", "Task finished", "waving"],
      ["failed", "Failed", "Could not complete", "failed"]
    ];

    for (const [status, label, message, animation] of cases) {
      act(() => emitTaskEvent({ status, message }));

      expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent(label);
      expect(screen.getByText(message)).toBeInTheDocument();
      expect(pet).toHaveAttribute("data-atlas-state", animation);
    }
  });

  it("renders denied as a cancel-safe terminal state without approval controls", () => {
    render(<App />);

    act(() => emitTaskEvent({ status: "denied" }));

    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Denied");
    expect(screen.getByText("请求已拒绝，未执行动作.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "确认" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "拒绝" })).not.toBeInTheDocument();
  });

  it("renders blocked as an environment blocker instead of a generic failure", () => {
    render(<App />);

    act(() => emitTaskEvent({ status: "blocked" }));

    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Blocked");
    expect(screen.getByText("环境阻塞，无法继续执行.")).toBeInTheDocument();
  });

  it("renders cancelled as a stopped task instead of idle or failed", () => {
    render(<App />);

    act(() => emitTaskEvent({ status: "cancelled" }));

    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Cancelled");
    expect(screen.getByText("任务已停止.")).toBeInTheDocument();
  });

  it("opens a fresh assistant input from a terminal task bubble click", () => {
    render(<App />);

    act(() => emitTaskEvent({ status: "cancelled", message: "Task stopped." }));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Idle");
    expect(screen.queryByText("Task stopped.")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/skfiy assistant input/i)).toBeInTheDocument();
  });

  it("does not move the pet window from a plain left click", () => {
    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    expect((window.skfiy as DesktopApi).moveWindowBy).not.toHaveBeenCalled();
  });

  it("opens a focused command input from a plain left click without moving the pet by drag", async () => {
    render(<App />);

    const api = window.skfiy as DesktopApi;
    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    fireEvent.click(pet);

    const input = screen.getByRole("textbox", { name: /ask skfiy/i });
    expect(input).toHaveFocus();
    expect(screen.getByLabelText(/skfiy assistant input/i)).toBeInTheDocument();
    expect(api.moveWindowBy).not.toHaveBeenCalled();
    await waitFor(() => expect(api.setWindowMode).toHaveBeenLastCalledWith("expanded"));
  });

  it("submits command input through the active pet command path", async () => {
    render(<App />);

    const api = window.skfiy as DesktopApi;
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    const input = screen.getByRole("textbox", { name: /ask skfiy/i });
    fireEvent.change(input, { target: { value: "打开 Ghostty 查看 pwd" } });
    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));

    await waitFor(() => {
      expect(api.runCommand).toHaveBeenCalledWith("打开 Ghostty 查看 pwd", { mode: "active" });
    });
    expect(screen.getByLabelText(/skfiy assistant input/i)).toBeInTheDocument();
    expect(screen.getByLabelText("你发送给 skfiy")).toHaveTextContent("打开 Ghostty 查看 pwd");
  });

  it("shows the selected Browser Context source, bounded preview, and distinct tab blockers", async () => {
    const api = window.skfiy as DesktopApi;
    const snapshot = createBrowserContextSourceFixture({
      state: "ready",
      selectedTabId: 42,
      selectedWindowId: 7,
      title: "Work queue",
      host: "work.example",
      freshness: {
        state: "fresh",
        observedAt: new Date(Date.now() - 2_000).toISOString(),
        ageMs: 2_000
      },
      preview: {
        categories: ["title", "url", "visible_text", "forms", "interactive_elements"],
        counts: {
          forms: 2,
          interactiveElements: 7,
          fillableForms: 1,
          sensitiveForms: 1
        },
        visibleTextChars: 834
      },
      tabs: [
        {
          tabId: 42,
          windowId: 7,
          title: "Work queue",
          host: "work.example",
          state: "eligible",
          screenshot: {
            state: "blocked",
            code: "chrome_capture_permission_missing",
            reason: "Chrome visible-tab capture permission is missing.",
            nextAction: "Grant Chrome capture permission."
          }
        },
        { tabId: 43, windowId: 7, title: "Docs", host: "docs.example", state: "eligible" },
        { tabId: 44, title: "Chrome settings", state: "blocked", code: "internal_chrome_page", reason: "Chrome internal pages cannot be observed." },
        { tabId: 45, title: "Local report", state: "blocked", code: "file_url_not_supported", reason: "Local file pages are unsupported." },
        { tabId: 46, title: "Denied", host: "denied.example", state: "blocked", code: "blocked_by_host_policy", reason: "Host policy denied this page." },
        { tabId: 47, title: "Needs access", host: "access.example", state: "blocked", code: "blocked_by_chrome_host_permission", reason: "Grant Chrome site access." },
        { tabId: 48, title: "Reload me", host: "reload.example", state: "blocked", code: "content_script_not_loaded", reason: "Reload the content script." }
      ]
    });
    api.getBrowserContextSource = vi.fn().mockResolvedValue({
      ...snapshot,
      url: "https://work.example/path?token=query-secret",
      requestId: "private-request-id",
      visibleText: "raw page text api_token=page-secret",
      preview: {
        ...snapshot.preview,
        rawFormValue: "typed-form-secret"
      }
    } as BrowserContextSourceSnapshot);

    render(<App />);
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    const source = await screen.findByLabelText("Browser Context source");
    expect(source).toHaveAttribute("data-state", "ready");
    expect(source).toHaveAttribute("data-freshness", "fresh");
    expect(within(source).getByLabelText("Browser Context 状态")).toHaveTextContent(
      "Work queue work.example Tab 42 Ready Fresh 2s"
    );
    expect(screen.getByRole("status", { name: "Background Agent 状态" })).toHaveTextContent(
      "Codex"
    );

    fireEvent.click(within(source).getByRole("button", { name: "展开 Browser Context 来源" }));
    expect(within(source).getByLabelText("Browser Context bounded preview")).toHaveTextContent(
      "title url visible text forms interactive elements"
    );
    expect(within(source).getByLabelText("Browser Context bounded preview")).toHaveTextContent(
      "Will share with this turn"
    );
    expect(within(source).getByLabelText("Browser Context bounded preview")).toHaveTextContent(
      "834 text chars"
    );
    expect(within(source).getByLabelText("Browser Context bounded preview")).toHaveTextContent(
      "2 forms 7 interactive 1 fillable 1 sensitive"
    );
    expect(within(source).getByRole("button", { name: "选择 Browser Context 标签页 Docs" }))
      .toBeEnabled();
    const screenshot = within(source).getByLabelText("Browser Context screenshot Work queue");
    expect(screenshot).toHaveAttribute("data-state", "blocked");
    expect(screenshot).toHaveAttribute("data-code", "chrome_capture_permission_missing");
    expect(screenshot).toHaveTextContent("Screenshot blocked");
    expect(screenshot).toHaveTextContent("Chrome visible-tab capture permission is missing.");
    expect(screenshot).toHaveTextContent("Grant Chrome capture permission.");

    for (const [title, code, reason] of [
      ["Chrome settings", "internal_chrome_page", "Chrome internal pages cannot be observed."],
      ["Local report", "file_url_not_supported", "Local file pages are unsupported."],
      ["Denied", "blocked_by_host_policy", "Host policy denied this page."],
      ["Needs access", "blocked_by_chrome_host_permission", "Grant Chrome site access."],
      ["Reload me", "content_script_not_loaded", "Reload the content script."]
    ]) {
      const row = within(source).getByLabelText(`Browser Context 标签页 ${title}`);
      expect(row).toHaveAttribute("data-code", code);
      expect(row).toHaveTextContent(reason);
      expect(within(row).getByRole("button", { name: `选择 Browser Context 标签页 ${title}` }))
        .toBeDisabled();
    }

    expect(source).not.toHaveTextContent("query-secret");
    expect(source).not.toHaveTextContent("private-request-id");
    expect(source).not.toHaveTextContent("page-secret");
    expect(source).not.toHaveTextContent("typed-form-secret");
  });

  it("runs Browser Context source actions through one serialized control path", async () => {
    const api = window.skfiy as DesktopApi;
    const ready = createBrowserContextSourceFixture({
      state: "ready",
      selectedTabId: 42,
      title: "Work queue",
      host: "work.example",
      freshness: { state: "fresh", ageMs: 0 },
      preview: {
        categories: ["title", "visible_text"],
        counts: {},
        visibleTextChars: 120
      },
      tabs: [
        { tabId: 42, title: "Work queue", host: "work.example", state: "eligible" },
        { tabId: 43, title: "Docs", host: "docs.example", state: "eligible" }
      ]
    });
    const selected = {
      ...ready,
      selectedTabId: 43,
      title: "Docs",
      host: "docs.example"
    };
    const paused = { ...selected, state: "paused" as const };
    const empty = createBrowserContextSourceFixture({
      state: "empty",
      tabs: ready.tabs,
      freshness: { state: "unknown" }
    });
    const disconnected = createBrowserContextSourceFixture();
    let resolveRefresh: ((snapshot: BrowserContextSourceSnapshot) => void) | undefined;
    api.getBrowserContextSource = vi.fn().mockResolvedValue(ready);
    api.selectBrowserContextTab = vi.fn().mockResolvedValue(selected);
    api.pauseBrowserContextSource = vi.fn().mockResolvedValue(paused);
    api.resumeBrowserContextSource = vi.fn().mockResolvedValue(selected);
    api.clearBrowserContextSource = vi.fn().mockResolvedValue(empty);
    api.disconnectBrowserContextSource = vi.fn().mockResolvedValue(disconnected);
    api.refreshBrowserContextSource = vi.fn().mockReturnValue(
      new Promise<BrowserContextSourceSnapshot>((resolve) => {
        resolveRefresh = resolve;
      })
    );

    render(<App />);
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    const source = await screen.findByLabelText("Browser Context source");
    fireEvent.click(within(source).getByRole("button", { name: "展开 Browser Context 来源" }));

    fireEvent.click(within(source).getByRole("button", { name: "选择 Browser Context 标签页 Docs" }));
    await waitFor(() => expect(api.selectBrowserContextTab).toHaveBeenCalledWith(43));
    expect(within(source).getByLabelText("Browser Context 状态")).toHaveTextContent("Docs");

    const refresh = within(source).getByRole("button", { name: "刷新 Browser Context" });
    act(() => {
      refresh.click();
      refresh.click();
    });
    expect(api.refreshBrowserContextSource).toHaveBeenCalledTimes(1);
    expect(refresh).toBeDisabled();
    expect(source).toHaveAttribute("aria-busy", "true");
    await act(async () => resolveRefresh?.(selected));

    fireEvent.click(within(source).getByRole("button", { name: "暂停 Browser Context" }));
    await waitFor(() => expect(api.pauseBrowserContextSource).toHaveBeenCalledTimes(1));
    expect(source).toHaveAttribute("data-state", "paused");
    expect(within(source).getByLabelText("Browser Context bounded preview")).toHaveTextContent(
      "Bounded preview · not attached"
    );
    fireEvent.click(within(source).getByRole("button", { name: "恢复 Browser Context" }));
    await waitFor(() => expect(api.resumeBrowserContextSource).toHaveBeenCalledTimes(1));
    expect(source).toHaveAttribute("data-state", "ready");

    fireEvent.click(within(source).getByRole("button", { name: "清除当前轮 Browser Context" }));
    await waitFor(() => expect(api.clearBrowserContextSource).toHaveBeenCalledTimes(1));
    expect(source).toHaveAttribute("data-state", "empty");

    fireEvent.click(within(source).getByRole("button", { name: "断开 Browser Context" }));
    await waitFor(() => expect(api.disconnectBrowserContextSource).toHaveBeenCalledTimes(1));
    expect(source).toHaveAttribute("data-state", "disconnected");
    expect(within(source).getByLabelText("Browser Context 状态")).not.toHaveTextContent("Ready");
  });

  it("never describes stale or disconnected Browser Context as ready", async () => {
    const api = window.skfiy as DesktopApi;
    api.getBrowserContextSource = vi.fn().mockResolvedValue(createBrowserContextSourceFixture({
      state: "stale",
      selectedTabId: 42,
      title: "Old page",
      host: "old.example",
      freshness: { state: "stale", ageMs: 400_000 },
      tabs: [{ tabId: 42, title: "Old page", host: "old.example", state: "eligible" }]
    }));

    render(<App />);
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    const source = await screen.findByLabelText("Browser Context source");
    expect(source).toHaveAttribute("data-state", "stale");
    expect(source).toHaveAttribute("data-freshness", "stale");
    expect(within(source).getByLabelText("Browser Context 状态")).toHaveTextContent("Stale");
    expect(within(source).getByLabelText("Browser Context 状态")).not.toHaveTextContent("Ready");

    act(() => emitBrowserContextSourceChanged(createBrowserContextSourceFixture()));
    expect(source).toHaveAttribute("data-state", "disconnected");
    expect(within(source).getByLabelText("Browser Context 状态")).toHaveTextContent("Disconnected");
    expect(within(source).getByLabelText("Browser Context 状态")).not.toHaveTextContent("Ready");
  });

  it("visibly expires a ready Browser Context source without waiting for another IPC event", async () => {
    vi.useFakeTimers();
    const observedAt = "2026-07-12T08:00:00.000Z";
    vi.setSystemTime(new Date(observedAt));
    const api = window.skfiy as DesktopApi;
    api.getBrowserContextSource = vi.fn().mockResolvedValue(createBrowserContextSourceFixture({
      state: "ready",
      selectedTabId: 42,
      title: "Expiring page",
      host: "expiry.example",
      freshness: { state: "fresh", observedAt, ageMs: 0 },
      preview: { categories: ["visible_text"], counts: {}, visibleTextChars: 120 },
      tabs: [{ tabId: 42, title: "Expiring page", host: "expiry.example", state: "eligible" }]
    }));

    render(<App />);
    await act(async () => Promise.resolve());
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    const source = screen.getByLabelText("Browser Context source");
    fireEvent.click(within(source).getByRole("button", { name: "展开 Browser Context 来源" }));
    expect(source).toHaveAttribute("data-state", "ready");
    expect(within(source).getByLabelText("Browser Context bounded preview")).toHaveTextContent(
      "Will share with this turn"
    );

    act(() => vi.advanceTimersByTime(BROWSER_CONTEXT_SOURCE_FRESHNESS_MS + 1));

    expect(source).toHaveAttribute("data-state", "stale");
    expect(source).toHaveAttribute("data-freshness", "stale");
    expect(within(source).getByLabelText("Browser Context 状态")).not.toHaveTextContent("Ready");
    expect(within(source).getByLabelText("Browser Context bounded preview")).toHaveTextContent(
      "Bounded preview · not attached"
    );
  });

  it("applies source change events so sending a turn immediately shows consumed context as clear", async () => {
    const api = window.skfiy as DesktopApi;
    const ready = createBrowserContextSourceFixture({
      state: "ready",
      selectedTabId: 42,
      title: "One-shot page",
      host: "turn.example",
      freshness: { state: "fresh", ageMs: 0 },
      tabs: [{ tabId: 42, title: "One-shot page", host: "turn.example", state: "eligible" }]
    });
    api.getBrowserContextSource = vi.fn().mockResolvedValue(ready);
    api.runCommand = vi.fn().mockImplementation(async () => {
      emitBrowserContextSourceChanged(createBrowserContextSourceFixture({
        state: "empty",
        tabs: ready.tabs,
        freshness: { state: "unknown" }
      }));
    });

    render(<App />);
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    const source = await screen.findByLabelText("Browser Context source");
    expect(source).toHaveAttribute("data-state", "ready");
    fireEvent.change(screen.getByRole("textbox", { name: /ask skfiy/i }), {
      target: { value: "Summarize this page" }
    });
    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));

    await waitFor(() => expect(api.runCommand).toHaveBeenCalledTimes(1));
    expect(source).toHaveAttribute("data-state", "empty");
    expect(within(source).getByLabelText("Browser Context 状态")).toHaveTextContent("Clear");
    expect(within(source).getByLabelText("Browser Context 状态")).not.toHaveTextContent(
      "One-shot page"
    );
  });

  it("keeps the conversation panel usable while waiting for the background agent", async () => {
    const api = window.skfiy as DesktopApi;
    let resolveRunCommand: (() => void) | undefined;
    api.runCommand = vi.fn<DesktopApi["runCommand"]>().mockImplementation(
      () => new Promise<void>((resolve) => {
        resolveRunCommand = resolve;
      })
    );
    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.change(screen.getByRole("textbox", { name: /ask skfiy/i }), {
      target: { value: "你好" }
    });
    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));

    await waitFor(() => expect(api.runCommand).toHaveBeenCalledWith("你好", { mode: "active" }));
    expect(screen.getByLabelText(/skfiy assistant input/i)).toBeInTheDocument();
    expect(screen.getByText("Background Agent 正在回复...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "发送给 skfiy" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Stop Background Agent turn" })).toBeEnabled();

    act(() => resolveRunCommand?.());
  });

  it("serializes duplicate provider Stop clicks beside the composer", async () => {
    const api = window.skfiy as DesktopApi;
    let resolveRunCommand: (() => void) | undefined;
    api.runCommand = vi.fn<DesktopApi["runCommand"]>().mockImplementation(
      () => new Promise<void>((resolve) => {
        resolveRunCommand = resolve;
      })
    );
    api.stopTask = vi.fn<DesktopApi["stopTask"]>().mockImplementation(
      () => new Promise<void>(() => undefined)
    );
    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.change(screen.getByRole("textbox", { name: /ask skfiy/i }), {
      target: { value: "请先分析这个任务" }
    });
    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));
    const stop = await screen.findByRole("button", { name: "Stop Background Agent turn" });
    act(() => {
      stop.click();
      stop.click();
    });

    expect(api.stopTask).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Stopping Background Agent turn" })).toBeDisabled();
    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Planned");
    act(() => resolveRunCommand?.());
  });

  it("uses only the authoritative Task Control Stop after a provider turn enters Computer Use", async () => {
    const api = window.skfiy as DesktopApi;
    let resolveRunCommand: (() => void) | undefined;
    api.runCommand = vi.fn<DesktopApi["runCommand"]>().mockImplementation(
      () => new Promise<void>((resolve) => {
        resolveRunCommand = resolve;
      })
    );
    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.change(screen.getByRole("textbox", { name: /ask skfiy/i }), {
      target: { value: "请在 Ghostty 执行任务" }
    });
    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));
    expect(await screen.findByRole("button", { name: "Stop Background Agent turn" })).toBeEnabled();

    act(() => emitTaskEvent({
      status: "approval_required",
      taskControl: createTaskControlApprovalFixture()
    } as TaskEvent));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    expect(screen.getByRole("button", { name: "Stop task" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Stop Background Agent turn" }))
      .not.toBeInTheDocument();
    expect(screen.getAllByText("Stop")).toHaveLength(1);
    act(() => resolveRunCommand?.());
  });

  it("shows the assistant reply in the same panel and keeps input ready for follow-up", async () => {
    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.change(screen.getByRole("textbox", { name: /ask skfiy/i }), {
      target: { value: "你好" }
    });
    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));

    act(() => emitTaskEvent({
      status: "completed",
      message: "Codex: 你好，我在。"
    }));

    expect(screen.getByLabelText("skfiy 回复")).toHaveTextContent("你好，我在。");
    expect(screen.getByRole("textbox", { name: /ask skfiy/i })).not.toBeDisabled();
  });

  it("shows background agent provider failures as an inline conversation error", async () => {
    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    fireEvent.change(screen.getByRole("textbox", { name: /ask skfiy/i }), {
      target: { value: "你好" }
    });
    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));

    act(() => emitTaskEvent({
      status: "failed",
      message: "Assistant agent failed: codex exited with code 1"
    }));

    const reply = screen.getByLabelText("skfiy 回复");
    expect(reply).toHaveAttribute("data-state", "error");
    expect(reply).toHaveTextContent("Assistant agent failed: codex exited with code 1");
    expect(screen.getByRole("textbox", { name: /ask skfiy/i })).not.toBeDisabled();
  });

  it("maps planned and running canonical statuses to non-idle pet animation", () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);

    act(() => emitTaskEvent({ status: "planned" }));
    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Planned");
    expect(pet).not.toHaveAttribute("data-atlas-state", "idle");

    act(() => emitTaskEvent({ status: "running" }));
    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Running");
    expect(pet).not.toHaveAttribute("data-atlas-state", "idle");
  });

  it("exposes state-aware keyboard paths for chat and settings", () => {
    render(<App />);

    const pet = screen.getByRole("button", { name: /skfiy desktop pet.*idle/i });
    expect(pet.tagName.toLowerCase()).toBe("button");

    fireEvent.keyDown(pet, { key: "Enter" });
    expect(screen.getByLabelText("skfiy assistant panel")).toBeInTheDocument();

    fireEvent.keyDown(pet, { key: "F10", shiftKey: true });
    expect(screen.getByLabelText("skfiy settings")).toBeInTheDocument();

    act(() => emitTaskEvent({ status: "blocked", message: "Sensitive path omitted" }));
    expect(pet).toHaveAccessibleName(/skfiy desktop pet.*blocked/i);
    expect(pet).toHaveAttribute("data-atlas-state", "failed");
  });

  it("announces and requests fixed-copy approval attention without task content", async () => {
    render(<App />);
    const api = window.skfiy as DesktopApi;
    const snapshot = createTaskControlApprovalFixture();
    snapshot.message = "Run rm -rf /Users/example/private.txt";
    snapshot.plan.target = "private-page.example/account";

    act(() => emitTaskEvent({
      status: "approval_required",
      message: snapshot.message,
      command: "rm -rf /Users/example/private.txt",
      taskControl: snapshot
    } as TaskEvent));

    const announcement = await screen.findByLabelText("skfiy attention");
    expect(announcement).toHaveAttribute("role", "status");
    expect(announcement).toHaveAttribute("aria-live", "assertive");
    expect(announcement).toHaveTextContent("需要确认");
    expect(announcement).not.toHaveTextContent("private");
    expect(announcement).not.toHaveTextContent("rm -rf");
    await waitFor(() => expect(api.notifyPetAttention).toHaveBeenCalledWith({
      kind: "approval",
      executionId: "execution-1"
    }));
  });

  it("requests one fixed-copy long-running attention notice after the bounded delay", () => {
    vi.useFakeTimers();
    render(<App />);
    const api = window.skfiy as DesktopApi;

    act(() => emitTaskEvent({
      status: "executing",
      taskControl: createTaskControlFixture()
    } as TaskEvent));
    expect(api.notifyPetAttention).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(30_000));

    expect(api.notifyPetAttention).toHaveBeenCalledTimes(1);
    expect(api.notifyPetAttention).toHaveBeenCalledWith({
      kind: "long-running",
      executionId: "execution-1"
    });
    expect(screen.getByLabelText("skfiy attention")).toHaveTextContent("任务仍在进行");
  });

  it("keeps the long-running deadline across active Task Control phase changes", () => {
    vi.useFakeTimers();
    render(<App />);
    const api = window.skfiy as DesktopApi;

    act(() => emitTaskEvent({
      status: "waiting",
      taskControl: createTaskControlFixture({ phase: "waiting", status: "waiting" })
    } as TaskEvent));
    act(() => vi.advanceTimersByTime(20_000));
    act(() => emitTaskEvent({
      status: "executing",
      taskControl: createTaskControlFixture({ phase: "executing", status: "executing" })
    } as TaskEvent));
    act(() => vi.advanceTimersByTime(9_999));
    act(() => emitTaskEvent({
      status: "verifying",
      taskControl: createTaskControlFixture({ phase: "verifying", status: "verifying" })
    } as TaskEvent));

    expect(api.notifyPetAttention).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));

    expect(api.notifyPetAttention).toHaveBeenCalledTimes(1);
    expect(api.notifyPetAttention).toHaveBeenCalledWith({
      kind: "long-running",
      executionId: "execution-1"
    });
  });

  it.each([
    ["completed", "completed"],
    ["failed", "failure"]
  ] as const)("requests fixed-copy %s terminal attention", async (status, kind) => {
    render(<App />);
    const api = window.skfiy as DesktopApi;
    const snapshot = createTaskControlFixture({
      phase: "terminal",
      status,
      outcome: status,
      replayAvailable: true
    });

    act(() => emitTaskEvent({
      status,
      message: "Sensitive terminal details /Users/example/private.txt",
      taskControl: snapshot
    } as TaskEvent));

    await waitFor(() => expect(api.notifyPetAttention).toHaveBeenCalledWith({
      kind,
      executionId: "execution-1"
    }));
    expect(screen.getByLabelText("skfiy attention")).not.toHaveTextContent("private.txt");
  });

  it("moves the window from pet pointer dragging, including upward movement", () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    const api = window.skfiy as DesktopApi;

    vi.spyOn(pet, "getBoundingClientRect").mockReturnValue({
      x: 114,
      y: 15,
      left: 114,
      top: 15,
      width: 90,
      height: 66,
      right: 204,
      bottom: 81,
      toJSON: () => ({})
    } as DOMRect);

    fireEvent.pointerDown(pet, { button: 0, pointerId: 7, screenX: 100, screenY: 100 });
    fireEvent.pointerMove(pet, { pointerId: 7, screenX: 112, screenY: 42 });
    fireEvent.pointerMove(pet, { pointerId: 7, screenX: 112, screenY: 12 });
    fireEvent.pointerUp(pet, { pointerId: 7, screenX: 112, screenY: 12 });
    fireEvent.click(pet);

    expect(pet).toHaveAttribute("data-drag-mode", "manual");
    expect(api.moveWindowBy).toHaveBeenNthCalledWith(1, 12, -58, {
      x: 114,
      y: 15,
      width: 90,
      height: 66
    });
    expect(api.moveWindowBy).toHaveBeenNthCalledWith(2, 0, -30, {
      x: 114,
      y: 15,
      width: 90,
      height: 66
    });
    expect(screen.queryByLabelText(/skfiy command capsule/i)).not.toBeInTheDocument();
  });

  it("keeps small pointer jitter as a normal pet click", () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    const api = window.skfiy as DesktopApi;
    fireEvent.pointerDown(pet, { button: 0, pointerId: 9, screenX: 100, screenY: 100 });
    fireEvent.pointerMove(pet, { pointerId: 9, screenX: 102, screenY: 102 });
    fireEvent.pointerUp(pet, { pointerId: 9, screenX: 102, screenY: 102 });
    fireEvent.click(pet);

    expect(api.moveWindowBy).not.toHaveBeenCalled();
    expect(screen.getByLabelText("skfiy assistant panel")).toBeInTheDocument();
  });

  it("applies the main-owned panel placement and pet offset", async () => {
    const api = window.skfiy as DesktopApi;
    api.setWindowMode = vi.fn<DesktopApi["setWindowMode"]>(async (mode) => mode === "expanded"
      ? {
          placement: "above-left",
          petOffset: { x: 231, y: 411 },
          windowSize: { width: 320, height: 500 }
        }
      : {
          placement: "below-right",
          petOffset: { x: 1, y: 1 },
          windowSize: { width: 90, height: 90 }
        });
    render(<App />);

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    const stage = screen.getByLabelText("skfiy desktop stage");
    await waitFor(() => expect(stage).toHaveAttribute(
      "data-pet-panel-placement",
      "above-left"
    ));
    expect(stage).toHaveStyle({
      "--pet-offset-x": "231px",
      "--pet-offset-y": "411px"
    });

    await waitFor(() => expect(api.setWindowMode).toHaveBeenCalledTimes(3));
    vi.mocked(api.setWindowMode).mockClear();
    act(() => emitPetWindowLayoutInvalidated());
    await waitFor(() => expect(api.setWindowMode).toHaveBeenCalledWith("expanded"));
  });

  it("keeps the next intentional click after a cancelled drag", () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    fireEvent.pointerDown(pet, { button: 0, pointerId: 10, screenX: 100, screenY: 100 });
    fireEvent.pointerMove(pet, { pointerId: 10, screenX: 110, screenY: 100 });
    fireEvent.pointerCancel(pet, { pointerId: 10, screenX: 110, screenY: 100 });
    fireEvent.click(pet);

    expect(screen.getByLabelText("skfiy assistant panel")).toBeInTheDocument();
  });

  it("sends the visible pet rect when dragging", () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    const api = window.skfiy as DesktopApi;

    vi.spyOn(pet, "getBoundingClientRect").mockReturnValue({
      x: 114,
      y: 15,
      left: 114,
      top: 15,
      width: 90,
      height: 66,
      right: 204,
      bottom: 81,
      toJSON: () => ({})
    } as DOMRect);

    fireEvent.pointerDown(pet, { button: 0, pointerId: 1, screenX: 200, screenY: 200 });
    fireEvent.pointerMove(pet, { pointerId: 1, screenX: 210, screenY: 215 });

    expect(api.moveWindowBy).toHaveBeenCalledWith(10, 15, {
      x: 114,
      y: 15,
      width: 90,
      height: 66
    });
  });

  it("collapses transient panels when dragging starts", async () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    const api = window.skfiy as DesktopApi;

    fireEvent.click(pet);
    expect(screen.getByLabelText(/skfiy agent status/i)).toBeInTheDocument();

    fireEvent.pointerDown(pet, { button: 0, pointerId: 2, screenX: 100, screenY: 100 });
    fireEvent.pointerMove(pet, { pointerId: 2, screenX: 112, screenY: 110 });

    expect(api.moveWindowBy).toHaveBeenCalled();
    await waitFor(() => expect(api.setWindowMode).toHaveBeenLastCalledWith("compact"));
    expect(screen.queryByLabelText(/skfiy agent status/i)).not.toBeInTheDocument();
  });

  it("recaptures the visible pet rect when dragging starts from an open panel", async () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    const api = window.skfiy as DesktopApi;

    fireEvent.click(pet);
    await screen.findByLabelText(/skfiy agent status/i);

    vi.spyOn(pet, "getBoundingClientRect")
      .mockReturnValueOnce({
        x: 114,
        y: 433,
        left: 114,
        top: 433,
        width: 90,
        height: 66,
        right: 204,
        bottom: 499,
        toJSON: () => ({})
      } as DOMRect)
      .mockReturnValue({
        x: 114,
        y: 15,
        left: 114,
        top: 15,
        width: 90,
        height: 66,
        right: 204,
        bottom: 81,
        toJSON: () => ({})
      } as DOMRect);

    fireEvent.pointerDown(pet, { button: 0, pointerId: 3, screenX: 200, screenY: 200 });
    fireEvent.pointerMove(pet, { pointerId: 3, screenX: 210, screenY: 215 });

    expect(api.moveWindowBy).toHaveBeenCalledWith(10, 15, {
      x: 114,
      y: 15,
      width: 90,
      height: 66
    });
  });

  it("dismisses terminal task bubbles before compact pet dragging", async () => {
    render(<App />);

    const pet = screen.getByLabelText(/skfiy desktop pet/i);
    const api = window.skfiy as DesktopApi;

    act(() => emitTaskEvent({ status: "cancelled", message: "Task stopped." }));
    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Cancelled");

    fireEvent.pointerDown(pet, { button: 0, pointerId: 3, screenX: 100, screenY: 100 });
    fireEvent.pointerMove(pet, { pointerId: 3, screenX: 112, screenY: 42 });

    expect(api.moveWindowBy).toHaveBeenCalled();
    await waitFor(() => expect(api.setWindowMode).toHaveBeenLastCalledWith("compact"));
    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Idle");
    expect(screen.queryByText("Task stopped.")).not.toBeInTheDocument();
  });

  it.each(["waiting", "approval_required", "executing"] as const)(
    "remeasures an expanded %s task panel after dragging stops",
    async (status) => {
      render(<App />);

      const api = window.skfiy as DesktopApi;
      const pet = screen.getByLabelText(/skfiy desktop pet/i);
      act(() => emitTaskEvent({ status, message: "Task remains active." }));

      await waitFor(() => expect(api.setWindowMode).toHaveBeenCalledTimes(3));
      vi.mocked(api.setWindowMode).mockClear();

      fireEvent.pointerDown(pet, { button: 0, pointerId: 31, screenX: 100, screenY: 100 });
      fireEvent.pointerMove(pet, { pointerId: 31, screenX: 112, screenY: 110 });

      expect(api.moveWindowBy).toHaveBeenCalled();
      expect(api.setWindowMode).not.toHaveBeenCalled();
      fireEvent.pointerUp(pet, { pointerId: 31, screenX: 112, screenY: 110 });

      await waitFor(() => expect(api.setWindowMode).toHaveBeenCalledWith("expanded"));
      expect(screen.getByRole("status", { name: /task status/i })).toBeInTheDocument();
    }
  );

  it("uses a compact transparent window until an input, task, or settings bubble is visible", async () => {
    render(<App />);

    const api = window.skfiy as DesktopApi;
    expect(screen.getByLabelText(/skfiy desktop stage/i)).not.toHaveClass("panel-open");
    expect(api.setWindowMode).toHaveBeenLastCalledWith("compact");

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    await waitFor(() => {
      expect(api.setWindowMode).toHaveBeenLastCalledWith("expanded");
    });
    expect(screen.getByLabelText(/skfiy desktop stage/i)).toHaveClass("panel-open");

    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    await waitFor(() => {
      expect(api.setWindowMode).toHaveBeenLastCalledWith("compact");
    });
    expect(screen.getByLabelText(/skfiy desktop stage/i)).not.toHaveClass("panel-open");

    fireEvent.contextMenu(screen.getByLabelText(/skfiy desktop pet/i));

    await waitFor(() => {
      expect(api.setWindowMode).toHaveBeenLastCalledWith("expanded");
    });
  });

  it("stops an active task with the Escape stop-turn hotkey", () => {
    render(<App />);

    act(() => emitTaskEvent({ status: "executing", message: "Running" }));
    fireEvent.keyDown(window, { key: "Escape" });

    expect((window.skfiy as DesktopApi).stopTask).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent("Cancelled");
    expect(screen.getByText("任务已停止.")).toBeInTheDocument();
  });

  it("keeps legacy approval visible but refuses to send an unbound decision", () => {
    render(<App />);

    act(() => emitTaskEvent({ status: "approval_required", message: "Needs a human check" }));
    fireEvent.click(screen.getByRole("button", { name: "确认" }));

    const api = window.skfiy as DesktopApi;
    expect(api.approveTask).not.toHaveBeenCalled();
    expect(api.denyTask).not.toHaveBeenCalled();
    expect(screen.getByText("审批请求缺少当前 Task Control 计划绑定，未发送审批决定.")).toBeInTheDocument();
  });

  it("blocks a second prompt while an active Task Control approval stays visible", () => {
    const api = window.skfiy as DesktopApi;
    render(<App />);
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));
    const snapshot = createTaskControlApprovalFixture();

    act(() => emitTaskEvent({
      status: "approval_required",
      message: "Review this plan.",
      taskControl: snapshot
    } as TaskEvent));
    fireEvent.click(screen.getByLabelText(/skfiy desktop pet/i));

    const input = screen.getByRole("textbox", { name: /ask skfiy/i });
    expect(input).toBeDisabled();
    expect(screen.getByRole("button", { name: "发送给 skfiy" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "发送给 skfiy" }));
    expect(api.runCommand).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Computer Use task control")).toHaveAttribute(
      "data-status",
      "approval_required"
    );
  });

  it("shows Finder plan preview details inside the approval panel", () => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "approval_required",
      message: "Finder plan confirmation required before file operations.",
      finderPlanPreview: {
        rootPath: "/tmp/skfiy-finder-smoke",
        operationCount: 6,
        destructiveOperationCount: 0,
        createFolders: [
          "/tmp/skfiy-finder-smoke/Images",
          "/tmp/skfiy-finder-smoke/Documents",
          "/tmp/skfiy-finder-smoke/Code"
        ],
        moveFiles: [
          {
            from: "/tmp/skfiy-finder-smoke/photo.png",
            to: "/tmp/skfiy-finder-smoke/Images/photo.png"
          },
          {
            from: "/tmp/skfiy-finder-smoke/notes.pdf",
            to: "/tmp/skfiy-finder-smoke/Documents/notes.pdf"
          },
          {
            from: "/tmp/skfiy-finder-smoke/script.ts",
            to: "/tmp/skfiy-finder-smoke/Code/script.ts"
          }
        ]
      }
    } as TaskEvent));

    expect(screen.getByText("Finder plan preview")).toBeInTheDocument();
    expect(screen.getByText("6 operations")).toBeInTheDocument();
    expect(screen.getByText("0 destructive")).toBeInTheDocument();
    expect(screen.getByText("3 moves")).toBeInTheDocument();
    expect(screen.getByText("photo.png -> Images/photo.png")).toBeInTheDocument();
  });

  it("shows verification failure as human confirmation without approval execution controls", () => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "needs_confirmation",
      message: "Verification failed: Ghostty did not become frontmost."
    }));

    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent(
      "Needs confirmation"
    );
    expect(screen.getByText("Verification failed: Ghostty did not become frontmost.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "确认" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "拒绝" })).not.toBeInTheDocument();
  });

  it("shows unsupported route clarification without approval execution controls", () => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "needs_clarification",
      message: "No supported desktop control route matched this request. 请明确目标应用和动作。",
      routeReason: "No supported desktop control route matched this request."
    }));

    expect(screen.getByRole("status", { name: /task status/i })).toHaveTextContent(
      "Needs clarification"
    );
    expect(screen.getByText("No supported desktop control route matched this request. 请明确目标应用和动作。")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "确认" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "拒绝" })).not.toBeInTheDocument();
  });

  it("shows observe_app replay records with screenshot paths and accessibility trust", () => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "observing",
      message: "Captured before screenshot: /tmp/before.png",
      replayRecord: {
        stage: "before",
        bundleId: "com.mitchellh.ghostty",
        isRunning: true,
        isActive: true,
        screenshotPath: "/tmp/before.png",
        frontmostBundleId: "com.mitchellh.ghostty",
        accessibilityTrusted: true,
        ocrLabels: [
          {
            text: "pwd",
            confidence: 0.88,
            bounds: { x: 36, y: 88, width: 42, height: 18 }
          }
        ]
      }
    }));
    act(() => emitTaskEvent({
      status: "observing",
      message: "Captured after screenshot: /tmp/after.png",
      replayRecord: {
        stage: "after",
        bundleId: "com.mitchellh.ghostty",
        isRunning: true,
        isActive: true,
        screenshotPath: "/tmp/after.png",
        frontmostBundleId: "com.mitchellh.ghostty",
        accessibilityTrusted: false
      }
    }));

    const replay = screen.getByLabelText("Computer Use replay");
    expect(replay).toHaveTextContent("before");
    expect(replay).toHaveTextContent("/tmp/before.png");
    expect(replay).toHaveTextContent("AX ok");
    expect(replay).toHaveTextContent("OCR 1");
    expect(replay).toHaveTextContent("after");
    expect(replay).toHaveTextContent("/tmp/after.png");
    expect(replay).toHaveTextContent("AX denied");
  });

  it("clears old replay records when a new task starts", () => {
    render(<App />);

    act(() => emitTaskEvent({
      status: "observing",
      message: "Captured before screenshot: /tmp/before.png",
      replayRecord: {
        stage: "before",
        bundleId: "com.mitchellh.ghostty",
        isRunning: true,
        isActive: true,
        screenshotPath: "/tmp/before.png",
        accessibilityTrusted: true
      }
    }));

    expect(screen.getByLabelText("Computer Use replay")).toHaveTextContent("/tmp/before.png");

    act(() => emitTaskEvent({
      status: "executing",
      message: "Risk low: Read-only terminal command.",
      replayReset: true
    }));

    expect(screen.queryByLabelText("Computer Use replay")).not.toBeInTheDocument();
  });

});
