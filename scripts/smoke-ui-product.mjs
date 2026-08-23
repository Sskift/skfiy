#!/usr/bin/env node
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  classifyUiSmokeEvidence,
  createDefaultUiSmokeOptions,
  createUiHelpText,
  formatUiLaunchCommand,
  parseUiSmokeArgs,
  HIDDEN_WINDOW_ENV,
  SMOKE_ASSISTANT_COMPUTER_USE_ENV,
  SMOKE_ASSISTANT_PROMPT_ENV,
  SMOKE_ASSISTANT_REPLY_ENV,
  SMOKE_ASSISTANT_RETRY_PROMPT_ENV,
  SMOKE_ASSISTANT_RETRY_REPLY_ENV,
  SMOKE_APP_SUPPORT_DIR_ENV,
  SMOKE_HOME_ENV,
  SMOKE_PET_SKIN_SOURCE_ENV,
  STRICT_APPROVAL_ENV,
  writeUiSmokeEvidence
} from "./smoke-ui-plan.mjs";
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
  filterSkfiyGhosttySessionProcessLines,
  filterSkfiyLaunchRootProcessLines,
  createStartedProcessIdentityLines,
  findNewProcessLines,
  findProcessTreeLines,
  parseProcessIds,
  SKFIY_APP_PROCESS_PATTERN
} from "./skfiy-process-matching.mjs";

const execFileAsync = promisify(execFile);
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");

async function main() {
  const defaults = createDefaultUiSmokeOptions(ROOT_DIR);
  const options = parseUiSmokeArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createUiHelpText(defaults));
    return;
  }

  const ghosttyOwnershipMarker = `skfiy-ui-smoke-${randomUUID()}`;

  const evidence = {
    timestamp: new Date().toISOString(),
    appPath: options.appPath,
    launch: formatUiLaunchCommand(options),
    launchMode: options.launchMode,
    stealsFocus: options.stealsFocus,
    appLaunchViaOpen: true,
    runnerHasTmux: Boolean(process.env.TMUX),
    productPath: options.productPath,
    artifactPath: options.outputPath,
    requiredFirstRunSteps: options.requiredFirstRunSteps,
    permissions: undefined,
    permissionDiagnostics: undefined,
    desktopSessionDiagnostics: undefined,
    startupWarnings: undefined,
    runtimeStatus: undefined,
    rendererScreenshot: undefined,
    layoutDiagnostics: undefined,
    petClicked: false,
    petKeyboard: undefined,
    petDrag: undefined,
    petSkinExperience: undefined,
    assistantConversation: undefined,
    browserContextSource: undefined,
    conversationContinuity: undefined,
    conversationRestart: undefined,
    isolatedAppSupport: false,
    isolatedHome: false,
    stopTurnBehavior: undefined,
    settingsOpenedViaContextMenu: false,
    firstRunReadinessVisible: false,
    firstRunSummary: undefined,
    firstRunSteps: [],
    firstRunActions: [],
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
  let smokeHomeDir;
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
    await evaluateValue(cdp, createGhosttyOwnershipBindingExpression({
      marker: ghosttyOwnershipMarker
    }));
  }

  async function flushGhosttyOwnershipProof(cdp = activeGhosttyOwnershipCdp) {
    if (cdp) {
      try {
        await evaluateValue(cdp, createGhosttyOwnershipRefreshExpression(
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
                  "Packaged UI smoke could not close every skfiy app process it created.";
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
          if (smokeHomeDir) {
            await fs.rm(smokeHomeDir, { force: true, recursive: true });
            evidence.isolatedAppSupportCleaned = true;
            evidence.isolatedHomeCleaned = true;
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
                ? `Packaged UI smoke could not prove Ghostty cleanup ownership: ${ghosttyOwnershipFailureReason}`
                : "Packaged UI smoke could not close every Ghostty session it created.";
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
    assertUiSmokeReady(options);
    smokeLock = await acquireSmokeLock({
      rootDir: ROOT_DIR,
      scriptName: "smoke:ui"
    });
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
    smokeHomeDir = await fs.mkdtemp(path.join(os.tmpdir(), "skfiy-ui-smoke-home-"));
    options.smokeHomeDir = smokeHomeDir;
    options.smokeAppSupportDir = path.join(
      smokeHomeDir,
      "Library",
      "Application Support",
      "skfiy"
    );
    options.smokePetSkinSourcePath = path.join(smokeHomeDir, "pet-skin-smoke.png");
    await fs.writeFile(
      options.smokePetSkinSourcePath,
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQAAAAA3bvkkAAAACklEQVQI12NgAAAAAgAB4iG8MwAAAABJRU5ErkJggg==",
        "base64"
      )
    );
    evidence.isolatedAppSupport = true;
    evidence.isolatedHome = true;
    evidence.launch = formatUiLaunchCommand(options);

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
      await installGhosttyOwnershipProof(cdp);
      await cdp.send("Page.enable");

      evidence.permissions = await evaluateValue(cdp, "window.skfiy.getPermissions()");
      evidence.permissionDiagnostics = await evaluateValue(
        cdp,
        "window.skfiy.getPermissionDiagnostics()"
      );
      evidence.desktopSessionDiagnostics = await evaluateValue(
        cdp,
        "window.skfiy.getDesktopSessionDiagnostics()"
      );
      evidence.runtimeStatus = await evaluateValue(cdp, "window.skfiy.getRuntimeStatus()");
      evidence.startupWarnings = await evaluateValue(cdp, "window.skfiy.getStartupWarnings()");

      Object.assign(
        evidence,
        await evaluateValue(
          cdp,
          createInspectFirstRunReadinessExpression(
            options.settleMs,
            options.smokeAssistantRetryPrompt
          )
        )
      );
      evidence.layoutDiagnostics = await evaluateValue(
        cdp,
        createInspectSettingsLayoutExpression(options.settleMs)
      );
      evidence.rendererScreenshot = await captureRendererScreenshot(cdp, options);
    } finally {
      await flushGhosttyOwnershipProof(cdp);
      if (activeGhosttyOwnershipCdp === cdp) {
        activeGhosttyOwnershipCdp = undefined;
      }
      cdp.close();
    }

    const expectedSessionId = evidence.conversationContinuity?.originalSessionId;
    evidence.conversationRestart = await verifyConversationRestart(
      options,
      expectedSessionId,
      {
        cleanupSkfiyProcesses: cleanupSkfiyOwnership,
        freezeOwnedProcesses: freezeSkfiyOwnership
      }
    );
    if (evidence.conversationContinuity) {
      evidence.conversationContinuity.restartRestored = evidence.conversationRestart.result === "passed";
    }
    evidence.result = classifyUiSmokeEvidence(evidence);

    if (options.requirePassed && evidence.result !== "passed") {
      process.exitCode = 2;
    }
  } catch (error) {
    const skfiyAppCleanupFailed = error?.code === "skfiy-app-cleanup-failed";
    evidence.result = error?.code === "skfiy-app-cdp-port-conflict"
      ? "skfiy-app-cdp-port-conflict"
      : skfiyAppCleanupFailed
        ? "skfiy-app-cleanup-failed"
        : "error";
    evidence.error = error instanceof Error ? error.message : String(error);
    if (skfiyAppCleanupFailed) {
      evidence.skfiyAppCleanup = "failed";
      evidence.skfiyAppCleanupReason = evidence.error;
    }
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
        await writeUiSmokeEvidence(options.outputPath, evidence);
      } catch (error) {
        evidence.artifactError = error instanceof Error ? error.message : String(error);
        process.exitCode = process.exitCode ?? 1;
      }
    }

    process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
  }
}

function assertUiSmokeReady(options) {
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
    ...(options.launchMode === "hidden" ? ["-g"] : []),
    "-a",
    options.appPath,
    "--env",
    STRICT_APPROVAL_ENV,
    "--env",
    SMOKE_ASSISTANT_COMPUTER_USE_ENV,
    ...(options.launchMode === "hidden" ? ["--env", HIDDEN_WINDOW_ENV] : []),
    ...(options.smokeAssistantPrompt
      ? ["--env", `${SMOKE_ASSISTANT_PROMPT_ENV}=${options.smokeAssistantPrompt}`]
      : []),
    ...(options.smokeAssistantReply
      ? ["--env", `${SMOKE_ASSISTANT_REPLY_ENV}=${options.smokeAssistantReply}`]
      : []),
    ...(options.smokeAssistantRetryPrompt
      ? ["--env", `${SMOKE_ASSISTANT_RETRY_PROMPT_ENV}=${options.smokeAssistantRetryPrompt}`]
      : []),
    ...(options.smokeAssistantRetryReply
      ? ["--env", `${SMOKE_ASSISTANT_RETRY_REPLY_ENV}=${options.smokeAssistantRetryReply}`]
      : []),
    ...(options.smokeAppSupportDir
      ? ["--env", `${SMOKE_APP_SUPPORT_DIR_ENV}=${options.smokeAppSupportDir}`]
      : []),
    ...(options.smokeHomeDir
      ? ["--env", `${SMOKE_HOME_ENV}=${options.smokeHomeDir}`]
      : []),
    ...(options.smokePetSkinSourcePath
      ? ["--env", `${SMOKE_PET_SKIN_SOURCE_ENV}=${options.smokePetSkinSourcePath}`]
      : []),
    "--args",
    `--remote-debugging-port=${options.port}`
  ]);
}

async function verifyConversationRestart(options, expectedSessionId, processOwnership) {
  if (!expectedSessionId) {
    return {
      result: "missing",
      source: "packaged-app-conversation-restart",
      expectedSessionId: null,
      activeSessionId: null,
      pickerTitle: ""
    };
  }

  const cleanup = await processOwnership.cleanupSkfiyProcesses();
  if (cleanup.remainingOwnedProcessLines.length > 0) {
    const error = new Error(
      "Packaged UI smoke could not close its first skfiy app process before restart."
    );
    error.code = "skfiy-app-cleanup-failed";
    throw error;
  }

  await sleep(250);
  await launchSkfiy(options);
  await waitForOwnedSkfiyLaunch(
    processOwnership.freezeOwnedProcesses,
    options.timeoutMs
  );
  const page = await waitForRendererPage(options.port, options.timeoutMs);
  await processOwnership.freezeOwnedProcesses();
  const cdp = await createCdpClient(page.webSocketDebuggerUrl);

  try {
    await cdp.send("Runtime.enable");
    const result = await evaluateValue(cdp, [
      "(async () => {",
      `const expectedSessionId = ${JSON.stringify(expectedSessionId)};`,
      "const snapshot = await window.skfiy.getConversationHistory();",
      "const session = snapshot.sessions.find((candidate) => candidate.id === expectedSessionId);",
      "const pet = Array.from(document.querySelectorAll('[aria-label]')).find((element) => /skfiy desktop pet/i.test(element.getAttribute('aria-label') || ''));",
      "pet?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));",
      "const deadline = Date.now() + 3000;",
      "let picker;",
      "while (Date.now() < deadline && !picker) {",
      "  picker = document.querySelector('button[aria-label=\"打开会话导航\"]');",
      "  if (!picker) await new Promise((resolve) => window.setTimeout(resolve, 50));",
      "}",
      "const pickerTitle = picker?.textContent?.trim() || '';",
      "const typedMessageKinds = session?.turns.flatMap((turn) => turn.messages.map((message) => message.kind)) || [];",
      "return {",
      "  activeSessionId: snapshot.lastActiveSessionId,",
      "  expectedSessionId,",
      "  pickerTitle,",
      "  sessionTitle: session?.title || '',",
      "  typedMessageKinds,",
      "  result: snapshot.lastActiveSessionId === expectedSessionId",
      "    && session?.title === 'UI smoke conversation'",
      "    && typedMessageKinds.includes('user-text')",
      "    && typedMessageKinds.includes('agent-reply') ? 'passed' : 'failed',",
      "  source: 'packaged-app-conversation-restart'",
      "};",
      "})()"
    ].join("\n"));
    return result;
  } finally {
    cdp.close();
  }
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

async function createCdpClient(webSocketDebuggerUrl, {
  onGhosttyOwnershipProof = () => undefined
} = {}) {
  const ws = new WebSocket(webSocketDebuggerUrl);
  const pending = new Map();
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

async function evaluateValue(cdp, expression) {
  const response = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  });

  if (response.exceptionDetails) {
    throw new Error(formatRuntimeExceptionDetails(response.exceptionDetails));
  }

  return response.result?.value;
}

function createInspectFirstRunReadinessExpression(settleMs, smokeAssistantRetryPrompt) {
  return [
    "(() => {",
    inspectFirstRunReadinessExpression.toString(),
    exercisePetKeyboard.toString(),
    exercisePetDrag.toString(),
    exerciseVisiblePetEdgeChecks.toString(),
    exercisePetPanelLayoutAtAnchor.toString(),
    exercisePetSkinExperience.toString(),
    exerciseAssistantConversation.toString(),
    exerciseConversationContinuity.toString(),
    inspectBrowserContextSource.toString(),
    dragPetByDelta.toString(),
    readVisiblePetDragSnapshot.toString(),
    readRendererScreenBounds.toString(),
    inferDisplayOrigin.toString(),
    readFiniteMetric.toString(),
    isLocalRectContainedInWindow.toString(),
    isLocalRectContainedInWorkArea.toString(),
    isPetAnchorStable.toString(),
    isVisibleEdgeAligned.toString(),
    hasVisiblePetEdgeChecks.toString(),
    exerciseStopTurnBehavior.toString(),
    readTaskControlDomEvidence.toString(),
    summarizeTaskEvents.toString(),
    waitForDomCondition.toString(),
    waitForTaskEvent.toString(),
    setTextAreaValue.toString(),
    dispatchPetPointerEvent.toString(),
    rectToPlainObject.toString(),
    roundMetric.toString(),
    hasWindowBounds.toString(),
    `return inspectFirstRunReadinessExpression(${JSON.stringify(settleMs)}, ${JSON.stringify(smokeAssistantRetryPrompt)});`,
    "})()"
  ].join("\n");
}

function createInspectSettingsLayoutExpression(settleMs) {
  return [
    "(() => {",
    inspectSettingsLayoutExpression.toString(),
    readButtonIconAlignmentDiagnostics.toString(),
    rectToPlainObject.toString(),
    roundMetric.toString(),
    `return inspectSettingsLayoutExpression(${JSON.stringify(settleMs)});`,
    "})()"
  ].join("\n");
}

async function captureRendererScreenshot(cdp, options) {
  if (!options.outputPath) {
    return {
      source: "cdp Page.captureScreenshot",
      path: null,
      exists: false,
      bytes: 0
    };
  }

  const outputPath = replaceOutputExtension(options.outputPath, ".png");
  const response = await cdp.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true
  });
  const bytes = Buffer.from(String(response.data ?? ""), "base64");

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, bytes);

  return {
    source: "cdp Page.captureScreenshot",
    path: outputPath,
    exists: true,
    bytes: bytes.length
  };
}

function replaceOutputExtension(outputPath, extension) {
  const parsed = path.parse(outputPath);
  return path.join(parsed.dir, `${parsed.name}${extension}`);
}

function formatRuntimeExceptionDetails(exceptionDetails) {
  const parts = [
    exceptionDetails.exception?.description,
    exceptionDetails.text,
    exceptionDetails.stackTrace?.callFrames
      ?.map((frame) => `${frame.functionName || "<anonymous>"}:${frame.lineNumber + 1}:${frame.columnNumber + 1}`)
      .join("\n")
  ].filter(Boolean);

  return parts.join("\n") || "Renderer evaluation failed.";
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

async function readProcessLines(pattern) {
  const script = `ps -axo pid=,command= | grep -E ${JSON.stringify(pattern)} | grep -v grep || true`;
  const { stdout } = await execFileAsync("sh", ["-c", script]);
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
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

async function inspectFirstRunReadinessExpression(settleMs, smokeAssistantRetryPrompt) {
  const pet = Array.from(document.querySelectorAll("[aria-label]")).find((element) =>
    /skfiy desktop pet/i.test(element.getAttribute("aria-label") ?? "")
  );
  const petKeyboard = await exercisePetKeyboard(pet);
  const petDrag = await exercisePetDrag(pet);
  const assistantConversation = await exerciseAssistantConversation(pet);
  const conversationContinuity = await exerciseConversationContinuity(smokeAssistantRetryPrompt);
  const browserContextSource = await inspectBrowserContextSource();
  const stopTurnBehavior = await exerciseStopTurnBehavior();

  if (pet) {
    pet.dispatchEvent(new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      view: window
    }));
  }

  const firstRunReadinessVisible = await waitForDomCondition(
    () => document.querySelector('[aria-label="首次运行就绪检查"]'),
    Math.max(30_000, settleMs)
  );
  const settings = document.querySelector('[aria-label="skfiy settings"]');
  const petSkinExperience = await exercisePetSkinExperience(pet);
  const firstRunReadiness = document.querySelector('[aria-label="首次运行就绪检查"]');
  const firstRunSteps = firstRunReadiness
    ? Array.from(firstRunReadiness.querySelectorAll(".first-run-step")).map((step) => ({
        id: step.getAttribute("data-step-id") ?? "",
        requirement: step.getAttribute("data-requirement") ?? "",
        state: step.getAttribute("data-state") ?? "",
        stateText: step.querySelector(".first-run-step-heading b")?.textContent?.trim() ?? "",
        reason: step.querySelector(".first-run-step-detail p")?.textContent?.trim() ?? "",
        nextAction: step.querySelector(".first-run-step-detail small")?.textContent?.trim() ?? "",
        actionLabels: Array.from(step.querySelectorAll("button"))
          .map((button) => button.getAttribute("aria-label") ?? "")
          .filter(Boolean)
      }))
    : [];
  const firstRunActions = firstRunReadiness
    ? Array.from(firstRunReadiness.querySelectorAll("button"))
        .map((button) => button.getAttribute("aria-label") ?? "")
        .filter(Boolean)
    : [];
  const firstRunSummary = firstRunReadiness
    ? {
        chatStatus: firstRunReadiness.querySelector(".first-run-heading span")?.textContent?.trim() ?? "",
        computerUseStatus: firstRunReadiness.querySelector(".first-run-scope")?.textContent?.trim() ?? "",
        resumeStepId: firstRunReadiness.getAttribute("data-resume-step") ?? ""
      }
    : undefined;

  return {
    petClicked: Boolean(pet),
    petKeyboard,
    petDrag,
    petSkinExperience,
    assistantConversation,
    browserContextSource,
    conversationContinuity,
    stopTurnBehavior,
    settingsOpenedViaContextMenu: Boolean(settings),
    firstRunReadinessVisible: firstRunReadinessVisible && Boolean(firstRunReadiness),
    firstRunSummary,
    firstRunSteps,
    firstRunActions,
    visibleText: document.body.innerText.slice(0, 2_000)
  };
}

async function inspectBrowserContextSource() {
  const evidenceSource = "renderer-browser-context-source-product-path";
  const source = document.querySelector('[aria-label="Browser Context source"]');
  const expand = source?.querySelector('button[aria-label="展开 Browser Context 来源"]');
  expand?.click();
  const expanded = await waitForDomCondition(() => Boolean(
    source?.querySelector('[aria-label="Browser Context controls"]')
  ));
  const controls = source?.querySelector('[aria-label="Browser Context controls"]');
  const actionLabels = controls
    ? Array.from(controls.querySelectorAll("button"))
      .map((button) => button.getAttribute("aria-label") ?? "")
      .filter(Boolean)
    : [];
  const pause = source?.querySelector('button[aria-label="暂停 Browser Context"]');
  const clear = source?.querySelector('button[aria-label="清除当前轮 Browser Context"]');
  const disconnect = source?.querySelector('button[aria-label="断开 Browser Context"]');
  const text = source?.textContent ?? "";
  const rawContextVisible = /https?:\/\//iu.test(text) || Boolean(
    source && Array.from(source.querySelectorAll("*")).some((element) =>
      Array.from(element.attributes).some((attribute) =>
        /^(?:data-)?(?:url|request-id|visible-text|form-value)$/iu.test(attribute.name)
      )
    )
  );
  const state = source?.getAttribute("data-state") ?? "missing";
  const freshness = source?.getAttribute("data-freshness") ?? "missing";
  const dataReady = source?.getAttribute("data-ready") === "true";
  const readyClaimVisible = /\bReady\b|Will share with this turn/iu.test(text);
  const visible = Boolean(source);
  const tabListVisible = Boolean(
    source?.querySelector('[aria-label="Browser Context 标签页"]')
  );
  const passed = visible
    && expanded
    && state === "disconnected"
    && freshness === "unknown"
    && !dataReady
    && !readyClaimVisible
    && !rawContextVisible
    && actionLabels.includes("刷新 Browser Context")
    && actionLabels.includes("暂停 Browser Context")
    && actionLabels.includes("清除当前轮 Browser Context")
    && actionLabels.includes("断开 Browser Context")
    && pause instanceof HTMLButtonElement
    && pause.disabled
    && clear instanceof HTMLButtonElement
    && clear.disabled
    && disconnect instanceof HTMLButtonElement
    && disconnect.disabled
    && tabListVisible;

  return {
    result: passed ? "passed" : "failed",
    source: evidenceSource,
    visible,
    expanded,
    state,
    freshness,
    dataReady,
    readyClaimVisible,
    rawContextVisible,
    actionLabels,
    pauseDisabled: pause instanceof HTMLButtonElement && pause.disabled,
    clearDisabled: clear instanceof HTMLButtonElement && clear.disabled,
    disconnectDisabled: disconnect instanceof HTMLButtonElement && disconnect.disabled,
    tabListVisible
  };
}

async function exercisePetSkinExperience(pet) {
  const source = "renderer-pet-skin-settings-product-path";
  const initialSkinId = pet?.getAttribute("data-pet-skin") ?? "missing";

  try {
    const panelReady = await waitForDomCondition(
      () => document.querySelector('[aria-label="Pet skin 设置"]'),
      3_000
    );
    if (!pet || !panelReady) {
      throw new Error("Pet skin settings are unavailable.");
    }

    const importButton = document.querySelector('button[aria-label="选择本地图片"]');
    const resetButton = document.querySelector('button[aria-label="恢复默认外观"]');
    importButton?.focus();
    const controlsFocusable = document.activeElement === importButton
      && !importButton.disabled
      && resetButton instanceof HTMLButtonElement;
    importButton?.click();

    const previewReady = await waitForDomCondition(
      () => document.querySelector('[aria-label="皮肤预览"][data-pet-skin="luoxiaohei-local"]'),
      5_000
    );
    const preview = document.querySelector('[aria-label="皮肤预览"]');
    const previewSkinId = preview?.getAttribute("data-pet-skin") ?? "missing";
    const skinIdBeforeApply = pet.getAttribute("data-pet-skin") ?? "missing";
    const previewDidNotApply = previewReady && skinIdBeforeApply === initialSkinId;
    const localOnlyNoticeVisible = document.querySelector('[aria-label="Pet skin 设置"]')
      ?.textContent?.includes("仅本机") === true;

    document.querySelector('button[aria-label="应用并保存"]')?.click();
    const applied = await waitForDomCondition(
      () => pet.getAttribute("data-pet-skin") === "luoxiaohei-local",
      5_000
    );
    const skinIdAfterApply = pet.getAttribute("data-pet-skin") ?? "missing";

    document.querySelector('button[aria-label="恢复默认外观"]')?.click();
    const reset = await waitForDomCondition(
      () => pet.getAttribute("data-pet-skin") === "skfiy-black-cat",
      5_000
    );
    const skinIdAfterReset = pet.getAttribute("data-pet-skin") ?? "missing";
    const installedOptionPreserved = Boolean(
      document.querySelector('input[type="radio"][value="luoxiaohei-local"]')
    );
    importButton?.click();
    const cancelPreviewReady = await waitForDomCondition(
      () => document.querySelector('[aria-label="皮肤预览"][data-pet-skin="luoxiaohei-local"]'),
      5_000
    );
    document.querySelector('button[aria-label="取消预览"]')?.click();
    const cancelledPreview = cancelPreviewReady && await waitForDomCondition(
      () => !document.querySelector('[aria-label="皮肤预览"]'),
      5_000
    );
    const skinIdAfterCancel = pet.getAttribute("data-pet-skin") ?? "missing";
    const passed = previewReady
      && previewDidNotApply
      && applied
      && reset
      && cancelledPreview
      && skinIdAfterCancel === "skfiy-black-cat"
      && installedOptionPreserved
      && localOnlyNoticeVisible
      && controlsFocusable;

    return {
      result: passed ? "passed" : "failed",
      source,
      initialSkinId,
      previewSkinId,
      skinIdBeforeApply,
      previewDidNotApply,
      skinIdAfterApply,
      skinIdAfterReset,
      cancelledPreview,
      skinIdAfterCancel,
      installedOptionPreserved,
      localOnlyNoticeVisible,
      controlsFocusable
    };
  } catch (error) {
    return {
      result: "failed",
      source,
      initialSkinId,
      previewSkinId: "missing",
      skinIdBeforeApply: pet?.getAttribute("data-pet-skin") ?? "missing",
      previewDidNotApply: false,
      skinIdAfterApply: "missing",
      skinIdAfterReset: "missing",
      cancelledPreview: false,
      skinIdAfterCancel: pet?.getAttribute("data-pet-skin") ?? "missing",
      installedOptionPreserved: false,
      localOnlyNoticeVisible: false,
      controlsFocusable: false,
      reason: error instanceof Error ? error.message : String(error)
    };
  }
}

async function exercisePetKeyboard(pet) {
  const source = "renderer-keyboard-pet-entry";
  if (!pet || pet.tagName.toLowerCase() !== "button") {
    return {
      result: "missing",
      source,
      nativeButton: false,
      chatOpened: false,
      settingsOpened: false,
      restoredCompact: false,
      chatShortcutFocused: false,
      settingsShortcutFocused: false
    };
  }

  pet.focus();
  const chatShortcutFocused = document.activeElement === pet;
  pet.dispatchEvent(new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key: "Enter"
  }));
  const chatOpened = await waitForDomCondition(
    () => document.querySelector('[aria-label="skfiy assistant panel"]'),
    2_000
  );

  pet.focus();
  const settingsShortcutFocused = document.activeElement === pet;
  pet.dispatchEvent(new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key: "F10",
    shiftKey: true
  }));
  const settingsOpened = await waitForDomCondition(
    () => document.querySelector('[aria-label="skfiy settings"]'),
    2_000
  );
  pet.dispatchEvent(new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    view: window
  }));
  const restoredCompact = await waitForDomCondition(
    () => !document.querySelector('[aria-label="skfiy settings"]'),
    2_000
  );
  await new Promise((resolve) => window.setTimeout(resolve, 250));

  return {
    result: chatShortcutFocused
      && chatOpened
      && settingsShortcutFocused
      && settingsOpened
      && restoredCompact
      ? "passed"
      : "failed",
    source,
    nativeButton: true,
    chatOpened,
    settingsOpened,
    restoredCompact,
    chatShortcutFocused,
    settingsShortcutFocused,
    shortcuts: pet.getAttribute("aria-keyshortcuts") ?? ""
  };
}

async function inspectSettingsLayoutExpression(settleMs) {
  const pet = Array.from(document.querySelectorAll("[aria-label]")).find((element) =>
    /skfiy desktop pet/i.test(element.getAttribute("aria-label") ?? "")
  );

  if (pet && !document.querySelector('[aria-label="skfiy settings"]')) {
    pet.dispatchEvent(new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      view: window
    }));
  }

  await new Promise((resolve) => window.setTimeout(resolve, settleMs));
  document.querySelector('[aria-label="权限"]')?.scrollIntoView({
    block: "nearest",
    inline: "nearest"
  });
  await new Promise((resolve) => window.setTimeout(resolve, 120));

  return {
    settingsVisible: Boolean(document.querySelector('[aria-label="skfiy settings"]')),
    permissionPanelVisible: Boolean(document.querySelector('[aria-label="权限"]')),
    buttonIconAlignment: readButtonIconAlignmentDiagnostics(),
    visibleText: document.body.innerText.slice(0, 2_000)
  };
}

function readButtonIconAlignmentDiagnostics() {
  const items = Array.from(document.querySelectorAll("button"))
    .flatMap((button) => {
      const icon = button.querySelector("svg");

      if (!icon) {
        return [];
      }

      const buttonRect = button.getBoundingClientRect();
      const iconRect = icon.getBoundingClientRect();
      const centerDeltaX = roundMetric(
        iconRect.left + iconRect.width / 2 - (buttonRect.left + buttonRect.width / 2)
      );
      const centerDeltaY = roundMetric(
        iconRect.top + iconRect.height / 2 - (buttonRect.top + buttonRect.height / 2)
      );
      const maxCenterDelta = roundMetric(Math.max(Math.abs(centerDeltaX), Math.abs(centerDeltaY)));

      return [{
        label: button.getAttribute("aria-label") || button.textContent.trim().slice(0, 80),
        button: rectToPlainObject(buttonRect),
        icon: rectToPlainObject(iconRect),
        centerDeltaX,
        centerDeltaY,
        maxCenterDelta,
        aligned: maxCenterDelta <= 1.5
      }];
    });
  const maxCenterDelta = roundMetric(
    Math.max(0, ...items.map((item) => item.maxCenterDelta))
  );

  return {
    result: items.length === 0
      ? "missing"
      : items.every((item) => item.aligned)
        ? "passed"
        : "misaligned",
    maxCenterDelta,
    threshold: 1.5,
    items
  };
}

function rectToPlainObject(rect) {
  return {
    x: roundMetric(rect.x),
    y: roundMetric(rect.y),
    width: roundMetric(rect.width),
    height: roundMetric(rect.height),
    top: roundMetric(rect.top),
    right: roundMetric(rect.right),
    bottom: roundMetric(rect.bottom),
    left: roundMetric(rect.left)
  };
}

function roundMetric(value) {
  return Math.round(value * 100) / 100;
}

async function exercisePetDrag(pet) {
  const skfiy = window.skfiy;
  const moveEvents = [
    { deltaX: 12, deltaY: -58 },
    { deltaX: 0, deltaY: -30 }
  ];

  if (
    !pet
    || typeof PointerEvent !== "function"
    || typeof skfiy?.moveWindowBy !== "function"
    || typeof skfiy?.getWindowBounds !== "function"
  ) {
    return {
      result: "missing",
      source: "renderer-pointer-events-window-bounds",
      beforeBounds: null,
      afterBounds: null,
      beforeVisiblePet: null,
      afterVisiblePet: null,
      beforePetContainedInWindow: false,
      afterPetContainedInWindow: false,
      beforeVisualContainedInWindow: false,
      afterVisualContainedInWindow: false,
      visibleEdgeChecks: [],
      moveEvents,
      totalDeltaX: 0,
      totalDeltaY: 0,
      upwardMovement: false,
      suppressedClickAfterDrag: false
    };
  }

  const beforeSnapshot = await readVisiblePetDragSnapshot(pet, skfiy);
  const beforeBounds = beforeSnapshot?.windowBounds ?? null;

  dispatchPetPointerEvent(pet, "pointerdown", { screenX: 100, screenY: 100, buttons: 1 });
  dispatchPetPointerEvent(pet, "pointermove", { screenX: 112, screenY: 42, buttons: 1 });
  dispatchPetPointerEvent(pet, "pointermove", { screenX: 112, screenY: 12, buttons: 1 });
  dispatchPetPointerEvent(pet, "pointerup", { screenX: 112, screenY: 12, buttons: 0 });
  await new Promise((resolve) => window.setTimeout(resolve, 250));

  const afterSnapshot = await readVisiblePetDragSnapshot(pet, skfiy);
  const afterBounds = afterSnapshot?.windowBounds ?? null;
  const visibleEdgeChecks = await exerciseVisiblePetEdgeChecks(pet, skfiy);

  pet.dispatchEvent(new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    view: window
  }));

  const totalDeltaX = hasWindowBounds(beforeSnapshot?.visiblePet) && hasWindowBounds(afterSnapshot?.visiblePet)
    ? afterSnapshot.visiblePet.x - beforeSnapshot.visiblePet.x
    : hasWindowBounds(beforeBounds) && hasWindowBounds(afterBounds)
      ? afterBounds.x - beforeBounds.x
      : 0;
  const totalDeltaY = hasWindowBounds(beforeSnapshot?.visiblePet) && hasWindowBounds(afterSnapshot?.visiblePet)
    ? afterSnapshot.visiblePet.y - beforeSnapshot.visiblePet.y
    : hasWindowBounds(beforeBounds) && hasWindowBounds(afterBounds)
      ? afterBounds.y - beforeBounds.y
      : 0;
  const suppressedClickAfterDrag = !document.querySelector('[aria-label="skfiy assistant input"]')
    && !document.querySelector('[aria-label="skfiy settings"]');

  return {
    result: hasWindowBounds(beforeBounds)
      && hasWindowBounds(afterBounds)
      && beforeSnapshot?.petContainedInWindow === true
      && afterSnapshot?.petContainedInWindow === true
      && beforeSnapshot?.visualContainedInWindow === true
      && afterSnapshot?.visualContainedInWindow === true
      && hasVisiblePetEdgeChecks(visibleEdgeChecks)
      && totalDeltaY < 0
      && suppressedClickAfterDrag
      ? "passed"
      : "failed",
    source: "renderer-pointer-events-window-bounds",
    beforeBounds,
    afterBounds,
    beforeVisiblePet: beforeSnapshot?.visiblePet ?? null,
    afterVisiblePet: afterSnapshot?.visiblePet ?? null,
    beforePetContainedInWindow: beforeSnapshot?.petContainedInWindow ?? false,
    afterPetContainedInWindow: afterSnapshot?.petContainedInWindow ?? false,
    beforeVisualContainedInWindow: beforeSnapshot?.visualContainedInWindow ?? false,
    afterVisualContainedInWindow: afterSnapshot?.visualContainedInWindow ?? false,
    visibleEdgeChecks,
    moveEvents,
    totalDeltaX,
    totalDeltaY,
    upwardMovement: totalDeltaY < 0,
    suppressedClickAfterDrag
  };
}

async function exerciseVisiblePetEdgeChecks(pet, skfiy) {
  const moves = [
    { edge: "top", deltaX: 0, deltaY: -10_000 },
    { edge: "left", deltaX: -10_000, deltaY: 0 },
    { edge: "right", deltaX: 10_000, deltaY: 0 },
    { edge: "bottom", deltaX: 0, deltaY: 10_000 }
  ];
  const checks = [];

  for (const move of moves) {
    await dragPetByDelta(pet, move.deltaX, move.deltaY);

    const snapshot = await readVisiblePetDragSnapshot(pet, skfiy);
    const panelLayout = snapshot
      ? await exercisePetPanelLayoutAtAnchor(pet, skfiy, snapshot)
      : null;
    const passed = Boolean(snapshot)
      && snapshot.petContainedInWindow
      && snapshot.visualContainedInWindow
      && panelLayout?.passed === true
      && isVisibleEdgeAligned(move.edge, snapshot);

    checks.push({
      edge: move.edge,
      requestedDelta: { x: move.deltaX, y: move.deltaY },
      passed,
      tolerance: 2,
      windowBounds: snapshot?.windowBounds ?? null,
      petRect: snapshot?.petRect ?? null,
      visualRect: snapshot?.visualRect ?? null,
      petContainedInWindow: snapshot?.petContainedInWindow ?? false,
      visualContainedInWindow: snapshot?.visualContainedInWindow ?? false,
      panelLayout,
      visiblePet: snapshot?.visiblePet ?? null,
      displayBounds: snapshot?.screenBounds?.displayBounds ?? null,
      usableBounds: snapshot?.screenBounds?.usableBounds ?? null
    });
  }

  return checks;
}

async function exercisePetPanelLayoutAtAnchor(pet, skfiy, beforeSnapshot) {
  const assistantPanelSelector = '.assistant-bubble[aria-label="skfiy assistant panel"]';
  const interactivePanelSelector = [
    assistantPanelSelector,
    '.assistant-bubble[aria-label="skfiy settings"]'
  ].join(", ");
  const dispatchClick = () => pet.dispatchEvent(new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    view: window
  }));
  const dispatchContextMenu = () => pet.dispatchEvent(new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    view: window
  }));

  dispatchClick();
  await new Promise((resolve) => window.setTimeout(resolve, 40));
  if (!document.querySelector(assistantPanelSelector)) {
    dispatchClick();
  }

  const opened = await waitForDomCondition(
    () => document.querySelector(assistantPanelSelector),
    2_000
  );
  await new Promise((resolve) => window.setTimeout(resolve, 250));

  const expandedSnapshot = opened
    ? await readVisiblePetDragSnapshot(pet, skfiy)
    : null;
  const panel = document.querySelector(assistantPanelSelector);
  const panelRect = panel
    ? rectToPlainObject(panel.getBoundingClientRect())
    : null;
  const placement = document.querySelector(".pet-stage")
    ?.getAttribute("data-pet-panel-placement") ?? null;
  const openAnchorStable = Boolean(expandedSnapshot)
    && isPetAnchorStable(beforeSnapshot.visiblePet, expandedSnapshot.visiblePet);
  const panelContainedInWorkArea = Boolean(expandedSnapshot && panelRect)
    && isLocalRectContainedInWorkArea(
      panelRect,
      expandedSnapshot.windowBounds,
      expandedSnapshot.screenBounds.usableBounds
    );

  if (opened) {
    dispatchContextMenu();
    await new Promise((resolve) => window.setTimeout(resolve, 40));
    dispatchContextMenu();
  }
  const closed = await waitForDomCondition(
    () => !document.querySelector(interactivePanelSelector),
    2_000
  );
  await new Promise((resolve) => window.setTimeout(resolve, 250));
  const closedSnapshot = closed
    ? await readVisiblePetDragSnapshot(pet, skfiy)
    : null;
  const closeAnchorStable = Boolean(closedSnapshot)
    && isPetAnchorStable(beforeSnapshot.visiblePet, closedSnapshot.visiblePet);

  return {
    passed: Boolean(
      opened
      && closed
      && openAnchorStable
      && closeAnchorStable
      && panelContainedInWorkArea
    ),
    placement,
    openAnchorStable,
    closeAnchorStable,
    panelContainedInWorkArea,
    panelRect,
    expandedWindowBounds: expandedSnapshot?.windowBounds ?? null,
    expandedVisiblePet: expandedSnapshot?.visiblePet ?? null,
    closedVisiblePet: closedSnapshot?.visiblePet ?? null
  };
}

async function dragPetByDelta(pet, deltaX, deltaY) {
  const rect = pet.getBoundingClientRect();
  const clientX = Math.max(1, Math.min(rect.width - 1, rect.width / 2));
  const clientY = Math.max(1, Math.min(rect.height - 1, rect.height / 2));
  const screenX = Math.round(window.screenX + rect.x + clientX);
  const screenY = Math.round(window.screenY + rect.y + clientY);

  dispatchPetPointerEvent(pet, "pointerdown", { screenX, screenY, clientX, clientY, buttons: 1 });
  dispatchPetPointerEvent(pet, "pointermove", {
    screenX: screenX + deltaX,
    screenY: screenY + deltaY,
    clientX,
    clientY,
    buttons: 1
  });
  dispatchPetPointerEvent(pet, "pointerup", {
    screenX: screenX + deltaX,
    screenY: screenY + deltaY,
    clientX,
    clientY,
    buttons: 0
  });
  await new Promise((resolve) => window.setTimeout(resolve, 250));
}

async function readVisiblePetDragSnapshot(pet, skfiy) {
  const windowBounds = await skfiy.getWindowBounds();

  if (!hasWindowBounds(windowBounds)) {
    return null;
  }

  const petRect = rectToPlainObject(pet.getBoundingClientRect());
  const visual = pet.querySelector(".pet-sprite-frame");
  const visualRect = visual
    ? rectToPlainObject(visual.getBoundingClientRect())
    : null;
  const visiblePet = {
    x: roundMetric(windowBounds.x + petRect.x),
    y: roundMetric(windowBounds.y + petRect.y),
    width: petRect.width,
    height: petRect.height,
    top: roundMetric(windowBounds.y + petRect.top),
    right: roundMetric(windowBounds.x + petRect.right),
    bottom: roundMetric(windowBounds.y + petRect.bottom),
    left: roundMetric(windowBounds.x + petRect.left)
  };

  return {
    windowBounds,
    petRect,
    visualRect,
    petContainedInWindow: isLocalRectContainedInWindow(petRect, windowBounds),
    visualContainedInWindow: Boolean(visualRect)
      && isLocalRectContainedInWindow(visualRect, windowBounds),
    visiblePet,
    screenBounds: readRendererScreenBounds()
  };
}

export function readRendererScreenBounds() {
  const usableLeft = readFiniteMetric(window.screen.availLeft, 0);
  const usableTop = readFiniteMetric(window.screen.availTop, 0);
  const usableWidth = readFiniteMetric(window.screen.availWidth, window.screen.width);
  const usableHeight = readFiniteMetric(window.screen.availHeight, window.screen.height);
  const displayWidth = readFiniteMetric(window.screen.width, usableWidth);
  const displayHeight = readFiniteMetric(window.screen.height, usableHeight);
  const displayLeft = inferDisplayOrigin(usableLeft, usableWidth, displayWidth);
  const displayTop = inferDisplayOrigin(usableTop, usableHeight, displayHeight);

  return {
    displayBounds: {
      x: displayLeft,
      y: displayTop,
      width: displayWidth,
      height: displayHeight
    },
    usableBounds: {
      x: usableLeft,
      y: usableTop,
      width: usableWidth,
      height: usableHeight
    }
  };
}

export function inferDisplayOrigin(usableStart, usableSize, displaySize) {
  if (
    !Number.isFinite(usableStart)
    || !Number.isFinite(usableSize)
    || !Number.isFinite(displaySize)
  ) {
    return 0;
  }

  if (usableStart === 0) {
    return 0;
  }

  const inferredOrigin = usableStart + usableSize - displaySize;

  if (usableStart > 0) {
    return inferredOrigin > 0 ? inferredOrigin : 0;
  }

  return Math.min(usableStart, inferredOrigin);
}

function readFiniteMetric(value, fallback) {
  return Number.isFinite(value) ? Number(value) : fallback;
}

export function isVisibleEdgeAligned(edge, snapshot) {
  const tolerance = 2;
  const pet = snapshot.visiblePet;
  const { usableBounds } = snapshot.screenBounds;
  const usableRight = usableBounds.x + usableBounds.width;
  const usableBottom = usableBounds.y + usableBounds.height;
  const near = (a, b) => Math.abs(a - b) <= tolerance;

  switch (edge) {
    case "top":
      return pet.top >= usableBounds.y - tolerance
        && near(pet.top, usableBounds.y);
    case "bottom":
      return pet.bottom <= usableBottom + tolerance
        && near(pet.bottom, usableBottom);
    case "left":
      return pet.left >= usableBounds.x - tolerance
        && near(pet.left, usableBounds.x);
    case "right":
      return pet.right <= usableRight + tolerance
        && near(pet.right, usableRight);
    default:
      return false;
  }
}

export function isLocalRectContainedInWindow(rect, windowBounds) {
  const tolerance = 0.5;

  return Boolean(rect)
    && hasWindowBounds(windowBounds)
    && Number.isFinite(rect.top)
    && Number.isFinite(rect.right)
    && Number.isFinite(rect.bottom)
    && Number.isFinite(rect.left)
    && rect.top >= -tolerance
    && rect.left >= -tolerance
    && rect.right <= windowBounds.width + tolerance
    && rect.bottom <= windowBounds.height + tolerance;
}

export function isPetAnchorStable(before, after) {
  const tolerance = 2;

  return Boolean(before && after)
    && Number.isFinite(before.left)
    && Number.isFinite(before.top)
    && Number.isFinite(after.left)
    && Number.isFinite(after.top)
    && Math.abs(after.left - before.left) <= tolerance
    && Math.abs(after.top - before.top) <= tolerance;
}

export function isLocalRectContainedInWorkArea(rect, windowBounds, workArea) {
  const tolerance = 2;

  if (!rect || !hasWindowBounds(windowBounds) || !hasWindowBounds(workArea)) {
    return false;
  }

  const globalLeft = windowBounds.x + rect.left;
  const globalTop = windowBounds.y + rect.top;
  const globalRight = windowBounds.x + rect.right;
  const globalBottom = windowBounds.y + rect.bottom;

  return globalLeft >= workArea.x - tolerance
    && globalTop >= workArea.y - tolerance
    && globalRight <= workArea.x + workArea.width + tolerance
    && globalBottom <= workArea.y + workArea.height + tolerance;
}

function hasVisiblePetEdgeChecks(edgeChecks) {
  const requiredEdges = ["top", "bottom", "left", "right"];

  return Array.isArray(edgeChecks)
    && requiredEdges.every((edge) =>
      edgeChecks.some((check) =>
        check?.edge === edge
        && check.passed === true
        && check.petContainedInWindow === true
        && check.visualContainedInWindow === true
        && check.panelLayout?.passed === true
        && hasWindowBounds(check.visiblePet)
        && hasWindowBounds(check.displayBounds)
        && hasWindowBounds(check.usableBounds)
      )
    );
}

function dispatchPetPointerEvent(pet, type, { screenX, screenY, buttons, clientX = 48, clientY = 48 }) {
  pet.dispatchEvent(new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    view: window,
    pointerId: 41,
    pointerType: "mouse",
    button: 0,
    buttons,
    screenX,
    screenY,
    clientX,
    clientY
  }));
}

async function exerciseAssistantConversation(pet) {
  const skfiy = window.skfiy;
  const prompt = "你好 skfiy，请用一句话回复。";

  if (
    !pet
    || !skfiy
    || typeof skfiy.onTaskEvent !== "function"
  ) {
    return {
      result: "missing",
      source: "renderer-assistant-conversation-product-path",
      prompt,
      eventStatus: "missing",
      panelVisibleAfterReply: false,
      inputReadyAfterReply: false,
      replyVisible: false,
      replyText: ""
    };
  }

  const events = [];
  const unsubscribe = skfiy.onTaskEvent((event) => {
    events.push(event);
  });

  try {
    if (!document.querySelector('[aria-label="skfiy assistant input"]')) {
      pet.dispatchEvent(new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        view: window
      }));
    }

    await new Promise((resolve) => window.setTimeout(resolve, 250));

    const textarea = document.querySelector('textarea[aria-label="Ask skfiy"]');
    const sendButton = document.querySelector('button[aria-label="发送给 skfiy"]');

    if (!textarea || !sendButton) {
      return {
        result: "missing",
        source: "renderer-assistant-conversation-product-path",
        prompt,
        eventStatus: "missing-input",
        panelVisibleAfterReply: false,
        inputReadyAfterReply: false,
        replyVisible: false,
        replyText: ""
      };
    }

    setTextAreaValue(textarea, prompt);
    await new Promise((resolve) => window.setTimeout(resolve, 120));
    sendButton.click();

    const replyEvent = await waitForTaskEvent(
      events,
      (event) => (event.status === "completed" || event.status === "failed") && !event.command,
      60_000
    );
    await new Promise((resolve) => window.setTimeout(resolve, 250));

    const panel = document.querySelector('[aria-label="skfiy assistant input"]');
    const reply = document.querySelector('[aria-label="skfiy 回复"]');
    const input = document.querySelector('textarea[aria-label="Ask skfiy"]');
    const replyText = reply?.textContent?.trim() ?? "";
    const inputReadyAfterReply = Boolean(input) && !input.disabled;
    const passed = replyEvent?.status === "completed"
      && Boolean(panel)
      && inputReadyAfterReply
      && Boolean(reply)
      && replyText.length > 0;

    return {
      result: passed ? "passed" : "failed",
      source: "renderer-assistant-conversation-product-path",
      prompt,
      eventStatus: replyEvent?.status ?? "missing",
      panelVisibleAfterReply: Boolean(panel),
      inputReadyAfterReply,
      replyVisible: Boolean(reply),
      replyText
    };
  } catch (error) {
    return {
      result: "failed",
      source: "renderer-assistant-conversation-product-path",
      prompt,
      eventStatus: "error",
      panelVisibleAfterReply: Boolean(document.querySelector('[aria-label="skfiy assistant input"]')),
      inputReadyAfterReply: false,
      replyVisible: false,
      replyText: error instanceof Error ? error.message : String(error)
    };
  } finally {
    unsubscribe();
  }
}

async function exerciseConversationContinuity(retryPrompt) {
  const skfiy = window.skfiy;
  const source = "renderer-conversation-continuity-product-path";
  const sessionOperations = [];
  let typedMessageKinds = [];
  let navigatorVisible = false;
  let safeRetryButtonVisible = false;
  let providerAttributions = [];
  let nonAgentProviderAttributionCount = 0;
  let currentProviderStatusVisible = false;
  let retryStatus = "missing";
  let retryAttemptCount = 0;
  let computerUseMessageCount = 0;

  const requiredMethods = [
    "getConversationHistory",
    "startConversationSession",
    "switchConversationSession",
    "renameConversationSession",
    "archiveConversationSession",
    "deleteConversationSession",
    "restoreConversationSession",
    "runCommand"
  ];
  if (
    !skfiy
    || typeof retryPrompt !== "string"
    || !retryPrompt.trim()
    || requiredMethods.some((method) => typeof skfiy[method] !== "function")
  ) {
    return {
      result: "missing",
      source,
      typedMessageKinds,
      sessionOperations,
      navigatorVisible,
      safeRetryButtonVisible,
      providerAttributions,
      nonAgentProviderAttributionCount,
      currentProviderStatusVisible,
      retryStatus,
      retryAttemptCount,
      computerUseMessageCount,
      reason: "Conversation continuity API is unavailable."
    };
  }

  const requireCondition = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const readSession = (snapshot, sessionId) => snapshot.sessions.find(
    (session) => session.id === sessionId
  );

  try {
    let snapshot = await skfiy.getConversationHistory();
    const originalSessionId = snapshot.lastActiveSessionId;
    const originalSession = readSession(snapshot, originalSessionId);
    requireCondition(originalSessionId && originalSession, "Initial conversation session is missing.");

    typedMessageKinds = Array.from(document.querySelectorAll("[data-message-kind]"))
      .map((row) => row.getAttribute("data-message-kind"))
      .filter(Boolean);
    requireCondition(
      typedMessageKinds.includes("user-text") && typedMessageKinds.includes("agent-reply"),
      "Typed user and agent messages are not visible."
    );
    const persistedAgentReplies = originalSession.turns.flatMap((turn) => turn.messages).filter(
      (message) => message.kind === "agent-reply"
    );
    const renderedAgentReplies = Array.from(document.querySelectorAll(
      '[data-message-kind="agent-reply"]'
    ));
    providerAttributions = persistedAgentReplies.map((message, index) => {
      const rendered = renderedAgentReplies[index];
      const providerId = rendered?.getAttribute("data-provider-id") ?? "";
      const providerLabel = rendered
        ?.querySelector("[data-conversation-provider-label]")
        ?.textContent?.trim() ?? "";
      return {
        providerId,
        providerLabel,
        matchesPersistedIdentity: providerId === message.provider.id
          && providerLabel === message.provider.label
      };
    });
    nonAgentProviderAttributionCount = document.querySelectorAll(
      '[data-message-kind]:not([data-message-kind="agent-reply"])[data-provider-id], '
        + '[data-message-kind]:not([data-message-kind="agent-reply"]) [data-conversation-provider-label]'
    ).length;
    currentProviderStatusVisible = Boolean(document.querySelector(
      '[aria-label="Background Agent 状态"][data-readiness]'
    ));
    requireCondition(
      providerAttributions.length > 0
        && providerAttributions.every((attribution) => attribution.matchesPersistedIdentity),
      "Historical agent replies do not show their persisted Background Agent identity."
    );
    requireCondition(
      nonAgentProviderAttributionCount === 0,
      "A non-agent conversation row fabricated a Background Agent identity."
    );
    requireCondition(
      currentProviderStatusVisible,
      "Current Background Agent readiness is not visible separately from historical attribution."
    );

    snapshot = await skfiy.startConversationSession();
    const newSessionId = snapshot.lastActiveSessionId;
    requireCondition(newSessionId && newSessionId !== originalSessionId, "New session was not selected.");
    sessionOperations.push("start");

    snapshot = await skfiy.switchConversationSession(originalSessionId);
    requireCondition(snapshot.lastActiveSessionId === originalSessionId, "Session switch did not persist.");
    sessionOperations.push("switch");

    snapshot = await skfiy.renameConversationSession({
      sessionId: originalSessionId,
      title: "UI smoke conversation"
    });
    requireCondition(
      readSession(snapshot, originalSessionId)?.title === "UI smoke conversation",
      "Session rename did not persist."
    );
    sessionOperations.push("rename");

    snapshot = await skfiy.archiveConversationSession(originalSessionId);
    requireCondition(Boolean(readSession(snapshot, originalSessionId)?.archivedAt), "Session was not archived.");
    requireCondition(snapshot.lastActiveSessionId === newSessionId, "Archive did not select the fallback session.");
    sessionOperations.push("archive");

    snapshot = await skfiy.restoreConversationSession(originalSessionId);
    requireCondition(
      snapshot.lastActiveSessionId === originalSessionId
        && !readSession(snapshot, originalSessionId)?.archivedAt,
      "Archived session was not restored."
    );
    sessionOperations.push("restore");

    snapshot = await skfiy.deleteConversationSession(originalSessionId);
    requireCondition(Boolean(readSession(snapshot, originalSessionId)?.deletedAt), "Session was not soft deleted.");
    requireCondition(snapshot.lastActiveSessionId === newSessionId, "Delete did not select the fallback session.");
    sessionOperations.push("delete");

    snapshot = await skfiy.restoreConversationSession(originalSessionId);
    requireCondition(
      snapshot.lastActiveSessionId === originalSessionId
        && !readSession(snapshot, originalSessionId)?.deletedAt,
      "Deleted session was not restored."
    );
    sessionOperations.push("restore");

    const navigatorButton = document.querySelector('button[aria-label="打开会话导航"]');
    navigatorButton?.click();
    navigatorVisible = await waitForDomCondition(() => Boolean(
      document.querySelector('[aria-label="会话导航"]')
      && document.querySelector(`[data-session-id="${originalSessionId}"]`)
      && document.querySelector(`[data-session-id="${newSessionId}"]`)
    ));
    requireCondition(navigatorVisible, "Conversation navigator did not show both sessions.");
    document.querySelector('button[aria-label="打开会话导航"]')?.click();
    requireCondition(
      await waitForDomCondition(() => !document.querySelector('[aria-label="会话导航"]')),
      "Conversation navigator did not close before retry."
    );

    const retryTextarea = document.querySelector('textarea[aria-label="Ask skfiy"]');
    const retrySendButton = document.querySelector('button[aria-label="发送给 skfiy"]');
    requireCondition(retryTextarea && retrySendButton, "Assistant composer is unavailable for retry smoke.");
    setTextAreaValue(retryTextarea, retryPrompt);
    await new Promise((resolve) => window.setTimeout(resolve, 120));
    retrySendButton.click();
    const failureDeadline = Date.now() + 5_000;
    let failedTurn;
    while (Date.now() < failureDeadline && !failedTurn) {
      snapshot = await skfiy.getConversationHistory();
      failedTurn = readSession(snapshot, originalSessionId)?.turns.find(
        (turn) => turn.status === "provider-failed"
          && turn.messages.some((message) => message.kind === "user-text" && message.text === retryPrompt)
      );
      if (!failedTurn) await new Promise((resolve) => window.setTimeout(resolve, 50));
    }
    requireCondition(failedTurn, "Deterministic provider failure was not persisted.");

    safeRetryButtonVisible = await waitForDomCondition(() => Boolean(
      document.querySelector('button[aria-label="安全重试失败回复"][data-retry-safety="safe"]')
    ));
    requireCondition(safeRetryButtonVisible, "Safe retry affordance was not visible.");
    document.querySelector('button[aria-label="安全重试失败回复"]')?.click();

    const retryDeadline = Date.now() + 10_000;
    let retryTurns = [];
    while (Date.now() < retryDeadline) {
      snapshot = await skfiy.getConversationHistory();
      retryTurns = readSession(snapshot, originalSessionId)?.turns.filter(
        (turn) => turn.retryOfTurnId === failedTurn.id
      ) ?? [];
      if (retryTurns.some((turn) => turn.status === "completed")) break;
      await new Promise((resolve) => window.setTimeout(resolve, 50));
    }

    retryAttemptCount = retryTurns.length;
    const completedRetry = retryTurns.find((turn) => turn.status === "completed");
    retryStatus = completedRetry?.status ?? retryTurns.at(-1)?.status ?? "missing";
    computerUseMessageCount = retryTurns.flatMap((turn) => turn.messages).filter(
      (message) => message.kind === "computer-use-request"
        || message.kind === "approval"
        || message.kind === "result"
    ).length;
    requireCondition(retryStatus === "completed", "Provider-only retry did not complete.");
    requireCondition(retryAttemptCount === 1, "Safe retry created duplicate attempts.");
    requireCondition(computerUseMessageCount === 0, "Safe retry entered Computer Use.");

    return {
      result: "passed",
      source,
      typedMessageKinds,
      sessionOperations,
      navigatorVisible,
      safeRetryButtonVisible,
      providerAttributions,
      nonAgentProviderAttributionCount,
      currentProviderStatusVisible,
      retryStatus,
      retryAttemptCount,
      computerUseMessageCount,
      originalSessionId,
      newSessionId
    };
  } catch (error) {
    return {
      result: "failed",
      source,
      typedMessageKinds,
      sessionOperations,
      navigatorVisible,
      safeRetryButtonVisible,
      providerAttributions,
      nonAgentProviderAttributionCount,
      currentProviderStatusVisible,
      retryStatus,
      retryAttemptCount,
      computerUseMessageCount,
      reason: error instanceof Error ? error.message : String(error)
    };
  }
}

function setTextAreaValue(textarea, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  setter?.call(textarea, value);
  textarea.dispatchEvent(new Event("input", {
    bubbles: true,
    cancelable: true
  }));
}

async function exerciseStopTurnBehavior() {
  const skfiy = window.skfiy;
  const command = "在 Ghostty 执行 mkdir skfiy-stop-smoke";
  const blockedCommand = "在 Ghostty 执行 rm -rf ~/Desktop/demo";
  const noUndoWording = "Dispatched or completed actions, if any, were not undone.";

  if (
    !skfiy
    || typeof skfiy.runCommand !== "function"
    || typeof skfiy.onTaskEvent !== "function"
  ) {
    return {
      result: "missing",
      source: "renderer-escape-key-product-path",
      command,
      beforeStatus: "missing",
      afterStatus: "missing",
      beforeMessage: "",
      afterMessage: "",
      approvalTaskControl: readTaskControlDomEvidence(),
      terminalTaskControl: readTaskControlDomEvidence(),
      replay: { visible: false, text: "" },
      blockedRoute: {
        command: blockedCommand,
        status: "missing",
        message: "",
        blockedApproveVisible: false,
        legacyApproveVisible: false
      },
      taskEvents: []
    };
  }

  const events = [];
  const unsubscribe = skfiy.onTaskEvent((event) => {
    events.push(event);
  });

  try {
    await skfiy.runCommand(command, { mode: "active" });
    const before = await waitForTaskEvent(
      events,
      (event) => event.status === "approval_required"
        && event.taskControl?.phase === "approval"
        && event.taskControl?.status === "approval_required",
      10_000
    );
    const approvalVisible = await waitForDomCondition(() =>
      document.querySelector('[aria-label="Computer Use task control"][data-phase="approval"]')
        && document.querySelector('button[aria-label="Approve task plan"]')
        && document.querySelector('button[aria-label="Stop task"]')
    );
    const approvalTaskControl = readTaskControlDomEvidence();

    if (!approvalVisible) {
      return {
        result: "failed",
        source: "renderer-escape-key-product-path",
        command,
        beforeStatus: before?.status ?? "missing",
        afterStatus: "missing-approval-ui",
        beforeMessage: before?.message ?? "",
        afterMessage: "",
        approvalTaskControl,
        terminalTaskControl: readTaskControlDomEvidence(),
        replay: { visible: false, text: "" },
        blockedRoute: {
          command: blockedCommand,
          status: "missing",
          message: "",
          blockedApproveVisible: false,
          legacyApproveVisible: false
        },
        eventCount: events.length,
        taskEvents: summarizeTaskEvents(events)
      };
    }

    document.querySelector('button[aria-label="Approve task plan"]')?.click();
    const sideEffectEvent = await waitForTaskEvent(
      events,
      (event) => event.taskControl?.sideEffectState === "possible"
        || event.taskControl?.sideEffectState === "occurred",
      10_000
    );
    const activeStopVisible = await waitForDomCondition(() =>
      document.querySelector('button[aria-label="Stop task"]')
    );
    window.dispatchEvent(new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true
    }));

    const after = await waitForTaskEvent(
      events,
      (event) => event.status === "cancelled" && typeof event.message === "string"
        && event.message.includes("Task stopped")
        && event.taskControl?.phase === "terminal"
        && event.taskControl?.status === "cancelled",
      10_000
    );
    const terminalVisible = await waitForDomCondition(() =>
      document.querySelector('[aria-label="Computer Use task control"][data-phase="terminal"][data-status="cancelled"]')
        && document.querySelector('[aria-label="Task Control completion summary"]')
        && document.querySelector('button[aria-label="Open task replay"]')
    );
    const terminalTaskControl = readTaskControlDomEvidence();

    document.querySelector('button[aria-label="Open task replay"]')?.click();
    const replayVisible = await waitForDomCondition(() => {
      const replay = document.querySelector('[aria-label="本地回放"]');
      return replay?.textContent?.includes("Task stopped")
        && replay.textContent.includes("cancelled");
    }, 10_000);
    const replayText = document.querySelector('[aria-label="本地回放"]')?.textContent?.trim() ?? "";

    await skfiy.runCommand(blockedCommand, { mode: "active" });
    const blocked = await waitForTaskEvent(
      events,
      (event) => event.status === "blocked" && event.command === blockedCommand,
      10_000
    );
    await waitForDomCondition(() =>
      !document.querySelector('[aria-label="Computer Use task control"]')
        && !document.querySelector('button[aria-label="Approve task plan"]')
        && !document.querySelector('button[aria-label="确认"]')
    );
    const blockedApproveVisible = Boolean(
      document.querySelector('button[aria-label="Approve task plan"]')
    );
    const legacyApproveVisible = Boolean(document.querySelector('button[aria-label="确认"]'));
    const blockedRoute = {
      command: blockedCommand,
      status: blocked?.status ?? "missing",
      message: blocked?.message ?? "",
      blockedApproveVisible,
      legacyApproveVisible
    };
    const passed = before?.status === "approval_required"
      && approvalTaskControl.visible
      && approvalTaskControl.app === "Ghostty"
      && approvalTaskControl.target.startsWith("skfiy-shell ·")
      && approvalTaskControl.risk.startsWith("Medium")
      && approvalTaskControl.approval === "Required"
      && approvalTaskControl.expectedVerification.length > 0
      && approvalTaskControl.stopVisible
      && approvalTaskControl.approveVisible
      && Boolean(sideEffectEvent)
      && activeStopVisible
      && after?.status === "cancelled"
      && after.message?.includes(noUndoWording)
      && terminalVisible
      && terminalTaskControl.completionSummaryVisible
      && terminalTaskControl.completionSummaryText.includes(noUndoWording)
      && terminalTaskControl.replayEntryVisible
      && replayVisible
      && replayText.includes("Task stopped")
      && blocked?.status === "blocked"
      && !blockedApproveVisible
      && !legacyApproveVisible;

    return {
      result: passed ? "passed" : "failed",
      source: "renderer-escape-key-product-path",
      command,
      beforeStatus: before?.status ?? "missing",
      afterStatus: after?.status ?? "missing",
      beforeMessage: before?.message ?? "",
      afterMessage: after?.message ?? "",
      sideEffectStateBeforeStop: sideEffectEvent?.taskControl?.sideEffectState ?? "missing",
      approvalTaskControl,
      terminalTaskControl,
      replay: { visible: replayVisible, text: replayText.slice(0, 2_000) },
      blockedRoute,
      eventCount: events.length,
      taskEvents: summarizeTaskEvents(events)
    };
  } catch (error) {
    return {
      result: "failed",
      source: "renderer-escape-key-product-path",
      command,
      beforeStatus: "error",
      afterStatus: "error",
      beforeMessage: "",
      afterMessage: error instanceof Error ? error.message : String(error),
      approvalTaskControl: readTaskControlDomEvidence(),
      terminalTaskControl: readTaskControlDomEvidence(),
      replay: {
        visible: Boolean(document.querySelector('[aria-label="本地回放"]')),
        text: document.querySelector('[aria-label="本地回放"]')?.textContent?.trim().slice(0, 2_000) ?? ""
      },
      blockedRoute: {
        command: blockedCommand,
        status: "error",
        message: error instanceof Error ? error.message : String(error),
        blockedApproveVisible: Boolean(document.querySelector('button[aria-label="Approve task plan"]')),
        legacyApproveVisible: Boolean(document.querySelector('button[aria-label="确认"]'))
      },
      eventCount: events.length,
      taskEvents: summarizeTaskEvents(events)
    };
  } finally {
    unsubscribe();
  }
}

function readTaskControlDomEvidence() {
  const card = document.querySelector('[aria-label="Computer Use task control"]');
  const fields = card
    ? Object.fromEntries(Array.from(card.querySelectorAll('[aria-label="Computer Use plan preview"] > div'))
        .map((row) => [
          row.querySelector("dt")?.textContent?.trim() ?? "",
          row.querySelector("dd")?.textContent?.trim() ?? ""
        ]))
    : {};
  const completionSummary = card?.querySelector('[aria-label="Task Control completion summary"]');

  return {
    visible: Boolean(card),
    phase: card?.getAttribute("data-phase") ?? "",
    status: card?.getAttribute("data-status") ?? "",
    message: card?.querySelector(".task-control-message")?.textContent?.trim() ?? "",
    app: fields.App ?? "",
    target: fields.Target ?? "",
    risk: fields.Risk ?? "",
    approval: fields.Approval ?? "",
    expectedVerification: fields["Expected verification"] ?? "",
    stopVisible: Boolean(card?.querySelector('button[aria-label="Stop task"]')),
    approveVisible: Boolean(card?.querySelector('button[aria-label="Approve task plan"]')),
    completionSummaryVisible: Boolean(completionSummary),
    completionSummaryText: completionSummary?.textContent?.trim() ?? "",
    replayEntryVisible: Boolean(card?.querySelector('button[aria-label="Open task replay"]'))
  };
}

function summarizeTaskEvents(events) {
  return events.map((event) => ({
    status: typeof event.status === "string" ? event.status : undefined,
    message: typeof event.message === "string" ? event.message.slice(0, 240) : undefined,
    command: typeof event.command === "string" ? event.command.slice(0, 240) : undefined,
    target: typeof event.target === "string" ? event.target : undefined,
    mode: typeof event.mode === "string" ? event.mode : undefined,
    taskControl: event.taskControl ? {
      phase: event.taskControl.phase,
      status: event.taskControl.status,
      sideEffectState: event.taskControl.sideEffectState,
      replayAvailable: event.taskControl.replayAvailable,
      app: event.taskControl.plan?.appName,
      target: event.taskControl.plan?.target,
      risk: event.taskControl.plan?.risk?.level,
      approvalRequired: event.taskControl.plan?.approvalRequired,
      expectedVerification: event.taskControl.plan?.expectedVerification
    } : undefined
  }));
}

async function waitForDomCondition(predicate, timeoutMs = 3_000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (predicate()) {
      return true;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 50));
  }

  return false;
}

async function waitForTaskEvent(events, predicate, timeoutMs = 3_000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const event = events.find(predicate);
    if (event) {
      return event;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 50));
  }

  return undefined;
}

function hasWindowBounds(bounds) {
  return bounds
    && typeof bounds === "object"
    && Number.isFinite(bounds.x)
    && Number.isFinite(bounds.y)
    && Number.isFinite(bounds.width)
    && Number.isFinite(bounds.height);
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
