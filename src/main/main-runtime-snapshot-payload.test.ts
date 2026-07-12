import { describe, expect, it } from "vitest";

import { createRuntimeSnapshotCurrentTurnFromTaskEvent } from "./main-runtime-snapshot-payload";
import type { TaskControlSnapshot } from "../shared/task-control";

describe("main runtime snapshot payload helpers", () => {
  it("adapts task events to runtime current-turn payloads", () => {
    expect(createRuntimeSnapshotCurrentTurnFromTaskEvent({
      status: "approval_required",
      message: "Approval required.",
      command: "organize Downloads",
      route: "finder",
      routeReason: "Finder current-folder organization needs confirmation.",
      policyKind: "route-policy",
      routeOutcome: {
        kind: "needs_confirmation",
        title: "Route needs confirmation",
        value: "needs_confirmation",
        detail: "Finder current-folder organization needs confirmation.",
        tone: "warning",
        source: "task-event",
        routeLabel: "finder",
        state: "needs_confirmation",
        policyKind: "route-policy"
      },
      stopTurnBehavior: {
        beforeStatus: "approval_required",
        afterStatus: "cancelled",
        afterMessage: "Task stopped."
      },
      replayReset: true
    })).toEqual({
      state: "approval_required",
      message: "Approval required.",
      command: "organize Downloads",
      route: "finder",
      routeReason: "Finder current-folder organization needs confirmation.",
      policyKind: "route-policy",
      routeOutcome: {
        kind: "needs_confirmation",
        title: "Route needs confirmation",
        value: "needs_confirmation",
        detail: "Finder current-folder organization needs confirmation.",
        tone: "warning",
        source: "task-event",
        routeLabel: "finder",
        state: "needs_confirmation",
        policyKind: "route-policy"
      },
      stopTurnBehavior: {
        beforeStatus: "approval_required",
        afterStatus: "cancelled",
        afterMessage: "Task stopped."
      }
    });
  });

  it("omits optional fields that are not present in the task event", () => {
    expect(createRuntimeSnapshotCurrentTurnFromTaskEvent({
      status: "completed",
      replayReset: true
    })).toEqual({
      state: "completed"
    });
  });

  it("carries a defensive Task Control snapshot into the runtime boundary", () => {
    const taskControl = createTaskControlSnapshot();
    const payload = createRuntimeSnapshotCurrentTurnFromTaskEvent({
      status: "approval_required",
      taskControl
    });

    expect(payload.taskControl).toEqual(taskControl);
    expect(payload.taskControl).not.toBe(taskControl);
    payload.taskControl!.plan.target = "mutated";
    expect(taskControl.plan.target).toBe("Folder /Users/tester/Private token=secret");
  });

  it("carries a defensive Finder execution report into the runtime boundary", () => {
    const finderExecutionReport = {
      schemaVersion: 1 as const,
      outcome: "failed" as const,
      counts: { planned: 1, completed: 0, failed: 1, skipped: 0, notRun: 0 },
      completedItems: [],
      failedItems: [{
        operationId: "finder-op-0001",
        kind: "move_file" as const,
        sourceRelativePath: "photo.png",
        destinationRelativePath: "Images/photo.png",
        failureCode: "collision" as const
      }],
      omittedItems: { completed: 0, failed: 0 }
    };
    const payload = createRuntimeSnapshotCurrentTurnFromTaskEvent({
      status: "failed",
      finderExecutionReport
    });
    finderExecutionReport.failedItems[0].destinationRelativePath = "mutated";
    expect(payload.finderExecutionReport?.failedItems[0].destinationRelativePath)
      .toBe("Images/photo.png");
  });
});

function createTaskControlSnapshot(): TaskControlSnapshot {
  return {
    schemaVersion: 1,
    executionId: "execution-runtime-summary",
    phase: "approval",
    status: "approval_required",
    message: "Review the bounded Finder plan.",
    plan: {
      planId: "plan-runtime-summary",
      route: "finder",
      appName: "Finder",
      target: "Folder /Users/tester/Private token=secret",
      risk: {
        level: "medium",
        reason: "This operation moves files.",
        requiresApproval: true
      },
      approvalRequired: true,
      expectedVerification: "Confirm /tmp/private/output.txt token=secret",
      mutating: true
    },
    sideEffectState: "none",
    replayAvailable: false,
    recoveryActions: [],
    approval: {
      gate: "action-plan",
      planId: "plan-runtime-summary"
    }
  };
}
