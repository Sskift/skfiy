import { describe, expect, it } from "vitest";

import { createDashboardSnapshot } from "./dashboard/dashboard-data";
import { createDashboardDescriptor } from "./dashboard/dashboard-status";
import { withStatusReadiness } from "./cli/cli-status-capabilities";

describe("first-run readiness surface parity", () => {
  it("exposes the same canonical snapshot through Dashboard and CLI status", () => {
    const status = {
      backgroundAgent: {
        readiness: "binary-configured"
      },
      permissions: {
        screenRecording: "granted",
        accessibility: "granted",
        finderAutomation: "unknown"
      },
      desktopSession: {
        state: "controllable"
      },
      nativeHost: {
        state: "missing"
      },
      extension: {
        state: "native-host-missing",
        liveConnection: "unknown"
      },
      finder: {
        automation: {
          state: "unknown"
        }
      }
    };
    const cli = withStatusReadiness(status, {
      extensionIds: [],
      cliShimPath: "/repo/dist/skfiy"
    });
    const dashboard = createDashboardSnapshot({
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status,
      providerSettings: {
        assistant: {
          mode: "codex",
          codexBinary: "codex",
          codexBinarySource: "default",
          claudeCodeBinary: "claude",
          claudeCodeBinarySource: "default",
          hermesBinary: "hermes",
          hermesBinarySource: "default",
          cwd: "/repo",
          timeoutMs: 45_000
        }
      }
    });

    expect(dashboard.firstRunReadiness).toEqual(cli.firstRunReadiness);
    expect(cli.firstRunReadiness).toMatchObject({
      chatReady: false,
      computerUseReady: true,
      resumeStepId: "background-agent"
    });
  });

  it("keeps pet-recorded provider, Finder, and resume evidence identical in Dashboard and CLI", () => {
    const status = {
      backgroundAgent: {
        id: "hermes",
        label: "Hermes",
        configured: true,
        readiness: "chat-ready",
        evidenceSource: "pet-safe-test"
      },
      firstRunProgress: { resumeStepId: "screen-recording" },
      permissions: {
        screenRecording: "not-determined",
        accessibility: "granted"
      },
      desktopSession: { state: "controllable" },
      finder: {
        automation: {
          state: "proven-by-test",
          reason: "Finder selection test passed.",
          nextAction: "Finder is ready.",
          evidenceSource: "finder-selection-test"
        }
      },
      nativeHost: { state: "missing" },
      extension: { state: "native-host-missing", liveConnection: "unknown" }
    };
    const cli = withStatusReadiness(status, {
      extensionIds: [],
      cliShimPath: "/repo/dist/skfiy"
    });
    const dashboard = createDashboardSnapshot({
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status,
      providerSettings: {
        assistant: {
          mode: "codex",
          codexBinary: "codex",
          codexBinarySource: "default",
          claudeCodeBinary: "claude",
          claudeCodeBinarySource: "default",
          hermesBinary: "hermes",
          hermesBinarySource: "default",
          cwd: "/repo",
          timeoutMs: 45_000
        }
      }
    });

    expect(dashboard.firstRunReadiness).toEqual(cli.firstRunReadiness);
    expect(dashboard.firstRunReadiness).toMatchObject({
      chatReady: true,
      computerUseReady: false,
      resumeStepId: "screen-recording"
    });
    expect(dashboard.providers?.assistant).toMatchObject({
      mode: "hermes",
      readiness: "chat-ready",
      readinessEvidenceSource: "pet-safe-test"
    });
  });
});
