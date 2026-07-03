import { describe, expect, it } from "vitest";
import type { DashboardSnapshot } from "./contracts";
import { readChromeControlState } from "./chrome-control-model";
import {
  readComputerUseReadiness,
  readUserAttentionSummary
} from "./model";

describe("readComputerUseReadiness", () => {
  it("builds Finder Automation access steps from live permission state", () => {
    const readiness = readComputerUseReadiness({
      ...createSnapshot(),
      permissions: {
        screenRecording: "granted",
        accessibility: "granted",
        finderAutomation: "unknown"
      }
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
  it("maps Browser Context permission blockers to product state and access steps", () => {
    const snapshot = createSnapshot();
    const extension = snapshot.runtimeHealth.extension as Record<string, unknown>;
    const chromeControl = readChromeControlState({
      ...snapshot,
      runtimeHealth: {
        ...snapshot.runtimeHealth,
        extension: {
          ...extension,
          browserContext: {
            state: "blocked",
            source: "extension.connection.pageControl",
            reason: "Chrome host permission missing.",
            nextAction: "Grant site access"
          },
          pageControl: {
            state: "blocked_by_chrome_host_permission",
            activeTab: { host: "mew.bytedance.net" },
            hostPolicy: { decision: "allowed" },
            chromeHostPermission: {
              state: "missing",
              origins: ["https://mew.bytedance.net/*"]
            },
            chromeCapturePermission: {
              state: "missing",
              origins: ["<all_urls>"]
            },
            contentScript: { state: "missing" },
            capabilities: {
              observe: false,
              screenshot: false
            }
          }
        }
      }
    });

    expect(chromeControl.browserContext).toMatchObject({
      state: "blocked",
      tone: "danger",
      reason: "Chrome host permission missing.",
      nextAction: "Grant site access"
    });
    expect(chromeControl.browserContextAccessSteps.map((step) => step.id)).toEqual(expect.arrayContaining([
      "open-skfiy-chrome-popup",
      "observe-current-page"
    ]));
    expect(chromeControl).toMatchObject({
      siteAccessLane: "missing",
      capturePermissionLane: "missing",
      contentScript: "missing",
      screenshotLane: "blocked"
    });
  });
});

describe("readUserAttentionSummary", () => {
  it("prioritizes invalid runtime snapshot state over generic next actions", () => {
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
          message: "Runtime snapshot is invalid; run explicit runtime repair before trusting live turn state."
        }
      ]
    });

    expect(summary).toMatchObject({
      title: "Waiting on you",
      value: "runtime-snapshot-invalid",
      detail: "Runtime snapshot is invalid; run explicit runtime repair before trusting live turn state.",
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
            state: "blocked",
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

  it("does not project replay evidence into the current turn", () => {
    const summary = readUserAttentionSummary({
      ...createSnapshot(),
      currentTurn: {
        state: "idle"
      },
      replay: {
        state: "failed",
        latestMessage: "Previous smoke failed."
      },
      alerts: []
    });

    expect(summary).toMatchObject({
      value: "No action needed",
      detail: "Ready for an agent or Computer Use turn."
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
      auth: { mode: "optional-token", tokenPrinted: false }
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
      state: "available"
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
