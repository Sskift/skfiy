import path from "node:path";
import { mkdir, rename, writeFile } from "node:fs/promises";
import type { TurnReplay } from "./computer-use/turn-replay-store.js";
import type { TurnTranscriptAction } from "./computer-use/turn-transcript.js";

export const RUNTIME_SNAPSHOT_SCHEMA_VERSION = 1;
export const RUNTIME_TURN_MARKER_SCHEMA_VERSION = 1;
const MAX_RUNTIME_SNAPSHOT_TEXT_LENGTH = 500;

export interface RuntimeSnapshotIo {
  mkdir: (targetPath: string) => Promise<void>;
  writeFile: (targetPath: string, content: string) => Promise<void>;
  rename?: (oldPath: string, newPath: string) => Promise<void>;
}

export interface RuntimeSnapshotReadIo {
  exists: (targetPath: string) => boolean;
  readFile: (targetPath: string) => string;
}

export interface RuntimeSnapshotInput {
  replay: TurnReplay | null;
  currentTurn?: RuntimeSnapshotCurrentTurnInput;
  observedAt?: string;
}

export interface RuntimeSnapshotWriteInput extends RuntimeSnapshotInput {
  homeDir: string;
  io?: RuntimeSnapshotIo;
}

export interface RuntimeTurnMarkerInput {
  currentTurn: RuntimeSnapshotCurrentTurnInput;
  observedAt?: string;
}

export interface RuntimeTurnMarkerWriteInput extends RuntimeTurnMarkerInput {
  homeDir: string;
  io?: RuntimeSnapshotIo;
}

export interface RuntimeSnapshotReadInput {
  homeDir?: string;
  io: RuntimeSnapshotReadIo;
}

export interface RuntimeSnapshot {
  schemaVersion: typeof RUNTIME_SNAPSHOT_SCHEMA_VERSION;
  observedAt: string;
  currentTurn: Record<string, unknown>;
  replay: Record<string, unknown>;
}

export interface RuntimeTurnMarker {
  schemaVersion: typeof RUNTIME_TURN_MARKER_SCHEMA_VERSION;
  observedAt: string;
  currentTurn: Record<string, unknown>;
}

export interface RuntimeSnapshotCurrentTurnInput {
  state?: string;
  status?: string;
  message?: string;
  command?: string;
}

export function createRuntimeSnapshotStatePath(homeDir: string): string {
  return path.join(
    homeDir,
    "Library",
    "Application Support",
    "skfiy",
    "runtime-snapshot.json"
  );
}

export function createRuntimeTurnMarkerStatePath(homeDir: string): string {
  return path.join(
    homeDir,
    "Library",
    "Application Support",
    "skfiy",
    "runtime-turn-marker.json"
  );
}

export function createRuntimeSnapshotFromReplay({
  replay,
  currentTurn,
  observedAt = new Date().toISOString()
}: RuntimeSnapshotInput): RuntimeSnapshot {
  if (!replay) {
    return {
      schemaVersion: RUNTIME_SNAPSHOT_SCHEMA_VERSION,
      observedAt,
      currentTurn: createRuntimeCurrentTurnPanel(currentTurn),
      replay: {
        state: "empty",
        source: "runtime-snapshot"
      }
    };
  }

  const latestTimelineEvent = replay.timeline.at(-1);
  const latestApp = replay.transcript.apps[0];
  const verificationCount = replay.transcript.actions
    .filter((action) => action.type === "verify")
    .length;
  const state = latestTimelineEvent?.status ?? readTurnStateFromOutcome(replay.transcript.outcome);
  const latestMessage = latestTimelineEvent?.message
    ? sanitizeRuntimeSnapshotText(latestTimelineEvent.message)
    : undefined;
  const approvalState = readApprovalState(replay.transcript, state);

  const snapshotCurrentTurn = mergeRuntimeCurrentTurnPanel(
    {
      state,
      ...(replay.transcript.command ? { command: sanitizeRuntimeSnapshotText(replay.transcript.command) } : {}),
      ...(latestApp?.name ? { targetApp: latestApp.name } : {}),
      ...(latestApp?.bundleId ? { targetBundleId: latestApp.bundleId } : {}),
      ...(replay.transcript.risk?.level ? { risk: replay.transcript.risk.level } : {}),
      ...(replay.transcript.planner?.providerLabel
        ? { plannerProvider: replay.transcript.planner.providerLabel }
        : {}),
      approvalRequired: replay.transcript.approvalRequired || state === "approval_required",
      approvalState,
      stopState: isActiveTurnState(state) ? "available" : "inactive",
      ...(latestMessage ? { latestMessage } : {}),
      ...(latestTimelineEvent?.turnId ? { turnId: latestTimelineEvent.turnId } : {}),
      ...(latestTimelineEvent?.toolCallId ? { toolCallId: latestTimelineEvent.toolCallId } : {}),
      ...(latestTimelineEvent?.route ? { route: latestTimelineEvent.route } : {}),
      ...(latestTimelineEvent?.status ? { latestToolStatus: latestTimelineEvent.status } : {}),
      source: "runtime-snapshot"
    },
    currentTurn
  );

  return {
    schemaVersion: RUNTIME_SNAPSHOT_SCHEMA_VERSION,
    observedAt,
    currentTurn: snapshotCurrentTurn,
    replay: {
      state: "available",
      outcome: replay.transcript.outcome,
      screenshotCount: replay.transcript.screenshots.length,
      actionCount: replay.transcript.actions.length,
      verificationCount,
      timelineCount: replay.timeline.length,
      ...(latestMessage ? { latestMessage } : {}),
      source: "runtime-snapshot"
    }
  };
}

export function createRuntimeTurnMarker({
  currentTurn,
  observedAt = new Date().toISOString()
}: RuntimeTurnMarkerInput): RuntimeTurnMarker {
  return {
    schemaVersion: RUNTIME_TURN_MARKER_SCHEMA_VERSION,
    observedAt,
    currentTurn: {
      ...createRuntimeCurrentTurnPanel(currentTurn),
      source: "runtime-turn-marker"
    }
  };
}

export async function writeRuntimeSnapshot({
  homeDir,
  replay,
  currentTurn,
  observedAt,
  io = createDefaultRuntimeSnapshotIo()
}: RuntimeSnapshotWriteInput): Promise<RuntimeSnapshot> {
  const snapshot = createRuntimeSnapshotFromReplay({
    replay,
    currentTurn,
    observedAt
  });
  const snapshotPath = createRuntimeSnapshotStatePath(homeDir);
  const snapshotText = `${JSON.stringify(snapshot, null, 2)}\n`;

  await io.mkdir(path.dirname(snapshotPath));
  if (io.rename) {
    const tempPath = `${snapshotPath}.tmp-${process.pid}-${Date.now()}`;
    await io.writeFile(tempPath, snapshotText);
    await io.rename(tempPath, snapshotPath);
  } else {
    await io.writeFile(snapshotPath, snapshotText);
  }

  return snapshot;
}

export async function writeRuntimeTurnMarker({
  homeDir,
  currentTurn,
  observedAt,
  io = createDefaultRuntimeSnapshotIo()
}: RuntimeTurnMarkerWriteInput): Promise<RuntimeTurnMarker> {
  const marker = createRuntimeTurnMarker({
    currentTurn,
    observedAt
  });
  const markerPath = createRuntimeTurnMarkerStatePath(homeDir);
  const markerText = `${JSON.stringify(marker, null, 2)}\n`;

  await io.mkdir(path.dirname(markerPath));
  if (io.rename) {
    const tempPath = `${markerPath}.tmp-${process.pid}-${Date.now()}`;
    await io.writeFile(tempPath, markerText);
    await io.rename(tempPath, markerPath);
  } else {
    await io.writeFile(markerPath, markerText);
  }

  return marker;
}

export function readRuntimeSnapshotPanels({
  homeDir,
  io
}: RuntimeSnapshotReadInput): {
  currentTurn: Record<string, unknown>;
  replay: Record<string, unknown>;
} {
  if (!homeDir) {
    return createMissingRuntimePanels("Home directory is required to locate the runtime snapshot.");
  }

  const snapshotPath = createRuntimeSnapshotStatePath(homeDir);
  if (!io.exists(snapshotPath)) {
    return createMissingRuntimePanels("Runtime snapshot has not been recorded yet.", snapshotPath);
  }

  try {
    const parsed = JSON.parse(io.readFile(snapshotPath)) as unknown;
    const snapshot = readRecord(parsed);
    const currentTurn = readRecord(snapshot?.currentTurn);
    const replay = readRecord(snapshot?.replay);

    if (snapshot?.schemaVersion !== RUNTIME_SNAPSHOT_SCHEMA_VERSION || !currentTurn || !replay) {
      return createMissingRuntimePanels("Runtime snapshot is not a valid skfiy snapshot.", snapshotPath);
    }

    return {
      currentTurn: { ...currentTurn },
      replay: { ...replay }
    };
  } catch (error) {
    return createMissingRuntimePanels(
      error instanceof Error ? error.message : String(error),
      snapshotPath
    );
  }
}

function createMissingRuntimePanels(
  reason: string,
  pathValue?: string
): {
  currentTurn: Record<string, unknown>;
  replay: Record<string, unknown>;
} {
  return {
    currentTurn: {
      state: "idle",
      source: "runtime-snapshot",
      reason,
      ...(pathValue ? { path: pathValue } : {})
    },
    replay: {
      state: "empty",
      source: "runtime-snapshot",
      reason,
      ...(pathValue ? { path: pathValue } : {})
    }
  };
}

function readTurnStateFromOutcome(outcome: string): string {
  switch (outcome) {
    case "approval_required":
      return "approval_required";
    case "verification_failed":
      return "needs_confirmation";
    case "failed":
      return "failed";
    case "completed":
      return "completed";
    case "denied":
      return "denied";
    case "blocked":
      return "blocked";
    case "cancelled":
      return "cancelled";
    default:
      return "executing";
  }
}

function isActiveTurnState(state: string): boolean {
  return state === "planned"
    || state === "observing"
    || state === "executing"
    || state === "running"
    || state === "approval_required";
}

function createRuntimeCurrentTurnPanel(
  currentTurn?: RuntimeSnapshotCurrentTurnInput
): Record<string, unknown> {
  const state = readRuntimeCurrentTurnState(currentTurn) ?? "idle";
  const message = readRuntimeCurrentTurnMessage(currentTurn);
  const command = readRuntimeCurrentTurnCommand(currentTurn);

  return {
    state,
    ...(command ? { command } : {}),
    approvalRequired: state === "approval_required",
    approvalState: state === "approval_required" ? "required" : "not-required",
    stopState: isActiveTurnState(state) ? "available" : "inactive",
    ...(message ? { latestMessage: message } : {}),
    source: "runtime-snapshot",
    ...(currentTurn ? { updateSource: "live-task-event" } : {})
  };
}

function mergeRuntimeCurrentTurnPanel(
  base: Record<string, unknown>,
  currentTurn?: RuntimeSnapshotCurrentTurnInput
): Record<string, unknown> {
  if (!currentTurn) {
    return base;
  }

  const state = readRuntimeCurrentTurnState(currentTurn);
  const message = readRuntimeCurrentTurnMessage(currentTurn);
  const command = readRuntimeCurrentTurnCommand(currentTurn);
  const nextState = state ?? String(base.state ?? "idle");

  return {
    ...base,
    ...(state ? { state } : {}),
    ...(command ? { command } : {}),
    ...(message ? { latestMessage: message } : {}),
    approvalRequired: base.approvalRequired === true || nextState === "approval_required",
    approvalState: base.approvalRequired === true || nextState === "approval_required"
      ? "required"
      : "not-required",
    stopState: isActiveTurnState(nextState) ? "available" : "inactive",
    updateSource: "live-task-event"
  };
}

function readRuntimeCurrentTurnState(
  currentTurn?: RuntimeSnapshotCurrentTurnInput
): string | undefined {
  const state = currentTurn?.state ?? currentTurn?.status;
  return state ? sanitizeRuntimeSnapshotText(state) : undefined;
}

function readRuntimeCurrentTurnMessage(
  currentTurn?: RuntimeSnapshotCurrentTurnInput
): string | undefined {
  return currentTurn?.message ? sanitizeRuntimeSnapshotText(currentTurn.message) : undefined;
}

function readRuntimeCurrentTurnCommand(
  currentTurn?: RuntimeSnapshotCurrentTurnInput
): string | undefined {
  return currentTurn?.command ? sanitizeRuntimeSnapshotText(currentTurn.command) : undefined;
}

function readApprovalState(transcript: {
  approvalRequired: boolean;
  actions: TurnTranscriptAction[];
}, state: string): string {
  const latestDecision = transcript.actions
    .filter((action) => action.type === "approval_decision")
    .at(-1);

  if (latestDecision?.type === "approval_decision") {
    return latestDecision.decision === "bypassed" ? "bypassed" : latestDecision.decision;
  }

  if (transcript.approvalRequired || state === "approval_required") {
    return "required";
  }

  return "not-required";
}

function sanitizeRuntimeSnapshotText(value: string): string {
  const redacted = value
    .replace(/\b(token|password|secret|api[_-]?key)=([^\s&]+)/gi, "$1=[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/g, "Bearer [redacted]");

  return redacted.length > MAX_RUNTIME_SNAPSHOT_TEXT_LENGTH
    ? `${redacted.slice(0, MAX_RUNTIME_SNAPSHOT_TEXT_LENGTH - 1)}...`
    : redacted;
}

function createDefaultRuntimeSnapshotIo(): RuntimeSnapshotIo {
  return {
    mkdir: async (targetPath) => {
      await mkdir(targetPath, { recursive: true });
    },
    writeFile,
    rename
  };
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}
