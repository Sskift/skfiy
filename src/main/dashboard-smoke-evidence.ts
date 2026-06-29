import { spawnSync } from "node:child_process";
import path from "node:path";
import {
  STALE_SMOKE_EVIDENCE_SECONDS,
  SUPPORTED_SMOKE_TARGET_ORDER,
  SUPPORTED_SMOKE_TARGETS
} from "./dashboard-data-constants.js";
import {
  createDashboardPageControlSummary,
  readDashboardPageControlFromCandidates,
  readDashboardPageControlFromDiagnostics
} from "./dashboard-browser-context-evidence.js";
import {
  cloneRecord,
  readRecord
} from "./dashboard-record-utils.js";
import type { DashboardWorkspaceIo } from "./dashboard-data.js";

export function readLatestSmokeArtifacts(
  rootDir: string,
  generatedAt: string,
  io: DashboardWorkspaceIo
): Array<Record<string, unknown>> {
  const smokeDir = path.join(rootDir, ".skfiy-smoke");
  if (!io.exists(smokeDir)) {
    return [];
  }

  const currentHead = readSmokeCurrentHead(rootDir, io);
  const latestByTarget = new Map<string, Record<string, unknown>>();

  for (const entry of io.readdir(smokeDir)) {
    if (!entry.endsWith(".json")) {
      continue;
    }

    const artifactPath = path.join(smokeDir, entry);
    let artifact: Record<string, unknown>;

    try {
      const parsed = JSON.parse(io.readFile(artifactPath)) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        continue;
      }
      artifact = parsed as Record<string, unknown>;
    } catch {
      continue;
    }

    const target = readSmokeTarget(entry, artifact);
    const mtimeMs = io.stat(artifactPath).mtimeMs;
    const ageSeconds = readSmokeArtifactAgeSeconds(generatedAt, mtimeMs);
    const supported = SUPPORTED_SMOKE_TARGETS.has(target);
    const summary = {
      target,
      result: typeof artifact.result === "string" ? artifact.result : "unknown",
      path: artifactPath,
      ...readSmokeArtifactCommitEvidence(artifact, currentHead),
      ...(typeof artifact.productPath === "string" ? { productPath: artifact.productPath } : {}),
      ...(!supported ? {
        evidenceStatus: "unsupported",
        ignored: true,
        reason: "Unsupported smoke target is ignored for product readiness."
      } : {}),
      ...readSmokeArtifactSetupGuideSummary(target, artifact),
      ...readSmokeArtifactNativeHostBridgeSummary(target, artifact),
      ...readSmokeArtifactInstalledExtensionSummary(target, artifact),
      ...readSmokeArtifactPageControlSummary(target, artifact),
      ...readSmokeArtifactPageSafetySummary(target, artifact),
      ...readSmokeArtifactDesktopPreflightSummary(target, artifact),
      ...readSmokeArtifactFinderSummary(target, artifact),
      mtimeMs,
      ...(ageSeconds === undefined ? {} : {
        ageSeconds,
        stale: ageSeconds > STALE_SMOKE_EVIDENCE_SECONDS
      }),
      ...(typeof artifact.blocker === "string" ? { blocker: artifact.blocker } : {})
    };
    const current = latestByTarget.get(target);

    if (!current || (current.mtimeMs as number) < mtimeMs) {
      latestByTarget.set(target, summary);
    }
  }

  return [...latestByTarget.values()].sort((left, right) =>
    String(left.target).localeCompare(String(right.target))
  );
}

function readSmokeArtifactDesktopPreflightSummary(
  target: string,
  artifact: Record<string, unknown>
): Record<string, unknown> {
  if (target !== "ghostty") {
    return {};
  }

  const desktopPreflight = createFinderDesktopPreflightSummary(
    readRecord(artifact.desktopPreflight)
  );

  return desktopPreflight ? { desktopPreflight } : {};
}

function readSmokeArtifactSetupGuideSummary(
  target: string,
  artifact: Record<string, unknown>
): Record<string, unknown> {
  if (target !== "chrome") {
    return {};
  }

  const directGuide = readRecord(artifact.setupGuide);
  const readinessDiagnostics = readRecord(artifact.readinessDiagnostics);
  const diagnosticsGuide = readRecord(readinessDiagnostics?.setupGuide);
  const setupGuide = directGuide ?? diagnosticsGuide;

  return setupGuide ? { setupGuide: cloneRecord(setupGuide) } : {};
}

function readSmokeArtifactInstalledExtensionSummary(
  target: string,
  artifact: Record<string, unknown>
): Record<string, unknown> {
  if (target !== "chrome") {
    return {};
  }

  const run = readRecord(artifact.installedExtensionRun);
  if (!run) {
    return {};
  }

  const diagnosticExtensions = Array.isArray(run.diagnosticExtensions)
    ? run.diagnosticExtensions
      .map((entry) => readRecord(entry)?.manifestName)
      .filter((name): name is string => typeof name === "string")
    : [];
  const browserSelection = createChromeExtensionBrowserSelectionSummary(
    readRecord(run.browserSelection)
  );
  const installedExtension: Record<string, unknown> = {
    ...(typeof run.result === "string" ? { result: run.result } : {}),
    ...(typeof run.productPath === "string" ? { productPath: run.productPath } : {}),
    ...(browserSelection ? { browserSelection } : {}),
    ...(typeof run.chromeVersion === "string" ? { chromeVersion: run.chromeVersion } : {}),
    ...(typeof run.blockedReason === "string" ? { blockedReason: run.blockedReason } : {}),
    ...(typeof run.recommendedBrowser === "string" ? { recommendedBrowser: run.recommendedBrowser } : {}),
    ...(diagnosticExtensions.length > 0 ? { diagnosticExtensionNames: diagnosticExtensions } : {})
  };

  return Object.keys(installedExtension).length > 0 ? { installedExtension } : {};
}

function readSmokeArtifactPageControlSummary(
  target: string,
  artifact: Record<string, unknown>
): Record<string, unknown> {
  if (target !== "chrome") {
    return {};
  }

  const actionPageControl = createDashboardPageControlSummary(
    readSmokeArtifactInstalledActionPageControl(artifact),
    "chrome-smoke-action"
  );
  const pageControl = actionPageControl ?? readDashboardPageControlFromCandidates([
    readRecord(artifact.pageControl),
    readRecord(artifact.chromePageControl),
    readDashboardPageControlFromDiagnostics(readRecord(artifact.diagnostics)),
    readDashboardPageControlFromDiagnostics(readRecord(artifact.extensionDiagnostics)),
    readDashboardPageControlFromDiagnostics(readRecord(readRecord(artifact.installedExtensionRun)?.diagnostics)),
    readDashboardPageControlFromDiagnostics(readRecord(readRecord(artifact.readinessDiagnostics)?.extensionDiagnostics))
  ], "chrome-smoke");

  return pageControl ? { pageControl } : {};
}

function readSmokeArtifactInstalledActionPageControl(
  artifact: Record<string, unknown>
): Record<string, unknown> | undefined {
  const run = readRecord(artifact.installedExtensionActionRun);
  if (!run) {
    return undefined;
  }

  const pageControl = readInstalledActionObservedPageControl(readRecord(run.finalObserveRun))
    ?? readInstalledActionObservedPageControl(readRecord(run.observeRun));
  if (!pageControl) {
    return undefined;
  }

  const activeTab = readInstalledActionSelectedTargetActiveTab(readRecord(run.selectedTargetTab));
  return {
    ...pageControl,
    ...(activeTab ? {
      activeTab: {
        ...(readRecord(pageControl.activeTab) ?? {}),
        ...activeTab
      }
    } : {})
  };
}

function readInstalledActionObservedPageControl(
  commandRun: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (commandRun?.result !== "verified") {
    return undefined;
  }

  const extensionConnection = readRecord(commandRun.extensionConnection);
  const pageObservation = readRecord(extensionConnection?.pageObservation)
    ?? readRecord(readRecord(extensionConnection?.latestCommand)?.pageObservation);
  return readRecord(pageObservation?.pageControl);
}

function readInstalledActionSelectedTargetActiveTab(
  tab: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!tab) {
    return undefined;
  }

  const summary: Record<string, unknown> = {
    ...(typeof tab.state === "string" ? { state: tab.state } : {}),
    ...(Number.isInteger(tab.id) ? { tabId: tab.id } : {}),
    ...(Number.isInteger(tab.windowId) ? { windowId: tab.windowId } : {}),
    ...(typeof tab.host === "string" ? { host: tab.host } : {}),
    ...(typeof tab.scheme === "string" ? { scheme: tab.scheme } : {})
  };

  return Object.keys(summary).length > 0 ? summary : undefined;
}

function readSmokeArtifactPageSafetySummary(
  target: string,
  artifact: Record<string, unknown>
): Record<string, unknown> {
  if (target !== "chrome") {
    return {};
  }

  const pageRun = createChromePageSafetyRunSummary(
    readRecord(artifact.sensitiveRun),
    "sensitive-page"
  );
  const formRun = createChromePageSafetyRunSummary(
    readRecord(artifact.sensitiveFormRun),
    "sensitive-form-prefill"
  );
  const runs = [pageRun, formRun].filter((run): run is Record<string, unknown> => Boolean(run));
  const currentPageSafety = createChromePageSafetyRecordSummary(
    readRecord(artifact.pageSafety) ?? readRecord(artifact.chromePageSafety)
  );
  const pauseCount = runs.filter((run) => run.sensitivePause === true).length
    + (currentPageSafety?.state === "needs_confirmation" ? 1 : 0);
  const pageSafety: Record<string, unknown> = {
    state: readChromePageSafetySummaryState({
      pauseCount,
      currentPageSafety,
      runs
    }),
    source: runs.length > 0 || currentPageSafety ? "chrome-smoke" : "chrome-smoke-empty",
    sensitivePause: pauseCount > 0,
    pauseCount,
    checkedRuns: runs.length,
    ...(currentPageSafety ? { currentPageSafety } : {}),
    ...(runs.length > 0 ? { runs } : {}),
    ...readChromePageSafetyFindingSummary(currentPageSafety, runs)
  };

  if (runs.length === 0 && !currentPageSafety) {
    pageSafety.reason = "Chrome smoke artifact has not reported page-level safety evidence yet.";
  }

  return { pageSafety };
}

function readSmokeArtifactFinderSummary(
  target: string,
  artifact: Record<string, unknown>
): Record<string, unknown> {
  if (target !== "finder") {
    return {};
  }

  const desktopPreflight = createFinderDesktopPreflightSummary(
    readRecord(artifact.desktopPreflight)
  );
  const finderObservation = createFinderSmokeProbeSummary(
    readRecord(artifact.finderObservation),
    ["result", "reason"],
    ["accessibilityTrusted"]
  );
  const finderSemanticObservation = createFinderSmokeProbeSummary(
    readRecord(artifact.finderSemanticObservation),
    ["result", "reason"],
    []
  );
  const finderItemDragDrop = createFinderSmokeProbeSummary(
    readRecord(artifact.finderItemDragDrop),
    ["result", "reason"],
    []
  );
  const finder: Record<string, unknown> = {
    result: typeof artifact.result === "string" ? artifact.result : "unknown",
    source: "finder-smoke",
    ...(desktopPreflight ? { desktopPreflight } : {}),
    ...(finderObservation ? { finderObservation } : {}),
    ...(finderSemanticObservation ? { finderSemanticObservation } : {}),
    ...(finderItemDragDrop ? { finderItemDragDrop } : {})
  };
  const reason = readFinderSmokeReason([
    desktopPreflight,
    finderObservation,
    finderSemanticObservation,
    finderItemDragDrop
  ]);

  if (desktopPreflight?.result === "blocked") {
    finder.blockedByDesktopPreflight = true;
  }

  if (reason) {
    finder.reason = reason;
  } else if (!desktopPreflight && !finderObservation && !finderSemanticObservation && !finderItemDragDrop) {
    finder.reason = "Finder smoke artifact has not reported desktop preflight or Finder observation evidence yet.";
  }

  return { finder };
}

function createFinderSmokeProbeSummary(
  probe: Record<string, unknown> | undefined,
  stringFields: string[],
  booleanFields: string[]
): Record<string, unknown> | undefined {
  if (!probe) {
    return undefined;
  }

  const summary: Record<string, unknown> = {};

  for (const field of stringFields) {
    const value = probe[field];
    if (typeof value === "string" && value.length > 0) {
      summary[field] = value;
    }
  }

  for (const field of booleanFields) {
    const value = probe[field];
    if (typeof value === "boolean") {
      summary[field] = value;
    }
  }

  return Object.keys(summary).length > 0 ? summary : undefined;
}

function createFinderDesktopPreflightSummary(
  desktopPreflight: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  const summary = createFinderSmokeProbeSummary(
    desktopPreflight,
    ["result", "reason", "frontmostBundleId", "frontmostLocalizedName"],
    ["mainDisplayAsleep", "controllable"]
  );

  if (!desktopPreflight) {
    return summary;
  }

  const frontmost = readRecord(desktopPreflight.frontmost);
  const display = readRecord(desktopPreflight.display);
  const nestedSummary: Record<string, unknown> = {
    ...summary
  };

  if (typeof frontmost?.bundleId === "string" && !nestedSummary.frontmostBundleId) {
    nestedSummary.frontmostBundleId = frontmost.bundleId;
  }
  if (typeof frontmost?.localizedName === "string" && !nestedSummary.frontmostLocalizedName) {
    nestedSummary.frontmostLocalizedName = frontmost.localizedName;
  }
  if (typeof frontmost?.processIdentifier === "number") {
    nestedSummary.frontmostProcessIdentifier = frontmost.processIdentifier;
  }
  if (typeof display?.mainDisplayAsleep === "boolean" && !("mainDisplayAsleep" in nestedSummary)) {
    nestedSummary.mainDisplayAsleep = display.mainDisplayAsleep;
  }

  return Object.keys(nestedSummary).length > 0 ? nestedSummary : undefined;
}

function readFinderSmokeReason(
  probes: Array<Record<string, unknown> | undefined>
): string | undefined {
  return probes
    .map((probe) => probe?.reason)
    .find((reason): reason is string => typeof reason === "string" && reason.length > 0);
}

function createChromePageSafetyRunSummary(
  run: Record<string, unknown> | undefined,
  kind: "sensitive-page" | "sensitive-form-prefill"
): Record<string, unknown> | undefined {
  if (!run) {
    return undefined;
  }

  const safety = createChromePageSafetyRecordSummary(
    readRecord(run.pageSafety)
      ?? readRecord(run.safety)
      ?? readChromePageSafetyFromEvents(run)
  );
  const reason = readChromePageSafetyReason(run);
  const result = typeof run.result === "string" ? run.result : "unknown";
  const summary: Record<string, unknown> = {
    kind,
    result,
    sensitivePause: result === "sensitive-paused" || safety?.state === "needs_confirmation",
    ...(typeof run.pageUrl === "string" ? { pageUrl: run.pageUrl } : {}),
    ...(reason ? { reason } : {}),
    ...(safety ? { pageSafety: safety } : {}),
    ...(Array.isArray(run.fields) ? { fieldSelectors: readChromeFieldSelectors(run.fields) } : {})
  };

  return summary;
}

function readChromePageSafetySummaryState({
  pauseCount,
  currentPageSafety,
  runs
}: {
  pauseCount: number;
  currentPageSafety?: Record<string, unknown>;
  runs: Array<Record<string, unknown>>;
}): string {
  if (pauseCount > 0) {
    return "sensitive-paused";
  }

  if (currentPageSafety?.state === "clear") {
    return "clear";
  }

  if (runs.length > 0) {
    return "needs-evidence";
  }

  return "empty";
}

function createChromePageSafetyRecordSummary(
  safety: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!safety) {
    return undefined;
  }

  const findings = Array.isArray(safety.findings)
    ? safety.findings
      .map((finding) => createChromePageSafetyFindingSummary(readRecord(finding)))
      .filter((finding): finding is Record<string, unknown> => Boolean(finding))
    : [];
  const findingCount = typeof safety.findingCount === "number" && Number.isFinite(safety.findingCount)
    ? safety.findingCount
    : findings.length;
  const summary: Record<string, unknown> = {
    state: typeof safety.state === "string" ? safety.state : "unknown",
    findingCount,
    ...(findings.length > 0 ? { findings } : {})
  };

  return summary;
}

function createChromePageSafetyFindingSummary(
  finding: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!finding) {
    return undefined;
  }

  const summary = {
    ...(typeof finding.kind === "string" ? { kind: finding.kind } : {}),
    ...(typeof finding.severity === "string" ? { severity: finding.severity } : {}),
    ...(typeof finding.reason === "string" ? { reason: finding.reason } : {})
  };

  return Object.keys(summary).length > 0 ? summary : undefined;
}

function readChromePageSafetyFindingSummary(
  currentPageSafety: Record<string, unknown> | undefined,
  runs: Array<Record<string, unknown>>
): Record<string, unknown> {
  const findings = [
    ...readChromePageSafetyFindings(currentPageSafety),
    ...runs.flatMap((run) => readChromePageSafetyFindings(readRecord(run.pageSafety)))
  ];
  const findingKinds = [...new Set(
    findings
      .map((finding) => finding.kind)
      .filter((kind): kind is string => typeof kind === "string")
  )].sort();
  const findingReasons = [...new Set(
    findings
      .map((finding) => finding.reason)
      .filter((reason): reason is string => typeof reason === "string")
  )].sort();

  return {
    ...(findingKinds.length > 0 ? { findingKinds } : {}),
    ...(findingReasons.length > 0 ? { findingReasons } : {})
  };
}

function readChromePageSafetyFindings(
  safety: Record<string, unknown> | undefined
): Array<Record<string, unknown>> {
  return Array.isArray(safety?.findings)
    ? safety.findings
      .map((finding) => readRecord(finding))
      .filter((finding): finding is Record<string, unknown> => Boolean(finding))
    : [];
}

function readChromePageSafetyFromEvents(
  run: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!Array.isArray(run.events)) {
    return undefined;
  }

  for (const event of run.events) {
    const record = readRecord(event);
    const safety = readRecord(record?.pageSafety) ?? readRecord(record?.safety);
    if (safety) {
      return safety;
    }
  }

  return undefined;
}

function readChromePageSafetyReason(
  run: Record<string, unknown>
): string | undefined {
  if (typeof run.reason === "string" && run.reason.trim()) {
    return run.reason.trim();
  }

  if (!Array.isArray(run.events)) {
    return undefined;
  }

  for (const event of [...run.events].reverse()) {
    const record = readRecord(event);
    const message = typeof record?.message === "string" ? record.message : undefined;
    if (!message) {
      continue;
    }

    const sensitivePrefix = "Verification failed (sensitive): ";
    if (message.startsWith(sensitivePrefix)) {
      return message.slice(sensitivePrefix.length).trim();
    }
  }

  return undefined;
}

function readChromeFieldSelectors(fields: unknown[]): string[] {
  return fields
    .map((field) => readRecord(field)?.selector)
    .filter((selector): selector is string => typeof selector === "string" && selector.length > 0);
}

function createChromeExtensionBrowserSelectionSummary(
  selection: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!selection) {
    return undefined;
  }

  const summary = {
    ...(typeof selection.chromeAppName === "string" ? { chromeAppName: selection.chromeAppName } : {}),
    ...(typeof selection.source === "string" ? { source: selection.source } : {}),
    ...(typeof selection.loadExtensionFriendly === "boolean"
      ? { loadExtensionFriendly: selection.loadExtensionFriendly }
      : {}),
    ...(Array.isArray(selection.availableAppNames)
      ? { availableAppNames: selection.availableAppNames.filter((name): name is string => typeof name === "string") }
      : {}),
    ...(Array.isArray(selection.candidateAppNames)
      ? { candidateAppNames: selection.candidateAppNames.filter((name): name is string => typeof name === "string") }
      : {})
  };

  return Object.keys(summary).length > 0 ? summary : undefined;
}

function readSmokeArtifactNativeHostBridgeSummary(
  target: string,
  artifact: Record<string, unknown>
): Record<string, unknown> {
  if (target !== "chrome") {
    return {};
  }

  const run = readRecord(artifact.nativeHostBridgeRun);
  if (!run) {
    return {};
  }

  const response = readRecord(run.response);
  const heartbeat = readRecord(run.heartbeat);
  const nativeHostBridge: Record<string, unknown> = {
    ...(typeof run.result === "string" ? { result: run.result } : {}),
    ...(typeof run.productPath === "string" ? { productPath: run.productPath } : {}),
    ...(typeof response?.result === "string" ? { responseResult: response.result } : {}),
    ...(typeof run.heartbeatPath === "string" ? { heartbeatPath: run.heartbeatPath } : {}),
    ...(typeof heartbeat?.hostName === "string" ? { heartbeatHostName: heartbeat.hostName } : {}),
    ...(typeof heartbeat?.launchOrigin === "string" ? { heartbeatLaunchOrigin: heartbeat.launchOrigin } : {}),
    ...(typeof heartbeat?.messageType === "string" ? { heartbeatMessageType: heartbeat.messageType } : {}),
    ...(typeof heartbeat?.requestId === "string" ? { heartbeatRequestId: heartbeat.requestId } : {})
  };

  return Object.keys(nativeHostBridge).length > 0 ? { nativeHostBridge } : {};
}

function readSmokeArtifactAgeSeconds(generatedAt: string, mtimeMs: number): number | undefined {
  const generatedAtMs = Date.parse(generatedAt);

  if (!Number.isFinite(generatedAtMs) || !Number.isFinite(mtimeMs)) {
    return undefined;
  }

  return Math.max(0, Math.floor((generatedAtMs - mtimeMs) / 1000));
}

function readSmokeTarget(entry: string, artifact: Record<string, unknown>): string {
  if (typeof artifact.target === "string" && artifact.target.length > 0) {
    return artifact.target;
  }

  const normalized = path.basename(entry, ".json").toLowerCase();
  return SUPPORTED_SMOKE_TARGET_ORDER.find((target) =>
    normalized === target
    || normalized.startsWith(`${target}-`)
    || normalized.startsWith(`${target}_`)
    || normalized.startsWith(`${target}.`)
  ) ?? "unknown";
}

function readSmokeCurrentHead(rootDir: string, io: DashboardWorkspaceIo): Record<string, unknown> {
  try {
    const injected = io.gitHead?.(rootDir);
    if (injected) {
      return normalizeSmokeGitHead(injected);
    }
  } catch (error) {
    return {
      state: "unknown",
      reason: error instanceof Error ? error.message : String(error)
    };
  }

  const result = spawnSync("git", ["-C", rootDir, "rev-parse", "HEAD"], { encoding: "utf8" });
  if (result.status !== 0) {
    return {
      state: "unknown",
      reason: readSmokeSpawnMessage(result, "current git HEAD could not be read.")
    };
  }

  return normalizeSmokeGitHead({
    state: "present",
    commitSha: `${result.stdout ?? ""}`.trim()
  });
}

function normalizeSmokeGitHead(value: Record<string, unknown>): Record<string, unknown> {
  const commitSha = normalizeSmokeCommitSha(value.commitSha ?? value.gitCommit);
  if (!commitSha) {
    return {
      state: "unknown",
      reason: typeof value.reason === "string"
        ? value.reason
        : "current git HEAD is not a full commit SHA."
    };
  }

  return {
    state: "present",
    commitSha,
    shortCommit: commitSha.slice(0, 7)
  };
}

function readSmokeArtifactCommitEvidence(
  artifact: Record<string, unknown>,
  currentHead: Record<string, unknown>
): Record<string, unknown> {
  const artifactCommitSha = readSmokeArtifactCommitSha(artifact);
  const currentHeadCommitSha = normalizeSmokeCommitSha(currentHead.commitSha);

  if (!artifactCommitSha && !currentHeadCommitSha) {
    return {};
  }

  if (!currentHeadCommitSha) {
    return {
      commitEvidence: {
        state: "unknown",
        ...(artifactCommitSha ? { artifactCommitSha } : {}),
        reason: typeof currentHead.reason === "string"
          ? currentHead.reason
          : "Current git HEAD is required to compare smoke evidence."
      }
    };
  }

  if (!artifactCommitSha) {
    return {
      commitEvidence: {
        state: "missing",
        currentHeadCommitSha,
        reason: "Smoke artifact does not include commit evidence."
      }
    };
  }

  return {
    commitEvidence: artifactCommitSha === currentHeadCommitSha
      ? {
          state: "current",
          artifactCommitSha,
          currentHeadCommitSha
        }
      : {
          state: "behind-head",
          artifactCommitSha,
          currentHeadCommitSha
        }
  };
}

function readSmokeArtifactCommitSha(artifact: Record<string, unknown>): string | undefined {
  const buildIdentity = readRecord(artifact.buildIdentity);
  const runtime = readRecord(artifact.runtime);
  const runtimeBuildIdentity = readRecord(runtime?.buildIdentity);

  return normalizeSmokeCommitSha(
    artifact.commitSha
    ?? artifact.gitCommit
    ?? buildIdentity?.commitSha
    ?? buildIdentity?.gitCommit
    ?? runtimeBuildIdentity?.commitSha
    ?? runtimeBuildIdentity?.gitCommit
  );
}

function normalizeSmokeCommitSha(value: unknown): string | undefined {
  const commitSha = typeof value === "string" ? value.trim() : "";
  return /^[a-f0-9]{40}$/i.test(commitSha) ? commitSha : undefined;
}

function readSmokeSpawnMessage(
  result: ReturnType<typeof spawnSync>,
  fallback: string
): string {
  if (result.error) {
    return result.error.message;
  }

  return `${result.stderr ?? ""}${result.stdout ?? ""}`.trim() || fallback;
}
