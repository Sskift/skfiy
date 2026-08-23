import { describe, expect, it } from "vitest";

import {
  createFirstRunPersistedStatusEvidence,
  createFirstRunReadinessFromStatus
} from "./first-run-readiness-status";
import {
  createAssistantAgentSettingsFingerprint,
  readInitialAssistantAgentSettingsFromConfig
} from "./assistant-agent-settings";
import { normalizeFirstRunReadinessProgress } from "./first-run-readiness-progress";

describe("first-run readiness status adapter", () => {
  it("normalizes the same status evidence for CLI and Dashboard surfaces", () => {
    const status = {
      backgroundAgent: { readiness: "binary-configured" },
      permissions: {
        screenRecording: "granted",
        accessibility: "unknown",
        finderAutomation: "unknown"
      },
      desktopSession: {
        state: "unknown",
        reason: "Desktop session has not been checked."
      },
      finder: {
        automation: {
          state: "blocked-by-permission",
          reason: "macOS denied Finder Automation.",
          nextAction: "Open Automation settings."
        }
      },
      nativeHost: { state: "installed" },
      extension: {
        state: "connected",
        liveConnection: "connected",
        pageControl: {
          state: "blocked_by_host_policy",
          reason: "Host policy blocked this page.",
          nextAction: "Approve the current host."
        }
      }
    };

    expect(createFirstRunReadinessFromStatus(status)).toEqual(
      createFirstRunReadinessFromStatus({ ...status })
    );
    expect(createFirstRunReadinessFromStatus(status)).toMatchObject({
      chatReady: false,
      computerUseReady: false,
      resumeStepId: "background-agent",
      steps: [
        { id: "background-agent", state: "action-required" },
        { id: "screen-recording", state: "ready" },
        { id: "accessibility", state: "unknown" },
        { id: "finder-automation", state: "blocked" },
        { id: "browser-context", state: "blocked" }
      ]
    });
  });

  it("does not promote unknown Finder permission or Chrome connection evidence", () => {
    const snapshot = createFirstRunReadinessFromStatus({
      backgroundAgent: { readiness: "chat-ready" },
      permissions: {
        screenRecording: "granted",
        accessibility: "granted",
        finderAutomation: "unknown"
      },
      desktopSession: { state: "controllable" },
      nativeHost: { state: "installed" },
      extension: { state: "unknown", liveConnection: "unknown" }
    });

    expect(snapshot.chatReady).toBe(true);
    expect(snapshot.steps.find((step) => step.id === "finder-automation")?.state).toBe("unknown");
    expect(snapshot.steps.find((step) => step.id === "browser-context")?.state).toBe("unknown");
  });

  it("accepts only concrete Finder smoke proof as ready evidence", () => {
    expect(createFirstRunReadinessFromStatus({
      finder: {
        automation: {
          state: "proven-by-smoke"
        },
        latestSmoke: { stale: false, automationEvidence: "proven" }
      }
    }).steps.find((step) => step.id === "finder-automation")?.state).toBe("ready");
  });

  it("does not promote stale smoke or legacy granted labels to Finder readiness", () => {
    const stale = createFirstRunReadinessFromStatus({
      finder: {
        automation: { state: "proven-by-smoke" },
        latestSmoke: { stale: true, automationEvidence: "proven" }
      }
    });
    const legacyGranted = createFirstRunReadinessFromStatus({
      finder: {
        automation: { state: "granted" }
      }
    });

    expect(stale.steps.find((step) => step.id === "finder-automation")?.state).toBe("unknown");
    expect(legacyGranted.steps.find((step) => step.id === "finder-automation")?.state)
      .toBe("unknown");
  });

  it("requires smoke freshness and matching Automation proof", () => {
    const contradictory = createFirstRunReadinessFromStatus({
      finder: {
        automation: { state: "proven-by-smoke" },
        latestSmoke: { stale: false, automationEvidence: "blocked" }
      }
    });

    expect(contradictory.steps.find((step) => step.id === "finder-automation")?.state)
      .toBe("unknown");
  });

  it("maps fresh local provider and Finder proofs into one status input without private data", () => {
    const settings = readInitialAssistantAgentSettingsFromConfig({
      SKFIY_ASSISTANT_AGENT: "hermes",
      SKFIY_HERMES_BIN: "/Users/alice/private/hermes",
      SKFIY_ASSISTANT_AGENT_CWD: "/Users/alice/private/workspace"
    }, { cwd: "/repo" });
    const now = new Date("2026-07-11T12:00:00.000Z");
    const fingerprint = createAssistantAgentSettingsFingerprint(settings);
    const progress = normalizeFirstRunReadinessProgress({
      schemaVersion: 1,
      resumeStepId: "screen-recording",
      providerProof: {
        providerId: "hermes",
        fingerprint,
        readiness: "chat-ready",
        testedAt: now.toISOString()
      },
      finderProof: {
        state: "proven-by-test",
        reason: "skfiy read Finder selection without changing files.",
        nextAction: "Finder workflows are ready for planning and approval.",
        testedAt: now.toISOString()
      },
      finderTestRequested: true
    });

    const status = createFirstRunPersistedStatusEvidence({
      settings,
      progress,
      now
    });

    expect(status).toMatchObject({
      backgroundAgent: {
        id: "hermes",
        label: "Hermes",
        readiness: "chat-ready",
        evidenceSource: "pet-safe-test"
      },
      finder: {
        automation: {
          state: "proven-by-test",
          evidenceSource: "finder-selection-test"
        }
      }
    });
    expect(JSON.stringify(status)).not.toContain("/Users/alice");
  });

  it("does not promote mismatched or expired local proofs", () => {
    const settings = readInitialAssistantAgentSettingsFromConfig({}, { cwd: "/repo" });
    const testedAt = "2026-07-10T10:00:00.000Z";
    const progress = normalizeFirstRunReadinessProgress({
      schemaVersion: 1,
      providerProof: {
        providerId: "codex",
        fingerprint: "a".repeat(64),
        readiness: "chat-ready",
        testedAt
      },
      finderProof: {
        state: "proven-by-test",
        reason: "Finder test passed.",
        nextAction: "No action required.",
        testedAt
      },
      finderTestRequested: true
    });

    const status = createFirstRunPersistedStatusEvidence({
      settings,
      progress,
      now: new Date("2026-07-11T12:00:00.000Z")
    });

    expect(status.backgroundAgent).toMatchObject({
      readiness: "binary-configured",
      evidenceSource: "configuration"
    });
    expect(status.finder.automation).toMatchObject({
      state: "unknown",
      evidenceSource: "stale-finder-selection-test"
    });
  });
});
