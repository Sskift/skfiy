import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import fixture from "./route-outcome-schema.fixture.json";
import {
  readRouteOutcome,
  ROUTE_OUTCOME_KINDS,
  ROUTE_OUTCOME_TONES,
  TASK_STATUSES,
  TURN_TRANSCRIPT_OUTCOMES,
  type RouteOutcomeInput,
  type RouteOutcomeKind
} from "./route-outcome";

/**
 * Contract drift guard for the canonical route/outcome vocabulary.
 *
 * Three independent guards:
 *   1. The checked-in JSON fixture must match the live canonical exports,
 *      so vocabulary additions land in the snapshot in the same change.
 *   2. The generated CJS mirror (preload-contract-generated.cts) must carry
 *      arrays identical to the canonical source (freshness guard).
 *   3. Every RouteOutcome produced by readRouteOutcome must expose exactly
 *      the contracted fields with values inside their canonical domains.
 */

const ROUTE_OUTCOME_REQUIRED_FIELDS = [
  "kind",
  "title",
  "value",
  "detail",
  "tone",
  "source",
  "routeLabel",
  "state"
] as const;

/**
 * One input per RouteOutcomeKind so the shape guard exercises every branch
 * of readRouteOutcome.
 */
const OUTCOME_INPUTS: Record<RouteOutcomeKind, RouteOutcomeInput> = {
  idle: { currentTurn: {} },
  running: {
    currentTurn: { state: "executing", route: "chrome", latestMessage: "Working." }
  },
  approval_required: {
    currentTurn: { state: "approval_required", route: "finder", latestMessage: "Review needed." }
  },
  needs_confirmation: {
    currentTurn: { state: "needs_confirmation", route: "finder", latestMessage: "Confirm plan." }
  },
  needs_clarification: {
    currentTurn: { state: "needs_clarification", route: "visible-app", latestMessage: "Clarify target." }
  },
  app_policy_denied: {
    currentTurn: { state: "app_policy_denied", route: "finder", latestMessage: "Denied by app policy." }
  },
  chrome_host_policy_denied: {
    currentTurn: {
      state: "chrome_host_policy_denied",
      route: "chrome",
      latestMessage: "Chrome host policy blocked this approved task."
    }
  },
  user_denied: {
    currentTurn: { state: "user_denied", route: "ghostty", latestMessage: "User declined." }
  },
  blocked: {
    currentTurn: { state: "blocked", route: "finder", latestMessage: "Route blocked." }
  },
  cancelled: {
    currentTurn: { state: "cancelled", route: "chrome", latestMessage: "User cancelled." }
  },
  stopped: {
    currentTurn: {
      state: "cancelled",
      route: "chrome",
      stopTurnBehavior: { afterStatus: "cancelled", afterMessage: "Task stopped." }
    }
  },
  failed: {
    currentTurn: { state: "failed", route: "chrome", latestMessage: "Error occurred." }
  },
  completed: {
    currentTurn: { state: "completed", route: "chrome", latestMessage: "Done." }
  },
  unknown: {
    currentTurn: { state: "mystery_state", route: "chrome", latestMessage: "Unrecognized state." }
  }
};

describe("route/outcome contract drift guard", () => {
  describe("schema fixture matches the live canonical exports", () => {
    it("pins the schema version", () => {
      expect(fixture.schemaVersion).toBe(1);
    });

    it("fixture taskStatuses matches TASK_STATUSES (15 values)", () => {
      expect(fixture.taskStatuses).toHaveLength(15);
      expect(fixture.taskStatuses).toEqual([...TASK_STATUSES]);
    });

    it("fixture turnTranscriptOutcomes matches TURN_TRANSCRIPT_OUTCOMES (10 values)", () => {
      expect(fixture.turnTranscriptOutcomes).toHaveLength(10);
      expect(fixture.turnTranscriptOutcomes).toEqual([...TURN_TRANSCRIPT_OUTCOMES]);
    });

    it("fixture routeOutcomeKinds matches ROUTE_OUTCOME_KINDS (14 values)", () => {
      expect(fixture.routeOutcomeKinds).toHaveLength(14);
      expect(fixture.routeOutcomeKinds).toEqual([...ROUTE_OUTCOME_KINDS]);
    });

    it("fixture routeOutcomeTones matches ROUTE_OUTCOME_TONES (4 values)", () => {
      expect(fixture.routeOutcomeTones).toHaveLength(4);
      expect(fixture.routeOutcomeTones).toEqual([...ROUTE_OUTCOME_TONES]);
    });

    it("fixture routeOutcomeFields matches the RouteOutcome interface field set", () => {
      expect(fixture.routeOutcomeFields).toEqual([
        "kind",
        "title",
        "value",
        "detail",
        "tone",
        "source",
        "routeLabel",
        "state",
        "denialKind",
        "policyKind"
      ]);
    });
  });

  describe("generated preload contract freshness", () => {
    const generatedPath = path.join(
      process.cwd(),
      "src/main/preload-contract-generated.cts"
    );
    const generatedSource = readFileSync(generatedPath, "utf8");

    function extractGeneratedArray(name: string): string[] {
      const match = generatedSource.match(
        new RegExp(`export const ${name}[^=]*=\\s*\\[([^\\]]+)\\]`, "s")
      );
      if (!match) {
        throw new Error(`Could not find ${name} in ${generatedPath}`);
      }
      return match[1]
        .split(",")
        .map((entry) => entry.trim().replace(/^"|"$/g, ""))
        .filter(Boolean);
    }

    it("carries the auto-generated header pointing at the canonical source", () => {
      expect(generatedSource).toContain("AUTO-GENERATED");
      expect(generatedSource).toContain("src/shared/route-outcome.ts");
    });

    it("generated TASK_STATUSES is identical to the canonical array", () => {
      expect(extractGeneratedArray("TASK_STATUSES")).toEqual([...TASK_STATUSES]);
    });

    it("generated TURN_TRANSCRIPT_OUTCOMES is identical to the canonical array", () => {
      expect(extractGeneratedArray("TURN_TRANSCRIPT_OUTCOMES")).toEqual([
        ...TURN_TRANSCRIPT_OUTCOMES
      ]);
    });

    it("generated ROUTE_OUTCOME_KINDS is identical to the canonical array", () => {
      expect(extractGeneratedArray("ROUTE_OUTCOME_KINDS")).toEqual([...ROUTE_OUTCOME_KINDS]);
    });

    it("generated ROUTE_OUTCOME_TONES is identical to the canonical array", () => {
      expect(extractGeneratedArray("ROUTE_OUTCOME_TONES")).toEqual([...ROUTE_OUTCOME_TONES]);
    });
  });

  describe("readRouteOutcome shape contract", () => {
    for (const kind of ROUTE_OUTCOME_KINDS) {
      it(`${kind} outcome exposes exactly the contracted fields within canonical domains`, () => {
        const outcome = readRouteOutcome(OUTCOME_INPUTS[kind]);
        expect(outcome.kind).toBe(kind);

        const keys = Object.keys(outcome);
        for (const key of keys) {
          expect(
            fixture.routeOutcomeFields,
            `unexpected field "${key}" on ${kind} outcome`
          ).toContain(key);
        }

        for (const field of ROUTE_OUTCOME_REQUIRED_FIELDS) {
          expect(outcome, `${kind} outcome missing "${field}"`).toHaveProperty(field);
          expect(
            typeof (outcome as unknown as Record<string, unknown>)[field],
            `${kind} outcome field "${field}" must be a string`
          ).toBe("string");
        }

        expect(ROUTE_OUTCOME_KINDS).toContain(outcome.kind);
        expect(ROUTE_OUTCOME_TONES).toContain(outcome.tone);

        if (outcome.denialKind !== undefined) {
          expect(typeof outcome.denialKind).toBe("string");
        }
        if (outcome.policyKind !== undefined) {
          expect(typeof outcome.policyKind).toBe("string");
        }
      });
    }
  });
});
