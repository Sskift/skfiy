export function createChromeSmokePageControlStatus(evidence) {
  const action = readPageControlFromInstalledExtensionAction(
    evidence.installedExtensionActionRun
  );

  if (action) {
    return normalizePageControlStatus(action);
  }

  const reportedHealth = readPageControlFromExtensionHealth(
    evidence.installedExtensionRun?.pageControlHealth
  );

  if (reportedHealth) {
    return normalizePageControlStatus(reportedHealth);
  }

  const reported = readPageControlFromExtensionStatus(
    evidence.installedExtensionRun?.extensionStatus
  );

  if (reported) {
    return normalizePageControlStatus(reported);
  }

  const installedExtensionRun = evidence.installedExtensionRun;
  if (
    installedExtensionRun?.result === "blocked"
    && installedExtensionRun.blockedReason === "branded_chrome_load_extension_removed"
  ) {
    return {
      schemaVersion: 1,
      state: "unavailable",
      capable: false,
      blockerCode: installedExtensionRun.blockedReason
    };
  }

  return {
    schemaVersion: 1,
    state: "not-probed",
    capable: false
  };
}

function readPageControlFromInstalledExtensionAction(actionRun) {
  const run = readRecord(actionRun);
  if (!run) {
    return undefined;
  }

  const names = [
    "finalObserveRun",
    "scrollRun",
    "submitRun",
    "clickRun",
    "fillRun",
    "screenshotRun",
    "observeRun",
    "reloadRun"
  ];
  const candidates = [];

  for (const name of names) {
    const step = readRecord(run[name]);
    const connection = readRecord(step?.extensionConnection);
    const latestCommand = readRecord(connection?.latestCommand);
    const pageActionResult = readRecord(latestCommand?.pageActionResult);
    const pageObservation = readRecord(latestCommand?.pageObservation)
      ?? readRecord(connection?.pageObservation);

    candidates.push(
      readRecord(connection?.pageControl),
      readRecord(latestCommand?.pageControl),
      readRecord(pageActionResult?.pageControl),
      readRecord(pageObservation?.pageControl)
    );
  }

  return candidates.find((record) => record?.state === "ready" || record?.capable === true)
    ?? candidates.find(Boolean);
}

function readPageControlFromExtensionHealth(health) {
  const candidates = [
    readRecord(health?.pageControl),
    readRecord(health?.readiness),
    readRecord(readRecord(health?.diagnostics)?.session)?.pageControl
  ];

  return candidates.find(Boolean);
}

function readPageControlFromExtensionStatus(status) {
  const diagnostics = readRecord(status?.diagnostics);
  const candidates = [
    readRecord(status?.pageControl),
    readRecord(diagnostics?.pageControl),
    readRecord(readRecord(diagnostics?.currentTab)?.pageControl),
    readRecord(readRecord(diagnostics?.session)?.pageControl)
  ];

  return candidates.find(Boolean);
}

export function hasInstalledExtensionHeartbeat(heartbeat, launchOrigin) {
  const record = readRecord(heartbeat);

  return record?.hostName === "com.sskift.skfiy"
    && record?.launchOrigin === launchOrigin;
}

function normalizePageControlStatus(pageControl) {
  const capabilities = readRecord(pageControl.capabilities) ?? {};
  const state = typeof pageControl.state === "string" && pageControl.state.length > 0
    ? pageControl.state
    : "not-probed";

  return {
    schemaVersion: 1,
    state,
    capable: typeof pageControl.capable === "boolean"
      ? pageControl.capable
      : isChromeSmokePageControlCapable(state, capabilities)
  };
}

function isChromeSmokePageControlCapable(state, capabilities) {
  return ["ready", "partial", "sensitive-paused", "needs_confirmation"].includes(state)
    && Object.values(capabilities).some((value) => value === true || value === "background_required");
}

function readRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}
