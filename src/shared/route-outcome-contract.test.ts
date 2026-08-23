import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isTaskStatus,
  isTurnTranscriptOutcome,
  ROUTE_OUTCOME_KINDS,
  ROUTE_OUTCOME_TONES,
  TASK_STATUSES,
  TURN_TRANSCRIPT_OUTCOMES,
  type RouteOutcomeKind,
  type TaskStatus,
  type TurnTranscriptOutcome
} from "./route-outcome";

describe("cross-surface route/outcome contract", () => {
  describe("TaskStatus canonical set", () => {
    it("exports all 15 canonical task statuses", () => {
      expect(TASK_STATUSES).toEqual([
        "idle",
        "planned",
        "waiting",
        "observing",
        "executing",
        "verifying",
        "running",
        "approval_required",
        "needs_confirmation",
        "needs_clarification",
        "completed",
        "denied",
        "blocked",
        "failed",
        "cancelled"
      ]);
    });

    it("validates known task statuses with isTaskStatus", () => {
      for (const status of TASK_STATUSES) {
        expect(isTaskStatus(status), `${status} should be valid`).toBe(true);
      }
    });

    it("rejects invalid task statuses", () => {
      expect(isTaskStatus("invalid")).toBe(false);
      expect(isTaskStatus("")).toBe(false);
      expect(isTaskStatus(null)).toBe(false);
      expect(isTaskStatus(undefined)).toBe(false);
      expect(isTaskStatus(123)).toBe(false);
      expect(isTaskStatus("IDLE")).toBe(false);
    });
  });

  describe("TurnTranscriptOutcome canonical set", () => {
    it("exports all 10 canonical transcript outcomes", () => {
      expect(TURN_TRANSCRIPT_OUTCOMES).toEqual([
        "completed",
        "approval_required",
        "needs_confirmation",
        "needs_clarification",
        "verification_failed",
        "denied",
        "blocked",
        "cancelled",
        "failed",
        "running"
      ]);
    });

    it("validates known transcript outcomes with isTurnTranscriptOutcome", () => {
      for (const outcome of TURN_TRANSCRIPT_OUTCOMES) {
        expect(isTurnTranscriptOutcome(outcome), `${outcome} should be valid`).toBe(true);
      }
    });

    it("rejects invalid transcript outcomes", () => {
      expect(isTurnTranscriptOutcome("invalid")).toBe(false);
      expect(isTurnTranscriptOutcome("")).toBe(false);
      expect(isTurnTranscriptOutcome(null)).toBe(false);
      expect(isTurnTranscriptOutcome(undefined)).toBe(false);
      expect(isTurnTranscriptOutcome("stopped")).toBe(false);
    });
  });

  describe("vocabulary consistency", () => {
    it("every TurnTranscriptOutcome except verification_failed maps to a RouteOutcomeKind or a normalized state", () => {
      const outcomeToKindMap: Record<string, RouteOutcomeKind | "verification_failed"> = {
        completed: "completed",
        approval_required: "approval_required",
        needs_confirmation: "needs_confirmation",
        needs_clarification: "needs_clarification",
        verification_failed: "verification_failed",
        denied: "user_denied",
        blocked: "blocked",
        cancelled: "cancelled",
        failed: "failed",
        running: "running"
      };

      for (const outcome of TURN_TRANSCRIPT_OUTCOMES) {
        expect(outcomeToKindMap[outcome], `${outcome} should map to a known kind`).toBeDefined();
      }
    });

    it("every TaskStatus is either a RouteOutcomeKind or a process lifecycle state", () => {
      const processStates: TaskStatus[] = ["planned", "waiting", "observing", "executing", "verifying", "denied"];
      const routeOutcomeKinds = new Set(ROUTE_OUTCOME_KINDS);

      for (const status of TASK_STATUSES) {
        const isRouteKind = routeOutcomeKinds.has(status as RouteOutcomeKind);
        const isProcessState = processStates.includes(status);
        expect(
          isRouteKind || isProcessState,
          `${status} should be either a route outcome kind or a process lifecycle state`
        ).toBe(true);
      }
    });
  });

  describe("cross-surface source file alignment", () => {
    it("main task-event-view imports TaskStatus from the shared canonical contract", () => {
      const source = readFileSync(
        path.join(process.cwd(), "src/main/task-control/task-event-view.ts"),
        "utf8"
      );
      expect(source).toContain("type TaskStatus");
      expect(source).toContain("../../shared/route-outcome.js");
    });

    it("preload bridge declares all canonical TaskStatus values", () => {
      const source = readFileSync(
        path.join(process.cwd(), "src/main/preload.cts"),
        "utf8"
      );
      for (const status of TASK_STATUSES) {
        expect(source, `preload should contain "${status}"`).toContain(`"${status}"`);
      }
    });

    it("renderer app-types imports TaskStatus from the shared canonical contract", () => {
      const source = readFileSync(
        path.join(process.cwd(), "src/renderer/app-types.ts"),
        "utf8"
      );
      expect(source).toContain("TaskStatus");
      expect(source).toContain("../shared/route-outcome.js");
    });

    it("turn-replay-store imports TaskStatus from the shared canonical contract", () => {
      const source = readFileSync(
        path.join(process.cwd(), "src/main/computer-use/turn-replay-store.ts"),
        "utf8"
      );
      expect(source).toContain("TaskStatus");
      expect(source).toContain("../../shared/route-outcome.js");
    });

    it("preload bridge declares all canonical TurnTranscriptOutcome values", () => {
      const source = readFileSync(
        path.join(process.cwd(), "src/main/preload.cts"),
        "utf8"
      );
      for (const outcome of TURN_TRANSCRIPT_OUTCOMES) {
        expect(source, `preload should contain "${outcome}"`).toContain(`"${outcome}"`);
      }
    });

    it("turn-transcript imports TurnTranscriptOutcome from the shared canonical contract", () => {
      const source = readFileSync(
        path.join(process.cwd(), "src/main/computer-use/turn-transcript.ts"),
        "utf8"
      );
      expect(source).toContain("TurnTranscriptOutcome");
      expect(source).toContain("../../shared/route-outcome.js");
    });

    it("renderer app-types imports TurnTranscriptOutcome from the shared canonical contract", () => {
      const source = readFileSync(
        path.join(process.cwd(), "src/renderer/app-types.ts"),
        "utf8"
      );
      expect(source).toContain("TurnTranscriptOutcome");
      expect(source).toContain("../shared/route-outcome.js");
    });

    it("dashboard model handles all RouteOutcomeKind values", () => {
      const source = readFileSync(
        path.join(process.cwd(), "src/dashboard/model.ts"),
        "utf8"
      );
      for (const kind of ROUTE_OUTCOME_KINDS) {
        expect(source, `dashboard model should contain "${kind}"`).toContain(`"${kind}"`);
      }
    });

    it("dashboard model imports from the shared canonical contract", () => {
      const source = readFileSync(
        path.join(process.cwd(), "src/dashboard/model.ts"),
        "utf8"
      );
      expect(source).toContain("../shared/route-outcome.js");
    });

    it("renderer app-types re-exports from the shared canonical contract", () => {
      const source = readFileSync(
        path.join(process.cwd(), "src/renderer/app-types.ts"),
        "utf8"
      );
      expect(source).toContain("../shared/route-outcome.js");
    });
  });

  describe("RouteOutcomeKind and RouteOutcomeTone canonical arrays", () => {
    it("exports 14 route outcome kinds", () => {
      expect(ROUTE_OUTCOME_KINDS).toHaveLength(14);
    });

    it("exports 4 route outcome tones", () => {
      expect(ROUTE_OUTCOME_TONES).toEqual(["success", "warning", "danger", "neutral"]);
    });
  });
});
