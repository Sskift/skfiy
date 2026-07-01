import type {
  DashboardAssistantProviderStatus,
  DashboardProviderSummary,
  DashboardSnapshot
} from "./contracts";
import {
  readNumber,
  readRecord,
  readString
} from "./dashboard-model-utils";
import { readChromeControlState } from "./chrome-control-model";

export { readChromeControlState };
export type {
  DashboardBrowserContextAccessStep,
  DashboardBrowserContextSummary,
  DashboardChromeControlState,
  DashboardChromeHostPolicySummary
} from "./chrome-control-model";

export type Tone = "success" | "warning" | "danger" | "neutral";

export interface DashboardStatusItem {
  label: string;
  value: string;
  tone: Tone;
}

export interface DashboardOperatorScanSummary {
  title: string;
  value: string;
  detail: string;
  tone: Tone;
}

export type DashboardChatReadinessSummary = DashboardOperatorScanSummary;

export interface DashboardUserAttentionSummary extends DashboardOperatorScanSummary {
  source: string;
}

export interface DashboardComputerUseReadiness {
  desktop: {
    value: string;
    detail: string;
    tone: Tone;
  };
  permissions: DashboardStatusItem[];
  accessSteps: DashboardComputerUseAccessStep[];
}

export interface DashboardRecentActivity {
  latestMessage: string;
  turnState: string;
  replayState: string;
  command?: string;
  targetApp?: string;
  actionCount?: number;
  screenshotCount?: number;
  verificationCount?: number;
}

export interface DashboardComputerUseAccessStep {
  id: string;
  label: string;
  detail: string;
  tone: Tone;
}

export function readComputerUseReadiness(snapshot: DashboardSnapshot): DashboardComputerUseReadiness {
  const desktopSession = readRecord(snapshot.runtimeHealth.desktopSession);
  const desktopState = readString(desktopSession?.state) ?? "unknown";
  const frontmost = readString(desktopSession?.frontmostLocalizedName)
    ?? readString(desktopSession?.frontmostBundleId)
    ?? "No frontmost app reported";

  return {
    desktop: {
      value: desktopState,
      detail: frontmost,
      tone: desktopState === "controllable"
        ? "success"
        : desktopState === "blocked"
          ? "danger"
          : "warning"
    },
    permissions: [
      createPermissionStatus("Screen Recording", snapshot.permissions.screenRecording),
      createPermissionStatus("Accessibility", snapshot.permissions.accessibility),
      createPermissionStatus("Finder Automation", snapshot.permissions.finderAutomation)
    ],
    accessSteps: readComputerUseAccessSteps(snapshot)
  };
}

function readComputerUseAccessSteps(snapshot: DashboardSnapshot): DashboardComputerUseAccessStep[] {
  if (readString(snapshot.permissions.finderAutomation) === "granted") {
    return [];
  }

  return [
    {
      id: "open-automation-settings",
      label: "Open Automation settings",
      detail: "System Settings > Privacy & Security > Automation",
      tone: "warning"
    },
    {
      id: "allow-skfiy-finder",
      label: "Allow skfiy to control Finder",
      detail: "Enable Finder under skfiy, then keep Finder available.",
      tone: "warning"
    },
  ];
}

export function readProviderSummaries(snapshot: DashboardSnapshot): DashboardProviderSummary[] {
  return [
    snapshot.providers?.assistant ?? {
      provider: "assistant",
      mode: "codex",
      label: "Codex",
      health: "unknown",
      detail: "Provider settings are not present in this snapshot."
    },
    snapshot.providers?.planner ?? {
      provider: "planner",
      mode: "local-deterministic",
      label: "Local deterministic",
      health: "unknown",
      detail: "Provider settings are not present in this snapshot."
    }
  ];
}

export function readChatReadinessSummary(snapshot: DashboardSnapshot): DashboardChatReadinessSummary {
  const providers = readProviderSummaries(snapshot);
  const assistant = providers.find((provider) => provider.provider === "assistant") ?? providers[0];
  const selectedProvider = assistant?.providers?.find((provider) => provider.selected) ?? assistant?.providers?.[0];
  const readiness = readAssistantReadinessState(assistant, selectedProvider);
  const tone = readAssistantReadinessTone(readiness, assistant?.health);
  const detail = assistant?.readinessDetail
    ?? selectedProvider?.readinessDetail
    ?? assistant?.detail
    ?? "Background Agent readiness has not reported detail.";

  return {
    title: "Chat readiness",
    value: assistant?.label ?? selectedProvider?.label ?? "unknown",
    detail,
    tone
  };
}

export function readUserAttentionSummary(snapshot: DashboardSnapshot): DashboardUserAttentionSummary {
  const pendingApproval = readPendingApprovalSummary(snapshot);
  if (pendingApproval) {
    return pendingApproval;
  }

  const runtimeSnapshotAlert = snapshot.alerts.find((alert) => {
    const code = readString(alert.code) ?? "";
    return code === "runtime-snapshot-invalid" || code.startsWith("runtime-snapshot-invalid");
  });
  if (runtimeSnapshotAlert) {
    const code = readString(runtimeSnapshotAlert.code) ?? "runtime-snapshot-invalid";
    const tone = readAlertTone(runtimeSnapshotAlert);
    return {
      title: "Waiting on you",
      value: code,
      detail: readString(runtimeSnapshotAlert.message) ?? "Runtime snapshot could not be trusted.",
      tone,
      source: "Runtime snapshot"
    };
  }

  const chromeControl = readChromeControlState(snapshot);
  if (chromeControl.browserContext.tone !== "success" && chromeControl.browserContext.nextAction) {
    return {
      title: "Waiting on you",
      value: "Prepare Browser Context",
      detail: chromeControl.browserContext.nextAction,
      tone: chromeControl.browserContext.tone,
      source: "Browser Context"
    };
  }

  if (chromeControl.tone !== "success" && chromeControl.nextAction) {
    return {
      title: "Waiting on you",
      value: "Prepare browser control",
      detail: chromeControl.nextAction,
      tone: chromeControl.tone,
      source: "Browser"
    };
  }

  const visibleAlert = snapshot.alerts.find((alert) => readString(alert.severity) === "error")
    ?? snapshot.alerts.find((alert) => readString(alert.severity) === "warning")
    ?? snapshot.alerts[0];
  if (visibleAlert) {
    const alertDetail = readString(visibleAlert.nextAction)
      ?? readString(visibleAlert.message)
      ?? "Review dashboard alert.";

    return {
      title: "Waiting on you",
      value: readString(visibleAlert.code) ?? "Dashboard alert",
      detail: alertDetail,
      tone: readAlertTone(visibleAlert),
      source: "Dashboard alert"
    };
  }

  return {
    title: "Waiting on you",
    value: "No action needed",
    detail: readLatestMessage(snapshot),
    tone: "success",
    source: "Ready"
  };
}

function readAssistantReadinessState(
  assistant: DashboardProviderSummary | undefined,
  selectedProvider: DashboardAssistantProviderStatus | undefined
): string {
  return readString(assistant?.readiness)
    ?? readString(selectedProvider?.readiness)
    ?? readString(assistant?.health)
    ?? "unknown";
}

function readAssistantReadinessTone(readiness: string, health: string | undefined): Tone {
  if (readiness === "chat-ready") {
    return "success";
  }
  if (readiness === "auth-or-permission-blocked" || readiness === "version-check-failed" || readiness === "unavailable") {
    return "danger";
  }
  if (["version-ok", "binary-found", "binary-configured", "unconfigured", "unknown"].includes(readiness)) {
    return "warning";
  }

  return readHealthTone(health ?? readiness);
}

function readHealthTone(health: string): Tone {
  if (health === "available" || health === "ready") {
    return "success";
  }
  if (health === "unavailable" || health === "failed") {
    return "danger";
  }

  return "warning";
}

export function readLatestMessage(snapshot: DashboardSnapshot): string {
  return readString(snapshot.currentTurn.latestMessage)
    ?? readString(snapshot.replay.latestMessage)
    ?? "Ready for an agent or Computer Use turn.";
}

export function readRecentActivity(snapshot: DashboardSnapshot): DashboardRecentActivity {
  return {
    latestMessage: readLatestMessage(snapshot),
    turnState: readString(snapshot.currentTurn.state) ?? "idle",
    replayState: readString(snapshot.replay.state) ?? "empty",
    command: readString(snapshot.currentTurn.command),
    targetApp: readString(snapshot.currentTurn.targetApp),
    actionCount: readNumber(snapshot.replay.actionCount),
    screenshotCount: readNumber(snapshot.replay.screenshotCount),
    verificationCount: readNumber(snapshot.replay.verificationCount)
  };
}

function readPendingApprovalSummary(snapshot: DashboardSnapshot): DashboardUserAttentionSummary | undefined {
  const currentTurnState = readString(snapshot.currentTurn.state) ?? "";
  const approvalState = readString(snapshot.currentTurn.approvalState) ?? "";
  if (
    currentTurnState.includes("approval")
    || approvalState === "pending"
    || snapshot.currentTurn.approvalRequired === true
  ) {
    return {
      title: "Waiting on you",
      value: "Review pending approval",
      detail: readString(snapshot.currentTurn.command)
        ?? readLatestMessage(snapshot),
      tone: "warning",
      source: "Current turn"
    };
  }

  return undefined;
}

function createPermissionStatus(label: string, value: unknown): DashboardStatusItem {
  const state = readString(value) ?? "unknown";

  return {
    label,
    value: state.replaceAll("-", " "),
    tone: state === "granted" ? "success" : state === "denied" ? "danger" : "warning"
  };
}

function readAlertTone(alert: Record<string, unknown>): Tone {
  const severity = readString(alert.severity);
  if (severity === "error") {
    return "danger";
  }
  if (severity === "warning") {
    return "warning";
  }

  return "neutral";
}
