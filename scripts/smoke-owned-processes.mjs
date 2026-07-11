import {
  filterTrackedProcessLines,
  findNewProcessLines,
  parseProcessIds
} from "./skfiy-process-matching.mjs";

const SIGNAL_EXIT_CODES = {
  SIGHUP: 129,
  SIGINT: 130,
  SIGTERM: 143
};

export const GHOSTTY_OWNERSHIP_BINDING_NAME = "skfiySmokeGhosttyOwnership";
const GHOSTTY_OWNERSHIP_STATE_KEY = "__skfiySmokeGhosttyOwnership";
const MAX_PROVEN_PROCESS_IDS = 64;

export function readSmokeProcessOwnershipProof(value, expectedMarker) {
  if (
    !value
    || typeof value !== "object"
    || Array.isArray(value)
    || typeof expectedMarker !== "string"
    || value.marker !== expectedMarker
    || !Array.isArray(value.processIds)
    || value.processIds.length > MAX_PROVEN_PROCESS_IDS
  ) {
    return undefined;
  }

  const processIds = [...new Set(value.processIds.filter(isProcessId))];
  return {
    marker: expectedMarker,
    processIds
  };
}

export async function freezeProvenProcessIdentities({
  baselineProcessLines = [],
  ownershipMarker,
  previouslyTrackedProcessLines = [],
  provenProcessIds,
  readCurrentProcessLines
}) {
  const baselineProcessIds = new Set(parseProcessIds(baselineProcessLines));
  const allowedProcessIds = new Set(
    [...new Set((provenProcessIds ?? []).filter(isProcessId))]
      .filter((pid) => !baselineProcessIds.has(pid))
  );
  const currentProcessLines = await readCurrentProcessLines();
  const newlyTrackedProcessLines = markProvenProcessIdentities({
    ownershipMarker,
    processLines: currentProcessLines,
    provenProcessIds: [...allowedProcessIds]
  });

  return {
    currentProcessLines,
    newlyTrackedProcessLines,
    trackedProcessLines: [
      ...new Set([
        ...previouslyTrackedProcessLines,
        ...newlyTrackedProcessLines
      ])
    ]
  };
}

export function markProvenProcessIdentities({
  ownershipMarker,
  processLines,
  provenProcessIds
}) {
  const allowedProcessIds = new Set((provenProcessIds ?? []).filter(isProcessId));
  const markerSuffix = ownershipMarker === undefined
    ? ""
    : ` __skfiy-smoke-owner=${encodeOwnershipMarker(ownershipMarker)}`;

  return (processLines ?? []).flatMap((line) => {
    const [pid] = parseProcessIds([line]);
    return pid !== undefined && allowedProcessIds.has(pid)
      ? [`${line}${markerSuffix}`]
      : [];
  });
}

export function createGhosttyOwnershipBindingExpression({
  marker,
  bindingName = GHOSTTY_OWNERSHIP_BINDING_NAME
}) {
  if (typeof marker !== "string" || marker.length === 0 || marker.length > 160) {
    throw new Error("Ghostty smoke ownership marker must be bounded text.");
  }
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(bindingName)) {
    throw new Error("Ghostty smoke ownership binding name is invalid.");
  }

  return `(() => {
    const marker = ${JSON.stringify(marker)};
    const bindingName = ${JSON.stringify(bindingName)};
    const stateKey = ${JSON.stringify(GHOSTTY_OWNERSHIP_STATE_KEY)};
    if (!window.skfiy || typeof window.skfiy.getTurnReplay !== "function" || typeof window.skfiy.onTaskEvent !== "function") {
      throw new Error("Ghostty smoke ownership requires replay and task-event APIs.");
    }
    const existing = globalThis[stateKey];
    if (existing?.marker === marker && typeof existing.publish === "function") {
      void existing.publish();
      return true;
    }
    existing?.unsubscribe?.();
    const publish = async () => {
      const replay = await window.skfiy.getTurnReplay();
      const actions = Array.isArray(replay?.transcript?.actions) ? replay.transcript.actions : [];
      const processIds = [...new Set(actions
        .filter((action) => action?.type === "open_session" && action?.appName === "Ghostty")
        .map((action) => action.pid)
        .filter((pid) => Number.isSafeInteger(pid) && pid > 0))];
      const binding = globalThis[bindingName];
      if (typeof binding !== "function") {
        throw new Error("Ghostty smoke ownership binding is unavailable.");
      }
      binding(JSON.stringify({ marker, processIds }));
    };
    const unsubscribe = window.skfiy.onTaskEvent(() => {
      void publish().catch(() => undefined);
    });
    globalThis[stateKey] = { marker, publish, unsubscribe };
    void publish().catch(() => undefined);
    return true;
  })()`;
}

export function createGhosttyOwnershipRefreshExpression(marker) {
  if (typeof marker !== "string" || marker.length === 0 || marker.length > 160) {
    throw new Error("Ghostty smoke ownership marker must be bounded text.");
  }

  return `(() => {
    const state = globalThis[${JSON.stringify(GHOSTTY_OWNERSHIP_STATE_KEY)}];
    return state?.marker === ${JSON.stringify(marker)} && typeof state.publish === "function"
      ? state.publish()
      : Promise.resolve();
  })()`;
}

export function installSmokeSignalCleanup({
  cleanup,
  processLike = process,
  exit = (code) => processLike.exit(code),
  onCleanupError = () => undefined,
  signals = Object.keys(SIGNAL_EXIT_CODES)
}) {
  let disposed = false;
  let signalCleanupPromise;
  const handlers = new Map();

  const dispose = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    for (const [signal, handler] of handlers) {
      processLike.removeListener(signal, handler);
    }
    handlers.clear();
  };

  for (const signal of signals) {
    const handler = () => {
      if (signalCleanupPromise) {
        return;
      }

      const signalExitCode = SIGNAL_EXIT_CODES[signal] ?? 1;
      processLike.exitCode = signalExitCode;
      signalCleanupPromise = (async () => {
        try {
          await cleanup({ kind: "signal", signal });
        } catch (error) {
          processLike.exitCode = 1;
          try {
            onCleanupError(error);
          } catch {
            // Cleanup failure reporting must not prevent the smoke runner from exiting.
          }
        } finally {
          dispose();
          exit(processLike.exitCode ?? signalExitCode);
        }
      })();
    };
    handlers.set(signal, handler);
    processLike.once(signal, handler);
  }

  return {
    dispose,
    waitForSignalCleanup() {
      return signalCleanupPromise;
    }
  };
}

export async function cleanupOwnedProcesses({
  baselineProcessLines,
  readCurrentProcessLines,
  terminateProcess = (pid, signal) => process.kill(pid, signal),
  sleep = defaultSleep,
  gracefulTimeoutMs = 2_000,
  forceTimeoutMs = 1_000,
  pollIntervalMs = 100
}) {
  const observedProcessLines = await readCurrentProcessLines();
  const ownedProcessLines = findNewProcessLines(
    baselineProcessLines,
    observedProcessLines
  );

  return cleanupTrackedProcesses({
    trackedProcessLines: ownedProcessLines,
    readCurrentProcessLines,
    terminateProcess,
    sleep,
    gracefulTimeoutMs,
    forceTimeoutMs,
    pollIntervalMs
  });
}

export async function cleanupTrackedProcesses({
  trackedProcessLines,
  readCurrentProcessLines,
  terminateProcess = (pid, signal) => process.kill(pid, signal),
  sleep = defaultSleep,
  gracefulTimeoutMs = 2_000,
  forceTimeoutMs = 1_000,
  pollIntervalMs = 100
}) {
  const ownedProcessLines = [...trackedProcessLines];
  const targetedProcessIds = new Set();

  await signalTrackedProcesses({
    trackedProcessLines: ownedProcessLines,
    readCurrentProcessLines,
    terminateProcess,
    signal: "SIGTERM",
    targetedProcessIds
  });

  let state = await waitForTrackedProcessesExit({
    trackedProcessLines: ownedProcessLines,
    readCurrentProcessLines,
    sleep,
    timeoutMs: gracefulTimeoutMs,
    pollIntervalMs
  });

  if (state.remainingOwnedProcessLines.length > 0) {
    await signalTrackedProcesses({
      trackedProcessLines: state.remainingOwnedProcessLines,
      readCurrentProcessLines,
      terminateProcess,
      signal: "SIGKILL",
      targetedProcessIds
    });
    state = await waitForTrackedProcessesExit({
      trackedProcessLines: ownedProcessLines,
      readCurrentProcessLines,
      sleep,
      timeoutMs: forceTimeoutMs,
      pollIntervalMs
    });
  }

  return {
    ownedProcessLines,
    targetedProcessIds: [...targetedProcessIds],
    remainingOwnedProcessLines: state.remainingOwnedProcessLines,
    currentProcessLines: state.currentProcessLines
  };
}

async function signalTrackedProcesses({
  trackedProcessLines,
  readCurrentProcessLines,
  terminateProcess,
  signal,
  targetedProcessIds
}) {
  for (const trackedProcessLine of trackedProcessLines) {
    const currentProcessLines = await readCurrentProcessLines();
    const matchingProcessLines = filterTrackedProcessLines(
      [trackedProcessLine],
      currentProcessLines
    );
    const [pid] = parseProcessIds(matchingProcessLines);

    if (!pid) {
      continue;
    }

    targetedProcessIds.add(pid);
    try {
      terminateProcess(pid, signal);
    } catch {
      // The frozen process may have exited between identity verification and signalling.
    }
  }
}

async function waitForTrackedProcessesExit({
  trackedProcessLines,
  readCurrentProcessLines,
  sleep,
  timeoutMs,
  pollIntervalMs
}) {
  const pollCount = Math.max(1, Math.ceil(timeoutMs / pollIntervalMs));
  let currentProcessLines = await readCurrentProcessLines();
  let remainingOwnedProcessLines = filterTrackedProcessLines(
    trackedProcessLines,
    currentProcessLines
  );

  for (let pollIndex = 0; pollIndex < pollCount && remainingOwnedProcessLines.length > 0; pollIndex += 1) {
    await sleep(pollIntervalMs);
    currentProcessLines = await readCurrentProcessLines();
    remainingOwnedProcessLines = filterTrackedProcessLines(
      trackedProcessLines,
      currentProcessLines
    );
  }

  return {
    remainingOwnedProcessLines,
    currentProcessLines
  };
}

function defaultSleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isProcessId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function encodeOwnershipMarker(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 160) {
    throw new Error("Smoke process ownership marker must be bounded text.");
  }
  return encodeURIComponent(value);
}
