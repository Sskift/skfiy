#!/usr/bin/env node
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { writeSmokeOutput } from "./smoke-field-blocker.mjs";
import { acquireSmokeLock } from "./smoke-lock.mjs";
import {
  readProcessLines,
  SKFIY_APP_PROCESS_PATTERN
} from "./skfiy-process-matching.mjs";

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = fileURLToPath(import.meta.url);
const SCRIPT_DIR = path.dirname(SCRIPT_PATH);
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");
const BUNDLE_IDENTIFIER = "com.sskift.skfiy";
export const STRICT_APPROVAL_ENV = "SKFIY_BYPASS_APPROVAL=strict";
export const HIDDEN_WINDOW_ENV = "SKFIY_SMOKE_WINDOW_MODE=hidden";
export const SMOKE_ASSISTANT_PROMPT_ENV = "SKFIY_SMOKE_ASSISTANT_PROMPT";
export const SMOKE_ASSISTANT_REPLY_ENV = "SKFIY_SMOKE_ASSISTANT_REPLY";
export const SMOKE_ASSISTANT_COMPUTER_USE_ENV = "SKFIY_SMOKE_ASSISTANT_COMPUTER_USE=1";
export const SMOKE_RUNTIME_ENV = "SKFIY_SMOKE_RUNTIME=1";
export const DEFAULT_SMOKE_ASSISTANT_PROMPT = "你好 skfiy，请用一句话回复。";
export const DEFAULT_SMOKE_ASSISTANT_REPLY = "你好，我是 skfiy。";
export const REQUIRED_COMPUTER_USE_PERMISSION_KEYS = ["screenRecording", "accessibility"];
export const REQUIRED_PERMISSION_KEYS = [
  "screenRecording",
  "accessibility"
];
export const REQUIRED_PERMISSION_LABELS = ["屏幕录制", "辅助功能"];
export const REQUIRED_PERMISSION_SETTING_TARGETS = [
  { label: "屏幕录制", target: "screen-recording", buttonLabel: "打开屏幕录制设置" },
  { label: "辅助功能", target: "accessibility", buttonLabel: "打开辅助功能设置" }
];
const REQUIRED_VISIBLE_PET_EDGE_CHECKS = ["top", "bottom", "left", "right"];

export function createDefaultUiSmokeOptions(rootDir) {
  return {
    appPath: path.join(rootDir, "dist", "skfiy.app"),
    outputPath: undefined,
    port: 9310,
    timeoutMs: 10_000,
    settleMs: 1_200,
    requiredPermissionLabels: [...REQUIRED_PERMISSION_LABELS],
    smokeAssistantPrompt: DEFAULT_SMOKE_ASSISTANT_PROMPT,
    smokeAssistantReply: DEFAULT_SMOKE_ASSISTANT_REPLY,
    launchMode: "hidden",
    requirePassed: false,
    keepExisting: false,
    keepOpen: false,
    help: false
  };
}

export function parseUiSmokeArgs(argv, defaults) {
  const options = { ...defaults };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--app":
        options.appPath = path.resolve(readRequiredValue(argv, ++index, arg));
        break;
      case "--output":
        options.outputPath = path.resolve(readRequiredValue(argv, ++index, arg));
        break;
      case "--port":
        options.port = readPositiveInteger(readRequiredValue(argv, ++index, arg), arg);
        break;
      case "--timeout-ms":
        options.timeoutMs = readPositiveInteger(readRequiredValue(argv, ++index, arg), arg);
        break;
      case "--settle-ms":
        options.settleMs = readPositiveInteger(readRequiredValue(argv, ++index, arg), arg);
        break;
      case "--require-passed":
        options.requirePassed = true;
        break;
      case "--hidden":
        options.launchMode = "hidden";
        break;
      case "--keep-existing":
        options.keepExisting = true;
        break;
      case "--keep-open":
        options.keepOpen = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown UI smoke option: ${arg}`);
    }
  }

  return options;
}

export function classifyUiSmokeEvidence(evidence) {
  if (!evidence?.appLaunchViaOpen) {
    return "failed";
  }

  if (!evidence.petClicked) {
    return "failed";
  }

  if (!hasPetDragEvidence(evidence.petDrag)) {
    return "missing-pet-drag";
  }

  if (hasBlockedDesktopSessionEvidence(evidence.desktopSessionDiagnostics)) {
    return "desktop-session-blocked";
  }

  if (!hasStopTurnBehaviorEvidence(evidence.stopTurnBehavior)) {
    return "missing-stop-turn-behavior";
  }

  if (!hasAssistantConversationEvidence(evidence.assistantConversation)) {
    return "missing-assistant-conversation";
  }

  if (!evidence.onboardingVisible) {
    return hasAllRequiredPermissionsGranted(evidence.permissions) ? "no-onboarding" : "missing-onboarding";
  }

  const rowLabels = new Set(
    Array.isArray(evidence.permissionRows)
      ? evidence.permissionRows.map((row) => row?.label).filter(Boolean)
      : []
  );
  const requiredLabels = Array.isArray(evidence.requiredPermissionLabels)
    ? evidence.requiredPermissionLabels
    : REQUIRED_PERMISSION_LABELS;
  const missingLabels = requiredLabels.filter((label) => !rowLabels.has(label));

  if (missingLabels.length > 0) {
    return "missing-permission-rows";
  }

  return hasRequiredPermissionSettingTargets(evidence.permissionSettingTargets)
    ? "passed"
    : "missing-permission-settings";
}

export function formatUiLaunchCommand(options) {
  const noFocusFlag = options.launchMode === "hidden" ? " -g" : "";
  const hiddenEnv = options.launchMode === "hidden" ? ` --env ${HIDDEN_WINDOW_ENV}` : "";
  const smokeAssistantPromptEnv = options.smokeAssistantPrompt
    ? ` --env ${SMOKE_ASSISTANT_PROMPT_ENV}=${shellEscapeEnvValue(options.smokeAssistantPrompt)}`
    : "";
  const smokeAssistantEnv = options.smokeAssistantReply
    ? ` --env ${SMOKE_ASSISTANT_REPLY_ENV}=${shellEscapeEnvValue(options.smokeAssistantReply)}`
    : "";
  return `open -n${noFocusFlag} -a ${options.appPath} --env ${STRICT_APPROVAL_ENV} --env ${SMOKE_ASSISTANT_COMPUTER_USE_ENV} --env ${SMOKE_RUNTIME_ENV}${hiddenEnv}${smokeAssistantPromptEnv}${smokeAssistantEnv} --args --remote-debugging-port=${options.port}`;
}

export function createUiHelpText(defaults) {
  return `Usage: npm run smoke:ui -- [options]

Runs the packaged skfiy app through the real desktop UI smoke lane:
  LaunchServices -> renderer DOM -> React permission onboarding

Options:
  --app <path>          App bundle path. Default: ${defaults.appPath}
  --output <path>       Persist JSON output to a file.
  --port <number>       Electron remote debugging port. Default: ${defaults.port}
  --timeout-ms <ms>     Wait time for the renderer CDP page. Default: ${defaults.timeoutMs}
  --settle-ms <ms>      Wait after clicking the pet. Default: ${defaults.settleMs}
  --require-passed      Exit 2 unless the UI smoke result is passed.
  --hidden              Launch skfiy hidden. Default.
  --keep-existing       Do not quit an existing skfiy app before launch.
  --keep-open           Leave skfiy open after the smoke run.
  -h, --help            Show this help.
`;
}

export function isVisibleEdgeAligned(edge, snapshot) {
  const tolerance = 2;
  const pet = snapshot.visiblePet;
  const { displayBounds, usableBounds } = snapshot.screenBounds;
  const displayRight = displayBounds.x + displayBounds.width;
  const displayBottom = displayBounds.y + displayBounds.height;
  const usableRight = usableBounds.x + usableBounds.width;
  const usableBottom = usableBounds.y + usableBounds.height;
  const minLeft = Math.min(displayBounds.x, usableBounds.x);
  const maxRight = Math.max(displayRight, usableRight);
  const minTop = Math.min(displayBounds.y, usableBounds.y);
  const maxBottom = Math.max(displayBottom, usableBottom);
  const near = (a, b) => Math.abs(a - b) <= tolerance;

  switch (edge) {
    case "top":
      return pet.top >= minTop - tolerance
        && (near(pet.top, displayBounds.y) || near(pet.top, usableBounds.y));
    case "bottom":
      return pet.bottom <= maxBottom + tolerance
        && (near(pet.bottom, displayBottom) || near(pet.bottom, usableBottom));
    case "left":
      return pet.left >= minLeft - tolerance
        && (near(pet.left, displayBounds.x) || near(pet.left, usableBounds.x));
    case "right":
      return pet.right <= maxRight + tolerance
        && (near(pet.right, displayRight) || near(pet.right, usableRight));
    default:
      return false;
  }
}

function readRequiredValue(argv, index, flag) {
  const value = argv[index];

  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires a value.`);
  }

  return value;
}

function readPositiveInteger(value, flag) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive integer.`);
  }

  return parsed;
}

function shellEscapeEnvValue(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function hasAllRequiredPermissionsGranted(permissions) {
  if (!permissions || typeof permissions !== "object") {
    return false;
  }

  return REQUIRED_PERMISSION_KEYS.every((permission) =>
    permissions?.[permission]?.state === "granted"
  );
}

function hasBlockedDesktopSessionEvidence(diagnostics) {
  return Boolean(
    diagnostics &&
      typeof diagnostics === "object" &&
      diagnostics.state === "blocked"
  );
}

function hasRequiredPermissionSettingTargets(permissionSettingTargets) {
  if (!Array.isArray(permissionSettingTargets)) {
    return false;
  }

  return REQUIRED_PERMISSION_SETTING_TARGETS.every((required) =>
    permissionSettingTargets.some((target) =>
      target?.label === required.label
      && target?.target === required.target
      && target?.buttonLabel === required.buttonLabel
    )
  );
}

function hasPetDragEvidence(petDrag) {
  if (!petDrag || petDrag.result !== "passed") {
    return false;
  }

  return petDrag.source === "renderer-pointer-events-window-bounds"
    && hasWindowBounds(petDrag.beforeBounds)
    && hasWindowBounds(petDrag.afterBounds)
    && hasClassifiedVisiblePetEdgeChecks(petDrag.visibleEdgeChecks)
    && Array.isArray(petDrag.moveEvents)
    && petDrag.moveEvents.length > 0
    && Number.isFinite(petDrag.totalDeltaX)
    && Number.isFinite(petDrag.totalDeltaY)
    && petDrag.totalDeltaY < 0
    && petDrag.upwardMovement === true
    && petDrag.suppressedClickAfterDrag === true;
}

function hasClassifiedVisiblePetEdgeChecks(edgeChecks) {
  if (!Array.isArray(edgeChecks)) {
    return false;
  }

  return REQUIRED_VISIBLE_PET_EDGE_CHECKS.every((edge) =>
    edgeChecks.some((check) =>
      check?.edge === edge
      && check.passed === true
      && hasVisibleRectBounds(check.visiblePet)
      && hasWindowBounds(check.displayBounds)
      && hasWindowBounds(check.usableBounds)
    )
  );
}

function hasStopTurnBehaviorEvidence(value) {
  if (!value || value.result !== "passed") {
    return false;
  }

  return value.source === "renderer-escape-key-product-path"
    && typeof value.command === "string"
    && value.command.trim().length > 0
    && value.beforeStatus === "approval_required"
    && value.afterStatus === "cancelled"
    && typeof value.afterMessage === "string"
    && value.afterMessage.includes("Task stopped");
}

function hasAssistantConversationEvidence(value) {
  if (!value || value.result !== "passed") {
    return false;
  }

  return value.source === "renderer-assistant-conversation-product-path"
    && typeof value.prompt === "string"
    && value.prompt.trim().length > 0
    && value.eventStatus === "completed"
    && value.panelVisibleAfterReply === true
    && value.inputReadyAfterReply === true
    && value.replyVisible === true
    && typeof value.replyText === "string"
    && value.replyText.trim().length > 0;
}

function hasVisibleRectBounds(bounds) {
  return hasWindowBounds(bounds)
    && Number.isFinite(bounds.top)
    && Number.isFinite(bounds.right)
    && Number.isFinite(bounds.bottom)
    && Number.isFinite(bounds.left);
}

async function main() {
  const defaults = createDefaultUiSmokeOptions(ROOT_DIR);
  const options = parseUiSmokeArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createUiHelpText(defaults));
    return;
  }

  const evidence = {
    timestamp: new Date().toISOString(),
    appPath: options.appPath,
    launch: formatUiLaunchCommand(options),
    launchMode: options.launchMode,
    appLaunchViaOpen: true,
    requiredPermissionLabels: options.requiredPermissionLabels,
    petClicked: false,
    onboardingVisible: false,
    permissionRows: [],
    permissionSettingTargets: [],
    result: "not-run"
  };
  let smokeLock;

  try {
    assertUiSmokeReady(options);
    smokeLock = await acquireSmokeLock({
      rootDir: ROOT_DIR,
      scriptName: "smoke:ui"
    });

    if (!options.keepExisting) {
      await quitSkfiy();
      await sleep(700);
    }

    await launchSkfiy(options);

    const page = await waitForRendererPage(options.port, options.timeoutMs);
    const cdp = await createCdpClient(page.webSocketDebuggerUrl);

    try {
      await cdp.send("Runtime.enable");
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

      Object.assign(
        evidence,
      await evaluateValue(
        cdp,
        createInspectPermissionOnboardingExpression(options.settleMs)
        )
      );
      evidence.layoutDiagnostics = await evaluateValue(
        cdp,
        createInspectSettingsLayoutExpression(options.settleMs)
      );
      evidence.rendererScreenshot = await captureRendererScreenshot(cdp, options);
      evidence.result = classifyUiSmokeEvidence(evidence);
    } finally {
      cdp.close();
    }

    if (options.requirePassed && !["passed", "no-onboarding"].includes(evidence.result)) {
      process.exitCode = 2;
    }
  } catch (error) {
    evidence.result = "error";
    evidence.error = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  } finally {
    let cleanupAttempted = false;
    let processesAfterCleanup;
    if (!options.keepOpen) {
      cleanupAttempted = true;
      await quitSkfiy();
      await sleep(700);
      processesAfterCleanup = await readSkfiyProcesses();
    }
    evidence.cleanup = createCleanupEvidence({
      cleanupAttempted,
      skfiyProcesses: processesAfterCleanup
    });
    await smokeLock?.release();

    if (options.outputPath) {
      try {
        await writeSmokeOutput(options.outputPath, evidence);
      } catch (error) {
        evidence.outputError = error instanceof Error ? error.message : String(error);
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
    "--env",
    SMOKE_RUNTIME_ENV,
    ...(options.launchMode === "hidden" ? ["--env", HIDDEN_WINDOW_ENV] : []),
    ...(options.smokeAssistantPrompt
      ? ["--env", `${SMOKE_ASSISTANT_PROMPT_ENV}=${options.smokeAssistantPrompt}`]
      : []),
    ...(options.smokeAssistantReply
      ? ["--env", `${SMOKE_ASSISTANT_REPLY_ENV}=${options.smokeAssistantReply}`]
      : []),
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

async function createCdpClient(webSocketDebuggerUrl) {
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

function createInspectPermissionOnboardingExpression(settleMs) {
  return [
    "(() => {",
    inspectPermissionOnboardingExpression.toString(),
    exercisePetDrag.toString(),
    exerciseVisiblePetEdgeChecks.toString(),
    exerciseAssistantConversation.toString(),
    dragPetByDelta.toString(),
    readVisiblePetDragSnapshot.toString(),
    readRendererScreenBounds.toString(),
    readFiniteMetric.toString(),
    isVisibleEdgeAligned.toString(),
    hasVisiblePetEdgeChecks.toString(),
    exerciseStopTurnBehavior.toString(),
    summarizeTaskEvents.toString(),
    waitForDomCondition.toString(),
    waitForTaskEvent.toString(),
    setTextAreaValue.toString(),
    dispatchPetPointerEvent.toString(),
    rectToPlainObject.toString(),
    roundMetric.toString(),
    hasWindowBounds.toString(),
    `return inspectPermissionOnboardingExpression(${JSON.stringify(settleMs)});`,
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

async function quitSkfiy() {
  await execFileAsync("osascript", [
    "-e",
    `tell application id "${BUNDLE_IDENTIFIER}" to quit`
  ]).catch(() => undefined);
}

async function readSkfiyProcesses() {
  return readProcessLines(SKFIY_APP_PROCESS_PATTERN);
}

function createCleanupEvidence({ cleanupAttempted, skfiyProcesses }) {
  const skfiyProcessCount = Array.isArray(skfiyProcesses) ? skfiyProcesses.length : undefined;

  if (!cleanupAttempted) {
    return { attempted: false, result: "kept-open" };
  }

  return {
    attempted: true,
    result: skfiyProcessCount === undefined || skfiyProcessCount === 0 ? "passed" : "needs-attention",
    ...(skfiyProcessCount !== undefined ? { skfiyProcessCount } : {})
  };
}

async function inspectPermissionOnboardingExpression(settleMs) {
  const permissionTargets = {
    "屏幕录制": "screen-recording",
    "辅助功能": "accessibility"
  };
  const pet = Array.from(document.querySelectorAll("[aria-label]")).find((element) =>
    /skfiy codex-style pet/i.test(element.getAttribute("aria-label") ?? "")
  );
  const petDrag = await exercisePetDrag(pet);

  if (pet) {
    pet.dispatchEvent(new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      view: window
    }));
  }

  await new Promise((resolve) => window.setTimeout(resolve, settleMs));

  const onboarding = document.querySelector('[aria-label="权限引导"]');
  const permissionRows = onboarding
    ? Array.from(onboarding.querySelectorAll(".permission-row")).map((row) => {
        const label = row.querySelector("span")?.textContent?.trim() ?? "";
        const stateText = row.querySelector("strong")?.textContent?.trim() ?? "";
        const state = row.querySelector("strong")?.getAttribute("data-state") ?? "";
        const buttonLabel = row.querySelector("button")?.getAttribute("aria-label") ?? "";

        return {
          label,
          state,
          stateText,
          buttonLabel
        };
      })
    : [];
  const permissionSettingTargets = permissionRows
    .filter((row) => row.buttonLabel)
    .map((row) => ({
      label: row.label,
      target: permissionTargets[row.label] ?? "unknown",
      buttonLabel: row.buttonLabel
    }));
  const assistantConversation = await exerciseAssistantConversation(pet);
  const stopTurnBehavior = await exerciseStopTurnBehavior();

  return {
    petClicked: Boolean(pet),
    petDrag,
    assistantConversation,
    stopTurnBehavior,
    onboardingVisible: Boolean(onboarding),
    permissionRows,
    permissionSettingTargets,
    visibleText: document.body.innerText.slice(0, 2_000)
  };
}

async function inspectSettingsLayoutExpression(settleMs) {
  const pet = Array.from(document.querySelectorAll("[aria-label]")).find((element) =>
    /skfiy codex-style pet/i.test(element.getAttribute("aria-label") ?? "")
  );

  if (pet) {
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

  const totalDeltaX = hasWindowBounds(beforeBounds) && hasWindowBounds(afterBounds)
    ? afterBounds.x - beforeBounds.x
    : 0;
  const totalDeltaY = hasWindowBounds(beforeBounds) && hasWindowBounds(afterBounds)
    ? afterBounds.y - beforeBounds.y
    : 0;
  const suppressedClickAfterDrag = !document.querySelector('[aria-label="权限引导"]');

  return {
    result: hasWindowBounds(beforeBounds)
      && hasWindowBounds(afterBounds)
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
    const passed = Boolean(snapshot) && isVisibleEdgeAligned(move.edge, snapshot);

    checks.push({
      edge: move.edge,
      requestedDelta: { x: move.deltaX, y: move.deltaY },
      passed,
      tolerance: 2,
      windowBounds: snapshot?.windowBounds ?? null,
      petRect: snapshot?.petRect ?? null,
      visiblePet: snapshot?.visiblePet ?? null,
      displayBounds: snapshot?.screenBounds?.displayBounds ?? null,
      usableBounds: snapshot?.screenBounds?.usableBounds ?? null
    });
  }

  return checks;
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
    visiblePet,
    screenBounds: readRendererScreenBounds()
  };
}

function readRendererScreenBounds() {
  const usableLeft = readFiniteMetric(window.screen.availLeft, 0);
  const usableTop = readFiniteMetric(window.screen.availTop, 0);
  const usableWidth = readFiniteMetric(window.screen.availWidth, window.screen.width);
  const usableHeight = readFiniteMetric(window.screen.availHeight, window.screen.height);
  const displayLeft = usableLeft;
  const displayTop = Math.min(usableTop, 0);
  const displayWidth = readFiniteMetric(window.screen.width, usableWidth);
  const displayHeight = readFiniteMetric(window.screen.height, usableHeight);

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

function readFiniteMetric(value, fallback) {
  return Number.isFinite(value) ? Number(value) : fallback;
}

function hasVisiblePetEdgeChecks(edgeChecks) {
  const requiredEdges = ["top", "bottom", "left", "right"];

  return Array.isArray(edgeChecks)
    && requiredEdges.every((edge) =>
      edgeChecks.some((check) =>
        check?.edge === edge
        && check.passed === true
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
      taskEvents: []
    };
  }

  const events = [];
  const unsubscribe = skfiy.onTaskEvent((event) => {
    events.push(event);
  });

  try {
    await skfiy.runCommand(command, { mode: "active" });
    const before = await waitForTaskEvent(events, (event) => event.status === "approval_required");
    const approvalVisible = await waitForDomCondition(() =>
      document.querySelector('button[aria-label="确认"]')
    );

    if (!approvalVisible) {
      return {
        result: "failed",
        source: "renderer-escape-key-product-path",
        command,
        beforeStatus: before?.status ?? "missing",
        afterStatus: "missing-approval-ui",
        beforeMessage: before?.message ?? "",
        afterMessage: "",
        eventCount: events.length,
        taskEvents: summarizeTaskEvents(events)
      };
    }

    window.dispatchEvent(new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true
    }));

    const after = await waitForTaskEvent(
      events,
      (event) => event.status === "cancelled" && typeof event.message === "string"
        && event.message.includes("Task stopped")
    );

    return {
      result: before?.status === "approval_required" && after?.status === "cancelled" ? "passed" : "failed",
      source: "renderer-escape-key-product-path",
      command,
      beforeStatus: before?.status ?? "missing",
      afterStatus: after?.status ?? "missing",
      beforeMessage: before?.message ?? "",
      afterMessage: after?.message ?? "",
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
      eventCount: events.length,
      taskEvents: summarizeTaskEvents(events)
    };
  } finally {
    unsubscribe();
  }
}

function summarizeTaskEvents(events) {
  return events.map((event) => ({
    status: typeof event.status === "string" ? event.status : undefined,
    message: typeof event.message === "string" ? event.message.slice(0, 240) : undefined,
    command: typeof event.command === "string" ? event.command.slice(0, 240) : undefined,
    target: typeof event.target === "string" ? event.target : undefined,
    mode: typeof event.mode === "string" ? event.mode : undefined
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

if (path.resolve(process.argv[1] ?? "") === SCRIPT_PATH) {
  main();
}
