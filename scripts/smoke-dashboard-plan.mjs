import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";

export const DEFAULT_TIMEOUT_MS = 8_000;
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
