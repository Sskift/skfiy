#!/usr/bin/env node
import { existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  buildSmokeRunPlan,
  classifyMatrixResult,
  classifySmokeRunEvidence,
  createDefaultSmokeOptions,
  createHelpText,
  formatLaunchCommand,
  parseSmokeArgs,
  PRODUCT_PATH,
  readGhosttyFocusStealBlocker,
  STRICT_APPROVAL_ENV,
  writeSmokeEvidence
} from "./smoke-ghostty-plan.mjs";
import {
  createDesktopSessionBlockedEvent,
  createDesktopSessionPreflightEvidence,
  isDesktopSessionPreflightBlocked
} from "./smoke-desktop-preflight.mjs";
import { acquireSmokeLock } from "./smoke-lock.mjs";
import {
  cleanupTrackedProcesses,
  createGhosttyOwnershipBindingExpression,
  createGhosttyOwnershipRefreshExpression,
  freezeProvenProcessIdentities,
  GHOSTTY_OWNERSHIP_BINDING_NAME,
  markProvenProcessIdentities,
  readSmokeProcessOwnershipProof,
  installSmokeSignalCleanup
} from "./smoke-owned-processes.mjs";
import {
  createStartedProcessIdentityLines,
  filterSkfiyGhosttySessionProcessLines,
  filterSkfiyLaunchRootProcessLines,
  findNewProcessLines,
  findProcessTreeLines,
  parseProcessIds,
  SKFIY_APP_PROCESS_PATTERN
} from "./skfiy-process-matching.mjs";

const execFileAsync = promisify(execFile);
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");

async function main() {
  const defaults = createDefaultSmokeOptions(ROOT_DIR);
  const options = parseSmokeArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createHelpText(defaults));
    return;
  }

  const ghosttyOwnershipMarker = `skfiy-ghostty-smoke-${randomUUID()}`;

  const evidence = {
    timestamp: new Date().toISOString(),
    appPath: options.appPath,
    command: options.matrix ? undefined : options.command,
    matrix: options.matrix || undefined,
    plannerMode: options.plannerMode,
    launch: formatLaunchCommand(options),
    appLaunchViaOpen: true,
    runnerHasTmux: Boolean(process.env.TMUX),
    productPath: PRODUCT_PATH,
    approvalBypassEnv: STRICT_APPROVAL_ENV,
    artifactPath: options.outputPath,
    desktopPreflight: undefined,
    events: [],
    permissions: undefined,
    runtimeStatus: undefined,
    startupWarnings: undefined,
    plannerProviderSettings: undefined,
    appPolicySettings: undefined,
    replayRecords: [],
    screenshots: [],
    skfiyAppCleanup: "not-run",
    skfiyAppBaselineProcessIds: [],
    skfiyAppCdpPortConflictProcessIds: [],
    skfiyAppLaunchRootProcessIds: [],
    skfiyAppOwnedProcessIds: [],
    skfiyAppTargetedProcessIds: [],
    skfiyAppOwnedProcessIdsAfterCleanup: [],
    skfiyGhosttyCleanup: "not-run",
    skfiyGhosttyOwnershipMarker: ghosttyOwnershipMarker,
    skfiyGhosttyBaselineProcessIds: [],
    skfiyGhosttyProvenProcessIds: [],
    skfiyGhosttyOwnedProcessIds: [],
    skfiyGhosttyTargetedProcessIds: [],
    skfiyGhosttyOwnedProcessIdsAfterCleanup: [],
    result: "not-run"
  };
  let smokeLock;
  let baselineSkfiyProcessLines = [];
  let ownedSkfiyLaunchRootProcessLines = [];
  let ownedSkfiyProcessLines = [];
  const targetedSkfiyProcessIds = new Set();
  let skfiyBaselineCaptured = false;
  let baselineGhosttyProcessLines = [];
  let ownedGhosttyProcessLines = [];
  const provenGhosttyProcessIds = new Set();
  const attemptedGhosttyProcessIds = new Set();
  let ghosttyOwnershipFreezePromise = Promise.resolve();
  let ghosttyOwnershipFailureReason;
  let activeGhosttyOwnershipCdp;
  let ghosttyBaselineCaptured = false;
  let cleanupPromise;

  async function readProvenGhosttyProcesses() {
    return markProvenProcessIdentities({
      ownershipMarker: ghosttyOwnershipMarker,
      processLines: await readSkfiyGhosttyProcesses(),
      provenProcessIds: [...attemptedGhosttyProcessIds]
    });
  }

  function recordGhosttyOwnershipProof(value) {
    const proof = readSmokeProcessOwnershipProof(value, ghosttyOwnershipMarker);
    if (!proof) {
      return;
    }
    proof.processIds.forEach((pid) => provenGhosttyProcessIds.add(pid));
    evidence.skfiyGhosttyProvenProcessIds = [...provenGhosttyProcessIds];
    const newlyProvenProcessIds = proof.processIds.filter(
      (pid) => !attemptedGhosttyProcessIds.has(pid)
    );
    newlyProvenProcessIds.forEach((pid) => attemptedGhosttyProcessIds.add(pid));
    if (newlyProvenProcessIds.length === 0) {
      return;
    }
    ghosttyOwnershipFreezePromise = ghosttyOwnershipFreezePromise
      .then(async () => {
        const frozen = await freezeProvenProcessIdentities({
          baselineProcessLines: baselineGhosttyProcessLines,
          ownershipMarker: ghosttyOwnershipMarker,
          previouslyTrackedProcessLines: ownedGhosttyProcessLines,
          provenProcessIds: newlyProvenProcessIds,
          readCurrentProcessLines: readSkfiyGhosttyProcesses
        });
        ownedGhosttyProcessLines = frozen.trackedProcessLines;
        evidence.skfiyGhosttyOwnedProcessIds = parseProcessIds(ownedGhosttyProcessLines);
      })
      .catch((error) => {
        ghosttyOwnershipFailureReason = error instanceof Error ? error.message : String(error);
      });
  }

  async function installGhosttyOwnershipProof(cdp) {
    activeGhosttyOwnershipCdp = cdp;
    await cdp.send("Runtime.addBinding", { name: GHOSTTY_OWNERSHIP_BINDING_NAME });
    await evaluateRuntimeValue(cdp, createGhosttyOwnershipBindingExpression({
      marker: ghosttyOwnershipMarker
    }));
  }

  async function flushGhosttyOwnershipProof(cdp = activeGhosttyOwnershipCdp) {
    if (cdp) {
      try {
        await evaluateRuntimeValue(cdp, createGhosttyOwnershipRefreshExpression(
          ghosttyOwnershipMarker
        ));
      } catch (error) {
        ghosttyOwnershipFailureReason = error instanceof Error ? error.message : String(error);
        evidence.skfiyGhosttyOwnershipRefresh = "failed";
        evidence.skfiyGhosttyOwnershipRefreshReason = ghosttyOwnershipFailureReason;
      }
    }
    await ghosttyOwnershipFreezePromise;
  }

  async function freezeSkfiyOwnership() {
    const snapshot = await freezeOwnedSkfiyProcesses(
      baselineSkfiyProcessLines,
      ownedSkfiyProcessLines,
      options.port
    );
    ownedSkfiyLaunchRootProcessLines = [
      ...new Set([
        ...ownedSkfiyLaunchRootProcessLines,
        ...snapshot.launchRootProcessLines
      ])
    ];
    ownedSkfiyProcessLines = snapshot.ownedProcessLines;
    evidence.skfiyAppLaunchRootProcessIds = parseProcessIds(
      ownedSkfiyLaunchRootProcessLines
    );
    evidence.skfiyAppOwnedProcessIds = parseProcessIds(ownedSkfiyProcessLines);
    return snapshot;
  }

  async function cleanupSkfiyOwnership() {
    const cleanup = await cleanupFrozenSkfiyProcesses(ownedSkfiyProcessLines);
    cleanup.targetedProcessIds.forEach((pid) => targetedSkfiyProcessIds.add(pid));
    evidence.skfiyAppOwnedProcessIds = parseProcessIds(ownedSkfiyProcessLines);
    evidence.skfiyAppTargetedProcessIds = [...targetedSkfiyProcessIds];
    evidence.skfiyAppOwnedProcessIdsAfterCleanup = parseProcessIds(
      cleanup.remainingOwnedProcessLines
    );
    return cleanup;
  }

  async function performRunCleanup({ forceCleanup = false } = {}) {
    if (cleanupPromise) {
      return cleanupPromise;
    }

    cleanupPromise = (async () => {
      try {
        await flushGhosttyOwnershipProof();
        if (forceCleanup || !options.keepOpen) {
          if (skfiyBaselineCaptured) {
            try {
              await freezeSkfiyOwnership();
              const cleanup = await cleanupSkfiyOwnership();
              const remainingOwnedProcessLines = cleanup.remainingOwnedProcessLines;
              evidence.processesAfterCleanup = remainingOwnedProcessLines;
              evidence.skfiyAppCleanup = remainingOwnedProcessLines.length === 0
                && evidence.skfiyAppCleanup !== "failed"
                ? "passed"
                : "failed";

              if (remainingOwnedProcessLines.length > 0) {
                evidence.result = "skfiy-app-cleanup-failed";
                evidence.skfiyAppCleanupReason =
                  "Ghostty product smoke could not close every skfiy app process it created.";
                process.exitCode = process.exitCode ?? 1;
              }
            } catch (error) {
              evidence.skfiyAppCleanup = "failed";
              evidence.skfiyAppCleanupReason = error instanceof Error ? error.message : String(error);
              evidence.skfiyAppOwnedProcessIdsAfterCleanup = parseProcessIds(
                ownedSkfiyProcessLines
              );
              evidence.processesAfterCleanup = ownedSkfiyProcessLines;
              evidence.result = "skfiy-app-cleanup-failed";
              process.exitCode = process.exitCode ?? 1;
            }
          }
        } else if (skfiyBaselineCaptured) {
          evidence.skfiyAppCleanup = "kept-open";
        }

        if (ghosttyBaselineCaptured) {
          try {
            const cleanup = await cleanupTrackedProcesses({
              trackedProcessLines: ownedGhosttyProcessLines,
              readCurrentProcessLines: readProvenGhosttyProcesses
            });
            const remainingOwnedProcessLines = cleanup.remainingOwnedProcessLines;
            evidence.skfiyGhosttyOwnedProcessIds = parseProcessIds(ownedGhosttyProcessLines);
            evidence.skfiyGhosttyTargetedProcessIds = cleanup.targetedProcessIds;
            evidence.skfiyGhosttyOwnedProcessIdsAfterCleanup = parseProcessIds(
              remainingOwnedProcessLines
            );
            evidence.skfiyGhosttyCleanup = remainingOwnedProcessLines.length === 0
              && !ghosttyOwnershipFailureReason
              ? "passed"
              : "failed";

            if (remainingOwnedProcessLines.length > 0 || ghosttyOwnershipFailureReason) {
              if (evidence.result !== "skfiy-app-cleanup-failed") {
                evidence.result = "ghostty-cleanup-failed";
              }
              evidence.ghosttyCleanupReason = ghosttyOwnershipFailureReason
                ? `Ghostty product smoke could not prove cleanup ownership: ${ghosttyOwnershipFailureReason}`
                : "Ghostty product smoke could not close every Ghostty session it created.";
              process.exitCode = process.exitCode ?? 1;
            }
          } catch (error) {
            evidence.skfiyGhosttyCleanup = "failed";
            evidence.ghosttyCleanupReason = error instanceof Error ? error.message : String(error);
            if (evidence.result !== "skfiy-app-cleanup-failed") {
              evidence.result = "ghostty-cleanup-failed";
            }
            process.exitCode = process.exitCode ?? 1;
          }
        }
      } finally {
        await smokeLock?.release();
        smokeLock = undefined;
      }
    })();

    return cleanupPromise;
  }

  const signalCleanup = installSmokeSignalCleanup({
    cleanup: () => performRunCleanup({ forceCleanup: true }),
    onCleanupError: (error) => {
      evidence.result = "smoke-signal-cleanup-failed";
      evidence.error = error instanceof Error ? error.message : String(error);
    }
  });

  try {
    const focusStealBlocker = readGhosttyFocusStealBlocker(options);
    if (focusStealBlocker) {
      evidence.appLaunchViaOpen = false;
      evidence.launchSkipped = true;
      evidence.result = "blocked";
      evidence.reason = focusStealBlocker;
      if (options.requirePassed) {
        process.exitCode = 2;
      }
      return;
    }
    assertSmokeReady(options);
    smokeLock = await acquireSmokeLock({
      rootDir: ROOT_DIR,
      scriptName: "smoke:ghostty"
    });
    evidence.desktopPreflight = await createDesktopSessionPreflightEvidence({
      appPath: options.appPath
    });
    if (isDesktopSessionPreflightBlocked(evidence.desktopPreflight)) {
      evidence.events = [createDesktopSessionBlockedEvent(evidence.desktopPreflight)];
      evidence.result = "blocked";
      return;
    }

    baselineSkfiyProcessLines = await readSkfiyProcesses();
    skfiyBaselineCaptured = true;
    evidence.skfiyAppBaselineProcessIds = parseProcessIds(baselineSkfiyProcessLines);
    const conflictingSkfiyLaunchRootProcessLines = filterSkfiyLaunchRootProcessLines(
      baselineSkfiyProcessLines,
      options.port
    );
    evidence.skfiyAppCdpPortConflictProcessIds = parseProcessIds(
      conflictingSkfiyLaunchRootProcessLines
    );
    if (conflictingSkfiyLaunchRootProcessLines.length > 0) {
      const error = new Error(
        `CDP port ${options.port} is already used by a pre-existing skfiy instance.`
      );
      error.code = "skfiy-app-cdp-port-conflict";
      throw error;
    }

    baselineGhosttyProcessLines = await readSkfiyGhosttyProcesses();
    ghosttyBaselineCaptured = true;
    evidence.skfiyGhosttyBaselineProcessIds = parseProcessIds(baselineGhosttyProcessLines);

    await launchSkfiy(options);
    evidence.processesAfterLaunch = (
      await waitForOwnedSkfiyLaunch(freezeSkfiyOwnership, options.timeoutMs)
    ).currentProcessLines;

    const page = await waitForRendererPage(options.port, options.timeoutMs);
    evidence.processesAfterLaunch = (await freezeSkfiyOwnership()).currentProcessLines;
    const cdp = await createCdpClient(page.webSocketDebuggerUrl, {
      onGhosttyOwnershipProof: recordGhosttyOwnershipProof
    });

    try {
      await cdp.send("Runtime.enable");
      await cdp.send("Runtime.addBinding", { name: "skfiySmokeEvent" });
      await installGhosttyOwnershipProof(cdp);
      await cdp.send("Runtime.evaluate", {
        expression: installEventSinkExpression(),
        awaitPromise: true,
        returnByValue: true
      });

      if (options.plannerMode) {
        await cdp.send("Runtime.evaluate", {
          expression:
            `window.skfiy.setPlannerProviderSettings({ mode: ${JSON.stringify(options.plannerMode)} })`,
          awaitPromise: true,
          returnByValue: true
        });
      }

      const runs = [];
      for (const run of buildSmokeRunPlan(options)) {
        runs.push(await runSmokeCommand(cdp, options, run, {
          appLaunchViaOpen: evidence.appLaunchViaOpen,
          desktopPreflight: evidence.desktopPreflight,
          productPath: evidence.productPath,
          runnerHasTmux: evidence.runnerHasTmux
        }));
      }

      const permissions = await cdp.send("Runtime.evaluate", {
        expression: "window.skfiy.getPermissions()",
        awaitPromise: true,
        returnByValue: true
      });
      const runtimeStatus = await cdp.send("Runtime.evaluate", {
        expression: "window.skfiy.getRuntimeStatus()",
        awaitPromise: true,
        returnByValue: true
      });
      const startupWarnings = await cdp.send("Runtime.evaluate", {
        expression: "window.skfiy.getStartupWarnings()",
        awaitPromise: true,
        returnByValue: true
      });
      const plannerProviderSettings = await cdp.send("Runtime.evaluate", {
        expression: "window.skfiy.getPlannerProviderSettings()",
        awaitPromise: true,
        returnByValue: true
      });
      const appPolicySettings = await cdp.send("Runtime.evaluate", {
        expression: "window.skfiy.getAppPolicySettings()",
        awaitPromise: true,
        returnByValue: true
      });

      evidence.permissions = permissions.result?.value;
      evidence.runtimeStatus = runtimeStatus.result?.value;
      evidence.startupWarnings = startupWarnings.result?.value;
      evidence.plannerProviderSettings = plannerProviderSettings.result?.value;
      evidence.appPolicySettings = appPolicySettings.result?.value;
      evidence.events = cdp.events;
      evidence.runs = options.matrix ? runs : undefined;
      evidence.replayRecords = readReplayRecords(cdp.events);
      evidence.screenshots = await inspectReplayScreenshots(evidence.replayRecords);
      evidence.result = options.matrix
        ? classifyMatrixResult(runs)
        : runs[0]?.result ?? "no-events";
    } finally {
      await flushGhosttyOwnershipProof(cdp);
      if (activeGhosttyOwnershipCdp === cdp) {
        activeGhosttyOwnershipCdp = undefined;
      }
      cdp.close();
    }

    if (options.requirePassed && evidence.result !== "passed") {
      process.exitCode = 2;
    }
  } catch (error) {
    evidence.result = error?.code === "skfiy-app-cdp-port-conflict"
      ? "skfiy-app-cdp-port-conflict"
      : "error";
    evidence.error = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  } finally {
    try {
      await performRunCleanup();
    } catch (error) {
      evidence.result = "smoke-cleanup-failed";
      evidence.error = error instanceof Error ? error.message : String(error);
      process.exitCode = process.exitCode ?? 1;
    } finally {
      signalCleanup.dispose();
    }

    if (options.outputPath) {
      try {
        await writeSmokeEvidence(options.outputPath, evidence);
      } catch (error) {
        evidence.artifactError = error instanceof Error ? error.message : String(error);
        process.exitCode = process.exitCode ?? 1;
      }
    }

    process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
  }
}

function assertSmokeReady(options) {
  if (!existsSync(options.appPath)) {
    throw new Error(`App bundle is missing at ${options.appPath}. Run npm run build first.`);
  }

  if (typeof WebSocket !== "function") {
    throw new Error("This smoke script requires a Node runtime with global WebSocket support.");
  }
}

async function launchSkfiy(options) {
  await execFileAsync("open", [
    "-n",
    "-a",
    options.appPath,
    "--env",
    STRICT_APPROVAL_ENV,
    "--args",
    `--remote-debugging-port=${options.port}`
  ]);
}

async function waitForRendererPage(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastError;

  while (Date.now() < deadline) {
    try {
      const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => {
        if (!response.ok) {
          throw new Error(`CDP returned HTTP ${response.status}.`);
        }

        return response.json();
      });
      const page = pages.find((entry) => entry.type === "page" && entry.webSocketDebuggerUrl);

      if (page) {
        return page;
      }
    } catch (error) {
      lastError = error;
    }

    await sleep(250);
  }

  throw new Error(
    `Timed out waiting for skfiy renderer on CDP port ${port}.`
      + (lastError instanceof Error ? ` Last error: ${lastError.message}` : "")
  );
}

async function waitForOwnedSkfiyLaunch(freezeOwnedProcesses, timeoutMs) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const snapshot = await freezeOwnedProcesses();
    if (snapshot.launchRootProcessLines.length > 0) {
      return snapshot;
    }
    await sleep(50);
  }

  throw new Error(
    "Timed out waiting for the skfiy process launched with the smoke CDP port."
  );
}

async function runSmokeCommand(cdp, options, run, context) {
  const startIndex = cdp.events.length;

  await cdp.send("Runtime.evaluate", {
    expression: `window.skfiy.runCommand(${JSON.stringify(run.command)}, { mode: "active" })`,
    awaitPromise: true,
    returnByValue: true
  });
  await sleep(options.settleMs);

  if (run.approvalAction === "deny") {
    await cdp.send("Runtime.evaluate", {
      expression: "window.skfiy.getTaskControl().then((task) => { if (!task?.approval) throw new Error('Ghostty smoke denial is not plan-bound.'); return window.skfiy.denyTask({ executionId: task.executionId, planId: task.approval.planId }); })",
      awaitPromise: true,
      returnByValue: true
    });
    await sleep(options.settleMs);
  }

  const events = cdp.events.slice(startIndex);
  const replayRecords = readReplayRecords(events);
  const screenshots = await inspectReplayScreenshots(replayRecords);

  return {
    ...run,
    desktopPreflight: context.desktopPreflight,
    events,
    replayRecords,
    screenshots,
    result: classifySmokeRunEvidence({
      events,
      screenshots,
      requiresComputerUseEvidence: run.requiresComputerUseEvidence,
      ...context
    })
  };
}

async function createCdpClient(webSocketDebuggerUrl, {
  onGhosttyOwnershipProof = () => undefined
} = {}) {
  const ws = new WebSocket(webSocketDebuggerUrl);
  const pending = new Map();
  const events = [];
  let nextId = 1;

  ws.addEventListener("message", (raw) => {
    const message = JSON.parse(raw.data.toString());

    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);

      if (message.error) {
        reject(new Error(message.error.message));
      } else {
        resolve(message.result);
      }

      return;
    }

    if (
      message.method === "Runtime.bindingCalled"
      && message.params?.name === "skfiySmokeEvent"
    ) {
      events.push(JSON.parse(message.params.payload));
      return;
    }

    if (
      message.method === "Runtime.bindingCalled"
      && message.params?.name === GHOSTTY_OWNERSHIP_BINDING_NAME
    ) {
      try {
        onGhosttyOwnershipProof(JSON.parse(message.params.payload));
      } catch {
        // Invalid ownership proof is ignored and never broadens cleanup scope.
      }
    }
  });

  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  return {
    events,
    send(method, params = {}) {
      const id = nextId;
      nextId += 1;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    close() {
      ws.close();
    }
  };
}

async function evaluateRuntimeValue(cdp, expression) {
  const response = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  }
  return response.result?.value;
}

function installEventSinkExpression() {
  return `(() => {
    if (!window.skfiy) {
      throw new Error("window.skfiy preload API is unavailable.");
    }

    if (!window.__skfiySmokeInstalled) {
      window.__skfiySmokeInstalled = true;
      window.skfiy.onTaskEvent((event) => {
        globalThis.skfiySmokeEvent(JSON.stringify(event));
      });
    }

    return true;
  })()`;
}

function readReplayRecords(events) {
  return events
    .map((event) => event.replayRecord)
    .filter((record) => record && typeof record.screenshotPath === "string");
}

async function inspectReplayScreenshots(records) {
  return Promise.all(records.map(async (record) => {
    try {
      const file = await stat(record.screenshotPath);
      return {
        stage: record.stage,
        path: record.screenshotPath,
        exists: true,
        bytes: file.size,
        nonEmpty: file.size > 0
      };
    } catch (error) {
      return {
        stage: record.stage,
        path: record.screenshotPath,
        exists: false,
        nonEmpty: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }));
}

async function freezeOwnedSkfiyProcesses(
  baselineProcessLines,
  previouslyOwnedProcessLines = [],
  remoteDebuggingPort
) {
  const currentProcessLines = await readSkfiyProcesses();
  const postBaselineProcessLines = findNewProcessLines(
    baselineProcessLines,
    currentProcessLines
  );
  const launchRootProcessLines = filterSkfiyLaunchRootProcessLines(
    postBaselineProcessLines,
    remoteDebuggingPort
  );
  const newlyOwnedProcessLines = findProcessTreeLines(
    launchRootProcessLines,
    currentProcessLines
  );

  return {
    currentProcessLines,
    launchRootProcessLines,
    ownedProcessLines: [
      ...new Set([...previouslyOwnedProcessLines, ...newlyOwnedProcessLines])
    ]
  };
}

async function cleanupFrozenSkfiyProcesses(ownedSkfiyProcessLines) {
  return cleanupTrackedProcesses({
    trackedProcessLines: ownedSkfiyProcessLines,
    readCurrentProcessLines: readSkfiyProcesses
  });
}

async function readSkfiyProcesses() {
  return readParentedProcessLines(SKFIY_APP_PROCESS_PATTERN);
}

async function readSkfiyGhosttyProcesses() {
  return filterSkfiyGhosttySessionProcessLines(
    createStartedProcessIdentityLines(await readStartedProcessLines())
  );
}

async function readParentedProcessLines(pattern) {
  const script = `ps -axo pid=,ppid=,command= | grep -E ${JSON.stringify(pattern)} | grep -v grep || true`;
  const { stdout } = await execFileAsync("sh", ["-c", script]);
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

async function readStartedProcessLines() {
  const { stdout } = await execFileAsync("ps", ["-axo", "pid=,lstart=,command="]);
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

await main();
