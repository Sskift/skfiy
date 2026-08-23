import { describe, expect, it } from "vitest";
import { createComputerUseTaskEventDispatch } from "./main-task-event-dispatch";
import type { FinderPlanPreview } from "../orchestrator/finder-task";
import type { ExecutableCommandRoute } from "../task-routing";

const ghosttyRoute: ExecutableCommandRoute = {
  kind: "ghostty",
  bundleId: "com.mitchellh.ghostty"
};

const finderRoute: ExecutableCommandRoute = {
  kind: "finder",
  bundleId: "com.apple.finder"
};

const chromeRoute: ExecutableCommandRoute = {
  kind: "chrome",
  bundleId: "com.google.Chrome"
};

const planPreview: FinderPlanPreview = {
  rootPath: "/tmp/skfiy-fixture",
  operationCount: 1,
  destructiveOperationCount: 0,
  createFolders: ["Images"],
  moveFiles: [{ from: "/tmp/skfiy-fixture/photo.png", to: "/tmp/skfiy-fixture/Images/photo.png" }]
};

describe("createComputerUseTaskEventDispatch", () => {
  it("projects a started route into an explicit waiting phase", () => {
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: false,
      command: "run pwd in Ghostty",
      event: {
        type: "started",
        command: "pwd",
        risk: {
          level: "low",
          reason: "Read-only terminal command.",
          requiresApproval: false
        }
      },
      mode: "active",
      finderPlanApproved: false,
      route: ghosttyRoute
    });

    expect(dispatch).toMatchObject({
      taskStatus: {
        status: "waiting",
        message: "Risk low: Read-only terminal command.",
        replayReset: true,
        route: "ghostty"
      },
      toolResult: undefined
    });
    expect(dispatch.approvalRequest).toBeUndefined();
  });

  it("projects a finalized Finder cancellation and its exact ledger into one terminal result", () => {
    const report = {
      schemaVersion: 1 as const,
      outcome: "failed" as const,
      counts: { planned: 1, completed: 0, failed: 1, skipped: 0, notRun: 0 },
      completedItems: [],
      failedItems: [{
        operationId: "finder-op-0001",
        kind: "move_file" as const,
        sourceRelativePath: "photo.png",
        destinationRelativePath: "Images/photo.png",
        failureCode: "cancelled" as const
      }],
      omittedItems: { completed: 0, failed: 0 }
    };
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: true,
      command: "organize Finder fixture",
      event: {
        type: "cancelled",
        command: "Finder organization plan",
        summary: "Finder task stopped with finalized results.",
        finderExecutionReport: report
      },
      finderPlanApproved: true,
      mode: "active",
      route: finderRoute
    });

    expect(dispatch).toMatchObject({
      taskStatus: {
        status: "cancelled",
        finderExecutionReport: report,
        route: "finder"
      },
      toolResult: {
        status: "cancelled",
        finderExecutionReport: report
      }
    });
  });

  it("turns unapproved risk events into approval requests and route-aware task status", () => {
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: false,
      command: "run pwd in Ghostty",
      event: {
        type: "approval_required",
        command: "pwd",
        risk: {
          level: "medium",
          reason: "Terminal command needs approval.",
          requiresApproval: true
        }
      },
      mode: "active",
      finderPlanApproved: false,
      route: ghosttyRoute
    });

    expect(dispatch).toMatchObject({
      approvalRequest: {
        command: "pwd",
        gate: "action-plan",
        reason: "Terminal command needs approval."
      },
      taskStatus: {
        status: "approval_required",
        message: "Approval required (medium): Terminal command needs approval.",
        command: "pwd",
        route: "ghostty",
        routeOutcome: {
          kind: "approval_required",
          value: "approval_required",
          routeLabel: "ghostty",
          source: "task-event"
        }
      },
      toolResult: undefined
    });
  });

  it("keeps replayed approval-risk evidence executing after the bound plan was approved", () => {
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: true,
      command: "run mkdir fixture in Ghostty",
      event: {
        type: "approval_required",
        command: "mkdir fixture",
        risk: {
          level: "medium",
          reason: "Terminal command needs approval.",
          requiresApproval: true
        }
      },
      finderPlanApproved: false,
      mode: "active",
      route: ghosttyRoute
    });

    expect(dispatch.approvalRequest).toBeUndefined();
    expect(dispatch.taskStatus).toMatchObject({
      status: "executing",
      message: "Approval satisfied (medium): Terminal command needs approval.",
      route: "ghostty",
      routeOutcome: {
        kind: "running",
        value: "executing"
      }
    });
  });

  it("keeps Finder plan confirmation distinct from initial Computer Use approval", () => {
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: true,
      command: "整理 Finder 测试文件夹 /tmp/skfiy-fixture",
      event: {
        type: "plan_confirmation_required",
        command: "Finder organization plan",
        preview: planPreview,
        reason: "Confirm moving 1 file."
      },
      mode: "active",
      finderPlanApproved: false,
      route: finderRoute
    });

    expect(dispatch.approvalRequest).toEqual({
      command: "整理 Finder 测试文件夹 /tmp/skfiy-fixture",
      gate: "finder-plan",
      approvedPlanPreview: planPreview,
      reason: "Confirm moving 1 file."
    });
    expect(dispatch.taskStatus).toMatchObject({
      status: "approval_required",
      message: "Finder plan confirmation required: Confirm moving 1 file.",
      command: "Finder organization plan",
      route: "finder"
    });
    expect(dispatch.taskStatus.finderPlanPreview).toEqual(planPreview);
    expect(dispatch.toolResult).toBeUndefined();
  });

  it("turns Chrome form submission into a distinct value-free approval request", () => {
    const binding = {
      schemaVersion: 1 as const,
      url: "https://example.test/form",
      fieldSelectors: ["#name", "#role"],
      submitSelector: "#submit"
    };
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: true,
      chromeSubmitApproved: false,
      command: "fill Chrome test form",
      event: {
        type: "submit_confirmation_required",
        command: "https://example.test/form",
        binding,
        reason: "Confirm submitting 2 non-sensitive fields with #submit."
      },
      mode: "active",
      finderPlanApproved: false,
      route: chromeRoute
    });

    expect(dispatch.approvalRequest).toEqual({
      command: "fill Chrome test form",
      gate: "chrome-submit",
      approvedChromeSubmitBinding: binding,
      reason: "Confirm submitting 2 non-sensitive fields with #submit."
    });
    expect(dispatch.taskStatus).toMatchObject({
      status: "approval_required",
      message: "Chrome form submission confirmation required: Confirm submitting 2 non-sensitive fields with #submit.",
      route: "chrome"
    });
    expect(JSON.stringify(dispatch)).not.toContain("private-value");
  });

  it("turns blocked-risk approval events into one blocked terminal result without pending approval", () => {
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: false,
      command: "run an unsupported instruction in Ghostty",
      event: {
        type: "approval_required",
        command: "unsupported instruction",
        risk: {
          level: "blocked",
          reason: "Terminal input is not an executable supported command.",
          requiresApproval: true
        }
      },
      mode: "active",
      finderPlanApproved: false,
      route: ghosttyRoute
    });

    expect(dispatch.approvalRequest).toBeUndefined();
    expect(dispatch.taskStatus).toMatchObject({
      status: "blocked",
      message: "Terminal input is not an executable supported command.",
      command: "unsupported instruction",
      route: "ghostty",
      routeOutcome: {
        kind: "blocked",
        value: "blocked",
        routeLabel: "ghostty"
      }
    });
    expect(dispatch.toolResult).toEqual({
      status: "blocked",
      summary: "Terminal input is not an executable supported command.",
      evidence: {
        summary: "Computer Use route was blocked before execution."
      }
    });
  });

  it("projects successful verification evidence through an explicit verifying phase", () => {
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: true,
      command: "run pwd in Ghostty",
      event: {
        type: "action_verified",
        actionType: "press_key",
        status: "passed",
        message: "press_key helper result accepted."
      },
      mode: "active",
      finderPlanApproved: true,
      route: ghosttyRoute
    });

    expect(dispatch.approvalRequest).toBeUndefined();
    expect(dispatch.toolResult).toBeUndefined();
    expect(dispatch.taskStatus).toMatchObject({
      status: "verifying",
      message: "Verified press_key: press_key helper result accepted.",
      route: "ghostty"
    });
  });

  it("returns terminal tool results for completed orchestration events", () => {
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: true,
      command: "run pwd in Ghostty",
      event: {
        type: "completed",
        command: "pwd",
        summary: "pwd completed."
      },
      mode: "quiet",
      finderPlanApproved: true,
      route: ghosttyRoute
    });

    expect(dispatch.approvalRequest).toBeUndefined();
    expect(dispatch.taskStatus).toMatchObject({
      status: "completed",
      message: "pwd completed.",
      route: "ghostty",
      routeOutcome: {
        kind: "completed",
        value: "completed",
        routeLabel: "ghostty",
        source: "task-event"
      }
    });
    expect(dispatch.toolResult).toEqual({
      status: "completed",
      summary: "pwd completed.",
      evidence: {
        summary: "Computer Use route completed with replayed orchestration events."
      }
    });
  });

  it("keeps non-resumable verification failures terminal and failed on both projections", () => {
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: true,
      command: "run pwd in Ghostty",
      event: {
        type: "verification_failed",
        stage: "after",
        reason: "Expected terminal completion marker was not observed."
      },
      mode: "active",
      finderPlanApproved: true,
      route: ghosttyRoute
    });

    expect(dispatch.approvalRequest).toBeUndefined();
    expect(dispatch.taskStatus).toMatchObject({
      status: "failed",
      message: "Verification failed (after): Expected terminal completion marker was not observed.",
      route: "ghostty",
      routeOutcome: {
        kind: "failed",
        value: "failed",
        routeLabel: "ghostty",
        source: "task-event"
      }
    });
    expect(dispatch.toolResult).toEqual({
      status: "failed",
      summary: "Expected terminal completion marker was not observed.",
      evidence: {
        summary: "Computer Use route stopped during after verification."
      }
    });
  });

  it("keeps confirmation-required verification distinct and terminal", () => {
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: true,
      command: "run pwd in Ghostty",
      event: {
        type: "action_verified",
        actionType: "command_completion",
        status: "needs_user_confirmation",
        reason: "Completion marker was not observed."
      },
      mode: "active",
      finderPlanApproved: true,
      route: ghosttyRoute
    });

    expect(dispatch.taskStatus).toMatchObject({
      status: "needs_confirmation",
      routeOutcome: { kind: "needs_confirmation" }
    });
    expect(dispatch.toolResult).toMatchObject({
      status: "failed",
      summary: "Completion marker was not observed."
    });
  });

  it("keeps extracted Chrome page text out of the default completion event", () => {
    const dispatch = createComputerUseTaskEventDispatch({
      actionApproved: true,
      command: "打开 Chrome 测试页面 https://example.test 并提取正文",
      event: {
        type: "completed",
        command: "https://example.test",
        summary: "Chrome test page extracted: private page body"
      },
      mode: "active",
      finderPlanApproved: false,
      route: chromeRoute
    });

    expect(dispatch.taskStatus.message).toBe(
      "Chrome page action completed; verification evidence is available in replay."
    );
    expect(dispatch.taskStatus.message).not.toContain("private page body");
    expect(dispatch.toolResult?.summary).toContain("private page body");
  });
});
