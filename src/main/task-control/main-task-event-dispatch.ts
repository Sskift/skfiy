import type { AssistantComputerUseToolResult } from "../assistant-computer-use-executor.js";
import { createToolResultFromTaskEvent } from "../main-computer-use-tool-result.js";
import type { ExecutableCommandRoute } from "../task-routing.js";
import type { FinderPlanPreview } from "../orchestrator/finder-task.js";
import {
  createTaskEvent,
  withRouteTaskEventMetadata,
  type ComputerUseTaskEvent,
  type ManualMode,
  type TaskEvent
} from "./task-event-view.js";

export interface ComputerUseTaskEventApprovalRequest {
  command: string;
  gate: "action-plan" | "finder-plan";
  approvedPlanPreview?: FinderPlanPreview;
  reason: string;
}

export interface ComputerUseTaskEventDispatch {
  approvalRequest?: ComputerUseTaskEventApprovalRequest;
  taskStatus: TaskEvent;
  toolResult?: AssistantComputerUseToolResult;
}

export function createComputerUseTaskEventDispatch({
  actionApproved,
  command,
  event,
  finderPlanApproved,
  mode,
  route
}: {
  actionApproved: boolean;
  command: string;
  event: ComputerUseTaskEvent;
  finderPlanApproved: boolean;
  mode: ManualMode;
  route: ExecutableCommandRoute;
}): ComputerUseTaskEventDispatch {
  const taskStatus = event.type === "approval_required"
    && event.risk.level !== "blocked"
    && actionApproved
    ? createSatisfiedApprovalTaskEvent(event, mode)
    : createSafeTaskEvent(event, mode, route);

  return {
    ...readComputerUseTaskEventApprovalRequest({ actionApproved, command, event, finderPlanApproved }),
    taskStatus: withRouteTaskEventMetadata(taskStatus, route),
    toolResult: createToolResultFromTaskEvent(event)
  };
}

function createSafeTaskEvent(
  event: ComputerUseTaskEvent,
  mode: ManualMode,
  route: ExecutableCommandRoute
): TaskEvent {
  if (route.kind === "chrome" && event.type === "completed") {
    return {
      status: "completed",
      message: "Chrome page action completed; verification evidence is available in replay.",
      ...("command" in event ? { command: event.command } : {})
    };
  }
  return createTaskEvent(event, mode);
}

function createSatisfiedApprovalTaskEvent(
  event: Extract<ComputerUseTaskEvent, { type: "approval_required" }>,
  mode: ManualMode
): TaskEvent {
  const prefix = mode === "quiet" ? "Quiet mode: " : "";
  return {
    status: "executing",
    message: `${prefix}Approval satisfied (${event.risk.level}): ${event.risk.reason}`,
    command: "command" in event ? event.command : `监督 tmux ${event.sessionName}`
  };
}

function readComputerUseTaskEventApprovalRequest({
  actionApproved,
  command,
  event,
  finderPlanApproved
}: {
  actionApproved: boolean;
  command: string;
  event: ComputerUseTaskEvent;
  finderPlanApproved: boolean;
}): Pick<ComputerUseTaskEventDispatch, "approvalRequest"> {
  if (event.type === "approval_required" && event.risk.level !== "blocked" && !actionApproved) {
    return {
      approvalRequest: {
        command: "command" in event ? event.command : command,
        gate: "action-plan",
        reason: event.risk.reason
      }
    };
  }

  if (event.type === "plan_confirmation_required" && !finderPlanApproved) {
    return {
      approvalRequest: {
        command,
        gate: "finder-plan",
        approvedPlanPreview: event.preview,
        reason: event.reason
      }
    };
  }

  return {};
}
