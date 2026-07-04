import { describe, expect, it } from "vitest";
import { createDashboardDescriptor } from "./dashboard-status";
import { createDashboardSnapshot } from "./dashboard-data";

function createPageControlStatus({
  extension
}: {
  extension: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    permissions: {
      screenRecording: "granted",
      accessibility: "granted",
      finderAutomation: "granted"
    },
    desktopSession: {
      state: "controllable",
      frontmostBundleId: "com.google.Chrome",
      mainDisplayAsleep: false
    },
    nativeHost: {
      state: "installed",
      hostName: "com.sskift.skfiy"
    },
    extension: {
      liveConnection: "connected",
      ...extension
    }
  };
}

describe("dashboard snapshot data", () => {
  it("adds ready Browser Context summary without exposing page text", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-23T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected",
          hostPolicy: {
            state: "configured",
            policy: {
              defaultMode: "ask",
              allowedHosts: ["private-policy-host.test"]
            }
          },
          untrustedPayload: {
            visibleText: "token=untrusted-payload"
          },
          pageObservation: {
            url: "https://example.test/form",
            title: "Example Form",
            visibleText: "token=page-secret should not be exposed",
            pageControl: {
              state: "ready"
            }
          }
        }
      })
    });

    expect(snapshot.runtimeHealth.extension).toMatchObject({
      browserContext: {
        schemaVersion: 1,
        state: "ready",
        url: "https://example.test/form",
        title: "Example Form"
      }
    });
    expect(JSON.stringify(snapshot)).not.toContain("visibleText");
    expect(JSON.stringify(snapshot)).not.toContain("page-secret");
    expect(JSON.stringify(snapshot)).not.toContain("untrusted-payload");
    expect(snapshot.runtimeHealth.extension).toMatchObject({
      hostPolicy: {
        state: "configured",
        policy: {
          allowedHostCount: 1
        }
      }
    });
    expect(JSON.stringify(snapshot)).not.toContain("private-policy-host.test");
    expect(JSON.stringify(snapshot)).not.toContain("token=");
  });

  it("passes through runtime panels and raises live desktop alerts", () => {
    const currentTurn = {
      state: "approval_required",
      command: "整理 Finder 当前文件夹 token=current-secret",
      targetApp: "Finder",
      latestAction: { command: "echo token=current-secret" }
    };
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: {
        permissions: {
          screenRecording: "granted",
          accessibility: "granted",
          finderAutomation: "unknown"
        },
        desktopSession: {
          state: "blocked",
          frontmostBundleId: "com.apple.loginwindow",
          mainDisplayAsleep: true
        },
        extension: {
          state: "unknown",
          reason: "Runtime Chrome extension connection is not probed yet."
        }
      },
      currentTurn
    });

    expect(snapshot.runtimeHealth).toMatchObject({
      extension: {
        state: "unknown",
        pageControl: { state: "not-probed", capable: false },
        browserContext: { state: "missing" }
      },
      desktopSession: {
        state: "blocked",
        frontmostBundleId: "com.apple.loginwindow",
        mainDisplayAsleep: true
      }
    });
    expect(snapshot.currentTurn.command).toBe("整理 Finder 当前文件夹 redacted=[redacted]");
    expect(snapshot.alerts).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "desktop-session-loginwindow" }),
      expect.objectContaining({ code: "desktop-display-asleep" }),
      expect.objectContaining({ code: "finder-automation-unknown" }),
      expect.objectContaining({ code: "chrome-extension-not-connected" })
    ]));
    expect(JSON.stringify(snapshot)).not.toContain("current-secret");
  });

  it("adds precise stale heartbeat and missing TCC alerts for operator dashboards", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: {
        permissions: {
          screenRecording: "granted",
          accessibility: "granted",
          finderAutomation: "granted"
        },
        desktopSession: {
          state: "controllable",
          frontmostBundleId: "com.google.Chrome",
          mainDisplayAsleep: false
        },
        extension: {
          state: "native-host-installed",
          liveConnection: "stale",
          connection: {
            state: "stale",
            liveConnection: "stale",
            ageSeconds: 7200
          }
        }
      }
    });

    expect(snapshot.alerts).toContainEqual({
      code: "chrome-extension-heartbeat-stale",
      severity: "warning",
      message: "Chrome extension native-message heartbeat is stale.",
      ageSeconds: 7200
    });
    expect(snapshot.alerts).toContainEqual({
      code: "chrome-extension-not-connected",
      severity: "warning",
      message: "Chrome extension is not connected, so pageControl readiness cannot be trusted.",
      extensionState: "native-host-installed"
    });
  });

  it("normalizes connected Chrome pageControl readiness from runtime health", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected",
          pageControl: {
            schemaVersion: 1,
            state: "ready",
            reason: "Content script loaded and DOM controls are available.",
            activeTab: {
              state: "available",
              tabId: 7,
              host: "example.test",
              scheme: "https"
            },
            contentScript: {
              state: "loaded"
            },
            capabilities: {
              domActions: true,
              screenshot: true
            },
            nextAction: "Ready for pageControl actions."
          }
        }
      })
    });

    expect(snapshot.runtimeHealth.extension).toMatchObject({
      state: "connected",
      pageControl: {
        state: "ready",
        capable: true,
        activeTab: {
          host: "example.test"
        },
        contentScript: {
          state: "loaded"
        },
        capabilities: {
          domActions: true,
          screenshot: true
        },
        nextAction: "Ready for pageControl actions."
      }
    });
    expect(snapshot.alerts).not.toContainEqual(expect.objectContaining({
      code: expect.stringMatching(/^page-control/)
    }));
  });

  it("synthesizes not-probed pageControl and alerts when connected Chrome has no readiness signal", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected"
        }
      })
    });

    expect(snapshot.runtimeHealth.extension).toMatchObject({
      state: "connected",
      pageControl: {
        state: "not-probed",
        capable: false,
        nextAction: "Probe pageControl readiness from Chrome extension diagnostics."
      }
    });
    expect(snapshot.alerts).toContainEqual({
      code: "page-control-missing",
      severity: "warning",
      message: "Chrome extension is connected, but pageControl readiness has not been probed."
    });
  });

  it("classifies policy-blocked pageControl separately from missing readiness", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected",
          pageControl: {
            schemaVersion: 1,
            state: "blocked_by_host_policy",
            reason: "Host policy has not allowed this page.",
            capabilities: {
              domActions: false,
              screenshot: false
            },
            blockers: [
              {
                code: "blocked_by_host_policy",
                reason: "host_policy_blocked",
                message: "Host policy has not allowed this page."
              }
            ]
          }
        }
      })
    });

    expect(snapshot.alerts).toContainEqual(expect.objectContaining({
      code: "page-control-policy-blocked",
      state: "blocked_by_host_policy",
      nextAction: "Run `skfiy chrome policy set --host <host> --action allow-current-turn`, then rerun diagnostics."
    }));
    expect(snapshot.runtimeHealth.extension).toMatchObject({
      browserContext: {
        state: "blocked",
        reason: "Host policy has not allowed this page."
      }
    });
    expect(snapshot.alerts).not.toContainEqual(expect.objectContaining({
      code: "page-control-missing"
    }));
  });

});
