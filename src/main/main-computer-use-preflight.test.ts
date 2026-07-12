import { describe, expect, it } from "vitest";

import {
  createAppPolicyPreflightDecision,
  createChromeHostPolicyPreflightDecision,
  createComputerUseExecutionReadinessPreflightDecision,
  createFinderExecutionReadinessPreflightDecision,
  createTmuxSupervisionExecutionReadinessPreflightDecision
} from "./main-computer-use-preflight";
import { createFinderExecutionPlanBinding } from "./orchestrator/finder-task";
import {
  CHROME_BUNDLE_ID,
  FINDER_BUNDLE_ID,
  GHOSTTY_BUNDLE_ID
} from "./task-routing";

const ghosttyRoute = {
  kind: "ghostty",
  bundleId: GHOSTTY_BUNDLE_ID
} as const;

const chromeRoute = {
  kind: "chrome",
  bundleId: CHROME_BUNDLE_ID
} as const;

const finderRoute = {
  kind: "finder",
  bundleId: FINDER_BUNDLE_ID
} as const;
const tmuxRoute = {
  kind: "tmux_supervision",
  sessionName: "money-run"
} as const;

describe("main Computer Use preflight", () => {
  it("turns a typed Finder preparation blocker into a terminal result before approval", () => {
    const decision = createFinderExecutionReadinessPreflightDecision({
      command: "整理 Finder 选中文件夹",
      preparation: {
        kind: "blocked",
        blocker: {
          code: "finder_target_unresolved",
          reason: "The Finder route needs exactly one selected folder before it can be prepared.",
          nextAction: "Select exactly one Finder folder, then retry."
        }
      },
      route: finderRoute
    });

    expect(decision).toMatchObject({
      kind: "blocked",
      taskEvent: {
        status: "blocked",
        policyKind: "finder_target_unresolved",
        route: "finder",
        routeOutcome: { kind: "blocked", value: "blocked" }
      },
      toolResult: { status: "blocked" }
    });
    expect(JSON.stringify(decision)).not.toContain("/Users/");
  });

  it("carries a defensive exact Finder preview into the approval gate", () => {
    const preview = {
      rootPath: "/tmp/finder-ready",
      operationCount: 2,
      destructiveOperationCount: 0,
      createFolders: ["/tmp/finder-ready/Images"],
      moveFiles: [{
        from: "/tmp/finder-ready/photo.png",
        to: "/tmp/finder-ready/Images/photo.png"
      }]
    };
    const preparation = {
      kind: "ready" as const,
      targetKind: "absolute_path" as const,
      resolvedRoot: "/tmp/finder-ready",
      preview,
      executionPlan: createFinderExecutionPlanBinding(
        "/tmp/finder-ready",
        "absolute_path",
        [
          { type: "create_folder", path: "/tmp/finder-ready/Images" },
          {
            type: "move_file",
            from: "/tmp/finder-ready/photo.png",
            to: "/tmp/finder-ready/Images/photo.png"
          }
        ]
      )
    };
    const decision = createFinderExecutionReadinessPreflightDecision({
      command: "整理 Finder 测试文件夹 /tmp/finder-ready",
      preparation,
      route: finderRoute
    });

    expect(decision).toEqual({
      kind: "continue",
      finderPlanPreview: preview,
      finderExecutionPlan: preparation.executionPlan
    });
    expect(decision.kind).toBe("continue");
    if (decision.kind === "continue" && decision.finderPlanPreview) {
      expect(decision.finderPlanPreview).not.toBe(preview);
      expect(decision.finderPlanPreview.moveFiles[0]).not.toBe(preview.moveFiles[0]);
    }
  });

  it("blocks a changed Finder preview after approval before any action resumes", () => {
    const approvedPlanPreview = {
      rootPath: "/tmp/finder-ready",
      operationCount: 2,
      destructiveOperationCount: 0,
      createFolders: ["/tmp/finder-ready/Images"],
      moveFiles: [{
        from: "/tmp/finder-ready/photo.png",
        to: "/tmp/finder-ready/Images/photo.png"
      }]
    };
    const decision = createFinderExecutionReadinessPreflightDecision({
      approvedPlanPreview,
      command: "整理 Finder 测试文件夹 /tmp/finder-ready",
      preparation: {
        kind: "ready",
        targetKind: "absolute_path",
        resolvedRoot: "/tmp/finder-ready",
        executionPlan: createFinderExecutionPlanBinding(
          "/tmp/finder-ready",
          "absolute_path",
          [
            { type: "create_folder", path: "/tmp/finder-ready/Images" },
            {
              type: "move_file",
              from: "/tmp/finder-ready/photo.png",
              to: "/tmp/finder-ready/Images/photo.png"
            },
            {
              type: "move_file",
              from: "/tmp/finder-ready/archive.zip",
              to: "/tmp/finder-ready/Archives/archive.zip"
            }
          ]
        ),
        preview: {
          ...approvedPlanPreview,
          operationCount: 4,
          moveFiles: [
            ...approvedPlanPreview.moveFiles,
            {
              from: "/tmp/finder-ready/archive.zip",
              to: "/tmp/finder-ready/Archives/archive.zip"
            }
          ]
        }
      },
      route: finderRoute
    });

    expect(decision).toMatchObject({
      kind: "blocked",
      taskEvent: {
        status: "blocked",
        policyKind: "finder-plan-changed-after-approval",
        message: expect.stringContaining("changed after approval")
      }
    });
  });

  it("blocks a replacement identity change even when the public preview is unchanged", () => {
    const createReplacementBinding = (inode: number) => {
      const binding = createFinderExecutionPlanBinding(
        "/tmp/finder-ready",
        "absolute_path",
        [{
          type: "move_file" as const,
          from: "/tmp/finder-ready/photo.png",
          to: "/tmp/finder-ready/Images/photo.png"
        }]
      );
      binding.collisionPolicy = "replace";
      const move = binding.operations[0];
      if (move.type !== "move_file") throw new Error("Expected Finder move.");
      move.resolution = "replace";
      move.replaceEligible = true;
      move.expectedDestinationIdentity = {
        device: 7,
        inode,
        size: 64,
        modifiedAtMs: 100,
        changedAtMs: 200
      };
      return binding;
    };
    const approvedExecutionPlan = createReplacementBinding(11);
    const preparation = {
      kind: "ready" as const,
      targetKind: "absolute_path" as const,
      resolvedRoot: "/tmp/finder-ready",
      preview: {
        rootPath: "/tmp/finder-ready",
        operationCount: 1,
        destructiveOperationCount: 1,
        createFolders: [],
        moveFiles: [{
          from: "/tmp/finder-ready/photo.png",
          to: "/tmp/finder-ready/Images/photo.png"
        }]
      },
      executionPlan: createReplacementBinding(12)
    };

    expect(createFinderExecutionReadinessPreflightDecision({
      approvedExecutionPlan,
      approvedPlanPreview: preparation.preview,
      command: "整理 Finder 测试文件夹 /tmp/finder-ready",
      preparation,
      route: finderRoute
    })).toMatchObject({
      kind: "blocked",
      taskEvent: { policyKind: "finder-plan-changed-after-approval" }
    });
  });

  it("continues tmux supervision only for an exact observable read-only probe", () => {
    expect(createTmuxSupervisionExecutionReadinessPreflightDecision({
      command: "observe tmux session money-run",
      probe: {
        state: "observable",
        sessionName: "money-run",
        reason: "tmux session money-run is observable through read-only probes.",
        mutatesSession: false
      },
      route: tmuxRoute
    })).toEqual({ kind: "continue" });

    expect(createTmuxSupervisionExecutionReadinessPreflightDecision({
      command: "observe tmux session money-run",
      probe: {
        state: "observable",
        sessionName: "different-session",
        reason: "A different session was observed.",
        mutatesSession: false
      },
      route: tmuxRoute
    })).toMatchObject({
      kind: "blocked",
      taskEvent: {
        status: "blocked",
        route: "tmux_supervision",
        routeOutcome: { kind: "blocked", value: "blocked" }
      },
      toolResult: { status: "blocked" }
    });
  });

  it("fails missing and unknown tmux targets closed before approval", () => {
    for (const probe of [
      {
        state: "missing" as const,
        sessionName: "money-run",
        reason: "tmux session money-run was not found. Start it, then retry.",
        mutatesSession: false as const
      },
      {
        state: "unknown" as const,
        sessionName: "money-run",
        reason: "tmux session money-run readiness could not be confirmed with read-only probes. Check tmux readiness, then retry.",
        mutatesSession: false as const
      }
    ]) {
      expect(createTmuxSupervisionExecutionReadinessPreflightDecision({
        command: "observe tmux session money-run",
        probe,
        route: tmuxRoute
      })).toMatchObject({
        kind: "blocked",
        taskEvent: {
          status: "blocked",
          command: "observe tmux session money-run",
          route: "tmux_supervision",
          routeOutcome: {
            kind: "blocked",
            value: "blocked",
            routeLabel: "tmux_supervision"
          }
        },
        toolResult: { status: "blocked" }
      });
    }
  });

  it("continues only when live desktop permissions and session readiness are proven", () => {
    for (const route of [ghosttyRoute, chromeRoute, finderRoute]) {
      expect(createComputerUseExecutionReadinessPreflightDecision({
        command: "bounded Computer Use task",
        desktopSession: {
          state: "controllable",
          status: { controllable: true },
          reason: "Desktop session is controllable."
        },
        permissions: {
          screenRecording: { state: "granted" },
          accessibility: { state: "granted" }
        },
        route
      })).toEqual({ kind: "continue" });
    }
  });

  it("blocks a known permission failure before approval can be requested", () => {
    expect(createComputerUseExecutionReadinessPreflightDecision({
      command: "run pwd in Ghostty",
      desktopSession: {
        state: "controllable",
        status: { controllable: true },
        reason: "Desktop session is controllable."
      },
      permissions: {
        screenRecording: { state: "denied" },
        accessibility: { state: "granted" }
      },
      route: ghosttyRoute
    })).toMatchObject({
      kind: "blocked",
      taskEvent: {
        status: "blocked",
        message: "Screen Recording permission is denied. Open readiness details, grant it to skfiy, then retry.",
        command: "run pwd in Ghostty",
        route: "ghostty",
        routeOutcome: {
          kind: "blocked",
          value: "blocked",
          routeLabel: "ghostty"
        }
      },
      toolResult: {
        status: "blocked",
        summary: "Screen Recording permission is denied. Open readiness details, grant it to skfiy, then retry."
      }
    });
  });

  it("fails closed on unknown readiness and preserves a locked-session blocker", () => {
    expect(createComputerUseExecutionReadinessPreflightDecision({
      command: "organize Downloads in Finder",
      desktopSession: {
        state: "unknown",
        status: null,
        reason: "Desktop session status is unknown."
      },
      permissions: {
        screenRecording: { state: "granted" },
        accessibility: { state: "granted" }
      },
      route: finderRoute
    })).toMatchObject({
      kind: "blocked",
      taskEvent: {
        status: "blocked",
        message: "Desktop session status is unknown. Open readiness details and retry."
      }
    });

    expect(createComputerUseExecutionReadinessPreflightDecision({
      command: "open https://example.test in Chrome",
      desktopSession: {
        state: "blocked",
        status: {
          controllable: false,
          frontmostBundleId: "com.apple.loginwindow",
          mainDisplayAsleep: true
        },
        reason: "Main display is asleep and desktop session is locked by loginwindow. Wake and unlock the Mac, then retry."
      },
      permissions: {
        screenRecording: { state: "granted" },
        accessibility: { state: "granted" }
      },
      route: chromeRoute
    })).toMatchObject({
      kind: "blocked",
      taskEvent: {
        status: "blocked",
        message: "Main display is asleep and desktop session is locked by loginwindow. Wake and unlock the Mac, then retry."
      }
    });
  });

  it("reports an ungranted Accessibility state independently from Screen Recording", () => {
    expect(createComputerUseExecutionReadinessPreflightDecision({
      command: "organize Downloads in Finder",
      desktopSession: {
        state: "controllable",
        status: { controllable: true },
        reason: "Desktop session is controllable."
      },
      permissions: {
        screenRecording: { state: "granted" },
        accessibility: { state: "not-determined" }
      },
      route: finderRoute
    })).toMatchObject({
      kind: "blocked",
      taskEvent: {
        status: "blocked",
        message: "Accessibility permission has not been granted. Open readiness details, grant it to skfiy, then retry."
      }
    });
  });

  it("turns denied app policy into a routed blocked task event and tool result", () => {
    expect(createAppPolicyPreflightDecision({
      appPolicy: {
        decision: "deny",
        reason: "Ghostty is denied by app policy."
      },
      approved: false,
      command: "run pwd in Ghostty",
      mode: "active",
      route: ghosttyRoute
    })).toMatchObject({
      kind: "blocked",
      taskEvent: {
        status: "blocked",
        message: "Ghostty is denied by app policy.",
        command: "run pwd in Ghostty",
        route: "ghostty",
        denialKind: "app_policy",
        policyKind: "app-policy",
        routeOutcome: {
          kind: "app_policy_denied",
          value: "app_policy_denied",
          routeLabel: "ghostty",
          source: "task-event"
        }
      },
      toolResult: {
        status: "blocked",
        summary: "Ghostty is denied by app policy.",
        evidence: {
          summary: "Ghostty is denied by app policy."
        }
      }
    });
  });

  it("keeps ask app policy as an approval request until the turn is approved", () => {
    expect(createAppPolicyPreflightDecision({
      appPolicy: {
        decision: "ask",
        reason: "Finder requires approval by app policy."
      },
      approved: false,
      command: "organize Downloads in Finder",
      mode: "quiet",
      route: finderRoute
    })).toMatchObject({
      kind: "approval_required",
      approvalRequest: {
        command: "organize Downloads in Finder",
        mode: "quiet",
        route: finderRoute,
        reason: "Finder requires approval by app policy."
      },
      taskEvent: {
        status: "approval_required",
        message: "Approval required (app policy): Finder requires approval by app policy.",
        route: "finder",
        policyKind: "app-policy",
        routeOutcome: {
          kind: "approval_required",
          value: "approval_required",
          routeLabel: "finder",
          source: "task-event"
        }
      }
    });
  });

  it("continues after allow policy or a previously approved ask policy", () => {
    expect(createAppPolicyPreflightDecision({
      appPolicy: {
        decision: "allow",
        reason: "Ghostty is allowed by app policy."
      },
      approved: false,
      command: "run pwd in Ghostty",
      mode: "active",
      route: ghosttyRoute
    })).toEqual({ kind: "continue" });

    expect(createAppPolicyPreflightDecision({
      appPolicy: {
        decision: "ask",
        reason: "Chrome requires approval by app policy."
      },
      approved: true,
      command: "open https://example.test in Chrome",
      mode: "active",
      route: chromeRoute
    })).toEqual({ kind: "continue" });
  });

  it("turns blocked Chrome host policy into a routed blocked task event and tool result", () => {
    expect(createChromeHostPolicyPreflightDecision({
      command: "open https://blocked.example in Chrome",
      result: {
        status: "blocked",
        host: "blocked.example",
        reason: "blocked_host"
      },
      route: chromeRoute
    })).toMatchObject({
      kind: "blocked",
      taskEvent: {
        status: "blocked",
        message: "Chrome host policy blocked this approved task: blocked.example",
        command: "open https://blocked.example in Chrome",
        route: "chrome",
        policyKind: "chrome-host-policy",
        routeOutcome: {
          kind: "chrome_host_policy_denied",
          value: "chrome_host_policy_denied",
          routeLabel: "chrome",
          source: "task-event"
        }
      },
      toolResult: {
        status: "blocked",
        summary: "Chrome host policy blocked this approved task: blocked.example"
      }
    });
  });

  it("turns failed Chrome host policy approval into a routed failed task event and tool result", () => {
    expect(createChromeHostPolicyPreflightDecision({
      command: "open https://example.test in Chrome",
      result: {
        status: "failed",
        host: "example.test",
        message: "policy file is invalid"
      },
      route: chromeRoute
    })).toMatchObject({
      kind: "failed",
      taskEvent: {
        status: "failed",
        message: "Chrome host policy approval failed: policy file is invalid",
        route: "chrome",
        policyKind: "chrome-host-policy",
        routeOutcome: {
          kind: "failed",
          value: "failed",
          routeLabel: "chrome",
          source: "task-event"
        }
      },
      toolResult: {
        status: "failed",
        summary: "Chrome host policy approval failed: policy file is invalid"
      }
    });
  });

  it("emits a replayable host-policy allowance only when the current turn policy changed", () => {
    expect(createChromeHostPolicyPreflightDecision({
      command: "open https://example.test in Chrome",
      result: {
        status: "updated",
        host: "example.test",
        action: "allow_current_turn",
        grant: {
          turnId: "assistant-turn-1",
          toolCallId: "assistant-turn-1-tool-1",
          host: "example.test"
        }
      },
      route: chromeRoute
    })).toMatchObject({
      kind: "allowed_current_turn",
      taskEvent: {
        status: "executing",
        message: "Chrome host policy allowed for current turn: example.test",
        route: "chrome",
        policyKind: "chrome-host-policy",
        routeOutcome: {
          kind: "running",
          value: "executing",
          routeLabel: "chrome",
          source: "task-event"
        }
      }
    });

    expect(createChromeHostPolicyPreflightDecision({
      command: "open https://example.test in Chrome",
      result: {
        status: "already_allowed",
        host: "example.test",
        scope: "always"
      },
      route: chromeRoute
    })).toEqual({ kind: "continue" });

    expect(createChromeHostPolicyPreflightDecision({
      command: "focus Chrome",
      result: {
        status: "skipped",
        reason: "missing_http_host"
      },
      route: chromeRoute
    })).toEqual({ kind: "continue" });
  });
});
