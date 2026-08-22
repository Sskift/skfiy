import { describe, expect, it } from "vitest";
import {
  readExplicitRouteOutcome,
  readRouteOutcome,
  type RouteOutcome,
  type RouteOutcomeKind,
  ROUTE_OUTCOME_KINDS,
  TASK_STATUSES,
  TURN_TRANSCRIPT_OUTCOMES
} from "../shared/route-outcome";

/**
 * Cross-surface regression tests for route/outcome consistency.
 *
 * These tests verify that given identical input data, the canonical
 * readRouteOutcome function (consumed by CLI, Dashboard, and replay)
 * produces deterministic, consistent results.
 */
describe("cross-surface route/outcome regression", () => {
  describe("outcome determinism: same input always produces same output", () => {
    const scenarios: Array<{
      name: string;
      input: Parameters<typeof readRouteOutcome>[0];
      expectedKind: RouteOutcomeKind;
      expectedTone: string;
    }> = [
      {
        name: "idle with no activity",
        input: { currentTurn: {} },
        expectedKind: "idle",
        expectedTone: "neutral"
      },
      {
        name: "running via executing state",
        input: {
          currentTurn: { state: "executing", route: "ghostty", latestMessage: "Typing command." }
        },
        expectedKind: "running",
        expectedTone: "warning"
      },
      {
        name: "approval required",
        input: {
          currentTurn: { state: "approval_required", route: "finder", latestMessage: "Review needed." }
        },
        expectedKind: "approval_required",
        expectedTone: "warning"
      },
      {
        name: "completed",
        input: {
          currentTurn: { state: "completed", route: "chrome", latestMessage: "Done." }
        },
        expectedKind: "completed",
        expectedTone: "success"
      },
      {
        name: "failed",
        input: {
          currentTurn: { state: "failed", route: "chrome", latestMessage: "Error occurred." }
        },
        expectedKind: "failed",
        expectedTone: "danger"
      },
      {
        name: "app policy denied",
        input: {
          currentTurn: {
            state: "blocked",
            route: "finder",
            routeReason: "Denied by app policy.",
            denialKind: "app_policy",
            policyKind: "app-policy"
          }
        },
        expectedKind: "app_policy_denied",
        expectedTone: "danger"
      },
      {
        name: "chrome host policy denied",
        input: {
          currentTurn: {
            state: "blocked",
            route: "chrome",
            routeReason: "Chrome host policy blocked this approved task.",
            policyKind: "chrome-host-policy"
          }
        },
        expectedKind: "chrome_host_policy_denied",
        expectedTone: "danger"
      },
      {
        name: "user denied",
        input: {
          currentTurn: {
            state: "blocked",
            route: "ghostty",
            latestMessage: "User declined.",
            denialKind: "user"
          }
        },
        expectedKind: "user_denied",
        expectedTone: "neutral"
      },
      {
        name: "stopped via stopTurnBehavior",
        input: {
          currentTurn: {
            state: "cancelled",
            route: "chrome",
            stopTurnBehavior: { afterStatus: "cancelled", afterMessage: "Task stopped." }
          }
        },
        expectedKind: "stopped",
        expectedTone: "neutral"
      },
      {
        name: "cancelled without stop signal",
        input: {
          currentTurn: { state: "cancelled", route: "chrome", latestMessage: "User cancelled." }
        },
        expectedKind: "cancelled",
        expectedTone: "neutral"
      },
      {
        name: "needs confirmation",
        input: {
          currentTurn: { state: "needs_confirmation", route: "finder", latestMessage: "Confirm plan." }
        },
        expectedKind: "needs_confirmation",
        expectedTone: "warning"
      },
      {
        name: "needs clarification",
        input: {
          currentTurn: {
            state: "needs_clarification",
            route: "visible-app",
            latestMessage: "Clarify target."
          }
        },
        expectedKind: "needs_clarification",
        expectedTone: "warning"
      }
    ];

    for (const { name, input, expectedKind, expectedTone } of scenarios) {
      it(`${name}: CLI, Dashboard, and replay all produce kind=${expectedKind} tone=${expectedTone}`, () => {
        // Simulate CLI surface
        const cliOutcome = readRouteOutcome({
          ...input,
          defaultSource: "CLI",
          includeCommandDetail: true
        });

        // Simulate Dashboard surface
        const dashboardOutcome = readRouteOutcome({
          ...input,
          defaultSource: "Current turn",
          includeCommandDetail: true
        });

        // Simulate replay surface (with replay wrapper)
        const replayOutcome = readRouteOutcome({
          currentTurn: input.currentTurn,
          replay: input.replay ?? { state: "empty" },
          defaultSource: "replay",
          includeCommandDetail: false
        });

        // All three surfaces must agree on kind and tone
        expect(cliOutcome.kind, `CLI kind for ${name}`).toBe(expectedKind);
        expect(dashboardOutcome.kind, `Dashboard kind for ${name}`).toBe(expectedKind);
        expect(replayOutcome.kind, `Replay kind for ${name}`).toBe(expectedKind);

        expect(cliOutcome.tone, `CLI tone for ${name}`).toBe(expectedTone);
        expect(dashboardOutcome.tone, `Dashboard tone for ${name}`).toBe(expectedTone);
        expect(replayOutcome.tone, `Replay tone for ${name}`).toBe(expectedTone);

        // value must be consistent
        expect(cliOutcome.value).toBe(dashboardOutcome.value);
        expect(dashboardOutcome.value).toBe(replayOutcome.value);

        // state must be consistent
        expect(cliOutcome.state).toBe(dashboardOutcome.state);
        expect(dashboardOutcome.state).toBe(replayOutcome.state);
      });
    }
  });

  describe("explicit route outcome override consistency", () => {
    it("readExplicitRouteOutcome produces same output for CLI and Dashboard when given identical explicit payload", () => {
      const fallback = readRouteOutcome({
        currentTurn: { state: "running", route: "chrome" },
        defaultSource: "runtime-snapshot"
      });

      const explicitPayload = {
        kind: "chrome_host_policy_denied",
        detail: "Host policy blocked chrome action.",
        policyKind: "chrome-host-policy",
        routeLabel: "chrome"
      };

      const cliResult = readExplicitRouteOutcome(explicitPayload, fallback, { requireKind: true });
      const dashboardResult = readExplicitRouteOutcome(explicitPayload, fallback, { requireKind: true });

      expect(cliResult).toBeDefined();
      expect(dashboardResult).toBeDefined();
      expect(cliResult).toEqual(dashboardResult);
      expect(cliResult!.kind).toBe("chrome_host_policy_denied");
      expect(cliResult!.tone).toBe("danger");
    });
  });

  describe("replay-only evidence consistency", () => {
    it("produces the same outcome from replay timeline as from currentTurn", () => {
      // Same terminal state, provided via different paths
      const fromCurrentTurn = readRouteOutcome({
        currentTurn: {
          state: "completed",
          route: "finder",
          latestMessage: "Finder organization completed."
        }
      });

      const fromReplay = readRouteOutcome({
        replay: {
          source: "turn-replay",
          outcome: "completed",
          latestToolCall: {
            route: "finder",
            summary: "Finder organization completed."
          }
        }
      });

      expect(fromCurrentTurn.kind).toBe(fromReplay.kind);
      expect(fromCurrentTurn.tone).toBe(fromReplay.tone);
      expect(fromCurrentTurn.value).toBe(fromReplay.value);
    });
  });

  describe("vocabulary completeness", () => {
    it("ROUTE_OUTCOME_KINDS covers all outcomes that readRouteOutcome can produce", () => {
      const producedKinds = new Set<RouteOutcomeKind>();

      // Exercise all TaskStatus values through readRouteOutcome
      for (const status of TASK_STATUSES) {
        const outcome = readRouteOutcome({
          currentTurn: {
            state: status,
            route: "test",
            latestMessage: `Testing ${status}.`,
            ...(status === "blocked" ? { denialKind: "generic" } : {})
          }
        });
        producedKinds.add(outcome.kind);
      }

      // Every produced kind should be in the canonical set
      for (const kind of producedKinds) {
        expect(
          ROUTE_OUTCOME_KINDS.includes(kind),
          `produced kind "${kind}" should be in ROUTE_OUTCOME_KINDS`
        ).toBe(true);
      }
    });

    it("TURN_TRANSCRIPT_OUTCOMES is a subset that maps to ROUTE_OUTCOME_KINDS through normalization", () => {
      // Every transcript outcome should produce a valid route outcome when used as a replay state
      for (const outcome of TURN_TRANSCRIPT_OUTCOMES) {
        const result = readRouteOutcome({
          replay: {
            source: "test-replay",
            outcome,
            latestToolCall: { route: "test", summary: `Testing ${outcome}.` }
          }
        });
        expect(
          ROUTE_OUTCOME_KINDS.includes(result.kind),
          `transcript outcome "${outcome}" should map to a valid kind (got "${result.kind}")`
        ).toBe(true);
      }
    });
  });
});
