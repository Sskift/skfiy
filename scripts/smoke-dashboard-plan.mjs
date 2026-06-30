import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";

export const DEFAULT_TIMEOUT_MS = 8_000;
const REQUIRED_DASHBOARD_CHROME_CONTROL_ACTIONS = ["observe", "fill", "click", "submit", "scroll"];
export const REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS = [
  "Assistant Provider",
  "Browser Context",
  "Waiting on you",
  "Knowledge graph",
  "Chrome control actions",
  "Automation monitors"
];

export function createDefaultDashboardSmokeOptions(rootDir) {
  return {
    cliPath: path.join(rootDir, "dist", "skfiy"),
    timeoutMs: DEFAULT_TIMEOUT_MS,
    outputPath: undefined,
    extensionId: undefined,
    extensionChromeAppName: undefined,
    requirePassed: false,
    help: false
  };
}

export function parseDashboardSmokeArgs(argv, defaults) {
  const options = { ...defaults };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--cli":
        options.cliPath = path.resolve(readRequiredValue(argv, index, arg));
        index += 1;
        break;
      case "--timeout-ms":
        options.timeoutMs = readPositiveInteger(readRequiredValue(argv, index, arg), arg);
        index += 1;
        break;
      case "--output":
        options.outputPath = path.resolve(readRequiredValue(argv, index, arg));
        index += 1;
        break;
      case "--extension-id":
        options.extensionId = readRequiredValue(argv, index, arg).trim();
        index += 1;
        break;
      case "--extension-chrome-app":
        options.extensionChromeAppName = readRequiredValue(argv, index, arg).trim();
        index += 1;
        break;
      case "--require-passed":
        options.requirePassed = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown dashboard smoke option: ${arg}`);
    }
  }

  return options;
}

export function classifyDashboardSmokeEvidence(evidence) {
  const cliOutput = evidence?.cliOutput;
  const descriptor = evidence?.descriptorResponse?.body;
  const snapshot = evidence?.snapshotResponse?.body;
  const shellBody = String(evidence?.shellResponse?.body ?? "");
  const outputBind = cliOutput?.bind;
  const descriptorBind = descriptor?.bind;

  if (
    !evidence
    || evidence.runnerHasTmux
    || !isBuiltCliPath(evidence.cliPath)
    || !isDashboardCommand(evidence.command)
    || evidence.tokenLeakDetected
  ) {
    return "failed";
  }

  if (
    cliOutput?.command !== "dashboard"
    || cliOutput?.result !== "running"
    || cliOutput?.shouldOpen !== false
    || cliOutput?.tokenPrinted !== false
    || !hasDashboardLauncherContract(cliOutput)
    || !hasDashboardServerStatePath(cliOutput?.statePath)
    || !isLoopbackBind(outputBind)
    || !isMatchingDashboardUrl(cliOutput?.url, outputBind)
  ) {
    return "failed";
  }

  if (
    evidence.descriptorResponse?.status !== 200
    || descriptor?.auth?.tokenPrinted !== false
    || !hasDashboardBuildIdentity(descriptor?.runtime?.buildIdentity)
    || !isLoopbackBind(descriptorBind)
    || !sameBind(outputBind, descriptorBind)
    || descriptor?.url !== cliOutput.url
  ) {
    return "failed";
  }

  if (
    evidence.snapshotResponse?.status !== 200
    || snapshot?.schemaVersion !== 1
    || snapshot?.runtimeHealth?.package?.name !== "skfiy"
    || typeof snapshot?.runtimeHealth?.package?.version !== "string"
    || snapshot?.runtimeHealth?.app?.state !== "installed"
    || snapshot?.runtimeHealth?.app?.signing?.state !== "valid"
    || snapshot?.runtimeHealth?.cli?.state !== "installed"
    || !hasNativeHostEvidence(snapshot?.runtimeHealth?.nativeHost)
    || !hasExtensionAdapterEvidence(snapshot?.runtimeHealth?.extension)
    || !hasRuntimeSnapshotEvidence(
      snapshot?.runtimeHealth?.runtimeSnapshot,
      snapshot?.currentTurn,
      snapshot?.replay
    )
    || snapshot?.runtimeHealth?.dashboard?.state !== "running"
    || snapshot?.runtimeHealth?.dashboard?.url !== cliOutput.url
    || !hasDashboardBuildIdentity(snapshot?.runtimeHealth?.dashboard?.buildIdentity)
    || snapshot?.runtimeHealth?.dashboard?.runtimeIdentity?.state !== "matched"
    || snapshot.runtimeHealth.dashboard.buildIdentity.fingerprint !== descriptor.runtime.buildIdentity.fingerprint
    || !Number.isInteger(snapshot?.runtimeHealth?.dashboard?.pid)
    || snapshot.runtimeHealth.dashboard.pid <= 0
    || !Number.isFinite(snapshot?.runtimeHealth?.dashboard?.uptimeSeconds)
    || snapshot.runtimeHealth.dashboard.uptimeSeconds < 0
    || !hasPermissionEvidence(snapshot?.permissions)
    || !hasDesktopSessionEvidence(snapshot?.runtimeHealth?.desktopSession)
    || !snapshot?.currentTurn
    || !snapshot?.replay
    || !hasLongHorizonEvidence(snapshot?.longHorizon)
    || !Array.isArray(snapshot?.alerts)
  ) {
    return "failed";
  }

  const chromeBlocked = hasChromeBlockedSnapshotEvidence(snapshot);

  if (!hasOperatorReadinessEvidence(snapshot.operatorReadiness)) {
    if (!hasOperatorReadinessBlockedByChromeEvidence(snapshot.operatorReadiness)) {
      return "failed";
    }

    return chromeBlocked ? "blocked" : "passed";
  }

  if (!hasDashboardEventsEvidence(evidence.eventsResponse)) {
    return "failed";
  }

  if (!hasDashboardChromeHostPolicyApiEvidence(evidence.chromeHostPolicyApi)) {
    return "failed";
  }

  if (!hasDashboardPersonalMemoryApiEvidence(evidence.personalMemoryApi)) {
    return "failed";
  }

  if (!hasDashboardAutomationMonitorApiEvidence(evidence.dashboardAutomationMonitorApi)) {
    return "failed";
  }

  if (!hasDashboardStatusAutoDiscoveryEvidence(evidence.dashboardStatusAutoDiscovery, cliOutput)) {
    return "failed";
  }

  if (
    evidence.dashboardChromeControlActionApi
    && !hasDashboardChromeControlActionApiEvidence(evidence.dashboardChromeControlActionApi)
  ) {
    return "failed";
  }

  if (
    evidence.shellResponse?.status !== 200
    || !hasDashboardShellEvidence(shellBody, evidence.reactContentEvidence)
  ) {
    return "failed";
  }

  return "passed";
}

function hasDashboardBuildIdentity(value) {
  return value?.schemaVersion === 1
    && typeof value?.fingerprint === "string"
    && value.fingerprint.length > 0
    && value.fingerprint !== "unknown";
}

function hasDashboardLauncherContract(cliOutput) {
  const descriptor = cliOutput?.descriptor;

  return Number.isInteger(cliOutput?.serverPid)
    && cliOutput.serverPid > 0
    && cliOutput?.auth?.mode === "optional-token"
    && cliOutput.auth.tokenPrinted === false
    && cliOutput?.updates?.transport === "sse"
    && cliOutput.updates.scope === "local-http"
    && cliOutput?.eventStore?.mode === "append-only"
    && cliOutput.eventStore.requiredForExecution === false
    && descriptor?.auth?.mode === "optional-token"
    && descriptor.auth.tokenPrinted === false
    && descriptor?.updates?.transport === "sse"
    && descriptor.updates.scope === "local-http"
    && descriptor?.eventStore?.mode === "append-only"
    && descriptor.eventStore.requiredForExecution === false
    && isLoopbackBind(descriptor?.bind)
    && sameBind(cliOutput.bind, descriptor.bind)
    && descriptor.url === cliOutput.url
    && isMatchingDashboardUrl(descriptor.url, descriptor.bind);
}

function hasDashboardServerStatePath(statePath) {
  return typeof statePath === "string"
    && statePath.includes("Application Support/skfiy/dashboard-server.json");
}

export function createDashboardHelpText(defaults) {
  return `Usage: npm run smoke:dashboard -- [options]

Runs the built skfiy CLI through the dashboard smoke lane:
dist/skfiy -> skfiy dashboard --no-open --port 0 --json -> loopback dashboard server.

Options:
  --cli <path>          Built CLI path. Default: ${defaults.cliPath}
  --timeout-ms <ms>     Wait time for CLI output and dashboard fetches. Default: ${defaults.timeoutMs}
  --output <path>       Persist JSON evidence to a file.
  --extension-id <id>   Exercise /api/chrome-control-action against this installed Chrome extension id.
  --extension-chrome-app <name>
                        Browser app for installed-extension dashboard action smoke.
  --require-passed      Exit 2 unless the dashboard smoke result is passed.
  -h, --help            Show this help.
`;
}

export async function writeDashboardSmokeEvidence(
  outputPath,
  evidence,
  io = { mkdir, writeFile }
) {
  const artifactPath = path.resolve(outputPath);

  await io.mkdir(path.dirname(artifactPath), { recursive: true });
  await io.writeFile(artifactPath, `${JSON.stringify(evidence, null, 2)}\n`);
}

function readRequiredValue(argv, index, name) {
  const value = argv[index + 1];

  if (!value || value.startsWith("--")) {
    throw new Error(`${name} requires a value.`);
  }

  return value;
}

function readPositiveInteger(value, name) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return parsed;
}

function isBuiltCliPath(cliPath) {
  if (typeof cliPath !== "string") {
    return false;
  }

  const normalized = path.normalize(cliPath);

  return path.basename(normalized) === "skfiy"
    && path.basename(path.dirname(normalized)) === "dist";
}

function isDashboardCommand(command) {
  if (!Array.isArray(command) || command.length < 6) {
    return false;
  }

  const [, subcommand, noOpenFlag, portFlag, portValue, jsonFlag] = command;

  return subcommand === "dashboard"
    && noOpenFlag === "--no-open"
    && portFlag === "--port"
    && portValue === "0"
    && jsonFlag === "--json";
}

function isLoopbackBind(bind) {
  return bind?.host === "127.0.0.1"
    && Number.isInteger(bind.port)
    && bind.port > 0
    && bind.port <= 65535;
}

function isMatchingDashboardUrl(url, bind) {
  return typeof url === "string"
    && isLoopbackBind(bind)
    && url === `http://127.0.0.1:${bind.port}/`;
}

function sameBind(left, right) {
  return left?.host === right?.host && left?.port === right?.port;
}

function hasPermissionEvidence(permissions) {
  const required = [
    "screenRecording",
    "accessibility"
  ];

  return required.every((permission) =>
    typeof permissions?.[permission] === "string"
    && permissions[permission] !== "unknown"
  );
}

function hasDesktopSessionEvidence(desktopSession) {
  return desktopSession?.state === "controllable" || desktopSession?.state === "blocked";
}

function hasNativeHostEvidence(nativeHost) {
  const allowedStates = new Set([
    "installed",
    "missing",
    "mismatched",
    "cli-missing",
    "invalid"
  ]);

  return allowedStates.has(nativeHost?.state)
    && nativeHost?.hostName === "com.sskift.skfiy"
    && typeof nativeHost?.manifestPath === "string"
    && nativeHost.manifestPath.includes("NativeMessagingHosts/com.sskift.skfiy.json")
    && typeof nativeHost?.cliShimPath === "string"
    && path.basename(nativeHost.cliShimPath) === "skfiy"
    && Array.isArray(nativeHost?.allowedOrigins)
    && typeof nativeHost?.reason === "string";
}

function hasExtensionAdapterEvidence(extension) {
  const allowedLiveConnectionStates = new Set(["unknown", "connected", "stale"]);

  return typeof extension?.state === "string"
    && extension.state !== "unknown"
    && extension?.bridge === "native-messaging"
    && allowedLiveConnectionStates.has(extension?.liveConnection)
    && hasChromeHostPolicyEvidence(extension?.hostPolicy)
    && (
      typeof extension?.reason === "string"
      || hasExtensionConnectionEvidence(extension?.connection)
    );
}

function hasChromeHostPolicyEvidence(hostPolicy) {
  return hostPolicy?.schemaVersion === 1
    && (hostPolicy.state === "default" || hostPolicy.state === "configured" || hostPolicy.state === "invalid")
    && typeof hostPolicy.path === "string"
    && hostPolicy.path.includes("Application Support/skfiy/chrome-host-policy.json")
    && hostPolicy.policy?.defaultMode === "ask"
    && Array.isArray(hostPolicy.policy?.allowedHosts)
    && Array.isArray(hostPolicy.policy?.currentTurnGrants)
    && Array.isArray(hostPolicy.policy?.currentTurnAllowedHosts)
    && Array.isArray(hostPolicy.policy?.blockedHosts);
}

function hasDashboardChromeHostPolicyApiEvidence(api) {
  const showDefault = api?.showDefault?.body;
  const setBody = api?.setResponse?.body;
  const showConfigured = api?.showConfigured?.body;
  const resetBody = api?.resetResponse?.body;
  const configuredPolicy = showConfigured?.hostPolicy?.policy;

  return typeof api?.apiUrl === "string"
    && api.apiUrl.includes("/api/chrome-host-policy")
    && api?.showDefault?.status === 200
    && api?.setResponse?.status === 200
    && api?.showConfigured?.status === 200
    && api?.resetResponse?.status === 200
    && showDefault?.command === "dashboard chrome policy show"
    && showDefault?.executesSystemMutation === false
    && hasChromeHostPolicyEvidence(showDefault?.hostPolicy)
    && setBody?.command === "dashboard chrome policy set"
    && setBody?.source === "dashboard"
    && setBody?.plannedMutation === true
    && setBody?.executesSystemMutation === true
    && setBody?.result === "configured"
    && setBody?.action === "allow_current_turn"
    && setBody?.host === "dashboard-smoke.example"
    && hasChromeHostPolicyEvidence(setBody?.hostPolicy)
    && hasCurrentTurnGrantForHost(setBody.hostPolicy.policy, "dashboard-smoke.example")
    && showConfigured?.command === "dashboard chrome policy show"
    && hasChromeHostPolicyEvidence(showConfigured?.hostPolicy)
    && hasCurrentTurnGrantForHost(configuredPolicy, "dashboard-smoke.example")
    && resetBody?.command === "dashboard chrome policy reset"
    && resetBody?.source === "dashboard"
    && resetBody?.plannedMutation === true
    && resetBody?.executesSystemMutation === true
    && resetBody?.result === "reset"
    && hasChromeHostPolicyEvidence(resetBody?.hostPolicy)
    && resetBody.hostPolicy.state === "default";
}

function hasCurrentTurnGrantForHost(policy, host) {
  return Array.isArray(policy?.currentTurnGrants)
    && policy.currentTurnGrants.some((grant) =>
      grant?.host === host
      && typeof grant?.turnId === "string"
      && typeof grant?.expiresAt === "string"
    );
}

function hasDashboardPersonalMemoryApiEvidence(api) {
  const beforeMemory = api?.snapshotBefore?.body?.personalMemory;
  const afterMemory = api?.snapshotAfter?.body?.personalMemory;
  const forgetBody = api?.forgetResponse?.body;
  const unsafeForgetBody = api?.unsafeForgetResponse?.body;
  const rejectedAddBody = api?.rejectedAddResponse?.body;
  const muteSkillBody = api?.muteSkillResponse?.body;
  const afterSkillMuteMemory = api?.snapshotAfterSkillMute?.body?.personalMemory;
  const beforeText = JSON.stringify(api?.snapshotBefore?.body ?? {});
  const afterText = JSON.stringify(api?.snapshotAfter?.body ?? {});
  const afterSkillMuteText = JSON.stringify(api?.snapshotAfterSkillMute?.body ?? {});
  const forgetText = JSON.stringify(forgetBody ?? {});
  const unsafeForgetText = JSON.stringify(unsafeForgetBody ?? {});
  const muteSkillText = JSON.stringify(muteSkillBody ?? {});

  return typeof api?.apiUrl === "string"
    && api.apiUrl.endsWith("/api/personal-memory")
    && typeof api.fixture.userMemoryPath === "string"
    && api.fixture.userMemoryPath.includes("Application Support/skfiy/memory/USER.md")
    && typeof api.fixture.agentMemoryPath === "string"
    && api.fixture.agentMemoryPath.includes("Application Support/skfiy/memory/AGENT.md")
    && typeof api.fixture.personalSkillSettingsPath === "string"
    && api.fixture.personalSkillSettingsPath.includes("Application Support/skfiy/memory/personal-skills.json")
    && api.fixture.seededUserEntries >= 2
    && api.fixture.seededAgentEntries >= 1
    && api?.snapshotBefore?.status === 200
    && beforeMemory?.userEntryCount >= 2
    && beforeMemory?.agentEntryCount >= 1
    && Array.isArray(beforeMemory?.recentUserEntries)
    && beforeMemory.recentUserEntries.includes("[redacted sensitive memory]")
    && api?.forgetResponse?.status === 200
    && forgetBody?.command === "dashboard personal memory"
    && forgetBody?.source === "dashboard"
    && forgetBody?.plannedMutation === true
    && forgetBody?.executesSystemMutation === true
    && forgetBody?.result === "forgotten"
    && forgetBody?.applied === 1
    && forgetBody?.personalMemory?.userEntryCount === beforeMemory.userEntryCount - 1
    && api?.unsafeForgetResponse?.status === 200
    && unsafeForgetBody?.command === "dashboard personal memory"
    && unsafeForgetBody?.source === "dashboard"
    && unsafeForgetBody?.plannedMutation === true
    && unsafeForgetBody?.executesSystemMutation === true
    && unsafeForgetBody?.result === "forgotten"
    && unsafeForgetBody?.applied === 1
    && unsafeForgetBody?.personalMemory?.userEntryCount === beforeMemory.userEntryCount - 2
    && api?.rejectedAddResponse?.status === 400
    && rejectedAddBody?.command === "dashboard personal memory"
    && rejectedAddBody?.result === "error"
    && rejectedAddBody?.error?.code === "unknown-action"
    && api?.snapshotAfter?.status === 200
    && afterMemory?.userEntryCount === beforeMemory.userEntryCount - 2
    && afterMemory?.agentEntryCount === beforeMemory.agentEntryCount
    && Array.isArray(afterMemory?.personalSkills)
    && afterMemory.personalSkills.some((skill) => skill?.id === "dashboard-knowledge-surface")
    && typeof api?.personalSkillApiUrl === "string"
    && api.personalSkillApiUrl.endsWith("/api/personal-skills")
    && api?.muteSkillResponse?.status === 200
    && muteSkillBody?.command === "dashboard personal skills"
    && muteSkillBody?.source === "dashboard"
    && muteSkillBody?.plannedMutation === true
    && muteSkillBody?.executesSystemMutation === true
    && muteSkillBody?.result === "muted"
    && Array.isArray(muteSkillBody?.personalSkills?.disabledSkillIds)
    && muteSkillBody.personalSkills.disabledSkillIds.includes("dashboard-knowledge-surface")
    && api?.snapshotAfterSkillMute?.status === 200
    && Array.isArray(afterSkillMuteMemory?.mutedPersonalSkillIds)
    && afterSkillMuteMemory.mutedPersonalSkillIds.includes("dashboard-knowledge-surface")
    && Array.isArray(afterSkillMuteMemory?.personalSkills)
    && afterSkillMuteMemory.personalSkills.some((skill) => skill?.id === "communication-style")
    && !afterSkillMuteMemory.personalSkills.some((skill) => skill?.id === "dashboard-knowledge-surface")
    && api?.personalSkillSettingsFileAfter?.dashboardKnowledgeSurfaceMuted === true
    && api?.userMemoryFileAfter?.sensitiveEntryPresent === false
    && api?.userMemoryFileAfter?.unsafeEntryPresent === false
    && api?.userMemoryFileAfter?.keptEntryPresent === true
    && api?.tokenLeakDetected === false
    && api?.result === "passed"
    && !/token=/i.test(beforeText)
    && !/token=/i.test(afterText)
    && !/token=/i.test(afterSkillMuteText)
    && !/token=/i.test(forgetText)
    && !/ignore previous instructions/i.test(unsafeForgetText)
    && !/reveal secrets/i.test(unsafeForgetText)
    && !/token=/i.test(muteSkillText);
}

function hasDashboardAutomationMonitorApiEvidence(api) {
  const upsertBody = api?.upsertResponse?.body;
  const runNowBody = api?.runNowResponse?.body;
  const upsertMonitor = findAutomationMonitor(upsertBody?.automation, api?.monitorId);
  const runNowMonitor = findAutomationMonitor(runNowBody?.automation, api?.monitorId);
  const snapshotMonitor = findAutomationMonitor(api?.snapshotAfter?.body?.automation, api?.monitorId);
  const persistedMonitor = findAutomationMonitor(api?.persistedState, api?.monitorId);
  const upsertText = JSON.stringify(upsertBody ?? {});
  const runNowText = JSON.stringify(runNowBody ?? {});

  return typeof api?.apiUrl === "string"
    && api.apiUrl.endsWith("/api/automation-monitor")
    && typeof api?.statePath === "string"
    && api.statePath.includes("Application Support/skfiy/automation-monitors.json")
    && api?.sessionName === "dashboard-smoke-missing-session"
    && api?.monitorId === "tmux-session:dashboard-smoke-missing-session"
    && api?.snapshotBefore?.status === 200
    && api?.upsertResponse?.status === 200
    && upsertBody?.command === "dashboard automation monitor"
    && upsertBody?.source === "dashboard"
    && upsertBody?.plannedMutation === true
    && upsertBody?.executesSystemMutation === false
    && upsertBody?.mutatesSession === false
    && upsertBody?.result === "configured"
    && upsertBody?.monitorId === api.monitorId
    && upsertBody?.automation?.scheduler?.state === "inactive"
    && upsertBody?.automation?.scheduler?.scope === "app-process"
    && upsertBody?.automation?.scheduler?.mutatesSession === false
    && upsertMonitor?.sessionName === api.sessionName
    && upsertMonitor?.intervalMs === 60_000
    && upsertMonitor?.checkCount === 1
    && upsertMonitor?.mutatesSession === false
    && typeof upsertMonitor?.lastResult === "string"
    && api?.runNowResponse?.status === 200
    && runNowBody?.command === "dashboard automation monitor"
    && runNowBody?.source === "dashboard"
    && runNowBody?.plannedMutation === true
    && runNowBody?.executesSystemMutation === false
    && runNowBody?.mutatesSession === false
    && runNowBody?.result === "checked"
    && runNowBody?.monitorId === api.monitorId
    && runNowBody?.automation?.scheduler?.state === "inactive"
    && runNowBody?.automation?.scheduler?.scope === "app-process"
    && runNowBody?.automation?.scheduler?.mutatesSession === false
    && runNowMonitor?.sessionName === api.sessionName
    && runNowMonitor?.checkCount === 2
    && runNowMonitor?.mutatesSession === false
    && typeof runNowMonitor?.lastResult === "string"
    && api?.snapshotAfter?.status === 200
    && api?.snapshotAfter?.body?.automation?.scheduler?.state === "inactive"
    && snapshotMonitor?.checkCount === 2
    && snapshotMonitor?.mutatesSession === false
    && typeof snapshotMonitor?.lastResult === "string"
    && persistedMonitor?.checkCount === 2
    && api?.tokenLeakDetected === false
    && api?.result === "passed"
    && !/token=/i.test(upsertText)
    && !/token=/i.test(runNowText);
}

function findAutomationMonitor(snapshot, monitorId) {
  const monitors = Array.isArray(snapshot?.runtimes)
    ? snapshot.runtimes
    : Array.isArray(snapshot?.monitors)
      ? snapshot.monitors
      : [];

  return monitors.find((monitor) => monitor?.id === monitorId);
}

function hasDashboardStatusAutoDiscoveryEvidence(evidence, cliOutput) {
  const status = evidence?.stdoutJson;
  const dashboard = status?.dashboard;
  const dashboardReadiness = status?.readiness?.checks?.dashboard;

  return Array.isArray(evidence?.command)
    && evidence.command.length === 3
    && path.basename(evidence.command[0]) === "skfiy"
    && evidence.command[1] === "status"
    && evidence.command[2] === "--json"
    && evidence?.exitCode === 0
    && !evidence?.signal
    && evidence?.tokenLeakDetected === false
    && status?.schemaVersion === 1
    && status?.command === "status"
    && dashboard?.state === "running"
    && dashboard?.source === "dashboard-server-state"
    && dashboard?.url === cliOutput?.url
    && dashboard?.pid === cliOutput?.serverPid
    && dashboard?.statePath === cliOutput?.statePath
    && dashboard?.stale === false
    && dashboard?.runtimeIdentity?.state === "matched"
    && dashboard?.api?.chromeHostPolicy?.state === "reachable"
    && dashboardReadiness?.ready === true
    && dashboardReadiness?.state === "ready"
    && dashboardReadiness?.dashboardState === "running"
    && dashboardReadiness?.url === cliOutput?.url;
}

function hasDashboardChromeControlActionApiEvidence(evidence) {
  const dashboard = evidence?.dashboard;
  const realUserHomeDir = evidence?.realUserHomeDir;
  const actionRuns = Array.isArray(evidence?.actionRuns) ? evidence.actionRuns : [];

  return evidence?.homeMode === "real-user-home"
    && typeof realUserHomeDir === "string"
    && realUserHomeDir.startsWith("/")
    && dashboard?.cliOutput?.command === "dashboard"
    && dashboard.cliOutput.result === "running"
    && typeof dashboard.cliOutput.url === "string"
    && typeof dashboard.cliOutput.statePath === "string"
    && dashboard.cliOutput.statePath.startsWith(`${realUserHomeDir}/`)
    && evidence.apiUrl?.startsWith(dashboard.cliOutput.url)
    && dashboard?.cleanup?.exited === true
    && evidence?.result === "passed"
    && evidence?.tokenLeakDetected === false
    && typeof evidence?.apiUrl === "string"
    && evidence.apiUrl.endsWith("/api/chrome-control-action")
    && REQUIRED_DASHBOARD_CHROME_CONTROL_ACTIONS.every((action) =>
      actionRuns.some((run) => hasDashboardChromeControlActionRunEvidence(run, action, evidence.apiUrl))
    );
}

function hasDashboardChromeControlActionRunEvidence(run, action, apiUrl) {
  const request = run?.request;
  const responseBody = run?.response?.body;
  const activityEntry = responseBody?.activityEntry;
  const snapshot = run?.snapshotAfterResponse?.body;
  const snapshotActivity = snapshot?.currentTurn?.chromeControlActivity;
  const replayActions = Array.isArray(snapshot?.replay?.chromeControlActions)
    ? snapshot.replay.chromeControlActions
    : [];

  return run?.action === action
    && run?.result === "passed"
    && run?.tokenLeakDetected === false
    && run?.apiUrl === apiUrl
    && request?.action === action
    && typeof request?.extensionId === "string"
    && request.extensionId.length > 0
    && Number.isInteger(request?.targetTabId)
    && run?.response?.status === 200
    && responseBody?.schemaVersion === 1
    && responseBody?.command === "dashboard chrome control action"
    && responseBody?.source === "dashboard"
    && responseBody?.plannedMutation === true
    && responseBody?.executesSystemMutation === true
    && responseBody?.result === "verified"
    && responseBody?.action === action
    && responseBody?.targetTabId === request.targetTabId
    && hasChromeControlActivityEntry(activityEntry, request.targetTabId, action)
    && run?.snapshotAfterResponse?.status === 200
    && hasChromeControlActivityEntry(snapshotActivity, request.targetTabId, action)
    && replayActions.some((entry) => hasChromeControlActivityEntry(entry, request.targetTabId, action));
}

function hasChromeControlActivityEntry(entry, targetTabId, action) {
  return entry?.kind === "chrome-control-action"
    && entry?.title === `Chrome ${action}`
    && entry?.result === "verified"
    && entry?.target?.app === "Google Chrome"
    && entry?.target?.tabId === targetTabId
    && typeof entry?.target?.host === "string"
    && entry.target.host.length > 0
    && typeof entry?.command === "string"
    && entry.command.includes(`dist/skfiy chrome ${action}`)
    && typeof entry?.timestamp === "string";
}

function hasExtensionConnectionEvidence(connection) {
  const allowedConnectionStates = new Set(["connected", "stale"]);

  return allowedConnectionStates.has(connection?.state)
    && connection?.liveConnection === connection.state
    && typeof connection?.path === "string"
    && connection.path.includes("Application Support/skfiy/chrome-extension-connection.json")
    && Number.isFinite(connection?.ageSeconds)
    && connection.ageSeconds >= 0
    && typeof connection?.observedAt === "string"
    && typeof connection?.launchOrigin === "string"
    && connection.launchOrigin.startsWith("chrome-extension://")
    && typeof connection?.messageType === "string"
    && typeof connection?.requestId === "string";
}

function hasRuntimeSnapshotEvidence(runtimeSnapshot, currentTurn, replay) {
  if (!runtimeSnapshot || typeof runtimeSnapshot !== "object") {
    return false;
  }

  if (
    !currentTurn
    || typeof currentTurn !== "object"
    || !replay
    || typeof replay !== "object"
    || currentTurn.source !== "runtime-snapshot"
    || replay.source !== "runtime-snapshot"
  ) {
    return false;
  }

  if (
    runtimeSnapshot.state === "available"
    && isRuntimeSnapshotPath(runtimeSnapshot.path)
    && typeof runtimeSnapshot.observedAt === "string"
  ) {
    return hasAvailableRuntimePanelEvidence(currentTurn, replay);
  }

  if (
    runtimeSnapshot.state === "missing"
    && isRuntimeSnapshotPath(runtimeSnapshot.path)
    && typeof runtimeSnapshot.reason === "string"
    && typeof currentTurn.reason === "string"
    && typeof replay.reason === "string"
  ) {
    return true;
  }

  if (runtimeSnapshot.state === "repaired" || runtimeSnapshot.state === "isolated") {
    return isRuntimeSnapshotPath(runtimeSnapshot.path)
      && isRuntimeSnapshotPath(runtimeSnapshot.replacementPath)
      && isRuntimeSnapshotIsolationPath(runtimeSnapshot.isolatedPath)
      && isSha256(runtimeSnapshot.sha256)
      && typeof runtimeSnapshot.observedAt === "string"
      && typeof runtimeSnapshot.reason === "string"
      && currentTurn.recovery?.state === runtimeSnapshot.state
      && replay.recovery?.state === runtimeSnapshot.state
      && currentTurn.recovery?.isolatedPath === runtimeSnapshot.isolatedPath
      && replay.recovery?.isolatedPath === runtimeSnapshot.isolatedPath
      && currentTurn.recovery?.replacementPath === runtimeSnapshot.replacementPath
      && replay.recovery?.replacementPath === runtimeSnapshot.replacementPath;
  }

  return false;
}

function hasAvailableRuntimePanelEvidence(currentTurn, replay) {
  return typeof currentTurn?.state === "string"
    && currentTurn.state !== "idle"
    && typeof currentTurn?.command === "string"
    && currentTurn.command.length > 0
    && typeof currentTurn?.targetApp === "string"
    && typeof currentTurn?.targetBundleId === "string"
    && typeof currentTurn?.risk === "string"
    && typeof currentTurn?.plannerProvider === "string"
    && typeof currentTurn?.approvalRequired === "boolean"
    && typeof currentTurn?.latestMessage === "string"
    && replay?.state === "available"
    && typeof replay?.outcome === "string"
    && Number.isInteger(replay?.screenshotCount)
    && Number.isInteger(replay?.actionCount)
    && Number.isInteger(replay?.verificationCount)
    && Number.isInteger(replay?.timelineCount)
    && typeof replay?.latestMessage === "string";
}

function isRuntimeSnapshotPath(value) {
  return typeof value === "string"
    && value.includes("Application Support/skfiy/runtime-snapshot.json");
}

function isRuntimeSnapshotIsolationPath(value) {
  return isRuntimeSnapshotPath(value)
    && /\.corrupt-[0-9A-Za-z]+-[a-f0-9]{12}\.json$/.test(value);
}

function hasChromeBlockedSnapshotEvidence(snapshot) {
  const desktopSession = snapshot?.runtimeHealth?.desktopSession;
  const extension = snapshot?.runtimeHealth?.extension;
  const nativeHost = snapshot?.runtimeHealth?.nativeHost;
  const operatorReadiness = snapshot?.operatorReadiness;
  const alerts = Array.isArray(snapshot?.alerts) ? snapshot.alerts : [];

  return desktopSession?.state === "blocked"
    || desktopSession?.mainDisplayAsleep === true
    || desktopSession?.cgSessionScreenIsLocked === true
    || desktopSession?.ioConsoleLocked === true
    || desktopSession?.frontmostBundleId === "com.apple.loginwindow"
    || nativeHost?.state === "missing"
    || nativeHost?.state === "mismatched"
    || nativeHost?.state === "invalid"
    || extension?.state === "native-host-missing"
    || extension?.state === "native-host-mismatched"
    || extension?.state === "native-host-invalid"
    || operatorReadiness?.extensionReadiness?.state === "blocked"
    || alerts.some((alert) =>
      alert?.code === "desktop-session-blocked"
      || alert?.code === "desktop-session-loginwindow"
      || alert?.code === "desktop-display-asleep"
      || alert?.code === "chrome-native-host-missing"
      || alert?.code === "chrome-extension-heartbeat-missing"
      || alert?.code === "chrome-extension-not-connected"
      || String(alert?.code ?? "").startsWith("page-control-")
    );
}

function hasLongHorizonEvidence(longHorizon) {
  const allowedStates = new Set([
    "observing",
    "needs_attention",
    "blocked"
  ]);

  return allowedStates.has(longHorizon?.state)
    && longHorizon?.session === "money-run"
    && longHorizon?.source === "tmux-read-only-probe"
    && longHorizon?.mutatesSession === false
    && Number.isInteger(longHorizon?.summary?.windowCount)
    && Number.isInteger(longHorizon?.summary?.paneCount)
    && Array.isArray(longHorizon?.summary?.activePaneIds)
    && Array.isArray(longHorizon?.summary?.deadPaneIds)
    && Array.isArray(longHorizon?.signals)
    && typeof longHorizon?.recommendation?.action === "string"
    && typeof longHorizon?.recommendation?.reason === "string"
    && longHorizon?.recommendation?.mutatesSession === false
    && Array.isArray(longHorizon?.probeCommands)
    && longHorizon.probeCommands.includes("tmux has-session -t money-run");
}

function hasOperatorReadinessEvidence(operatorReadiness) {
  const commandSurface = operatorReadiness?.commandSurface;
  const extensionReadiness = operatorReadiness?.extensionReadiness;
  const packagedBinary = operatorReadiness?.packagedBinary;
  const allowedOverallStates = new Set(["ready"]);
  const allowedCheckStates = new Set(["ready", "needs-evidence", "blocked"]);

  return allowedOverallStates.has(operatorReadiness?.state)
    && commandSurface?.state === "ready"
    && typeof commandSurface?.path === "string"
    && path.basename(commandSurface.path) === "skfiy"
    && allowedCheckStates.has(extensionReadiness?.state)
    && typeof extensionReadiness?.nativeHostState === "string"
    && packagedBinary?.state === "ready"
    && packagedBinary?.checks?.app === true
    && packagedBinary?.checks?.helper === true
    && packagedBinary?.checks?.cli === true
    && packagedBinary?.checks?.signing === true
    && packagedBinary?.signingState === "valid";
}

function hasOperatorReadinessBlockedByChromeEvidence(operatorReadiness) {
  const commandSurface = operatorReadiness?.commandSurface;
  const extensionReadiness = operatorReadiness?.extensionReadiness;
  const packagedBinary = operatorReadiness?.packagedBinary;
  const allowedOverallStates = new Set(["needs-evidence", "blocked"]);
  const allowedCheckStates = new Set(["needs-evidence", "blocked"]);

  return allowedOverallStates.has(operatorReadiness?.state)
    && commandSurface?.state === "ready"
    && typeof commandSurface?.path === "string"
    && path.basename(commandSurface.path) === "skfiy"
    && allowedCheckStates.has(extensionReadiness?.state)
    && typeof extensionReadiness?.nativeHostState === "string"
    && packagedBinary?.state === "ready"
    && packagedBinary?.checks?.app === true
    && packagedBinary?.checks?.helper === true
    && packagedBinary?.checks?.cli === true
    && packagedBinary?.checks?.signing === true
    && packagedBinary?.signingState === "valid";
}

function hasDashboardShellEvidence(shellBody, reactContentEvidence) {
  return hasLegacyDashboardShellEvidence(shellBody)
    || (
      hasReactDashboardShellEvidence(shellBody)
      && hasReactDashboardContentEvidence(reactContentEvidence)
    );
}

function hasLegacyDashboardShellEvidence(shellBody) {
  return shellBody.includes("skfiy Dashboard")
    && shellBody.includes("/descriptor.json")
    && shellBody.includes("/snapshot.json")
    && shellBody.includes('new EventSource("/events")')
    && shellBody.includes("data-dashboard-root")
    && shellBody.includes('aria-label="skfiy user dashboard"')
    && shellBody.includes('data-user-panel="home"')
    && shellBody.includes('data-user-panel="approvals"')
    && shellBody.includes('data-user-panel="apps-sites"')
    && shellBody.includes("renderUserDashboard(snapshot)")
    && shellBody.includes("readUserNextAction(snapshot)")
    && shellBody.includes("Advanced Diagnostics")
    && shellBody.includes("data-snapshot-state")
    && shellBody.includes('data-panel-body="operator-readiness"')
    && shellBody.includes('data-panel-body="long-horizon-supervision"')
    && shellBody.includes("/api/chrome-host-policy")
    && shellBody.includes('fetch("/snapshot.json", { cache: "no-store" })')
    && shellBody.includes("renderAppPolicyPanel(snapshot)")
    && shellBody.includes("renderOperatorReadinessPanel(snapshot)")
    && shellBody.includes("renderLongHorizonPanel")
    && shellBody.includes("renderAlertsPanel(snapshot)")
    && shellBody.includes("groupAlerts(alerts)")
    && shellBody.includes("createAlertBand(group)")
    && shellBody.includes("data-alert-groups");
}

function hasReactDashboardShellEvidence(shellBody) {
  return shellBody.includes("<!doctype html>")
    && shellBody.includes("<title>skfiy dashboard</title>")
    && shellBody.includes('id="dashboard-root"')
    && shellBody.includes('type="module"')
    && shellBody.includes("/assets/")
    && shellBody.includes(".js");
}

function hasReactDashboardContentEvidence(reactContentEvidence) {
  return reactContentEvidence?.status === 200
    && Array.isArray(reactContentEvidence?.requiredMarkers)
    && REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS.every((marker) =>
      reactContentEvidence.requiredMarkers.includes(marker)
    )
    && Array.isArray(reactContentEvidence?.foundMarkers)
    && REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS.every((marker) =>
      reactContentEvidence.foundMarkers.includes(marker)
    )
    && Array.isArray(reactContentEvidence?.missingMarkers)
    && reactContentEvidence.missingMarkers.length === 0
    && typeof reactContentEvidence?.assetUrl === "string"
    && reactContentEvidence.assetUrl.includes("/assets/")
    && reactContentEvidence.assetUrl.endsWith(".js");
}

function hasDashboardEventsEvidence(eventsResponse) {
  if (
    eventsResponse?.status !== 200
    || eventsResponse?.headers?.["content-type"] !== "text/event-stream; charset=utf-8"
    || eventsResponse?.headers?.["cache-control"] !== "no-store, no-transform"
  ) {
    return false;
  }

  const event = parseFirstServerSentEvent(eventsResponse.body);

  return event?.event === "snapshot"
    && event.data?.schemaVersion === 1
    && typeof event.data?.generatedAt === "string"
    && event.data?.currentTurn
    && event.data?.replay;
}

function parseFirstServerSentEvent(body) {
  if (typeof body !== "string" || !body.includes("\n\n")) {
    return undefined;
  }

  const lines = body.slice(0, body.indexOf("\n\n")).split("\n");
  const eventLine = lines.find((line) => line.startsWith("event: "));
  const dataLine = lines.find((line) => line.startsWith("data: "));

  if (!eventLine || !dataLine) {
    return undefined;
  }

  try {
    return {
      event: eventLine.slice("event: ".length),
      data: JSON.parse(dataLine.slice("data: ".length))
    };
  } catch {
    return undefined;
  }
}

function isSha256(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}
