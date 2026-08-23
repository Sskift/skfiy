import type { ComputerUseCommandRoute, PendingApproval } from "../main-pending-approval.js";
import type { AssistantComputerUseToolResult } from "../assistant-computer-use-executor.js";
import { formatFinderExecutionReportSummary } from "../main-computer-use-tool-result.js";
import { createStopTurnTaskEvent } from "./main-route-task-events.js";
import type { TaskEvent } from "./task-event-view.js";
import type { ExecutableCommandRoute } from "../task-routing.js";
import {
  cloneFinderExecutionReport,
  type FinderExecutionReport
} from "../../shared/finder-execution-report.js";
import type {
  TaskControlSideEffectState,
  TaskControlSnapshot
} from "../../shared/task-control.js";

export const STOP_TASK_MESSAGE = "Task stopped.";

export type StopTaskEventDelivery = "turn-replay" | "transient";

export interface StopTaskEventDecision {
  cancellationReason: string;
  delivery: StopTaskEventDelivery;
  event: TaskEvent;
  route: ComputerUseCommandRoute | null;
}

export interface CreateStopTaskEventDecisionOptions {
  activeRoute: ComputerUseCommandRoute | null;
  message?: string;
  pendingApproval: PendingApproval | null;
}

export interface FinalizedFinderStopDecision {
  event: TaskEvent;
  sideEffectState: TaskControlSideEffectState;
  toolResult: AssistantComputerUseToolResult;
}

export function createStopTaskEventDecision({
  activeRoute,
  message = STOP_TASK_MESSAGE,
  pendingApproval
}: CreateStopTaskEventDecisionOptions): StopTaskEventDecision {
  const route = pendingApproval?.route ?? activeRoute;

  return {
    cancellationReason: message,
    delivery: route ? "turn-replay" : "transient",
    event: createStopTurnTaskEvent(route, message),
    route
  };
}

export function shouldDeferFinderStopFinalization({
  activeRoute,
  hasActiveTaskController,
  taskControl
}: {
  activeRoute: ComputerUseCommandRoute | null;
  hasActiveTaskController: boolean;
  taskControl: Pick<TaskControlSnapshot, "phase" | "sideEffectState"> | null;
}): boolean {
  return activeRoute?.kind === "finder"
    && hasActiveTaskController
    && (taskControl?.phase === "executing" || taskControl?.phase === "verifying")
    && taskControl.sideEffectState !== "none";
}

export function createFinalizedFinderStopDecision({
  report,
  route
}: {
  report: FinderExecutionReport;
  route: Extract<ExecutableCommandRoute, { kind: "finder" }>;
}): FinalizedFinderStopDecision {
  const summary = formatFinderExecutionReportSummary(report);
  const message = `Task stopped. ${summary}`;
  const event = createStopTurnTaskEvent(route, message);
  const finderExecutionReport = cloneFinderExecutionReport(report);
  const sideEffectState = readFinalizedFinderStopSideEffectState(report);

  return {
    event: {
      ...event,
      finderExecutionReport
    },
    sideEffectState,
    toolResult: {
      status: "cancelled",
      summary,
      evidence: {
        summary: "Finder Stop completed after the current atomic file operation was finalized."
      },
      finderExecutionReport: cloneFinderExecutionReport(report)
    }
  };
}

function readFinalizedFinderStopSideEffectState(
  report: FinderExecutionReport
): TaskControlSideEffectState {
  return report.counts.completed > 0
    || report.failedItems.some((item) => item.failureCode === "cleanup_incomplete")
    ? "occurred"
    : "none";
}
