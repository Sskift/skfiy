import type {
  AssistantComputerUseTerminalStatus,
  AssistantComputerUseToolIdentity,
  AssistantComputerUseToolResult
} from "./assistant-computer-use-executor.js";
import type { ComputerUseTaskEvent } from "./task-control/task-event-view.js";
import {
  cloneFinderExecutionReport,
  type FinderExecutionReport
} from "../shared/finder-execution-report.js";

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
    const finderExecutionReport = "finderExecutionReport" in event
      ? event.finderExecutionReport
      : undefined;
    return {
      status: "completed",
      summary: finderExecutionReport
        ? formatFinderExecutionReportSummary(finderExecutionReport)
        : event.summary,
      evidence: {
        summary: "Computer Use route completed with replayed orchestration events."
      },
      ...(finderExecutionReport ? {
        finderExecutionReport: cloneFinderExecutionReport(finderExecutionReport)
      } : {})
    };
  }

  if (event.type === "cancelled") {
    return {
      status: "cancelled",
      summary: formatFinderExecutionReportSummary(event.finderExecutionReport),
      evidence: {
        summary: "Finder Stop finalized the current atomic operation before closing the route."
      },
      finderExecutionReport: cloneFinderExecutionReport(event.finderExecutionReport)
    };
  }

  if (event.type === "verification_failed") {
    const finderExecutionReport = "finderExecutionReport" in event
      ? event.finderExecutionReport
      : undefined;
    return {
      status: "failed",
      summary: finderExecutionReport
        ? formatFinderExecutionReportSummary(finderExecutionReport)
        : event.reason ?? "Computer Use action verification needs review.",
      evidence: {
        summary: `Computer Use route stopped during ${event.stage} verification.`
      },
      ...(finderExecutionReport ? {
        finderExecutionReport: cloneFinderExecutionReport(finderExecutionReport)
      } : {})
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

export function formatFinderExecutionReportSummary(report: FinderExecutionReport): string {
  const { completed, failed, notRun, planned, skipped } = report.counts;
  const label = report.outcome === "completed"
    ? "Finder plan completed"
    : report.outcome === "partial"
      ? "Finder plan partially completed"
      : "Finder plan failed";
  return `${label}: ${completed} completed, ${failed} failed, ${skipped} skipped, ${notRun} not run (${planned} planned).`;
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
