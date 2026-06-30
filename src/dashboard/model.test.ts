import { describe, expect, it } from "vitest";
import type { DashboardSnapshot } from "./contracts";
import {
  readAutomationSummary,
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
      contentScript: undefined,
      screenshotLane: "fallback available"
    });
  });
});

describe("readAutomationSummary", () => {
  it("surfaces app-process scheduler state and read-only monitor evidence", () => {
    const summary = readAutomationSummary({
      ...createSnapshot(),
      automation: {
        schemaVersion: 1,
        generatedAt: "2026-06-25T10:00:00.000Z",
        activeCount: 1,
        attentionCount: 1,
        schedulerInactiveCount: 1,
        scheduler: {
          state: "inactive",
          scope: "app-process",
          owner: "skfiy",
          activeTimerCount: 0,
          mutatesSession: false,
          reason: "Open skfiy to resume interval checks."
        },
        monitors: [
          {
            id: "tmux-session:money-run-goal",
            label: "money-run goal",
            sessionName: "money-run-goal",
            status: "scheduler_inactive",
            intervalMs: 300_000,
            checkCount: 2,
            lastCheckedAt: "2026-06-25T09:59:00.000Z",
            nextCheckAt: "2026-06-25T10:04:00.000Z",
            lastResult: "observing",
            observedSession: "money-run-goal",
            mutatesSession: false,
            lastSummary: "money-run-goal has 1 window, 1 pane, and no obvious block markers."
          }
        ]
      }
    });

    expect(summary).toMatchObject({
      activeCount: 1,
      attentionCount: 1,
      schedulerInactiveCount: 1,
      scheduler: {
        state: "inactive",
        label: "scheduler inactive",
        detail: "app-process scheduler · 0 timers · Open skfiy to resume interval checks.",
        tone: "warning",
        mutatesSession: false
      },
      monitors: [
        {
          id: "tmux-session:money-run-goal",
          status: "scheduler_inactive",
          lastResult: "observing",
          lastCheckedAt: "2026-06-25T09:59:00.000Z",
          nextCheckAt: "2026-06-25T10:04:00.000Z",
          observedSession: "money-run-goal",
          mutatesSession: false,
          tone: "warning"
        }
      ]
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
    personalMemory: {
      userEntryCount: 1,
      agentEntryCount: 1,
      sessionCount: 3,
      recentUserEntries: ["User prefers concise Chinese updates."],
      recentAgentEntries: ["Prefer compact dashboard surfaces."],
      pendingWriteCount: 1,
      pendingWrites: [
        {
          id: "pmw-review-style",
          createdAt: "2026-06-24T05:00:00.000Z",
          source: "post-turn-review",
          action: "add",
          target: "user",
          content: "User wants memory writes reviewed before becoming durable."
        }
      ],
      personalSkills: [
        {
          id: "communication-style",
          kind: "communication",
          label: "Concise Chinese progress updates",
          description: "User prefers short Chinese progress updates.",
          promptHint: "Use concise Chinese progress updates.",
          evidenceCount: 2,
          evidence: ["User prefers concise Chinese updates."]
        },
        {
          id: "dashboard-density",
          kind: "dashboard",
          label: "Dense dashboard surfaces",
          description: "User wants dashboard work to feel like a linked local knowledge surface.",
          promptHint: "Keep Dashboard views compact, scannable, and focused on operational state.",
          evidenceCount: 2,
          evidence: ["Prefer compact dashboard surfaces."]
        }
      ],
      workingProfile: {
        label: "Working profile",
        source: "derived-local-memory",
        portability: "plain-text",
        summary: "Portable skfiy working profile: Concise Chinese progress updates; Dense dashboard surfaces.",
        habits: [
          "Use concise Chinese progress updates.",
          "Keep Dashboard views compact, scannable, and focused on operational state."
        ],
        evidence: [
          "User prefers concise Chinese updates.",
          "Prefer compact dashboard surfaces."
        ],
        memoryEntryCount: 2,
        sessionCount: 3,
        skillCount: 2
      },
      recentSessions: [
        {
          createdAt: "2026-06-23T12:00:00.000Z",
          providerLabel: "Codex",
          userInput: "summarize dashboard",
          recallBasis: "matched terms: dashboard; score: 1",
          browserTitle: "Dashboard"
        },
        {
          createdAt: "2026-06-23T11:55:00.000Z",
          providerLabel: "Hermes",
          userInput: "remember concise updates",
          recallBasis: "matched terms: concise, updates; score: 2"
        }
      ],
      memoryJournal: [
        {
          id: "pmj-20260623T120000000Z-1",
          createdAt: "2026-06-23T12:00:00.000Z",
          source: "post-turn-review",
          stage: "durable",
          turnId: "turn-1",
          providerLabel: "Codex",
          userInput: "summarize dashboard",
          action: "add",
          target: "user",
          content: "User prefers concise Chinese updates."
        },
        {
          id: "pmj-20260623T120500000Z-1",
          createdAt: "2026-06-23T12:05:00.000Z",
          source: "post-turn-review",
          stage: "pending",
          turnId: "turn-2",
          providerLabel: "Hermes",
          userInput: "bring verification evidence",
          action: "replace",
          target: "user",
          previousContent: "User prefers concise Chinese updates.",
          content: "User prefers concise Chinese-first progress updates with verification evidence."
        }
      ]
    },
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
