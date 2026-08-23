import { describe, expect, it } from "vitest";

import {
  createPreparedTaskRecovery,
  createPreparedTaskRecoveryStage,
  isTaskControlRecoveryDescriptorCurrent,
  readAuthoritativeTaskControlRecoveryDescriptors,
  reconcilePreparedTaskRecovery,
  reconcilePreparedTaskRecoveryStage,
  releasePreparedTaskRecovery
} from "./app-task-control-recovery";
import type {
  TaskControlRecoveryDescriptor,
  TaskControlRecoveryPreparationResult,
  TaskControlSnapshot
} from "../shared/task-control";

describe("Task Control renderer recovery state", () => {
  it("exposes only authoritative descriptors and never promotes legacy actions", () => {
    const legacy = createTerminalSnapshot({ recoveryDescriptors: undefined });
    expect(legacy.recoveryActions).toEqual(["revise_plan"]);
    expect(readAuthoritativeTaskControlRecoveryDescriptors(legacy)).toEqual([]);

    const descriptor = createDescriptor();
    const authoritative = createTerminalSnapshot({
      executionPlanId: descriptor.planId,
      recoveryActions: [descriptor.action],
      recoveryDescriptors: [descriptor]
    });
    const descriptors = readAuthoritativeTaskControlRecoveryDescriptors(authoritative);
    expect(descriptors).toEqual([descriptor]);
    expect(descriptors[0]).not.toBe(descriptor);
  });

  it.each([
    ["executionId", "execution-other"],
    ["planId", "plan-other"],
    ["route", "chrome"],
    ["outcome", "blocked"],
    ["failureStage", "execution"],
    ["action", "retry_verification"],
    ["recoveryId", "recovery-other"]
  ] as const)("rejects a descriptor when exact %s binding changed", (key, value) => {
    const descriptor = createDescriptor();
    const snapshot = createTerminalSnapshot({
      executionPlanId: descriptor.planId,
      recoveryActions: [descriptor.action],
      recoveryDescriptors: [descriptor]
    });

    expect(isTaskControlRecoveryDescriptorCurrent(snapshot, {
      ...descriptor,
      [key]: value
    } as TaskControlRecoveryDescriptor)).toBe(false);
  });

  it("keeps an exact descriptor current across message and replay-only terminal refreshes", () => {
    const descriptor = createDescriptor();
    const snapshot = createTerminalSnapshot({
      executionPlanId: descriptor.planId,
      recoveryActions: [descriptor.action],
      recoveryDescriptors: [descriptor]
    });

    expect(isTaskControlRecoveryDescriptorCurrent({
      ...snapshot,
      message: "Replay metadata refreshed.",
      replayAvailable: true
    }, descriptor)).toBe(true);
    expect(isTaskControlRecoveryDescriptorCurrent({
      ...snapshot,
      executionId: "execution-next"
    }, descriptor)).toBe(false);
    expect(isTaskControlRecoveryDescriptorCurrent({
      ...snapshot,
      recoveryDescriptors: []
    }, descriptor)).toBe(false);
  });

  it("creates immutable prepared binding only from a main draft-only result", () => {
    const descriptor = createDescriptor();
    const result: TaskControlRecoveryPreparationResult = {
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared a bounded plan revision draft. No action has run.",
      descriptor,
      draft: "Revise this exact Finder plan before taking any action."
    };
    const prepared = createPreparedTaskRecovery(result);

    expect(prepared).toEqual({
      descriptor,
      generatedDraft: result.draft,
      message: result.message,
      request: {
        recoveryId: descriptor.recoveryId,
        action: descriptor.action,
        executionId: descriptor.executionId,
        planId: descriptor.planId,
        route: descriptor.route,
        outcome: descriptor.outcome,
        failureStage: descriptor.failureStage
      }
    });

    const editedDraft = "Keep the same route, but revise only the collision policy.";
    expect(prepared?.request).toEqual(createPreparedTaskRecovery(result)?.request);
    expect(editedDraft).not.toBe(prepared?.generatedDraft);
  });

  it("never turns prepare-only or navigation results into composer binding", () => {
    const prepareOnly = createDescriptor({
      action: "retry_verification",
      mode: "prepare_only"
    });
    expect(createPreparedTaskRecovery({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared verification recovery. No action has run.",
      descriptor: prepareOnly
    })).toBeNull();

    const navigation = createDescriptor({
      action: "open_readiness",
      mode: "navigation"
    });
    expect(createPreparedTaskRecovery({
      state: "prepared",
      code: "recovery-prepared",
      message: "Open readiness locally.",
      descriptor: navigation
    })).toBeNull();
  });

  it("creates a separate immutable binding only for an explicitly prepared stage", () => {
    const descriptor = createDescriptor({
      action: "retry_verification",
      mode: "prepare_only"
    });
    const prepared = createPreparedTaskRecoveryStage({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared verification recovery. No action has run.",
      descriptor
    });

    expect(prepared).toEqual({
      descriptor,
      message: "Prepared verification recovery. No action has run.",
      request: {
        recoveryId: descriptor.recoveryId,
        action: descriptor.action,
        executionId: descriptor.executionId,
        planId: descriptor.planId,
        route: descriptor.route,
        outcome: descriptor.outcome,
        failureStage: descriptor.failureStage
      }
    });
    expect(createPreparedTaskRecoveryStage({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared a draft only.",
      descriptor: createDescriptor(),
      draft: "Review this draft."
    })).toBeNull();
  });

  it("keeps a prepared stage only while its exact terminal descriptor is current", () => {
    const descriptor = createDescriptor({
      action: "retry_observation",
      mode: "prepare_only",
      failureStage: "observation"
    });
    const prepared = createPreparedTaskRecoveryStage({
      state: "prepared",
      code: "recovery-prepared",
      message: "Prepared observation recovery. No action has run.",
      descriptor
    });
    if (!prepared) throw new Error("Expected a prepared stage recovery.");
    const current = createTerminalSnapshot({
      executionPlanId: descriptor.planId,
      failureStage: descriptor.failureStage,
      recoveryActions: [descriptor.action],
      recoveryDescriptors: [descriptor]
    });

    expect(reconcilePreparedTaskRecoveryStage(prepared, current)).toBe(prepared);
    expect(reconcilePreparedTaskRecoveryStage(prepared, {
      ...current,
      executionId: "execution-next"
    })).toBeNull();
  });

  it("uses explicit release semantics without ever auto-sending", () => {
    const prepared = requirePrepared();
    const edited = "Use this as an ordinary new request.";

    expect(releasePreparedTaskRecovery(prepared, edited, "use_as_new_request")).toEqual({
      draft: edited,
      editedDraftPreserved: true,
      prepared: null
    });
    expect(releasePreparedTaskRecovery(
      prepared,
      prepared.generatedDraft,
      "clear_prepared_recovery"
    )).toEqual({
      draft: "",
      editedDraftPreserved: false,
      prepared: null
    });
    expect(releasePreparedTaskRecovery(
      prepared,
      edited,
      "clear_prepared_recovery"
    )).toEqual({
      draft: edited,
      editedDraftPreserved: true,
      prepared: null
    });
  });

  it("clears stale generated text but preserves a user-edited draft", () => {
    const prepared = requirePrepared();
    const staleSnapshot = createTerminalSnapshot({ recoveryDescriptors: [] });

    expect(reconcilePreparedTaskRecovery(
      prepared,
      prepared.generatedDraft,
      staleSnapshot
    )).toEqual({
      draft: "",
      editedDraftPreserved: false,
      prepared: null,
      stale: true
    });

    const edited = "My edited note survives the stale source.";
    expect(reconcilePreparedTaskRecovery(prepared, edited, staleSnapshot)).toEqual({
      draft: edited,
      editedDraftPreserved: true,
      prepared: null,
      stale: true
    });
  });
});

function requirePrepared() {
  const descriptor = createDescriptor();
  const prepared = createPreparedTaskRecovery({
    state: "prepared",
    code: "recovery-prepared",
    message: "Prepared a bounded plan revision draft. No action has run.",
    descriptor,
    draft: "Revise this exact Finder plan before taking any action."
  });
  if (!prepared) throw new Error("Expected a prepared draft-only recovery.");
  return prepared;
}

function createDescriptor(
  overrides: Partial<TaskControlRecoveryDescriptor> = {}
): TaskControlRecoveryDescriptor {
  return {
    recoveryId: "task-recovery-revise-1",
    action: "revise_plan",
    mode: "draft_only",
    executionId: "execution-1",
    planId: "plan-1:finder-derived",
    route: "finder",
    outcome: "failed",
    failureStage: "verification",
    ...overrides
  };
}

function createTerminalSnapshot(
  overrides: Partial<TaskControlSnapshot> = {}
): TaskControlSnapshot {
  return {
    schemaVersion: 1,
    executionId: "execution-1",
    phase: "terminal",
    status: "failed",
    outcome: "failed",
    failureStage: "verification",
    message: "Finder verification failed.",
    plan: {
      planId: "plan-1",
      route: "finder",
      appName: "Finder",
      target: "Selected Finder folder",
      risk: {
        level: "medium",
        reason: "This plan can move selected files.",
        requiresApproval: true
      },
      approvalRequired: true,
      expectedVerification: "Confirm the exact approved Finder plan result.",
      mutating: true
    },
    sideEffectState: "possible",
    replayAvailable: true,
    recoveryActions: ["revise_plan"],
    ...overrides
  };
}
