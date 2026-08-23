import { describe, expect, it } from "vitest";

import { createPendingApproval } from "../main-pending-approval";
import {
  createFinalizedFinderStopDecision,
  createStopTaskEventDecision,
  shouldDeferFinderStopFinalization,
  STOP_TASK_MESSAGE
} from "./main-stop-task";
import { CHROME_BUNDLE_ID, FINDER_BUNDLE_ID } from "../task-routing";

describe("main stop task helper", () => {
  it("prefers pending approval routes for stopped task replay decisions", () => {
    const activeRoute = {
      kind: "chrome",
      bundleId: CHROME_BUNDLE_ID
    } as const;
    const pendingRoute = {
      kind: "finder",
      bundleId: FINDER_BUNDLE_ID
    } as const;
    const pendingApproval = createPendingApproval({
      command: "organize Downloads",
      mode: "active",
      identity: {
        turnId: "turn-stop-pending",
        toolCallId: "tool-stop-pending"
      },
      route: pendingRoute,
      gate: "action-plan",
      planId: "test-plan-stop-pending",
      actionApproved: false,
      finderPlanApproved: false
    });

    expect(createStopTaskEventDecision({
      activeRoute,
      pendingApproval
    })).toMatchObject({
      cancellationReason: STOP_TASK_MESSAGE,
      delivery: "turn-replay",
      route: pendingRoute,
      event: {
        status: "cancelled",
        message: "Task stopped.",
        route: "finder",
        routeReason: "Task stopped.",
        routeOutcome: {
          kind: "stopped",
          value: "stopped",
          routeLabel: "finder",
          source: "task-event"
        },
        stopTurnBehavior: {
          afterStatus: "cancelled",
          afterMessage: "Task stopped."
        }
      }
    });
  });

  it("uses the active route for stopped task replay decisions when approval is not pending", () => {
    const activeRoute = {
      kind: "chrome",
      bundleId: CHROME_BUNDLE_ID
    } as const;

    expect(createStopTaskEventDecision({
      activeRoute,
      pendingApproval: null
    })).toMatchObject({
      cancellationReason: STOP_TASK_MESSAGE,
      delivery: "turn-replay",
      route: activeRoute,
      event: {
        status: "cancelled",
        message: "Task stopped.",
        route: "chrome",
        routeOutcome: {
          kind: "stopped",
          value: "stopped",
          routeLabel: "chrome",
          source: "task-event"
        }
      }
    });
  });

  it("keeps no-route stop events transient without inventing route metadata", () => {
    expect(createStopTaskEventDecision({
      activeRoute: null,
      pendingApproval: null
    })).toEqual({
      cancellationReason: STOP_TASK_MESSAGE,
      delivery: "transient",
      route: null,
      event: {
        status: "cancelled",
        message: "Task stopped.",
        stopTurnBehavior: {
          afterStatus: "cancelled",
          afterMessage: "Task stopped."
        }
      }
    });
  });

  it("defers an executing Finder stop until exact file results are finalized", () => {
    const activeRoute = { kind: "finder", bundleId: FINDER_BUNDLE_ID } as const;

    expect(shouldDeferFinderStopFinalization({
      activeRoute,
      hasActiveTaskController: true,
      taskControl: {
        phase: "executing",
        sideEffectState: "possible"
      }
    })).toBe(true);
    expect(shouldDeferFinderStopFinalization({
      activeRoute,
      hasActiveTaskController: true,
      taskControl: {
        phase: "approval",
        sideEffectState: "none"
      }
    })).toBe(false);
  });

  it("creates one detailed cancelled terminal result from the finalized Finder ledger", () => {
    const report = {
      schemaVersion: 1 as const,
      outcome: "partial" as const,
      counts: { planned: 3, completed: 1, failed: 1, skipped: 0, notRun: 1 },
      completedItems: [{
        operationId: "finder-op-0001",
        kind: "create_folder" as const,
        destinationRelativePath: "Images"
      }],
      failedItems: [{
        operationId: "finder-op-0002",
        kind: "move_file" as const,
        sourceRelativePath: "photo.png",
        destinationRelativePath: "Images/photo.png",
        failureCode: "cancelled" as const
      }],
      omittedItems: { completed: 0, failed: 0 }
    };

    const decision = createFinalizedFinderStopDecision({
      report,
      route: { kind: "finder", bundleId: FINDER_BUNDLE_ID }
    });

    expect(decision).toMatchObject({
      sideEffectState: "occurred",
      event: {
        status: "cancelled",
        route: "finder",
        finderExecutionReport: report
      },
      toolResult: {
        status: "cancelled",
        finderExecutionReport: report
      }
    });
    expect(decision.event.message).toContain(
      "1 completed, 1 failed, 0 skipped, 1 not run"
    );
  });
});
