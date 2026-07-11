import { describe, expect, it } from "vitest";
import {
  createPetAttentionNotice,
  createPetAttentionRequestForTask,
  readPetAttentionRequest
} from "./pet-attention";

describe("pet attention privacy contract", () => {
  it("accepts only a bounded kind and execution id", () => {
    expect(readPetAttentionRequest({
      kind: "approval",
      executionId: "execution-1"
    })).toEqual({
      kind: "approval",
      executionId: "execution-1"
    });
    expect(readPetAttentionRequest({
      kind: "failure",
      executionId: "execution-1",
      message: "rm -rf /Users/example/secret.txt"
    })).toBeNull();
    expect(readPetAttentionRequest({
      kind: "failure",
      executionId: "x".repeat(161)
    })).toBeNull();
  });

  it("uses fixed metadata-only copy for every notification kind", () => {
    const sensitiveMarkers = [
      "private-page.example",
      "/Users/example/secret.txt",
      "rm -rf"
    ];

    for (const kind of ["approval", "completed", "failure", "long-running"] as const) {
      const notice = createPetAttentionNotice({ kind, executionId: "execution-1" });
      for (const marker of sensitiveMarkers) {
        expect(`${notice.title} ${notice.body}`).not.toContain(marker);
      }
      expect(notice.title.length).toBeGreaterThan(0);
      expect(notice.body.length).toBeGreaterThan(0);
    }
  });

  it("maps Task Control state to approval, terminal, and long-running attention", () => {
    expect(createPetAttentionRequestForTask({
      executionId: "execution-1",
      phase: "approval",
      status: "approval_required"
    })).toEqual({ kind: "approval", executionId: "execution-1" });
    expect(createPetAttentionRequestForTask({
      executionId: "execution-1",
      phase: "terminal",
      status: "completed"
    })).toEqual({ kind: "completed", executionId: "execution-1" });
    expect(createPetAttentionRequestForTask({
      executionId: "execution-1",
      phase: "terminal",
      status: "blocked"
    })).toEqual({ kind: "failure", executionId: "execution-1" });
    expect(createPetAttentionRequestForTask({
      executionId: "execution-1",
      phase: "executing",
      status: "executing",
      longRunning: true
    })).toEqual({ kind: "long-running", executionId: "execution-1" });
    expect(createPetAttentionRequestForTask({
      executionId: "execution-1",
      phase: "executing",
      status: "executing"
    })).toBeNull();
  });
});
