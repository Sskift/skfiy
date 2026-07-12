import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type {
  ConversationHistorySnapshot,
  ConversationMessage,
  ConversationRetryResult,
  ConversationSession,
  ConversationTurn
} from "../shared/conversation-history.js";
import type {
  BrowserContextSourceFreshness,
  BrowserContextSourcePreview,
  BrowserContextSourceScreenshot,
  BrowserContextSourceSnapshot,
  BrowserContextSourceTabSnapshot
} from "../shared/browser-context-source.js";
import type {
  TaskControlRecoveryDescriptor,
  TaskControlRecoveryPreparationResult,
  TaskControlRecoveryRequest,
  TaskControlSnapshot
} from "../shared/task-control.js";
import type { FinderExecutionReport } from "../shared/finder-execution-report.js";

type ManualMode = "active" | "quiet";
type PetWindowMode = "compact" | "expanded";
type PetPanelPlacement = "above-left" | "above-right" | "below-left" | "below-right";
type PetAttentionKind = "approval" | "completed" | "failure" | "long-running";
interface PetAttentionRequest {
  kind: PetAttentionKind;
  executionId: string;
}
interface TaskApprovalDecisionInput {
  executionId: string;
  planId: string;
}
interface FinderCollisionPolicySelectionInput extends TaskApprovalDecisionInput {
  policy: "skip" | "rename" | "replace";
}
type TaskStatus =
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
type PermissionState = "granted" | "denied" | "not-determined" | "unknown";
type DesktopSessionDiagnosticState = "controllable" | "blocked" | "unknown";
type PermissionSettingsTarget =
  | "screen-recording"
  | "accessibility"
  | "automation-finder";
type StartupWarningId = "tmux-launch" | "dev-server" | "unbundled-electron";
type AppPolicy = "allow" | "ask" | "deny";
type AssistantAgentMode = "codex" | "claude-code" | "hermes";
type AssistantAgentProviderId = AssistantAgentMode;
type AssistantAgentProviderReadiness =
  | "chat-ready"
  | "version-ok"
  | "binary-found"
  | "binary-configured"
  | "auth-or-permission-blocked"
  | "unconfigured"
  | "unavailable";
type AssistantAgentExecutableSource = "default" | "env";
type FirstRunReadinessStepId =
  | "background-agent"
  | "screen-recording"
  | "accessibility"
  | "finder-automation"
  | "browser-context";
type FirstRunReadinessRequirement = "required-for-chat" | "computer-use" | "optional";
type FirstRunReadinessState = "ready" | "action-required" | "blocked" | "unknown";
type FirstRunReadyWorkflow = "chat" | "computer-use" | "finder" | "browser-context";
type PlannerProviderMode = "local-deterministic" | "external-cua" | "disabled";
type RiskLevel = "low" | "medium" | "high" | "blocked";
type TurnTranscriptOutcome =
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
type RouteOutcomeKind =
  | "idle"
  | "running"
  | "approval_required"
  | "needs_confirmation"
  | "needs_clarification"
  | "app_policy_denied"
  | "chrome_host_policy_denied"
  | "user_denied"
  | "blocked"
  | "cancelled"
  | "stopped"
  | "failed"
  | "completed"
  | "unknown";
type RouteOutcomeTone = "success" | "warning" | "danger" | "neutral";

const routeOutcomeKinds = new Set<RouteOutcomeKind>([
  "idle",
  "running",
  "approval_required",
  "needs_confirmation",
  "needs_clarification",
  "app_policy_denied",
  "chrome_host_policy_denied",
  "user_denied",
  "blocked",
  "cancelled",
  "stopped",
  "failed",
  "completed",
  "unknown"
]);
const routeOutcomeTones = new Set<RouteOutcomeTone>([
  "success",
  "warning",
  "danger",
  "neutral"
]);

const taskControlRoutes = new Set(["ghostty", "chrome", "finder", "tmux_supervision"]);
const taskControlRiskLevels = new Set(["low", "medium", "high", "blocked"]);
const taskControlPhases = new Set(["waiting", "approval", "executing", "verifying", "terminal"]);
const taskControlOutcomes = new Set([
  "app_policy_denied",
  "user_denied",
  "blocked",
  "confirmation_required",
  "failed",
  "cancelled",
  "completed"
]);
const taskControlRecoveryActions = new Set([
  "retry_observation",
  "retry_verification",
  "revise_plan",
  "open_readiness"
]);
const taskControlFailureStages = new Set([
  "preflight",
  "approval",
  "observation",
  "execution",
  "verification"
]);
const taskControlRecoveryModes = new Set(["prepare_only", "draft_only", "navigation"]);
const taskControlRecoveryResultCodes = new Set([
  "recovery-prepared",
  "recovery-invalid-request",
  "recovery-invalid-response",
  "recovery-stale-execution",
  "recovery-unknown",
  "recovery-mismatched"
]);
const taskControlSideEffectStates = new Set(["none", "possible", "occurred"]);
const taskControlPlanKeys = new Set([
  "planId",
  "route",
  "appName",
  "target",
  "risk",
  "approvalRequired",
  "expectedVerification",
  "mutating"
]);
const taskControlRiskKeys = new Set(["level", "reason", "requiresApproval"]);
const taskControlApprovalKeys = new Set(["gate", "planId", "finderPlanPreview"]);
const taskControlFinderPreviewKeys = new Set([
  "rootPath",
  "operationCount",
  "destructiveOperationCount",
  "itemCount",
  "collisionPolicy",
  "collisionCount",
  "skippedItemCount",
  "replacementCount",
  "createFolders",
  "moveFiles",
  "collisions"
]);
const taskControlFinderPreviewRequiredKeys = new Set([
  "rootPath",
  "operationCount",
  "destructiveOperationCount",
  "createFolders",
  "moveFiles"
]);
const taskControlFinderMoveKeys = new Set([
  "from",
  "to",
  "operationId",
  "requestedTo",
  "resolution"
]);
const taskControlFinderCollisionKeys = new Set([
  "operationId",
  "from",
  "requestedTo",
  "resolution",
  "resolvedTo",
  "replaceEligible"
]);
const taskApprovalDecisionKeys = new Set(["executionId", "planId"]);
const finderCollisionPolicySelectionKeys = new Set(["executionId", "planId", "policy"]);
const finderExecutionReportKeys = new Set([
  "schemaVersion",
  "outcome",
  "counts",
  "completedItems",
  "failedItems",
  "omittedItems"
]);
const finderExecutionReportCountKeys = new Set([
  "planned",
  "completed",
  "failed",
  "skipped",
  "notRun"
]);
const finderExecutionReportOmittedKeys = new Set(["completed", "failed"]);
const finderExecutionReportItemKeys = new Set([
  "operationId",
  "kind",
  "sourceRelativePath",
  "destinationRelativePath"
]);
const finderExecutionReportFailedItemKeys = new Set([
  ...finderExecutionReportItemKeys,
  "failureCode"
]);
const taskControlRecoveryDescriptorKeys = new Set([
  "recoveryId",
  "action",
  "mode",
  "executionId",
  "planId",
  "route",
  "outcome",
  "failureStage"
]);
const taskControlRecoveryRequestKeys = new Set([
  "recoveryId",
  "action",
  "executionId",
  "planId",
  "route",
  "outcome",
  "failureStage"
]);
const taskControlRecoveryResultKeys = new Set([
  "state",
  "code",
  "message",
  "descriptor",
  "draft"
]);
const taskControlSnapshotKeys = new Set([
  "schemaVersion",
  "executionId",
  "phase",
  "status",
  "message",
  "plan",
  "sideEffectState",
  "replayAvailable",
  "recoveryActions",
  "executionPlanId",
  "failureStage",
  "recoveryDescriptors",
  "approval",
  "outcome"
]);
const browserContextSourceSnapshotKeys = new Set([
  "state",
  "code",
  "tabs",
  "selectedTabId",
  "selectedWindowId",
  "title",
  "host",
  "reason",
  "nextAction",
  "freshness",
  "preview"
]);
const browserContextSourceTabKeys = new Set([
  "tabId",
  "windowId",
  "title",
  "host",
  "state",
  "code",
  "reason",
  "nextAction",
  "screenshot"
]);
const browserContextSourceScreenshotKeys = new Set([
  "state",
  "code",
  "reason",
  "nextAction"
]);
const browserContextSourceFreshnessKeys = new Set(["state", "observedAt", "ageMs"]);
const browserContextSourcePreviewKeys = new Set([
  "categories",
  "counts",
  "visibleTextChars"
]);
const browserContextSourcePreviewCountKeys = new Set([
  "forms",
  "interactiveElements",
  "fillableForms",
  "sensitiveForms"
]);
const taskControlActiveStatusByPhase = {
  waiting: "waiting",
  approval: "approval_required",
  executing: "executing",
  verifying: "verifying"
} as const;

interface TaskEvent {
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

interface TaskEventStopTurnBehavior {
  result?: string;
  source?: string;
  command?: string;
  beforeStatus?: string;
  beforeMessage?: string;
  afterStatus?: string;
  afterMessage?: string;
}

interface FinderPlanPreview {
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
  collisions?: Array<{
    operationId: string;
    from: string;
    requestedTo: string;
    resolution: "unresolved" | "skip" | "rename" | "replace";
    resolvedTo?: string;
    replaceEligible: boolean;
  }>;
}

interface FinderSelectionResult {
  source: "finder-applescript";
  frontmostBundleId?: string;
  targetPath?: string;
  selection: Array<{
    path: string;
    name: string;
    kind: "file" | "directory" | "other";
  }>;
}

interface ObserveAppReplayRecord {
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

interface ControlledAppPolicyEntry {
  name: string;
  bundleId: string;
  policy: AppPolicy;
}

interface AppPolicySettings {
  apps: ControlledAppPolicyEntry[];
}

interface AssistantAgentSettings {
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

interface AssistantAgentProviderState {
  provider: "assistant";
  id: AssistantAgentProviderId;
  label: "Codex" | "Claude Code" | "Hermes";
  selected: boolean;
  configured: boolean;
  executablePath?: string;
  executableSource: AssistantAgentExecutableSource;
  resolvedExecutablePath?: string;
  readiness: AssistantAgentProviderReadiness;
  readinessDetail?: string;
  lastError?: string;
}

interface AssistantAgentSettingsResponse {
  settings: AssistantAgentSettings;
  providers: AssistantAgentProviderState[];
}

interface FirstRunReadinessStep {
  id: FirstRunReadinessStepId;
  requirement: FirstRunReadinessRequirement;
  state: FirstRunReadinessState;
  reason?: string;
  nextAction?: string;
}

interface FirstRunReadinessSnapshot {
  schemaVersion: 1;
  chatReady: boolean;
  computerUseReady: boolean;
  readyWorkflows: FirstRunReadyWorkflow[];
  resumeStepId: FirstRunReadinessStepId | null;
  steps: FirstRunReadinessStep[];
}

interface PlannerProviderSettings {
  mode: PlannerProviderMode;
  externalProviderLabel: string;
  externalEndpoint?: string;
  externalApiKeyConfigured: boolean;
}

interface TurnTranscript {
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
    bundleId: string;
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
    itemCount?: number;
    collisionPolicy?: "cancel" | "skip" | "rename" | "replace";
    collisionCount?: number;
    skippedItemCount?: number;
    replacementCount?: number;
    finderExecutionReport?: FinderExecutionReport;
  }>;
  outcome: TurnTranscriptOutcome;
}

interface TurnReplay {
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

interface RouteOutcome {
  kind: RouteOutcomeKind;
  title: string;
  value: string;
  detail: string;
  tone: RouteOutcomeTone;
  source: string;
  routeLabel: string;
  state: string;
  denialKind?: string;
  policyKind?: string;
}

interface PermissionSummary {
  screenRecording: { state: PermissionState };
  accessibility: { state: PermissionState };
}

interface PermissionDiagnostics {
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

interface DesktopSessionStatus {
  frontmostBundleId?: string;
  frontmostLocalizedName?: string;
  frontmostProcessIdentifier?: number;
  controllable: boolean;
}

interface DesktopSessionDiagnostics {
  state: DesktopSessionDiagnosticState;
  status: DesktopSessionStatus | null;
  reason: string;
}

interface StartupWarning {
  id: StartupWarningId;
  title: string;
  message: string;
}

interface RuntimeStatus {
  stopTurnHotkey: {
    accelerator: string;
    label: string;
    registered: boolean;
  };
}

type AutomationMonitorStatus =
  | "observing"
  | "needs_attention"
  | "blocked"
  | "idle"
  | "disabled"
  | "error"
  | "scheduler_inactive";
type AutomationSchedulerState = "active" | "inactive";
type AutomationMonitorLastResult = "observing" | "needs_attention" | "blocked" | "error";

interface AutomationMonitorSchedulerStatus {
  state: AutomationSchedulerState;
  scope: "app-process";
  owner: "skfiy";
  activeTimerCount: number;
  mutatesSession: false;
  startedAt?: string;
  reason?: string;
}

interface AutomationMonitorRuntime {
  id: string;
  kind: "tmux-session";
  label: string;
  enabled: boolean;
  intervalMs: number;
  sessionName: string;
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
}

interface AutomationMonitorSnapshot {
  schemaVersion: 1;
  generatedAt: string;
  activeCount: number;
  attentionCount: number;
  schedulerInactiveCount: number;
  scheduler: AutomationMonitorSchedulerStatus;
  monitors: AutomationMonitorRuntime[];
}

interface PetAnimationState {
  row: number;
  frames: number;
  frameMs: number;
}

interface PetSkinManifest {
  displayName: string;
  slug: string;
  asset: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  source: "custom-user";
  rendering?: {
    mode: "sprite-atlas" | "animated-raster";
    ambientMotion?: boolean;
    failureShake?: boolean;
  };
  layout?: {
    hitboxWidth: number;
    hitboxHeight: number;
    visualScale?: number;
  };
  states: Record<string, PetAnimationState>;
}

interface PetSkinState {
  selectedSkinId: string;
  installedSkin: PetSkinManifest | null;
}

type PetSkinBlockedReason =
  | "invalid-source"
  | "too-large"
  | "unsupported-format"
  | "source-selection-failed"
  | "unknown-preview"
  | "stale-preview"
  | "write-failed"
  | "selection-unavailable";

interface PetSkinBlockedResult {
  result: "blocked";
  reason: PetSkinBlockedReason;
  message: string;
}

type BeginPetSkinImportResult =
  | { result: "cancelled" }
  | { result: "preview-ready"; previewId: string; manifest: PetSkinManifest }
  | PetSkinBlockedResult;

type ConfirmPetSkinImportResult =
  | { result: "imported"; state: PetSkinState }
  | PetSkinBlockedResult;

type CancelPetSkinImportResult =
  | { result: "cancelled" }
  | PetSkinBlockedResult;

type SelectPetSkinResult =
  | { result: "selected"; state: PetSkinState }
  | PetSkinBlockedResult;

type ResetPetSkinResult =
  | { result: "reset"; state: PetSkinState }
  | PetSkinBlockedResult;

interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface VisiblePetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PetWindowLayout {
  placement: PetPanelPlacement;
  petOffset: { x: number; y: number };
  windowSize: { width: number; height: number };
}

interface DesktopApi {
  runCommand: (command: string, options: { mode: ManualMode }) => Promise<void>;
  approveTask: (input: TaskApprovalDecisionInput) => Promise<void>;
  denyTask: (input: TaskApprovalDecisionInput) => Promise<void>;
  selectFinderCollisionPolicy: (input: FinderCollisionPolicySelectionInput) => Promise<void>;
  prepareTaskRecovery: (
    input: TaskControlRecoveryRequest
  ) => Promise<TaskControlRecoveryPreparationResult>;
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
  getFirstRunReadiness: () => Promise<FirstRunReadinessSnapshot>;
  testBackgroundAgent: () => Promise<FirstRunReadinessSnapshot>;
  testFinderAutomation: () => Promise<FirstRunReadinessSnapshot>;
  getBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  refreshBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  selectBrowserContextTab: (tabId: number) => Promise<BrowserContextSourceSnapshot>;
  pauseBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  resumeBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  clearBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
  disconnectBrowserContextSource: () => Promise<BrowserContextSourceSnapshot>;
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
    input: { sessionName: string; label?: string; intervalMs: number; enabled?: boolean }
  ) => Promise<AutomationMonitorSnapshot>;
  runAutomationMonitorNow: (id: string) => Promise<AutomationMonitorSnapshot>;
  getRuntimeStatus: () => Promise<RuntimeStatus>;
  notifyPetAttention: (input: PetAttentionRequest) => Promise<void>;
  getPetSkin: () => Promise<PetSkinManifest | null>;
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

const taskStatuses = new Set<TaskStatus>([
  "idle",
  "planned",
  "waiting",
  "observing",
  "executing",
  "verifying",
  "running",
  "approval_required",
  "needs_confirmation",
  "needs_clarification",
  "completed",
  "denied",
  "blocked",
  "failed",
  "cancelled"
]);

function isTaskEvent(value: unknown): value is TaskEvent {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<TaskEvent>;
  return (
    typeof candidate.status === "string"
    && taskStatuses.has(candidate.status)
    && (candidate.message === undefined || typeof candidate.message === "string")
    && (candidate.command === undefined || typeof candidate.command === "string")
    && (candidate.route === undefined || typeof candidate.route === "string")
    && (candidate.routeReason === undefined || typeof candidate.routeReason === "string")
    && (candidate.denialKind === undefined || typeof candidate.denialKind === "string")
    && (candidate.policyKind === undefined || typeof candidate.policyKind === "string")
    && (candidate.backgroundAgentFailure === undefined || candidate.backgroundAgentFailure === true)
    && (candidate.routeOutcome === undefined || isRouteOutcome(candidate.routeOutcome))
    && (
      candidate.finderExecutionReport === undefined
      || isFinderExecutionReportPayload(candidate.finderExecutionReport)
    )
    && (
      candidate.taskControl === undefined
      || isTaskControlSnapshot(candidate.taskControl)
    )
    && (
      candidate.stopTurnBehavior === undefined
      || isTaskEventStopTurnBehavior(candidate.stopTurnBehavior)
    )
  );
}

function isConversationHistorySnapshot(value: unknown): value is ConversationHistorySnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const snapshot = value as Partial<ConversationHistorySnapshot>;
  return snapshot.schemaVersion === 1
    && (snapshot.lastActiveSessionId === null || isBoundedConversationText(snapshot.lastActiveSessionId))
    && Array.isArray(snapshot.sessions)
    && snapshot.sessions.every(isConversationSession);
}

function isConversationSession(value: unknown): value is ConversationSession {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const session = value as Partial<ConversationSession>;
  return isBoundedConversationText(session.id)
    && isBoundedConversationTitle(session.title)
    && (session.titleSource === "generated" || session.titleSource === "user")
    && isConversationTimestamp(session.createdAt)
    && isConversationTimestamp(session.updatedAt)
    && (session.archivedAt === undefined || isConversationTimestamp(session.archivedAt))
    && (session.deletedAt === undefined || isConversationTimestamp(session.deletedAt))
    && Array.isArray(session.turns)
    && session.turns.every(isConversationTurn);
}

function isConversationTurn(value: unknown): value is ConversationTurn {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const turn = value as Partial<ConversationTurn>;
  return isBoundedConversationText(turn.id)
    && isBoundedConversationText(turn.submissionId)
    && typeof turn.attempt === "number"
    && Number.isInteger(turn.attempt)
    && turn.attempt > 0
    && (turn.retryOfTurnId === undefined || isBoundedConversationText(turn.retryOfTurnId))
    && (turn.retryRequestId === undefined || isBoundedConversationText(turn.retryRequestId))
    && isConversationTimestamp(turn.createdAt)
    && isConversationTimestamp(turn.updatedAt)
    && (
      turn.status === "pending"
      || turn.status === "completed"
      || turn.status === "provider-failed"
      || turn.status === "denied"
      || turn.status === "blocked"
      || turn.status === "failed"
      || turn.status === "cancelled"
      || turn.status === "stopped"
    )
    && isConversationProvider(turn.provider)
    && (
      turn.computerUseState === "none"
      || turn.computerUseState === "requested"
      || turn.computerUseState === "dispatching"
      || turn.computerUseState === "finished"
      || turn.computerUseState === "unknown"
    )
    && Array.isArray(turn.messages)
    && turn.messages.every(isConversationMessage);
}

function isConversationProvider(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const provider = value as { id?: unknown; label?: unknown };
  return isBoundedConversationText(provider.id) && isBoundedConversationText(provider.label);
}

function isConversationMessage(value: unknown): value is ConversationMessage {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const message = value as Record<string, unknown>;
  if (
    !isBoundedConversationText(message.id)
    || !isBoundedConversationText(message.turnId)
    || !isConversationTimestamp(message.createdAt)
    || !isConversationBodyText(message.text)
  ) {
    return false;
  }

  if (message.kind === "user-text") return true;
  if (message.kind === "agent-reply") {
    return isConversationProvider(message.provider)
      && (message.state === "completed" || message.state === "error");
  }
  if (message.kind === "computer-use-request") {
    return isBoundedConversationText(message.toolCallId)
      && isConversationBodyText(message.command)
      && isBoundedConversationText(message.route);
  }
  if (message.kind === "approval") {
    return isBoundedConversationText(message.toolCallId)
      && (
        message.decision === "required"
        || message.decision === "approved"
        || message.decision === "denied"
        || message.decision === "bypassed"
      )
      && (message.reason === undefined || isConversationBodyText(message.reason));
  }
  if (message.kind === "result") {
    return isBoundedConversationText(message.toolCallId)
      && (
        message.status === "completed"
        || message.status === "denied"
        || message.status === "blocked"
        || message.status === "failed"
        || message.status === "cancelled"
      )
      && isConversationBodyText(message.summary);
  }
  if (message.kind === "stopped") {
    return isConversationBodyText(message.reason);
  }
  return false;
}

function isConversationRetryResult(value: unknown): value is ConversationRetryResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const result = value as Partial<ConversationRetryResult>;
  return (
    result.status === "completed"
    || result.status === "provider-failed"
    || result.status === "cancelled"
    || result.status === "computer-use-blocked"
    || result.status === "unsafe-retry-blocked"
    || result.status === "not-found"
    || result.status === "retry-in-progress"
    || result.status === "storage-error"
  )
    && isConversationBodyText(result.message)
    && isConversationHistorySnapshot(result.snapshot);
}

function isBoundedConversationText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 200;
}

function isBoundedConversationTitle(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 120;
}

function isConversationBodyText(value: unknown): value is string {
  return typeof value === "string" && value.length <= 20_000;
}

function isConversationTimestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function requireConversationHistorySnapshot(value: unknown): ConversationHistorySnapshot {
  if (!isConversationHistorySnapshot(value)) {
    throw new Error("Conversation history payload is invalid.");
  }
  return value;
}

function readBoundedConversationText(value: unknown): string {
  return isBoundedConversationText(value) ? value.trim() : "";
}

function readBoundedConversationTitle(value: unknown): string {
  if (typeof value !== "string") return "";
  const title = value.trim().replace(/\s+/gu, " ");
  return title.length > 0 && title.length <= 120 ? title : "";
}

function createEmptyConversationHistorySnapshot(): ConversationHistorySnapshot {
  return {
    schemaVersion: 1,
    lastActiveSessionId: null,
    sessions: []
  };
}

function createConversationStorageErrorResult(): ConversationRetryResult {
  return {
    status: "storage-error",
    message: "Conversation history is unavailable.",
    snapshot: createEmptyConversationHistorySnapshot()
  };
}

function isBrowserContextSourceSnapshot(value: unknown): value is BrowserContextSourceSnapshot {
  const snapshot = readTaskControlRecord(value);
  if (!snapshot || !hasStrictTaskControlKeys(
    snapshot,
    browserContextSourceSnapshotKeys,
    ["state", "tabs", "freshness"]
  )) {
    return false;
  }
  if (
    !isBrowserContextSourceState(snapshot.state)
    || (snapshot.code !== undefined && !isBrowserContextSourceCode(snapshot.code))
    || !Array.isArray(snapshot.tabs)
    || snapshot.tabs.length > 50
    || !snapshot.tabs.every(isBrowserContextSourceTab)
    || (snapshot.selectedTabId !== undefined && !isPositiveInteger(snapshot.selectedTabId))
    || (snapshot.selectedWindowId !== undefined && !isPositiveInteger(snapshot.selectedWindowId))
    || !isOptionalBrowserContextSourceText(snapshot.title, 160)
    || !isOptionalBrowserContextSourceHost(snapshot.host)
    || !isOptionalBrowserContextSourceText(snapshot.reason, 320)
    || !isOptionalBrowserContextSourceText(snapshot.nextAction, 320)
    || !isBrowserContextSourceFreshness(snapshot.freshness)
    || (snapshot.preview !== undefined && !isBrowserContextSourcePreview(snapshot.preview))
  ) {
    return false;
  }

  if (snapshot.state === "disconnected") {
    return snapshot.tabs.length === 0
      && snapshot.selectedTabId === undefined
      && snapshot.preview === undefined
      && (snapshot.freshness as BrowserContextSourceFreshness).state === "unknown";
  }
  if (snapshot.state === "ready") {
    return isPositiveInteger(snapshot.selectedTabId)
      && typeof snapshot.host === "string"
      && (snapshot.freshness as BrowserContextSourceFreshness).state === "fresh"
      && snapshot.preview !== undefined;
  }
  return true;
}

function isBrowserContextSourceTab(value: unknown): value is BrowserContextSourceTabSnapshot {
  const tab = readTaskControlRecord(value);
  return Boolean(
    tab
    && hasStrictTaskControlKeys(tab, browserContextSourceTabKeys, ["state"])
    && (tab.state === "eligible" || tab.state === "blocked")
    && (tab.tabId === undefined || isPositiveInteger(tab.tabId))
    && (tab.windowId === undefined || isPositiveInteger(tab.windowId))
    && isOptionalBrowserContextSourceText(tab.title, 160)
    && isOptionalBrowserContextSourceHost(tab.host)
    && (tab.code === undefined || isBrowserContextSourceCode(tab.code))
    && isOptionalBrowserContextSourceText(tab.reason, 320)
    && isOptionalBrowserContextSourceText(tab.nextAction, 320)
    && (tab.screenshot === undefined || isBrowserContextSourceScreenshot(tab.screenshot))
    && (
      tab.state !== "eligible"
      || (isPositiveInteger(tab.tabId) && isPositiveInteger(tab.windowId))
    )
  );
}

function isBrowserContextSourceScreenshot(
  value: unknown
): value is BrowserContextSourceScreenshot {
  const screenshot = readTaskControlRecord(value);
  if (
    !screenshot
    || !hasStrictTaskControlKeys(
      screenshot,
      browserContextSourceScreenshotKeys,
      ["state"]
    )
    || (
      screenshot.state !== "available"
      && screenshot.state !== "blocked"
      && screenshot.state !== "unknown"
    )
    || (screenshot.code !== undefined && !isBrowserContextSourceCode(screenshot.code))
    || !isOptionalBrowserContextSourceText(screenshot.reason, 320)
    || !isOptionalBrowserContextSourceText(screenshot.nextAction, 320)
  ) {
    return false;
  }
  return screenshot.state === "available" || typeof screenshot.code === "string";
}

function isBrowserContextSourceFreshness(value: unknown): value is BrowserContextSourceFreshness {
  const freshness = readTaskControlRecord(value);
  if (!freshness || !hasStrictTaskControlKeys(
    freshness,
    browserContextSourceFreshnessKeys,
    ["state"]
  )) {
    return false;
  }
  return (freshness.state === "fresh" || freshness.state === "stale" || freshness.state === "unknown")
    && (
      freshness.observedAt === undefined
      || (typeof freshness.observedAt === "string" && Number.isFinite(Date.parse(freshness.observedAt)))
    )
    && (
      freshness.ageMs === undefined
      || (
        typeof freshness.ageMs === "number"
        && Number.isFinite(freshness.ageMs)
        && freshness.ageMs >= 0
      )
    )
    && (freshness.state === "unknown" || typeof freshness.observedAt === "string");
}

function isBrowserContextSourcePreview(value: unknown): value is BrowserContextSourcePreview {
  const preview = readTaskControlRecord(value);
  const counts = readTaskControlRecord(preview?.counts);
  if (
    !preview
    || !hasStrictTaskControlKeys(
      preview,
      browserContextSourcePreviewKeys,
      ["categories", "counts", "visibleTextChars"]
    )
    || !Array.isArray(preview.categories)
    || preview.categories.length > 5
    || preview.categories.some((category, index, categories) => (
      !isBrowserContextPreviewCategory(category) || categories.indexOf(category) !== index
    ))
    || !counts
    || !hasStrictTaskControlKeys(counts, browserContextSourcePreviewCountKeys, [])
    || !Object.values(counts).every(isBrowserContextPreviewCount)
    || !isBrowserContextPreviewCount(preview.visibleTextChars, 2_000)
  ) {
    return false;
  }
  return true;
}

function isBrowserContextSourceState(value: unknown): boolean {
  return value === "disconnected"
    || value === "discovering"
    || value === "selecting"
    || value === "empty"
    || value === "ready"
    || value === "partial"
    || value === "paused"
    || value === "blocked"
    || value === "blocked_by_chrome_host_permission"
    || value === "blocked_by_host_policy"
    || value === "active_tab_unavailable"
    || value === "content_script_not_loaded"
    || value === "not_loaded"
    || value === "sensitive-paused"
    || value === "not-probed"
    || value === "missing"
    || value === "target-mismatch"
    || value === "stale"
    || value === "unavailable";
}

function isBrowserContextPreviewCategory(value: unknown): boolean {
  return value === "title"
    || value === "url"
    || value === "visible_text"
    || value === "forms"
    || value === "interactive_elements";
}

function isBrowserContextPreviewCount(value: unknown, maximum = 10_000): boolean {
  return typeof value === "number"
    && Number.isInteger(value)
    && value >= 0
    && value <= maximum;
}

function isBrowserContextSourceCode(value: unknown): boolean {
  return typeof value === "string" && /^[a-z0-9_-]{1,64}$/u.test(value);
}

function isOptionalBrowserContextSourceText(value: unknown, maximum: number): boolean {
  return value === undefined || (
    typeof value === "string"
    && value.length > 0
    && value.length <= maximum
    && !/[\u0000-\u001f\u007f]/u.test(value)
  );
}

function isOptionalBrowserContextSourceHost(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value !== "string" || value.length === 0 || value.length > 255) return false;
  try {
    const url = new URL(`https://${value}`);
    return url.host === value;
  } catch {
    return false;
  }
}

function createDisconnectedBrowserContextSourceSnapshot(): BrowserContextSourceSnapshot {
  return {
    state: "disconnected",
    tabs: [],
    freshness: { state: "unknown" }
  };
}

const api: DesktopApi = {
  async runCommand(command, options) {
    await ipcRenderer.invoke("skfiy:run-command", command, options);
  },
  async approveTask(input) {
    const decision = requireTaskApprovalDecisionInput(input);
    await ipcRenderer.invoke("skfiy:approve-task", decision);
  },
  async denyTask(input) {
    const decision = requireTaskApprovalDecisionInput(input);
    await ipcRenderer.invoke("skfiy:deny-task", decision);
  },
  async selectFinderCollisionPolicy(input) {
    const selection = requireFinderCollisionPolicySelectionInput(input);
    await ipcRenderer.invoke("skfiy:select-finder-collision-policy", selection);
  },
  async prepareTaskRecovery(input) {
    const request = requireTaskControlRecoveryRequest(input);
    const payload = await ipcRenderer.invoke("skfiy:prepare-task-recovery", request);
    return isTaskControlRecoveryPreparationResult(payload)
      && (
        payload.state === "rejected"
        || taskControlRecoveryRequestMatchesDescriptor(request, payload.descriptor)
      )
      ? cloneTaskControlRecoveryPreparationResult(payload)
      : {
          state: "rejected",
          code: "recovery-invalid-response",
          message: "Task recovery returned an invalid response and was not prepared."
        };
  },
  async takeScreenshot() {
    await ipcRenderer.invoke("skfiy:take-screenshot");
  },
  async stopTask() {
    await ipcRenderer.invoke("skfiy:stop-task");
  },
  async getPermissions() {
    const payload = await ipcRenderer.invoke("skfiy:get-permissions");
    return isPermissionSummary(payload) ? payload : createUnknownPermissionSummary();
  },
  async getPermissionDiagnostics() {
    const payload = await ipcRenderer.invoke("skfiy:get-permission-diagnostics");
    return isPermissionDiagnostics(payload)
      ? payload
      : createUnknownPermissionDiagnostics();
  },
  async getDesktopSessionDiagnostics() {
    const payload = await ipcRenderer.invoke("skfiy:get-desktop-session-diagnostics");
    return isDesktopSessionDiagnostics(payload)
      ? payload
      : createUnknownDesktopSessionDiagnostics();
  },
  async openPermissionSettings(permission) {
    if (!isPermissionSettingsTarget(permission)) {
      return;
    }

    await ipcRenderer.invoke("skfiy:open-permission-settings", permission);
  },
  async getStartupWarnings() {
    const payload = await ipcRenderer.invoke("skfiy:get-startup-warnings");
    return Array.isArray(payload) ? payload.filter(isStartupWarning) : [];
  },
  async getAppPolicySettings() {
    const payload = await ipcRenderer.invoke("skfiy:get-app-policy-settings");
    return isAppPolicySettings(payload) ? payload : createDefaultAppPolicySettings();
  },
  async setAppPolicy(update) {
    const payload = await ipcRenderer.invoke("skfiy:set-app-policy", {
      bundleId: typeof update.bundleId === "string" ? update.bundleId : undefined,
      policy: isAppPolicy(update.policy) ? update.policy : undefined
    });
    return isAppPolicySettings(payload) ? payload : createDefaultAppPolicySettings();
  },
  async getAssistantAgentSettings() {
    const payload = await ipcRenderer.invoke("skfiy:get-assistant-agent-settings");
    return isAssistantAgentSettingsResponse(payload)
      ? payload
      : createDefaultAssistantAgentSettingsResponse();
  },
  async setAssistantAgentSettings(update) {
    const mode =
      update && typeof update === "object" && "mode" in update
        ? update.mode
        : undefined;
    const payload = await ipcRenderer.invoke("skfiy:set-assistant-agent-settings", {
      mode: isAssistantAgentMode(mode) ? mode : undefined
    });
    return isAssistantAgentSettingsResponse(payload)
      ? payload
      : createDefaultAssistantAgentSettingsResponse();
  },
  async getFirstRunReadiness() {
    const payload = await ipcRenderer.invoke("skfiy:get-first-run-readiness");
    return isFirstRunReadinessSnapshot(payload)
      ? payload
      : createUnknownFirstRunReadinessSnapshot();
  },
  async testBackgroundAgent() {
    const payload = await ipcRenderer.invoke("skfiy:test-background-agent");
    return isFirstRunReadinessSnapshot(payload)
      ? payload
      : createUnknownFirstRunReadinessSnapshot();
  },
  async testFinderAutomation() {
    const payload = await ipcRenderer.invoke("skfiy:test-finder-automation");
    return isFirstRunReadinessSnapshot(payload)
      ? payload
      : createUnknownFirstRunReadinessSnapshot();
  },
  async getBrowserContextSource() {
    const payload = await ipcRenderer.invoke("skfiy:get-browser-context-source");
    return isBrowserContextSourceSnapshot(payload)
      ? payload
      : createDisconnectedBrowserContextSourceSnapshot();
  },
  async refreshBrowserContextSource() {
    const payload = await ipcRenderer.invoke("skfiy:refresh-browser-context-source");
    return isBrowserContextSourceSnapshot(payload)
      ? payload
      : createDisconnectedBrowserContextSourceSnapshot();
  },
  async selectBrowserContextTab(tabId) {
    if (!isPositiveInteger(tabId)) {
      throw new Error("Browser Context tab id must be a positive integer.");
    }
    const payload = await ipcRenderer.invoke("skfiy:select-browser-context-tab", tabId);
    return isBrowserContextSourceSnapshot(payload)
      ? payload
      : createDisconnectedBrowserContextSourceSnapshot();
  },
  async pauseBrowserContextSource() {
    const payload = await ipcRenderer.invoke("skfiy:pause-browser-context-source");
    return isBrowserContextSourceSnapshot(payload)
      ? payload
      : createDisconnectedBrowserContextSourceSnapshot();
  },
  async resumeBrowserContextSource() {
    const payload = await ipcRenderer.invoke("skfiy:resume-browser-context-source");
    return isBrowserContextSourceSnapshot(payload)
      ? payload
      : createDisconnectedBrowserContextSourceSnapshot();
  },
  async clearBrowserContextSource() {
    const payload = await ipcRenderer.invoke("skfiy:clear-browser-context-source");
    return isBrowserContextSourceSnapshot(payload)
      ? payload
      : createDisconnectedBrowserContextSourceSnapshot();
  },
  async disconnectBrowserContextSource() {
    const payload = await ipcRenderer.invoke("skfiy:disconnect-browser-context-source");
    return isBrowserContextSourceSnapshot(payload)
      ? payload
      : createDisconnectedBrowserContextSourceSnapshot();
  },
  async getPlannerProviderSettings() {
    const payload = await ipcRenderer.invoke("skfiy:get-planner-provider-settings");
    return isPlannerProviderSettings(payload)
      ? payload
      : createDefaultPlannerProviderSettings();
  },
  async setPlannerProviderSettings(update) {
    const mode =
      update && typeof update === "object" && "mode" in update
        ? update.mode
        : undefined;
    const payload = await ipcRenderer.invoke("skfiy:set-planner-provider-settings", {
      mode: isPlannerProviderMode(mode) ? mode : undefined
    });
    return isPlannerProviderSettings(payload)
      ? payload
      : createDefaultPlannerProviderSettings();
  },
  async getConversationHistory() {
    const payload = await ipcRenderer.invoke("skfiy:get-conversation-history");
    return requireConversationHistorySnapshot(payload);
  },
  async startConversationSession() {
    const payload = await ipcRenderer.invoke("skfiy:start-conversation-session");
    return requireConversationHistorySnapshot(payload);
  },
  async switchConversationSession(sessionId) {
    const payload = await ipcRenderer.invoke(
      "skfiy:switch-conversation-session",
      readBoundedConversationText(sessionId)
    );
    return requireConversationHistorySnapshot(payload);
  },
  async renameConversationSession(input) {
    const payload = await ipcRenderer.invoke("skfiy:rename-conversation-session", {
      sessionId: readBoundedConversationText(input.sessionId),
      title: readBoundedConversationTitle(input.title)
    });
    return requireConversationHistorySnapshot(payload);
  },
  async archiveConversationSession(sessionId) {
    const payload = await ipcRenderer.invoke(
      "skfiy:archive-conversation-session",
      readBoundedConversationText(sessionId)
    );
    return requireConversationHistorySnapshot(payload);
  },
  async deleteConversationSession(sessionId) {
    const payload = await ipcRenderer.invoke(
      "skfiy:delete-conversation-session",
      readBoundedConversationText(sessionId)
    );
    return requireConversationHistorySnapshot(payload);
  },
  async restoreConversationSession(sessionId) {
    const payload = await ipcRenderer.invoke(
      "skfiy:restore-conversation-session",
      readBoundedConversationText(sessionId)
    );
    return requireConversationHistorySnapshot(payload);
  },
  async retryConversationTurn(input) {
    const payload = await ipcRenderer.invoke("skfiy:retry-conversation-turn", {
      sessionId: readBoundedConversationText(input.sessionId),
      turnId: readBoundedConversationText(input.turnId),
      requestId: readBoundedConversationText(input.requestId)
    });
    return isConversationRetryResult(payload)
      ? payload
      : createConversationStorageErrorResult();
  },
  async getTaskControl() {
    const payload = await ipcRenderer.invoke("skfiy:get-task-control");
    return isTaskControlSnapshot(payload) ? cloneTaskControlSnapshot(payload) : null;
  },
  async getTurnReplay() {
    const payload = await ipcRenderer.invoke("skfiy:get-turn-replay");
    return isTurnReplay(payload) ? cloneTurnReplayTaskControls(payload) : null;
  },
  async getAutomationMonitors() {
    const payload = await ipcRenderer.invoke("skfiy:get-automation-monitors");
    return isAutomationMonitorSnapshot(payload)
      ? payload
      : createDefaultAutomationMonitorSnapshot();
  },
  async upsertTmuxMonitor(input) {
    const payload = await ipcRenderer.invoke("skfiy:upsert-tmux-monitor", {
      sessionName: typeof input.sessionName === "string" ? input.sessionName : "",
      label: typeof input.label === "string" ? input.label : undefined,
      intervalMs: typeof input.intervalMs === "number" && Number.isFinite(input.intervalMs)
        ? input.intervalMs
        : 300_000,
      enabled: typeof input.enabled === "boolean" ? input.enabled : undefined
    });
    return isAutomationMonitorSnapshot(payload)
      ? payload
      : createDefaultAutomationMonitorSnapshot();
  },
  async runAutomationMonitorNow(id) {
    const payload = await ipcRenderer.invoke(
      "skfiy:run-automation-monitor-now",
      typeof id === "string" ? id : ""
    );
    return isAutomationMonitorSnapshot(payload)
      ? payload
      : createDefaultAutomationMonitorSnapshot();
  },
  async getRuntimeStatus() {
    const payload = await ipcRenderer.invoke("skfiy:get-runtime-status");
    return isRuntimeStatus(payload)
      ? payload
      : {
        stopTurnHotkey: {
          accelerator: "",
          label: "",
          registered: false
        }
      };
  },
  async notifyPetAttention(input) {
    const request = readPetAttentionRequest(input);
    if (!request) return;
    await ipcRenderer.invoke("skfiy:notify-pet-attention", request);
  },
  async getPetSkin() {
    const payload = await ipcRenderer.invoke("skfiy:get-pet-skin");
    return readPetSkinManifest(payload);
  },
  async getPetSkinState() {
    const payload = await ipcRenderer.invoke("skfiy:get-pet-skin-state");
    return readPetSkinState(payload) ?? createDefaultPetSkinState();
  },
  async beginPetSkinImport() {
    const payload = await ipcRenderer.invoke("skfiy:begin-pet-skin-import");
    return readBeginPetSkinImportResult(payload) ?? createPetSkinBlockedResult("invalid-source");
  },
  async confirmPetSkinImport(previewId) {
    const payload = await ipcRenderer.invoke(
      "skfiy:confirm-pet-skin-import",
      readPetSkinIdentifier(previewId)
    );
    return readConfirmPetSkinImportResult(payload)
      ?? createPetSkinBlockedResult("unknown-preview");
  },
  async cancelPetSkinImport(previewId) {
    const payload = await ipcRenderer.invoke(
      "skfiy:cancel-pet-skin-import",
      readPetSkinIdentifier(previewId)
    );
    return readCancelPetSkinImportResult(payload)
      ?? createPetSkinBlockedResult("unknown-preview");
  },
  async selectPetSkin(skinId) {
    const payload = await ipcRenderer.invoke(
      "skfiy:select-pet-skin",
      readPetSkinIdentifier(skinId)
    );
    return readSelectPetSkinResult(payload)
      ?? createPetSkinBlockedResult("selection-unavailable");
  },
  async resetPetSkin() {
    const payload = await ipcRenderer.invoke("skfiy:reset-pet-skin");
    return readResetPetSkinResult(payload) ?? createPetSkinBlockedResult("write-failed");
  },
  async getWindowBounds() {
    const payload = await ipcRenderer.invoke("skfiy:get-window-bounds");
    return isWindowBounds(payload) ? payload : null;
  },
  moveWindowBy(deltaX, deltaY, visibleRect) {
    ipcRenderer.send("skfiy:move-window-by", deltaX, deltaY, readVisiblePetRect(visibleRect));
  },
  async setWindowMode(mode, visiblePetRect, panelSize) {
    const payload = await ipcRenderer.invoke(
      "skfiy:set-window-mode",
      mode,
      readVisiblePetRect(visiblePetRect),
      readMeasuredPanelSize(panelSize)
    );
    return readPetWindowLayout(payload);
  },
  onPetWindowLayoutInvalidated(callback) {
    const listener = () => callback();

    ipcRenderer.on("skfiy:pet-window-layout-invalidated", listener);
    return () => ipcRenderer.removeListener("skfiy:pet-window-layout-invalidated", listener);
  },
  onStopTurnHotkey(callback) {
    const listener = () => callback();

    ipcRenderer.on("skfiy:stop-turn-hotkey", listener);
    return () => ipcRenderer.removeListener("skfiy:stop-turn-hotkey", listener);
  },
  onTaskEvent(callback) {
    const listener = (_event: IpcRendererEvent, payload: unknown) => {
      if (isTaskEvent(payload)) {
        callback(cloneTaskEventTaskControl(payload));
      }
    };

    ipcRenderer.on("skfiy:task-event", listener);
    return () => ipcRenderer.removeListener("skfiy:task-event", listener);
  },
  onConversationHistoryChanged(callback) {
    const listener = (_event: IpcRendererEvent, payload: unknown) => {
      if (isConversationHistorySnapshot(payload)) {
        callback(payload);
      }
    };

    ipcRenderer.on("skfiy:conversation-history-changed", listener);
    return () => ipcRenderer.removeListener("skfiy:conversation-history-changed", listener);
  },
  onBrowserContextSourceChanged(callback) {
    const listener = (_event: IpcRendererEvent, payload: unknown) => {
      if (isBrowserContextSourceSnapshot(payload)) {
        callback(payload);
      }
    };

    ipcRenderer.on("skfiy:browser-context-source-changed", listener);
    return () => ipcRenderer.removeListener("skfiy:browser-context-source-changed", listener);
  }
};

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isWindowBounds(value: unknown): value is WindowBounds {
  if (!value || typeof value !== "object") {
    return false;
  }

  const bounds = value as Partial<WindowBounds>;
  return (
    typeof bounds.x === "number"
    && Number.isFinite(bounds.x)
    && typeof bounds.y === "number"
    && Number.isFinite(bounds.y)
    && typeof bounds.width === "number"
    && Number.isFinite(bounds.width)
    && typeof bounds.height === "number"
    && Number.isFinite(bounds.height)
  );
}

function readVisiblePetRect(value: unknown): VisiblePetRect | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const rect = value as Partial<VisiblePetRect>;

  if (
    typeof rect.x !== "number"
    || !Number.isFinite(rect.x)
    || typeof rect.y !== "number"
    || !Number.isFinite(rect.y)
    || typeof rect.width !== "number"
    || !Number.isFinite(rect.width)
    || rect.width <= 0
    || typeof rect.height !== "number"
    || !Number.isFinite(rect.height)
    || rect.height <= 0
  ) {
    return undefined;
  }

  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height
  };
}

function readMeasuredPanelSize(value: unknown): { width: number; height: number } | undefined {
  if (!value || typeof value !== "object") return undefined;
  const size = value as { width?: unknown; height?: unknown };

  return typeof size.width === "number"
    && Number.isFinite(size.width)
    && size.width > 0
    && size.width <= 4_096
    && typeof size.height === "number"
    && Number.isFinite(size.height)
    && size.height > 0
    && size.height <= 4_096
    ? { width: size.width, height: size.height }
    : undefined;
}

function readPetWindowLayout(value: unknown): PetWindowLayout | null {
  if (!value || typeof value !== "object") return null;
  const layout = value as {
    placement?: unknown;
    petOffset?: { x?: unknown; y?: unknown };
    windowSize?: { width?: unknown; height?: unknown };
  };
  const placement = readPetPanelPlacement(layout.placement);
  const offsetX = readFiniteLayoutNumber(layout.petOffset?.x);
  const offsetY = readFiniteLayoutNumber(layout.petOffset?.y);
  const width = readPositiveLayoutNumber(layout.windowSize?.width);
  const height = readPositiveLayoutNumber(layout.windowSize?.height);

  return placement && offsetX !== undefined && offsetY !== undefined && width && height
    ? {
        placement,
        petOffset: { x: offsetX, y: offsetY },
        windowSize: { width, height }
      }
    : null;
}

function readPetPanelPlacement(value: unknown): PetPanelPlacement | undefined {
  return value === "above-left"
    || value === "above-right"
    || value === "below-left"
    || value === "below-right"
    ? value
    : undefined;
}

function readFiniteLayoutNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function readPositiveLayoutNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 4_096
    ? value
    : undefined;
}

function isAppPolicySettings(value: unknown): value is AppPolicySettings {
  if (!value || typeof value !== "object") {
    return false;
  }

  const settings = value as Partial<AppPolicySettings>;
  return Array.isArray(settings.apps) && settings.apps.every(isControlledAppPolicyEntry);
}

function isControlledAppPolicyEntry(value: unknown): value is ControlledAppPolicyEntry {
  if (!value || typeof value !== "object") {
    return false;
  }

  const entry = value as Partial<ControlledAppPolicyEntry>;
  return (
    typeof entry.name === "string"
    && typeof entry.bundleId === "string"
    && isAppPolicy(entry.policy)
  );
}

function isAppPolicy(value: unknown): value is AppPolicy {
  return value === "allow" || value === "ask" || value === "deny";
}

function isAssistantAgentSettingsResponse(value: unknown): value is AssistantAgentSettingsResponse {
  if (!value || typeof value !== "object") {
    return false;
  }

  const response = value as Partial<AssistantAgentSettingsResponse>;
  return isAssistantAgentSettings(response.settings)
    && Array.isArray(response.providers)
    && response.providers.every(isAssistantAgentProviderState);
}

function isAssistantAgentSettings(value: unknown): value is AssistantAgentSettings {
  if (!value || typeof value !== "object") {
    return false;
  }

  const settings = value as Partial<AssistantAgentSettings>;
  return (
    isAssistantAgentMode(settings.mode)
    && typeof settings.codexBinary === "string"
    && isAssistantAgentCliBinarySource(settings.codexBinarySource)
    && typeof settings.claudeCodeBinary === "string"
    && isAssistantAgentCliBinarySource(settings.claudeCodeBinarySource)
    && typeof settings.hermesBinary === "string"
    && isAssistantAgentCliBinarySource(settings.hermesBinarySource)
    && typeof settings.cwd === "string"
    && typeof settings.timeoutMs === "number"
    && Number.isFinite(settings.timeoutMs)
    && settings.timeoutMs > 0
  );
}

function isAssistantAgentProviderState(value: unknown): value is AssistantAgentProviderState {
  if (!value || typeof value !== "object") {
    return false;
  }

  const state = value as Partial<AssistantAgentProviderState>;
  return (
    state.provider === "assistant"
    && isAssistantAgentMode(state.id)
    && (state.label === "Codex" || state.label === "Claude Code" || state.label === "Hermes")
    && typeof state.selected === "boolean"
    && typeof state.configured === "boolean"
    && (
      state.executablePath === undefined
      || typeof state.executablePath === "string"
    )
    && isAssistantAgentExecutableSource(state.executableSource)
    && (
      state.resolvedExecutablePath === undefined
      || typeof state.resolvedExecutablePath === "string"
    )
    && isAssistantAgentProviderReadiness(state.readiness)
    && (
      state.readinessDetail === undefined
      || typeof state.readinessDetail === "string"
    )
    && (
      state.lastError === undefined
      || typeof state.lastError === "string"
    )
  );
}

function isAssistantAgentMode(value: unknown): value is AssistantAgentMode {
  return value === "codex" || value === "claude-code" || value === "hermes";
}

function isAssistantAgentCliBinarySource(value: unknown): value is "default" | "env" {
  return value === "default" || value === "env";
}

function isAssistantAgentExecutableSource(value: unknown): value is AssistantAgentExecutableSource {
  return isAssistantAgentCliBinarySource(value);
}

function isAssistantAgentProviderReadiness(value: unknown): value is AssistantAgentProviderReadiness {
  return value === "chat-ready"
    || value === "version-ok"
    || value === "binary-found"
    || value === "binary-configured"
    || value === "auth-or-permission-blocked"
    || value === "unconfigured"
    || value === "unavailable";
}

function isFirstRunReadinessSnapshot(value: unknown): value is FirstRunReadinessSnapshot {
  if (!value || typeof value !== "object") {
    return false;
  }

  const snapshot = value as Partial<FirstRunReadinessSnapshot>;
  return snapshot.schemaVersion === 1
    && typeof snapshot.chatReady === "boolean"
    && typeof snapshot.computerUseReady === "boolean"
    && Array.isArray(snapshot.readyWorkflows)
    && snapshot.readyWorkflows.every(isFirstRunReadyWorkflow)
    && (snapshot.resumeStepId === null || isFirstRunReadinessStepId(snapshot.resumeStepId))
    && Array.isArray(snapshot.steps)
    && snapshot.steps.length === 5
    && snapshot.steps.every(isFirstRunReadinessStep);
}

function isFirstRunReadinessStep(value: unknown): value is FirstRunReadinessStep {
  if (!value || typeof value !== "object") {
    return false;
  }

  const step = value as Partial<FirstRunReadinessStep>;
  const readyShape = step.state === "ready"
    ? step.reason === undefined && step.nextAction === undefined
    : typeof step.reason === "string" && typeof step.nextAction === "string";

  return isFirstRunReadinessStepId(step.id)
    && isFirstRunReadinessRequirement(step.requirement)
    && isFirstRunReadinessState(step.state)
    && readyShape;
}

function isFirstRunReadinessStepId(value: unknown): value is FirstRunReadinessStepId {
  return value === "background-agent"
    || value === "screen-recording"
    || value === "accessibility"
    || value === "finder-automation"
    || value === "browser-context";
}

function isFirstRunReadinessRequirement(value: unknown): value is FirstRunReadinessRequirement {
  return value === "required-for-chat" || value === "computer-use" || value === "optional";
}

function isFirstRunReadinessState(value: unknown): value is FirstRunReadinessState {
  return value === "ready"
    || value === "action-required"
    || value === "blocked"
    || value === "unknown";
}

function isFirstRunReadyWorkflow(value: unknown): value is FirstRunReadyWorkflow {
  return value === "chat"
    || value === "computer-use"
    || value === "finder"
    || value === "browser-context";
}

function isPlannerProviderSettings(value: unknown): value is PlannerProviderSettings {
  if (!value || typeof value !== "object") {
    return false;
  }

  const settings = value as Partial<PlannerProviderSettings>;
  return (
    isPlannerProviderMode(settings.mode)
    && typeof settings.externalProviderLabel === "string"
    && (
      settings.externalEndpoint === undefined
      || typeof settings.externalEndpoint === "string"
    )
    && typeof settings.externalApiKeyConfigured === "boolean"
  );
}

function isPlannerProviderMode(value: unknown): value is PlannerProviderMode {
  return (
    value === "local-deterministic"
    || value === "external-cua"
    || value === "disabled"
  );
}

function isTurnReplay(value: unknown): value is TurnReplay {
  if (!value || typeof value !== "object") {
    return false;
  }

  const replay = value as Partial<TurnReplay>;
  return isTurnTranscript(replay.transcript) && Array.isArray(replay.timeline)
    && replay.timeline.every(isTurnReplayTimelineEvent)
    && (replay.routeOutcome === undefined || isRouteOutcome(replay.routeOutcome));
}

function isTurnTranscript(value: unknown): value is TurnTranscript {
  if (!value || typeof value !== "object") {
    return false;
  }

  const transcript = value as Partial<TurnTranscript>;
  return (
    (transcript.command === undefined || typeof transcript.command === "string")
    && (transcript.risk === undefined || isRiskDecision(transcript.risk))
    && (transcript.planner === undefined || isTurnTranscriptPlanner(transcript.planner))
    && typeof transcript.approvalRequired === "boolean"
    && Array.isArray(transcript.apps)
    && transcript.apps.every(isTurnTranscriptApp)
    && Array.isArray(transcript.screenshots)
    && transcript.screenshots.every(isTurnTranscriptScreenshot)
    && Array.isArray(transcript.actions)
    && transcript.actions.every(isTurnTranscriptAction)
    && isTurnTranscriptOutcome(transcript.outcome)
  );
}

function isTurnTranscriptPlanner(value: unknown): value is NonNullable<TurnTranscript["planner"]> {
  if (!value || typeof value !== "object") {
    return false;
  }

  const planner = value as NonNullable<TurnTranscript["planner"]>;
  return (
    typeof planner.providerLabel === "string"
    && typeof planner.input === "string"
    && typeof planner.command === "string"
    && (planner.rationale === undefined || typeof planner.rationale === "string")
  );
}

function isRiskDecision(value: unknown): value is TurnTranscript["risk"] {
  if (!value || typeof value !== "object") {
    return false;
  }

  const risk = value as NonNullable<TurnTranscript["risk"]>;
  return (
    isRiskLevel(risk.level)
    && typeof risk.reason === "string"
    && typeof risk.requiresApproval === "boolean"
  );
}

function isRiskLevel(value: unknown): value is RiskLevel {
  return value === "low" || value === "medium" || value === "high" || value === "blocked";
}

function isTurnTranscriptApp(value: unknown): value is TurnTranscript["apps"][number] {
  if (!value || typeof value !== "object") {
    return false;
  }

  const app = value as TurnTranscript["apps"][number];
  return (
    typeof app.name === "string"
    && (app.bundleId === undefined || typeof app.bundleId === "string")
    && (app.pid === undefined || typeof app.pid === "number")
  );
}

function isTurnTranscriptScreenshot(
  value: unknown
): value is TurnTranscript["screenshots"][number] {
  if (!value || typeof value !== "object") {
    return false;
  }

  const screenshot = value as TurnTranscript["screenshots"][number];
  return (
    (screenshot.stage === "before" || screenshot.stage === "after")
    && typeof screenshot.path === "string"
    && typeof screenshot.bundleId === "string"
    && (screenshot.pid === undefined || typeof screenshot.pid === "number")
    && (
      screenshot.accessibilityTrusted === undefined
      || typeof screenshot.accessibilityTrusted === "boolean"
    )
    && (
      screenshot.grounding === undefined
      || isTurnTranscriptGrounding(screenshot.grounding)
    )
  );
}

function isTurnTranscriptGrounding(
  value: unknown
): value is NonNullable<TurnTranscript["screenshots"][number]["grounding"]> {
  if (!value || typeof value !== "object") {
    return false;
  }

  const grounding = value as NonNullable<TurnTranscript["screenshots"][number]["grounding"]>;
  return (
    typeof grounding.recommendation === "string"
    && Array.isArray(grounding.sources)
    && grounding.sources.every(isTurnTranscriptGroundingSource)
  );
}

function isTurnTranscriptGroundingSource(
  value: unknown
): value is NonNullable<TurnTranscript["screenshots"][number]["grounding"]>["sources"][number] {
  if (!value || typeof value !== "object") {
    return false;
  }

  const source =
    value as NonNullable<TurnTranscript["screenshots"][number]["grounding"]>["sources"][number];
  return (
    typeof source.source === "string"
    && typeof source.status === "string"
    && typeof source.observedElementCount === "number"
    && typeof source.labelCount === "number"
    && (source.notes === undefined
      || (Array.isArray(source.notes) && source.notes.every((note) => typeof note === "string")))
  );
}

function isTurnTranscriptAction(value: unknown): value is TurnTranscript["actions"][number] {
  if (!value || typeof value !== "object") {
    return false;
  }

  const action = value as TurnTranscript["actions"][number];
  return (
    typeof action.type === "string"
    && (action.appName === undefined || typeof action.appName === "string")
    && (action.bundleId === undefined || typeof action.bundleId === "string")
    && (action.pid === undefined || typeof action.pid === "number")
    && (action.turnId === undefined || typeof action.turnId === "string")
    && (action.toolCallId === undefined || typeof action.toolCallId === "string")
    && (action.route === undefined || typeof action.route === "string")
    && (action.text === undefined || typeof action.text === "string")
    && (action.key === undefined || typeof action.key === "string")
    && (action.action === undefined || typeof action.action === "string")
    && (action.actionType === undefined || typeof action.actionType === "string")
    && (action.status === undefined || typeof action.status === "string")
    && (action.stage === undefined || typeof action.stage === "string")
    && (action.message === undefined || typeof action.message === "string")
    && (action.reason === undefined || typeof action.reason === "string")
    && (action.decision === undefined || typeof action.decision === "string")
    && (action.summary === undefined || typeof action.summary === "string")
    && (action.evidenceSummary === undefined || typeof action.evidenceSummary === "string")
    && (action.artifactCount === undefined || typeof action.artifactCount === "number")
    && (action.providerLabel === undefined || typeof action.providerLabel === "string")
    && (action.command === undefined || typeof action.command === "string")
    && (action.rationale === undefined || typeof action.rationale === "string")
    && (action.from === undefined || typeof action.from === "string")
    && (action.to === undefined || typeof action.to === "string")
    && (action.source === undefined || typeof action.source === "string")
    && (action.frontmostBundleId === undefined || typeof action.frontmostBundleId === "string")
    && (action.targetPath === undefined || typeof action.targetPath === "string")
    && (action.selectedCount === undefined || typeof action.selectedCount === "number")
    && (action.rootPath === undefined || typeof action.rootPath === "string")
    && (action.operationCount === undefined || typeof action.operationCount === "number")
    && (action.destructiveOperationCount === undefined || typeof action.destructiveOperationCount === "number")
    && (action.createFolderCount === undefined || typeof action.createFolderCount === "number")
    && (action.moveFileCount === undefined || typeof action.moveFileCount === "number")
    && (action.itemCount === undefined || typeof action.itemCount === "number")
    && (action.collisionPolicy === undefined || isFinderCollisionPolicy(action.collisionPolicy))
    && (action.collisionCount === undefined || typeof action.collisionCount === "number")
    && (action.skippedItemCount === undefined || typeof action.skippedItemCount === "number")
    && (action.replacementCount === undefined || typeof action.replacementCount === "number")
    && (
      action.finderExecutionReport === undefined
      || isFinderExecutionReportPayload(action.finderExecutionReport)
    )
  );
}

function isTurnTranscriptOutcome(value: unknown): value is TurnTranscriptOutcome {
  return (
    value === "completed"
    || value === "approval_required"
    || value === "needs_confirmation"
    || value === "needs_clarification"
    || value === "verification_failed"
    || value === "denied"
    || value === "blocked"
    || value === "cancelled"
    || value === "failed"
    || value === "running"
  );
}

function isRouteOutcome(value: unknown): value is RouteOutcome {
  if (!value || typeof value !== "object") {
    return false;
  }

  const outcome = value as Partial<RouteOutcome>;
  return (
    isRouteOutcomeKind(outcome.kind)
    && typeof outcome.title === "string"
    && typeof outcome.value === "string"
    && typeof outcome.detail === "string"
    && isRouteOutcomeTone(outcome.tone)
    && typeof outcome.source === "string"
    && typeof outcome.routeLabel === "string"
    && typeof outcome.state === "string"
    && (outcome.denialKind === undefined || typeof outcome.denialKind === "string")
    && (outcome.policyKind === undefined || typeof outcome.policyKind === "string")
  );
}

function isRouteOutcomeKind(value: unknown): value is RouteOutcomeKind {
  return typeof value === "string" && routeOutcomeKinds.has(value as RouteOutcomeKind);
}

function isRouteOutcomeTone(value: unknown): value is RouteOutcomeTone {
  return typeof value === "string" && routeOutcomeTones.has(value as RouteOutcomeTone);
}

function isTaskEventStopTurnBehavior(value: unknown): value is TaskEventStopTurnBehavior {
  if (!value || typeof value !== "object") {
    return false;
  }

  const behavior = value as Partial<TaskEventStopTurnBehavior>;
  return (
    (behavior.result === undefined || typeof behavior.result === "string")
    && (behavior.source === undefined || typeof behavior.source === "string")
    && (behavior.command === undefined || typeof behavior.command === "string")
    && (behavior.beforeStatus === undefined || typeof behavior.beforeStatus === "string")
    && (behavior.beforeMessage === undefined || typeof behavior.beforeMessage === "string")
    && (behavior.afterStatus === undefined || typeof behavior.afterStatus === "string")
    && (behavior.afterMessage === undefined || typeof behavior.afterMessage === "string")
  );
}

function isTurnReplayTimelineEvent(
  value: unknown
): value is TurnReplay["timeline"][number] {
  if (!value || typeof value !== "object") {
    return false;
  }

  const event = value as TurnReplay["timeline"][number];
  return (
    isTaskStatus(event.status)
    && (event.message === undefined || typeof event.message === "string")
    && (event.command === undefined || typeof event.command === "string")
    && (event.route === undefined || typeof event.route === "string")
    && (event.routeReason === undefined || typeof event.routeReason === "string")
    && (event.denialKind === undefined || typeof event.denialKind === "string")
    && (event.policyKind === undefined || typeof event.policyKind === "string")
    && (
      event.finderExecutionReport === undefined
      || isFinderExecutionReportPayload(event.finderExecutionReport)
    )
    && (event.routeOutcome === undefined || isRouteOutcome(event.routeOutcome))
    && (
      event.taskControl === undefined
      || isTaskControlSnapshot(event.taskControl)
    )
    && (
      event.stopTurnBehavior === undefined
      || isTaskEventStopTurnBehavior(event.stopTurnBehavior)
    )
  );
}

function isTaskControlSnapshot(value: unknown): value is TaskControlSnapshot {
  const snapshot = readTaskControlRecord(value);
  if (!snapshot || !hasStrictTaskControlKeys(
    snapshot,
    taskControlSnapshotKeys,
    [
      "schemaVersion",
      "executionId",
      "phase",
      "status",
      "message",
      "plan",
      "sideEffectState",
      "replayAvailable",
      "recoveryActions"
    ]
  )) {
    return false;
  }

  if (
    snapshot.schemaVersion !== 1
    || !isTaskControlIdentifier(snapshot.executionId)
    || typeof snapshot.phase !== "string"
    || !taskControlPhases.has(snapshot.phase)
    || typeof snapshot.status !== "string"
    || !isTaskControlStatus(snapshot.status)
    || !isTaskControlText(snapshot.message, 2_000)
    || !isComputerUsePlanPreview(snapshot.plan)
    || typeof snapshot.sideEffectState !== "string"
    || !taskControlSideEffectStates.has(snapshot.sideEffectState)
    || typeof snapshot.replayAvailable !== "boolean"
    || !isTaskControlRecoveryActionList(snapshot.recoveryActions)
  ) {
    return false;
  }

  const plan = readTaskControlRecord(snapshot.plan)!;
  const executionPlanId = snapshot.executionPlanId;
  if (
    executionPlanId !== undefined
    && (
      !isTaskControlIdentifier(executionPlanId)
      || !isTaskControlExecutionPlanId(executionPlanId, plan)
    )
  ) {
    return false;
  }
  if (
    snapshot.failureStage !== undefined
    && !isTaskControlFailureStage(snapshot.failureStage)
  ) {
    return false;
  }
  if (
    snapshot.recoveryDescriptors !== undefined
    && !isTaskControlRecoveryDescriptorList(snapshot.recoveryDescriptors)
  ) {
    return false;
  }

  if (snapshot.phase === "terminal") {
    if (
      typeof snapshot.outcome !== "string"
      || !taskControlOutcomes.has(snapshot.outcome)
      || snapshot.status !== snapshot.outcome
      || snapshot.approval !== undefined
    ) {
      return false;
    }
    const descriptors = snapshot.recoveryDescriptors;
    if (descriptors === undefined) return true;
    if (!isTaskControlIdentifier(executionPlanId)) return false;
    if (snapshot.outcome === "completed") {
      return descriptors.length === 0
        && (snapshot.recoveryActions as unknown[]).length === 0
        && snapshot.failureStage === undefined;
    }
    if (!isTaskControlFailureStage(snapshot.failureStage) || descriptors.length === 0) {
      return false;
    }
    const actions = snapshot.recoveryActions as string[];
    return descriptors.length === actions.length
      && descriptors.every((descriptor, index) =>
        descriptor.action === actions[index]
        && descriptor.executionId === snapshot.executionId
        && descriptor.planId === executionPlanId
        && descriptor.route === plan.route
        && descriptor.outcome === snapshot.outcome
        && descriptor.failureStage === snapshot.failureStage
        && isTaskControlRecoveryActionAllowed(
          descriptor.action,
          descriptor.failureStage,
          descriptor.outcome,
          snapshot.sideEffectState as string
        )
      );
  }

  const approvalIsValid = snapshot.phase === "approval"
    ? isTaskControlApproval(snapshot.approval, snapshot.plan)
    : snapshot.approval === undefined;

  return approvalIsValid
    && snapshot.outcome === undefined
    && snapshot.failureStage === undefined
    && snapshot.status === taskControlActiveStatusByPhase[
      snapshot.phase as keyof typeof taskControlActiveStatusByPhase
    ]
    && snapshot.recoveryActions.length === 0
    && (
      snapshot.recoveryDescriptors === undefined
      || snapshot.recoveryDescriptors.length === 0
    )
    && (
      executionPlanId === undefined
      || snapshot.phase !== "approval"
      || executionPlanId === readTaskControlRecord(snapshot.approval)?.planId
    );
}

function isTaskControlApproval(value: unknown, planValue: unknown): boolean {
  const approval = readTaskControlRecord(value);
  const plan = readTaskControlRecord(planValue);
  if (!approval || !plan || !hasStrictTaskControlKeys(
    approval,
    taskControlApprovalKeys,
    ["gate", "planId"]
  )) {
    return false;
  }
  if (
    (approval.gate !== "action-plan" && approval.gate !== "finder-plan")
    || !isTaskControlIdentifier(approval.planId)
    || !isTaskControlIdentifier(plan.planId)
  ) {
    return false;
  }

  if (approval.gate === "action-plan") {
    return approval.planId === plan.planId && approval.finderPlanPreview === undefined;
  }

  return approval.planId.startsWith(`${plan.planId}:`)
    && isTaskControlFinderPlanPreview(approval.finderPlanPreview);
}

function isTaskControlFinderPlanPreview(value: unknown): boolean {
  const preview = readTaskControlRecord(value);
  if (!preview || !hasStrictTaskControlKeys(
    preview,
    taskControlFinderPreviewKeys,
    [...taskControlFinderPreviewRequiredKeys]
  )) {
    return false;
  }

  return isTaskControlText(preview.rootPath, 2_000)
    && isTaskControlBoundedCount(preview.operationCount)
    && isTaskControlBoundedCount(preview.destructiveOperationCount)
    && (preview.destructiveOperationCount as number) <= (preview.operationCount as number)
    && (preview.itemCount === undefined || isTaskControlBoundedCount(preview.itemCount))
    && (preview.collisionPolicy === undefined || isFinderCollisionPolicy(preview.collisionPolicy))
    && (preview.collisionCount === undefined || isTaskControlBoundedCount(preview.collisionCount))
    && (preview.skippedItemCount === undefined || isTaskControlBoundedCount(preview.skippedItemCount))
    && (preview.replacementCount === undefined || isTaskControlBoundedCount(preview.replacementCount))
    && isTaskControlTextList(preview.createFolders)
    && Array.isArray(preview.moveFiles)
    && preview.moveFiles.length <= 2_000
    && preview.moveFiles.every(isTaskControlFinderMove)
    && (preview.collisions === undefined || (
      Array.isArray(preview.collisions)
      && preview.collisions.length <= 2_000
      && preview.collisions.every(isTaskControlFinderCollision)
    ))
    && isSemanticallyBoundFinderPlanPreviewPayload(preview);
}

function isSemanticallyBoundFinderPlanPreviewPayload(
  preview: Record<string, unknown>
): boolean {
  const hasBoundFields = preview.itemCount !== undefined
    || preview.collisionPolicy !== undefined
    || preview.collisionCount !== undefined
    || preview.skippedItemCount !== undefined
    || preview.replacementCount !== undefined
    || preview.collisions !== undefined;
  if (!hasBoundFields) return true;
  if (
    !isTaskControlBoundedCount(preview.itemCount)
    || !isFinderCollisionPolicy(preview.collisionPolicy)
    || !isTaskControlBoundedCount(preview.collisionCount)
    || !isTaskControlBoundedCount(preview.skippedItemCount)
    || !isTaskControlBoundedCount(preview.replacementCount)
    || !Array.isArray(preview.createFolders)
    || !Array.isArray(preview.moveFiles)
    || !Array.isArray(preview.collisions)
  ) {
    return false;
  }
  const moves = preview.moveFiles.map(readTaskControlRecord);
  const collisions = preview.collisions.map(readTaskControlRecord);
  if (moves.some((move) => !move) || collisions.some((collision) => !collision)) return false;
  const boundMoves = moves as Array<Record<string, unknown>>;
  const boundCollisions = collisions as Array<Record<string, unknown>>;
  if (!boundMoves.every((move) => (
    isTaskControlIdentifier(move.operationId)
    && isTaskControlText(move.requestedTo, 2_000)
    && isFinderMoveResolution(move.resolution)
  ))) {
    return false;
  }
  const operationIds = boundMoves.map((move) => move.operationId as string);
  if (new Set(operationIds).size !== operationIds.length) return false;
  const collidingMoves = boundMoves.filter((move) => move.resolution !== "move");
  const skippedCount = boundMoves.filter((move) => move.resolution === "skip").length;
  const replacementCount = boundMoves.filter((move) => move.resolution === "replace").length;
  if (
    preview.operationCount !== preview.createFolders.length + boundMoves.length
    || preview.itemCount !== boundMoves.length
    || preview.collisionCount !== boundCollisions.length
    || preview.collisionCount !== collidingMoves.length
    || preview.skippedItemCount !== skippedCount
    || preview.replacementCount !== replacementCount
    || preview.destructiveOperationCount !== replacementCount
  ) {
    return false;
  }
  const expectedResolution = preview.collisionPolicy === "cancel"
    ? "unresolved"
    : preview.collisionPolicy;
  const moveById = new Map(boundMoves.map((move) => [move.operationId as string, move]));
  const collisionIds = boundCollisions.map((collision) => collision.operationId as string);
  if (new Set(collisionIds).size !== collisionIds.length) return false;
  return boundCollisions.every((collision) => {
    const move = moveById.get(collision.operationId as string);
    if (
      !move
      || collision.resolution !== expectedResolution
      || move.resolution !== collision.resolution
      || move.from !== collision.from
      || move.requestedTo !== collision.requestedTo
    ) {
      return false;
    }
    if (collision.resolution === "rename") return collision.resolvedTo === move.to;
    if (collision.resolvedTo !== undefined) return false;
    return collision.resolution !== "replace" || collision.replaceEligible === true;
  });
}

function isTaskControlFinderMove(value: unknown): boolean {
  const move = readTaskControlRecord(value);
  return Boolean(move)
    && hasStrictTaskControlKeys(
      move!,
      taskControlFinderMoveKeys,
      ["from", "to"]
    )
    && isTaskControlText(move!.from, 2_000)
    && isTaskControlText(move!.to, 2_000)
    && (move!.operationId === undefined || isTaskControlIdentifier(move!.operationId))
    && (move!.requestedTo === undefined || isTaskControlText(move!.requestedTo, 2_000))
    && (move!.resolution === undefined || isFinderMoveResolution(move!.resolution));
}

function isTaskControlFinderCollision(value: unknown): boolean {
  const collision = readTaskControlRecord(value);
  return Boolean(collision)
    && hasStrictTaskControlKeys(
      collision!,
      taskControlFinderCollisionKeys,
      ["operationId", "from", "requestedTo", "resolution", "replaceEligible"]
    )
    && isTaskControlIdentifier(collision!.operationId)
    && isTaskControlText(collision!.from, 2_000)
    && isTaskControlText(collision!.requestedTo, 2_000)
    && (
      collision!.resolution === "unresolved"
      || collision!.resolution === "skip"
      || collision!.resolution === "rename"
      || collision!.resolution === "replace"
    )
    && (collision!.resolvedTo === undefined || isTaskControlText(collision!.resolvedTo, 2_000))
    && typeof collision!.replaceEligible === "boolean";
}

function isFinderCollisionPolicy(value: unknown): boolean {
  return value === "cancel" || value === "skip" || value === "rename" || value === "replace";
}

function isFinderMoveResolution(value: unknown): boolean {
  return value === "move"
    || value === "unresolved"
    || value === "skip"
    || value === "rename"
    || value === "replace";
}

function isFinderExecutionReportPayload(value: unknown): value is FinderExecutionReport {
  const report = readTaskControlRecord(value);
  if (!report || !hasStrictTaskControlKeys(
    report,
    finderExecutionReportKeys,
    [...finderExecutionReportKeys]
  )) {
    return false;
  }
  const counts = readTaskControlRecord(report.counts);
  const omitted = readTaskControlRecord(report.omittedItems);
  if (
    report.schemaVersion !== 1
    || (report.outcome !== "completed" && report.outcome !== "partial" && report.outcome !== "failed")
    || !counts
    || !hasStrictTaskControlKeys(counts, finderExecutionReportCountKeys, [...finderExecutionReportCountKeys])
    || !omitted
    || !hasStrictTaskControlKeys(omitted, finderExecutionReportOmittedKeys, [...finderExecutionReportOmittedKeys])
    || !Object.values(counts).every(isTaskControlBoundedCount)
    || !Object.values(omitted).every(isTaskControlBoundedCount)
    || !Array.isArray(report.completedItems)
    || report.completedItems.length > 8
    || !report.completedItems.every((item) => isFinderExecutionReportItemPayload(item, false))
    || !Array.isArray(report.failedItems)
    || report.failedItems.length > 8
    || !report.failedItems.every((item) => isFinderExecutionReportItemPayload(item, true))
  ) {
    return false;
  }
  const planned = counts.planned as number;
  const completed = counts.completed as number;
  const failed = counts.failed as number;
  const skipped = counts.skipped as number;
  const notRun = counts.notRun as number;
  const operationIds = [
    ...report.completedItems.map((item) => (item as { operationId: string }).operationId),
    ...report.failedItems.map((item) => (item as { operationId: string }).operationId)
  ];
  return planned === completed + failed + skipped + notRun
    && completed === report.completedItems.length + (omitted.completed as number)
    && failed === report.failedItems.length + (omitted.failed as number)
    && new Set(operationIds).size === operationIds.length
    && (
      (report.outcome === "completed" && failed === 0 && notRun === 0)
      || (report.outcome === "partial" && completed > 0 && failed + notRun > 0)
      || (report.outcome === "failed" && completed === 0 && failed + notRun > 0)
    );
}

function isFinderExecutionReportItemPayload(value: unknown, failed: boolean): boolean {
  const item = readTaskControlRecord(value);
  if (!item || !hasStrictTaskControlKeys(
    item,
    failed ? finderExecutionReportFailedItemKeys : finderExecutionReportItemKeys,
    failed
      ? ["operationId", "kind", "destinationRelativePath", "failureCode"]
      : ["operationId", "kind", "destinationRelativePath"]
  )) {
    return false;
  }
  const failureCode = item.failureCode;
  return isTaskControlIdentifier(item.operationId)
    && (item.kind === "create_folder" || item.kind === "move_file")
    && (item.sourceRelativePath === undefined || isFinderExecutionRelativePath(item.sourceRelativePath))
    && isFinderExecutionRelativePath(item.destinationRelativePath)
    && (item.kind === "move_file" ? item.sourceRelativePath !== undefined : item.sourceRelativePath === undefined)
    && (!failed || (
      failureCode === "collision"
      || failureCode === "source_missing"
      || failureCode === "destination_unavailable"
      || failureCode === "permission_denied"
      || failureCode === "target_changed"
      || failureCode === "verification_failed"
      || failureCode === "cleanup_incomplete"
      || failureCode === "cancelled"
      || failureCode === "unexpected"
    ));
}

function isFinderExecutionRelativePath(value: unknown): value is string {
  return typeof value === "string"
    && value.length > 0
    && value.length <= 512
    && !value.startsWith("/")
    && !value.includes("\\")
    && !/[\u0000-\u001f\u007f]/u.test(value)
    && value.split("/").every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

function isTaskControlTextList(value: unknown): boolean {
  return Array.isArray(value)
    && value.length <= 2_000
    && value.every((entry) => isTaskControlText(entry, 2_000));
}

function isTaskControlBoundedCount(value: unknown): boolean {
  return Number.isSafeInteger(value)
    && (value as number) >= 0
    && (value as number) <= 2_000;
}

function isComputerUsePlanPreview(value: unknown): boolean {
  const plan = readTaskControlRecord(value);
  if (!plan || !hasStrictTaskControlKeys(
    plan,
    taskControlPlanKeys,
    [...taskControlPlanKeys]
  )) {
    return false;
  }

  const risk = readTaskControlRecord(plan.risk);
  if (!risk || !hasStrictTaskControlKeys(
    risk,
    taskControlRiskKeys,
    [...taskControlRiskKeys]
  )) {
    return false;
  }

  return isTaskControlIdentifier(plan.planId)
    && typeof plan.route === "string"
    && taskControlRoutes.has(plan.route)
    && isTaskControlText(plan.appName, 160)
    && isTaskControlText(plan.target, 2_000)
    && typeof risk.level === "string"
    && taskControlRiskLevels.has(risk.level)
    && isTaskControlText(risk.reason, 2_000)
    && typeof risk.requiresApproval === "boolean"
    && typeof plan.approvalRequired === "boolean"
    && isTaskControlText(plan.expectedVerification, 2_000)
    && typeof plan.mutating === "boolean"
    && (
      risk.level !== "blocked"
      || (plan.approvalRequired === false && plan.mutating === false)
    );
}

function isTaskControlStatus(value: string): boolean {
  return value === "waiting"
    || value === "approval_required"
    || value === "executing"
    || value === "verifying"
    || taskControlOutcomes.has(value);
}

function isTaskControlRecoveryActionList(value: unknown): value is string[] {
  if (!Array.isArray(value) || value.length > taskControlRecoveryActions.size) {
    return false;
  }

  const unique = new Set(value);
  return unique.size === value.length
    && value.every((action) => typeof action === "string" && taskControlRecoveryActions.has(action));
}

function isTaskControlFailureStage(value: unknown): value is TaskControlRecoveryDescriptor["failureStage"] {
  return typeof value === "string" && taskControlFailureStages.has(value);
}

function isTaskControlRecoveryDescriptor(
  value: unknown
): value is TaskControlRecoveryDescriptor {
  const descriptor = readTaskControlRecord(value);
  if (!descriptor || !hasStrictTaskControlKeys(
    descriptor,
    taskControlRecoveryDescriptorKeys,
    [...taskControlRecoveryDescriptorKeys]
  )) {
    return false;
  }
  return isTaskControlIdentifier(descriptor.recoveryId)
    && typeof descriptor.action === "string"
    && taskControlRecoveryActions.has(descriptor.action)
    && typeof descriptor.mode === "string"
    && taskControlRecoveryModes.has(descriptor.mode)
    && isTaskControlRecoveryModeForAction(descriptor.mode, descriptor.action)
    && isTaskControlIdentifier(descriptor.executionId)
    && isTaskControlIdentifier(descriptor.planId)
    && typeof descriptor.route === "string"
    && taskControlRoutes.has(descriptor.route)
    && typeof descriptor.outcome === "string"
    && descriptor.outcome !== "completed"
    && taskControlOutcomes.has(descriptor.outcome)
    && isTaskControlFailureStage(descriptor.failureStage);
}

function isTaskControlRecoveryDescriptorList(
  value: unknown
): value is TaskControlRecoveryDescriptor[] {
  if (!Array.isArray(value) || value.length > taskControlRecoveryActions.size) return false;
  const ids = new Set<string>();
  const actions = new Set<string>();
  for (const descriptor of value) {
    if (
      !isTaskControlRecoveryDescriptor(descriptor)
      || ids.has(descriptor.recoveryId)
      || actions.has(descriptor.action)
    ) {
      return false;
    }
    ids.add(descriptor.recoveryId);
    actions.add(descriptor.action);
  }
  return true;
}

function isTaskControlRecoveryModeForAction(mode: string, action: string): boolean {
  if (action === "open_readiness") return mode === "navigation";
  if (action === "revise_plan") return mode === "draft_only";
  return mode === "prepare_only";
}

function isTaskControlExecutionPlanId(
  executionPlanId: string,
  plan: Record<string, unknown>
): boolean {
  return executionPlanId === plan.planId
    || (
      plan.route === "finder"
      && typeof plan.planId === "string"
      && executionPlanId.startsWith(`${plan.planId}:`)
    );
}

function isTaskControlRecoveryActionAllowed(
  action: string,
  failureStage: string,
  outcome: string,
  sideEffectState: string
): boolean {
  if (outcome === "user_denied") {
    return failureStage === "approval" && action === "revise_plan";
  }
  if (outcome === "cancelled") return action === "revise_plan";
  if (outcome === "app_policy_denied" || outcome === "blocked") {
    return failureStage === "preflight"
      && (action === "revise_plan" || action === "open_readiness");
  }
  if (outcome === "confirmation_required") {
    return failureStage === "verification"
      && (
        action === "retry_observation"
        || action === "retry_verification"
        || action === "revise_plan"
      );
  }
  if (outcome !== "failed") return false;
  if (failureStage === "preflight") {
    return action === "revise_plan" || action === "open_readiness";
  }
  if (failureStage === "approval") return action === "revise_plan";
  if (failureStage === "observation") {
    return action === "retry_observation"
      || action === "revise_plan"
      || action === "open_readiness";
  }
  if (failureStage === "execution") {
    return action === "revise_plan"
      || (sideEffectState !== "none" && action === "retry_verification");
  }
  return failureStage === "verification"
    && (
      action === "retry_observation"
      || action === "retry_verification"
      || action === "revise_plan"
    );
}

function isTaskControlIdentifier(value: unknown): value is string {
  return typeof value === "string"
    && value.length > 0
    && value.length <= 160
    && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(value);
}

function requireTaskApprovalDecisionInput(value: unknown): TaskApprovalDecisionInput {
  const input = readTaskControlRecord(value);
  if (!input || !hasStrictTaskControlKeys(
    input,
    taskApprovalDecisionKeys,
    [...taskApprovalDecisionKeys]
  ) || !isTaskControlIdentifier(input.executionId) || !isTaskControlIdentifier(input.planId)) {
    throw new Error("Task approval decision must be bound to a valid execution and plan.");
  }

  return {
    executionId: input.executionId,
    planId: input.planId
  };
}

function requireFinderCollisionPolicySelectionInput(
  value: unknown
): FinderCollisionPolicySelectionInput {
  const input = readTaskControlRecord(value);
  if (!input || !hasStrictTaskControlKeys(
    input,
    finderCollisionPolicySelectionKeys,
    [...finderCollisionPolicySelectionKeys]
  ) || !isTaskControlIdentifier(input.executionId) || !isTaskControlIdentifier(input.planId)) {
    throw new Error("Finder collision policy must be bound to a valid execution and plan.");
  }
  const policy = input.policy;
  if (policy !== "skip" && policy !== "rename" && policy !== "replace") {
    throw new Error("Finder collision policy must be skip, rename, or replace.");
  }
  return {
    executionId: input.executionId,
    planId: input.planId,
    policy
  };
}

function requireTaskControlRecoveryRequest(value: unknown): TaskControlRecoveryRequest {
  const request = readTaskControlRecord(value);
  if (!request || !hasStrictTaskControlKeys(
    request,
    taskControlRecoveryRequestKeys,
    [...taskControlRecoveryRequestKeys]
  )) {
    throw new Error("Task recovery request must include an exact bounded binding.");
  }
  const recoveryId = request.recoveryId;
  const action = request.action;
  const executionId = request.executionId;
  const planId = request.planId;
  const route = request.route;
  const outcome = request.outcome;
  const failureStage = request.failureStage;
  if (
    !isTaskControlIdentifier(recoveryId)
    || typeof action !== "string"
    || !taskControlRecoveryActions.has(action)
    || !isTaskControlIdentifier(executionId)
    || !isTaskControlIdentifier(planId)
    || typeof route !== "string"
    || !taskControlRoutes.has(route)
    || typeof outcome !== "string"
    || outcome === "completed"
    || !taskControlOutcomes.has(outcome)
    || !isTaskControlFailureStage(failureStage)
  ) {
    throw new Error("Task recovery request must match a known execution-bound descriptor.");
  }

  return {
    recoveryId: recoveryId as TaskControlRecoveryRequest["recoveryId"],
    action: action as TaskControlRecoveryRequest["action"],
    executionId: executionId as TaskControlRecoveryRequest["executionId"],
    planId: planId as TaskControlRecoveryRequest["planId"],
    route: route as TaskControlRecoveryRequest["route"],
    outcome: outcome as TaskControlRecoveryRequest["outcome"],
    failureStage
  };
}

function isTaskControlRecoveryPreparationResult(
  value: unknown
): value is TaskControlRecoveryPreparationResult {
  const result = readTaskControlRecord(value);
  if (!result || !hasStrictTaskControlKeys(
    result,
    taskControlRecoveryResultKeys,
    ["state", "code", "message"]
  ) || !isTaskControlText(result.message, 2_000)) {
    return false;
  }

  if (result.state === "prepared") {
    if (
      result.code !== "recovery-prepared"
      || !isTaskControlRecoveryDescriptor(result.descriptor)
    ) {
      return false;
    }
    return result.descriptor.mode === "draft_only"
      ? isTaskControlText(result.draft, 2_000)
      : result.draft === undefined;
  }

  return result.state === "rejected"
    && typeof result.code === "string"
    && result.code !== "recovery-prepared"
    && taskControlRecoveryResultCodes.has(result.code)
    && result.descriptor === undefined
    && result.draft === undefined;
}

function taskControlRecoveryRequestMatchesDescriptor(
  request: TaskControlRecoveryRequest,
  descriptor: TaskControlRecoveryDescriptor
): boolean {
  return request.recoveryId === descriptor.recoveryId
    && request.action === descriptor.action
    && request.executionId === descriptor.executionId
    && request.planId === descriptor.planId
    && request.route === descriptor.route
    && request.outcome === descriptor.outcome
    && request.failureStage === descriptor.failureStage;
}

function cloneTaskControlRecoveryPreparationResult(
  result: TaskControlRecoveryPreparationResult
): TaskControlRecoveryPreparationResult {
  return result.state === "prepared"
    ? {
        ...result,
        descriptor: { ...result.descriptor }
      }
    : { ...result };
}

function isTaskControlText(value: unknown, maxLength: number): value is string {
  return typeof value === "string"
    && value.trim().length > 0
    && value.length <= maxLength
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
}

function readTaskControlRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function hasStrictTaskControlKeys(
  value: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  required: readonly string[]
): boolean {
  const keys = Object.keys(value);
  return keys.every((key) => allowed.has(key))
    && required.every((key) => Object.hasOwn(value, key));
}

function cloneTaskControlSnapshot(snapshot: TaskControlSnapshot): TaskControlSnapshot {
  return {
    ...snapshot,
    plan: {
      ...snapshot.plan,
      risk: { ...snapshot.plan.risk }
    },
    recoveryActions: [...snapshot.recoveryActions],
    ...(snapshot.recoveryDescriptors ? {
      recoveryDescriptors: snapshot.recoveryDescriptors.map((descriptor) => ({ ...descriptor }))
    } : {}),
    ...(snapshot.approval ? { approval: cloneTaskControlApproval(snapshot.approval) } : {})
  };
}

function cloneTaskControlApproval(
  approval: NonNullable<TaskControlSnapshot["approval"]>
): NonNullable<TaskControlSnapshot["approval"]> {
  return {
    ...approval,
    ...(approval.finderPlanPreview ? {
      finderPlanPreview: {
        ...approval.finderPlanPreview,
        createFolders: [...approval.finderPlanPreview.createFolders],
        moveFiles: approval.finderPlanPreview.moveFiles.map((move) => ({ ...move })),
        ...(approval.finderPlanPreview.collisions ? {
          collisions: approval.finderPlanPreview.collisions.map((collision) => ({ ...collision }))
        } : {})
      }
    } : {})
  };
}

function cloneTaskEventTaskControl(event: TaskEvent): TaskEvent {
  return {
    ...event,
    ...(event.taskControl ? { taskControl: cloneTaskControlSnapshot(event.taskControl) } : {}),
    ...(event.finderExecutionReport ? {
      finderExecutionReport: cloneFinderExecutionReportPayload(event.finderExecutionReport)
    } : {})
  };
}

function cloneTurnReplayTaskControls(replay: TurnReplay): TurnReplay {
  return {
    ...replay,
    transcript: {
      ...replay.transcript,
      actions: replay.transcript.actions.map((action) => ({
        ...action,
        ...(action.finderExecutionReport ? {
          finderExecutionReport: cloneFinderExecutionReportPayload(action.finderExecutionReport)
        } : {})
      }))
    },
    timeline: replay.timeline.map((event) => ({
      ...event,
      ...(event.taskControl ? { taskControl: cloneTaskControlSnapshot(event.taskControl) } : {}),
      ...(event.finderExecutionReport ? {
        finderExecutionReport: cloneFinderExecutionReportPayload(event.finderExecutionReport)
      } : {})
    }))
  };
}

function cloneFinderExecutionReportPayload(report: FinderExecutionReport): FinderExecutionReport {
  return {
    ...report,
    counts: { ...report.counts },
    completedItems: report.completedItems.map((item) => ({ ...item })),
    failedItems: report.failedItems.map((item) => ({ ...item })),
    omittedItems: { ...report.omittedItems }
  };
}

function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === "string" && taskStatuses.has(value as TaskStatus);
}

function isPermissionSummary(value: unknown): value is PermissionSummary {
  if (!value || typeof value !== "object") {
    return false;
  }

  const summary = value as Partial<PermissionSummary>;
  return (
    isPermissionStatus(summary.screenRecording)
    && isPermissionStatus(summary.accessibility)
  );
}

function isPermissionDiagnostics(value: unknown): value is PermissionDiagnostics {
  if (!value || typeof value !== "object") {
    return false;
  }

  const diagnostics = value as Partial<PermissionDiagnostics>;
  return (
    isPermissionSummary(diagnostics.active)
    && isPermissionSummary(diagnostics.appProcess)
    && isPermissionSummary(diagnostics.helperProcess)
    && Array.isArray(diagnostics.mismatches)
    && diagnostics.mismatches.every(isPermissionMismatch)
    && isPermissionDiagnosticsIdentity(diagnostics.identity)
  );
}

function isPermissionMismatch(value: unknown): value is PermissionDiagnostics["mismatches"][number] {
  if (!value || typeof value !== "object") {
    return false;
  }

  const mismatch = value as Partial<PermissionDiagnostics["mismatches"][number]>;
  return (
    isPermissionDiagnosticsKey(mismatch.permission)
    && isPermissionState(mismatch.appProcess)
    && isPermissionState(mismatch.helperProcess)
  );
}

function isPermissionDiagnosticsKey(value: unknown): value is keyof PermissionSummary {
  return (
    value === "screenRecording"
    || value === "accessibility"
  );
}

function isPermissionDiagnosticsIdentity(
  value: unknown
): value is PermissionDiagnostics["identity"] {
  if (!value || typeof value !== "object") {
    return false;
  }

  const identity = value as Partial<PermissionDiagnostics["identity"]>;
  return (
    typeof identity.appPath === "string"
    && typeof identity.executablePath === "string"
    && typeof identity.helperPath === "string"
    && typeof identity.resourcesPath === "string"
    && typeof identity.isPackaged === "boolean"
  );
}

function isDesktopSessionDiagnostics(value: unknown): value is DesktopSessionDiagnostics {
  if (!value || typeof value !== "object") {
    return false;
  }

  const diagnostics = value as Partial<DesktopSessionDiagnostics>;
  return (
    isDesktopSessionDiagnosticState(diagnostics.state)
    && (diagnostics.status === null || isDesktopSessionStatus(diagnostics.status))
    && typeof diagnostics.reason === "string"
  );
}

function isDesktopSessionStatus(value: unknown): value is DesktopSessionStatus {
  if (!value || typeof value !== "object") {
    return false;
  }

  const status = value as Partial<DesktopSessionStatus>;
  return (
    typeof status.controllable === "boolean"
    && (
      status.frontmostBundleId === undefined
      || typeof status.frontmostBundleId === "string"
    )
    && (
      status.frontmostLocalizedName === undefined
      || typeof status.frontmostLocalizedName === "string"
    )
    && (
      status.frontmostProcessIdentifier === undefined
      || typeof status.frontmostProcessIdentifier === "number"
    )
  );
}

function isDesktopSessionDiagnosticState(
  value: unknown
): value is DesktopSessionDiagnosticState {
  return value === "controllable" || value === "blocked" || value === "unknown";
}

function isPermissionStatus(value: unknown): value is { state: PermissionState } {
  if (!value || typeof value !== "object") {
    return false;
  }

  const state = (value as { state?: unknown }).state;
  return isPermissionState(state);
}

function isPermissionState(value: unknown): value is PermissionState {
  return (
    value === "granted"
    || value === "denied"
    || value === "not-determined"
    || value === "unknown"
  );
}

function isPermissionSettingsTarget(value: unknown): value is PermissionSettingsTarget {
  return (
    value === "screen-recording"
    || value === "accessibility"
    || value === "automation-finder"
  );
}

function isStartupWarning(value: unknown): value is StartupWarning {
  if (!value || typeof value !== "object") {
    return false;
  }

  const warning = value as Partial<StartupWarning>;
  return (
    isStartupWarningId(warning.id)
    && typeof warning.title === "string"
    && typeof warning.message === "string"
  );
}

function isStartupWarningId(value: unknown): value is StartupWarningId {
  return value === "tmux-launch" || value === "dev-server" || value === "unbundled-electron";
}

function isRuntimeStatus(value: unknown): value is RuntimeStatus {
  if (!value || typeof value !== "object") {
    return false;
  }

  const status = value as Partial<RuntimeStatus>;
  const stopTurnHotkey = status.stopTurnHotkey;
  return (
    Boolean(stopTurnHotkey)
    && typeof stopTurnHotkey === "object"
    && typeof stopTurnHotkey.accelerator === "string"
    && typeof stopTurnHotkey.label === "string"
    && typeof stopTurnHotkey.registered === "boolean"
  );
}

function isAutomationMonitorSnapshot(value: unknown): value is AutomationMonitorSnapshot {
  if (!value || typeof value !== "object") {
    return false;
  }

  const snapshot = value as Partial<AutomationMonitorSnapshot>;
  return (
    snapshot.schemaVersion === 1
    && typeof snapshot.generatedAt === "string"
    && typeof snapshot.activeCount === "number"
    && Number.isFinite(snapshot.activeCount)
    && typeof snapshot.attentionCount === "number"
    && Number.isFinite(snapshot.attentionCount)
    && typeof snapshot.schedulerInactiveCount === "number"
    && Number.isFinite(snapshot.schedulerInactiveCount)
    && isAutomationMonitorSchedulerStatus(snapshot.scheduler)
    && Array.isArray(snapshot.monitors)
    && snapshot.monitors.every(isAutomationMonitorRuntime)
  );
}

function isAutomationMonitorSchedulerStatus(value: unknown): value is AutomationMonitorSchedulerStatus {
  if (!value || typeof value !== "object") {
    return false;
  }

  const scheduler = value as Partial<AutomationMonitorSchedulerStatus>;
  return (
    (scheduler.state === "active" || scheduler.state === "inactive")
    && scheduler.scope === "app-process"
    && scheduler.owner === "skfiy"
    && typeof scheduler.activeTimerCount === "number"
    && Number.isFinite(scheduler.activeTimerCount)
    && scheduler.mutatesSession === false
    && (
      scheduler.startedAt === undefined
      || typeof scheduler.startedAt === "string"
    )
    && (
      scheduler.reason === undefined
      || typeof scheduler.reason === "string"
    )
  );
}

function isAutomationMonitorRuntime(value: unknown): value is AutomationMonitorRuntime {
  if (!value || typeof value !== "object") {
    return false;
  }

  const monitor = value as Partial<AutomationMonitorRuntime>;
  return (
    typeof monitor.id === "string"
    && monitor.kind === "tmux-session"
    && typeof monitor.label === "string"
    && typeof monitor.enabled === "boolean"
    && typeof monitor.intervalMs === "number"
    && Number.isFinite(monitor.intervalMs)
    && typeof monitor.sessionName === "string"
    && isAutomationMonitorStatus(monitor.status)
    && typeof monitor.checkCount === "number"
    && Number.isFinite(monitor.checkCount)
    && (
      monitor.lastCheckedAt === undefined
      || typeof monitor.lastCheckedAt === "string"
    )
    && (
      monitor.nextCheckAt === undefined
      || typeof monitor.nextCheckAt === "string"
    )
    && (
      monitor.lastChangedAt === undefined
      || typeof monitor.lastChangedAt === "string"
    )
    && (
      monitor.lastSummary === undefined
      || typeof monitor.lastSummary === "string"
    )
    && (
      monitor.lastError === undefined
      || typeof monitor.lastError === "string"
    )
    && (
      monitor.lastResult === undefined
      || isAutomationMonitorLastResult(monitor.lastResult)
    )
    && (
      monitor.lastResultAt === undefined
      || typeof monitor.lastResultAt === "string"
    )
    && (
      monitor.observedSession === undefined
      || typeof monitor.observedSession === "string"
    )
    && (
      monitor.schedulerState === undefined
      || monitor.schedulerState === "active"
      || monitor.schedulerState === "inactive"
    )
    && (
      monitor.schedulerScope === undefined
      || monitor.schedulerScope === "app-process"
    )
    && (
      monitor.mutatesSession === undefined
      || monitor.mutatesSession === false
    )
  );
}

function isAutomationMonitorStatus(value: unknown): value is AutomationMonitorStatus {
  return (
    value === "observing"
    || value === "needs_attention"
    || value === "blocked"
    || value === "idle"
    || value === "disabled"
    || value === "error"
    || value === "scheduler_inactive"
  );
}

function isAutomationMonitorLastResult(value: unknown): value is AutomationMonitorLastResult {
  return (
    value === "observing"
    || value === "needs_attention"
    || value === "blocked"
    || value === "error"
  );
}

function readPetAttentionRequest(value: unknown): PetAttentionRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const keys = Object.keys(candidate);
  const kind = candidate.kind;
  const executionId = typeof candidate.executionId === "string"
    ? candidate.executionId.trim()
    : "";
  if (
    keys.length !== 2
    || !keys.includes("kind")
    || !keys.includes("executionId")
    || (
      kind !== "approval"
      && kind !== "completed"
      && kind !== "failure"
      && kind !== "long-running"
    )
    || !executionId
    || executionId.length > 160
  ) {
    return null;
  }

  return { kind, executionId };
}

const DEFAULT_PET_SKIN_ID = "skfiy-black-cat";
const PET_SKIN_STATE_NAMES = [
  "idle",
  "running-right",
  "running-left",
  "waving",
  "jumping",
  "failed",
  "waiting",
  "running",
  "review"
] as const;
const PET_SKIN_BLOCKED_REASONS = new Set<PetSkinBlockedReason>([
  "invalid-source",
  "too-large",
  "unsupported-format",
  "source-selection-failed",
  "unknown-preview",
  "stale-preview",
  "write-failed",
  "selection-unavailable"
]);
const PET_SKIN_BLOCKED_MESSAGES: Record<PetSkinBlockedReason, string> = {
  "invalid-source": "无法验证此皮肤文件，请选择有效的本地图像。",
  "too-large": "皮肤图片超过 16 MB，请选择更小的文件。",
  "unsupported-format": "不支持此图片格式，请选择 PNG、GIF、SVG 或单扫描基线 JPEG。",
  "source-selection-failed": "无法打开本地图片选择器，请重试。",
  "unknown-preview": "皮肤预览已失效，请重新选择本地图片。",
  "stale-preview": "皮肤预览已过期，请重新选择本地图片。",
  "write-failed": "无法在本机保存皮肤，请检查磁盘后重试。",
  "selection-unavailable": "此皮肤当前不可用。"
};

function readPetSkinManifest(value: unknown): PetSkinManifest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const manifest = value as Record<string, unknown>;
  const displayName = typeof manifest.displayName === "string"
    ? manifest.displayName.trim()
    : "";
  const slug = typeof manifest.slug === "string" ? manifest.slug.trim() : "";
  const asset = typeof manifest.asset === "string" ? manifest.asset.trim() : "";
  const columns = manifest.columns;
  const rows = manifest.rows;
  if (
    !displayName
    || displayName.length > 160
    || !/^[a-zA-Z0-9._-]{1,128}$/.test(slug)
    || !isSafeRendererPetSkinAsset(asset)
    || manifest.source !== "custom-user"
    || !isBoundedPositiveInteger(manifest.frameWidth, 4_096)
    || !isBoundedPositiveInteger(manifest.frameHeight, 4_096)
    || !isBoundedPositiveInteger(columns, 64)
    || !isBoundedPositiveInteger(rows, 64)
  ) {
    return null;
  }

  const rendering = readPetSkinRendering(manifest.rendering);
  if (manifest.rendering !== undefined && !rendering) return null;
  const layout = readPetSkinLayout(manifest.layout);
  if (manifest.layout !== undefined && !layout) return null;
  if (!manifest.states || typeof manifest.states !== "object" || Array.isArray(manifest.states)) {
    return null;
  }

  const states: Record<string, PetAnimationState> = {};
  for (const stateName of PET_SKIN_STATE_NAMES) {
    const state = readPetAnimationState(
      (manifest.states as Record<string, unknown>)[stateName],
      Number(columns),
      Number(rows)
    );
    if (!state) return null;
    states[stateName] = state;
  }

  return {
    displayName,
    slug,
    asset,
    frameWidth: Number(manifest.frameWidth),
    frameHeight: Number(manifest.frameHeight),
    columns: Number(columns),
    rows: Number(rows),
    source: "custom-user",
    ...(rendering ? { rendering } : {}),
    ...(layout ? { layout } : {}),
    states
  };
}

function readPetAnimationState(
  value: unknown,
  columns: number,
  rows: number
): PetAnimationState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const state = value as Record<string, unknown>;
  if (
    !Number.isInteger(state.row)
    || Number(state.row) < 0
    || Number(state.row) >= rows
    || !isBoundedPositiveInteger(state.frames, columns)
    || !isBoundedPositiveInteger(state.frameMs, 60_000)
  ) {
    return null;
  }
  return {
    row: Number(state.row),
    frames: Number(state.frames),
    frameMs: Number(state.frameMs)
  };
}

function readPetSkinRendering(value: unknown): PetSkinManifest["rendering"] | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const rendering = value as Record<string, unknown>;
  if (
    rendering.mode !== "sprite-atlas"
    && rendering.mode !== "animated-raster"
  ) return null;
  if (
    rendering.ambientMotion !== undefined
    && typeof rendering.ambientMotion !== "boolean"
  ) return null;
  if (
    rendering.failureShake !== undefined
    && typeof rendering.failureShake !== "boolean"
  ) return null;
  return {
    mode: rendering.mode,
    ...(typeof rendering.ambientMotion === "boolean"
      ? { ambientMotion: rendering.ambientMotion }
      : {}),
    ...(typeof rendering.failureShake === "boolean"
      ? { failureShake: rendering.failureShake }
      : {})
  };
}

function readPetSkinLayout(value: unknown): PetSkinManifest["layout"] | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const layout = value as Record<string, unknown>;
  if (
    !isBoundedPositiveInteger(layout.hitboxWidth, 4_096)
    || !isBoundedPositiveInteger(layout.hitboxHeight, 4_096)
    || (layout.visualScale !== undefined && !isPositiveNumber(layout.visualScale))
  ) return null;
  return {
    hitboxWidth: Number(layout.hitboxWidth),
    hitboxHeight: Number(layout.hitboxHeight),
    ...(typeof layout.visualScale === "number" ? { visualScale: layout.visualScale } : {})
  };
}

function readPetSkinState(value: unknown): PetSkinState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const state = value as Record<string, unknown>;
  const selectedSkinId = readPetSkinIdentifier(state.selectedSkinId);
  const installedSkin = state.installedSkin === null
    ? null
    : readPetSkinManifest(state.installedSkin);
  if (
    !selectedSkinId
    || (state.installedSkin !== null && !installedSkin)
    || (selectedSkinId !== DEFAULT_PET_SKIN_ID && selectedSkinId !== installedSkin?.slug)
  ) return null;
  return { selectedSkinId, installedSkin };
}

function readBeginPetSkinImportResult(value: unknown): BeginPetSkinImportResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.result === "cancelled") return { result: "cancelled" };
  if (result.result === "blocked") return readPetSkinBlockedResult(result);
  const previewId = readPetSkinIdentifier(result.previewId);
  const manifest = readPetSkinManifest(result.manifest);
  return result.result === "preview-ready" && previewId && manifest
    ? { result: "preview-ready", previewId, manifest }
    : null;
}

function readConfirmPetSkinImportResult(value: unknown): ConfirmPetSkinImportResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.result === "blocked") return readPetSkinBlockedResult(result);
  const state = readPetSkinState(result.state);
  return result.result === "imported" && state ? { result: "imported", state } : null;
}

function readCancelPetSkinImportResult(value: unknown): CancelPetSkinImportResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.result === "cancelled") return { result: "cancelled" };
  return result.result === "blocked" ? readPetSkinBlockedResult(result) : null;
}

function readSelectPetSkinResult(value: unknown): SelectPetSkinResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.result === "blocked") return readPetSkinBlockedResult(result);
  const state = readPetSkinState(result.state);
  return result.result === "selected" && state ? { result: "selected", state } : null;
}

function readResetPetSkinResult(value: unknown): ResetPetSkinResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.result === "blocked") return readPetSkinBlockedResult(result);
  const state = readPetSkinState(result.state);
  return result.result === "reset" && state ? { result: "reset", state } : null;
}

function readPetSkinBlockedResult(value: Record<string, unknown>): PetSkinBlockedResult | null {
  const reason = value.reason;
  return typeof reason === "string" && PET_SKIN_BLOCKED_REASONS.has(reason as PetSkinBlockedReason)
    ? createPetSkinBlockedResult(reason as PetSkinBlockedReason)
    : null;
}

function createPetSkinBlockedResult(reason: PetSkinBlockedReason): PetSkinBlockedResult {
  return { result: "blocked", reason, message: PET_SKIN_BLOCKED_MESSAGES[reason] };
}

function createDefaultPetSkinState(): PetSkinState {
  return { selectedSkinId: DEFAULT_PET_SKIN_ID, installedSkin: null };
}

function readPetSkinIdentifier(value: unknown): string {
  if (typeof value !== "string") return "";
  const normalized = value.trim();
  return /^[a-zA-Z0-9._-]{1,128}$/.test(normalized) ? normalized : "";
}

function isSafeRendererPetSkinAsset(value: string): boolean {
  try {
    const assetUrl = new URL(value);
    return assetUrl.protocol === "file:"
      && assetUrl.hostname === ""
      && assetUrl.username === ""
      && assetUrl.password === "";
  } catch {
    return false;
  }
}

function isBoundedPositiveInteger(value: unknown, maximum: number): boolean {
  return isPositiveInteger(value) && Number(value) <= maximum;
}

function createUnknownPermissionSummary(): PermissionSummary {
  return {
    screenRecording: { state: "unknown" },
    accessibility: { state: "unknown" }
  };
}

function createUnknownPermissionDiagnostics(): PermissionDiagnostics {
  const unknown = createUnknownPermissionSummary();

  return {
    active: unknown,
    appProcess: unknown,
    helperProcess: unknown,
    mismatches: [],
    identity: {
      appPath: "",
      executablePath: "",
      helperPath: "",
      resourcesPath: "",
      isPackaged: false
    }
  };
}

function createUnknownDesktopSessionDiagnostics(): DesktopSessionDiagnostics {
  return {
    state: "unknown",
    status: null,
    reason: "Desktop session status is unknown."
  };
}

function createDefaultAppPolicySettings(): AppPolicySettings {
  return {
    apps: [
      { name: "Ghostty", bundleId: "com.mitchellh.ghostty", policy: "allow" },
      { name: "Chrome", bundleId: "com.google.Chrome", policy: "ask" },
      { name: "Finder", bundleId: "com.apple.finder", policy: "ask" }
    ]
  };
}

function createDefaultPlannerProviderSettings(): PlannerProviderSettings {
  return {
    mode: "local-deterministic",
    externalProviderLabel: "External CUA",
    externalEndpoint: undefined,
    externalApiKeyConfigured: false
  };
}

function createDefaultAutomationMonitorSnapshot(): AutomationMonitorSnapshot {
  return {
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
  };
}

function createDefaultAssistantAgentSettingsResponse(): AssistantAgentSettingsResponse {
  const settings: AssistantAgentSettings = {
    mode: "codex",
    codexBinary: "codex",
    codexBinarySource: "default",
    claudeCodeBinary: "claude",
    claudeCodeBinarySource: "default",
    hermesBinary: "hermes",
    hermesBinarySource: "default",
    cwd: "",
    timeoutMs: 45_000
  };

  return {
    settings,
    providers: [
      {
        provider: "assistant",
        id: "codex",
        label: "Codex",
        selected: true,
        configured: true,
        executablePath: "codex",
        executableSource: "default",
        readiness: "unavailable"
      },
      {
        provider: "assistant",
        id: "claude-code",
        label: "Claude Code",
        selected: false,
        configured: true,
        executablePath: "claude",
        executableSource: "default",
        readiness: "unavailable"
      },
      {
        provider: "assistant",
        id: "hermes",
        label: "Hermes",
        selected: false,
        configured: true,
        executablePath: "hermes",
        executableSource: "default",
        readiness: "unavailable"
      }
    ]
  };
}

function createUnknownFirstRunReadinessSnapshot(): FirstRunReadinessSnapshot {
  return {
    schemaVersion: 1,
    chatReady: false,
    computerUseReady: false,
    readyWorkflows: [],
    resumeStepId: "background-agent",
    steps: [
      createUnknownFirstRunReadinessStep("background-agent", "required-for-chat"),
      createUnknownFirstRunReadinessStep("screen-recording", "computer-use"),
      createUnknownFirstRunReadinessStep("accessibility", "computer-use"),
      createUnknownFirstRunReadinessStep("finder-automation", "optional"),
      createUnknownFirstRunReadinessStep("browser-context", "optional")
    ]
  };
}

function createUnknownFirstRunReadinessStep(
  id: FirstRunReadinessStepId,
  requirement: FirstRunReadinessRequirement
): FirstRunReadinessStep {
  return {
    id,
    requirement,
    state: "unknown",
    reason: "Readiness status could not be read.",
    nextAction: "Refresh first-run readiness."
  };
}

contextBridge.exposeInMainWorld("skfiy", api);
