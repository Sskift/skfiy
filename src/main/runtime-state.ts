import { existsSync, readFileSync } from "node:fs";
import {
  createRuntimeSnapshotStatePath,
  createRuntimeTurnMarkerStatePath,
  RUNTIME_SNAPSHOT_SCHEMA_VERSION,
  RUNTIME_TURN_MARKER_SCHEMA_VERSION
} from "./runtime-snapshot.js";
import {
  readBooleanValue as readBoolean,
  readRecord,
  readStringValue as readString
} from "./record-utils.js";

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
}

export interface RuntimeStateInput {
  homeDir?: string;
  generatedAt: string;
  io?: RuntimeStateIo;
}

export interface RuntimeState {
  currentTurn: Record<string, unknown>;
  status: Record<string, unknown>;
}

interface RuntimeTurnMarkerState {
  state: "recent" | "stale";
  observedAt: string;
  ageSeconds?: number;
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
        reason
      },
      status: {
        state: "unavailable",
        reason,
        currentTurn: {
          state: "unknown"
        }
      }
    };
  }

  const snapshotPath = createRuntimeSnapshotStatePath(homeDir);
  const markerPath = createRuntimeTurnMarkerStatePath(homeDir);
  const marker = readRuntimeTurnMarkerState(io, markerPath, generatedAt);

  if (!io.exists(snapshotPath)) {
    return createMissingSnapshotState({
      marker
    });
  }

  let snapshotText: string;
  try {
    snapshotText = io.readFile(snapshotPath);
  } catch (error) {
    const reason = readErrorMessage(error);
    return {
      ...createRuntimeEmptyPanels(reason),
      status: {
        state: "unavailable",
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
    ) {
      return createInvalidSnapshotState({
        reason: "Runtime snapshot is not a valid skfiy snapshot."
      });
    }

    if (readRuntimeStateSourceKind(snapshot, currentTurn, replay) === "smoke") {
      return createInvalidSnapshotState({
        reason: "Runtime snapshot is not live state."
      });
    }

    const snapshotAgeSeconds = readObservedAgeSeconds(observedAt, generatedAt);
    const staleByMarker =
      marker?.state === "recent" && isRuntimeSnapshotOlderThanMarker(observedAt, marker.observedAt);
    const staleByAge =
      snapshotAgeSeconds !== undefined && snapshotAgeSeconds > RECENT_RUNTIME_TURN_MARKER_SECONDS;

    if (staleByMarker || staleByAge) {
      return createStaleSnapshotState({
        observedAt,
        snapshotAgeSeconds,
        marker,
        staleByMarker
      });
    }

    const markerMetadata = createMarkerStatusMetadata(marker);
    return {
      currentTurn: summarizeRuntimeCurrentTurn(currentTurn),
      status: compactRecord({
        state: "available",
        observedAt,
        ageSeconds: snapshotAgeSeconds,
        ...markerMetadata
      })
    };
  } catch (error) {
    return createInvalidSnapshotState({
      reason: readErrorMessage(error)
    });
  }
}

function createMissingSnapshotState({
  marker
}: {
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
      ...createMarkerStatusMetadata(marker)
    };
    const currentTurn = state === "stale-after-turn"
      ? {
          state: "unknown",
          reason,
          ...markerMetadata
        }
      : {
          state: readString(marker.currentTurn.state) ?? "idle",
          ...marker.currentTurn,
          reason,
          ...markerMetadata
        };

    return {
      currentTurn,
      status: compactRecord({
        state,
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
    ...createRuntimeEmptyPanels(reason, missingMetadata, "idle"),
    status: {
      state: "missing",
      reason,
      ...missingMetadata
    }
  };
}

function createStaleSnapshotState({
  observedAt,
  snapshotAgeSeconds,
  marker,
  staleByMarker
}: {
  observedAt: string;
  snapshotAgeSeconds: number | undefined;
  marker: RuntimeTurnMarkerState | undefined;
  staleByMarker: boolean;
}): RuntimeState {
  const markerMetadata = {
    freshInstall: false,
    stale: true,
    emptyReasonCode: RUNTIME_SNAPSHOT_STALE_EMPTY_REASON_CODE,
    ...createMarkerStatusMetadata(marker),
    ...(typeof snapshotAgeSeconds === "number" ? { snapshotAgeSeconds } : {})
  };
  const reason = staleByMarker
    ? RUNTIME_SNAPSHOT_STALE_AFTER_TURN_REASON
    : RUNTIME_SNAPSHOT_STALE_BY_AGE_REASON;
  const currentLiveTurn = {
    ...(staleByMarker && marker
      ? marker.currentTurn
      : {
          state: "unknown"
        }),
    reason,
    ...markerMetadata
  };
  return {
    currentTurn: currentLiveTurn,
    status: compactRecord({
      state: "stale-after-turn",
      observedAt,
      ageSeconds: snapshotAgeSeconds,
      reason,
      ...markerMetadata
    })
  };
}

function createInvalidSnapshotState({
  reason
}: {
  reason: string;
}): RuntimeState {
  return {
    ...createRuntimeEmptyPanels(reason, {
      emptyReasonCode: "runtime-snapshot-invalid"
    }),
    status: {
      state: "invalid",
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
    const nestedTurn = readRecord(parsed?.currentTurn);
    const observedAt = readString(parsed?.observedAt);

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

    const ageSeconds = readObservedAgeSeconds(observedAt, generatedAt);
    const recent = ageSeconds !== undefined && ageSeconds <= RECENT_RUNTIME_TURN_MARKER_SECONDS;
    const marker: RuntimeTurnMarkerState = {
      state: recent ? "recent" : "stale",
      observedAt,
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
    ...(latestMessage ? { latestMessage } : {})
  });
}

export function summarizeRuntimeCurrentTurn(currentTurn: Record<string, unknown>): Record<string, unknown> {
  return compactRecord({
    state: readSanitizedString(currentTurn.state) ?? "unknown",
    command: readSanitizedString(currentTurn.command),
    targetApp: readSanitizedString(currentTurn.targetApp),
    risk: readString(currentTurn.risk),
    approvalRequired: readBoolean(currentTurn.approvalRequired),
    approvalState: readString(currentTurn.approvalState),
    stopState: readString(currentTurn.stopState),
    latestMessage: readSanitizedString(currentTurn.latestMessage)
  });
}

function createRuntimeEmptyPanels(
  reason: string,
  metadata: Record<string, unknown> = {},
  currentTurnState = "unknown"
): Pick<RuntimeState, "currentTurn"> {
  return {
    currentTurn: {
      state: currentTurnState,
      reason,
      ...metadata
    }
  };
}

function createMarkerStatusMetadata(marker: RuntimeTurnMarkerState | undefined): Record<string, unknown> {
  if (!marker) {
    return {};
  }

  return {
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

function compactRecord<T extends Record<string, unknown>>(record: T): Record<string, unknown> {
  const compacted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) {
      compacted[key] = value;
    }
  }
  return compacted;
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function createDefaultRuntimeStateIo(): RuntimeStateIo {
  return {
    exists: (targetPath) => existsSync(targetPath),
    readFile: (targetPath) => readFileSync(targetPath, "utf8")
  };
}
