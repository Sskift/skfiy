import {
  cloneTaskControlRecoveryDescriptor,
  cloneTaskControlRecoveryPreparationResult,
  cloneTaskControlSnapshot,
  isTaskControlRecoveryRequest,
  isTaskControlSnapshot,
  type TaskControlRecoveryDescriptor,
  type TaskControlRecoveryPreparationResult,
  type TaskControlRecoveryRequest,
  type TaskControlSnapshot
} from "../../shared/task-control.js";

const MAX_RECOVERY_DRAFT_LENGTH = 2_000;

export function createTaskRecoveryRegistry() {
  let currentExecutionId: string | null = null;
  let descriptorFingerprint = "";
  let snapshot: TaskControlSnapshot | null = null;
  let descriptors = new Map<string, TaskControlRecoveryDescriptor>();
  const preparedResults = new Map<string, TaskControlRecoveryPreparationResult>();

  const clear = () => {
    currentExecutionId = null;
    descriptorFingerprint = "";
    snapshot = null;
    descriptors = new Map();
    preparedResults.clear();
  };

  return {
    sync(value: TaskControlSnapshot | null): void {
      if (
        !value
        || !isTaskControlSnapshot(value)
        || value.phase !== "terminal"
        || !value.recoveryDescriptors
        || value.recoveryDescriptors.length === 0
      ) {
        clear();
        return;
      }

      const nextFingerprint = JSON.stringify(value.recoveryDescriptors);
      if (
        currentExecutionId === value.executionId
        && descriptorFingerprint === nextFingerprint
      ) {
        snapshot = cloneTaskControlSnapshot(value);
        return;
      }

      currentExecutionId = value.executionId;
      descriptorFingerprint = nextFingerprint;
      snapshot = cloneTaskControlSnapshot(value);
      descriptors = new Map(value.recoveryDescriptors.map((descriptor) => [
        descriptor.recoveryId,
        cloneTaskControlRecoveryDescriptor(descriptor)
      ]));
      preparedResults.clear();
    },

    prepare(
      value: unknown,
      current: TaskControlSnapshot | null
    ): TaskControlRecoveryPreparationResult {
      if (!isTaskControlRecoveryRequest(value)) {
        return reject(
          "recovery-invalid-request",
          "The recovery request is invalid and was not prepared."
        );
      }
      if (
        !current
        || !isTaskControlSnapshot(current)
        || current.phase !== "terminal"
        || current.executionId !== value.executionId
        || currentExecutionId !== value.executionId
      ) {
        return reject(
          "recovery-stale-execution",
          "The recovery request is stale and was not prepared."
        );
      }

      const descriptor = descriptors.get(value.recoveryId);
      if (!descriptor) {
        return reject(
          "recovery-unknown",
          "The recovery request is no longer available and was not prepared."
        );
      }
      if (
        !recoveryRequestMatchesDescriptor(value, descriptor)
        || !current.recoveryDescriptors?.some((candidate) =>
          recoveryDescriptorsEqual(candidate, descriptor)
        )
        || !snapshot?.recoveryDescriptors?.some((candidate) =>
          recoveryDescriptorsEqual(candidate, descriptor)
        )
      ) {
        return reject(
          "recovery-mismatched",
          "The recovery request does not match the terminal task and was not prepared."
        );
      }

      const existing = preparedResults.get(descriptor.recoveryId);
      if (existing) {
        return cloneTaskControlRecoveryPreparationResult(existing);
      }

      const prepared = createPreparedResult(descriptor, current);
      preparedResults.set(descriptor.recoveryId, prepared);
      return cloneTaskControlRecoveryPreparationResult(prepared);
    }
  };
}

function createPreparedResult(
  descriptor: TaskControlRecoveryDescriptor,
  snapshot: TaskControlSnapshot
): TaskControlRecoveryPreparationResult {
  const result = {
    state: "prepared" as const,
    code: "recovery-prepared" as const,
    message: readPreparedMessage(descriptor),
    descriptor: cloneTaskControlRecoveryDescriptor(descriptor)
  };

  return descriptor.mode === "draft_only"
    ? {
        ...result,
        draft: createPlanRevisionDraft(snapshot)
      }
    : result;
}

function readPreparedMessage(descriptor: TaskControlRecoveryDescriptor): string {
  switch (descriptor.action) {
    case "retry_observation":
      return "Prepared a read-only observation recovery. No Computer Use action has run.";
    case "retry_verification":
      return "Prepared a read-only verification recovery. No Computer Use action has run.";
    case "revise_plan":
      return "Prepared a bounded plan-revision draft. No Computer Use action has run.";
    case "open_readiness":
      return "Prepared readiness navigation. No Computer Use action has run.";
  }
}

function createPlanRevisionDraft(snapshot: TaskControlSnapshot): string {
  return `Revise the bound ${snapshot.plan.route} Computer Use plan before taking any action.`
    .slice(0, MAX_RECOVERY_DRAFT_LENGTH);
}

function recoveryRequestMatchesDescriptor(
  request: TaskControlRecoveryRequest,
  descriptor: TaskControlRecoveryDescriptor
): boolean {
  return request.recoveryId === descriptor.recoveryId
    && request.action === descriptor.action
    && request.executionId === descriptor.executionId
    && request.planId === descriptor.planId
    && request.route === descriptor.route
    && request.outcome === descriptor.outcome
    && request.failureStage === descriptor.failureStage;
}

function recoveryDescriptorsEqual(
  left: TaskControlRecoveryDescriptor,
  right: TaskControlRecoveryDescriptor
): boolean {
  return left.mode === right.mode && recoveryRequestMatchesDescriptor(left, right);
}

function reject(
  code: Exclude<TaskControlRecoveryPreparationResult["code"], "recovery-prepared">,
  message: string
): TaskControlRecoveryPreparationResult {
  return { state: "rejected", code, message };
}
