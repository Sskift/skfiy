import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  createMainRuntimeSnapshotPersistenceQueue,
  persistMainRuntimeSnapshot,
  type MainRuntimeSnapshotWriter
} from "./main-runtime-snapshot-writer";
import { preserveActiveTaskControlRuntimeEvent } from "./main-runtime-snapshot-payload";
import type { TaskControlSnapshot } from "../shared/task-control";

function createWriterMock(): MainRuntimeSnapshotWriter {
  return {
    writeRuntimeSnapshot: vi.fn(async (input) => input as never),
    writeRuntimeTurnMarker: vi.fn(async (input) => input as never)
  } as unknown as MainRuntimeSnapshotWriter;
}

describe("runtime snapshot main-process wiring", () => {
  it("keeps an active Task Control approval authoritative over an unrelated raw failure", () => {
    const taskControl: TaskControlSnapshot = {
      schemaVersion: 1,
      executionId: "execution-runtime-approval",
      phase: "approval",
      status: "approval_required",
      message: "Review the exact Ghostty plan.",
      plan: {
        planId: "plan-runtime-approval",
        route: "ghostty",
        appName: "Ghostty",
        target: "skfiy-shell",
        risk: {
          level: "medium",
          reason: "The command can change local state.",
          requiresApproval: true
        },
        approvalRequired: true,
        expectedVerification: "Confirm the bounded command result.",
        mutating: true
      },
      approval: {
        gate: "action-plan",
        planId: "plan-runtime-approval"
      },
      sideEffectState: "none",
      replayAvailable: false,
      recoveryActions: []
    };

    expect(preserveActiveTaskControlRuntimeEvent({
      status: "failed",
      message: "Opening permission settings failed."
    }, taskControl)).toEqual({
      status: "approval_required",
      message: "Review the exact Ghostty plan.",
      route: "ghostty",
      taskControl
    });
  });

  it("persists runtime snapshots and turn markers from task events", async () => {
    const writer = createWriterMock();

    await persistMainRuntimeSnapshot({
      homeDir: "/Users/tester",
      replay: null,
      currentTurnEvent: {
        status: "cancelled",
        message: "Task stopped.",
        command: "organize Downloads",
        route: "finder",
        routeReason: "Task stopped by operator.",
        stopTurnBehavior: {
          beforeStatus: "approval_required",
          afterStatus: "cancelled",
          afterMessage: "Task stopped."
        },
        replayReset: true
      },
      writer
    });

    const expectedCurrentTurn = {
      state: "cancelled",
      message: "Task stopped.",
      command: "organize Downloads",
      route: "finder",
      routeReason: "Task stopped by operator.",
      stopTurnBehavior: {
        beforeStatus: "approval_required",
        afterStatus: "cancelled",
        afterMessage: "Task stopped."
      }
    };

    expect(writer.writeRuntimeSnapshot).toHaveBeenCalledWith({
      homeDir: "/Users/tester",
      replay: null,
      currentTurn: expectedCurrentTurn
    });
    expect(writer.writeRuntimeTurnMarker).toHaveBeenCalledWith({
      homeDir: "/Users/tester",
      currentTurn: expectedCurrentTurn
    });
  });

  it("skips the turn marker when only replay changed", async () => {
    const writer = createWriterMock();

    await persistMainRuntimeSnapshot({
      homeDir: "/Users/tester",
      replay: null,
      writer
    });

    expect(writer.writeRuntimeSnapshot).toHaveBeenCalledWith({
      homeDir: "/Users/tester",
      replay: null,
      currentTurn: undefined
    });
    expect(writer.writeRuntimeTurnMarker).not.toHaveBeenCalled();
  });

  it("serializes runtime writes so an older approval cannot overwrite a terminal snapshot", async () => {
    const order: string[] = [];
    let releaseApproval: (() => void) | undefined;
    const queue = createMainRuntimeSnapshotPersistenceQueue({
      persist: vi.fn(async (input) => {
        const state = input.currentTurnEvent?.status ?? "replay";
        order.push(`start:${state}`);
        if (state === "approval_required") {
          await new Promise<void>((resolve) => {
            releaseApproval = resolve;
          });
        }
        order.push(`finish:${state}`);
      })
    });

    queue.enqueue({
      homeDir: "/Users/tester",
      replay: null,
      currentTurnEvent: { status: "approval_required" }
    });
    queue.enqueue({
      homeDir: "/Users/tester",
      replay: null,
      currentTurnEvent: { status: "completed" }
    });
    await vi.waitFor(() => expect(releaseApproval).toBeTypeOf("function"));
    expect(order).toEqual(["start:approval_required"]);
    releaseApproval?.();
    await queue.drain();

    expect(order).toEqual([
      "start:approval_required",
      "finish:approval_required",
      "start:completed",
      "finish:completed"
    ]);
  });

  it("keeps Electron main wired through the runtime snapshot helper", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");

    expect(source).toContain("onReplayChanged");
    expect(source).toContain("preserveActiveTaskControlRuntimeEvent(event, taskControlStore.read())");
    expect(source).toContain("createMainRuntimeSnapshotPersistenceQueue()");
    expect(source).toContain("runtimeSnapshotPersistenceQueue.enqueue({");
    expect(source).not.toContain("writeRuntimeSnapshot({");
    expect(source).not.toContain("writeRuntimeTurnMarker({");
  });
});
