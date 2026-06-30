import type {
  DashboardAssistantProviderStatus,
  DashboardProviderSummary,
  DashboardSnapshot
} from "./contracts";

export type Tone = "success" | "warning" | "danger" | "neutral";

export interface DashboardStatusItem {
  label: string;
  value: string;
  tone: Tone;
}

export interface DashboardReadinessSummary {
  title: string;
  label: string;
  detail: string;
  tone: Tone;
}

export interface DashboardOperatorScanSummary {
  title: string;
  value: string;
  detail: string;
  tone: Tone;
  meta: DashboardStatusItem[];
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

export interface DashboardAppReadinessLane {
  id: "chrome" | "finder" | "ghostty";
  title: string;
  value: string;
  detail: string;
  source: string;
  tone: Tone;
}

export interface DashboardCapabilitySummary {
  id: "assistant-provider" | "computer-use" | "browser-context" | "current-turn";
  title: string;
  value: string;
  detail: string;
  tone: Tone;
}

export interface DashboardAutomationMonitorView {
  id: string;
  label: string;
  sessionName?: string;
  status: string;
  detail: string;
  cadence: string;
  tone: Tone;
  lastCheckedAt?: string;
  nextCheckAt?: string;
  lastResult?: string;
  observedSession?: string;
  mutatesSession: boolean;
}

export interface DashboardAutomationSchedulerView {
  state: string;
  label: string;
  detail: string;
  tone: Tone;
  scope: string;
  activeTimerCount: number;
  mutatesSession: false;
}

export interface DashboardAutomationSummary {
  activeCount: number;
  attentionCount: number;
  schedulerInactiveCount: number;
  scheduler: DashboardAutomationSchedulerView;
  generatedAt?: string;
  monitors: DashboardAutomationMonitorView[];
  tone: Tone;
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

export interface DashboardAssistantProviderView {
  label: string;
  value: string;
  detail: string;
  tone: Tone;
}

export interface DashboardLatestTaskSignal {
  title: string;
  value: string;
  detail: string;
  tone: Tone;
  source: string;
}

export interface DashboardNextAction {
  title: string;
  detail: string;
  tone: Tone;
  source: string;
}

export interface DashboardChromeHostPolicySummary {
  state: string;
  reason?: string;
  source?: string;
  updatedAt?: string;
  defaultMode: string;
  entries: string[];
  tone: Tone;
}

export interface DashboardBrowserContextSummary {
  state: string;
  label: string;
  tone: Tone;
  source?: string;
  url?: string;
  title?: string;
  observedAt?: string;
  reason: string;
  nextAction?: string;
}

export interface DashboardBrowserContextAccessStep {
  id: string;
  label: string;
  detail: string;
  tone: Tone;
}

export interface DashboardComputerUseAccessStep {
  id: string;
  label: string;
  detail: string;
  tone: Tone;
}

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
  capabilities: string[];
  capable: boolean;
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

function readRecentMemorySessions(
  personalMemory: NonNullable<DashboardSnapshot["personalMemory"]>
) {
  if (Array.isArray(personalMemory.recentSessions) && personalMemory.recentSessions.length > 0) {
    return personalMemory.recentSessions.slice(0, 3);
  }

  return personalMemory.latestSession ? [personalMemory.latestSession] : [];
}

function createSessionNodeDetail(
  session: NonNullable<DashboardSnapshot["personalMemory"]>["latestSession"]
): string {
  if (!session) {
    return "remembered session";
  }

  const browserLabel = session.browserTitle ?? session.browserUrl;
  const base = browserLabel
    ? `${session.providerLabel}: ${session.userInput} · ${browserLabel}`
    : `${session.providerLabel}: ${session.userInput}`;

  return session.recallBasis
    ? `${base} · Recall basis: ${session.recallBasis}`
    : base;
}

export function readSnapshotState(snapshot: DashboardSnapshot): DashboardStatusItem[] {
  return [
    {
      label: "Desktop",
      value: readNestedString(snapshot.runtimeHealth, ["desktopSession", "state"]) ?? "unknown",
      tone: readNestedString(snapshot.runtimeHealth, ["desktopSession", "state"]) === "controllable"
        ? "success"
        : "warning"
    },
    {
      label: "Extension",
      value: readNestedString(snapshot.runtimeHealth, ["extension", "liveConnection"])
        ?? readNestedString(snapshot.runtimeHealth, ["extension", "state"])
        ?? "unknown",
      tone: readNestedString(snapshot.runtimeHealth, ["extension", "liveConnection"]) === "connected"
        ? "success"
        : "warning"
    },
    {
      label: "Turn",
      value: readString(snapshot.currentTurn.state) ?? "idle",
      tone: snapshot.currentTurn.state === "failed" ? "danger" : "neutral"
    }
  ];
}

export function readAutomationSummary(snapshot: DashboardSnapshot): DashboardAutomationSummary {
  const automation = readRecord(snapshot.automation);
  const scheduler = readAutomationSchedulerSummary(readRecord(automation?.scheduler));
  const monitors = readRecordArray(automation?.monitors).map((monitor, index) => {
    const status = readString(monitor.status) ?? "idle";
    const intervalMs = readNumber(monitor.intervalMs);
    return {
      id: readString(monitor.id) ?? `monitor-${index + 1}`,
      label: readString(monitor.label) ?? readString(monitor.sessionName) ?? `Monitor ${index + 1}`,
      sessionName: readString(monitor.sessionName),
      status,
      detail: readString(monitor.lastSummary)
        ?? readString(readRecord(readRecord(monitor.lastReport)?.recommendation)?.reason)
        ?? "Waiting for the first skfiy-owned check.",
      cadence: formatMonitorInterval(intervalMs),
      tone: readAutomationMonitorTone(status),
      lastCheckedAt: readString(monitor.lastCheckedAt),
      nextCheckAt: readString(monitor.nextCheckAt),
      lastResult: readString(monitor.lastResult),
      observedSession: readString(monitor.observedSession) ?? readString(monitor.sessionName),
      mutatesSession: monitor.mutatesSession === true
    };
  });
  const activeCount = readNumber(automation?.activeCount)
    ?? monitors.filter((monitor) => monitor.status !== "disabled").length;
  const attentionCount = readNumber(automation?.attentionCount)
    ?? monitors.filter((monitor) => monitor.tone === "warning" || monitor.tone === "danger").length;
  const schedulerInactiveCount = readNumber(automation?.schedulerInactiveCount)
    ?? monitors.filter((monitor) => monitor.status === "scheduler_inactive").length;

  return {
    activeCount,
    attentionCount,
    schedulerInactiveCount,
    scheduler,
    generatedAt: readString(automation?.generatedAt),
    monitors,
    tone: attentionCount > 0 ? "warning" : activeCount > 0 ? "success" : "neutral"
  };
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
  const browserContextAccessSteps = readBrowserContextAccessSteps(pageControl);
  const capabilityLabels = Object.entries(capabilities ?? {})
    .filter(([, value]) => value === true || typeof value === "string")
    .map(([key, value]) => typeof value === "string" ? `${key}: ${value}` : key);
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
    capabilities: capabilityLabels,
    capable,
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

function readBrowserContextAccessSteps(
  pageControl: Record<string, unknown> | undefined
): DashboardBrowserContextAccessStep[] {
  const state = readString(pageControl?.state) ?? "";
  if (state === "ready") {
    return [];
  }

  const activeTab = readRecord(pageControl?.activeTab);
  const hostPolicy = readRecord(pageControl?.hostPolicy);
  const chromeHostPermission = readRecord(pageControl?.chromeHostPermission);
  const chromeCapturePermission = readRecord(pageControl?.chromeCapturePermission);
  const host = readString(activeTab?.host)
    ?? readString(chromeHostPermission?.host)
    ?? readHostFromPermissionOrigin(readString(chromeHostPermission?.origin));
  const hostOrigins = readStringArray(chromeHostPermission?.origins);
  const captureOrigins = readStringArray(chromeCapturePermission?.origins);
  const chromePopupGrantOrigins = [
    ...(readString(chromeHostPermission?.state) === "missing"
      ? [hostOrigins[0] ?? readString(chromeHostPermission?.origin) ?? "current page origin"]
      : []),
    ...(readString(chromeCapturePermission?.state) === "missing"
      ? [captureOrigins[0] ?? "<all_urls>"]
      : [])
  ].filter((origin, index, origins) => origins.indexOf(origin) === index);
  const steps: DashboardBrowserContextAccessStep[] = [];

  if (host && readString(hostPolicy?.decision) !== "allowed") {
    steps.push({
      id: "allow-current-host",
      label: "Allow current host",
      detail: host,
      tone: "warning"
    });
  }

  if (readString(chromeHostPermission?.state) === "missing") {
    steps.push({
      id: "grant-site-access",
      label: "Grant Chrome site access",
      detail: hostOrigins[0] ?? readString(chromeHostPermission?.origin) ?? "current page origin",
      tone: "warning"
    });
  }

  if (readString(chromeCapturePermission?.state) === "missing") {
    steps.push({
      id: "grant-visible-tab-capture",
      label: "Grant visible-tab capture",
      detail: captureOrigins[0] ?? "<all_urls>",
      tone: "warning"
    });
  }

  if (chromePopupGrantOrigins.length > 0) {
    steps.push({
      id: "open-skfiy-chrome-popup",
      label: "Open access page",
      detail: `Click Grant ${chromePopupGrantOrigins.join(" + ")} and observe.`,
      tone: "warning"
    });
  }

  if (steps.length > 0) {
    steps.push({
      id: "observe-current-page",
      label: "Observe current page",
      detail: "The popup observes the page automatically after access is granted.",
      tone: "neutral"
    });
  }

  return steps;
}

function readHostFromPermissionOrigin(origin: string | undefined): string | undefined {
  if (!origin) {
    return undefined;
  }

  try {
    return new URL(origin).host;
  } catch {
    return undefined;
  }
}

function readDashboardBrowserContextSummary(
  browserContext: Record<string, unknown> | undefined,
  pageControl: Record<string, unknown> | undefined
): DashboardBrowserContextSummary {
  const state = readString(browserContext?.state) ?? "missing";
  const title = readString(browserContext?.title);
  const url = readString(browserContext?.url);
  const nextAction = readString(browserContext?.nextAction);
  const reason = readString(browserContext?.reason)
    ?? readString(pageControl?.reason)
    ?? "Browser Context has not reported readiness.";

  return {
    state,
    label: title ?? url ?? titleize(state),
    tone: readBrowserContextTone(state),
    source: readString(browserContext?.source),
    url,
    title,
    observedAt: readString(browserContext?.observedAt),
    reason,
    nextAction
  };
}

function readBrowserContextTone(state: string): Tone {
  if (state === "ready") {
    return "success";
  }
  if (state === "partial" || state === "sensitive-paused" || state === "stale" || state === "not-probed") {
    return "warning";
  }
  if (
    state.startsWith("blocked")
    || state === "unavailable"
    || state === "active_tab_unavailable"
    || state === "content_script_not_loaded"
    || state === "not_loaded"
  ) {
    return "danger";
  }

  return "neutral";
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
    const match = origin.match(/^chrome-extension:\/\/([a-z]{32})\//i);
    if (match?.[1]) {
      return match[1];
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
  if (isChromeInternalPage(pageControl)) {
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
  return [
    readString(entry.decision) ?? "policy",
    readString(entry.scope) ?? "host",
    readString(entry.host) ?? "unknown"
  ].join(":");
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
  const blockerCodes = readChromeBlockerCodes(pageControl);
  if (
    (nativeHostState !== "installed" || liveConnection !== "connected" || readString(extension?.state) === "stale")
    && isDesktopLockedForChromeRefresh(desktopSession)
  ) {
    return false;
  }
  if (nativeHostState !== "installed" || liveConnection !== "connected" || readString(extension?.state) === "stale") {
    return false;
  }
  if (isChromeInternalPage(pageControl)) {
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

function isChromeInternalPage(pageControl: Record<string, unknown> | undefined): boolean {
  const activeTab = readRecord(pageControl?.activeTab);
  const blockerCodes = readChromeBlockerCodes(pageControl);
  const scheme = readString(activeTab?.scheme) ?? "";
  const host = readString(activeTab?.host) ?? "";
  return scheme === "chrome"
    || scheme === "chrome-extension"
    || host.startsWith("chrome://")
    || host.startsWith("chrome-extension://")
    || blockerCodes.includes("internal_chrome_page")
    || blockerCodes.includes("chrome_extension_page");
}

function readChromeBlockerCodes(pageControl: Record<string, unknown> | undefined): string[] {
  return readRecordArray(pageControl?.blockers)
    .map((blocker) => readString(blocker.code))
    .filter((code): code is string => Boolean(code));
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

export function readReadinessSummary(snapshot: DashboardSnapshot): DashboardReadinessSummary {
  const state = readNestedString(snapshot.operatorReadiness, ["state"]) ?? "unknown";

  if (state === "ready") {
    return {
      title: "Ready for Computer Use",
      label: "ready",
      detail: "Agent, browser, packaged runtime, and fresh status signals are aligned.",
      tone: "success"
    };
  }

  if (state === "blocked") {
    return {
      title: "Needs attention before control",
      label: "blocked",
      detail: "One or more required runtime checks are blocking safe operation.",
      tone: "danger"
    };
  }

  return {
    title: "Needs fresh readiness signal",
    label: state,
    detail: "The runtime is present, but skfiy needs a newer smoke signal before it can be treated as ready.",
    tone: "warning"
  };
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

  if (!hasFinderAutomationPermissionBlocker(snapshot)) {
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

function hasFinderAutomationPermissionBlocker(snapshot: DashboardSnapshot): boolean {
  const finderAlert = snapshot.alerts.some((alert) => (
    readString(alert.code)?.startsWith("finder-automation") === true
    || isFinderAutomationPermissionReason(readString(alert.reason))
    || isFinderAutomationPermissionReason(readString(alert.message))
  ));
  if (finderAlert) {
    return true;
  }

  const appReadiness = readRecord(snapshot.operatorReadiness.appReadiness);
  const finderReadiness = readRecord(appReadiness?.finder);
  if (isFinderAutomationPermissionReason(readString(finderReadiness?.reason))) {
    return true;
  }

  return false;
}

function isFinderAutomationPermissionReason(reason: string | undefined): boolean {
  if (!reason) {
    return false;
  }

  const normalized = reason.toLowerCase();
  return normalized.includes("finder") && normalized.includes("automation permission");
}

export function readAppReadinessLanes(snapshot: DashboardSnapshot): DashboardAppReadinessLane[] {
  const appReadiness = readRecord(snapshot.operatorReadiness.appReadiness);

  return [
    createAppReadinessLane("chrome", "Chrome readiness", readRecord(appReadiness?.chrome)),
    createAppReadinessLane("finder", "Finder readiness", readRecord(appReadiness?.finder)),
    createAppReadinessLane("ghostty", "Ghostty readiness", readRecord(appReadiness?.ghostty))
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

export function readCapabilitySummaries(snapshot: DashboardSnapshot): DashboardCapabilitySummary[] {
  const assistant = readAssistantProviderView(snapshot);
  const computerUse = readComputerUseReadiness(snapshot);
  const browserContext = readBrowserContextSummary(snapshot);
  const latestSignal = readLatestTaskSignal(snapshot);

  return [
    {
      id: "assistant-provider",
      title: "Assistant Provider",
      value: assistant.value,
      detail: assistant.detail,
      tone: assistant.tone
    },
    {
      id: "computer-use",
      title: "Computer Use",
      value: computerUse.desktop.value,
      detail: computerUse.desktop.detail,
      tone: computerUse.desktop.tone
    },
    {
      id: "browser-context",
      title: "Chrome Browser Context",
      value: browserContext.state,
      detail: readBrowserContextDetail(browserContext),
      tone: browserContext.tone
    },
    {
      id: "current-turn",
      title: "Current Turn",
      value: latestSignal.value,
      detail: latestSignal.detail,
      tone: latestSignal.tone
    }
  ];
}

export function readAssistantProviderView(snapshot: DashboardSnapshot): DashboardAssistantProviderView {
  const providers = readProviderSummaries(snapshot);
  const assistant = providers.find((provider) => provider.provider === "assistant") ?? providers[0];
  const health = assistant?.health ?? "unknown";

  return {
    label: "Assistant Provider",
    value: assistant?.label ?? "unknown",
    detail: assistant?.detail ?? (health === "unknown"
      ? "Assistant provider health has not been reported."
      : `assistant ${health}`),
    tone: readHealthTone(health)
  };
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
    tone,
    meta: [
      {
        label: "provider",
        value: assistant?.mode ?? selectedProvider?.id ?? "unknown",
        tone: assistant?.configured === false ? "warning" : "neutral"
      },
      {
        label: "readiness",
        value: readiness,
        tone
      }
    ]
  };
}

export function readBrowserContextSummary(snapshot: DashboardSnapshot): DashboardBrowserContextSummary {
  return readChromeControlState(snapshot).browserContext;
}

export function readUserAttentionSummary(snapshot: DashboardSnapshot): DashboardUserAttentionSummary {
  const currentTurnState = readString(snapshot.currentTurn.state) ?? "idle";
  const approvalState = readString(snapshot.currentTurn.approvalState) ?? "";
  if (
    currentTurnState.includes("approval")
    || approvalState === "pending"
    || snapshot.currentTurn.approvalRequired === true
  ) {
    return {
      title: "Waiting on you",
      value: "Review pending approval",
      detail: readString(snapshot.currentTurn.command) ?? readLatestMessage(snapshot),
      tone: "warning",
      source: "Current turn",
      meta: [
        { label: "turn", value: currentTurnState, tone: "warning" },
        { label: "approval", value: approvalState || "required", tone: "warning" }
      ]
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
      tone,
      source: "Runtime snapshot",
      meta: [
        { label: "status", value: code, tone }
      ]
    };
  }

  const automation = readAutomationSummary(snapshot);
  const attentionMonitor = automation.monitors.find((monitor) => (
    monitor.tone === "danger" || monitor.tone === "warning"
  ));
  if (automation.attentionCount > 0 && attentionMonitor) {
    return {
      title: "Waiting on you",
      value: `${attentionMonitor.label} needs attention`,
      detail: attentionMonitor.detail,
      tone: attentionMonitor.tone,
      source: "Automation monitor",
      meta: [
        { label: "monitor", value: attentionMonitor.status, tone: attentionMonitor.tone },
        {
          label: "mutates",
          value: attentionMonitor.mutatesSession ? "yes" : "no",
          tone: attentionMonitor.mutatesSession ? "danger" : "success"
        }
      ]
    };
  }

  const nextAction = readNextAction(snapshot);
  if (nextAction.tone !== "success") {
    return {
      title: "Waiting on you",
      value: nextAction.title,
      detail: nextAction.detail,
      tone: nextAction.tone,
      source: nextAction.source,
      meta: [
        { label: "source", value: nextAction.source, tone: "neutral" },
        { label: "state", value: nextAction.tone, tone: nextAction.tone }
      ]
    };
  }

  return {
    title: "Waiting on you",
    value: "No action needed",
    detail: readLatestMessage(snapshot),
    tone: "success",
    source: "Ready",
    meta: [
      { label: "turn", value: currentTurnState, tone: "neutral" },
      {
        label: "alerts",
        value: snapshot.alerts.length === 0 ? "none" : String(snapshot.alerts.length),
        tone: snapshot.alerts.length === 0 ? "success" : "warning"
      }
    ]
  };
}

function readBrowserContextDetail(browserContext: DashboardBrowserContextSummary): string {
  return browserContext.title
    ?? browserContext.url
    ?? browserContext.nextAction
    ?? browserContext.reason;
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

function createAppReadinessLane(
  id: DashboardAppReadinessLane["id"],
  title: string,
  lane: Record<string, unknown> | undefined
): DashboardAppReadinessLane {
  const state = readString(lane?.state) ?? "needs-evidence";

  return {
    id,
    title,
    value: state,
    detail: readString(lane?.reason) ?? "No readiness detail has been recorded yet.",
    source: readString(lane?.source) ?? "snapshot",
    tone: readReadinessTone(state)
  };
}

function readReadinessTone(state: string): Tone {
  if (state === "ready") {
    return "success";
  }
  if (state === "blocked") {
    return "danger";
  }

  return "warning";
}

export function readAlertMessages(snapshot: DashboardSnapshot): string[] {
  return snapshot.alerts
    .map((alert) => readString(alert.message))
    .filter((message): message is string => Boolean(message));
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

export function readLatestTaskSignal(snapshot: DashboardSnapshot): DashboardLatestTaskSignal {
  const currentTurnState = readString(snapshot.currentTurn.state) ?? "idle";
  const currentTurnDetail = readCurrentTurnDetail(snapshot);

  if (["failed", "blocked", "denied"].includes(currentTurnState)) {
    return {
      title: "Latest blocker",
      value: currentTurnState,
      detail: currentTurnDetail,
      tone: "danger",
      source: "Current turn"
    };
  }

  if (["approval_required", "needs_confirmation"].includes(currentTurnState)) {
    return {
      title: "Latest blocker",
      value: currentTurnState,
      detail: currentTurnDetail,
      tone: "warning",
      source: "Current turn"
    };
  }

  const browserContext = readBrowserContextSummary(snapshot);
  if (browserContext.tone === "danger" || browserContext.tone === "warning") {
    return {
      title: "Latest blocker",
      value: browserContext.state,
      detail: browserContext.nextAction ?? browserContext.reason,
      tone: browserContext.tone,
      source: "Browser Context"
    };
  }

  const visibleAlert = snapshot.alerts.find((alert) => readString(alert.severity) === "error")
    ?? snapshot.alerts.find((alert) => readString(alert.severity) === "warning");
  if (visibleAlert) {
    return {
      title: "Latest blocker",
      value: readString(visibleAlert.code) ?? readString(visibleAlert.severity) ?? "alert",
      detail: readString(visibleAlert.message) ?? "Review dashboard alert.",
      tone: readAlertTone(visibleAlert),
      source: "Dashboard alert"
    };
  }

  const readiness = readReadinessSummary(snapshot);
  if (readiness.tone !== "success") {
    return {
      title: "Latest blocker",
      value: readiness.label,
      detail: readiness.detail,
      tone: readiness.tone,
      source: "Readiness"
    };
  }

  return {
    title: "Latest signal",
    value: currentTurnState,
    detail: readLatestMessage(snapshot),
    tone: "success",
    source: "Current turn"
  };
}

function readCurrentTurnDetail(snapshot: DashboardSnapshot): string {
  const error = readRecord(snapshot.currentTurn.error);
  return readString(error?.message)
    ?? readString(snapshot.currentTurn.error)
    ?? readString(snapshot.currentTurn.latestMessage)
    ?? readString(snapshot.currentTurn.message)
    ?? readString(snapshot.currentTurn.command)
    ?? readLatestMessage(snapshot);
}

export function readNextAction(snapshot: DashboardSnapshot): DashboardNextAction {
  const currentTurnState = readString(snapshot.currentTurn.state) ?? "";
  const approvalState = readString(snapshot.currentTurn.approvalState) ?? "";
  if (
    currentTurnState.includes("approval")
    || approvalState === "pending"
    || snapshot.currentTurn.approvalRequired === true
  ) {
    return {
      title: "Review pending approval",
      detail: readString(snapshot.currentTurn.command)
        ?? readLatestMessage(snapshot),
      tone: "warning",
      source: "Current turn"
    };
  }

  const alertWithNextAction = snapshot.alerts.find((alert) => readString(alert.nextAction));
  if (alertWithNextAction) {
    return {
      title: readAlertActionTitle(alertWithNextAction),
      detail: readString(alertWithNextAction.nextAction) ?? readString(alertWithNextAction.message) ?? "Review dashboard alert.",
      tone: readAlertTone(alertWithNextAction),
      source: "Dashboard alert"
    };
  }

  const visibleAlert = snapshot.alerts.find((alert) => readString(alert.severity) === "error")
    ?? snapshot.alerts.find((alert) => readString(alert.severity) === "warning")
    ?? snapshot.alerts[0];
  if (visibleAlert) {
    return {
      title: readAlertActionTitle(visibleAlert),
      detail: readString(visibleAlert.message) ?? "Review dashboard alert.",
      tone: readAlertTone(visibleAlert),
      source: "Dashboard alert"
    };
  }

  const chromeControl = readChromeControlState(snapshot);
  if (chromeControl.browserContext.tone !== "success" && chromeControl.browserContext.nextAction) {
    return {
      title: "Prepare Browser Context",
      detail: chromeControl.browserContext.nextAction,
      tone: chromeControl.browserContext.tone,
      source: "Browser Context"
    };
  }

  if (chromeControl.tone !== "success" && chromeControl.nextAction) {
    return {
      title: "Prepare browser control",
      detail: chromeControl.nextAction,
      tone: chromeControl.tone,
      source: "Browser"
    };
  }

  const readinessState = readString(snapshot.operatorReadiness.state) ?? "unknown";
  if (readinessState === "ready") {
    return {
      title: "Start a Computer Use turn",
      detail: readLatestMessage(snapshot),
      tone: "success",
      source: "Ready"
    };
  }

  return {
    title: readinessState === "blocked" ? "Resolve readiness blockers" : "Collect readiness signals",
    detail: "Review readiness checks before starting the next turn.",
    tone: readinessState === "blocked" ? "danger" : "warning",
    source: "Readiness"
  };
}

function createPermissionStatus(label: string, value: unknown): DashboardStatusItem {
  const state = readString(value) ?? "unknown";

  return {
    label,
    value: state.replaceAll("-", " "),
    tone: state === "granted" ? "success" : state === "denied" ? "danger" : "warning"
  };
}

function formatMonitorInterval(intervalMs: number | undefined): string {
  if (!intervalMs) {
    return "manual";
  }

  const minutes = Math.round(intervalMs / 60_000);
  if (minutes < 60) {
    return `every ${minutes}m`;
  }

  const hours = Math.round(minutes / 60);
  return `every ${hours}h`;
}

function readAutomationSchedulerSummary(scheduler: Record<string, unknown> | undefined): DashboardAutomationSchedulerView {
  const state = readString(scheduler?.state) === "active" ? "active" : "inactive";
  const scope = readString(scheduler?.scope) ?? "app-process";
  const activeTimerCount = readNumber(scheduler?.activeTimerCount) ?? 0;
  const startedAt = readString(scheduler?.startedAt);
  const reason = readString(scheduler?.reason);
  const timerLabel = `${activeTimerCount} ${activeTimerCount === 1 ? "timer" : "timers"}`;
  const detailParts = [
    `${scope} scheduler`,
    timerLabel,
    ...(state === "active" && startedAt ? [`started ${startedAt}`] : []),
    ...(state === "inactive" && reason ? [reason] : [])
  ];

  return {
    state,
    label: `scheduler ${state}`,
    detail: detailParts.join(" · "),
    tone: state === "active" ? "success" : "warning",
    scope,
    activeTimerCount,
    mutatesSession: false
  };
}

function readAutomationMonitorTone(status: string): Tone {
  if (status === "observing") {
    return "success";
  }
  if (status === "blocked" || status === "error") {
    return "danger";
  }
  if (status === "needs_attention" || status === "idle" || status === "scheduler_inactive") {
    return "warning";
  }
  return "neutral";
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

function readAlertActionTitle(alert: Record<string, unknown>): string {
  const code = readString(alert.code) ?? "";
  if (code.endsWith("-missing")) {
    return `Grant ${titleize(code.replace(/-missing$/, ""))}`;
  }
  if (code.startsWith("page-control")) {
    return "Prepare Browser Control";
  }
  if (code.startsWith("chrome-extension")) {
    return "Connect Chrome Extension";
  }
  if (code.startsWith("chrome-native-host")) {
    return "Repair Chrome Native Host";
  }
  if (code.startsWith("desktop")) {
    return "Unlock Desktop Session";
  }
  if (code.startsWith("finder")) {
    return "Grant Finder Automation";
  }
  if (code.startsWith("runtime-snapshot")) {
    return "Repair Runtime State";
  }

  return "Review Dashboard Alert";
}

function titleize(value: string): string {
  return value
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function readNestedString(record: Record<string, unknown>, keys: string[]): string | undefined {
  let current: unknown = record;
  for (const key of keys) {
    current = readRecord(current)?.[key];
  }

  return readString(current);
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function readRecordArray(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value)
    ? value
      .map((item) => readRecord(item))
      .filter((item): item is Record<string, unknown> => Boolean(item))
    : [];
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value
    : undefined;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function readStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}
