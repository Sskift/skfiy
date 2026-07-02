import { existsSync, readFileSync, statSync } from "node:fs";
import {
  createRuntimeSnapshotStatePath,
  createRuntimeTurnMarkerStatePath,
  RUNTIME_SNAPSHOT_SCHEMA_VERSION,
  RUNTIME_TURN_MARKER_SCHEMA_VERSION
} from "./runtime-snapshot.js";

const RUNTIME_STATE_SKEW_SECONDS = 5;
const RECENT_RUNTIME_TURN_MARKER_SECONDS = 300;
const RUNTIME_SNAPSHOT_MISSING_REASON = "Runtime snapshot has not been recorded yet.";
const RUNTIME_SNAPSHOT_MISSING_EMPTY_REASON_CODE = "runtime-snapshot-missing";
const RUNTIME_SNAPSHOT_MISSING_AFTER_TURN_REASON =
  "Runtime snapshot is missing after a recent app turn was observed.";
const RUNTIME_SNAPSHOT_MISSING_AFTER_STALE_TURN_REASON =
  "Runtime snapshot is missing after an older app turn marker was observed.";
const RUNTIME_SNAPSHOT_STALE_AFTER_TURN_REASON =
  "Runtime snapshot is older than a recent app turn marker.";
const RUNTIME_SNAPSHOT_STALE_BY_AGE_REASON =
  "Runtime snapshot is older than the live state freshness window.";
const RUNTIME_SNAPSHOT_STALE_EMPTY_REASON_CODE = "runtime-snapshot-stale-after-turn";

export interface RuntimeStateIo {
  exists: (targetPath: string) => boolean;
  readFile: (targetPath: string) => string;
  stat?: (targetPath: string) => { mtimeMs: number };
}

export interface RuntimeStateInput {
  homeDir?: string;
  generatedAt: string;
  io?: RuntimeStateIo;
}

export interface RuntimeState {
  currentTurn: Record<string, unknown>;
  replay: Record<string, unknown>;
  status: Record<string, unknown>;
}

interface RuntimeTurnMarkerState {
  state: "recent" | "stale";
  path: string;
  observedAt: string;
  mtimeMs?: number;
  ageSeconds?: number;
  recent: boolean;
  currentTurn: Record<string, unknown>;
}

export function createRuntimeState({
  homeDir,
  generatedAt,
  io = createDefaultRuntimeStateIo()
}: RuntimeStateInput): RuntimeState {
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
  const marker = readRuntimeTurnMarkerState(io, markerPath, generatedAt);

  if (!io.exists(snapshotPath)) {
    return createMissingSnapshotState({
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
    const parsed = JSON.parse(snapshotText) as unknown;
    const snapshot = readRecord(parsed);
    const currentTurn = readRecord(snapshot?.currentTurn);
    const replay = readRecord(snapshot?.replay);
    const observedAt = readString(snapshot?.observedAt);

    if (
      snapshot?.schemaVersion !== RUNTIME_SNAPSHOT_SCHEMA_VERSION
      || !observedAt
      || !currentTurn
      || !replay
    ) {
      return createInvalidSnapshotState({
        snapshotPath,
        reason: "Runtime snapshot is not a valid skfiy snapshot."
      });
    }

    if (readRuntimeStateSourceKind(snapshot, currentTurn, replay) === "smoke") {
      return createInvalidSnapshotState({
        snapshotPath,
        reason: "Runtime snapshot was produced by smoke automation and is not live state."
      });
    }

    const snapshotAgeSeconds = readObservedAgeSeconds(observedAt, generatedAt);
    const staleByMarker =
      marker?.state === "recent" && isRuntimeSnapshotOlderThanMarker(observedAt, marker.observedAt);
    const staleByAge =
      snapshotAgeSeconds !== undefined && snapshotAgeSeconds > RECENT_RUNTIME_TURN_MARKER_SECONDS;

    if (staleByMarker || staleByAge) {
      return createStaleSnapshotState({
        snapshotPath,
        observedAt,
        snapshotAgeSeconds,
        markerPath,
        marker,
        staleByMarker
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
        ageSeconds: snapshotAgeSeconds,
        ...markerMetadata
      })
    };
  } catch (error) {
    return createInvalidSnapshotState({
      snapshotPath,
      reason: readErrorMessage(error)
    });
  }
}

function createMissingSnapshotState({
  snapshotPath,
  markerPath,
  marker
}: {
  snapshotPath: string;
  markerPath: string;
  marker: RuntimeTurnMarkerState | undefined;
}): RuntimeState {
  if (marker) {
    const state = marker.state === "recent" ? "missing-after-turn" : "stale-after-turn";
    const emptyReasonCode = state === "missing-after-turn"
      ? "runtime-snapshot-missing-after-turn"
      : "runtime-snapshot-stale-after-turn";
    const reason = marker.state === "recent"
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
          path: snapshotPath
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
        ...markerMetadata
      })
    };
  }

  const reason = RUNTIME_SNAPSHOT_MISSING_REASON;
  const missingMetadata = {
    emptyReasonCode: RUNTIME_SNAPSHOT_MISSING_EMPTY_REASON_CODE,
    freshInstall: true
  };

  return {
    ...createRuntimeEmptyPanels(reason, snapshotPath, missingMetadata, "idle"),
    status: {
      state: "missing",
      path: snapshotPath,
      reason,
      ...missingMetadata
    }
  };
}

function createStaleSnapshotState({
  snapshotPath,
  observedAt,
  snapshotAgeSeconds,
  markerPath,
  marker,
  staleByMarker
}: {
  snapshotPath: string;
  observedAt: string;
  snapshotAgeSeconds: number | undefined;
  markerPath: string;
  marker: RuntimeTurnMarkerState | undefined;
  staleByMarker: boolean;
}): RuntimeState {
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
      ...markerMetadata
    })
  };
}

function createInvalidSnapshotState({
  snapshotPath,
  reason
}: {
  snapshotPath: string;
  reason: string;
}): RuntimeState {
  return {
    ...createRuntimeEmptyPanels(reason, snapshotPath, {
      emptyReasonCode: "runtime-snapshot-invalid"
    }),
    status: {
      state: "invalid",
      path: snapshotPath,
      reason,
      emptyReasonCode: "runtime-snapshot-invalid",
      mutatesOnRead: false
    }
  };
}

function readRuntimeTurnMarkerState(
  io: RuntimeStateIo,
  markerPath: string,
  generatedAt: string
): RuntimeTurnMarkerState | undefined {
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
    if (readRuntimeStateSourceKind(parsed, nestedTurn) === "smoke") {
      return undefined;
    }

    const mtimeMs = readMtimeMs(io, markerPath);
    const ageSeconds =
      readObservedAgeSeconds(observedAt, generatedAt)
      ?? readFileAgeSeconds(mtimeMs, generatedAt);
    const recent = ageSeconds !== undefined && ageSeconds <= RECENT_RUNTIME_TURN_MARKER_SECONDS;
    const marker: RuntimeTurnMarkerState = {
      state: recent ? "recent" : "stale",
      path: markerPath,
      observedAt,
      recent,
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
    ...(latestMessage ? { latestMessage } : {})
  });
}

export function summarizeRuntimeCurrentTurn(currentTurn: Record<string, unknown>): Record<string, unknown> {
  return compactRecord({
    state: readSanitizedString(currentTurn.state) ?? "unknown",
    source: readSanitizedString(currentTurn.source) ?? "runtime-snapshot",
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
    turnId: readString(currentTurn.turnId),
    toolCallId: readString(currentTurn.toolCallId),
    route: readString(currentTurn.route),
    latestToolStatus: readString(currentTurn.latestToolStatus)
  });
}

export function summarizeRuntimeReplay(replay: Record<string, unknown>): Record<string, unknown> {
  return compactRecord({
    state: readString(replay.state) ?? "unknown",
    source: readString(replay.source) ?? "runtime-snapshot",
    outcome: readString(replay.outcome),
    screenshotCount: readNumber(replay.screenshotCount),
    actionCount: readNumber(replay.actionCount),
    verificationCount: readNumber(replay.verificationCount),
    timelineCount: readNumber(replay.timelineCount),
    latestMessage: readSanitizedString(replay.latestMessage)
  });
}

function createRuntimeEmptyPanels(
  reason: string,
  pathValue?: string,
  metadata: Record<string, unknown> = {},
  currentTurnState = "unknown"
): Pick<RuntimeState, "currentTurn" | "replay"> {
  return {
    currentTurn: {
      state: currentTurnState,
      source: "runtime-snapshot",
      reason,
      ...metadata,
      ...(pathValue ? { path: pathValue } : {})
    },
    replay: {
      state: "empty",
      source: "runtime-snapshot",
      reason,
      ...metadata,
      ...(pathValue ? { path: pathValue } : {})
    }
  };
}

function createMarkerStatusMetadata(
  markerPath: string,
  marker: RuntimeTurnMarkerState | undefined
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

function readFileAgeSeconds(mtimeMs: number | undefined, generatedAt: string): number | undefined {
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
    && markerObservedAtMs - snapshotObservedAtMs > RUNTIME_STATE_SKEW_SECONDS * 1000;
}

function readSanitizedString(value: unknown): string | undefined {
  return typeof value === "string" ? sanitizeRuntimeStateString(value) : undefined;
}

function sanitizeRuntimeStateString(value: string): string {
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

function readRuntimeStateSourceKind(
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

function readMtimeMs(io: RuntimeStateIo, targetPath: string): number | undefined {
  try {
    return io.stat?.(targetPath).mtimeMs;
  } catch {
    return undefined;
  }
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function createDefaultRuntimeStateIo(): RuntimeStateIo {
  return {
    exists: (targetPath) => existsSync(targetPath),
    readFile: (targetPath) => readFileSync(targetPath, "utf8"),
    stat: (targetPath) => statSync(targetPath)
  };
}
