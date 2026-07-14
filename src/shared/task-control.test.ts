import { describe, expect, it } from "vitest";

import {
  TASK_CONTROL_SCHEMA_VERSION,
  cloneTaskControlRecoveryDispatchResult,
  cloneTaskControlSnapshot,
  createTaskControlRecoveryRequest,
  isComputerUsePlanPreview,
  isTaskControlRecoveryDescriptor,
  isTaskControlRecoveryDispatchResult,
  isTaskControlRecoveryPreparationResult,
  isTaskControlRecoveryRequest,
  isTaskControlSnapshot,
  type ComputerUsePlanPreview,
  type TaskControlRecoveryDescriptor,
  type TaskControlSnapshot
} from "./task-control.js";

describe("task control contract", () => {
  it("accepts a bounded generic Computer Use plan preview", () => {
    for (const route of ["ghostty", "chrome", "finder", "desktop", "tmux_supervision"] as const) {
      for (const level of ["low", "medium", "high", "blocked"] as const) {
        expect(isComputerUsePlanPreview({
          ...createPlan(),
          route,
          risk: {
            ...createPlan().risk,
            level
          },
          approvalRequired: level !== "blocked",
          mutating: level !== "blocked"
        })).toBe(true);
      }
    }
  });

  it("rejects malformed, unbounded, and extensible plan previews", () => {
    expect(isComputerUsePlanPreview({
      ...createPlan(),
      route: "generic"
    })).toBe(false);
    expect(isComputerUsePlanPreview({
      ...createPlan(),
      target: "x".repeat(2_001)
    })).toBe(false);
    expect(isComputerUsePlanPreview({
      ...createPlan(),
      risk: {
        ...createPlan().risk,
        extra: "not part of schema v1"
      }
    })).toBe(false);
    expect(isComputerUsePlanPreview({
      ...createPlan(),
      extra: "not part of schema v1"
    })).toBe(false);
    expect(isComputerUsePlanPreview({
      ...createPlan(),
      risk: {
        ...createPlan().risk,
        level: "blocked"
      },
      approvalRequired: true,
      mutating: false
    })).toBe(false);
    expect(isComputerUsePlanPreview({
      ...createPlan(),
      risk: {
        ...createPlan().risk,
        level: "blocked"
      },
      approvalRequired: false,
      mutating: true
    })).toBe(false);
  });

  it("accepts active waiting and verifying snapshots", () => {
    expect(isTaskControlSnapshot(createSnapshot())).toBe(true);
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "verifying",
      status: "verifying",
      message: "Checking that the command result is visible.",
      sideEffectState: "occurred",
      replayAvailable: true
    }))).toBe(true);
  });

  it("requires plan-bound approval context and preserves safe Finder preview details", () => {
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "approval",
      status: "approval_required",
      approval: {
        gate: "action-plan",
        planId: "plan-1"
      }
    }))).toBe(true);
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "approval",
      status: "approval_required"
    }))).toBe(false);
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "approval",
      status: "approval_required",
      approval: {
        gate: "finder-plan",
        planId: "plan-1:derived",
        finderPlanPreview: {
          rootPath: "/tmp/fixture",
          operationCount: 1,
          destructiveOperationCount: 0,
          itemCount: 1,
          collisionPolicy: "rename",
          collisionCount: 1,
          skippedItemCount: 0,
          replacementCount: 0,
          createFolders: [],
          copyFiles: [],
          moveFiles: [{
            operationId: "finder-op-0001",
            from: "/tmp/fixture/photo.png",
            requestedTo: "/tmp/fixture/Images/photo.png",
            to: "/tmp/fixture/Images/photo (1).png",
            resolution: "rename"
          }],
          collisions: [{
            operationId: "finder-op-0001",
            from: "/tmp/fixture/photo.png",
            requestedTo: "/tmp/fixture/Images/photo.png",
            resolution: "rename",
            resolvedTo: "/tmp/fixture/Images/photo (1).png",
            replaceEligible: true
          }]
        }
      }
    }))).toBe(true);
  });

  it("accepts only derived Chrome submit approvals with a value-free binding", () => {
    const chromePlan = { ...createPlan(), route: "chrome" as const };
    const approval = {
      gate: "chrome-submit" as const,
      planId: "plan-1:submit-derived",
      chromeSubmitBinding: {
        schemaVersion: 1 as const,
        url: "https://example.test/form",
        fieldSelectors: ["#name", "#role"],
        submitSelector: "#submit"
      }
    };

    expect(isTaskControlSnapshot(createSnapshot({
      phase: "approval",
      status: "approval_required",
      plan: chromePlan,
      approval
    }))).toBe(true);
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "approval",
      status: "approval_required",
      plan: chromePlan,
      approval: { ...approval, planId: chromePlan.planId }
    }))).toBe(false);
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "approval",
      status: "approval_required",
      plan: chromePlan,
      approval: { gate: "chrome-submit", planId: approval.planId }
    }))).toBe(false);
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "approval",
      status: "approval_required",
      plan: chromePlan,
      approval: {
        ...approval,
        finderPlanPreview: {
          rootPath: "/tmp/fixture",
          operationCount: 0,
          destructiveOperationCount: 0,
          createFolders: [],
          moveFiles: []
        }
      }
    }))).toBe(false);
  });

  it("rejects inconsistent collision counts, policies, and operation bindings", () => {
    const snapshot = createFinderApprovalSnapshot();
    expect(isTaskControlSnapshot(snapshot)).toBe(true);

    const wrongCount = structuredClone(snapshot);
    wrongCount.approval!.finderPlanPreview!.collisionCount = 2;
    expect(isTaskControlSnapshot(wrongCount)).toBe(false);

    const wrongPolicy = structuredClone(snapshot);
    wrongPolicy.approval!.finderPlanPreview!.collisionPolicy = "skip";
    expect(isTaskControlSnapshot(wrongPolicy)).toBe(false);

    const wrongRenameTarget = structuredClone(snapshot);
    wrongRenameTarget.approval!.finderPlanPreview!.collisions![0].resolvedTo = "/tmp/fixture/Other/photo.png";
    expect(isTaskControlSnapshot(wrongRenameTarget)).toBe(false);

    const duplicateOperation = structuredClone(snapshot);
    duplicateOperation.approval!.finderPlanPreview!.operationCount = 2;
    duplicateOperation.approval!.finderPlanPreview!.itemCount = 2;
    duplicateOperation.approval!.finderPlanPreview!.moveFiles.push({
      ...duplicateOperation.approval!.finderPlanPreview!.moveFiles[0]
    });
    expect(isTaskControlSnapshot(duplicateOperation)).toBe(false);
  });

  it("accepts copy operations as distinct collision-bound Finder preview items", () => {
    const snapshot = createFinderApprovalSnapshot();
    const preview = snapshot.approval!.finderPlanPreview!;
    preview.copyFiles = preview.moveFiles.map((move) => ({
      ...move,
      resolution: "rename" as const
    }));
    preview.moveFiles = [];

    expect(isTaskControlSnapshot(snapshot)).toBe(true);
  });

  it("accepts a direct copy resolution only in the copy operation list", () => {
    const snapshot = createFinderApprovalSnapshot();
    const preview = snapshot.approval!.finderPlanPreview!;
    const source = preview.moveFiles[0];
    preview.collisionPolicy = "cancel";
    preview.collisionCount = 0;
    preview.copyFiles = [{
      ...source,
      to: source.requestedTo!,
      resolution: "copy"
    }];
    preview.moveFiles = [];
    preview.collisions = [];

    expect(isTaskControlSnapshot(snapshot)).toBe(true);

    const wrongList = structuredClone(snapshot);
    wrongList.approval!.finderPlanPreview!.moveFiles = [{
      ...wrongList.approval!.finderPlanPreview!.copyFiles![0],
      resolution: "move"
    }];
    wrongList.approval!.finderPlanPreview!.copyFiles = [];
    expect(isTaskControlSnapshot(wrongList)).toBe(true);
    (wrongList.approval!.finderPlanPreview!.moveFiles[0] as { resolution?: string }).resolution = "copy";
    expect(isTaskControlSnapshot(wrongList)).toBe(false);
  });

  it("accepts each canonical terminal outcome", () => {
    for (const outcome of [
      "app_policy_denied",
      "user_denied",
      "blocked",
      "confirmation_required",
      "failed",
      "cancelled",
      "completed"
    ] as const) {
      expect(isTaskControlSnapshot(createSnapshot({
        phase: "terminal",
        status: outcome,
        message: `Terminal outcome: ${outcome}`,
        outcome,
        replayAvailable: true,
        recoveryActions: outcome === "completed" ? [] : ["revise_plan"]
      }))).toBe(true);
    }
  });

  it("rejects status/phase mismatches and non-terminal outcome or recovery", () => {
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "verifying",
      status: "executing"
    }))).toBe(false);
    expect(isTaskControlSnapshot(createSnapshot({
      outcome: "failed"
    }))).toBe(false);
    expect(isTaskControlSnapshot(createSnapshot({
      recoveryActions: ["retry_observation"]
    }))).toBe(false);
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "terminal",
      status: "completed",
      outcome: "failed"
    }))).toBe(false);
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "terminal",
      status: "failed"
    }))).toBe(false);
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "approval",
      status: "approval_required",
      approval: {
        gate: "action-plan",
        planId: "stale-plan"
      }
    }))).toBe(false);
  });

  it("rejects malformed, duplicate, unbounded, and unknown snapshot fields", () => {
    expect(isTaskControlSnapshot({
      ...createSnapshot(),
      schemaVersion: 2
    })).toBe(false);
    expect(isTaskControlSnapshot({
      ...createSnapshot(),
      executionId: ""
    })).toBe(false);
    expect(isTaskControlSnapshot({
      ...createSnapshot(),
      message: "x".repeat(2_001)
    })).toBe(false);
    expect(isTaskControlSnapshot(createSnapshot({
      phase: "terminal",
      status: "failed",
      outcome: "failed",
      recoveryActions: ["retry_verification", "retry_verification"]
    }))).toBe(false);
    expect(isTaskControlSnapshot({
      ...createSnapshot(),
      extra: true
    })).toBe(false);
  });

  it("accepts execution-bound recovery descriptors while retaining legacy action projection", () => {
    const descriptor = createRecoveryDescriptor();
    const snapshot = createSnapshot({
      plan: { ...createPlan(), route: "finder" },
      phase: "terminal",
      status: "failed",
      outcome: "failed",
      executionPlanId: descriptor.planId,
      failureStage: "verification",
      replayAvailable: true,
      recoveryActions: [descriptor.action],
      recoveryDescriptors: [descriptor]
    });

    expect(isTaskControlRecoveryDescriptor(descriptor)).toBe(true);
    expect(isTaskControlSnapshot(snapshot)).toBe(true);
    const cloned = cloneTaskControlSnapshot(snapshot);
    expect(cloned).toEqual(snapshot);
    cloned.recoveryDescriptors![0]!.planId = "mutated";
    expect(snapshot.recoveryDescriptors![0]!.planId).toBe("plan-1:finder-derived");
  });

  it.each([
    ["executionId", "other-execution"],
    ["planId", "other-plan"],
    ["route", "chrome"],
    ["outcome", "blocked"],
    ["failureStage", "observation"]
  ] as const)("rejects recovery descriptor with mismatched %s", (key, value) => {
    const descriptor = { ...createRecoveryDescriptor(), [key]: value };

    expect(isTaskControlSnapshot(createSnapshot({
      plan: { ...createPlan(), route: "finder" },
      phase: "terminal",
      status: "failed",
      outcome: "failed",
      executionPlanId: "plan-1:finder-derived",
      failureStage: "verification",
      replayAvailable: true,
      recoveryActions: ["retry_verification"],
      recoveryDescriptors: [descriptor as TaskControlRecoveryDescriptor]
    }))).toBe(false);
  });

  it("rejects action/mode mismatches and descriptor/action projection drift", () => {
    expect(isTaskControlRecoveryDescriptor({
      ...createRecoveryDescriptor(),
      mode: "navigation"
    })).toBe(false);
    expect(isTaskControlSnapshot(createSnapshot({
      plan: { ...createPlan(), route: "finder" },
      phase: "terminal",
      status: "failed",
      outcome: "failed",
      executionPlanId: "plan-1:finder-derived",
      failureStage: "verification",
      replayAvailable: true,
      recoveryActions: ["revise_plan"],
      recoveryDescriptors: [createRecoveryDescriptor()]
    }))).toBe(false);
  });

  it("validates strict bound requests and typed prepare-only results", () => {
    const descriptor = createRecoveryDescriptor();
    const request = createTaskControlRecoveryRequest(descriptor);
    const result = {
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared a read-only verification recovery. No Computer Use action has run.",
      descriptor
    } as const;

    expect(isTaskControlRecoveryRequest(request)).toBe(true);
    expect(isTaskControlRecoveryRequest({ ...request, planId: "stale-plan" })).toBe(true);
    expect(isTaskControlRecoveryRequest({ ...request, extra: true })).toBe(false);
    expect(isTaskControlRecoveryPreparationResult(result)).toBe(true);
    expect(isTaskControlRecoveryPreparationResult({
      ...result,
      state: "rejected",
      code: "recovery-stale-execution"
    })).toBe(false);
    expect(isTaskControlRecoveryPreparationResult({
      state: "rejected",
      code: "recovery-stale-execution",
      message: "The recovery request is stale."
    })).toBe(true);
    expect(isTaskControlRecoveryPreparationResult({
      state: "rejected",
      code: "recovery-invalid-response",
      message: "The recovery response was invalid."
    })).toBe(true);
  });

  it("validates strict stage-only recovery dispatch results", () => {
    const descriptor = createRecoveryDescriptor();
    const dispatched = {
      state: "dispatched",
      code: "recovery-dispatched",
      message: "Started a bound read-only verification recovery.",
      descriptor,
      recoveryExecutionId: "execution-1:recovery-1"
    } as const;

    expect(isTaskControlRecoveryDispatchResult(dispatched)).toBe(true);
    const cloned = cloneTaskControlRecoveryDispatchResult(dispatched);
    if (cloned.state !== "dispatched") throw new Error("Expected a dispatched result clone.");
    cloned.descriptor.planId = "mutated";
    expect(dispatched.descriptor.planId).toBe("plan-1:finder-derived");
    expect(isTaskControlRecoveryDispatchResult({ ...dispatched, extra: true })).toBe(false);
    expect(isTaskControlRecoveryDispatchResult({
      ...dispatched,
      descriptor: { ...descriptor, mode: "draft_only", action: "revise_plan" }
    })).toBe(false);
    expect(isTaskControlRecoveryDispatchResult({
      state: "rejected",
      code: "recovery-not-prepared",
      message: "Prepare this recovery stage before dispatching it."
    })).toBe(true);
    expect(isTaskControlRecoveryDispatchResult({
      state: "rejected",
      code: "recovery-dispatch-invalid-response",
      message: "The recovery dispatch response was invalid."
    })).toBe(true);
    expect(isTaskControlRecoveryDispatchResult({
      state: "rejected",
      code: "recovery-dispatched",
      message: "Invalid rejected result."
    })).toBe(false);
  });
});

function createRecoveryDescriptor(): TaskControlRecoveryDescriptor {
  return {
    recoveryId: "task-recovery-verification-1",
    action: "retry_verification",
    mode: "prepare_only",
    executionId: "execution-1",
    planId: "plan-1:finder-derived",
    route: "finder",
    outcome: "failed",
    failureStage: "verification"
  };
}

function createFinderApprovalSnapshot(): TaskControlSnapshot {
  return createSnapshot({
    plan: { ...createPlan(), route: "finder", appName: "Finder" },
    phase: "approval",
    status: "approval_required",
    approval: {
      gate: "finder-plan",
      planId: "plan-1:derived",
      finderPlanPreview: {
        rootPath: "/tmp/fixture",
        operationCount: 1,
        destructiveOperationCount: 0,
        itemCount: 1,
        collisionPolicy: "rename",
        collisionCount: 1,
        skippedItemCount: 0,
        replacementCount: 0,
        createFolders: [],
        moveFiles: [{
          operationId: "finder-op-0001",
          from: "/tmp/fixture/photo.png",
          requestedTo: "/tmp/fixture/Images/photo.png",
          to: "/tmp/fixture/Images/photo (1).png",
          resolution: "rename"
        }],
        collisions: [{
          operationId: "finder-op-0001",
          from: "/tmp/fixture/photo.png",
          requestedTo: "/tmp/fixture/Images/photo.png",
          resolution: "rename",
          resolvedTo: "/tmp/fixture/Images/photo (1).png",
          replaceEligible: true
        }]
      }
    }
  });
}

function createPlan(): ComputerUsePlanPreview {
  return {
    planId: "plan-1",
    route: "ghostty",
    appName: "Ghostty",
    target: "active terminal session",
    risk: {
      level: "medium",
      reason: "This command changes local files.",
      requiresApproval: true
    },
    approvalRequired: true,
    expectedVerification: "Confirm the command result appears in the active terminal.",
    mutating: true
  };
}

function createSnapshot(
  overrides: Partial<TaskControlSnapshot> = {}
): TaskControlSnapshot {
  return {
    schemaVersion: TASK_CONTROL_SCHEMA_VERSION,
    executionId: "execution-1",
    phase: "waiting",
    status: "waiting",
    message: "Preparing the Computer Use plan.",
    plan: createPlan(),
    sideEffectState: "none",
    replayAvailable: false,
    recoveryActions: [],
    ...overrides
  };
}
