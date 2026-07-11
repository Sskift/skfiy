import type {
  AssistantComputerUseTerminalStatus,
  AssistantComputerUseToolIdentity,
  AssistantComputerUseToolResult
} from "./assistant-computer-use-executor.js";
import type { ComputerUseTaskEvent } from "./task-event-view.js";

export function isSameComputerUseToolIdentity(
  left: AssistantComputerUseToolIdentity | null,
  right: AssistantComputerUseToolIdentity
): boolean {
  return Boolean(left && left.turnId === right.turnId && left.toolCallId === right.toolCallId);
}

export function createToolResultFromTaskEvent(event: ComputerUseTaskEvent): AssistantComputerUseToolResult | undefined {
  if (event.type === "approval_required" && event.risk.level === "blocked") {
    return {
      status: "blocked",
      summary: event.risk.reason,
      evidence: {
        summary: "Computer Use route was blocked before execution."
      }
    };
  }

  if (event.type === "completed") {
    return {
      status: "completed",
      summary: event.summary,
      evidence: {
        summary: "Computer Use route completed with replayed orchestration events."
      }
    };
  }

  if (event.type === "verification_failed") {
    return {
      status: "failed",
      summary: event.reason ?? "Computer Use action verification needs review.",
      evidence: {
        summary: `Computer Use route stopped during ${event.stage} verification.`
      }
    };
  }

  if (event.type === "action_verified" && event.status !== "passed") {
    return {
      status: "failed",
      summary: event.reason ?? "Computer Use action verification needs review.",
      evidence: {
        summary: event.status === "needs_user_confirmation"
          ? "Computer Use verification stopped for explicit user confirmation."
          : "Computer Use action verification failed."
      }
    };
  }

  return undefined;
}

export function createToolResult(
  status: AssistantComputerUseTerminalStatus,
  summary: string
): AssistantComputerUseToolResult {
  return {
    status,
    summary,
    evidence: {
      summary
    }
  };
}
