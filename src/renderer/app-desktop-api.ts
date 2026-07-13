import type { DesktopApi } from "./app-types";
import { DEFAULT_PET_SKIN_ID } from "./pet-atlas";
import { createFirstRunReadinessSnapshot } from "../shared/first-run-readiness";
import { createEmptyConversationHistorySnapshot } from "./app-conversation-state";
import type { BrowserContextSourceSnapshot } from "../shared/browser-context-source";
import {
  UNKNOWN_DESKTOP_SESSION_DIAGNOSTICS,
  UNKNOWN_PERMISSIONS
} from "./app-permission-state";
import {
  DEFAULT_APP_POLICY_SETTINGS,
  DEFAULT_ASSISTANT_AGENT_SETTINGS_RESPONSE,
  DEFAULT_PLANNER_PROVIDER_SETTINGS,
  reduceAppPolicySettings,
  reduceAssistantAgentSettingsResponse,
  reducePlannerProviderSettings
} from "./app-settings-state";

declare global {
  interface Window {
    skfiy?: DesktopApi;
  }
}

const DEFAULT_AUTOMATION_MONITOR_SNAPSHOT = {
  schemaVersion: 1 as const,
  generatedAt: new Date(0).toISOString(),
  activeCount: 0,
  attentionCount: 0,
  schedulerInactiveCount: 0,
  scheduler: {
    state: "inactive" as const,
    scope: "app-process" as const,
    owner: "skfiy" as const,
    activeTimerCount: 0,
    mutatesSession: false as const,
    reason: "Open skfiy to resume interval checks."
  },
  monitors: []
};

function createDisconnectedBrowserContextSource(): BrowserContextSourceSnapshot {
  return {
    state: "disconnected",
    tabs: [],
    freshness: { state: "unknown" }
  };
}

export const fallbackDesktopApi: DesktopApi = {
  runCommand: async () => undefined,
  approveTask: async () => undefined,
  denyTask: async () => undefined,
  selectFinderCollisionPolicy: async () => undefined,
  prepareTaskRecovery: async () => ({
    state: "rejected",
    code: "recovery-unknown",
    message: "Task recovery is unavailable in this renderer environment."
  }),
  dispatchTaskRecovery: async () => ({
    state: "rejected",
    code: "recovery-dispatch-unavailable",
    message: "Task recovery dispatch is unavailable in this renderer environment."
  }),
  takeScreenshot: async () => undefined,
  stopTask: async () => undefined,
  getPermissions: async () => UNKNOWN_PERMISSIONS,
  getPermissionDiagnostics: async () => ({
    active: UNKNOWN_PERMISSIONS,
    appProcess: UNKNOWN_PERMISSIONS,
    helperProcess: UNKNOWN_PERMISSIONS,
    mismatches: [],
    identity: {
      appPath: "",
      executablePath: "",
      helperPath: "",
      resourcesPath: "",
      isPackaged: false
    }
  }),
  getDesktopSessionDiagnostics: async () => UNKNOWN_DESKTOP_SESSION_DIAGNOSTICS,
  openPermissionSettings: async () => undefined,
  getStartupWarnings: async () => [],
  getAppPolicySettings: async () => DEFAULT_APP_POLICY_SETTINGS,
  setAppPolicy: async (update) => reduceAppPolicySettings(DEFAULT_APP_POLICY_SETTINGS, update),
  getAssistantAgentSettings: async () => DEFAULT_ASSISTANT_AGENT_SETTINGS_RESPONSE,
  setAssistantAgentSettings: async (update) =>
    reduceAssistantAgentSettingsResponse(DEFAULT_ASSISTANT_AGENT_SETTINGS_RESPONSE, update),
  getBrowserContextSource: async () => createDisconnectedBrowserContextSource(),
  refreshBrowserContextSource: async () => createDisconnectedBrowserContextSource(),
  selectBrowserContextTab: async () => createDisconnectedBrowserContextSource(),
  pauseBrowserContextSource: async () => createDisconnectedBrowserContextSource(),
  resumeBrowserContextSource: async () => createDisconnectedBrowserContextSource(),
  clearBrowserContextSource: async () => createDisconnectedBrowserContextSource(),
  disconnectBrowserContextSource: async () => createDisconnectedBrowserContextSource(),
  getFirstRunReadiness: async () => createFirstRunReadinessSnapshot({}),
  testBackgroundAgent: async () => createFirstRunReadinessSnapshot({}),
  testFinderAutomation: async () => createFirstRunReadinessSnapshot({}),
  getPlannerProviderSettings: async () => DEFAULT_PLANNER_PROVIDER_SETTINGS,
  setPlannerProviderSettings: async (update) =>
    reducePlannerProviderSettings(DEFAULT_PLANNER_PROVIDER_SETTINGS, update),
  getConversationHistory: async () => createEmptyConversationHistorySnapshot(),
  startConversationSession: async () => createEmptyConversationHistorySnapshot(),
  switchConversationSession: async () => createEmptyConversationHistorySnapshot(),
  renameConversationSession: async () => createEmptyConversationHistorySnapshot(),
  archiveConversationSession: async () => createEmptyConversationHistorySnapshot(),
  deleteConversationSession: async () => createEmptyConversationHistorySnapshot(),
  restoreConversationSession: async () => createEmptyConversationHistorySnapshot(),
  retryConversationTurn: async () => ({
    status: "storage-error",
    message: "Conversation history is unavailable.",
    snapshot: createEmptyConversationHistorySnapshot()
  }),
  getTaskControl: async () => null,
  getTurnReplay: async () => null,
  getAutomationMonitors: async () => DEFAULT_AUTOMATION_MONITOR_SNAPSHOT,
  upsertTmuxMonitor: async () => DEFAULT_AUTOMATION_MONITOR_SNAPSHOT,
  duplicateAutomationMonitor: async () => DEFAULT_AUTOMATION_MONITOR_SNAPSHOT,
  runAutomationMonitorNow: async () => DEFAULT_AUTOMATION_MONITOR_SNAPSHOT,
  stopAutomationMonitorRun: async () => DEFAULT_AUTOMATION_MONITOR_SNAPSHOT,
  setAutomationMonitorEnabled: async () => DEFAULT_AUTOMATION_MONITOR_SNAPSHOT,
  deleteAutomationMonitor: async () => DEFAULT_AUTOMATION_MONITOR_SNAPSHOT,
  getRuntimeStatus: async () => ({
    stopTurnHotkey: {
      accelerator: "",
      label: "",
      registered: false
    }
  }),
  notifyPetAttention: async () => undefined,
  getPetSkin: async () => null,
  getPetSkinState: async () => ({
    selectedSkinId: DEFAULT_PET_SKIN_ID,
    installedSkin: null
  }),
  beginPetSkinImport: async () => ({ result: "cancelled" }),
  confirmPetSkinImport: async () => ({
    result: "blocked",
    reason: "unknown-preview",
    message: "皮肤预览已失效，请重新选择本地图片。"
  }),
  cancelPetSkinImport: async () => ({ result: "cancelled" }),
  selectPetSkin: async () => ({
    result: "blocked",
    reason: "selection-unavailable",
    message: "此皮肤当前不可用。"
  }),
  resetPetSkin: async () => ({
    result: "reset",
    state: {
      selectedSkinId: DEFAULT_PET_SKIN_ID,
      installedSkin: null
    }
  }),
  getWindowBounds: async () => null,
  moveWindowBy: () => undefined,
  setWindowMode: async () => null,
  onPetWindowLayoutInvalidated: () => () => undefined,
  onStopTurnHotkey: () => () => undefined,
  onTaskEvent: () => () => undefined,
  onConversationHistoryChanged: () => () => undefined,
  onBrowserContextSourceChanged: () => () => undefined
};

export function getDesktopApi(): DesktopApi {
  return window.skfiy ?? fallbackDesktopApi;
}
