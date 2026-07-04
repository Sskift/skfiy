import { readRecord } from "./record-utils.js";
import {
  isDashboardPageControlPolicyBlocked,
  isDashboardPageControlUncontrollable,
  readDashboardPageControlStatus
} from "./dashboard-browser-context-status.js";

type DashboardAlert = Record<string, unknown>;

export function createDashboardAlerts({
  permissions,
  runtimeHealth
}: {
  permissions: Record<string, unknown>;
  runtimeHealth: Record<string, unknown>;
}): DashboardAlert[] {
  const alerts: DashboardAlert[] = [];
  const desktopSession = readRecord(runtimeHealth.desktopSession);
  const extension = readRecord(runtimeHealth.extension);
  const nativeHost = readRecord(runtimeHealth.nativeHost);
  const runtimeSnapshot = readRecord(runtimeHealth.runtimeSnapshot);
  const pageControl = readDashboardPageControlStatus(runtimeHealth);
  const desktopLocked = desktopSession?.frontmostBundleId === "com.apple.loginwindow"
    || desktopSession?.ioConsoleLocked === true
    || desktopSession?.cgSessionScreenIsLocked === true;
  const mainDisplayAsleep = desktopSession?.mainDisplayAsleep === true;

  if (permissions.screenRecording !== "granted") {
    alerts.push({ code: "screen-recording-missing", severity: "error", message: "Screen Recording is not granted." });
  }
  if (permissions.accessibility !== "granted") {
    alerts.push({ code: "accessibility-missing", severity: "error", message: "Accessibility is not granted." });
  }
  if (desktopSession?.state === "blocked" && !desktopLocked && !mainDisplayAsleep) {
    alerts.push({ code: "desktop-session-blocked", severity: "error", message: "Desktop session is blocked or asleep." });
  }
  if (desktopLocked) {
    alerts.push({
      code: "desktop-session-loginwindow",
      severity: "error",
      message: "Desktop session is locked or loginwindow is frontmost.",
      ...stringFields(desktopSession, ["frontmostBundleId", "frontmostLocalizedName"])
    });
  }
  if (mainDisplayAsleep) {
    alerts.push({ code: "desktop-display-asleep", severity: "error", message: "Main display is asleep.", mainDisplayAsleep: true });
  }
  if (permissions.finderAutomation !== "granted") {
    alerts.push({
      code: "finder-automation-unknown",
      severity: "info",
      message: "Finder Automation is not granted in the current live permission check."
    });
  }

  const connection = readRecord(extension?.connection);
  if (extension?.liveConnection === "stale" || connection?.state === "stale") {
    alerts.push({
      code: "chrome-extension-heartbeat-stale",
      severity: "warning",
      message: "Chrome extension native-message heartbeat is stale.",
      ...numberFields(connection, ["ageSeconds"]),
      ...stringFields(connection, ["path", "observedAt"])
    });
  } else if (extension?.state === "native-host-installed" && extension?.liveConnection !== "connected") {
    alerts.push({
      code: "chrome-extension-heartbeat-missing",
      severity: "warning",
      message: "Chrome Native Messaging host is installed, but no live extension heartbeat has been observed.",
      ...stringFields(nativeHost, ["manifestPath"])
    });
  }

  if (nativeHost?.state === "missing") {
    alerts.push({
      code: "chrome-native-host-missing",
      severity: "warning",
      message: "Chrome Native Messaging host manifest is not installed.",
      ...stringFields(nativeHost, ["manifestPath"])
    });
  }
  if (nativeHost?.state === "mismatched" || nativeHost?.state === "invalid" || nativeHost?.state === "cli-missing") {
    alerts.push({
      code: `chrome-native-host-${nativeHost.state}`,
      severity: "warning",
      message: typeof nativeHost.reason === "string" ? nativeHost.reason : "Chrome Native Messaging host is not ready.",
      ...stringFields(nativeHost, ["manifestPath"])
    });
  }

  if (extension?.state !== "connected") {
    alerts.push({
      code: "chrome-extension-not-connected",
      severity: "warning",
      message: "Chrome extension is not connected, so pageControl readiness cannot be trusted.",
      ...(typeof extension?.state === "string" ? { extensionState: extension.state } : {})
    });
  } else if (pageControl.state === "not-probed") {
    alerts.push({
      code: "page-control-missing",
      severity: "warning",
      message: "Chrome extension is connected, but pageControl readiness has not been probed."
    });
  } else if (isDashboardPageControlPolicyBlocked(pageControl)) {
    alerts.push({
      code: "page-control-policy-blocked",
      severity: "warning",
      message: "Chrome pageControl is blocked by host policy or Chrome host permission.",
      ...stringFields(pageControl, ["state", "reason", "nextAction"])
    });
  } else if (isDashboardPageControlUncontrollable(pageControl)) {
    alerts.push({
      code: "page-control-uncontrollable",
      severity: "warning",
      message: "Chrome pageControl has been probed but cannot control the active page.",
      ...stringFields(pageControl, ["state", "reason", "nextAction"])
    });
  }

  if (runtimeSnapshot?.state === "invalid") {
    alerts.push({
      code: "runtime-snapshot-invalid",
      severity: "warning",
      message: "Runtime snapshot is invalid; run explicit runtime repair before trusting live turn state.",
      ...stringFields(runtimeSnapshot, ["path", "reason"])
    });
  }
  if (runtimeSnapshot?.state === "missing-after-turn" || runtimeSnapshot?.state === "stale-after-turn") {
    const staleAfterTurn = runtimeSnapshot.state === "stale-after-turn";
    alerts.push({
      code: staleAfterTurn ? "runtime-snapshot-stale-after-turn" : "runtime-snapshot-missing-after-turn",
      severity: "warning",
      message: staleAfterTurn
        ? "Runtime snapshot is older than a recent runtime turn marker."
        : "Runtime snapshot is missing even though an app turn marker exists.",
      ...stringFields(runtimeSnapshot, ["path", "markerPath", "markerObservedAt", "markerState"]),
      ...numberFields(runtimeSnapshot, ["markerAgeSeconds", "snapshotAgeSeconds"])
    });
  }

  return alerts;
}

function stringFields(record: Record<string, unknown> | undefined, fields: string[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of fields) {
    if (typeof record?.[field] === "string") {
      values[field] = record[field];
    }
  }
  return values;
}

function numberFields(record: Record<string, unknown> | undefined, fields: string[]): Record<string, number> {
  const values: Record<string, number> = {};
  for (const field of fields) {
    const value = record?.[field];
    if (Number.isFinite(value)) {
      values[field] = value as number;
    }
  }
  return values;
}
