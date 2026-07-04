import { describe, expect, it } from "vitest";
import { createTurnReplayStore } from "./turn-replay-store";

function recordPwdStarted(store: ReturnType<typeof createTurnReplayStore>) {
  store.recordComputerUseEvent({
    type: "started",
    command: "pwd",
    risk: {
      level: "low",
      reason: "Read-only terminal command.",
      requiresApproval: false
    }
  });
}

describe("createTurnReplayStore", () => {
  it("summarizes the latest Computer Use turn with the latest task event", () => {
    const store = createTurnReplayStore();

    store.startTurn();
    recordPwdStarted(store);
    store.recordComputerUseEvent({
      type: "app_activated",
      appName: "Ghostty"
    });
    store.recordTaskEvent({
      status: "executing",
      message: "Risk low: Read-only terminal command."
    });
    store.recordComputerUseEvent({ type: "typing", command: "pwd" });
    store.recordTaskEvent({ status: "executing", message: "Typing command in Ghostty." });
    store.recordTaskEvent({ status: "executing", message: "Submitted command with enter." });
    store.recordComputerUseEvent({
      type: "completed",
      command: "pwd",
      summary: "Command submitted to Ghostty."
    });
    store.recordTaskEvent({ status: "completed", message: "Command submitted to Ghostty." });

    expect(store.getReplay()).toMatchObject({
      transcript: {
        command: "pwd",
        risk: { level: "low" },
        targetApp: "Ghostty",
        outcome: "completed"
      },
      latestTaskEvent: { status: "completed", message: "Command submitted to Ghostty." }
    });
  });

  it("keeps only the newest turn after reset", () => {
    const store = createTurnReplayStore();

    store.startTurn();
    store.recordTaskEvent({ status: "completed", message: "old turn" });
    store.startTurn();
    store.recordTaskEvent({ status: "failed", message: "new turn" });

    expect(store.getReplay()?.latestTaskEvent).toEqual({ status: "failed", message: "new turn" });
  });

  it("marks the transcript failed when the task timeline fails before raw completion", () => {
    const store = createTurnReplayStore();

    store.startTurn();
    recordPwdStarted(store);
    store.recordTaskEvent({
      status: "failed",
      message: "Accessibility permission is required."
    });

    expect(store.getReplay()?.transcript.outcome).toBe("failed");
  });

  it("keeps approval state across tool lifecycle events", () => {
    const store = createTurnReplayStore();

    store.startTurn();
    store.recordComputerUseEvent({
      type: "tool_call",
      command: "在 Ghostty 执行 pwd",
      status: "planned"
    });
    store.recordTaskEvent({
      status: "planned",
      command: "在 Ghostty 执行 pwd"
    });
    store.recordComputerUseEvent({
      type: "approval_decision",
      command: "在 Ghostty 执行 pwd",
      decision: "bypassed"
    });
    store.recordComputerUseEvent({
      type: "tool_result",
      command: "在 Ghostty 执行 pwd",
      status: "completed"
    });
    store.recordTaskEvent({
      status: "completed",
      message: "Ghostty command completed.",
      command: "在 Ghostty 执行 pwd"
    });

    expect(store.getReplay()).toMatchObject({
      transcript: {
        outcome: "completed",
        approvalRequired: true,
        approvalState: "bypassed"
      },
      latestTaskEvent: {
        status: "completed",
        message: "Ghostty command completed.",
        command: "在 Ghostty 执行 pwd"
      }
    });
  });

  it("notifies a subscriber whenever replay state changes", () => {
    const updates: unknown[] = [];
    const store = createTurnReplayStore({
      onReplayChanged: (replay) => {
        updates.push(replay);
      }
    });

    store.startTurn();
    recordPwdStarted(store);
    store.recordTaskEvent({
      status: "executing",
      message: "Typing command in Ghostty."
    });

    expect(updates).toHaveLength(3);
    expect(updates[0]).toMatchObject({
      transcript: {
        approvalRequired: false,
        outcome: "running"
      }
    });
    expect(updates[2]).toMatchObject({
      transcript: {
        command: "pwd"
      },
      latestTaskEvent: {
        status: "executing",
        message: "Typing command in Ghostty."
      }
    });
  });
});
