import type {
  DashboardProviderSettingsAssistant,
  DashboardSnapshot
} from "./contracts";
import {
  readRecord,
  readNonEmptyStringValue as readString
} from "../shared/record-utils";
import { readChromeControlState } from "./chrome-control-model";

export type Tone = "success" | "warning" | "danger" | "neutral";

interface DashboardStatusItem {
  label: string;
  value: string;
  tone: Tone;
}

interface DashboardOperatorScanSummary {
  title: string;
  value: string;
  detail: string;
  tone: Tone;
}

export type DashboardChatReadinessSummary = DashboardOperatorScanSummary;
export type DashboardUserAttentionSummary = DashboardOperatorScanSummary;

interface DashboardComputerUseReadiness {
  desktop: {
    value: string;
    detail: string;
    tone: Tone;
  };
  permissions: DashboardStatusItem[];
  accessSteps: DashboardComputerUseAccessStep[];
}

interface DashboardComputerUseAccessStep {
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
    accessSteps: readString(snapshot.permissions.finderAutomation) === "granted"
      ? []
      : [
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
        }
      ]
  };
}

export function readChatReadinessSummary({
  assistant,
  error,
  isLoading
}: {
  assistant?: DashboardProviderSettingsAssistant;
  error?: string | null;
  isLoading?: boolean;
} = {}): DashboardChatReadinessSummary {
  if (!assistant) {
    return {
      title: "Chat readiness",
      value: isLoading ? "loading" : error ? "provider error" : "unknown",
      detail: error ?? (
        isLoading
          ? "Background Agent readiness is loading."
          : "Background Agent readiness has not been collected."
      ),
      tone: error ? "danger" : "warning"
    };
  }

  const selectedProvider = assistant?.providers?.find((provider) => provider.selected) ?? assistant?.providers?.[0];
  const readiness = readString(assistant.readiness)
    ?? readString(selectedProvider?.readiness)
    ?? readString(assistant.health)
    ?? "unknown";
  const healthToneSource = assistant.health ?? readiness;
  const tone: Tone = readiness === "chat-ready"
    ? "success"
    : readiness === "auth-or-permission-blocked" || readiness === "version-check-failed" || readiness === "unavailable"
      ? "danger"
      : ["version-ok", "binary-found", "binary-configured", "unconfigured", "unknown"].includes(readiness)
        ? "warning"
        : healthToneSource === "available" || healthToneSource === "ready"
          ? "success"
          : healthToneSource === "unavailable" || healthToneSource === "failed"
            ? "danger"
            : "warning";
  const detail = assistant?.detail
    ?? selectedProvider?.readinessDetail
    ?? "Background Agent readiness has not reported detail.";

  return {
    title: "Chat readiness",
    value: assistant?.label ?? selectedProvider?.label ?? "unknown",
    detail,
    tone
  };
}

export function readUserAttentionSummary(snapshot: DashboardSnapshot): DashboardUserAttentionSummary {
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
        ?? readCurrentTurnMessage(snapshot),
      tone: "warning"
    };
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
      tone
    };
  }

  const chromeControl = readChromeControlState(snapshot);
  if (chromeControl.browserContext.tone !== "success" && chromeControl.browserContext.nextAction) {
    return {
      title: "Waiting on you",
      value: "Prepare Browser Context",
      detail: chromeControl.browserContext.nextAction,
      tone: chromeControl.browserContext.tone
    };
  }

  if (chromeControl.tone !== "success" && chromeControl.nextAction) {
    return {
      title: "Waiting on you",
      value: "Prepare browser control",
      detail: chromeControl.nextAction,
      tone: chromeControl.tone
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
      tone: readAlertTone(visibleAlert)
    };
  }

  return {
    title: "Waiting on you",
    value: "No action needed",
    detail: readCurrentTurnMessage(snapshot),
    tone: "success"
  };
}

function readCurrentTurnMessage(snapshot: DashboardSnapshot): string {
  return readString(snapshot.currentTurn.latestMessage)
    ?? "Ready for an agent or Computer Use turn.";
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
