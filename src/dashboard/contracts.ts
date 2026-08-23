import type { FirstRunReadinessSnapshot } from "../shared/first-run-readiness.js";

export interface DashboardDescriptor {
  schemaVersion: number;
  bind: {
    host: string;
    port: number;
  };
  url: string;
  auth: Record<string, unknown>;
  updates: Record<string, unknown>;
  eventStore?: Record<string, unknown>;
  runtime?: {
    buildIdentity?: Record<string, unknown>;
  };
  panels: Array<Record<string, unknown>>;
}

export interface DashboardProviderSummary {
  provider?: "assistant" | "planner" | string;
  mode: string;
  label: string;
  health: "available" | "unavailable" | "unknown" | string;
  detail?: string;
  binaryPath?: string;
  endpoint?: string;
  endpointConfigured?: boolean;
  externalProviderLabel?: string;
  externalEndpoint?: string;
  externalApiKeyConfigured?: boolean;
  timeoutMs?: number;
  selectedProvider?: string;
  configured?: boolean;
  readiness?: string;
  readinessDetail?: string;
  lastHealthAt?: string;
  lastError?: string;
  providers?: DashboardAssistantProviderStatus[];
}

export interface DashboardAssistantProviderStatus {
  provider?: "assistant" | string;
  id: "codex" | "claude-code" | "hermes" | string;
  label: string;
  selected: boolean;
  configured: boolean;
  readiness:
    | "chat-ready"
    | "version-ok"
    | "binary-found"
    | "binary-configured"
    | "auth-or-permission-blocked"
    | "unconfigured"
    | "unavailable"
    | "unknown"
    | string;
  binaryPath?: string;
  binarySource: "default" | "env" | string;
  resolvedBinaryPath?: string;
  readinessDetail?: string;
  lastError?: string;
}

export type DashboardBrowserContextState =
  | "ready"
  | "partial"
  | "blocked"
  | "blocked_by_chrome_host_permission"
  | "blocked_by_host_policy"
  | "active_tab_unavailable"
  | "content_script_not_loaded"
  | "not_loaded"
  | "sensitive-paused"
  | "not-probed"
  | "missing"
  | "stale"
  | "unavailable"
  | string;

export interface DashboardBrowserContextStatus {
  schemaVersion?: number;
  state: DashboardBrowserContextState;
  source?: string;
  url?: string;
  title?: string;
  observedAt?: string;
  reason?: string;
  nextAction?: string;
}

export interface DashboardSnapshot {
  schemaVersion: number;
  generatedAt: string;
  descriptor: DashboardDescriptor;
  runtimeHealth: Record<string, unknown>;
  operatorReadiness: Record<string, unknown>;
  firstRunReadiness?: FirstRunReadinessSnapshot;
  permissions: Record<string, unknown>;
  currentTurn: Record<string, unknown>;
  routeOutcome?: Record<string, unknown>;
  replay: Record<string, unknown>;
  smokeEvidence: {
    artifacts: Array<Record<string, unknown>>;
  };
  dogfoodRelease: Record<string, unknown>;
  longHorizon: Record<string, unknown>;
  automation?: Record<string, unknown>;
  alerts: Array<Record<string, unknown>>;
  personalMemory?: DashboardPersonalMemorySummary;
  providers?: {
    assistant?: DashboardProviderSummary;
    planner?: DashboardProviderSummary;
  };
}

export interface DashboardOperatorEvidencePayload {
  schemaVersion?: number;
  generatedAt?: string;
  descriptor?: Record<string, unknown>;
  snapshot?: Record<string, unknown>;
  status?: Record<string, unknown>;
  outputPolicy?: {
    tokenFree?: boolean;
    source?: string;
  };
}

export interface DashboardPersonalMemorySummary {
  userEntryCount: number;
  agentEntryCount: number;
  sessionCount: number;
  latestUpdatedAt?: string;
  usage?: DashboardPersonalMemoryUsage;
  recentUserEntries: string[];
  recentAgentEntries: string[];
  durableEntries?: DashboardDurablePersonalMemoryEntry[];
  learning?: {
    postTurnLearningEnabled: boolean;
    source: "default" | "local-settings" | string;
    updatedAt?: string;
  };
  pendingWriteCount?: number;
  pendingWrites?: DashboardPendingPersonalMemoryWrite[];
  mutedPersonalSkillIds?: string[];
  personalSkills?: DashboardPersonalSkillCard[];
  workingProfile?: DashboardWorkingProfile;
  memoryJournal?: DashboardPersonalMemoryJournalEntry[];
  latestSession?: DashboardPersonalMemorySessionSummary;
  recentSessions?: DashboardPersonalMemorySessionSummary[];
}

export interface DashboardDurablePersonalMemoryEntry {
  id: string;
  target: DashboardPersonalMemoryTarget;
  content: string;
  provenance?: {
    learnedAt: string;
    source: string;
    turnId: string;
    providerLabel: string;
  };
}

export interface DashboardWorkingProfile {
  label: "Working profile" | string;
  source: "derived-local-memory" | string;
  portability: "plain-text" | string;
  summary: string;
  habits: string[];
  evidence: string[];
  memoryEntryCount: number;
  sessionCount: number;
  skillCount: number;
}

export interface DashboardPendingPersonalMemoryWrite {
  id: string;
  createdAt: string;
  source: string;
  action: "add" | "replace" | "remove" | string;
  target: DashboardPersonalMemoryTarget;
  content: string;
  previousContent?: string;
  provenance?: {
    learnedAt: string;
    source: string;
    turnId: string;
    providerLabel: string;
    reason: string;
  };
}

export interface DashboardPersonalMemoryJournalEntry {
  id: string;
  createdAt: string;
  source: string;
  stage: "durable" | "pending" | string;
  turnId: string;
  providerLabel: string;
  reason?: string;
  userInput?: string;
  action: "add" | "replace" | "remove" | string;
  target: DashboardPersonalMemoryTarget;
  content: string;
  previousContent?: string;
}

export interface DashboardPersonalSkillCard {
  id: string;
  kind: "communication" | "dashboard" | "workflow" | string;
  label: string;
  description: string;
  promptHint: string;
  evidenceCount: number;
  evidence: string[];
}

export interface DashboardPersonalMemoryUsage {
  user: DashboardPersonalMemoryUsageBucket;
  agent: DashboardPersonalMemoryUsageBucket;
}

export interface DashboardPersonalMemoryUsageBucket {
  usedChars: number;
  limitChars: number;
  percent: number;
}

export interface DashboardPersonalMemorySessionSummary {
  turnId?: string;
  createdAt: string;
  userInput: string;
  providerLabel: string;
  recallBasis?: string;
  browserTitle?: string;
  browserUrl?: string;
}

export type DashboardPersonalMemoryTarget = "user" | "agent";

export interface DashboardPersonalMemoryActionRequest {
  action: "add" | "edit" | "forget" | "approve-pending" | "reject-pending" | "set-learning" | "reset-durable";
  target?: DashboardPersonalMemoryTarget;
  content?: string;
  previousContent?: string;
  memoryId?: string;
  pendingId?: string;
  enabled?: boolean;
  confirmed?: boolean;
}

export interface DashboardPersonalMemoryActionResponse {
  schemaVersion?: number;
  command?: string;
  generatedAt?: string;
  source?: string;
  plannedMutation?: boolean;
  executesSystemMutation?: boolean;
  result?: "added" | "edited" | "forgotten" | "approved" | "rejected" | "unchanged" | "not-found" | "learning-enabled" | "learning-disabled" | "reset" | "error" | string;
  applied?: number;
  ignored?: number;
  blocked?: number;
  pendingWriteCount?: number;
  clearedPending?: number;
  learning?: {
    postTurnLearningEnabled: boolean;
    source?: string;
    updatedAt?: string;
  };
  personalMemory?: {
    userEntryCount: number;
    agentEntryCount: number;
    usage?: DashboardPersonalMemoryUsage;
    latestUpdatedAt?: string;
  };
  error?: {
    code?: string;
    message?: string;
  };
}

export interface DashboardPersonalSkillActionRequest {
  action: "mute" | "unmute";
  skillId: string;
}

export interface DashboardPersonalSkillActionResponse {
  schemaVersion?: number;
  command?: string;
  generatedAt?: string;
  source?: string;
  plannedMutation?: boolean;
  executesSystemMutation?: boolean;
  result?: "muted" | "unmuted" | "unchanged" | "error" | string;
  personalSkills?: {
    disabledSkillIds: string[];
    mutedSkillCount: number;
    updatedAt?: string;
  };
  error?: {
    code?: string;
    message?: string;
  };
}

export type DashboardAutomationMonitorActionRequest =
  | {
    action: "run-now";
    monitorId: string;
  }
  | {
    action: "stop";
    monitorId: string;
  }
  | {
    action: "set-enabled";
    monitorId: string;
    enabled: boolean;
  }
  | {
    action: "duplicate";
    monitorId: string;
  }
  | {
    action: "delete";
    monitorId: string;
  }
  | {
    action: "upsert-tmux";
    monitorId?: string;
    sessionName: string;
    label?: string;
    intervalMs?: number;
    timeoutMs?: number;
    maxAttempts?: number;
    retryBackoffMs?: number;
    localStateTrigger?: "app-resume" | null;
    enabled?: boolean;
  };

export interface DashboardAutomationMonitorActionResponse {
  schemaVersion?: number;
  command?: string;
  generatedAt?: string;
  source?: string;
  plannedMutation?: boolean;
  executesSystemMutation?: boolean;
  mutatesSession?: false;
  result?: "configured" | "checked" | "stopped" | "duplicated" | "paused" | "resumed" | "deleted" | "blocked" | "error" | string;
  monitorId?: string;
  automation?: Record<string, unknown>;
  error?: {
    code?: string;
    message?: string;
  };
}

export type DashboardEvidenceSummaryState =
  | "ready"
  | "needs-evidence"
  | "blocked"
  | "unknown"
  | string;

export interface DashboardEvidenceSummary {
  schemaVersion: number;
  generatedAt: string;
  dashboard: {
    url: string;
    endpoint: "/api/evidence-summary" | string;
  };
  status: {
    state: DashboardEvidenceSummaryState;
    laneCount: number;
    readyLaneCount: number;
    blockedLaneCount: number;
    attentionLaneCount: number;
  };
  lanes: Array<{
    id: string;
    title: string;
    state: DashboardEvidenceSummaryState;
    summary: string;
    checks: DashboardEvidenceSummaryCheck[];
    nextActions: string[];
    commands?: DashboardEvidenceSummaryCommand[];
    setupGuide?: DashboardEvidenceSummarySetupGuide;
  }>;
  outputPolicy?: {
    tokenFree?: boolean;
    source?: string;
  };
}

export interface DashboardEvidenceSummaryCheck {
  id: string;
  label: string;
  state: DashboardEvidenceSummaryState;
  value?: string | number | boolean;
  ageSeconds?: number;
  stale?: boolean;
}

export interface DashboardEvidenceSummaryCommand {
  id: string;
  label: string;
  command: string;
  mutates?: boolean;
}

export interface DashboardEvidenceSummarySetupGuide {
  source: "runtime" | "native-host" | "smoke-artifact" | "derived" | string;
  nativeHostState: string;
  liveConnectionState: string;
  nextActions: string[];
  commands: DashboardEvidenceSummaryCommand[];
}
export type DashboardKnowledgeGraphNodeKind =
  | "memory"
  | "session"
  | "provider"
  | "browser"
  | "computer-use"
  | "skill"
  | "turn"
  | "alert";

export interface DashboardKnowledgeGraphNode {
  id: string;
  label: string;
  kind: DashboardKnowledgeGraphNodeKind;
  tone: "success" | "warning" | "danger" | "neutral";
  detail?: string;
}

export interface DashboardKnowledgeGraphEdge {
  from: string;
  to: string;
  label: string;
}

export interface DashboardKnowledgeGraph {
  nodes: DashboardKnowledgeGraphNode[];
  edges: DashboardKnowledgeGraphEdge[];
}

export interface DashboardChromeControlActionRequest {
  action: "open-popup" | "observe" | "screenshot" | "click" | "fill" | "submit" | "scroll";
  extensionId: string;
  chromeAppName?: string;
  targetTabId: number;
  selector?: string;
  text?: string;
  dy?: number;
}

export type DashboardChromeHostPolicyAction =
  | "always-allow"
  | "allow-current-turn"
  | "block"
  | "ask"
  | "reset";

export interface DashboardChromeHostPolicyActionRequest {
  action: DashboardChromeHostPolicyAction;
  host?: string;
}

export interface DashboardChromeHostPolicyResponse {
  schemaVersion?: number;
  command?: string;
  generatedAt?: string;
  source?: string;
  plannedMutation?: boolean;
  executesSystemMutation?: boolean;
  result?: string;
  action?: DashboardChromeHostPolicyAction;
  host?: string;
  hostPolicy?: Record<string, unknown>;
  error?: {
    code?: string;
    message?: string;
  };
}

export type DashboardPlannerProviderMode =
  | "codex-vision"
  | "local-deterministic"
  | "external-cua"
  | "disabled";

export type DashboardAssistantAgentMode =
  | "codex"
  | "claude-code"
  | "hermes";

export interface DashboardProviderSettingsPlanner {
  provider?: "planner" | string;
  mode: DashboardPlannerProviderMode;
  label: string;
  health: "available" | "unavailable" | "unknown" | string;
  endpoint?: string;
  externalProviderLabel: string;
  externalEndpoint?: string;
  externalApiKeyConfigured: boolean;
}

export interface DashboardProviderSettingsAssistant extends DashboardProviderSummary {
  provider?: "assistant" | string;
  selectedProvider: DashboardAssistantAgentMode | string;
  configured: boolean;
  readiness: string;
  timeoutMs: number;
  lastHealthAt: string;
  providers: DashboardAssistantProviderStatus[];
}

export interface DashboardProviderSettingsResponse {
  schemaVersion: number;
  command: string;
  generatedAt: string;
  source: string;
  plannedMutation: boolean;
  executesSystemMutation: boolean;
  result: string;
  providers: {
    assistant?: DashboardProviderSettingsAssistant;
    planner: DashboardProviderSettingsPlanner;
  };
}

export interface DashboardPlannerProviderSettingsUpdate {
  mode?: DashboardPlannerProviderMode;
  externalProviderLabel?: string;
  externalEndpoint?: string;
  externalApiKey?: string;
}

export interface DashboardAssistantAgentSettingsUpdate {
  mode?: DashboardAssistantAgentMode;
}
