import { describe, expect, it } from "vitest";

import {
  createTaskEvent,
  readTurnReplayTaskEvent,
  withRouteTaskEventMetadata
} from "./task-event-view";

describe("task event route metadata", () => {
  it("projects raw lifecycle events into waiting, verifying, and terminal failed phases", () => {
    expect(createTaskEvent({
      type: "started",
      command: "pwd",
      risk: {
        level: "low",
        reason: "Read-only terminal command.",
        requiresApproval: false
      }
    }, "active")).toMatchObject({
      status: "waiting",
      replayReset: true
    });

    expect(createTaskEvent({
      type: "action_verified",
      actionType: "press_key",
      status: "passed",
      message: "press_key helper result accepted."
    }, "active")).toMatchObject({
      status: "verifying",
      message: "Verified press_key: press_key helper result accepted."
    });

    expect(createTaskEvent({
      type: "action_verified",
      actionType: "command_completion",
      status: "needs_user_confirmation",
      reason: "Completion marker was not observed."
    }, "active")).toMatchObject({
      status: "needs_confirmation",
      message: "Verification needs confirmation for command_completion: Completion marker was not observed."
    });

    expect(createTaskEvent({
      type: "screenshot_after",
      path: "/tmp/after.png",
      observation: {
        bundleId: "com.mitchellh.ghostty",
        isRunning: true,
        isActive: true,
        screenshotPath: "/tmp/after.png"
      }
    }, "active")).toMatchObject({
      status: "verifying",
      replayRecord: {
        stage: "after",
        bundleId: "com.mitchellh.ghostty"
      }
    });

    expect(createTaskEvent({
      type: "verification_failed",
      stage: "after",
      reason: "Expected completion marker was not observed."
    }, "active")).toEqual({
      status: "failed",
      message: "Verification failed (after): Expected completion marker was not observed."
    });
  });

  it("projects blocked approval risks into blocked terminal events", () => {
    expect(createTaskEvent({
      type: "approval_required",
      command: "unsupported instruction",
      risk: {
        level: "blocked",
        reason: "Terminal input is not an executable supported command.",
        requiresApproval: true
      }
    }, "active")).toEqual({
      status: "blocked",
      message: "Terminal input is not an executable supported command.",
      command: "unsupported instruction"
    });
  });

  it("preserves a bounded Finder execution report on terminal task events", () => {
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

    expect(createTaskEvent({
      type: "verification_failed",
      stage: "file_operation",
      reason: "Destination already exists.",
      finderExecutionReport
    }, "active")).toMatchObject({
      status: "failed",
      finderExecutionReport
    });
  });

  it("adds route-policy metadata for confirmation-gated routes", () => {
    expect(withRouteTaskEventMetadata({
      status: "needs_confirmation",
      message: "Route policy requires confirmation before continuing with Ghostty.",
      command: "run pwd"
    }, {
      kind: "needs_confirmation",
      reason: "Route policy requires confirmation before continuing with Ghostty.",
      targetRoute: {
        kind: "ghostty",
        bundleId: "com.mitchellh.ghostty"
      }
    })).toMatchObject({
      route: "ghostty",
      routeReason: "Route policy requires confirmation before continuing with Ghostty.",
      policyKind: "route-policy",
      routeOutcome: {
        kind: "needs_confirmation",
        value: "needs_confirmation",
        routeLabel: "ghostty",
        source: "task-event",
        policyKind: "route-policy"
      }
    });
  });

  it("preserves clarification status and route reason in replay task events", () => {
    const event = withRouteTaskEventMetadata({
      status: "needs_clarification",
      message: "No supported desktop control route matched this request. 请明确目标应用和动作。"
    }, {
      kind: "needs_clarification",
      reason: "No supported desktop control route matched this request."
    });

    expect(event).toMatchObject({
      status: "needs_clarification",
      routeReason: "No supported desktop control route matched this request."
    });
    expect(readTurnReplayTaskEvent(event)).toMatchObject({
      status: "needs_clarification",
      routeReason: "No supported desktop control route matched this request.",
      routeOutcome: {
        kind: "needs_clarification",
        value: "needs_clarification",
        source: "task-event"
      }
    });
  });

  it("preserves explicit app-policy denial metadata in replay task events without leaking tokens", () => {
    const event = withRouteTaskEventMetadata({
      status: "blocked",
      message: "Ghostty is blocked by policy with token=event-secret.",
      command: "run pwd"
    }, {
      kind: "ghostty",
      bundleId: "com.mitchellh.ghostty"
    }, {
      routeReason: "Ghostty is denied by configured app policy with token=event-secret.",
      denialKind: "app_policy",
      policyKind: "app-policy"
    });

    expect(event).toMatchObject({
      route: "ghostty",
      routeReason: "Ghostty is denied by configured app policy with token=event-secret.",
      denialKind: "app_policy",
      policyKind: "app-policy"
    });
    expect(readTurnReplayTaskEvent(event)).toMatchObject({
      status: "blocked",
      route: "ghostty",
      routeReason: "Ghostty is denied by configured app policy with token=event-secret.",
      denialKind: "app_policy",
      policyKind: "app-policy",
      routeOutcome: {
        kind: "app_policy_denied",
        detail: "Ghostty is denied by configured app policy with token=[redacted]",
        routeLabel: "ghostty",
        source: "task-event",
        denialKind: "app_policy",
        policyKind: "app-policy"
      }
    });
  });

  it("preserves stop-turn behavior in replay task events", () => {
    expect(readTurnReplayTaskEvent({
      status: "cancelled",
      message: "Task stopped.",
      stopTurnBehavior: {
        afterStatus: "cancelled",
        afterMessage: "Task stopped."
      }
    })).toMatchObject({
      status: "cancelled",
      message: "Task stopped.",
      stopTurnBehavior: {
        afterStatus: "cancelled",
        afterMessage: "Task stopped."
      }
    });
  });
});
