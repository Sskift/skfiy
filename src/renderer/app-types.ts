import type { PetAtlasManifest } from "./pet-atlas";
import type {
  RouteOutcome,
  RouteOutcomeKind,
  RouteOutcomeTone
} from "../shared/route-outcome.js";
import type { FirstRunReadinessSnapshot } from "../shared/first-run-readiness.js";
import type {
  ConversationHistorySnapshot,
  ConversationRetryResult
} from "../shared/conversation-history.js";
import type {
  TaskControlRecoveryDispatchResult,
  TaskControlRecoveryPreparationResult,
  TaskControlRecoveryRequest,
  TaskControlSnapshot
} from "../shared/task-control.js";
import type { PetAttentionRequest } from "../shared/pet-attention.js";
import type { BrowserContextSourceSnapshot } from "../shared/browser-context-source.js";
import type { PetWindowLayout } from "./app-pet-window-layout";
import type { FinderExecutionReport } from "../shared/finder-execution-report.js";

export type {
  ConversationHistorySnapshot,
  ConversationRetryResult,
  BrowserContextSourceSnapshot,
  FirstRunReadinessSnapshot,
  FinderExecutionReport,
  PetAttentionRequest,
  PetWindowLayout,
  RouteOutcome,
  RouteOutcomeKind,
  RouteOutcomeTone,
  TaskControlRecoveryPreparationResult,
  TaskControlRecoveryDispatchResult,
  TaskControlRecoveryRequest,
  TaskControlSnapshot
};

export type TaskStatus =
  | "idle"
  | "planned"
  | "waiting"
  | "observing"
  | "executing"
  | "verifying"
  | "running"
  | "approval_required"
  | "needs_confirmation"
  | "needs_clarification"
  | "completed"
  | "denied"
  | "blocked"
  | "failed"
  | "cancelled";

export type ManualMode = "active" | "quiet";
export type PetWindowMode = "compact" | "expanded";
export type PermissionState = "granted" | "denied" | "not-determined" | "unknown";
export type DesktopSessionDiagnosticState = "controllable" | "blocked" | "unknown";
export type PermissionSettingsTarget =
  | "screen-recording"
  | "accessibility"
  | "automation-finder";
export type StartupWarningId = "tmux-launch" | "dev-server" | "unbundled-electron";
export type AppPolicy = "allow" | "ask" | "deny";
export type AssistantAgentMode = "codex" | "claude-code" | "hermes";
export type AssistantAgentProviderReadiness =
  | "chat-ready"
  | "version-ok"
  | "binary-found"
  | "binary-configured"
  | "auth-or-permission-blocked"
  | "unconfigured"
  | "unavailable";
export type PlannerProviderMode = "codex-vision" | "local-deterministic" | "external-cua" | "disabled";
export type RiskLevel = "low" | "medium" | "high" | "blocked";
export type TurnTranscriptOutcome =
  | "completed"
  | "approval_required"
  | "needs_confirmation"
  | "needs_clarification"
  | "verification_failed"
  | "denied"
  | "blocked"
  | "cancelled"
  | "failed"
  | "running";

export interface PetSkinState {
  selectedSkinId: string;
  installedSkin: PetAtlasManifest | null;
}

export type PetSkinBlockedReason =
  | "invalid-source"
  | "too-large"
  | "unsupported-format"
  | "source-selection-failed"
  | "unknown-preview"
  | "stale-preview"
  | "write-failed"
  | "selection-unavailable";

export interface PetSkinBlockedResult {
  result: "blocked";
  reason: PetSkinBlockedReason;
  message: string;
}

export type BeginPetSkinImportResult =
  | { result: "cancelled" }
  | { result: "preview-ready"; previewId: string; manifest: PetAtlasManifest }
  | PetSkinBlockedResult;

export type ConfirmPetSkinImportResult =
  | { result: "imported"; state: PetSkinState }
  | PetSkinBlockedResult;

export type CancelPetSkinImportResult =
  | { result: "cancelled" }
  | PetSkinBlockedResult;

export type SelectPetSkinResult =
  | { result: "selected"; state: PetSkinState }
  | PetSkinBlockedResult;

export type ResetPetSkinResult =
  | { result: "reset"; state: PetSkinState }
  | PetSkinBlockedResult;
export interface ControlledAppPolicyEntry {
  name: string;
  bundleId: string;
  policy: AppPolicy;
}

export interface AppPolicySettings {
  apps: ControlledAppPolicyEntry[];
}

export interface AssistantAgentSettings {
  mode: AssistantAgentMode;
  codexBinary: string;
  codexBinarySource: "default" | "env";
  claudeCodeBinary: string;
  claudeCodeBinarySource: "default" | "env";
  hermesBinary: string;
  hermesBinarySource: "default" | "env";
  cwd: string;
  timeoutMs: number;
}

export interface AssistantAgentProviderState {
  provider: "assistant";
  id: AssistantAgentMode;
  label: "Codex" | "Claude Code" | "Hermes";
  selected: boolean;
  configured: boolean;
  executablePath?: string;
  executableSource: "default" | "env";
  resolvedExecutablePath?: string;
  readiness: AssistantAgentProviderReadiness;
  readinessDetail?: string;
  version?: string;
  lastError?: string;
}

export interface AssistantAgentSettingsResponse {
  settings: AssistantAgentSettings;
  providers: AssistantAgentProviderState[];
}

export interface PlannerProviderSettings {
  mode: PlannerProviderMode;
  externalProviderLabel: string;
  externalEndpoint?: string;
  externalApiKeyConfigured: boolean;
}

export interface TurnTranscript {
  command?: string;
  risk?: {
    level: RiskLevel;
    reason: string;
    requiresApproval: boolean;
  };
  planner?: {
    providerLabel: string;
    input: string;
    command: string;
    rationale?: string;
  };
  approvalRequired: boolean;
  apps: Array<{
    name: string;
    bundleId?: string;
    pid?: number;
  }>;
  screenshots: Array<{
    stage: "before" | "after";
    path: string;
    bundleId?: string;
    pid?: number;
    accessibilityTrusted?: boolean;
    grounding?: {
      recommendation: string;
      sources: Array<{
        source: string;
        status: string;
        observedElementCount: number;
        labelCount: number;
        notes?: string[];
      }>;
    };
  }>;
  actions: Array<{
    type: string;
    appName?: string;
    bundleId?: string;
    pid?: number;
    turnId?: string;
    toolCallId?: string;
    route?: string;
    text?: string;
    key?: string;
    action?: string;
    actionType?: string;
    status?: string;
    stage?: string;
    message?: string;
    reason?: string;
    decision?: string;
    summary?: string;
    evidenceSummary?: string;
    artifactCount?: number;
    providerLabel?: string;
    command?: string;
    rationale?: string;
    from?: string;
    to?: string;
    source?: string;
    frontmostBundleId?: string;
    targetPath?: string;
    selectedCount?: number;
    rootPath?: string;
    operationCount?: number;
    destructiveOperationCount?: number;
    createFolderCount?: number;
    moveFileCount?: number;
    copyFileCount?: number;
    itemCount?: number;
    collisionPolicy?: "cancel" | "skip" | "rename" | "replace";
    collisionCount?: number;
    skippedItemCount?: number;
    replacementCount?: number;
    finderExecutionReport?: FinderExecutionReport;
  }>;
  outcome: TurnTranscriptOutcome;
}

export interface TurnReplay {
  transcript: TurnTranscript;
  routeOutcome?: RouteOutcome;
  timeline: Array<{
    status: TaskStatus;
    message?: string;
    command?: string;
    route?: string;
    routeReason?: string;
    denialKind?: string;
    policyKind?: string;
    routeOutcome?: RouteOutcome;
    taskControl?: TaskControlSnapshot;
    stopTurnBehavior?: TaskEventStopTurnBehavior;
    finderExecutionReport?: FinderExecutionReport;
  }>;
}

export interface PermissionSummary {
  screenRecording: { state: PermissionState };
  accessibility: { state: PermissionState };
}

export interface PermissionDiagnostics {
  active: PermissionSummary;
  appProcess: PermissionSummary;
  helperProcess: PermissionSummary;
  mismatches: Array<{
    permission: keyof PermissionSummary;
    appProcess: PermissionState;
    helperProcess: PermissionState;
  }>;
  identity: {
    appPath: string;
    executablePath: string;
    helperPath: string;
    resourcesPath: string;
    isPackaged: boolean;
  };
}

export interface DesktopSessionStatus {
  frontmostBundleId?: string;
  frontmostLocalizedName?: string;
  frontmostProcessIdentifier?: number;
  controllable: boolean;
}

export interface DesktopSessionDiagnostics {
  state: DesktopSessionDiagnosticState;
  status: DesktopSessionStatus | null;
  reason: string;
}

export interface StartupWarning {
  id: StartupWarningId;
  title: string;
  message: string;
}

export interface RuntimeStatus {
  stopTurnHotkey: {
    accelerator: string;
    label: string;
    registered: boolean;
  };
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type AutomationMonitorStatus =
  | "observing"
  | "needs_attention"
  | "blocked"
  | "idle"
  | "disabled"
  | "error"
  | "scheduler_inactive";
export type AutomationSchedulerState = "active" | "inactive";
export type AutomationMonitorLastResult = "observing" | "needs_attention" | "blocked" | "error";
export type AutomationMonitorRunStatus =
  | "queued"
  | "running"
  | "waiting"
  | "attention"
  | "completed"
  | "failed"
  | "cancelled"
  | "expired";
export type AutomationMonitorRunStep = "observe_session" | "evaluate_observation" | "complete";

export interface AutomationMonitorRun {
  id: string;
  monitorId: string;
  trigger: "manual" | "scheduled";
  status: AutomationMonitorRunStatus;
  startedAt: string;
  completedAt?: string;
  currentStep: AutomationMonitorRunStep;
  latestVerification?: string;
  nextAction: string;
  timeline: Array<{
    id: string;
    at: string;
    status: AutomationMonitorRunStatus;
    step: AutomationMonitorRunStep;
    detail: string;
  }>;
}

export interface AutomationMonitorSchedulerStatus {
  state: AutomationSchedulerState;
  scope: "app-process";
  owner: "skfiy";
  activeTimerCount: number;
  mutatesSession: false;
  startedAt?: string;
  reason?: string;
}

export interface AutomationMonitorRuntime {
  id: string;
  kind: "tmux-session";
  label: string;
  enabled: boolean;
  intervalMs: number;
  timeoutMs: number;
  maxAttempts?: number;
  retryBackoffMs?: number;
  localStateTrigger?: "app-resume";
  sessionName: string;
  preview: {
    adapter: "tmux-supervision";
    triggerModes: ["manual", "scheduled"] | ["manual", "scheduled", "local-state"];
    target: { kind: "tmux-session"; sessionName: string };
    requiredPermissions: [];
    readWriteBehavior: "read-only";
    approvalMode: "not-required";
    timeoutMs: number;
    maxAttempts?: number;
    retryBackoffMs?: number;
    localStateTrigger?: "app-resume";
    verification: string;
    mutatesSession: false;
  };
  status: AutomationMonitorStatus;
  checkCount: number;
  lastCheckedAt?: string;
  nextCheckAt?: string;
  lastChangedAt?: string;
  lastSummary?: string;
  lastError?: string;
  lastReport?: unknown;
  lastResult?: AutomationMonitorLastResult;
  lastResultAt?: string;
  observedSession?: string;
  schedulerState?: AutomationSchedulerState;
  schedulerScope?: "app-process";
  mutatesSession?: false;
  activeRunId?: string;
  runs?: AutomationMonitorRun[];
}

export interface AutomationMonitorSnapshot {
  schemaVersion: 1;
  generatedAt: string;
  activeCount: number;
  attentionCount: number;
  schedulerInactiveCount: number;
  scheduler: AutomationMonitorSchedulerStatus;
  monitors: AutomationMonitorRuntime[];
}

export interface VisiblePetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TaskEvent {
  status: TaskStatus;
  message?: string;
  command?: string;
  route?: string;
  routeReason?: string;
  denialKind?: string;
  policyKind?: string;
  backgroundAgentFailure?: true;
  routeOutcome?: RouteOutcome;
  taskControl?: TaskControlSnapshot;
  stopTurnBehavior?: TaskEventStopTurnBehavior;
  replayReset?: boolean;
  replayRecord?: ObserveAppReplayRecord;
  finderSelection?: FinderSelectionResult;
  finderPlanPreview?: FinderPlanPreview;
  finderExecutionReport?: FinderExecutionReport;
  tmuxSupervisionReport?: unknown;
}

export interface TaskEventStopTurnBehavior {
  result?: string;
  source?: string;
  command?: string;
  beforeStatus?: string;
  beforeMessage?: string;
  afterStatus?: string;
  afterMessage?: string;
}

export interface FinderPlanPreview {
  rootPath: string;
  operationCount: number;
  destructiveOperationCount: number;
  itemCount?: number;
  collisionPolicy?: "cancel" | "skip" | "rename" | "replace";
  collisionCount?: number;
  skippedItemCount?: number;
  replacementCount?: number;
  createFolders: string[];
  moveFiles: Array<{
    from: string;
    to: string;
    operationId?: string;
    requestedTo?: string;
    resolution?: "move" | "unresolved" | "skip" | "rename" | "replace";
  }>;
  copyFiles?: Array<{
    from: string;
    to: string;
    operationId?: string;
    requestedTo?: string;
    resolution?: "copy" | "unresolved" | "skip" | "rename" | "replace";
  }>;
  collisions?: Array<{
    operationId: string;
    from: string;
    requestedTo: string;
    resolution: "unresolved" | "skip" | "rename" | "replace";
    resolvedTo?: string;
    replaceEligible: boolean;
  }>;
}

export interface FinderSelectionResult {
  source: "finder-applescript";
  frontmostBundleId?: string;
  targetPath?: string;
  selection: Array<{
    path: string;
    name: string;
    kind: "file" | "directory" | "other";
  }>;
}

export interface ObserveAppReplayRecord {
  stage: "before" | "after";
  bundleId: string;
  isRunning: boolean;
  isActive: boolean;
  screenshotPath: string;
  frontmostBundleId?: string;
  accessibilityTrusted?: boolean;
  windows?: Array<{
    title?: string;
    layer: number;
    bounds: {
      x: number;
      y: number;
      width: number;
      height: number;
    };
  }>;
  ocrLabels?: Array<{
    text: string;
    confidence: number;
    bounds: {
      x: number;
      y: number;
      width: number;
      height: number;
    };
  }>;
}

export interface DesktopApi {
  runCommand: (command: string, options: { mode: ManualMode }) => Promise<void>;
  approveTask: (input: TaskApprovalDecisionInput) => Promise<void>;
  denyTask: (input: TaskApprovalDecisionInput) => Promise<void>;
  selectFinderCollisionPolicy: (input: FinderCollisionPolicySelectionInput) => Promise<void>;
  prepareTaskRecovery: (
    input: TaskControlRecoveryRequest
  ) => Promise<TaskControlRecoveryPreparationResult>;
  dispatchTaskRecovery: (
    input: TaskControlRecoveryRequest
  ) => Promise<TaskControlRecoveryDispatchResult>;
  takeScreenshot: () => Promise<void>;
  stopTask: () => Promise<void>;
  getPermissions: () => Promise<PermissionSummary>;
  getPermissionDiagnostics: () => Promise<PermissionDiagnostics>;
  getDesktopSessionDiagnostics: () => Promise<DesktopSessionDiagnostics>;
  openPermissionSettings: (permission: PermissionSettingsTarget) => Promise<void>;
  getStartupWarnings: () => Promise<StartupWarning[]>;
  getAppPolicySettings: () => Promise<AppPolicySettings>;
  setAppPolicy: (update: { bundleId: string; policy: AppPolicy }) => Promise<AppPolicySettings>;
  getAssistantAgentSettings: () => Promise<AssistantAgentSettingsResponse>;
  setAssistantAgentSettings: (
    update: Partial<Pick<AssistantAgentSettings, "mode">>
  ) => Promise<AssistantAgentSettingsResponse>;
  getBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  refreshBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  selectBrowserContextTab: (tabId: number) => Promise<BrowserContextSourceSnapshot>;
  pauseBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  resumeBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  clearBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  disconnectBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  getFirstRunReadiness: () => Promise<FirstRunReadinessSnapshot>;
  testBackgroundAgent: () => Promise<FirstRunReadinessSnapshot>;
  testFinderAutomation: () => Promise<FirstRunReadinessSnapshot>;
  getPlannerProviderSettings: () => Promise<PlannerProviderSettings>;
  setPlannerProviderSettings: (
    update: Partial<Pick<PlannerProviderSettings, "mode">>
  ) => Promise<PlannerProviderSettings>;
  getConversationHistory: () => Promise<ConversationHistorySnapshot>;
  startConversationSession: () => Promise<ConversationHistorySnapshot>;
  switchConversationSession: (sessionId: string) => Promise<ConversationHistorySnapshot>;
  renameConversationSession: (
    input: { sessionId: string; title: string }
  ) => Promise<ConversationHistorySnapshot>;
  archiveConversationSession: (sessionId: string) => Promise<ConversationHistorySnapshot>;
  deleteConversationSession: (sessionId: string) => Promise<ConversationHistorySnapshot>;
  restoreConversationSession: (sessionId: string) => Promise<ConversationHistorySnapshot>;
  retryConversationTurn: (
    input: { sessionId: string; turnId: string; requestId: string }
  ) => Promise<ConversationRetryResult>;
  getTaskControl: () => Promise<TaskControlSnapshot | null>;
  getTurnReplay: () => Promise<TurnReplay | null>;
  getAutomationMonitors: () => Promise<AutomationMonitorSnapshot>;
  upsertTmuxMonitor: (
    input: { monitorId?: string; sessionName: string; label?: string; intervalMs: number; timeoutMs?: number; maxAttempts?: number; retryBackoffMs?: number; localStateTrigger?: "app-resume" | null; enabled?: boolean }
  ) => Promise<AutomationMonitorSnapshot>;
  duplicateAutomationMonitor: (id: string) => Promise<AutomationMonitorSnapshot>;
  runAutomationMonitorNow: (id: string) => Promise<AutomationMonitorSnapshot>;
  stopAutomationMonitorRun: (id: string) => Promise<AutomationMonitorSnapshot>;
  setAutomationMonitorEnabled: (id: string, enabled: boolean) => Promise<AutomationMonitorSnapshot>;
  deleteAutomationMonitor: (id: string) => Promise<AutomationMonitorSnapshot>;
  getRuntimeStatus: () => Promise<RuntimeStatus>;
  notifyPetAttention: (input: PetAttentionRequest) => Promise<void>;
  getPetSkin: () => Promise<PetAtlasManifest | null>;
  getPetSkinState: () => Promise<PetSkinState>;
  beginPetSkinImport: () => Promise<BeginPetSkinImportResult>;
  confirmPetSkinImport: (previewId: string) => Promise<ConfirmPetSkinImportResult>;
  cancelPetSkinImport: (previewId: string) => Promise<CancelPetSkinImportResult>;
  selectPetSkin: (skinId: string) => Promise<SelectPetSkinResult>;
  resetPetSkin: () => Promise<ResetPetSkinResult>;
  getWindowBounds: () => Promise<WindowBounds | null>;
  moveWindowBy: (deltaX: number, deltaY: number, visibleRect?: VisiblePetRect) => void;
  setWindowMode: (
    mode: PetWindowMode,
    visiblePetRect?: VisiblePetRect,
    panelSize?: { width: number; height: number }
  ) => Promise<PetWindowLayout | null>;
  onPetWindowLayoutInvalidated: (callback: () => void) => () => void;
  onStopTurnHotkey: (callback: () => void) => () => void;
  onTaskEvent: (callback: (event: TaskEvent) => void) => () => void;
  onConversationHistoryChanged: (
    callback: (snapshot: ConversationHistorySnapshot) => void
  ) => () => void;
  onBrowserContextSourceChanged: (
    callback: (snapshot: BrowserContextSourceSnapshot) => void
  ) => () => void;
}

export interface TaskApprovalDecisionInput {
  executionId: string;
  planId: string;
}

export interface FinderCollisionPolicySelectionInput extends TaskApprovalDecisionInput {
  policy: "skip" | "rename" | "replace";
}
