import { describe, expect, it } from "vitest";
import type { DashboardSnapshot } from "./contracts";
import {
  readChromeControlState,
  readComputerUseReadiness,
  readUserAttentionSummary
} from "./model";

describe("readComputerUseReadiness", () => {
  it("builds Finder Automation access steps from live permission alerts", () => {
    const readiness = readComputerUseReadiness({
      ...createSnapshot(),
      permissions: {
        screenRecording: "granted",
        accessibility: "granted",
        finderAutomation: "unknown"
      },
      alerts: [
        {
          code: "finder-automation-unknown",
          severity: "info",
          message: "Finder Automation is not granted in the current live permission check."
        }
      ]
    });

    expect(readiness.accessSteps).toEqual([
      {
        id: "open-automation-settings",
        label: "Open Automation settings",
        detail: "System Settings > Privacy & Security > Automation",
        tone: "warning"
      },
      {
        id: "allow-skfiy-finder",
        label: "Allow skfiy to control Finder",
        detail: "Enable Finder under skfiy, then keep Finder available.",
        tone: "warning"
      }
    ]);
  });
});

describe("readChromeControlState", () => {
  it("turns Browser Context permission blockers into popup grant and observe steps", () => {
    const snapshot = createSnapshot();
    const extension = snapshot.runtimeHealth.extension as Record<string, unknown>;
    const chromeControl = readChromeControlState({
      ...snapshot,
      runtimeHealth: {
        ...snapshot.runtimeHealth,
        extension: {
          ...extension,
          pageControl: {
            state: "blocked_by_chrome_host_permission",
            activeTab: {
              host: "mew.bytedance.net"
            },
            hostPolicy: {
              decision: "allowed"
            },
            chromeHostPermission: {
              state: "missing",
              origins: ["https://mew.bytedance.net/*"]
            },
            chromeCapturePermission: {
              state: "missing",
              origins: ["<all_urls>"]
            },
            capabilities: {
              observe: false,
              screenshot: false
            }
          }
        }
      }
    });

    expect(chromeControl.browserContextAccessSteps).toEqual(expect.arrayContaining([
      {
        id: "open-skfiy-chrome-popup",
        label: "Open access page",
        detail: "Click Grant https://mew.bytedance.net/* + <all_urls> and observe.",
        tone: "warning"
      },
      {
        id: "observe-current-page",
        label: "Observe current page",
        detail: "The popup observes the page automatically after access is granted.",
        tone: "neutral"
      }
    ]));
    expect(chromeControl).toMatchObject({
      siteAccessLane: "missing",
      capturePermissionLane: "missing",
      screenshotLane: "fallback available"
    });
  });
});

describe("readUserAttentionSummary", () => {
  it("prioritizes invalid runtime snapshot evidence over generic next actions", () => {
    const summary = readUserAttentionSummary({
      ...createSnapshot(),
      currentTurn: {
        state: "unknown",
        source: "runtime-snapshot",
        emptyReasonCode: "runtime-snapshot-invalid"
      },
      alerts: [
        {
          code: "runtime-snapshot-invalid",
          severity: "warning",
          message: "Runtime snapshot is invalid; run explicit runtime repair before trusting live turn evidence."
        }
      ]
    });

    expect(summary).toMatchObject({
      title: "Waiting on you",
      value: "runtime-snapshot-invalid",
      detail: "Runtime snapshot is invalid; run explicit runtime repair before trusting live turn evidence.",
      tone: "warning",
      source: "Runtime snapshot"
    });
  });

  it("uses the Browser Context recovery path before generic dashboard alerts", () => {
    const snapshot = createSnapshot();
    const extension = snapshot.runtimeHealth.extension as Record<string, unknown>;
    const summary = readUserAttentionSummary({
      ...snapshot,
      currentTurn: {
        state: "failed",
        latestMessage: "Chrome host permission missing."
      },
      runtimeHealth: {
        ...snapshot.runtimeHealth,
        extension: {
          ...extension,
          browserContext: {
            state: "blocked_by_chrome_host_permission",
            source: "runtime-health",
            reason: "Chrome host permission missing.",
            nextAction: "Grant site access"
          }
        }
      }
    });

    expect(summary).toMatchObject({
      title: "Waiting on you",
      value: "Prepare Browser Context",
      detail: "Grant site access",
      tone: "danger",
      source: "Browser Context"
    });
  });

});

function createSnapshot(): DashboardSnapshot {
  return {
    schemaVersion: 1,
    generatedAt: "2026-06-23T12:00:00.000Z",
    descriptor: {
      schemaVersion: 1,
      bind: { host: "127.0.0.1", port: 51234 },
      url: "http://127.0.0.1:51234/",
      auth: { mode: "optional-token", tokenPrinted: false },
      updates: { transport: "sse", scope: "local-http" },
      panels: []
    },
    runtimeHealth: {
      desktopSession: { state: "controllable" },
      extension: {
        liveConnection: "connected",
        browserContext: {
          state: "ready",
          title: "skfiy Dashboard",
          url: "http://127.0.0.1:51234/dashboard",
          reason: "Current Chrome page context is ready."
        }
      },
      nativeHost: { state: "installed" }
    },
    operatorReadiness: {},
    permissions: {
      screenRecording: "missing",
      accessibility: "granted",
      finderAutomation: "unknown"
    },
    currentTurn: {
      state: "approval_required",
      command: "move a file in Finder",
      approvalRequired: true,
      latestMessage: "Approval required."
    },
    replay: {
      state: "available",
      actionCount: 1
    },
    longHorizon: {},
    providers: {
      assistant: {
        provider: "assistant",
        mode: "codex",
        label: "Codex",
        health: "available"
      },
      planner: {
        provider: "planner",
        mode: "local-deterministic",
        label: "Local deterministic",
        health: "available"
      }
    },
    alerts: [
      {
        code: "screen-recording-missing",
        severity: "warning",
        message: "Screen Recording is not granted."
      }
    ]
  };
}
