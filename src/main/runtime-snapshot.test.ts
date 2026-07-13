import { describe, expect, it } from "vitest";
import {
  createRuntimeSnapshotFromReplay,
  createRuntimeSnapshotStatePath,
  createRuntimeTurnMarker,
  createRuntimeTurnMarkerStatePath,
  readRuntimeSnapshotPanels,
  writeRuntimeSnapshot,
  writeRuntimeTurnMarker
} from "./runtime-snapshot";
import { createRuntimeSnapshotCurrentTurnFromTaskEvent } from "./main-runtime-snapshot-payload";
import { createStopTurnTaskEvent } from "./task-control/main-route-task-events";
import { CHROME_BUNDLE_ID } from "./task-routing";
import type { TurnReplay } from "./computer-use/turn-replay-store";
import { createTurnReplayStore } from "./computer-use/turn-replay-store";
import { createConversationRetryResultTaskEvent } from "./task-control/main-route-task-events";
import type { TaskControlSnapshot } from "../shared/task-control";

function createReplay(): TurnReplay {
  return {
    transcript: {
      command: "pwd",
      risk: {
        level: "low",
        reason: "Read-only terminal command.",
        requiresApproval: false
      },
      planner: {
        providerLabel: "External CUA",
        input: "打开 Ghostty 执行 pwd 并截图",
        command: "pwd",
        rationale: "Read the current working directory."
      },
      approvalRequired: false,
      apps: [
        {
          name: "Ghostty",
          bundleId: "com.mitchellh.ghostty",
          pid: 54502
        }
      ],
      screenshots: [
        {
          stage: "before",
          path: "/tmp/before.png",
          bundleId: "com.mitchellh.ghostty",
          pid: 54502,
          accessibilityTrusted: true,
          grounding: {
            bundleId: "com.mitchellh.ghostty",
            screenshotPath: "/tmp/before.png",
            recommendation: "structured_first",
            sources: []
          }
        }
      ],
      actions: [
        { type: "plan", providerLabel: "External CUA", command: "pwd" },
        { type: "type_text", text: "pwd" },
        {
          type: "verify",
          actionType: "type_text",
          status: "passed",
          message: "type_text helper result accepted."
        }
      ],
      outcome: "running"
    },
    timeline: [
      {
        status: "approval_required",
        command: "pwd",
        message: "Approval required (low): Read-only terminal command."
      }
    ]
  };
}

describe("runtime snapshot", () => {
  it("projects the latest bounded Finder report into current turn and replay", () => {
    const replay = createReplay();
    const finderExecutionReport = {
      schemaVersion: 1 as const,
      outcome: "partial" as const,
      counts: { planned: 3, completed: 1, failed: 1, skipped: 0, notRun: 1 },
      completedItems: [{
        operationId: "finder-op-0001",
        kind: "create_folder" as const,
        destinationRelativePath: "Images"
      }],
      failedItems: [{
        operationId: "finder-op-0002",
        kind: "move_file" as const,
        sourceRelativePath: "photo.png",
        destinationRelativePath: "Images/photo.png",
        failureCode: "collision" as const
      }],
      omittedItems: { completed: 0, failed: 0 }
    };
    replay.transcript.actions.push({
      type: "tool_result",
      turnId: "turn-finder",
      toolCallId: "tool-finder",
      route: "finder",
      status: "failed",
      artifactCount: 0,
      finderExecutionReport
    });
    replay.transcript.outcome = "failed";
    replay.timeline.push({ status: "failed", route: "finder", finderExecutionReport });

    const snapshot = createRuntimeSnapshotFromReplay({
      replay,
      currentTurn: { state: "failed", route: "finder", finderExecutionReport },
      observedAt: "2026-06-20T10:00:00.000Z"
    });

    expect(snapshot).toMatchObject({
      currentTurn: { finderExecutionReport },
      replay: {
        latestFinderExecutionReport: finderExecutionReport,
        latestToolCall: { finderExecutionReport }
      }
    });
    expect(JSON.stringify(snapshot)).not.toContain("/Users/");
  });

  it("redacts secret-like Finder item names before runtime snapshot serialization", () => {
    const replay = createReplay();
    const finderExecutionReport = {
      schemaVersion: 1 as const,
      outcome: "failed" as const,
      counts: { planned: 1, completed: 0, failed: 1, skipped: 0, notRun: 0 },
      completedItems: [],
      failedItems: [{
        operationId: "finder-op-0001",
        kind: "move_file" as const,
        sourceRelativePath: "token=runtime-secret.txt",
        destinationRelativePath: "Images/token=runtime-secret.txt",
        failureCode: "collision" as const
      }],
      omittedItems: { completed: 0, failed: 0 }
    };
    replay.timeline.push({ status: "failed", route: "finder", finderExecutionReport });

    const snapshot = createRuntimeSnapshotFromReplay({
      replay,
      currentTurn: { state: "failed", route: "finder", finderExecutionReport },
      observedAt: "2026-06-20T10:00:00.000Z"
    });
    const serialized = JSON.stringify(snapshot);

    expect(serialized).not.toContain("runtime-secret");
    expect(serialized).toContain("token=[redacted]");
  });

  it.each([
    ["completed", "completed"],
    ["provider-failed", "failed"]
  ] as const)(
    "closes a %s provider-only retry in replay and runtime state",
    (retryStatus, expectedState) => {
      const store = createTurnReplayStore();
      store.startTurn();
      store.recordTaskEvent(createConversationRetryResultTaskEvent({
        status: retryStatus,
        message: `Provider retry ${retryStatus}.`
      }));

      const replay = store.getReplay();
      expect(replay).toMatchObject({
        transcript: { outcome: expectedState },
        timeline: [{ status: expectedState }]
      });
      expect(createRuntimeSnapshotFromReplay({
        replay,
        observedAt: "2026-07-11T08:00:00.000Z"
      })).toMatchObject({
        currentTurn: {
          state: expectedState,
          stopState: "inactive"
        },
        replay: {
          outcome: expectedState
        },
        routeOutcome: {
          kind: expectedState,
          state: expectedState
        }
      });
    }
  );

  it("summarizes active turn and replay state for dashboard panels", () => {
    expect(createRuntimeSnapshotStatePath("/Users/tester"))
      .toBe("/Users/tester/Library/Application Support/skfiy/runtime-snapshot.json");

    expect(createRuntimeSnapshotFromReplay({
      replay: createReplay(),
      observedAt: "2026-06-20T10:00:00.000Z"
    })).toMatchObject({
      schemaVersion: 1,
      observedAt: "2026-06-20T10:00:00.000Z",
      currentTurn: {
        state: "approval_required",
        command: "pwd",
        targetApp: "Ghostty",
        targetBundleId: "com.mitchellh.ghostty",
        risk: "low",
        plannerProvider: "External CUA",
        approvalRequired: true,
        approvalWasRequired: true,
        approvalState: "required",
        stopState: "available",
        latestMessage: "Approval required (low): Read-only terminal command.",
        latestAction: {
          type: "verify",
          actionType: "type_text",
          status: "passed"
        },
        latestVerification: {
          type: "verify",
          actionType: "type_text",
          status: "passed"
        },
        latestScreenshot: {
          stage: "before",
          path: "[path]",
          recommendation: "structured_first",
          sourceCount: 0
        },
        source: "runtime-snapshot"
      },
      routeOutcome: {
        kind: "approval_required",
        title: "Route approval required",
        value: "approval_required",
        state: "approval_required",
        source: "runtime-snapshot",
        routeLabel: "Ghostty",
        detail: "Approval required (low): Read-only terminal command."
      },
      replay: {
        state: "available",
        outcome: "running",
        screenshotCount: 1,
        actionCount: 3,
        verificationCount: 1,
        timelineCount: 1,
        latestMessage: "Approval required (low): Read-only terminal command.",
        screenshots: [
          {
            stage: "before",
            path: "[path]"
          }
        ],
        actions: [
          {
            type: "plan",
            command: "pwd"
          },
          {
            type: "type_text",
            textLength: 3
          },
          {
            type: "verify",
            actionType: "type_text",
            status: "passed"
          }
        ],
        verifications: [
          {
            type: "verify",
            actionType: "type_text",
            status: "passed"
          }
        ],
        timelineTail: [
          {
            status: "approval_required",
            command: "pwd"
          }
        ],
        source: "runtime-snapshot"
      }
    });
  });

  it("persists one bounded canonical Task Control summary across current turn and replay", () => {
    const taskControl: TaskControlSnapshot = {
      schemaVersion: 1,
      executionId: "execution-runtime-summary",
      phase: "terminal",
      status: "failed",
      outcome: "failed",
      message: "Verification failed.",
      plan: {
        planId: "plan-runtime-summary",
        route: "finder",
        appName: "Finder",
        target: "Folder /Users/tester/Private token=secret",
        risk: {
          level: "medium",
          reason: "This operation moves files.",
          requiresApproval: true
        },
        approvalRequired: true,
        expectedVerification: "Confirm /tmp/private/output.txt token=secret",
        mutating: true
      },
      sideEffectState: "possible",
      replayAvailable: true,
      recoveryActions: ["revise_plan", "open_readiness"]
    };
    const replay: TurnReplay = {
      transcript: {
        approvalRequired: true,
        apps: [],
        screenshots: [],
        actions: [],
        outcome: "failed"
      },
      timeline: [{
        status: "failed",
        message: "Verification failed.",
        taskControl
      }]
    };

    const expectedSummary = {
      schemaVersion: 1,
      executionId: "execution-runtime-summary",
      phase: "terminal",
      status: "failed",
      outcome: "failed",
      route: "finder",
      appName: "Finder",
      target: "Folder [path] token=[redacted]",
      risk: "medium",
      approvalRequired: true,
      expectedVerification: "Confirm [path] token=[redacted]",
      sideEffectState: "possible",
      replayAvailable: true,
      recoveryActions: ["revise_plan", "open_readiness"]
    };
    const snapshot = createRuntimeSnapshotFromReplay({
      replay,
      currentTurn: { state: "failed", taskControl },
      observedAt: "2026-07-12T02:00:00.000Z"
    });

    expect(snapshot.currentTurn.taskControl).toEqual(expectedSummary);
    expect(snapshot.replay.latestTaskControl).toEqual(expectedSummary);
    expect(snapshot.replay.timelineTail).toEqual([
      expect.objectContaining({ taskControl: expectedSummary })
    ]);
    expect(JSON.stringify(snapshot)).not.toContain("/Users/tester/Private");
    expect(JSON.stringify(snapshot)).not.toContain("/tmp/private");
    expect(JSON.stringify(snapshot)).not.toContain("token=secret");
    expect(JSON.stringify(snapshot)).not.toContain("plan-runtime-summary");
  });

  it("redacts Finder paths from replay actions and live task messages", () => {
    const privateRoot = "/Users/tester/Private/finder-fixture";
    const replay: TurnReplay = {
      transcript: {
        approvalRequired: true,
        apps: [],
        screenshots: [],
        actions: [{
          type: "preview_finder_plan",
          rootPath: privateRoot,
          operationCount: 1,
          destructiveOperationCount: 0,
          createFolderCount: 0,
          moveFileCount: 1
        }, {
          type: "verify",
          actionType: "move_file",
          status: "passed",
          message: `Moved file: ${privateRoot}/photo.png -> ${privateRoot}/Images/photo.png`
        }],
        outcome: "completed"
      },
      timeline: [{
        status: "completed",
        message: `Finder completed at ${privateRoot}.`
      }]
    };

    const snapshot = createRuntimeSnapshotFromReplay({
      replay,
      currentTurn: {
        state: "completed",
        message: `Finder completed at ${privateRoot}.`
      },
      observedAt: "2026-07-12T02:00:00.000Z"
    });

    expect(JSON.stringify(snapshot)).not.toContain(privateRoot);
    expect(JSON.stringify(snapshot)).toContain("[path]");
  });

  it("records live task event state even before a replay exists", () => {
    expect(createRuntimeSnapshotFromReplay({
      replay: null,
      currentTurn: {
        status: "observing",
        message: "Capturing the desktop.",
        command: "take screenshot"
      },
      observedAt: "2026-06-20T10:01:00.000Z"
    })).toMatchObject({
      schemaVersion: 1,
      observedAt: "2026-06-20T10:01:00.000Z",
      currentTurn: {
        state: "observing",
        command: "take screenshot",
        latestMessage: "Capturing the desktop.",
        approvalRequired: false,
        approvalWasRequired: false,
        approvalState: "not-required",
        stopState: "available",
        source: "runtime-snapshot",
        updateSource: "live-task-event"
      },
      routeOutcome: {
        kind: "running",
        value: "observing",
        state: "observing",
        source: "runtime-snapshot",
        routeLabel: "unknown",
        detail: "Capturing the desktop."
      },
      replay: {
        state: "empty",
        source: "runtime-snapshot"
      }
    });
  });

  it("preserves replay confirmation and clarification outcomes in runtime route state", () => {
    expect(createRuntimeSnapshotFromReplay({
      replay: {
        ...createReplay(),
        transcript: {
          ...createReplay().transcript,
          outcome: "needs_confirmation"
        },
        timeline: []
      },
      observedAt: "2026-06-20T10:02:00.000Z"
    })).toMatchObject({
      currentTurn: {
        state: "needs_confirmation",
        approvalRequired: false,
        approvalState: "not-required",
        stopState: "inactive"
      },
      routeOutcome: {
        kind: "needs_confirmation",
        value: "needs_confirmation",
        state: "needs_confirmation"
      },
      replay: {
        outcome: "needs_confirmation"
      }
    });

    expect(createRuntimeSnapshotFromReplay({
      replay: {
        ...createReplay(),
        transcript: {
          ...createReplay().transcript,
          outcome: "needs_clarification"
        },
        timeline: []
      },
      observedAt: "2026-06-20T10:03:00.000Z"
    })).toMatchObject({
      currentTurn: {
        state: "needs_clarification",
        approvalState: "not-required"
      },
      routeOutcome: {
        kind: "needs_clarification",
        value: "needs_clarification",
        state: "needs_clarification"
      },
      replay: {
        outcome: "needs_clarification"
      }
    });
  });

  it("records Task stopped as a stopped route outcome", () => {
    expect(createRuntimeSnapshotFromReplay({
      replay: null,
      currentTurn: {
        status: "cancelled",
        command: "stop current task",
        stopTurnBehavior: {
          afterStatus: "cancelled",
          afterMessage: "Task stopped."
        }
      },
      observedAt: "2026-06-20T10:01:10.000Z"
    })).toMatchObject({
      observedAt: "2026-06-20T10:01:10.000Z",
      currentTurn: {
        state: "cancelled",
        command: "stop current task",
        stopTurnBehavior: {
          afterStatus: "cancelled",
          afterMessage: "Task stopped."
        },
        stopState: "inactive",
        updateSource: "live-task-event"
      },
      routeOutcome: {
        kind: "stopped",
        title: "Route stopped",
        value: "stopped",
        state: "cancelled",
        source: "runtime-snapshot",
        routeLabel: "unknown",
        detail: "Task stopped."
      }
    });
  });

  it("preserves the stopped route label in runtime route outcomes", () => {
    expect(createRuntimeSnapshotFromReplay({
      replay: null,
      currentTurn: createRuntimeSnapshotCurrentTurnFromTaskEvent(createStopTurnTaskEvent({
        kind: "chrome",
        bundleId: CHROME_BUNDLE_ID
      })),
      observedAt: "2026-06-20T10:01:20.000Z"
    })).toMatchObject({
      currentTurn: {
        state: "cancelled",
        route: "chrome",
        routeReason: "Task stopped.",
        stopTurnBehavior: {
          afterStatus: "cancelled",
          afterMessage: "Task stopped."
        }
      },
      routeOutcome: {
        kind: "stopped",
        title: "Route stopped",
        value: "stopped",
        state: "cancelled",
        routeLabel: "chrome",
        detail: "Task stopped."
      }
    });
  });

  it("records Chrome host policy denial as a distinct blocked route outcome", () => {
    expect(createRuntimeSnapshotFromReplay({
      replay: null,
      currentTurn: createRuntimeSnapshotCurrentTurnFromTaskEvent({
        status: "blocked",
        message: "Chrome host policy blocked this approved task: blocked.example",
        command: "summarize current Chrome page",
        route: "chrome",
        routeReason: "Chrome host policy blocked this approved task: blocked.example",
        policyKind: "chrome-host-policy"
      }),
      observedAt: "2026-06-20T10:01:15.000Z"
    })).toMatchObject({
      observedAt: "2026-06-20T10:01:15.000Z",
      currentTurn: {
        state: "blocked",
        command: "summarize current Chrome page",
        route: "chrome",
        routeReason: "Chrome host policy blocked this approved task: blocked.example",
        policyKind: "chrome-host-policy",
        latestMessage: "Chrome host policy blocked this approved task: blocked.example"
      },
      routeOutcome: {
        kind: "chrome_host_policy_denied",
        title: "Chrome host policy denied route",
        value: "chrome_host_policy_denied",
        state: "blocked",
        source: "runtime-snapshot",
        routeLabel: "chrome",
        detail: "Chrome host policy blocked this approved task: blocked.example",
        policyKind: "chrome-host-policy"
      }
    });
  });

  it("uses explicit live task route outcomes for runtime snapshots without leaking tokens", () => {
    const snapshot = createRuntimeSnapshotFromReplay({
      replay: null,
      currentTurn: createRuntimeSnapshotCurrentTurnFromTaskEvent({
        status: "blocked",
        message: "Chrome route blocked.",
        command: "summarize current Chrome page",
        route: "chrome",
        routeReason: "Fallback route reason should not replace explicit outcome.",
        routeOutcome: {
          kind: "chrome_host_policy_denied",
          title: "Chrome host policy denied route",
          value: "chrome_host_policy_denied",
          detail: "Chrome host policy blocked token=runtime-secret",
          tone: "danger",
          source: "task-event",
          routeLabel: "chrome",
          state: "blocked",
          policyKind: "chrome-host-policy"
        }
      }),
      observedAt: "2026-06-20T10:01:16.000Z"
    });

    expect(snapshot.currentTurn).toMatchObject({
      state: "blocked",
      command: "summarize current Chrome page",
      route: "chrome",
      routeReason: "Fallback route reason should not replace explicit outcome.",
      latestMessage: "Chrome route blocked."
    });
    expect(snapshot.currentTurn).not.toHaveProperty("routeOutcome");
    expect(snapshot.routeOutcome).toEqual({
      kind: "chrome_host_policy_denied",
      title: "Chrome host policy denied route",
      value: "chrome_host_policy_denied",
      detail: "Chrome host policy blocked token=[redacted]",
      tone: "danger",
      source: "task-event",
      routeLabel: "chrome",
      state: "blocked",
      policyKind: "chrome-host-policy"
    });
    expect(JSON.stringify(snapshot)).not.toContain("runtime-secret");
  });

  it("keeps replay timeline app-policy denial metadata in runtime route outcome", () => {
    expect(createRuntimeSnapshotFromReplay({
      replay: {
        transcript: {
          approvalRequired: false,
          apps: [],
          screenshots: [],
          actions: [],
          outcome: "blocked"
        },
        timeline: [
          {
            status: "blocked",
            command: "organize Finder",
            message: "Finder is denied by app policy. token=secret-token",
            route: "finder",
            routeReason: "Finder is denied by app policy. token=secret-token",
            denialKind: "app_policy",
            policyKind: "app-policy"
          }
        ]
      },
      observedAt: "2026-06-20T10:01:17.000Z"
    })).toMatchObject({
      observedAt: "2026-06-20T10:01:17.000Z",
      currentTurn: {
        state: "blocked",
        command: "organize Finder",
        route: "finder",
        routeReason: "Finder is denied by app policy. token=[redacted]",
        denialKind: "app_policy",
        policyKind: "app-policy",
        latestMessage: "Finder is denied by app policy. token=[redacted]"
      },
      routeOutcome: {
        kind: "app_policy_denied",
        title: "App policy denied route",
        value: "app_policy_denied",
        state: "blocked",
        source: "runtime-snapshot",
        routeLabel: "finder",
        detail: "Finder is denied by app policy. token=[redacted]",
        denialKind: "app_policy",
        policyKind: "app-policy"
      },
      replay: {
        timelineTail: [
          {
            status: "blocked",
            command: "organize Finder",
            route: "finder",
            routeReason: "Finder is denied by app policy. token=[redacted]",
            denialKind: "app_policy",
            policyKind: "app-policy"
          }
        ]
      }
    });
  });

  it("keeps replay timeline user denial metadata in runtime route outcome", () => {
    expect(createRuntimeSnapshotFromReplay({
      replay: {
        transcript: {
          approvalRequired: true,
          apps: [],
          screenshots: [],
          actions: [],
          outcome: "denied"
        },
        timeline: [
          {
            status: "denied",
            command: "fill Chrome form",
            message: "User denied this browser mutation.",
            route: "chrome",
            routeReason: "User denied this browser mutation.",
            denialKind: "user"
          }
        ]
      },
      observedAt: "2026-06-20T10:01:18.000Z"
    })).toMatchObject({
      observedAt: "2026-06-20T10:01:18.000Z",
      currentTurn: {
        state: "denied",
        command: "fill Chrome form",
        route: "chrome",
        routeReason: "User denied this browser mutation.",
        denialKind: "user",
        latestMessage: "User denied this browser mutation.",
        approvalRequired: false,
        approvalWasRequired: true,
        approvalState: "denied"
      },
      routeOutcome: {
        kind: "user_denied",
        title: "User denied route",
        value: "user_denied",
        state: "denied",
        source: "runtime-snapshot",
        routeLabel: "chrome",
        detail: "User denied this browser mutation.",
        denialKind: "user"
      }
    });
  });

  it("preserves live route clarification state before replay exists", () => {
    expect(createRuntimeSnapshotFromReplay({
      replay: null,
      currentTurn: {
        status: "needs_clarification",
        message: "No supported desktop control route matched this request. 请明确目标应用和动作。"
      },
      observedAt: "2026-06-20T10:01:20.000Z"
    })).toMatchObject({
      observedAt: "2026-06-20T10:01:20.000Z",
      currentTurn: {
        state: "needs_clarification",
        latestMessage: "No supported desktop control route matched this request. 请明确目标应用和动作。",
        approvalRequired: false,
        approvalState: "not-required",
        stopState: "inactive",
        updateSource: "live-task-event"
      },
      routeOutcome: {
        kind: "needs_clarification",
        title: "Route needs clarification",
        value: "needs_clarification",
        state: "needs_clarification",
        source: "runtime-snapshot",
        routeLabel: "unknown",
        detail: "No supported desktop control route matched this request. 请明确目标应用和动作。"
      }
    });
  });

  it("summarizes agent-owned tool lifecycle identity and result evidence", () => {
    expect(createRuntimeSnapshotFromReplay({
      replay: {
        transcript: {
          command: "打开 Chrome 测试页面",
          approvalRequired: true,
          apps: [],
          screenshots: [],
          actions: [
            {
              type: "tool_call",
              turnId: "turn-agent-1",
              toolCallId: "turn-agent-1-tool-1",
              route: "chrome",
              status: "planned",
              command: "打开 Chrome 测试页面"
            },
            {
              type: "approval_decision",
              turnId: "turn-agent-1",
              toolCallId: "turn-agent-1-tool-1",
              route: "chrome",
              decision: "approved"
            },
            {
              type: "tool_result",
              turnId: "turn-agent-1",
              toolCallId: "turn-agent-1-tool-1",
              route: "chrome",
              status: "completed",
              summary: "Chrome page opened.",
              evidenceSummary: "Screenshot captured.",
              artifactCount: 1
            }
          ],
          outcome: "completed"
        },
        timeline: [
          {
            status: "approval_required",
            command: "打开 Chrome 测试页面",
            turnId: "turn-agent-1",
            toolCallId: "turn-agent-1-tool-1",
            route: "chrome"
          },
          {
            status: "completed",
            command: "打开 Chrome 测试页面",
            turnId: "turn-agent-1",
            toolCallId: "turn-agent-1-tool-1",
            route: "chrome"
          }
        ]
      },
      observedAt: "2026-06-20T10:01:30.000Z"
    })).toMatchObject({
      currentTurn: {
        state: "completed",
        command: "打开 Chrome 测试页面",
        turnId: "turn-agent-1",
        toolCallId: "turn-agent-1-tool-1",
        route: "chrome",
        latestToolStatus: "completed",
        approvalRequired: false,
        approvalWasRequired: true,
        approvalState: "approved",
        latestApprovalDecision: "approved",
        stopState: "inactive"
      },
      routeOutcome: {
        kind: "completed",
        title: "Route completed",
        value: "completed",
        state: "completed",
        source: "runtime-snapshot",
        routeLabel: "chrome",
        detail: "Chrome page opened."
      },
      replay: {
        state: "available",
        outcome: "completed",
        latestToolCall: {
          type: "tool_result",
          turnId: "turn-agent-1",
          toolCallId: "turn-agent-1-tool-1",
          route: "chrome",
          status: "completed",
          evidenceSummary: "Screenshot captured.",
          artifactCount: 1
        },
        timelineTail: [
          {
            status: "approval_required",
            command: "打开 Chrome 测试页面",
            turnId: "turn-agent-1",
            toolCallId: "turn-agent-1-tool-1",
            route: "chrome"
          },
          {
            status: "completed",
            command: "打开 Chrome 测试页面",
            turnId: "turn-agent-1",
            toolCallId: "turn-agent-1-tool-1",
            route: "chrome"
          }
        ]
      }
    });
  });

  it.each([
    ["completed", "completed", "resolved", "inactive"],
    ["denied", "denied", "denied", "inactive"],
    ["blocked", "blocked", "resolved", "inactive"],
    ["failed", "failed", "resolved", "inactive"],
    ["cancelled", "cancelled", "resolved", "inactive"],
    ["needs_confirmation", "needs_confirmation", "resolved", "inactive"]
  ] as const)(
    "keeps historical approval separate from current pending state for %s turns",
    (status, outcome, approvalState, stopState) => {
      const base = createReplay();
      const replay: TurnReplay = {
        transcript: {
          ...base.transcript,
          approvalRequired: true,
          actions: [],
          outcome
        },
        timeline: [{
          status,
          command: "bounded Computer Use task",
          message: `Task is ${status}.`
        }]
      };

      expect(createRuntimeSnapshotFromReplay({
        replay,
        observedAt: "2026-06-20T10:01:40.000Z"
      }).currentTurn).toMatchObject({
        state: status,
        approvalRequired: false,
        approvalWasRequired: true,
        approvalState,
        stopState
      });
    }
  );

  it.each([
    "planned",
    "waiting",
    "observing",
    "executing",
    "verifying",
    "running",
    "approval_required"
  ])("keeps Stop available for the recoverable %s phase", (status) => {
    expect(createRuntimeSnapshotFromReplay({
      replay: null,
      currentTurn: {
        status,
        message: `Task is ${status}.`
      },
      observedAt: "2026-06-20T10:01:50.000Z"
    }).currentTurn).toMatchObject({
      state: status,
      stopState: "available"
    });
  });

  it("lets the latest live event refresh replay-derived current turn state", () => {
    expect(createRuntimeSnapshotFromReplay({
      replay: createReplay(),
      currentTurn: {
        status: "completed",
        message: "Screenshot saved: /tmp/manual.png"
      },
      observedAt: "2026-06-20T10:02:00.000Z"
    })).toMatchObject({
      currentTurn: {
        state: "completed",
        command: "pwd",
        latestMessage: "Screenshot saved: [path]",
        approvalRequired: false,
        approvalWasRequired: true,
        approvalState: "resolved",
        updateSource: "live-task-event",
        stopState: "inactive"
      },
      replay: {
        state: "available",
        screenshotCount: 1
      }
    });
  });

  it("redacts obvious secret-bearing text from snapshot summaries", () => {
    const snapshot = createRuntimeSnapshotFromReplay({
      replay: {
        transcript: {
          command: "curl https://example.test?token=super-secret",
          approvalRequired: false,
          apps: [],
          screenshots: [],
          actions: [
            {
              type: "plan",
              providerLabel: "External CUA",
              command: "echo api_key=abc123",
              rationale: "Use Bearer abc.def as the session token."
            },
            {
              type: "type_text",
              text: "password=hidden"
            }
          ],
          outcome: "running"
        },
        timeline: [
          {
            status: "executing",
            message: "Running with secret=shh",
            command: "curl https://example.test?token=super-secret"
          }
        ]
      },
      observedAt: "2026-06-20T10:00:00.000Z"
    });
    const serialized = JSON.stringify(snapshot);

    expect(snapshot.currentTurn.command).toBe("curl https://example.test?token=[redacted]");
    expect(snapshot.routeOutcome.detail).toBe("Running with secret=[redacted]");
    expect(serialized).toContain("api_key=[redacted]");
    expect(serialized).toContain("Bearer [redacted]");
    expect(serialized).toContain("secret=[redacted]");
    expect(serialized).not.toContain("super-secret");
    expect(serialized).not.toContain("abc123");
    expect(serialized).not.toContain("password=hidden");
  });

  it("writes and reads the runtime snapshot without leaking tokens", async () => {
    const files: Record<string, string> = {};
    const mkdirs: string[] = [];

    await writeRuntimeSnapshot({
      homeDir: "/Users/tester",
      replay: createReplay(),
      observedAt: "2026-06-20T10:00:00.000Z",
      io: {
        mkdir: async (targetPath) => {
          mkdirs.push(targetPath);
        },
        writeFile: async (targetPath, content) => {
          files[targetPath] = content;
        }
      }
    });

    const runtimePath = createRuntimeSnapshotStatePath("/Users/tester");

    expect(mkdirs).toEqual([
      "/Users/tester/Library/Application Support/skfiy"
    ]);
    expect(JSON.parse(files[runtimePath])).toMatchObject({
      currentTurn: {
        state: "approval_required",
        command: "pwd"
      },
      routeOutcome: {
        kind: "approval_required",
        state: "approval_required",
        routeLabel: "Ghostty"
      }
    });
    expect(files[runtimePath]).not.toContain("token=");
    expect(readRuntimeSnapshotPanels({
      homeDir: "/Users/tester",
      io: {
        exists: (targetPath) => Object.hasOwn(files, targetPath),
        readFile: (targetPath) => files[targetPath]
      }
    })).toMatchObject({
      currentTurn: {
        state: "approval_required",
        command: "pwd",
        source: "runtime-snapshot"
      },
      routeOutcome: {
        kind: "approval_required",
        state: "approval_required",
        routeLabel: "Ghostty"
      },
      replay: {
        state: "available",
        screenshotCount: 1,
        source: "runtime-snapshot"
      }
    });
  });

  it("uses an atomic temp-file rename when the runtime IO supports it", async () => {
    const files: Record<string, string> = {};
    const writes: string[] = [];
    const renames: Array<[string, string]> = [];
    const runtimePath = createRuntimeSnapshotStatePath("/Users/tester");

    await writeRuntimeSnapshot({
      homeDir: "/Users/tester",
      replay: createReplay(),
      observedAt: "2026-06-20T10:00:00.000Z",
      io: {
        mkdir: async () => {},
        writeFile: async (targetPath, content) => {
          writes.push(targetPath);
          files[targetPath] = content;
        },
        rename: async (oldPath, newPath) => {
          renames.push([oldPath, newPath]);
          files[newPath] = files[oldPath];
          delete files[oldPath];
        }
      }
    });

    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatch(/runtime-snapshot\.json\.tmp-/);
    expect(renames).toEqual([[writes[0], runtimePath]]);
    expect(JSON.parse(files[runtimePath])).toMatchObject({
      schemaVersion: 1,
      currentTurn: {
        state: "approval_required"
      }
    });
  });

  it("writes a sanitized runtime turn marker for missing-snapshot diagnostics", async () => {
    const files: Record<string, string> = {};
    const writes: string[] = [];
    const renames: Array<[string, string]> = [];
    const markerPath = createRuntimeTurnMarkerStatePath("/Users/tester");

    expect(markerPath)
      .toBe("/Users/tester/Library/Application Support/skfiy/runtime-turn-marker.json");
    expect(createRuntimeTurnMarker({
      currentTurn: {
        status: "executing",
        message: "Using Bearer abc.def and token=super-secret",
        command: "curl https://example.test?api_key=abc123",
        stopTurnBehavior: {
          beforeStatus: "approval_required",
          afterStatus: "cancelled",
          afterMessage: "Task stopped with token=super-secret."
        }
      },
      observedAt: "2026-06-20T10:03:00.000Z"
    })).toMatchObject({
      schemaVersion: 1,
      observedAt: "2026-06-20T10:03:00.000Z",
      currentTurn: {
        state: "executing",
        source: "runtime-turn-marker",
        updateSource: "live-task-event",
        command: "curl https://example.test?api_key=[redacted]",
        latestMessage: "Using Bearer [redacted] and token=[redacted]",
        stopTurnBehavior: {
          beforeStatus: "approval_required",
          afterStatus: "cancelled",
          afterMessage: "Task stopped with token=[redacted]"
        }
      }
    });

    await writeRuntimeTurnMarker({
      homeDir: "/Users/tester",
      currentTurn: {
        status: "executing",
        message: "Using Bearer abc.def and token=super-secret",
        command: "curl https://example.test?api_key=abc123"
      },
      observedAt: "2026-06-20T10:03:00.000Z",
      io: {
        mkdir: async () => {},
        writeFile: async (targetPath, content) => {
          writes.push(targetPath);
          files[targetPath] = content;
        },
        rename: async (oldPath, newPath) => {
          renames.push([oldPath, newPath]);
          files[newPath] = files[oldPath];
          delete files[oldPath];
        }
      }
    });

    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatch(/runtime-turn-marker\.json\.tmp-/);
    expect(renames).toEqual([[writes[0], markerPath]]);
    expect(JSON.parse(files[markerPath])).toMatchObject({
      schemaVersion: 1,
      currentTurn: {
        state: "executing",
        source: "runtime-turn-marker"
      }
    });
    expect(files[markerPath]).not.toContain("super-secret");
    expect(files[markerPath]).not.toContain("abc123");
  });
});
