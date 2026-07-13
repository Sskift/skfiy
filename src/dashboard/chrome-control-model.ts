import type { DashboardSnapshot } from "./contracts";
import type { DashboardCommandHint, DashboardStatusItem, Tone } from "./model-types";

export interface DashboardChromeSetupGuideSummary {
  source: string;
  nativeHostState: string;
  liveConnectionState: string;
  nextActions: string[];
  commands: DashboardCommandHint[];
}

export interface DashboardChromeHostPolicySummary {
  state: string;
  reason?: string;
  source?: string;
  updatedAt?: string;
  defaultMode: string;
  entries: string[];
  items: DashboardStatusItem[];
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
  const chromeArtifact = findSmokeArtifact(snapshot, "chrome");
  const pageControl = readRecord(extension?.pageControl)
    ?? readRecord(chromeArtifact?.pageControl);
  const activeTab = readRecord(pageControl?.activeTab);
  const capabilities = readRecord(pageControl?.capabilities);
  const contentScript = readRecord(pageControl?.contentScript);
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
  const tabDiscovery = readChromeTabDiscoverySummary(extension, chromeArtifact);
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
    screenshotLane,
    tabDiscoveryLabel: tabDiscovery.label,
    tabDiscoveryReason: tabDiscovery.reason,
    browserContext,
    browserContextAccessSteps,
    hostPolicy
  };
}

export function readChromeControlCommandHints(
  chromeControl: DashboardChromeControlState
): DashboardCommandHint[] {
  const extensionId = chromeControl.extensionId;
  const targetTabId = Number.isInteger(chromeControl.tabId) ? chromeControl.tabId : undefined;
  if (
    !extensionId
    || targetTabId === undefined
  ) {
    return [];
  }

  const commandHints: DashboardCommandHint[] = [];
  if (chromeControl.browserContextAccessSteps.some((step) => step.id === "open-skfiy-chrome-popup")) {
    commandHints.push({
      id: "open-popup",
      label: "Open access page",
      command: `POST /api/chrome-control-action ${JSON.stringify({
        action: "open-popup",
        extensionId,
        targetTabId
      })}`,
      mutates: true
    });
  }

  if (!chromeControl.actionable) {
    return commandHints;
  }

  const commandFor = (action: string) =>
    `./dist/skfiy chrome ${action} --extension-id ${extensionId} --target-tab-id ${targetTabId}`;

  commandHints.push(
    {
      id: "observe",
      label: "Observe current page",
      command: `${commandFor("observe")} --json`,
      mutates: false
    },
    {
      id: "screenshot",
      label: "Screenshot current page",
      command: `${commandFor("screenshot")} --json`,
      mutates: false
    },
    {
      id: "click",
      label: "Click confirmed selector",
      command: `${commandFor("click")} --selector <selector> --json`,
      mutates: true
    },
    {
      id: "fill",
      label: "Fill approved field",
      command: `${commandFor("fill")} --selector <selector> --text <text> --json`,
      mutates: true
    },
    {
      id: "submit",
      label: "Submit approved test form",
      command: `${commandFor("submit")} --selector form --confirmed --json`,
      mutates: true
    },
    {
      id: "scroll",
      label: "Scroll current page",
      command: `${commandFor("scroll")} --dy 600 --json`,
      mutates: true
    }
  );
  return commandHints;
}

export function readChromeSetupGuideSummary(snapshot: DashboardSnapshot): DashboardChromeSetupGuideSummary {
  const extension = readRecord(snapshot.runtimeHealth.extension) ?? {};
  const nativeHost = readRecord(snapshot.runtimeHealth.nativeHost) ?? {};
  const chromeArtifact = findSmokeArtifact(snapshot, "chrome");
  const runtimeGuide = readChromeSetupGuide(readRecord(extension.setupGuide), "runtime");
  const nativeHostGuide = readChromeSetupGuide(readRecord(nativeHost.setupGuide), "native-host");
  const artifactGuide = readChromeSetupGuide(readRecord(chromeArtifact?.setupGuide), "smoke-artifact");
  const guide = runtimeGuide ?? nativeHostGuide ?? artifactGuide;
  const nativeHostState = readString(nativeHost.state) ?? "unknown";
  const liveConnectionState = readString(extension.liveConnection)
    ?? readNestedString(extension, ["connection", "liveConnection"])
    ?? readNestedString(extension, ["connection", "state"])
    ?? (readString(extension.state) === "connected" ? "connected" : undefined)
    ?? "unknown";
  const extensionId = readChromeExtensionId(extension, nativeHost) ?? "<extension-id>";

  return {
    source: guide?.source ?? "derived",
    nativeHostState,
    liveConnectionState,
    nextActions: guide?.nextActions.length
      ? guide.nextActions
      : createDefaultChromeSetupNextActions(nativeHostState, liveConnectionState, chromeArtifact),
    commands: guide?.commands.length
      ? guide.commands
      : createDefaultChromeSetupCommands(extensionId)
  };
}

function readChromeSetupGuide(
  guide: Record<string, unknown> | undefined,
  source: DashboardChromeSetupGuideSummary["source"]
): Pick<DashboardChromeSetupGuideSummary, "source" | "nextActions" | "commands"> | undefined {
  if (!guide) {
    return undefined;
  }

  const nextActions = readChromeSetupActionTexts(guide.nextActions);
  const commands = dedupeChromeSetupCommands([
    ...readChromeSetupCommands(guide.commands),
    ...readChromeSetupCommands(guide.copyableCommands),
    ...readChromeNamedSetupCommands(guide)
  ]);
  if (nextActions.length === 0 && commands.length === 0) {
    return undefined;
  }

  return {
    source,
    nextActions,
    commands
  };
}

function readChromeSetupActionTexts(value: unknown): string[] {
  return (Array.isArray(value) ? value : [])
    .flatMap((entry) => {
      if (typeof entry === "string") {
        return [entry];
      }

      const record = readRecord(entry);
      if (!record) {
        return [];
      }

      const command = Array.isArray(record.command)
        ? formatChromeSetupCommandParts(record.command)
        : readString(record.copyText);
      const text = readString(record.title)
        ?? readString(record.guidance)
        ?? readString(record.nextAction)
        ?? readString(record.reason)
        ?? readString(record.copyText);
      if (text && command && text !== command) {
        return [`${text} ${command}`];
      }
      if (text) {
        return [text];
      }
      return command ? [command] : [];
    });
}

function readChromeSetupCommands(value: unknown): DashboardCommandHint[] {
  if (Array.isArray(value)) {
    if (value.every((entry) => typeof entry === "string")) {
      return normalizeChromeSetupCommand(value, "command");
    }

    return value.flatMap((entry, index) => normalizeChromeSetupCommand(entry, `command-${index + 1}`));
  }

  const record = readRecord(value);
  if (!record) {
    return [];
  }

  return Object.entries(record).flatMap(([key, entry]) =>
    normalizeChromeSetupCommand(entry, key)
  );
}

function readChromeNamedSetupCommands(guide: Record<string, unknown>): DashboardCommandHint[] {
  return [
    ["install-host", guide.installHostCommand],
    ["status", guide.verifyStatusCommand],
    ["smoke", guide.smokeCommand]
  ].flatMap(([id, value]) => normalizeChromeSetupCommand(value, String(id)));
}

function normalizeChromeSetupCommand(value: unknown, idHint: string): DashboardCommandHint[] {
  const id = normalizeChromeSetupCommandId(idHint);
  if (typeof value === "string") {
    return createChromeSetupCommandHint(id, readChromeSetupCommandLabel(id), value);
  }
  if (Array.isArray(value) && value.every((entry) => typeof entry === "string")) {
    return createChromeSetupCommandHint(id, readChromeSetupCommandLabel(id), formatChromeSetupCommandParts(value));
  }

  const record = readRecord(value);
  if (!record) {
    return [];
  }

  const command = readString(record.copyText)
    ?? readString(record.commandText)
    ?? readString(record.commandLine)
    ?? readChromeSetupCommandFromRecord(record)
    ?? readString(record.command ?? record.value);
  if (!command) {
    return [];
  }

  return createChromeSetupCommandHint(
    normalizeChromeSetupCommandId(readString(record.id) ?? idHint),
    readString(record.label) ?? readChromeSetupCommandLabel(id),
    command,
    readBoolean(record.mutates)
  );
}

function readChromeSetupCommandFromRecord(record: Record<string, unknown>): string | undefined {
  const command = readString(record.command);
  const args = readStringArray(record.args);
  if (!command || args.length === 0) {
    return undefined;
  }

  return formatChromeSetupCommandParts([command, ...args]);
}

function createChromeSetupCommandHint(
  id: string,
  label: string,
  command: string,
  explicitMutates?: boolean
): DashboardCommandHint[] {
  const normalizedCommand = normalizeDefaultSmokeCommand(command, id);
  if (!normalizedCommand) {
    return [];
  }

  return [{
    id,
    label,
    command: normalizedCommand,
    mutates: explicitMutates ?? (id === "install-host" || normalizedCommand.includes(" install-host "))
  }];
}

function dedupeChromeSetupCommands(commands: DashboardCommandHint[]): DashboardCommandHint[] {
  const seen = new Set<string>();
  const deduped: DashboardCommandHint[] = [];
  for (const command of commands) {
    const key = `${command.id}\n${command.command}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(command);
  }

  return deduped;
}

function formatChromeSetupCommandParts(parts: unknown[]): string {
  return parts.map((part) => {
    const text = String(part);
    return /^[A-Za-z0-9_./:=@%+-]+$/.test(text) ? text : JSON.stringify(text);
  }).join(" ");
}

function normalizeDefaultSmokeCommand(command: string, id: string): string {
  const trimmed = command.trim();
  const isSmokeCommand = id === "smoke"
    || /\bsmoke:chrome\b/u.test(trimmed)
    || /\bsmoke\s+chrome\b/u.test(trimmed);
  if (!isSmokeCommand) {
    return trimmed;
  }

  return trimmed
    .replace(/\s+--output(?:=|\s+)(?:"[^"]+"|'[^']+'|\S+)/gu, "")
    .replace(/\s+--\s*$/u, "")
    .trim();
}

function createDefaultChromeSetupCommands(extensionId: string): DashboardCommandHint[] {
  return [
    {
      id: "install-host",
      label: "Install host",
      command: `skfiy chrome install-host --extension-id ${extensionId}`,
      mutates: true
    },
    {
      id: "status",
      label: "Status",
      command: `skfiy chrome status --json --extension-id ${extensionId}`,
      mutates: false
    },
    {
      id: "smoke",
      label: "Smoke",
      command: "npm run smoke:chrome",
      mutates: false
    }
  ];
}

function createDefaultChromeSetupNextActions(
  nativeHostState: string,
  liveConnectionState: string,
  chromeArtifact: Record<string, unknown> | undefined
): string[] {
  if (nativeHostState !== "installed") {
    return ["Install or repair the Chrome Native Messaging host from the packaged skfiy binary."];
  }
  if (liveConnectionState !== "connected") {
    return ["Refresh the installed extension heartbeat, then rerun Chrome status."];
  }
  if (readString(chromeArtifact?.result) !== "passed") {
    return ["Run the Chrome smoke with the default output-free command."];
  }

  return [];
}

function normalizeChromeSetupCommandId(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    || "command";
}

function readChromeSetupCommandLabel(idHint: string): string {
  const id = normalizeChromeSetupCommandId(idHint);
  if (id === "install-host") {
    return "Install host";
  }
  if (id === "status") {
    return "Status";
  }
  if (id === "smoke") {
    return "Smoke";
  }

  return id
    .split("-")
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ")
    || "Command";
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
      label: "Open skfiy Chrome popup",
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

function readChromeTabDiscoverySummary(
  extension: Record<string, unknown> | undefined,
  chromeArtifact: Record<string, unknown> | undefined
): {
  label: string;
  reason?: string;
} {
  const candidate = [
    readRecord(extension?.tabDiscovery),
    readRecord(extension?.pageTabs),
    readRecord(chromeArtifact?.tabDiscovery),
    readRecord(chromeArtifact?.pageTabs)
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
  const source = formatChromeHostPolicySource(hostPolicy);
  const updatedAt = readString(hostPolicy?.updatedAt);
  const defaultMode = readString(policy?.defaultMode) ?? "ask";
  const tone = state === "invalid" ? "danger" : state === "configured" ? "success" : "warning";

  return {
    state,
    reason: readString(hostPolicy?.reason),
    source,
    updatedAt,
    defaultMode,
    entries,
    items: createChromeHostPolicyItems({ policy, state, source, updatedAt, defaultMode, entries, tone }),
    tone
  };
}

function createChromeHostPolicyItems({
  policy,
  state,
  source,
  updatedAt,
  defaultMode,
  entries,
  tone
}: {
  policy: Record<string, unknown> | undefined;
  state: string;
  source?: string;
  updatedAt?: string;
  defaultMode: string;
  entries: string[];
  tone: Tone;
}): DashboardStatusItem[] {
  const alwaysAllowedHosts = readStringArray(policy?.allowedHosts);
  const currentTurnHosts = readStringArray(policy?.currentTurnAllowedHosts);
  const blockedHosts = readStringArray(policy?.blockedHosts);

  return [
    createStatusItem("chrome policy", state, tone),
    createStatusItem("source", source ?? "unknown"),
    createStatusItem("updated", updatedAt ?? "unknown"),
    createStatusItem("entries", formatStringList(entries)),
    createStatusItem("default", defaultMode),
    createStatusItem("always allow", formatStringList(alwaysAllowedHosts), alwaysAllowedHosts.length > 0 ? "success" : "neutral"),
    createStatusItem("current turn", formatStringList(currentTurnHosts), currentTurnHosts.length > 0 ? "warning" : "neutral"),
    createStatusItem("blocked", formatStringList(blockedHosts), blockedHosts.length > 0 ? "danger" : "neutral"),
    createStatusItem("endpoint", "/api/chrome-host-policy")
  ];
}

function formatChromeHostPolicySource(hostPolicy: Record<string, unknown> | undefined): string | undefined {
  const source = readString(hostPolicy?.source);
  if (source) {
    return formatChromeHostPolicySourceValue(source);
  }

  const policyPath = readString(hostPolicy?.path);
  if (!policyPath) {
    return undefined;
  }

  return formatChromeHostPolicySourceValue(policyPath);
}

function formatChromeHostPolicySourceValue(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "unknown";
  }

  if (!/[\\/]/.test(trimmed) && !trimmed.startsWith("~")) {
    return trimmed;
  }

  return trimmed.split(/[\\/]/).filter(Boolean).at(-1) ?? "local policy file";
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


function findSmokeArtifact(
  snapshot: DashboardSnapshot,
  target: string
): Record<string, unknown> | undefined {
  return readRecordArray(snapshot.smokeEvidence.artifacts)
    .find((artifact) => readString(artifact.target) === target);
}

function createStatusItem(label: string, value: unknown, tone: Tone = "neutral"): DashboardStatusItem {
  return {
    label,
    value: formatStatusValue(value),
    tone
  };
}

function formatStatusValue(value: unknown): string {
  if (typeof value === "string" && value.trim().length > 0) {
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === "boolean") {
    return value ? "yes" : "no";
  }
  return "unknown";
}

function formatStringList(values: string[]): string {
  return values.length > 0 ? values.join(", ") : "none";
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

function readBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function readStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}
