import {
  createBrowserPageContextFromConnection,
  normalizeBrowserPageContext
} from "./browser-page-context.js";
import {
  readNonEmptyStringValue,
  readRecord
} from "./dashboard-record-utils.js";

export function readDashboardPageControlEvidence(
  runtimeHealth: Record<string, unknown>,
  artifacts: Array<Record<string, unknown>>
): Record<string, unknown> {
  return readDashboardPageControlFromRuntime(runtimeHealth)
    ?? createDashboardPageControlSummary(
      readRecord(artifacts.find((artifact) => artifact.target === "chrome")?.pageControl),
      "chrome-smoke"
    )
    ?? createDashboardPageControlNotProbed();
}

export function readDashboardBrowserContextEvidence(
  runtimeHealth: Record<string, unknown>,
  artifacts: Array<Record<string, unknown>>
): Record<string, unknown> {
  const runtimeContext = readDashboardBrowserContextFromRuntime(runtimeHealth);
  if (runtimeContext) {
    return runtimeContext;
  }

  const artifact = artifacts.find((candidate) => candidate.target === "chrome");
  const artifactContext = readDashboardBrowserContextFromChromeArtifact(readRecord(artifact));
  if (artifactContext) {
    return artifactContext;
  }

  return createDashboardBrowserContextSummary(normalizeBrowserPageContext(undefined), "dashboard-empty")
    ?? createDashboardBrowserContextMissingSummary("dashboard-empty");
}

function readDashboardBrowserContextFromRuntime(
  runtimeHealth: Record<string, unknown>
): Record<string, unknown> | undefined {
  const extension = readRecord(runtimeHealth.extension);
  const connection = readRecord(extension?.connection);
  const directContext = createDashboardBrowserContextSummary(
    readRecord(extension?.browserContext) ?? readRecord(connection?.browserContext),
    "runtime-health"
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
  }), "runtime-health");
}

function readDashboardBrowserContextFromChromeArtifact(
  artifact: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!artifact) {
    return undefined;
  }

  return [
    readRecord(artifact.browserContext),
    readRecord(readRecord(artifact.extension)?.browserContext),
    readRecord(readRecord(artifact.installedExtensionRun)?.browserContext),
    readDashboardBrowserContextFromInstalledActionRun(readRecord(artifact.installedExtensionActionRun))
  ].reduce<Record<string, unknown> | undefined>((summary, candidate) =>
    summary ?? createDashboardBrowserContextSummary(candidate, "chrome-smoke"),
  undefined);
}

function readDashboardBrowserContextFromInstalledActionRun(
  run: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  const observeRun = readRecord(run?.finalObserveRun) ?? readRecord(run?.observeRun);
  const connection = readRecord(observeRun?.extensionConnection);
  if (!connection) {
    return undefined;
  }

  return createDashboardBrowserContextSummary(
    createBrowserPageContextFromConnection(connection),
    "chrome-smoke"
  );
}

export function createDashboardBrowserContextSummary(
  raw: unknown,
  source: string
): Record<string, unknown> | undefined {
  if (!readRecord(raw)) {
    return undefined;
  }

  const context = normalizeBrowserPageContext(raw);
  return {
    schemaVersion: 1,
    state: context.state,
    source,
    ...(context.url ? { url: context.url } : {}),
    ...(context.title ? { title: context.title } : {}),
    ...(context.observedAt ? { observedAt: context.observedAt } : {}),
    ...(context.reason ? { reason: context.reason } : {}),
    ...(context.nextAction ? { nextAction: context.nextAction } : {})
  };
}

function createDashboardBrowserContextMissingSummary(source: string): Record<string, unknown> {
  return {
    schemaVersion: 1,
    state: "missing",
    source,
    reason: "Chrome page context has not been observed yet.",
    nextAction: "Open an http or https page in Chrome and refresh the skfiy extension."
  };
}

function readDashboardPageControlFromRuntime(
  runtimeHealth: Record<string, unknown>
): Record<string, unknown> | undefined {
  const extension = readRecord(runtimeHealth.extension);
  if (!extension) {
    return undefined;
  }

  return readDashboardPageControlFromCandidates([
    readRecord(extension.pageControl),
    readRecord(readRecord(extension.connection)?.pageControl),
    readDashboardPageControlFromDiagnostics(readRecord(extension.diagnostics)),
    readRecord(readRecord(extension.currentTab)?.pageControl),
    readRecord(readRecord(extension.session)?.pageControl)
  ], "runtime-health");
}

export function readDashboardPageControlFromDiagnostics(
  diagnostics: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  return readRecord(diagnostics?.pageControl)
    ?? readRecord(readRecord(diagnostics?.currentTab)?.pageControl)
    ?? readRecord(readRecord(diagnostics?.session)?.pageControl);
}

export function readDashboardPageControlFromCandidates(
  candidates: unknown[],
  source: string
): Record<string, unknown> | undefined {
  for (const candidate of candidates) {
    const pageControl = createDashboardPageControlSummary(readRecord(candidate), source);
    if (pageControl) {
      return pageControl;
    }
  }

  return undefined;
}

export function createDashboardPageControlSummary(
  pageControl: Record<string, unknown> | undefined,
  source: string
): Record<string, unknown> | undefined {
  if (!pageControl) {
    return undefined;
  }

  const state = readNonEmptyStringValue(pageControl.state) ?? "not-probed";
  const capabilities = readDashboardPageControlCapabilities(readRecord(pageControl.capabilities));
  const activeTab = readDashboardPageControlActiveTab(readRecord(pageControl.activeTab));
  const contentScript = readDashboardPageControlContentScript(readRecord(pageControl.contentScript));
  const blockers = readDashboardPageControlBlockers(pageControl.blockers);
  const counts = readDashboardPageControlCounts(readRecord(pageControl.counts));
  const reason = readNonEmptyStringValue(pageControl.reason)
    ?? readNonEmptyStringValue(blockers[0]?.message)
    ?? readNonEmptyStringValue(blockers[0]?.reason)
    ?? (state === "not-probed" ? "Chrome pageControl readiness has not been probed yet." : undefined);
  const nextAction = readDashboardPageControlOperatorNextAction(pageControl, state, blockers)
    ?? readNonEmptyStringValue(pageControl.nextAction)
    ?? readNonEmptyStringValue(pageControl.guidance)
    ?? readDashboardPageControlNextAction(state, capabilities, contentScript, blockers);

  return {
    schemaVersion: typeof pageControl.schemaVersion === "number" ? pageControl.schemaVersion : 1,
    state,
    source: source === "chrome-smoke"
      ? readNonEmptyStringValue(pageControl.source) ?? source
      : source,
    capable: typeof pageControl.capable === "boolean"
      ? pageControl.capable
      : isDashboardPageControlCapable(state, capabilities),
    reason: reason ?? "Chrome pageControl readiness has not reported a reason.",
    ...(nextAction ? { nextAction } : {}),
    ...(activeTab ? { activeTab } : {}),
    ...(contentScript ? { contentScript } : {}),
    capabilities,
    ...(blockers.length > 0 ? { blockers } : {}),
    ...(counts ? { counts } : {}),
    ...(typeof pageControl.observedAt === "string" ? { observedAt: pageControl.observedAt } : {})
  };
}

function createDashboardPageControlNotProbed(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    state: "not-probed",
    source: "dashboard-empty",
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
    ...(Number.isInteger(activeTab.windowId) ? { windowId: activeTab.windowId } : {}),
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
    ...(typeof contentScript.state === "string" ? { state: contentScript.state } : {}),
    ...(typeof contentScript.reason === "string" ? { reason: contentScript.reason } : {}),
    ...(typeof contentScript.lastError === "string" ? { lastError: contentScript.lastError } : {})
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

function readDashboardPageControlCounts(
  counts: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!counts) {
    return undefined;
  }

  const summary = [
    "interactiveElements",
    "forms",
    "fillableForms",
    "sensitiveForms"
  ].reduce<Record<string, unknown>>((record, key) => {
    if (Number.isFinite(counts[key])) {
      record[key] = counts[key];
    }
    return record;
  }, {});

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

function readDashboardPageControlOperatorNextAction(
  pageControl: Record<string, unknown>,
  state: string,
  blockers: Array<Record<string, string>>
): string | undefined {
  const reportedNextAction = readNonEmptyStringValue(pageControl.nextAction);

  if (!reportedNextAction) {
    return undefined;
  }
  if (!isDashboardPageControlMachineNextAction(reportedNextAction)) {
    return reportedNextAction;
  }

  const activeTab = readRecord(pageControl.activeTab);
  const chromeHostPermission = readRecord(pageControl.chromeHostPermission);
  const chromeCapturePermission = readRecord(pageControl.chromeCapturePermission);
  const blockerCodes = blockers.map((blocker) => blocker.code).filter(Boolean);
  const host = readNonEmptyStringValue(activeTab?.host)
    ?? readNonEmptyStringValue(chromeHostPermission?.host)
    ?? readDashboardHostFromPermissionOrigin(readNonEmptyStringValue(chromeHostPermission?.origin));
  const chromeHostOrigins = readDashboardStringArray(chromeHostPermission?.origins);
  const chromeCaptureOrigins = readDashboardStringArray(chromeCapturePermission?.origins);
  const chromePopupGrantOrigins = [
    ...(reportedNextAction === "grant_chrome_host_permission"
      || readNonEmptyStringValue(chromeHostPermission?.state) === "missing"
      || blockerCodes.includes("chrome_host_permission_missing")
      ? [chromeHostOrigins[0] ?? readNonEmptyStringValue(chromeHostPermission?.origin) ?? "the active page"]
      : []),
    ...(reportedNextAction === "grant_chrome_capture_permission"
      || readNonEmptyStringValue(chromeCapturePermission?.state) === "missing"
      || blockerCodes.includes("chrome_capture_permission_missing")
      ? [chromeCaptureOrigins[0] ?? "<all_urls>"]
      : [])
  ].filter((origin, index, origins) => origins.indexOf(origin) === index);
  const actions: string[] = [];

  if (state === "ready") {
    return "Chrome pageControl is ready for the current page.";
  }
  if (
    reportedNextAction === "allow_host"
    || state === "blocked_by_host_policy"
    || blockerCodes.includes("blocked_by_host_policy")
  ) {
    actions.push(host
      ? `Run \`${formatDashboardCommandLine(["skfiy", "chrome", "policy", "set", "--host", host, "--action", "allow-current-turn"])}\` or approve the host in Dashboard Chrome policy.`
      : "Allow the current host in Dashboard Chrome policy.");
  }
  if (chromePopupGrantOrigins.length > 0) {
    actions.push(
      `Open Dashboard > Browser and click Open access page, then click Grant ${chromePopupGrantOrigins.join(" + ")} and observe.`
    );
    actions.push(
      `Open the skfiy extension popup and click Grant ${chromePopupGrantOrigins.join(" + ")} and observe.`
    );
  }
  if (actions.length === 0) {
    actions.push("Refresh the skfiy Chrome extension and rerun diagnostics.");
  }

  return actions.join(" ");
}

function isDashboardPageControlMachineNextAction(value: string): boolean {
  return value === "allow_host"
    || value === "grant_chrome_host_permission"
    || value === "grant_chrome_capture_permission"
    || value === "send_page_action";
}

function readDashboardHostFromPermissionOrigin(origin: string | undefined): string | undefined {
  if (!origin) {
    return undefined;
  }

  try {
    return new URL(origin).host || undefined;
  } catch {
    return undefined;
  }
}

function readDashboardStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

function formatDashboardCommandLine(commandLine: string[]): string {
  return commandLine.map(formatDashboardCommandArg).join(" ");
}

function formatDashboardCommandArg(arg: string): string {
  return /^[A-Za-z0-9_./:@%#{}=-]+$/.test(arg)
    ? arg
    : JSON.stringify(arg);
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

export function isDashboardPageControlPolicyBlocked(
  pageControl: Record<string, unknown>
): boolean {
  const state = typeof pageControl.state === "string" ? pageControl.state : "";
  const blockerCodes = Array.isArray(pageControl.blockers)
    ? pageControl.blockers
      .map((blocker) => readRecord(blocker)?.code)
      .filter((code): code is string => typeof code === "string")
    : [];

  return state === "blocked_by_host_policy"
    || state === "blocked_by_chrome_host_permission"
    || blockerCodes.includes("blocked_by_host_policy")
    || blockerCodes.includes("blocked_by_chrome_host_permission");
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
