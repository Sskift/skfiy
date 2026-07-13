import { describe, expect, it } from "vitest";

import type { ComputerUsePlanPreview } from "../../shared/task-control";
import { createTaskControlStore } from "./task-control-store";
import {
  advanceComputerUseTaskControl,
  createTaskControlExecutionId,
  createTaskControlStopMessage,
  decorateTaskEventWithTaskControl,
  readComputerUseTaskFailureStage,
  readComputerUseTaskSideEffectState,
  readFinderExecutionPlanPreMutationSideEffectState,
  startComputerUseTaskControl
} from "./main-task-control";
import { withRouteTaskEventMetadata, type TaskEvent } from "./task-event-view";
import { GHOSTTY_BUNDLE_ID } from "../task-routing";

const identity = { turnId: "turn-control-1", toolCallId: "tool-control-1" };
const executionId = "turn-control-1:tool-control-1";
const route = { kind: "ghostty", bundleId: GHOSTTY_BUNDLE_ID } as const;

describe("main Task Control projection", () => {
  it("marks a prepared Finder execution possible before any non-skip mutation starts", () => {
    expect(readFinderExecutionPlanPreMutationSideEffectState({
      schemaVersion: 1,
      targetKind: "absolute_path",
      rootPath: "/tmp/finder",
      collisionPolicy: "skip",
      operations: [{
        operationId: "finder-op-0001",
        type: "move_file",
        from: "/tmp/finder/photo.png",
        requestedTo: "/tmp/finder/Images/photo.png",
        to: "/tmp/finder/Images/photo.png",
        resolution: "skip",
        replaceEligible: true
      }]
    })).toBe("none");
    expect(readFinderExecutionPlanPreMutationSideEffectState({
      schemaVersion: 1,
      targetKind: "absolute_path",
      rootPath: "/tmp/finder",
      collisionPolicy: "rename",
      operations: [{
        operationId: "finder-op-0001",
        type: "move_file",
        from: "/tmp/finder/photo.png",
        requestedTo: "/tmp/finder/Images/photo.png",
        to: "/tmp/finder/Images/photo (1).png",
        resolution: "rename",
        replaceEligible: true
      }]
    })).toBe("possible");
    expect(readFinderExecutionPlanPreMutationSideEffectState({
      schemaVersion: 1,
      targetKind: "absolute_path",
      rootPath: "/tmp/finder",
      collisionPolicy: "cancel",
      operations: [{
        operationId: "finder-op-0001",
        type: "create_folder",
        path: "/tmp/finder/Images"
      }]
    })).toBe("possible");
  });

  it("uses the stable tool identity as the execution id", () => {
    expect(createTaskControlExecutionId(identity)).toBe(executionId);
  });

  it("projects waiting, approval, execution, verification, and completion", () => {
    const store = createTaskControlStore();
    startComputerUseTaskControl({
      store,
      identity,
      plan: createPlan(),
      message: "Plan ready."
    });

    expect(advance(store, { status: "waiting", message: "Waiting." })).toMatchObject({
      phase: "waiting",
      status: "waiting",
      sideEffectState: "none"
    });
    expect(advance(
      store,
      { status: "approval_required", message: "Approval required." },
      undefined,
      { gate: "action-plan", planId: "plan-control-1" }
    )).toMatchObject({
      phase: "approval",
      status: "approval_required"
    });
    expect(advance(store, { status: "executing", message: "Typing." }, "possible")).toMatchObject({
      phase: "executing",
      status: "executing",
      sideEffectState: "possible",
      replayAvailable: true
    });
    expect(advance(store, { status: "verifying", message: "Checking." }, "occurred")).toMatchObject({
      phase: "verifying",
      status: "verifying",
      sideEffectState: "occurred"
    });
    expect(advance(store, routed({ status: "completed", message: "Command completed." }))).toMatchObject({
      phase: "terminal",
      status: "completed",
      outcome: "completed",
      replayAvailable: true,
      recoveryActions: []
    });
  });

  it("maps typed terminal outcomes without conflating confirmation and failure", () => {
    const cases: Array<{
      event: TaskEvent;
      outcome: string;
      recoveryActions: string[];
    }> = [
      {
        event: routed({ status: "blocked", message: "Denied by app policy.", denialKind: "app_policy" }),
        outcome: "app_policy_denied",
        recoveryActions: ["revise_plan", "open_readiness"]
      },
      {
        event: routed({ status: "denied", message: "Task denied.", denialKind: "user" }),
        outcome: "user_denied",
        recoveryActions: ["revise_plan"]
      },
      {
        event: routed({ status: "needs_confirmation", message: "Verification needs confirmation." }),
        outcome: "confirmation_required",
        recoveryActions: ["retry_observation", "retry_verification", "revise_plan"]
      },
      {
        event: routed({ status: "failed", message: "Preflight failed." }),
        outcome: "failed",
        recoveryActions: ["revise_plan", "open_readiness"]
      }
    ];

    for (const [index, item] of cases.entries()) {
      const store = createTaskControlStore();
      const caseIdentity = { turnId: `turn-${index}`, toolCallId: `tool-${index}` };
      startComputerUseTaskControl({
        store,
        identity: caseIdentity,
        plan: createPlan({ planId: `plan-${index}` }),
        message: "Plan ready."
      });
      expect(advanceComputerUseTaskControl({
        store,
        executionId: createTaskControlExecutionId(caseIdentity),
        event: item.event
      })).toMatchObject({
        phase: "terminal",
        outcome: item.outcome,
        recoveryActions: item.recoveryActions
      });
    }
  });

  it("keeps canonical outcome stages authoritative over incompatible caller hints", () => {
    const store = createTaskControlStore();
    startComputerUseTaskControl({ store, identity, plan: createPlan(), message: "Plan ready." });

    const terminal = advanceComputerUseTaskControl({
      store,
      executionId,
      event: routed({
        status: "blocked",
        message: "Denied by app policy.",
        denialKind: "app_policy"
      }),
      failureStage: "verification"
    });

    expect(terminal).toMatchObject({
      outcome: "app_policy_denied",
      failureStage: "preflight",
      recoveryActions: ["revise_plan", "open_readiness"]
    });
  });

  it.each([
    {
      stage: "preflight",
      sideEffectState: "none",
      actions: ["revise_plan", "open_readiness"]
    },
    {
      stage: "observation",
      sideEffectState: "none",
      actions: ["retry_observation", "revise_plan", "open_readiness"]
    },
    {
      stage: "execution",
      sideEffectState: "none",
      actions: ["revise_plan"]
    },
    {
      stage: "execution",
      sideEffectState: "possible",
      actions: ["retry_verification", "revise_plan"]
    },
    {
      stage: "verification",
      sideEffectState: "possible",
      actions: ["retry_observation", "retry_verification", "revise_plan"]
    }
  ] as const)(
    "exposes only $stage recovery capabilities for side effect $sideEffectState",
    ({ stage, sideEffectState, actions }) => {
      const store = createTaskControlStore();
      startComputerUseTaskControl({ store, identity, plan: createPlan(), message: "Plan ready." });
      if (sideEffectState !== "none") {
        advance(store, { status: "executing", message: "Dispatched." }, sideEffectState);
      }

      const terminal = advanceComputerUseTaskControl({
        store,
        executionId,
        event: routed({ status: "failed", message: `${stage} failed.` }),
        failureStage: stage
      });

      expect(terminal).toMatchObject({
        failureStage: stage,
        executionPlanId: "plan-control-1",
        recoveryActions: actions
      });
      expect(terminal.recoveryDescriptors?.map((descriptor) => descriptor.action)).toEqual(actions);
      expect(terminal.recoveryDescriptors).toEqual(
        expect.arrayContaining(actions.map((action) => expect.objectContaining({
          action,
          executionId,
          planId: "plan-control-1",
          route: "ghostty",
          outcome: "failed",
          failureStage: stage
        })))
      );
    }
  );

  it("binds recovery to the exact derived Finder approval plan", () => {
    const store = createTaskControlStore();
    const finderIdentity = { turnId: "turn-finder", toolCallId: "tool-finder" };
    const finderExecutionId = createTaskControlExecutionId(finderIdentity);
    startComputerUseTaskControl({
      store,
      identity: finderIdentity,
      plan: createPlan({ planId: "finder-plan", route: "finder", appName: "Finder" }),
      message: "Finder plan ready."
    });
    advanceComputerUseTaskControl({
      store,
      executionId: finderExecutionId,
      event: routed({ status: "approval_required", message: "Approve exact Finder plan." }),
      approval: {
        gate: "finder-plan",
        planId: "finder-plan:derived-abc",
        finderPlanPreview: {
          rootPath: "/tmp/fixture",
          operationCount: 0,
          destructiveOperationCount: 0,
          createFolders: [],
          moveFiles: []
        }
      }
    });
    advanceComputerUseTaskControl({
      store,
      executionId: finderExecutionId,
      event: routed({ status: "executing", message: "Executing Finder plan." }),
      sideEffectState: "possible"
    });
    const terminal = advanceComputerUseTaskControl({
      store,
      executionId: finderExecutionId,
      event: routed({ status: "failed", message: "Finder verification failed." }),
      failureStage: "verification"
    });

    expect(terminal.executionPlanId).toBe("finder-plan:derived-abc");
    expect(terminal.recoveryDescriptors).toEqual(expect.arrayContaining([
      expect.objectContaining({ planId: "finder-plan:derived-abc", route: "finder" })
    ]));
  });

  it("keeps Stop honest about side effects and decorates renderer events", () => {
    const store = createTaskControlStore();
    const started = startComputerUseTaskControl({
      store,
      identity,
      plan: createPlan(),
      message: "Plan ready."
    });
    expect(createTaskControlStopMessage(started)).toBe(
      "Task stopped. No external mutation was recorded before cancellation."
    );

    const executing = advance(store, { status: "executing", message: "Typing." }, "possible");
    expect(createTaskControlStopMessage(executing)).toBe(
      "Task stopped. Dispatched or completed actions, if any, were not undone."
    );

    const stopped = advance(store, routed({
      status: "cancelled",
      message: createTaskControlStopMessage(executing),
      stopTurnBehavior: {
        afterStatus: "cancelled",
        afterMessage: createTaskControlStopMessage(executing)
      }
    }));
    const decorated = decorateTaskEventWithTaskControl({
      status: "cancelled",
      message: stopped.message
    }, stopped);

    expect(stopped).toMatchObject({
      outcome: "cancelled",
      sideEffectState: "possible",
      recoveryActions: ["revise_plan"]
    });
    expect(decorated.taskControl).toEqual(stopped);
    decorated.taskControl!.plan.target = "mutated";
    expect(store.read()?.plan.target).toBe("skfiy-shell");
  });

  it("tracks possible and observed mutations without inventing side effects for read-only work", () => {
    const mutatingPlan = createPlan();
    const readOnlyPlan = createPlan({ mutating: false });

    expect(readComputerUseTaskSideEffectState({
      type: "typing",
      command: "mkdir fixture"
    }, mutatingPlan)).toBe("possible");
    expect(readComputerUseTaskSideEffectState({
      type: "started",
      command: "mkdir fixture",
      risk: {
        level: "medium",
        reason: "Command can modify local state.",
        requiresApproval: true
      }
    }, mutatingPlan, { actionApproved: false })).toBeUndefined();
    expect(readComputerUseTaskSideEffectState({
      type: "started",
      command: "mkdir fixture",
      risk: {
        level: "medium",
        reason: "Command can modify local state.",
        requiresApproval: true
      }
    }, mutatingPlan, { actionApproved: true })).toBe("possible");
    const chromeFormPlan = createPlan({ route: "chrome" });
    expect(readComputerUseTaskSideEffectState({
      type: "started",
      command: "https://example.test/form",
      risk: {
        level: "medium",
        reason: "Chrome form action.",
        requiresApproval: true
      }
    }, chromeFormPlan, {
      actionApproved: true,
      chromeSubmitApproved: false,
      chromeSubmitConfirmationRequired: true
    })).toBeUndefined();
    expect(readComputerUseTaskSideEffectState({
      type: "submit_confirmation_required",
      command: "https://example.test/form",
      binding: {
        schemaVersion: 1,
        url: "https://example.test/form",
        fieldSelectors: ["#name"],
        submitSelector: "#submit"
      },
      reason: "Confirm submission."
    }, chromeFormPlan)).toBeUndefined();
    expect(readComputerUseTaskSideEffectState({
      type: "started",
      command: "Finder organization plan",
      risk: {
        level: "medium",
        reason: "Finder organization moves files.",
        requiresApproval: true
      }
    }, createPlan({ route: "finder" }), {
      actionApproved: true,
      finderPlanApproved: false,
      finderPlanConfirmationRequired: true
    })).toBeUndefined();
    expect(readComputerUseTaskSideEffectState({
      type: "started",
      command: "Finder organization plan",
      risk: {
        level: "medium",
        reason: "Finder organization moves files.",
        requiresApproval: true
      }
    }, createPlan({ route: "finder" }), {
      actionApproved: true,
      finderPlanApproved: true,
      finderPlanConfirmationRequired: true
    })).toBeUndefined();
    expect(readComputerUseTaskSideEffectState({
      type: "started",
      command: "Finder absolute folder plan",
      risk: {
        level: "medium",
        reason: "Finder organization moves files.",
        requiresApproval: true
      }
    }, createPlan({ route: "finder" }), {
      actionApproved: true,
      finderPlanApproved: false,
      finderPlanConfirmationRequired: false
    })).toBeUndefined();
    expect(readComputerUseTaskSideEffectState({
      type: "submitted",
      key: "enter"
    }, mutatingPlan)).toBe("possible");
    expect(readComputerUseTaskSideEffectState({
      type: "action_verified",
      actionType: "press_key",
      status: "passed"
    }, mutatingPlan)).toBe("occurred");
    expect(readComputerUseTaskSideEffectState({
      type: "completed",
      command: "mkdir fixture",
      summary: "Command completed."
    }, mutatingPlan)).toBe("occurred");
    expect(readComputerUseTaskSideEffectState({
      type: "completed",
      command: "pwd",
      summary: "pwd completed."
    }, readOnlyPlan)).toBe("none");
    expect(readComputerUseTaskSideEffectState({
      type: "completed",
      command: "Finder organization plan",
      summary: "Finder completed.",
      finderExecutionReport: {
        schemaVersion: 1,
        outcome: "completed",
        counts: { planned: 1, completed: 0, failed: 0, skipped: 1, notRun: 0 },
        completedItems: [],
        failedItems: [],
        omittedItems: { completed: 0, failed: 0 }
      }
    }, createPlan({ route: "finder" }))).toBe("none");
    expect(readComputerUseTaskSideEffectState({
      type: "screenshot_after",
      path: "/tmp/private/after.png",
      observation: {
        bundleId: GHOSTTY_BUNDLE_ID,
        isRunning: true,
        isActive: true,
        screenshotPath: "/tmp/private/after.png"
      }
    }, mutatingPlan)).toBeUndefined();
  });

  it("never downgrades a prepared Finder mutation when execution fails before a completion", () => {
    const finderPlan = createPlan({ route: "finder" });
    const failure = {
      type: "verification_failed" as const,
      stage: "file_operation" as const,
      reason: "Finder source changed after approval.",
      finderExecutionReport: {
        schemaVersion: 1 as const,
        outcome: "failed" as const,
        counts: { planned: 1, completed: 0, failed: 1, skipped: 0, notRun: 0 },
        completedItems: [],
        failedItems: [{
          operationId: "finder-op-0001",
          kind: "move_file" as const,
          sourceRelativePath: "photo.png",
          destinationRelativePath: "Images/photo.png",
          failureCode: "target_changed" as const
        }],
        omittedItems: { completed: 0, failed: 0 }
      }
    };

    expect(readComputerUseTaskSideEffectState(failure, finderPlan)).toBeUndefined();

    const store = createTaskControlStore();
    startComputerUseTaskControl({ store, identity, plan: finderPlan, message: "Finder plan ready." });
    advance(store, routed({ status: "executing", message: "Finder plan dispatched." }), "possible");
    expect(advanceComputerUseTaskControl({
      store,
      executionId,
      event: routed({
        status: "failed",
        message: "Finder source changed after approval.",
        finderExecutionReport: failure.finderExecutionReport
      }),
      sideEffectState: readComputerUseTaskSideEffectState(failure, finderPlan)
    })).toMatchObject({
      phase: "terminal",
      outcome: "failed",
      sideEffectState: "possible"
    });
  });

  it("keeps a pre-dispatched Finder side effect possible when Stop finalizes with no mutation", () => {
    const finderPlan = createPlan({ route: "finder" });
    const cancellation = {
      type: "cancelled" as const,
      command: "Finder organization plan",
      summary: "Finder task stopped.",
      finderExecutionReport: {
        schemaVersion: 1 as const,
        outcome: "failed" as const,
        counts: { planned: 1, completed: 0, failed: 1, skipped: 0, notRun: 0 },
        completedItems: [],
        failedItems: [{
          operationId: "finder-op-0001",
          kind: "move_file" as const,
          sourceRelativePath: "photo.png",
          destinationRelativePath: "Images/photo.png",
          failureCode: "cancelled" as const
        }],
        omittedItems: { completed: 0, failed: 0 }
      }
    };

    expect(readComputerUseTaskSideEffectState(cancellation, finderPlan)).toBeUndefined();
  });

  it("maps native adapter failures to stable recovery stages", () => {
    expect(readComputerUseTaskFailureStage({
      type: "verification_failed",
      stage: "permissions",
      reason: "Permission missing."
    })).toBe("preflight");
    expect(readComputerUseTaskFailureStage({
      type: "verification_failed",
      stage: "before",
      reason: "Before observation missing."
    })).toBe("observation");
    expect(readComputerUseTaskFailureStage({
      type: "verification_failed",
      stage: "interaction",
      reason: "Interaction failed."
    })).toBe("execution");
    expect(readComputerUseTaskFailureStage({
      type: "verification_failed",
      stage: "initialize",
      reason: "Terminal initialization may have dispatched input."
    })).toBe("execution");
    expect(readComputerUseTaskFailureStage({
      type: "verification_failed",
      stage: "layout",
      reason: "Finder layout failed after bounded preparation."
    })).toBe("execution");
    expect(readComputerUseTaskFailureStage({
      type: "verification_failed",
      stage: "input",
      reason: "Sensitive input was blocked."
    })).toBe("preflight");
    expect(readComputerUseTaskFailureStage({
      type: "verification_failed",
      stage: "sensitive",
      reason: "Legacy sensitive output needs conservative verification."
    })).toBe("verification");
    expect(readComputerUseTaskFailureStage({
      type: "verification_failed",
      stage: "after",
      reason: "After verification missing."
    })).toBe("verification");
    expect(readComputerUseTaskFailureStage({
      type: "action_verified",
      actionType: "press_key",
      status: "needs_user_confirmation",
      reason: "Marker ambiguous."
    })).toBe("verification");
  });

  it("keeps screenshot paths out of the default Task Control message", () => {
    const store = createTaskControlStore();
    startComputerUseTaskControl({
      store,
      identity,
      plan: createPlan(),
      message: "Plan ready."
    });
    advance(store, { status: "executing", message: "Dispatched." }, "possible");

    const snapshot = advance(store, {
      status: "verifying",
      message: "Captured after screenshot: /tmp/private/after.png",
      replayRecord: {
        stage: "after",
        bundleId: GHOSTTY_BUNDLE_ID,
        isRunning: true,
        isActive: true,
        screenshotPath: "/tmp/private/after.png"
      }
    });

    expect(snapshot.message).toBe("Captured after observation evidence.");
    expect(snapshot.message).not.toContain("/tmp/private");
  });

  it("bounds untrusted orchestration messages before committing Task Control", () => {
    const store = createTaskControlStore();
    startComputerUseTaskControl({
      store,
      identity,
      plan: createPlan(),
      message: "Plan ready."
    });

    const snapshot = advance(store, {
      status: "executing",
      message: `Planner output ${"x".repeat(4_000)}\u0000ignored`
    });

    expect(snapshot.message.length).toBeLessThanOrEqual(2_000);
    expect(snapshot.message).not.toContain("\u0000");
  });
});

function advance(
  store: ReturnType<typeof createTaskControlStore>,
  event: TaskEvent,
  sideEffectState?: "none" | "possible" | "occurred",
  approval?: import("../../shared/task-control.js").TaskControlApproval
) {
  return advanceComputerUseTaskControl({ store, executionId, event, sideEffectState, approval });
}

function routed(event: TaskEvent): TaskEvent {
  return withRouteTaskEventMetadata(event, route);
}

function createPlan(overrides: Partial<ComputerUsePlanPreview> = {}): ComputerUsePlanPreview {
  return {
    planId: "plan-control-1",
    route: "ghostty",
    appName: "Ghostty",
    target: "skfiy-shell",
    risk: {
      level: "medium",
      reason: "Command can modify local state.",
      requiresApproval: true
    },
    approvalRequired: true,
    expectedVerification: "Observe the command completion marker.",
    mutating: true,
    ...overrides
  };
}
