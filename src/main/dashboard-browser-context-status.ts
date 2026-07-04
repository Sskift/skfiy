import {
  createBrowserPageContextFromConnection,
  normalizeBrowserPageContext
} from "./browser-page-context.js";
import {
  readNonEmptyStringValue,
  readRecord
} from "./record-utils.js";
import {
  readChromePageControlOperatorNextAction as readDashboardPageControlOperatorNextAction
} from "../shared/chrome-page-control.js";

export {
  isChromePageControlPolicyBlocked as isDashboardPageControlPolicyBlocked,
  isChromePageControlUnsupportedPage as isDashboardPageControlUnsupportedPage,
  readChromePageControlBlockerCodes as readDashboardPageControlBlockerCodes,
  readChromePageControlOperatorNextAction as readDashboardPageControlOperatorNextAction
} from "../shared/chrome-page-control.js";

export function readDashboardPageControlStatus(
  runtimeHealth: Record<string, unknown>
): Record<string, unknown> {
  return readDashboardPageControlFromRuntime(runtimeHealth)
    ?? createDashboardPageControlNotProbed();
}

export function readDashboardBrowserContextStatus(
  runtimeHealth: Record<string, unknown>
): Record<string, unknown> {
  const runtimeContext = readDashboardBrowserContextFromRuntime(runtimeHealth);
  if (runtimeContext) {
    return runtimeContext;
  }

  const context = normalizeBrowserPageContext(undefined);
  return {
    schemaVersion: 1,
    state: readDashboardBrowserContextProductState(context.state),
    reason: context.reason,
    nextAction: context.nextAction
  };
}

function readDashboardBrowserContextFromRuntime(
  runtimeHealth: Record<string, unknown>
): Record<string, unknown> | undefined {
  const extension = readRecord(runtimeHealth.extension);
  const connection = readRecord(extension?.connection);
  const directContext = createDashboardBrowserContextSummary(
    readRecord(extension?.browserContext) ?? readRecord(connection?.browserContext)
  );
  if (directContext) {
    return directContext;
  }

  if (!extension && !connection) {
    return undefined;
  }

  return createDashboardBrowserContextSummary(createBrowserPageContextFromConnection({
    state: readNonEmptyStringValue(connection?.state)
      ?? readNonEmptyStringValue(extension?.liveConnection)
      ?? readNonEmptyStringValue(extension?.state),
    observedAt: readNonEmptyStringValue(connection?.observedAt),
    reason: readNonEmptyStringValue(connection?.reason) ?? readNonEmptyStringValue(extension?.reason),
    pageControl: readRecord(extension?.pageControl) ?? readRecord(connection?.pageControl),
    pageObservation: readRecord(extension?.pageObservation) ?? readRecord(connection?.pageObservation),
    latestCommand: readRecord(extension?.latestCommand) ?? readRecord(connection?.latestCommand)
  }));
}

export function createDashboardBrowserContextSummary(
  raw: unknown
): Record<string, unknown> | undefined {
  if (!readRecord(raw)) {
    return undefined;
  }

  const context = normalizeBrowserPageContext(raw);
  return {
    schemaVersion: 1,
    state: readDashboardBrowserContextProductState(context.state),
    ...(context.url ? { url: context.url } : {}),
    ...(context.title ? { title: context.title } : {}),
    ...(context.reason ? { reason: context.reason } : {}),
    ...(context.nextAction ? { nextAction: context.nextAction } : {})
  };
}

function readDashboardBrowserContextProductState(state: string): string {
  if (state === "partial") {
    return "ready";
  }
  if (["ready", "stale", "missing", "not-probed"].includes(state)) {
    return state;
  }
  return [
    "blocked",
    "blocked_by_chrome_host_permission",
    "blocked_by_host_policy",
    "active_tab_unavailable",
    "content_script_not_loaded",
    "not_loaded",
    "sensitive-paused",
    "unavailable"
  ].includes(state) ? "blocked" : "not-probed";
}

function readDashboardPageControlFromRuntime(
  runtimeHealth: Record<string, unknown>
): Record<string, unknown> | undefined {
  const extension = readRecord(runtimeHealth.extension);
  if (!extension) {
    return undefined;
  }

  const candidate = readDashboardPageControlRecordFromExtension(
    extension,
    readRecord(extension.connection)
  );

  return candidate
    ? createDashboardPageControlSummary(candidate)
    : undefined;
}

export function readDashboardPageControlRecordFromExtension(
  extension: Record<string, unknown>,
  connection?: Record<string, unknown>
): Record<string, unknown> | undefined {
  const diagnostics = readRecord(extension.diagnostics);

  return readDashboardPageControlRecordFromCandidates([
    extension.pageControl,
    connection?.pageControl,
    diagnostics?.pageControl,
    readRecord(diagnostics?.currentTab)?.pageControl,
    readRecord(diagnostics?.session)?.pageControl,
    readRecord(extension.currentTab)?.pageControl,
    readRecord(extension.session)?.pageControl
  ]);
}

function readDashboardPageControlRecordFromCandidates(
  candidates: unknown[]
): Record<string, unknown> | undefined {
  for (const candidate of candidates) {
    const record = readRecord(candidate);
    if (record) {
      return record;
    }
  }

  return undefined;
}

export function createDashboardPageControlSummary(
  pageControl: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!pageControl) {
    return undefined;
  }

  const state = readNonEmptyStringValue(pageControl.state) ?? "not-probed";
  const capabilities = readDashboardPageControlCapabilities(readRecord(pageControl.capabilities));
  const activeTab = readDashboardPageControlActiveTab(readRecord(pageControl.activeTab));
  const contentScript = readDashboardPageControlContentScript(readRecord(pageControl.contentScript));
  const blockers = readDashboardPageControlBlockers(pageControl.blockers);
  const hostPolicy = readDashboardPageControlHostPolicy(readRecord(pageControl.hostPolicy));
  const chromeHostPermission = readDashboardPageControlPermission(readRecord(pageControl.chromeHostPermission));
  const chromeCapturePermission = readDashboardPageControlPermission(readRecord(pageControl.chromeCapturePermission));
  const reason = readNonEmptyStringValue(pageControl.reason)
    ?? readNonEmptyStringValue(blockers[0]?.message)
    ?? readNonEmptyStringValue(blockers[0]?.reason)
    ?? (state === "not-probed" ? "Chrome pageControl readiness has not been probed yet." : undefined);
  const nextAction = readDashboardPageControlOperatorNextAction(pageControl, { state })
    ?? readNonEmptyStringValue(pageControl.nextAction)
    ?? readNonEmptyStringValue(pageControl.guidance)
    ?? readDashboardPageControlNextAction(state, capabilities, contentScript, blockers);

  return {
    schemaVersion: typeof pageControl.schemaVersion === "number" ? pageControl.schemaVersion : 1,
    state,
    capable: typeof pageControl.capable === "boolean"
      ? pageControl.capable
      : isDashboardPageControlCapable(state, capabilities),
    reason: reason ?? "Chrome pageControl readiness has not reported a reason.",
    ...(nextAction ? { nextAction } : {}),
    ...(activeTab ? { activeTab } : {}),
    ...(contentScript ? { contentScript } : {}),
    ...(hostPolicy ? { hostPolicy } : {}),
    ...(chromeHostPermission ? { chromeHostPermission } : {}),
    ...(chromeCapturePermission ? { chromeCapturePermission } : {}),
    capabilities,
    ...(blockers.length > 0 ? { blockers } : {})
  };
}

function createDashboardPageControlNotProbed(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    state: "not-probed",
    capable: false,
    reason: "Chrome pageControl readiness has not been probed yet.",
    capabilities: {},
    nextAction: "Probe pageControl readiness from Chrome extension diagnostics."
  };
}

function readDashboardPageControlCapabilities(
  capabilities: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!capabilities) {
    return {};
  }

  return [
    "diagnostics",
    "observe",
    "domActions",
    "screenshot",
    "click",
    "fill",
    "submit",
    "scroll"
  ].reduce<Record<string, unknown>>((summary, key) => {
    const value = capabilities[key];
    if (typeof value === "boolean" || typeof value === "string") {
      summary[key] = value;
    }
    return summary;
  }, {});
}

function readDashboardPageControlActiveTab(
  activeTab: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!activeTab) {
    return undefined;
  }

  const summary: Record<string, unknown> = {
    ...(typeof activeTab.state === "string" ? { state: activeTab.state } : {}),
    ...(Number.isInteger(activeTab.tabId) ? { tabId: activeTab.tabId } : {}),
    ...(typeof activeTab.host === "string" ? { host: activeTab.host } : {}),
    ...(typeof activeTab.scheme === "string" ? { scheme: activeTab.scheme } : {})
  };

  return Object.keys(summary).length > 0 ? summary : undefined;
}

function readDashboardPageControlContentScript(
  contentScript: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!contentScript) {
    return undefined;
  }

  const summary: Record<string, unknown> = {
    ...(typeof contentScript.state === "string" ? { state: contentScript.state } : {})
  };

  return Object.keys(summary).length > 0 ? summary : undefined;
}

function readDashboardPageControlBlockers(value: unknown): Array<Record<string, string>> {
  return Array.isArray(value)
    ? value
      .map((entry) => readRecord(entry))
      .filter((entry): entry is Record<string, unknown> => Boolean(entry))
      .map((entry) => ({
        ...(typeof entry.code === "string" ? { code: entry.code } : {}),
        ...(typeof entry.reason === "string" ? { reason: entry.reason } : {}),
        ...(typeof entry.message === "string" ? { message: entry.message } : {})
      }))
      .filter((entry) => Object.keys(entry).length > 0)
    : [];
}

function readDashboardPageControlHostPolicy(
  hostPolicy: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!hostPolicy) {
    return undefined;
  }

  const summary: Record<string, unknown> = {
    ...(typeof hostPolicy.decision === "string" ? { decision: hostPolicy.decision } : {}),
    ...(typeof hostPolicy.reason === "string" ? { reason: hostPolicy.reason } : {})
  };

  return Object.keys(summary).length > 0 ? summary : undefined;
}

function readDashboardPageControlPermission(
  permission: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!permission) {
    return undefined;
  }

  const origins = Array.isArray(permission.origins)
    ? permission.origins.filter((origin): origin is string => typeof origin === "string" && origin.length > 0)
    : [];
  const summary: Record<string, unknown> = {
    ...(typeof permission.state === "string" ? { state: permission.state } : {}),
    ...(typeof permission.reason === "string" ? { reason: permission.reason } : {}),
    ...(typeof permission.host === "string" ? { host: permission.host } : {}),
    ...(typeof permission.origin === "string" ? { origin: permission.origin } : {}),
    ...(origins.length > 0 ? { origins } : {})
  };

  return Object.keys(summary).length > 0 ? summary : undefined;
}

function readDashboardPageControlNextAction(
  state: string,
  capabilities: Record<string, unknown>,
  contentScript: Record<string, unknown> | undefined,
  blockers: Array<Record<string, string>>
): string | undefined {
  const blockerCode = blockers[0]?.code;
  if (state === "not-probed") {
    return "Probe pageControl readiness from Chrome extension diagnostics.";
  }
  if (state === "blocked_by_host_policy" || blockerCode === "blocked_by_host_policy") {
    return "Allow the current host in dashboard Chrome policy, then rerun diagnostics.";
  }
  if (state === "blocked_by_chrome_host_permission" || blockerCode === "blocked_by_chrome_host_permission") {
    return "Grant Chrome host permission for the current page, then rerun diagnostics.";
  }
  if (
    state === "content_script_not_loaded"
    || state === "not_loaded"
    || contentScript?.state === "not_loaded"
    || contentScript?.state === "not_queried"
  ) {
    return "Reload the active page or extension so the content script can report controls.";
  }
  if (state === "unavailable" || state === "active_tab_unavailable" || blockerCode === "active_tab_unavailable") {
    return "Open an active Chrome tab and rerun extension diagnostics.";
  }
  if (!isDashboardPageControlCapable(state, capabilities)) {
    return "Restore DOM actions or screenshot capability before using pageControl.";
  }

  return undefined;
}

function isDashboardPageControlCapable(
  state: string,
  capabilities: Record<string, unknown>
): boolean {
  const hasReadyCapability = [
    capabilities.domActions,
    capabilities.screenshot,
    capabilities.click,
    capabilities.fill,
    capabilities.submit,
    capabilities.scroll
  ].some((value) => value === true || value === "background_required");

  return ["ready", "sensitive-paused", "needs_confirmation"].includes(state) && hasReadyCapability;
}

export function isDashboardPageControlUncontrollable(
  pageControl: Record<string, unknown>
): boolean {
  const state = typeof pageControl.state === "string" ? pageControl.state : "";
  const capabilities = readRecord(pageControl.capabilities) ?? {};
  const blockedStates = new Set([
    "unavailable",
    "active_tab_unavailable",
    "content_script_not_loaded",
    "not_loaded"
  ]);

  return blockedStates.has(state) || pageControl.capable === false || !isDashboardPageControlCapable(state, capabilities);
}
