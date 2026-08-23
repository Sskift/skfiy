import { createHash } from "node:crypto";

import {
  TASK_CONTROL_RECOVERY_ACTIONS,
  cloneTaskControlSnapshot,
  isTaskControlRecoveryActionAllowed,
  type ComputerUsePlanPreview,
  type TaskControlApproval,
  type TaskControlFailureStage,
  type TaskControlOutcome,
  type TaskControlRecoveryAction,
  type TaskControlRecoveryDescriptor,
  type TaskControlRecoveryMode,
  type TaskControlSideEffectState,
  type TaskControlSnapshot
} from "../../shared/task-control.js";
import {
  createTaskControlStore
} from "./task-control-store.js";
import type { AssistantComputerUseToolIdentity } from "../assistant-computer-use-executor.js";
import type { ComputerUseTaskEvent, TaskEvent } from "./task-event-view.js";
import type { FinderExecutionPlanBinding } from "../orchestrator/finder-task.js";

export type MainTaskControlStore = ReturnType<typeof createTaskControlStore>;

export interface StartComputerUseTaskControlInput {
  store: MainTaskControlStore;
  identity: AssistantComputerUseToolIdentity;
  message: string;
  plan: ComputerUsePlanPreview;
}

export interface AdvanceComputerUseTaskControlInput {
  store: MainTaskControlStore;
  executionId: string;
  event: TaskEvent;
  sideEffectState?: TaskControlSideEffectState;
  approval?: TaskControlApproval;
  failureStage?: TaskControlFailureStage;
}

export function createTaskControlExecutionId(
  identity: AssistantComputerUseToolIdentity
): string {
  return `${identity.turnId}:${identity.toolCallId}`;
}

export function startComputerUseTaskControl({
  store,
  identity,
  message,
  plan
}: StartComputerUseTaskControlInput): TaskControlSnapshot {
  return store.start({
    executionId: createTaskControlExecutionId(identity),
    message,
    plan
  });
}

export function advanceComputerUseTaskControl({
  approval,
  store,
  executionId,
  event,
  failureStage,
  sideEffectState
}: AdvanceComputerUseTaskControlInput): TaskControlSnapshot {
  const current = requireTaskControlSnapshot(store, executionId);
  const outcome = readTaskControlOutcome(event);
  if (outcome) {
    const terminalSideEffectState = sideEffectState ?? current.sideEffectState;
    const terminalFailureStage = readTerminalFailureStage(current, outcome, failureStage);
    const recoveryDescriptors = terminalFailureStage
      ? createTaskControlRecoveryDescriptors({
          current,
          failureStage: terminalFailureStage,
          outcome,
          sideEffectState: terminalSideEffectState
        })
      : [];
    return store.finish({
      executionId,
      outcome,
      message: readTaskControlEventMessage(event, current),
      sideEffectState: terminalSideEffectState,
      replayAvailable: true,
      ...(terminalFailureStage ? { failureStage: terminalFailureStage } : {}),
      recoveryDescriptors
    });
  }

  const requestedPhase = readActiveTaskControlPhase(event);
  const phase = preserveForwardPhase(current, requestedPhase);
  return store.transition({
    executionId,
    phase,
    message: readTaskControlEventMessage(event, current),
    sideEffectState: sideEffectState ?? current.sideEffectState,
    ...(phase === "approval" && approval ? { approval } : {}),
    replayAvailable: current.replayAvailable
      || phase === "executing"
      || phase === "verifying"
  });
}

export function decorateTaskEventWithTaskControl(
  event: TaskEvent,
  snapshot: TaskControlSnapshot
): TaskEvent & { taskControl: TaskControlSnapshot } {
  return {
    ...event,
    taskControl: cloneTaskControlSnapshot(snapshot)
  };
}

export function createTaskControlStopMessage(snapshot: TaskControlSnapshot): string {
  return snapshot.sideEffectState === "none"
    ? "Task stopped. No external mutation was recorded before cancellation."
    : "Task stopped. Dispatched or completed actions, if any, were not undone.";
}

export function readComputerUseTaskSideEffectState(
  event: ComputerUseTaskEvent,
  plan: ComputerUsePlanPreview,
  options: {
    actionApproved?: boolean;
    chromeSubmitApproved?: boolean;
    chromeSubmitConfirmationRequired?: boolean;
    finderPlanApproved?: boolean;
    finderPlanConfirmationRequired?: boolean;
  } = {}
): TaskControlSideEffectState | undefined {
  if (!plan.mutating) {
    return "none";
  }

  switch (event.type) {
    case "started":
      if (plan.route === "finder") return undefined;
      if (
        plan.route === "chrome"
        && options.chromeSubmitConfirmationRequired
        && !options.chromeSubmitApproved
      ) {
        return undefined;
      }
      return options.actionApproved ? "possible" : undefined;
    case "submit_confirmation_required":
      return undefined;
    case "typing":
    case "submitted":
      return "possible";
    case "action_verified":
      return "occurred";
    case "verification_failed":
      if ("finderExecutionReport" in event && event.finderExecutionReport) {
        if (event.finderExecutionReport.counts.completed > 0) return "occurred";
        if (event.finderExecutionReport.failedItems.some(
          (item) => item.failureCode === "cleanup_incomplete"
        )) {
          return "occurred";
        }
        return event.finderExecutionReport.failedItems.some(
          (item) => item.failureCode === "verification_failed"
        ) ? "possible" : undefined;
      }
      return undefined;
    case "completed":
      if ("finderExecutionReport" in event && event.finderExecutionReport) {
        return event.finderExecutionReport.counts.completed > 0 ? "occurred" : "none";
      }
      return "occurred";
    case "cancelled":
      if (event.finderExecutionReport.counts.completed > 0) return "occurred";
      return event.finderExecutionReport.failedItems.some(
        (item) => item.failureCode === "cleanup_incomplete"
      ) ? "occurred" : undefined;
    default:
      return undefined;
  }
}

export function readFinderExecutionPlanPreMutationSideEffectState(
  executionPlan: FinderExecutionPlanBinding
): "none" | "possible" {
  return executionPlan.operations.some((operation) => (
    operation.type === "create_folder"
    || operation.resolution !== "skip"
  )) ? "possible" : "none";
}

function requireTaskControlSnapshot(
  store: MainTaskControlStore,
  executionId: string
): TaskControlSnapshot {
  const snapshot = store.read();
  if (!snapshot || snapshot.executionId !== executionId) {
    throw new Error(`Task Control execution ${executionId} is not active.`);
  }
  return snapshot;
}

function readTaskControlOutcome(event: TaskEvent): TaskControlOutcome | undefined {
  switch (event.routeOutcome?.kind) {
    case "app_policy_denied":
      return "app_policy_denied";
    case "user_denied":
      return "user_denied";
    case "blocked":
    case "chrome_host_policy_denied":
      return "blocked";
    case "needs_confirmation":
      return "confirmation_required";
    case "failed":
      return "failed";
    case "cancelled":
    case "stopped":
      return "cancelled";
    case "completed":
      return "completed";
  }

  switch (event.status) {
    case "denied":
      return event.denialKind === "app_policy" ? "app_policy_denied" : "user_denied";
    case "blocked":
      return event.denialKind === "app_policy" ? "app_policy_denied" : "blocked";
    case "needs_confirmation":
      return "confirmation_required";
    case "failed":
      return "failed";
    case "cancelled":
      return "cancelled";
    case "completed":
      return "completed";
    default:
      return undefined;
  }
}

function readActiveTaskControlPhase(
  event: TaskEvent
): "waiting" | "approval" | "executing" | "verifying" {
  switch (event.status) {
    case "approval_required":
      return "approval";
    case "executing":
    case "running":
      return "executing";
    case "verifying":
      return "verifying";
    default:
      return "waiting";
  }
}

function preserveForwardPhase(
  current: TaskControlSnapshot,
  requested: "waiting" | "approval" | "executing" | "verifying"
): "waiting" | "approval" | "executing" | "verifying" {
  if (requested !== "waiting" || current.phase === "waiting") {
    return requested;
  }
  if (current.phase === "terminal") {
    throw new Error(`Task Control execution ${current.executionId} is already terminal.`);
  }
  return current.phase;
}

function createTaskControlRecoveryDescriptors({
  current,
  failureStage,
  outcome,
  sideEffectState
}: {
  current: TaskControlSnapshot;
  failureStage: TaskControlFailureStage;
  outcome: TaskControlOutcome;
  sideEffectState: TaskControlSideEffectState;
}): TaskControlRecoveryDescriptor[] {
  if (outcome === "completed") return [];
  const planId = current.executionPlanId ?? current.plan.planId;
  return TASK_CONTROL_RECOVERY_ACTIONS
    .filter((action) => isTaskControlRecoveryActionAllowed({
      action,
      failureStage,
      outcome,
      sideEffectState
    }))
    .map((action) => ({
      recoveryId: createTaskControlRecoveryId({
        action,
        executionId: current.executionId,
        failureStage,
        outcome,
        planId,
        route: current.plan.route
      }),
      action,
      mode: readTaskControlRecoveryMode(action),
      executionId: current.executionId,
      planId,
      route: current.plan.route,
      outcome,
      failureStage
    }));
}

function createTaskControlRecoveryId(value: {
  action: TaskControlRecoveryAction;
  executionId: string;
  planId: string;
  route: string;
  outcome: TaskControlOutcome;
  failureStage: TaskControlFailureStage;
}): string {
  return `task-recovery-${createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex")
    .slice(0, 24)}`;
}

function readTaskControlRecoveryMode(
  action: TaskControlRecoveryAction
): TaskControlRecoveryMode {
  if (action === "open_readiness") return "navigation";
  if (action === "revise_plan") return "draft_only";
  return "prepare_only";
}

function readTerminalFailureStage(
  current: TaskControlSnapshot,
  outcome: TaskControlOutcome,
  failureStage: TaskControlFailureStage | undefined
): TaskControlFailureStage | undefined {
  if (outcome === "completed") return undefined;
  if (outcome === "app_policy_denied" || outcome === "blocked") return "preflight";
  if (outcome === "user_denied") return "approval";
  if (outcome === "confirmation_required") return "verification";
  if (failureStage) return failureStage;

  switch (current.phase) {
    case "waiting":
      return "preflight";
    case "approval":
      return "approval";
    case "executing":
      return "execution";
    case "verifying":
      return "verification";
    case "terminal":
      throw new Error(`Task Control execution ${current.executionId} is already terminal.`);
  }
}

export function readComputerUseTaskFailureStage(
  event: ComputerUseTaskEvent
): TaskControlFailureStage | undefined {
  if (event.type === "action_verified") {
    return event.status === "passed" ? undefined : "verification";
  }
  if (event.type !== "verification_failed") return undefined;

  switch (event.stage) {
    case "permissions":
    case "desktop_session":
    case "input":
      return "preflight";
    case "activate":
    case "before":
    case "connection":
    case "observe":
    case "selection":
    case "tmux":
      return "observation";
    case "initialize":
    case "navigation":
    case "interaction":
    case "file_operation":
    case "layout":
    case "drag":
      return "execution";
    case "after":
    case "extraction":
    case "sensitive":
      return "verification";
    default:
      return undefined;
  }
}

function readTaskControlEventMessage(
  event: TaskEvent,
  current: TaskControlSnapshot
): string {
  if (event.replayRecord) {
    return `Captured ${event.replayRecord.stage} observation evidence.`;
  }

  const sanitized = (event.message ?? current.message)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, " ")
    .trim();
  return (sanitized || current.message).slice(0, 2_000);
}
