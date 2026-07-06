import { describe, expect, it } from "vitest";
import {
  createAssistantComputerUseExecutor,
  type AssistantComputerUseToolCall
} from "./assistant-computer-use-executor";
import { createRuntimeSnapshotFromReplay } from "./runtime-snapshot";
import { createTurnReplayStore } from "./computer-use/turn-replay-store";

describe("assistant-owned Computer Use executor", () => {
  const route = {
    kind: "ghostty",
    bundleId: "com.mitchellh.ghostty"
  } as const;
  const toolIdentity = {
    turnId: "turn-agent-1",
    toolCallId: "turn-agent-1-tool-1"
  } as const;
  const baseToolCall = {
    ...toolIdentity,
    command: "在 Ghostty 执行 pwd",
    route,
    createdAt: "2026-06-22T10:00:00.000Z"
  };

  it("preserves the same turn/tool continuation through approval denial", () => {
    const executor = createAssistantComputerUseExecutor();

    expect(executor.planToolCall(baseToolCall)).toMatchObject({
      ...toolIdentity,
      command: baseToolCall.command,
      route,
      status: "planned"
    });

    expect(executor.requireApproval({
      ...toolIdentity,
      reason: "Ghostty command requires approval."
    })).toMatchObject({
      ...toolIdentity,
      status: "approval_required",
      approval: {
        state: "required",
        reason: "Ghostty command requires approval."
      }
    });

    const denied = executor.resumeApproval({
      ...toolIdentity,
      decision: "denied",
      reason: "User denied this terminal command."
    });

    expect(denied).toMatchObject({
      ...toolIdentity,
      command: baseToolCall.command,
      route,
      status: "denied",
      approval: {
        state: "denied",
        reason: "User denied this terminal command."
      },
      result: {
        status: "denied",
        summary: "User denied this terminal command."
      }
    });
    expect(executor.getPendingApproval(toolIdentity)).toBeUndefined();
  });

  it("resumes approval to completion without starting a new command route", () => {
    const executor = createAssistantComputerUseExecutor();

    executor.planToolCall(baseToolCall);
    executor.requireApproval({
      ...toolIdentity,
      reason: "Terminal command requires approval."
    });

    const completed = executor.resumeApproval({
      ...toolIdentity,
      decision: "approved",
      result: {
        status: "completed",
        summary: "Ghostty command completed."
      }
    });

    expect(completed).toMatchObject({
      ...toolIdentity,
      command: baseToolCall.command,
      route,
      status: "completed",
      approval: {
        state: "approved"
      },
      result: {
        status: "completed",
        summary: "Ghostty command completed."
      }
    } satisfies Partial<AssistantComputerUseToolCall>);
  });

  it("records cancellation and approval bypass state for the same tool identity", () => {
    const executor = createAssistantComputerUseExecutor();

    executor.planToolCall(baseToolCall);
    executor.bypassApproval({
      ...toolIdentity,
      reason: "Local validation bypass enabled."
    });
    const cancelled = executor.cancelToolCall({
      ...toolIdentity,
      reason: "User pressed stop."
    });

    expect(cancelled).toMatchObject({
      ...toolIdentity,
      status: "cancelled",
      approval: {
        state: "bypassed",
        reason: "Local validation bypass enabled."
      },
      result: {
        status: "cancelled",
        summary: "User pressed stop."
      }
    });
  });

  it("records bypass, running, and completion state without changing tool identity", () => {
    const executor = createAssistantComputerUseExecutor();

    executor.planToolCall(baseToolCall);
    expect(executor.bypassApproval({
      ...toolIdentity,
      reason: "Default approval bypass enabled for local validation."
    })).toMatchObject({
      ...toolIdentity,
      status: "running",
      approval: {
        state: "bypassed",
        reason: "Default approval bypass enabled for local validation."
      }
    });

    expect(executor.completeToolCall({
      ...toolIdentity,
      result: {
        status: "completed",
        summary: "Ghostty command completed."
      }
    })).toMatchObject({
      ...toolIdentity,
      status: "completed",
      approval: {
        state: "bypassed"
      },
      result: {
        status: "completed",
        summary: "Ghostty command completed."
      }
    });
  });

  it("exposes approval state in runtime snapshots", () => {
    const replayStore = createTurnReplayStore();
    const executor = createAssistantComputerUseExecutor({ replayStore });

    executor.planToolCall(baseToolCall);
    executor.requireApproval({
      ...toolIdentity,
      reason: "Ghostty command requires approval."
    });

    expect(createRuntimeSnapshotFromReplay({
      replay: replayStore.getReplay(),
      observedAt: "2026-06-22T10:00:01.000Z"
    })).toMatchObject({
      currentTurn: {
        state: "approval_required",
        command: baseToolCall.command,
        approvalRequired: true,
        approvalState: "required"
      }
    });
  });
});
