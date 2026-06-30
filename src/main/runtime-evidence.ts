import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import {
  createRuntimeSnapshotStatePath,
  createRuntimeTurnMarkerStatePath,
  RUNTIME_SNAPSHOT_SCHEMA_VERSION,
  RUNTIME_TURN_MARKER_SCHEMA_VERSION
} from "./runtime-snapshot.js";

export const RUNTIME_EVIDENCE_RECENT_SECONDS = 300;
export const RUNTIME_EVIDENCE_SKEW_SECONDS = 5;
export const RUNTIME_SNAPSHOT_MISSING_REASON = "Runtime snapshot has not been recorded yet.";
export const RUNTIME_SNAPSHOT_MISSING_EMPTY_REASON_CODE = "runtime-snapshot-missing";
export const RUNTIME_SNAPSHOT_MISSING_AFTER_TURN_REASON =
  "Runtime snapshot is missing after a recent app turn was observed.";
export const RUNTIME_SNAPSHOT_MISSING_AFTER_STALE_TURN_REASON =
  "Runtime snapshot is missing after an older app turn marker was observed.";
export const RUNTIME_SNAPSHOT_STALE_AFTER_TURN_REASON =
  "Runtime snapshot is older than a recent app turn marker.";
export const RUNTIME_SNAPSHOT_STALE_BY_AGE_REASON =
  "Runtime snapshot is older than the live evidence freshness window.";
export const RUNTIME_SNAPSHOT_SMOKE_EVIDENCE_REASON =
  "Runtime snapshot came from smoke automation and is not current live state.";
export const RUNTIME_SNAPSHOT_STALE_EMPTY_REASON_CODE = "runtime-snapshot-stale-after-turn";
export const RUNTIME_SNAPSHOT_SMOKE_EMPTY_REASON_CODE = "runtime-snapshot-smoke-evidence";

export interface RuntimeEvidenceIo {
  exists: (targetPath: string) => boolean;
  readFile: (targetPath: string) => string;
  stat?: (targetPath: string) => { mtimeMs: number };
}

export interface RuntimeEvidenceInput {
  homeDir?: string;
  generatedAt: string;
  io?: RuntimeEvidenceIo;
}

export interface RuntimeEvidence {
  currentTurn: Record<string, unknown>;
  replay: Record<string, unknown>;
  status: Record<string, unknown>;
}

interface RuntimeTurnMarkerEvidence {
  state: "recent" | "stale";
  path: string;
  observedAt: string;
  sourceKind?: "live" | "smoke";
  mtimeMs?: number;
  ageSeconds?: number;
  recent: boolean;
  currentTurn: Record<string, unknown>;
}

interface RuntimeSnapshotParseResult {
  parsed: unknown;
  recoveredTrailingData: boolean;
}

export function createRuntimeEvidence({
  homeDir,
  generatedAt,
  io = createDefaultRuntimeEvidenceIo()
}: RuntimeEvidenceInput): RuntimeEvidence {
  if (!homeDir) {
    const reason = "Home directory is required to locate the runtime snapshot.";
    return {
      currentTurn: {
        state: "unknown",
        source: "runtime-snapshot",
        reason
      },
      replay: {
        state: "empty",
        source: "runtime-snapshot",
        reason
      },
      status: {
        state: "unavailable",
        reason,
        currentTurn: {
          state: "unknown",
          source: "runtime-snapshot"
        }
      }
    };
  }

  const snapshotPath = createRuntimeSnapshotStatePath(homeDir);
  const markerPath = createRuntimeTurnMarkerStatePath(homeDir);
  const marker = readRuntimeTurnMarkerEvidence(io, markerPath, generatedAt);

  if (!io.exists(snapshotPath)) {
    return createMissingSnapshotEvidence({
      snapshotPath,
      markerPath,
      marker
    });
  }

  let snapshotText: string;
  try {
    snapshotText = io.readFile(snapshotPath);
  } catch (error) {
    const reason = readErrorMessage(error);
    return {
      ...createRuntimeEmptyPanels(reason, snapshotPath),
      status: {
        state: "unavailable",
        path: snapshotPath,
        reason
      }
    };
  }

  try {
    const parseResult = parseRuntimeSnapshotText(snapshotText);
    const parsed = parseResult.parsed;
    const snapshot = readRecord(parsed);
    const currentTurn = readRecord(snapshot?.currentTurn);
    const replay = readRecord(snapshot?.replay);
    const observedAt = readString(snapshot?.observedAt);
    const snapshotSourceKind = readRuntimeEvidenceSourceKind(snapshot);

    if (
      snapshot?.schemaVersion !== RUNTIME_SNAPSHOT_SCHEMA_VERSION
      || !observedAt
      || !currentTurn
      || !replay
    ) {
      return createInvalidSnapshotEvidence({
        snapshotPath,
        snapshotText,
        reason: "Runtime snapshot is not a valid skfiy snapshot."
      });
    }

    const snapshotAgeSeconds = readObservedAgeSeconds(observedAt, generatedAt);
    const staleByMarker =
      marker?.state === "recent" && isRuntimeSnapshotOlderThanMarker(observedAt, marker.observedAt);
    const staleByAge =
      snapshotAgeSeconds !== undefined && snapshotAgeSeconds > RUNTIME_EVIDENCE_RECENT_SECONDS;
    const smokeRuntimeSource = isSmokeRuntimeEvidence(snapshot, currentTurn, replay);

    if (parseResult.recoveredTrailingData && !smokeRuntimeSource) {
      return createInvalidSnapshotEvidence({
        snapshotPath,
        snapshotText,
        reason: "Runtime snapshot has trailing data after the first JSON object."
      });
    }

    if (smokeRuntimeSource && !(staleByMarker && marker?.sourceKind !== "smoke")) {
      return createSmokeSnapshotEvidence({
        snapshotPath,
        observedAt,
        snapshotAgeSeconds,
        markerPath,
        marker,
        currentTurn,
        replay,
        recoveredTrailingData: parseResult.recoveredTrailingData
      });
    }

    if (staleByMarker || staleByAge) {
      return createStaleSnapshotEvidence({
        snapshotPath,
        observedAt,
        snapshotAgeSeconds,
        markerPath,
        marker,
        staleByMarker,
        currentTurn,
        replay
      });
    }

    const markerMetadata = createMarkerStatusMetadata(markerPath, marker);
    return {
      currentTurn: summarizeRuntimeCurrentTurn(currentTurn),
      replay: summarizeRuntimeReplay(replay),
      status: compactRecord({
        state: "available",
        path: snapshotPath,
        observedAt,
        sourceKind: snapshotSourceKind,
        ageSeconds: snapshotAgeSeconds,
        marker,
        ...markerMetadata,
        currentTurn: summarizeRuntimeCurrentTurn(currentTurn),
        replay: summarizeRuntimeReplay(replay)
      })
    };
  } catch (error) {
    return createInvalidSnapshotEvidence({
      snapshotPath,
      snapshotText,
      reason: readErrorMessage(error)
    });
  }
}

function createMissingSnapshotEvidence({
  snapshotPath,
  markerPath,
  marker
}: {
  snapshotPath: string;
  markerPath: string;
  marker: RuntimeTurnMarkerEvidence | undefined;
}): RuntimeEvidence {
  if (marker) {
    const smokeMarker = marker.sourceKind === "smoke";
    const state = marker.state === "recent" && !smokeMarker ? "missing-after-turn" : "stale-after-turn";
    const emptyReasonCode = state === "missing-after-turn"
      ? "runtime-snapshot-missing-after-turn"
      : smokeMarker
        ? RUNTIME_SNAPSHOT_SMOKE_EMPTY_REASON_CODE
        : "runtime-snapshot-stale-after-turn";
    const reason = smokeMarker
      ? RUNTIME_SNAPSHOT_SMOKE_EVIDENCE_REASON
      : marker.state === "recent"
      ? RUNTIME_SNAPSHOT_MISSING_AFTER_TURN_REASON
      : RUNTIME_SNAPSHOT_MISSING_AFTER_STALE_TURN_REASON;
    const markerMetadata = {
      emptyReasonCode,
      freshInstall: false,
      markerPath,
      markerObservedAt: marker.observedAt,
      markerState: marker.state,
      ...(typeof marker.ageSeconds === "number" ? { markerAgeSeconds: marker.ageSeconds } : {})
    };
    const currentTurn = state === "stale-after-turn"
      ? {
          state: "unknown",
          source: "runtime-turn-marker",
          reason,
          ...markerMetadata,
          path: snapshotPath,
          staleEvidence: {
            currentTurn: marker.currentTurn
          }
        }
      : {
          state: readString(marker.currentTurn.state) ?? "idle",
          ...marker.currentTurn,
          reason,
          ...markerMetadata,
          path: snapshotPath
        };

    return {
      currentTurn,
      replay: {
        state: "empty",
        source: "runtime-snapshot",
        reason,
        ...markerMetadata,
        path: snapshotPath
      },
      status: compactRecord({
        state,
        path: snapshotPath,
        reason,
        marker,
        ...markerMetadata,
        currentTurn: state === "stale-after-turn"
          ? {
              state: "unknown",
              source: "runtime-turn-marker",
              reason,
              ...markerMetadata
            }
          : {
              ...marker.currentTurn,
              reason,
              ...markerMetadata
            },
        replay: {
          state: "empty",
          source: "runtime-snapshot",
          reason,
          ...markerMetadata
        },
        ...(state === "stale-after-turn"
          ? {
              staleEvidence: {
                currentTurn: marker.currentTurn
              }
            }
          : {})
      })
    };
  }

  const reason = RUNTIME_SNAPSHOT_MISSING_REASON;
  const missingMetadata = {
    emptyReasonCode: RUNTIME_SNAPSHOT_MISSING_EMPTY_REASON_CODE,
    freshInstall: true
  };

  return {
    ...createRuntimeEmptyPanels(reason, snapshotPath, undefined, missingMetadata, "idle"),
    status: {
      state: "missing",
      path: snapshotPath,
      reason,
      ...missingMetadata
    }
  };
}

function createSmokeSnapshotEvidence({
  snapshotPath,
  observedAt,
  snapshotAgeSeconds,
  markerPath,
  marker,
  currentTurn,
  replay,
  recoveredTrailingData
}: {
  snapshotPath: string;
  observedAt: string;
  snapshotAgeSeconds: number | undefined;
  markerPath: string;
  marker: RuntimeTurnMarkerEvidence | undefined;
  currentTurn: Record<string, unknown>;
  replay: Record<string, unknown>;
  recoveredTrailingData?: boolean;
}): RuntimeEvidence {
  const markerMetadata = createMarkerStatusMetadata(markerPath, marker);
  const metadata = {
    freshInstall: false,
    stale: true,
    sourceKind: "smoke",
    emptyReasonCode: RUNTIME_SNAPSHOT_SMOKE_EMPTY_REASON_CODE,
    ...(recoveredTrailingData ? { parseRecovery: "trailing-data-ignored" } : {}),
    ...(typeof snapshotAgeSeconds === "number" ? { snapshotAgeSeconds } : {}),
    ...markerMetadata
  };
  const currentLiveTurn = {
    state: "unknown",
    source: "runtime-snapshot",
    reason: RUNTIME_SNAPSHOT_SMOKE_EVIDENCE_REASON,
    ...metadata
  };
  const replayPanel = {
    state: "empty",
    source: "runtime-snapshot",
    reason: RUNTIME_SNAPSHOT_SMOKE_EVIDENCE_REASON,
    ...metadata
  };

  return {
    currentTurn: currentLiveTurn,
    replay: replayPanel,
    status: compactRecord({
      state: "stale-after-turn",
      path: snapshotPath,
      observedAt,
      ageSeconds: snapshotAgeSeconds,
      reason: RUNTIME_SNAPSHOT_SMOKE_EVIDENCE_REASON,
      marker,
      ...metadata,
      currentTurn: currentLiveTurn,
      replay: replayPanel,
      staleEvidence: {
        currentTurn: summarizeRuntimeCurrentTurn(currentTurn),
        replay: summarizeRuntimeReplay(replay)
      }
    })
  };
}

function createStaleSnapshotEvidence({
  snapshotPath,
  observedAt,
  snapshotAgeSeconds,
  markerPath,
  marker,
  staleByMarker,
  currentTurn,
  replay
}: {
  snapshotPath: string;
  observedAt: string;
  snapshotAgeSeconds: number | undefined;
  markerPath: string;
  marker: RuntimeTurnMarkerEvidence | undefined;
  staleByMarker: boolean;
  currentTurn: Record<string, unknown>;
  replay: Record<string, unknown>;
}): RuntimeEvidence {
  const markerMetadata = {
    freshInstall: false,
    stale: true,
    emptyReasonCode: RUNTIME_SNAPSHOT_STALE_EMPTY_REASON_CODE,
    ...(marker ? {
      markerPath,
      markerObservedAt: marker.observedAt,
      markerState: marker.state
    } : {}),
    ...(typeof marker?.ageSeconds === "number" ? { markerAgeSeconds: marker.ageSeconds } : {}),
    ...(typeof snapshotAgeSeconds === "number" ? { snapshotAgeSeconds } : {})
  };
  const reason = staleByMarker
    ? RUNTIME_SNAPSHOT_STALE_AFTER_TURN_REASON
    : RUNTIME_SNAPSHOT_STALE_BY_AGE_REASON;
  const currentLiveTurn = {
    ...(staleByMarker && marker
      ? marker.currentTurn
      : {
          state: "unknown",
          source: "runtime-snapshot"
        }),
    reason,
    ...markerMetadata
  };
  const replayPanel = {
    state: "empty",
    source: "runtime-snapshot",
    reason,
    ...markerMetadata
  };

  return {
    currentTurn: currentLiveTurn,
    replay: replayPanel,
    status: compactRecord({
      state: "stale-after-turn",
      path: snapshotPath,
      observedAt,
      ageSeconds: snapshotAgeSeconds,
      reason,
      marker,
      ...markerMetadata,
      currentTurn: currentLiveTurn,
      replay: replayPanel,
      staleEvidence: {
        currentTurn: summarizeRuntimeCurrentTurn(currentTurn),
        replay: summarizeRuntimeReplay(replay)
      }
    })
  };
}

function createInvalidSnapshotEvidence({
  snapshotPath,
  snapshotText,
  reason
}: {
  snapshotPath: string;
  snapshotText: string;
  reason: string;
}): RuntimeEvidence {
  const sha256 = createSha256(snapshotText);
  const recovery = {
    state: "repair-available",
    replacementPath: snapshotPath,
    sha256,
    mutatesOnRead: false
  };

  return {
    ...createRuntimeEmptyPanels(reason, snapshotPath, recovery, {
      emptyReasonCode: "runtime-snapshot-invalid"
    }),
    status: {
      state: "invalid",
      path: snapshotPath,
      sha256,
      reason,
      emptyReasonCode: "runtime-snapshot-invalid",
      repairAvailable: true,
      mutatesOnRead: false
    }
  };
}

function readRuntimeTurnMarkerEvidence(
  io: RuntimeEvidenceIo,
  markerPath: string,
  generatedAt: string
): RuntimeTurnMarkerEvidence | undefined {
  if (!io.exists(markerPath)) {
    return undefined;
  }

  try {
    const parsed = readRecord(JSON.parse(io.readFile(markerPath)));
    const nestedTurn =
      readRecord(parsed?.currentTurn)
      ?? readRecord(parsed?.turn)
      ?? readRecord(parsed?.event)
      ?? parsed;
    const observedAt =
      readString(parsed?.observedAt)
      ?? readString(parsed?.updatedAt)
      ?? readString(parsed?.lastTurnAt);

    if (
      parsed?.schemaVersion !== RUNTIME_TURN_MARKER_SCHEMA_VERSION
      || !observedAt
      || !nestedTurn
    ) {
      return undefined;
    }

    const mtimeMs = readMtimeMs(io, markerPath);
    const ageSeconds =
      readObservedAgeSeconds(observedAt, generatedAt)
      ?? readArtifactAgeSeconds(mtimeMs, generatedAt);
    const recent = ageSeconds !== undefined && ageSeconds <= RUNTIME_EVIDENCE_RECENT_SECONDS;
    const marker: RuntimeTurnMarkerEvidence = {
      state: recent ? "recent" : "stale",
      path: markerPath,
      observedAt,
      recent,
      ...(readRuntimeEvidenceSourceKind(parsed, nestedTurn) ? {
        sourceKind: readRuntimeEvidenceSourceKind(parsed, nestedTurn)
      } : {}),
      ...(mtimeMs !== undefined ? { mtimeMs } : {}),
      ...(ageSeconds !== undefined ? { ageSeconds } : {}),
      currentTurn: summarizeRuntimeTurnMarkerCurrentTurn(nestedTurn)
    };

    return marker;
  } catch {
    return undefined;
  }
}

function summarizeRuntimeTurnMarkerCurrentTurn(
  currentTurn: Record<string, unknown>
): Record<string, unknown> {
  const state = readSanitizedString(currentTurn.state)
    ?? readSanitizedString(currentTurn.status)
    ?? "unknown";
  const latestMessage = readSanitizedString(currentTurn.latestMessage)
    ?? readSanitizedString(currentTurn.message);

  return summarizeRuntimeCurrentTurn({
    ...currentTurn,
    state,
    source: "runtime-turn-marker",
    sourceKind: readRuntimeEvidenceSourceKind(currentTurn),
    ...(latestMessage ? { latestMessage } : {})
  });
}

function summarizeRuntimeCurrentTurn(currentTurn: Record<string, unknown>): Record<string, unknown> {
  return compactRecord({
    state: readSanitizedString(currentTurn.state) ?? "unknown",
    source: readSanitizedString(currentTurn.source) ?? "runtime-snapshot",
    sourceKind: readRuntimeEvidenceSourceKind(currentTurn),
    command: readSanitizedString(currentTurn.command),
    targetApp: readSanitizedString(currentTurn.targetApp),
    targetBundleId: readString(currentTurn.targetBundleId),
    risk: readString(currentTurn.risk),
    plannerProvider: readString(currentTurn.plannerProvider),
    approvalRequired: readBoolean(currentTurn.approvalRequired),
    approvalState: readString(currentTurn.approvalState),
    stopState: readString(currentTurn.stopState),
    updateSource: readString(currentTurn.updateSource),
    latestMessage: readSanitizedString(currentTurn.latestMessage),
    latestAction: summarizeNamedRuntimeRecord(readRecord(currentTurn.latestAction), [
      "type",
      "action",
      "actionType",
      "stage",
      "status",
      "message"
    ]),
    latestVerification: summarizeNamedRuntimeRecord(readRecord(currentTurn.latestVerification), [
      "type",
      "actionType",
      "status",
      "message",
      "reason"
    ]),
    latestScreenshot: summarizeNamedRuntimeRecord(readRecord(currentTurn.latestScreenshot), [
      "stage",
      "path",
      "bundleId",
      "recommendation",
      "sourceCount"
    ])
  });
}

function summarizeRuntimeReplay(replay: Record<string, unknown>): Record<string, unknown> {
  return compactRecord({
    state: readString(replay.state) ?? "unknown",
    source: readString(replay.source) ?? "runtime-snapshot",
    sourceKind: readRuntimeEvidenceSourceKind(replay),
    outcome: readString(replay.outcome),
    screenshotCount: readNumber(replay.screenshotCount),
    actionCount: readNumber(replay.actionCount),
    verificationCount: readNumber(replay.verificationCount),
    timelineCount: readNumber(replay.timelineCount),
    latestMessage: readSanitizedString(replay.latestMessage),
    latestToolCall: summarizeNamedRuntimeRecord(readRecord(replay.latestToolCall), [
      "type",
      "turnId",
      "toolCallId",
      "route",
      "status",
      "evidenceSummary",
      "artifactCount"
    ]),
    screenshots: summarizeRuntimeRecordArray(replay.screenshots, [
      "stage",
      "path",
      "bundleId",
      "pid",
      "accessibilityTrusted",
      "recommendation",
      "sourceCount"
    ]),
    actions: summarizeRuntimeRecordArray(replay.actions, [
      "type",
      "providerLabel",
      "command",
      "rationale",
      "textLength",
      "action",
      "actionType",
      "status",
      "message",
      "reason",
      "stage",
      "turnId",
      "toolCallId",
      "route",
      "decision",
      "summary",
      "evidenceSummary",
      "artifactCount",
      "appName",
      "pid",
      "bundleId",
      "key",
      "source",
      "frontmostBundleId",
      "targetPath",
      "selectedCount",
      "rootPath",
      "operationCount",
      "destructiveOperationCount",
      "createFolderCount",
      "moveFileCount",
      "from",
      "to"
    ]),
    verifications: summarizeRuntimeRecordArray(replay.verifications, [
      "type",
      "actionType",
      "status",
      "message",
      "reason"
    ]),
    timelineTail: summarizeRuntimeRecordArray(replay.timelineTail, [
      "status",
      "message",
      "command",
      "turnId",
      "toolCallId",
      "route"
    ])
  });
}

function summarizeRuntimeRecordArray(value: unknown, keys: string[]): Record<string, unknown>[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const records = value
    .map((item) => summarizeNamedRuntimeRecord(readRecord(item), keys))
    .filter((item): item is Record<string, unknown> => Boolean(item));

  return records.length > 0 ? records : undefined;
}

function summarizeNamedRuntimeRecord(
  record: Record<string, unknown> | undefined,
  keys: string[]
): Record<string, unknown> | undefined {
  if (!record) {
    return undefined;
  }

  const summary: Record<string, unknown> = {};
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string") {
      summary[key] = sanitizeRuntimeEvidenceString(value);
    } else if (typeof value === "number" || typeof value === "boolean") {
      summary[key] = value;
    }
  }

  return Object.keys(summary).length > 0 ? summary : undefined;
}

function createRuntimeEmptyPanels(
  reason: string,
  pathValue?: string,
  recovery?: Record<string, unknown>,
  metadata: Record<string, unknown> = {},
  currentTurnState = "unknown"
): Pick<RuntimeEvidence, "currentTurn" | "replay"> {
  return {
    currentTurn: {
      state: currentTurnState,
      source: "runtime-snapshot",
      reason,
      ...metadata,
      ...(pathValue ? { path: pathValue } : {}),
      ...(recovery ? { recovery } : {})
    },
    replay: {
      state: "empty",
      source: "runtime-snapshot",
      reason,
      ...metadata,
      ...(pathValue ? { path: pathValue } : {}),
      ...(recovery ? { recovery } : {})
    }
  };
}

function createMarkerStatusMetadata(
  markerPath: string,
  marker: RuntimeTurnMarkerEvidence | undefined
): Record<string, unknown> {
  if (!marker) {
    return {};
  }

  return {
    markerPath,
    markerObservedAt: marker.observedAt,
    markerState: marker.state,
    ...(typeof marker.ageSeconds === "number" ? { markerAgeSeconds: marker.ageSeconds } : {})
  };
}

function readObservedAgeSeconds(observedAt: string | undefined, generatedAt: string): number | undefined {
  if (!observedAt) {
    return undefined;
  }

  const observedAtMs = Date.parse(observedAt);
  const generatedAtMs = Date.parse(generatedAt);

  return Number.isFinite(observedAtMs) && Number.isFinite(generatedAtMs)
    ? Math.max(0, Math.floor((generatedAtMs - observedAtMs) / 1000))
    : undefined;
}

function readArtifactAgeSeconds(mtimeMs: number | undefined, generatedAt: string): number | undefined {
  const generatedAtMs = Date.parse(generatedAt);
  if (!Number.isFinite(generatedAtMs) || !Number.isFinite(mtimeMs)) {
    return undefined;
  }

  return Math.max(0, Math.floor((generatedAtMs - Number(mtimeMs)) / 1000));
}

function isRuntimeSnapshotOlderThanMarker(snapshotObservedAt: string, markerObservedAt: string): boolean {
  const snapshotObservedAtMs = Date.parse(snapshotObservedAt);
  const markerObservedAtMs = Date.parse(markerObservedAt);

  return Number.isFinite(snapshotObservedAtMs)
    && Number.isFinite(markerObservedAtMs)
    && markerObservedAtMs - snapshotObservedAtMs > RUNTIME_EVIDENCE_SKEW_SECONDS * 1000;
}

function readSanitizedString(value: unknown): string | undefined {
  return typeof value === "string" ? sanitizeRuntimeEvidenceString(value) : undefined;
}

function sanitizeRuntimeEvidenceString(value: string): string {
  return value
    .replace(
      /\b(?:token|access_token|refresh_token|id_token|api_key|authorization|cookie)=([^&\s"']+)/gi,
      "redacted=[redacted]"
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/g, "Bearer [redacted]");
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function parseRuntimeSnapshotText(snapshotText: string): RuntimeSnapshotParseResult {
  try {
    return {
      parsed: JSON.parse(snapshotText) as unknown,
      recoveredTrailingData: false
    };
  } catch (error) {
    const prefix = readFirstJsonObjectPrefix(snapshotText);
    if (!prefix) {
      throw error;
    }

    return {
      parsed: JSON.parse(prefix) as unknown,
      recoveredTrailingData: true
    };
  }
}

function readFirstJsonObjectPrefix(value: string): string | undefined {
  let start = 0;
  while (start < value.length && /\s/.test(value[start] ?? "")) {
    start += 1;
  }

  if (value[start] !== "{") {
    return undefined;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < value.length; index += 1) {
    const char = value[index];
    if (escaped) {
      escaped = false;
      continue;
    }

    if (char === "\\") {
      escaped = inString;
      continue;
    }

    if (char === "\"") {
      inString = !inString;
      continue;
    }

    if (inString) {
      continue;
    }

    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        const end = index + 1;
        return value.slice(start, end).trim();
      }
    }
  }

  return undefined;
}

function readRuntimeEvidenceSourceKind(
  ...records: Array<Record<string, unknown> | undefined>
): "live" | "smoke" | undefined {
  for (const record of records) {
    const sourceKind = readString(record?.sourceKind);
    if (sourceKind === "live" || sourceKind === "smoke") {
      return sourceKind;
    }
  }

  return undefined;
}

function isSmokeRuntimeEvidence(
  snapshot: Record<string, unknown>,
  currentTurn: Record<string, unknown>,
  replay: Record<string, unknown>
): boolean {
  return readRuntimeEvidenceSourceKind(snapshot, currentTurn, replay) === "smoke"
    || hasSmokeTurnId(currentTurn)
    || hasSmokeTurnId(replay);
}

function hasSmokeTurnId(value: unknown, depth = 0): boolean {
  if (depth > 4 || value === null || value === undefined) {
    return false;
  }

  if (typeof value === "string") {
    return value.startsWith("assistant-smoke-turn-");
  }

  if (Array.isArray(value)) {
    return value.some((item) => hasSmokeTurnId(item, depth + 1));
  }

  const record = readRecord(value);
  if (!record) {
    return false;
  }

  const turnId = readString(record.turnId);
  if (turnId?.startsWith("assistant-smoke-turn-")) {
    return true;
  }

  return Object.values(record).some((item) => hasSmokeTurnId(item, depth + 1));
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function readBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function compactRecord<T extends Record<string, unknown>>(record: T): Record<string, unknown> {
  const compacted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) {
      compacted[key] = value;
    }
  }
  return compacted;
}

function readMtimeMs(io: RuntimeEvidenceIo, targetPath: string): number | undefined {
  try {
    return io.stat?.(targetPath).mtimeMs;
  } catch {
    return undefined;
  }
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function createSha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function createDefaultRuntimeEvidenceIo(): RuntimeEvidenceIo {
  return {
    exists: (targetPath) => existsSync(targetPath),
    readFile: (targetPath) => readFileSync(targetPath, "utf8"),
    stat: (targetPath) => statSync(targetPath)
  };
}
