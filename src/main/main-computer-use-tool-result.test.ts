import { describe, expect, it } from "vitest";

import {
  createToolResult,
  createToolResultFromTaskEvent,
  isSameComputerUseToolIdentity
} from "./main-computer-use-tool-result";
import type { ComputerUseTaskEvent } from "./task-control/task-event-view";

describe("main Computer Use tool result helpers", () => {
  it("matches active tool calls by turn and tool id", () => {
    const identity = { turnId: "turn-1", toolCallId: "tool-1" };

    expect(isSameComputerUseToolIdentity(identity, identity)).toBe(true);
    expect(isSameComputerUseToolIdentity({ ...identity }, identity)).toBe(true);
    expect(isSameComputerUseToolIdentity({ turnId: "turn-2", toolCallId: "tool-1" }, identity)).toBe(false);
    expect(isSameComputerUseToolIdentity(null, identity)).toBe(false);
  });

  it("maps terminal Computer Use events to assistant tool results", () => {
    expect(createToolResultFromTaskEvent({
      type: "completed",
      summary: "Done"
    } as ComputerUseTaskEvent)).toEqual({
      status: "completed",
      summary: "Done",
      evidence: {
        summary: "Computer Use route completed with replayed orchestration events."
      }
    });

    expect(createToolResultFromTaskEvent({
      type: "verification_failed",
      stage: "after",
      reason: "Window did not update"
    } as ComputerUseTaskEvent)).toEqual({
      status: "failed",
      summary: "Window did not update",
      evidence: {
        summary: "Computer Use route stopped during after verification."
      }
    });

    expect(createToolResultFromTaskEvent({
      type: "action_verified",
      actionType: "command_completion",
      status: "needs_user_confirmation",
      reason: "Completion marker was not observed."
    } as ComputerUseTaskEvent)).toEqual({
      status: "failed",
      summary: "Completion marker was not observed.",
      evidence: {
        summary: "Computer Use verification stopped for explicit user confirmation."
      }
    });

    expect(createToolResultFromTaskEvent({
      type: "approval_required",
      command: "unsupported instruction",
      risk: {
        level: "blocked",
        reason: "Terminal input is not an executable supported command.",
        requiresApproval: true
      }
    } as ComputerUseTaskEvent)).toEqual({
      status: "blocked",
      summary: "Terminal input is not an executable supported command.",
      evidence: {
        summary: "Computer Use route was blocked before execution."
      }
    });

    expect(createToolResultFromTaskEvent({ type: "observing", message: "Watching" } as ComputerUseTaskEvent))
      .toBeUndefined();
  });

  it("creates direct assistant tool results with matching evidence summaries", () => {
    expect(createToolResult("blocked", "Permission missing")).toEqual({
      status: "blocked",
      summary: "Permission missing",
      evidence: {
        summary: "Permission missing"
      }
    });
  });

  it("projects Finder partial results without copying absolute paths or raw errors into summary", () => {
    const finderExecutionReport = {
      schemaVersion: 1 as const,
      outcome: "partial" as const,
      counts: { planned: 5, completed: 2, failed: 1, skipped: 0, notRun: 2 },
      completedItems: [{
        operationId: "finder-op-0001",
        kind: "create_folder" as const,
        destinationRelativePath: "Documents"
      }],
      failedItems: [{
        operationId: "finder-op-0003",
        kind: "move_file" as const,
        sourceRelativePath: "photo.png",
        destinationRelativePath: "Images/photo.png",
        failureCode: "collision" as const
      }],
      omittedItems: { completed: 1, failed: 0 }
    };
    const result = createToolResultFromTaskEvent({
      type: "verification_failed",
      stage: "file_operation",
      reason: "private failure at /Users/tester/token=secret",
      finderExecutionReport
    } as ComputerUseTaskEvent);

    expect(result).toMatchObject({
      status: "failed",
      summary: "Finder plan partially completed: 2 completed, 1 failed, 0 skipped, 2 not run (5 planned).",
      finderExecutionReport
    });
    expect(JSON.stringify(result)).not.toContain("/Users/tester");
    expect(JSON.stringify(result)).not.toContain("token=secret");
    finderExecutionReport.failedItems[0].destinationRelativePath = "mutated";
    expect(result?.finderExecutionReport?.failedItems[0].destinationRelativePath)
      .toBe("Images/photo.png");
  });
});
