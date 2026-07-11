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
