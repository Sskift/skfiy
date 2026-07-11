import { describe, expect, it } from "vitest";

import {
  createToolResult,
  createToolResultFromTaskEvent,
  isSameComputerUseToolIdentity
} from "./main-computer-use-tool-result";
import type { ComputerUseTaskEvent } from "./task-event-view";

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
});
