import type { RuntimeSnapshotCurrentTurnInput } from "./runtime-snapshot.js";
import type { TaskEvent } from "./task-control/task-event-view.js";
import {
  cloneTaskControlSnapshot,
  type TaskControlSnapshot
} from "../shared/task-control.js";
import { cloneFinderExecutionReport } from "../shared/finder-execution-report.js";

export function preserveActiveTaskControlRuntimeEvent(
  event: TaskEvent,
  taskControl: TaskControlSnapshot | null
): TaskEvent {
  if (
    !taskControl
    || taskControl.phase === "terminal"
    || event.taskControl
  ) {
    return event;
  }

  const status = taskControl.phase === "approval"
    ? "approval_required"
    : taskControl.phase;
  return {
    status,
    message: taskControl.message,
    route: taskControl.plan.route,
    taskControl: cloneTaskControlSnapshot(taskControl)
  };
}

export function createRuntimeSnapshotCurrentTurnFromTaskEvent(
  event: TaskEvent
): RuntimeSnapshotCurrentTurnInput {
  return {
    state: event.status,
    ...(event.message ? { message: event.message } : {}),
    ...(event.command ? { command: event.command } : {}),
    ...(event.route ? { route: event.route } : {}),
    ...(event.routeReason ? { routeReason: event.routeReason } : {}),
    ...(event.denialKind ? { denialKind: event.denialKind } : {}),
    ...(event.policyKind ? { policyKind: event.policyKind } : {}),
    ...(event.routeOutcome ? { routeOutcome: event.routeOutcome } : {}),
    ...(event.stopTurnBehavior ? { stopTurnBehavior: event.stopTurnBehavior } : {}),
    ...(event.taskControl ? { taskControl: cloneTaskControlSnapshot(event.taskControl) } : {}),
    ...(event.finderExecutionReport ? {
      finderExecutionReport: cloneFinderExecutionReport(event.finderExecutionReport)
    } : {})
  };
}
