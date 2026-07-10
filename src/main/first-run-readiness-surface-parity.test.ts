import { describe, expect, it } from "vitest";

import { createDashboardSnapshot } from "./dashboard-data";
import { createDashboardDescriptor } from "./dashboard-status";
import { withStatusReadiness } from "./cli-status-capabilities";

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
});
