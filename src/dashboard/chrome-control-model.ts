import type { DashboardSnapshot } from "./contracts";
import type { Tone } from "./model";
import {
  isChromePageControlUnsupportedPage,
  readChromePageControlAccessSteps,
  readChromePageControlBlockerCodes,
  type ChromePageControlAccessStep
} from "../shared/chrome-page-control";
import {
  readNestedString,
  readNumber,
  readRecord,
  readRecordArray,
  readString,
  readStringArray,
  titleize
} from "./dashboard-model-utils";

export interface DashboardChromeHostPolicySummary {
  state: string; reason?: string; source?: string; updatedAt?: string; defaultMode: string; entries: string[]; tone: Tone;
}

type DashboardBrowserContextState = "ready" | "blocked" | "missing" | "stale" | "not-probed";

export interface DashboardBrowserContextSummary {
  state: DashboardBrowserContextState; label: string; tone: Tone; source?: string; url?: string; title?: string; observedAt?: string; reason: string; nextAction?: string;
}

export type DashboardBrowserContextAccessStep = ChromePageControlAccessStep;

export interface DashboardChromeControlState {
  label: string;
  host: string;
  activeTabLabel: string;
  tabId?: number;
  windowId?: number;
  extensionId?: string;
  chromeAppName?: string;
  liveConnection: string;
  nativeHostState: string;
  tone: Tone;
  actionable: boolean;
  actionUnavailableReason?: string;
  reason: string;
  nextAction?: string;
  contentScript?: string;
  siteAccessLane: string;
  capturePermissionLane: string;
  screenshotLane: string;
  tabDiscoveryLabel: string;
  tabDiscoveryReason?: string;
  browserContext: DashboardBrowserContextSummary;
  browserContextAccessSteps: DashboardBrowserContextAccessStep[];
  hostPolicy: DashboardChromeHostPolicySummary;
}

export function readChromeControlState(snapshot: DashboardSnapshot): DashboardChromeControlState {
  const extension = readRecord(snapshot.runtimeHealth.extension);
  const nativeHost = readRecord(snapshot.runtimeHealth.nativeHost);
  const desktopSession = readRecord(snapshot.runtimeHealth.desktopSession);
  const pageControl = readRecord(extension?.pageControl);
  const activeTab = readRecord(pageControl?.activeTab);
  const capabilities = readRecord(pageControl?.capabilities);
  const contentScript = readRecord(pageControl?.contentScript);
  const chromeHostPermission = readRecord(pageControl?.chromeHostPermission);
  const chromeCapturePermission = readRecord(pageControl?.chromeCapturePermission);
  const browserContext = readDashboardBrowserContextSummary(readRecord(extension?.browserContext), pageControl);
  const browserContextAccessSteps = readChromePageControlAccessSteps(pageControl);
  const state = readString(pageControl?.state) ?? "unknown";
  const capable = typeof pageControl?.capable === "boolean"
    ? pageControl.capable
    : state === "ready";
  const host = readString(activeTab?.host) ?? "No active ordinary page";
  const tabId = readNumber(activeTab?.tabId);
  const windowId = readNumber(activeTab?.windowId);
  const extensionId = readChromeExtensionId(extension, nativeHost);
  const liveConnection = readString(extension?.liveConnection)
    ?? readNestedString(extension ?? {}, ["connection", "liveConnection"])
    ?? readNestedString(extension ?? {}, ["connection", "state"])
    ?? readString(extension?.state)
    ?? "unknown";
  const nativeHostState = readString(nativeHost?.state)
    ?? readString(extension?.nativeHostState)
    ?? "unknown";
  const screenshotLane = readChromeScreenshotLane(pageControl, capabilities);
  const tabDiscovery = readChromeTabDiscoverySummary(extension);
  const hostPolicy = readChromeHostPolicySummary(
    readRecord(extension?.hostPolicy)
      ?? readRecord(snapshot.runtimeHealth.chromeHostPolicy)
      ?? readRecord(pageControl?.hostPolicy)
  );
  const actionable = isChromeControlActionable({
    desktopSession,
    extension,
    liveConnection,
    nativeHostState,
    pageControl,
    capabilities
  });
  const actionUnavailableReason = readChromeActionUnavailableReason({
    actionable,
    extensionId,
    tabId
  });

  return {
    label: state,
    host,
    activeTabLabel: formatChromeActiveTabLabel(host, tabId),
    tabId,
    windowId,
    extensionId,
    chromeAppName: readString(extension?.chromeAppName),
    liveConnection,
    nativeHostState,
    tone: state === "ready" && capable
      ? "success"
      : state === "unavailable" || state === "blocked"
        ? "danger"
        : "warning",
    actionable,
    actionUnavailableReason,
    reason: readString(pageControl?.reason) ?? "Browser control readiness has not reported a reason.",
    nextAction: readString(pageControl?.nextAction),
    contentScript: readString(contentScript?.state),
    siteAccessLane: readChromePermissionLane(chromeHostPermission, capabilities?.observe),
    capturePermissionLane: readChromePermissionLane(chromeCapturePermission, capabilities?.screenshot),
    screenshotLane,
    tabDiscoveryLabel: tabDiscovery.label,
    tabDiscoveryReason: tabDiscovery.reason,
    browserContext,
    browserContextAccessSteps,
    hostPolicy
  };
}

function readDashboardBrowserContextSummary(
  browserContext: Record<string, unknown> | undefined,
  pageControl: Record<string, unknown> | undefined
): DashboardBrowserContextSummary {
  const rawState = readString(browserContext?.state);
  const state: DashboardBrowserContextState = (
    rawState === "ready" || rawState === "blocked" || rawState === "stale" || rawState === "missing" || rawState === "not-probed"
  ) ? rawState : rawState ? "not-probed" : "missing";
  const title = readString(browserContext?.title);
  const url = readString(browserContext?.url);
  const nextAction = readString(browserContext?.nextAction);
  const reason = readString(browserContext?.reason)
    ?? readString(pageControl?.reason)
    ?? "Browser Context has not reported readiness.";

  return {
    state,
    label: title ?? url ?? titleize(state),
    tone: state === "ready"
      ? "success"
      : state === "blocked"
        ? "danger"
        : state === "stale" || state === "not-probed"
          ? "warning"
          : "neutral",
    source: readString(browserContext?.source),
    url,
    title,
    observedAt: readString(browserContext?.observedAt),
    reason,
    nextAction
  };
}

function readChromeExtensionId(
  extension: Record<string, unknown> | undefined,
  nativeHost: Record<string, unknown> | undefined
): string | undefined {
  return readString(extension?.extensionId)
    ?? readStringArray(extension?.extensionIds)[0]
    ?? readString(nativeHost?.extensionId)
    ?? readStringArray(nativeHost?.extensionIds)[0]
    ?? readChromeExtensionIdFromAllowedOrigins(readStringArray(extension?.allowedOrigins))
    ?? readChromeExtensionIdFromAllowedOrigins(readStringArray(nativeHost?.allowedOrigins));
}

function readChromeExtensionIdFromAllowedOrigins(origins: string[]): string | undefined {
  for (const origin of origins) {
    const extensionId = origin.match(/^chrome-extension:\/\/([a-z]{32})\//i)?.[1];
    if (extensionId) {
      return extensionId;
    }
  }

  return undefined;
}

function formatChromeActiveTabLabel(host: string, tabId: number | undefined): string {
  return Number.isInteger(tabId) ? `${host} tab ${tabId}` : host;
}

function readChromeScreenshotLane(
  pageControl: Record<string, unknown> | undefined,
  capabilities: Record<string, unknown> | undefined
): string {
  const screenshot = capabilities?.screenshot;
  const domActions = capabilities?.domActions;
  if (domActions === true && screenshot !== true) {
    return "screenshot needs permission";
  }
  if (screenshot === true) {
    return "ready";
  }
  if (isChromePageControlUnsupportedPage(pageControl)) {
    return "blocked";
  }

  return "fallback available";
}

function readChromePermissionLane(
  permission: Record<string, unknown> | undefined,
  capability: unknown
): string {
  const state = readString(permission?.state);
  if (state) {
    return state;
  }
  if (capability === true) {
    return "granted";
  }

  return "unknown";
}

function readChromeTabDiscoverySummary(extension: Record<string, unknown> | undefined): {
  label: string;
  reason?: string;
} {
  const candidate = [
    readRecord(extension?.tabDiscovery),
    readRecord(extension?.pageTabs)
  ].find(Boolean);
  if (!candidate) {
    return { label: "not-probed" };
  }

  const state = readString(candidate.state)
    ?? readString(candidate.result)
    ?? "reported";
  const discoveryMode = readString(candidate.discoveryMode) ?? readString(candidate.mode);
  const tabCount = readRecordArray(candidate.tabs).length;
  const reason = readString(candidate.reason) ?? readString(candidate.fallbackReason);
  if (discoveryMode === "chrome-apple-events") {
    return {
      label: "Using Chrome tab fallback",
      reason
    };
  }

  return {
    label: tabCount > 0 ? `${state} · ${tabCount} tab${tabCount === 1 ? "" : "s"}` : state,
    reason
  };
}

function readChromeHostPolicySummary(
  hostPolicy: Record<string, unknown> | undefined
): DashboardChromeHostPolicySummary {
  const policy = readRecord(hostPolicy?.policy);
  const entries = summarizeChromeHostPolicyEntries(readChromeHostPolicyEntries(hostPolicy, policy));
  const state = readString(hostPolicy?.state) ?? "unknown";

  return {
    state,
    reason: readString(hostPolicy?.reason),
    source: readString(hostPolicy?.source),
    updatedAt: readString(hostPolicy?.updatedAt),
    defaultMode: readString(policy?.defaultMode) ?? "ask",
    entries,
    tone: state === "invalid" ? "danger" : state === "configured" ? "success" : "warning"
  };
}

function summarizeChromeHostPolicyEntries(entries: string[]): string[] {
  const maxVisibleEntries = 12;
  if (entries.length <= maxVisibleEntries) {
    return entries;
  }

  return [
    ...entries.slice(0, maxVisibleEntries),
    `and ${entries.length - maxVisibleEntries} more`
  ];
}

function readChromeHostPolicyEntries(
  hostPolicy: Record<string, unknown> | undefined,
  policy: Record<string, unknown> | undefined
): string[] {
  const entries = readRecordArray(hostPolicy?.entries).map(formatChromeHostPolicyEntry);
  if (entries.length > 0) {
    return entries;
  }

  return [
    ...readStringArray(policy?.allowedHosts).map((host) => `allow:always:${host}`),
    ...readRecordArray(policy?.currentTurnGrants).map((grant) =>
      `allow:current-turn:${readString(grant.host) ?? "unknown"}:${readString(grant.turnId) ?? "unknown"}`
    ),
    ...readStringArray(policy?.currentTurnAllowedHosts).map((host) => `allow:current-turn:${host}`),
    ...readStringArray(policy?.blockedHosts).map((host) => `block:host:${host}`)
  ];
}

function formatChromeHostPolicyEntry(entry: Record<string, unknown>): string {
  return [readString(entry.decision) ?? "policy", readString(entry.scope) ?? "host", readString(entry.host) ?? "unknown"].join(":");
}

function isChromeControlActionable({
  capabilities,
  desktopSession,
  extension,
  liveConnection,
  nativeHostState,
  pageControl
}: {
  capabilities: Record<string, unknown> | undefined;
  desktopSession: Record<string, unknown> | undefined;
  extension: Record<string, unknown> | undefined;
  liveConnection: string;
  nativeHostState: string;
  pageControl: Record<string, unknown> | undefined;
}): boolean {
  const state = readString(pageControl?.state) ?? "";
  const blockerCodes = readChromePageControlBlockerCodes(pageControl);
  if (
    (nativeHostState !== "installed" || liveConnection !== "connected" || readString(extension?.state) === "stale")
    && isDesktopLockedForChromeRefresh(desktopSession)
  ) {
    return false;
  }
  if (nativeHostState !== "installed" || liveConnection !== "connected" || readString(extension?.state) === "stale") {
    return false;
  }
  if (isChromePageControlUnsupportedPage(pageControl)) {
    return false;
  }
  if (
    state === "blocked_by_host_policy"
    || state === "blocked_by_chrome_host_permission"
    || blockerCodes.includes("blocked_by_host_policy")
    || blockerCodes.includes("blocked_by_chrome_host_permission")
  ) {
    return false;
  }

  return capabilities?.domActions === true
    && (pageControl?.capable === true || state === "ready" || state === "partial");
}

function readChromeActionUnavailableReason({
  actionable,
  extensionId,
  tabId
}: {
  actionable: boolean;
  extensionId: string | undefined;
  tabId: number | undefined;
}): string | undefined {
  if (!actionable) {
    return "Chrome page actions are not ready for the current tab.";
  }
  if (!extensionId) {
    return "Chrome extension id is not available yet.";
  }
  if (!Number.isInteger(tabId)) {
    return "Active Chrome tab id is not available yet.";
  }

  return undefined;
}

function isDesktopLockedForChromeRefresh(
  desktopSession: Record<string, unknown> | undefined
): boolean {
  return readString(desktopSession?.state) === "blocked"
    || desktopSession?.mainDisplayAsleep === true
    || desktopSession?.cgSessionScreenIsLocked === true
    || desktopSession?.ioConsoleLocked === true
    || readString(desktopSession?.frontmostBundleId) === "com.apple.loginwindow";
}
