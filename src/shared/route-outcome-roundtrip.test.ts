import { describe, expect, it } from "vitest";
import {
  readExplicitRouteOutcome,
  readRouteOutcome,
  ROUTE_OUTCOME_KINDS,
  ROUTE_OUTCOME_TONES,
  type RouteOutcomeInput,
  type RouteOutcomeKind
} from "./route-outcome";

/**
 * Round-trip regression for RouteOutcome serialization.
 *
 * RouteOutcome objects cross process boundaries (main -> preload -> renderer,
 * and into the Dashboard replay store) via JSON serialization. These tests
 * prove that every kind survives JSON.stringify/JSON.parse unchanged, that
 * readExplicitRouteOutcome can reconstruct an outcome from the parsed form,
 * and that the serialized form is byte-stable across runs.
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
 * One input per RouteOutcomeKind so every branch of readRouteOutcome is
 * exercised through the serialization boundary.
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

/**
 * readRouteOutcome builds outcomes with this literal insertion order, and
 * JSON.stringify preserves it, so the serialized key order is part of the
 * stability contract.
 */
const SERIALIZED_KEY_ORDER = [
  "kind",
  "title",
  "state",
  "value",
  "detail",
  "tone",
  "source",
  "routeLabel"
] as const;

function roundTrip(kind: RouteOutcomeKind): {
  outcome: ReturnType<typeof readRouteOutcome>;
  json: string;
  parsed: Record<string, unknown>;
} {
  const outcome = readRouteOutcome(OUTCOME_INPUTS[kind]);
  expect(outcome.kind).toBe(kind);
  const json = JSON.stringify(outcome);
  const parsed = JSON.parse(json) as Record<string, unknown>;
  return { outcome, json, parsed };
}

describe("route/outcome serialization round-trip", () => {
  describe("JSON.stringify -> JSON.parse preserves the contract", () => {
    for (const kind of ROUTE_OUTCOME_KINDS) {
      it(`${kind} parses back into a contract-valid outcome`, () => {
        const { parsed } = roundTrip(kind);

        expect(ROUTE_OUTCOME_KINDS).toContain(parsed.kind);
        expect(parsed.kind).toBe(kind);
        expect(ROUTE_OUTCOME_TONES).toContain(parsed.tone);

        for (const field of ROUTE_OUTCOME_REQUIRED_FIELDS) {
          expect(
            typeof parsed[field],
            `${kind} parsed field "${field}" must be a string`
          ).toBe("string");
        }

        if (parsed.denialKind !== undefined) {
          expect(typeof parsed.denialKind).toBe("string");
        }
        if (parsed.policyKind !== undefined) {
          expect(typeof parsed.policyKind).toBe("string");
        }
      });
    }
  });

  describe("readExplicitRouteOutcome reconstruction", () => {
    for (const kind of ROUTE_OUTCOME_KINDS) {
      it(`${kind} reconstructs an outcome identical to the original from parsed JSON`, () => {
        const { outcome, parsed } = roundTrip(kind);
        const fallback = readRouteOutcome({ currentTurn: {} });

        const reconstructed = readExplicitRouteOutcome(parsed, fallback, {
          requireKind: true
        });

        expect(reconstructed, `${kind} should reconstruct`).toBeDefined();
        expect(reconstructed!.kind).toBe(kind);
        expect(reconstructed).toEqual(outcome);
      });
    }
  });

  describe("serialization stability", () => {
    for (const kind of ROUTE_OUTCOME_KINDS) {
      it(`${kind} produces byte-identical JSON across repeated runs with deterministic key order`, () => {
        const { json, parsed } = roundTrip(kind);

        for (let run = 0; run < 5; run += 1) {
          expect(JSON.stringify(readRouteOutcome(OUTCOME_INPUTS[kind]))).toBe(json);
        }

        expect(Object.keys(parsed)).toEqual([...SERIALIZED_KEY_ORDER]);
      });
    }
  });
});
