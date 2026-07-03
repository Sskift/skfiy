import { describe, expect, it } from "vitest";
import { createRuntimeState } from "./runtime-state";
import {
  createRuntimeSnapshotStatePath,
  createRuntimeTurnMarkerStatePath,
  RUNTIME_SNAPSHOT_SCHEMA_VERSION,
  RUNTIME_TURN_MARKER_SCHEMA_VERSION
} from "./runtime-snapshot";

const HOME_DIR = "/Users/tester";

function createIo(files: Record<string, string>) {
  return {
    exists: (targetPath: string) => Object.hasOwn(files, targetPath),
    readFile: (targetPath: string) => files[targetPath],
    stat: () => ({ mtimeMs: 0 })
  };
}

function createSummary(files: Record<string, string>, generatedAt = "2026-06-20T00:00:00.000Z") {
  return createRuntimeState({
    homeDir: HOME_DIR,
    generatedAt,
    io: createIo(files)
  });
}

describe("runtime state summary", () => {
  it("marks a missing snapshot with no marker as fresh install state", () => {
    const summary = createSummary({});

    expect(summary.status).toMatchObject({
      state: "missing",
      emptyReasonCode: "runtime-snapshot-missing",
      freshInstall: true
    });
    expect(summary.currentTurn).toMatchObject({
      state: "idle",
      emptyReasonCode: "runtime-snapshot-missing",
      freshInstall: true
    });
  });

  it("uses a recent turn marker when the runtime snapshot is missing", () => {
    const markerPath = createRuntimeTurnMarkerStatePath(HOME_DIR);
    const summary = createSummary(
      {
        [markerPath]: JSON.stringify({
          schemaVersion: RUNTIME_TURN_MARKER_SCHEMA_VERSION,
          observedAt: "2026-06-20T00:04:30.000Z",
          currentTurn: {
            state: "executing",
            command: "open Chrome with token=marker-secret",
            source: "runtime-turn-marker"
          }
        })
      },
      "2026-06-20T00:05:00.000Z"
    );

    expect(summary.status).toMatchObject({
      state: "missing-after-turn",
      emptyReasonCode: "runtime-snapshot-missing-after-turn",
      markerPath,
      markerAgeSeconds: 30
    });
    expect(summary.currentTurn).toMatchObject({
      state: "executing",
      command: "open Chrome with redacted=[redacted]",
      source: "runtime-turn-marker"
    });
    expect(JSON.stringify(summary)).not.toContain("marker-secret");
  });

  it("uses a newer marker instead of stale snapshot turn state", () => {
    const runtimePath = createRuntimeSnapshotStatePath(HOME_DIR);
    const markerPath = createRuntimeTurnMarkerStatePath(HOME_DIR);
    const summary = createSummary(
      {
        [runtimePath]: JSON.stringify({
          schemaVersion: RUNTIME_SNAPSHOT_SCHEMA_VERSION,
          observedAt: "2026-06-20T00:00:00.000Z",
          currentTurn: {
            state: "failed",
            command: "old smoke failure",
            latestMessage: "Previous smoke failed.",
            source: "runtime-snapshot"
          },
          replay: {
            state: "available",
            outcome: "failed",
            source: "runtime-snapshot"
          }
        }),
        [markerPath]: JSON.stringify({
          schemaVersion: RUNTIME_TURN_MARKER_SCHEMA_VERSION,
          observedAt: "2026-06-20T00:04:30.000Z",
          currentTurn: {
            state: "approval_required",
            command: "newer marker command",
            source: "runtime-turn-marker"
          }
        })
      },
      "2026-06-20T00:05:00.000Z"
    );

    expect(summary.status).toMatchObject({
      state: "stale-after-turn",
      stale: true,
      markerPath,
      markerAgeSeconds: 30,
      snapshotAgeSeconds: 300
    });
    expect(summary.currentTurn).toMatchObject({
      state: "approval_required",
      command: "newer marker command",
      source: "runtime-turn-marker",
      emptyReasonCode: "runtime-snapshot-stale-after-turn"
    });
    expect(JSON.stringify(summary)).not.toContain("Previous smoke failed.");
  });

  it("does not expose stale failed snapshots as current live turns", () => {
    const runtimePath = createRuntimeSnapshotStatePath(HOME_DIR);
    const summary = createSummary(
      {
        [runtimePath]: JSON.stringify({
          schemaVersion: RUNTIME_SNAPSHOT_SCHEMA_VERSION,
          observedAt: "2026-06-20T00:00:00.000Z",
          currentTurn: {
            state: "failed",
            command: "old dashboard smoke turn",
            latestMessage: "Previous smoke failed.",
            source: "runtime-snapshot"
          },
          replay: {
            state: "available",
            outcome: "failed",
            source: "runtime-snapshot"
          }
        })
      },
      "2026-06-20T00:10:00.000Z"
    );

    expect(summary.status).toMatchObject({
      state: "stale-after-turn",
      emptyReasonCode: "runtime-snapshot-stale-after-turn"
    });
    expect(summary.currentTurn).toMatchObject({
      state: "unknown",
      source: "runtime-snapshot",
      stale: true
    });
    expect(JSON.stringify(summary)).not.toContain("old dashboard smoke turn");
  });

  it("does not project older replay detail tails from older snapshot formats", () => {
    const runtimePath = createRuntimeSnapshotStatePath(HOME_DIR);
    const summary = createSummary(
      {
        [runtimePath]: JSON.stringify({
          schemaVersion: RUNTIME_SNAPSHOT_SCHEMA_VERSION,
          observedAt: "2026-06-20T00:00:00.000Z",
          currentTurn: {
            state: "completed",
            source: "runtime-snapshot"
          },
          replay: {
            state: "available",
            outcome: "completed",
            actionCount: 1,
            timelineCount: 1,
            latestToolCall: {
              status: "completed"
            },
            actions: [
              {
                type: "tool_result",
                command: "open page with token=old-secret"
              }
            ],
            timelineTail: [
              {
                status: "completed",
                command: "open page with token=old-secret"
              }
            ],
            source: "runtime-snapshot"
          }
        })
      },
      "2026-06-20T00:00:30.000Z"
    );

    expect(summary.replay).toMatchObject({
      state: "available",
      outcome: "completed",
      actionCount: 1,
      timelineCount: 1,
      source: "runtime-snapshot"
    });
    expect(JSON.stringify(summary)).not.toContain("old-secret");
  });

  it("reports damaged snapshots as read-only invalid state", () => {
    const runtimePath = createRuntimeSnapshotStatePath(HOME_DIR);
    const files = {
      [runtimePath]: "{ damaged runtime snapshot"
    };
    const summary = createSummary(files);

    expect(files[runtimePath]).toBe("{ damaged runtime snapshot");
    expect(summary.status).toMatchObject({
      state: "invalid",
      path: runtimePath,
      emptyReasonCode: "runtime-snapshot-invalid",
      mutatesOnRead: false
    });
    expect(summary.currentTurn).toMatchObject({
      state: "unknown",
      source: "runtime-snapshot",
      emptyReasonCode: "runtime-snapshot-invalid"
    });
  });
});
