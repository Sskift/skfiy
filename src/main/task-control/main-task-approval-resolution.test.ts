import { describe, expect, it, vi } from "vitest";

import { runClaimedTaskApprovalContinuation } from "./main-task-approval-resolution";

describe("claimed Task Control approval continuation", () => {
  it("announces the claimed approval before continuing exactly once", async () => {
    const calls: string[] = [];
    const finishFailure = vi.fn();

    await expect(runClaimedTaskApprovalContinuation({
      announceClaimed: () => calls.push("announced"),
      continueTask: async () => {
        calls.push("continued");
      },
      finishFailure
    })).resolves.toEqual({ status: "continued" });

    expect(calls).toEqual(["announced", "continued"]);
    expect(finishFailure).not.toHaveBeenCalled();
  });

  it.each(["announce", "continue"] as const)(
    "terminalizes a claimed approval when %s fails",
    async (failureStage) => {
      const failure = new Error(`${failureStage} failed`);
      const finishFailure = vi.fn();

      await expect(runClaimedTaskApprovalContinuation({
        announceClaimed: () => {
          if (failureStage === "announce") throw failure;
        },
        continueTask: async () => {
          if (failureStage === "continue") throw failure;
        },
        finishFailure
      })).resolves.toEqual({ status: "failed" });

      expect(finishFailure).toHaveBeenCalledTimes(1);
      expect(finishFailure).toHaveBeenCalledWith(failure);
    }
  );

  it("does not retry continuation after the failure terminalizer settles", async () => {
    const continueTask = vi.fn(async () => {
      throw new Error("continuation failed");
    });
    const finishFailure = vi.fn(async () => undefined);

    await runClaimedTaskApprovalContinuation({
      announceClaimed: () => undefined,
      continueTask,
      finishFailure
    });

    expect(continueTask).toHaveBeenCalledTimes(1);
    expect(finishFailure).toHaveBeenCalledTimes(1);
  });
});
