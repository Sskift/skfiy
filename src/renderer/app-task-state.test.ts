import { describe, expect, it } from "vitest";

import {
  appendAssistantConversationReply,
  appendAssistantConversationSubmission,
  appendAssistantConversationSubmissionFailure,
  createAssistantInputSubmissionTransition,
  createConversationRetryTaskView,
  createTaskActionFailureView,
  createTaskEventUiTransition,
  createInitialTaskView,
  createAssistantSubmissionFailureTaskView,
  createAssistantSubmissionTaskView,
  createStopTurnUiTransition,
  createTaskStatusView,
  createTaskViewFromEvent,
  createTaskViewFromTaskControl,
  isAssistantConversationReplyEvent,
  preserveActiveTaskControlView,
  readAssistantConversationReply,
  removePendingAssistantConversationMessages,
  shouldStopCurrentTurnFromKeyboard,
  shouldSubmitAssistantInputFromKeyboard,
  updateAssistantConversationForTaskEvent,
  updateReplayRecordsForTaskEvent,
  type AssistantConversationMessage,
  type TaskActionFailure
} from "./app-task-state";
import type { ObserveAppReplayRecord } from "./app-types";
import type { TaskControlSnapshot } from "../shared/task-control";

function createReplayRecord(stage: ObserveAppReplayRecord["stage"], screenshotPath: string): ObserveAppReplayRecord {
  return {
    stage,
    bundleId: "com.example.App",
    isRunning: true,
    isActive: true,
    screenshotPath
  };
}

describe("app task state", () => {
  it("hydrates renderer task state from the strict Task Control snapshot", () => {
    const snapshot: TaskControlSnapshot = {
      schemaVersion: 1,
      executionId: "execution-1",
      phase: "terminal",
      status: "app_policy_denied",
      outcome: "app_policy_denied",
      message: "Chrome is denied by app policy.",
      plan: {
        planId: "plan-1",
        route: "chrome",
        appName: "Chrome",
        target: "example.test",
        risk: {
          level: "medium",
          reason: "The request would change the page.",
          requiresApproval: true
        },
        approvalRequired: true,
        expectedVerification: "Confirm the requested page state.",
        mutating: true
      },
      sideEffectState: "none",
      replayAvailable: true,
      recoveryActions: ["open_readiness"]
    };

    expect(createTaskViewFromTaskControl(snapshot)).toEqual({
      status: "denied",
      message: "Chrome is denied by app policy.",
      route: "chrome",
      taskControl: snapshot
    });
  });

  it("keeps the Task Control phase authoritative over a late raw lifecycle status", () => {
    const snapshot: TaskControlSnapshot = {
      schemaVersion: 1,
      executionId: "execution-authoritative",
      phase: "executing",
      status: "executing",
      message: "Executing the approved plan.",
      plan: {
        planId: "plan-authoritative",
        route: "finder",
        appName: "Finder",
        target: "Selected Finder folder",
        risk: {
          level: "medium",
          reason: "Finder organization can move files.",
          requiresApproval: true
        },
        approvalRequired: true,
        expectedVerification: "Verify every approved file operation.",
        mutating: true
      },
      sideEffectState: "none",
      replayAvailable: true,
      recoveryActions: []
    };

    expect(createTaskViewFromEvent({
      status: "waiting",
      message: "Raw adapter restarted.",
      route: "finder",
      taskControl: snapshot
    })).toMatchObject({
      status: "executing",
      message: "Executing the approved plan.",
      route: "finder",
      taskControl: snapshot
    });
  });

  it("preserves an active Task Control view from unrelated transient task state", () => {
    const snapshot: TaskControlSnapshot = {
      schemaVersion: 1,
      executionId: "execution-preserved",
      phase: "approval",
      status: "approval_required",
      message: "Review this plan.",
      plan: {
        planId: "plan-preserved",
        route: "ghostty",
        appName: "Ghostty",
        target: "skfiy-shell",
        risk: {
          level: "medium",
          reason: "This command can change local state.",
          requiresApproval: true
        },
        approvalRequired: true,
        expectedVerification: "Confirm the bounded command result.",
        mutating: true
      },
      approval: {
        gate: "action-plan",
        planId: "plan-preserved"
      },
      sideEffectState: "none",
      replayAvailable: false,
      recoveryActions: []
    };
    const current = createTaskViewFromTaskControl(snapshot);

    expect(preserveActiveTaskControlView(
      current,
      createTaskActionFailureView("set-app-policy")
    )).toBe(current);
    expect(preserveActiveTaskControlView(
      current,
      createTaskStatusView("idle", "Permissions ready.")
    )).toBe(current);

    const terminal = createTaskViewFromTaskControl({
      ...snapshot,
      phase: "terminal",
      status: "cancelled",
      outcome: "cancelled",
      approval: undefined,
      message: "Task stopped. No external mutation was recorded before cancellation."
    });
    const failed = createTaskActionFailureView("set-app-policy");
    expect(preserveActiveTaskControlView(terminal, failed)).toBe(failed);
  });

  it("creates task view state from task events with default status messages", () => {
    expect(createInitialTaskView()).toEqual({
      status: "idle",
      message: "待命中.",
      finderPlanPreview: undefined
    });

    expect(createTaskViewFromEvent({ status: "blocked" })).toEqual({
      status: "blocked",
      message: "环境阻塞，无法继续执行.",
      finderPlanPreview: undefined
    });
    expect(createTaskViewFromEvent({ status: "needs_clarification" })).toEqual({
      status: "needs_clarification",
      message: "需要澄清目标应用和动作.",
      finderPlanPreview: undefined
    });

    const finderPlanPreview = {
      rootPath: "/tmp/work",
      operationCount: 1,
      destructiveOperationCount: 0,
      createFolders: [],
      moveFiles: [{ from: "/tmp/work/a.txt", to: "/tmp/work/b.txt" }]
    };

    expect(createTaskViewFromEvent({
      status: "approval_required",
      message: "Needs a human check",
      finderPlanPreview
    })).toEqual({
      status: "approval_required",
      message: "Needs a human check",
      finderPlanPreview
    });

    const finderExecutionReport = {
      schemaVersion: 1 as const,
      outcome: "failed" as const,
      counts: { planned: 1, completed: 0, failed: 1, skipped: 0, notRun: 0 },
      completedItems: [],
      failedItems: [{
        operationId: "finder-op-0001",
        kind: "move_file" as const,
        sourceRelativePath: "a.txt",
        destinationRelativePath: "Documents/a.txt",
        failureCode: "collision" as const
      }],
      omittedItems: { completed: 0, failed: 0 }
    };
    expect(createTaskViewFromEvent({
      status: "failed",
      finderExecutionReport
    })).toMatchObject({ finderExecutionReport });
  });

  it("creates direct task status views for transient UI updates", () => {
    expect(createTaskStatusView("cancelled")).toEqual({
      status: "cancelled",
      message: "任务已停止."
    });
    expect(createTaskStatusView("failed", "停止任务失败.")).toEqual({
      status: "failed",
      message: "停止任务失败."
    });
    expect(createTaskStatusView("idle", "权限已就绪.")).toEqual({
      status: "idle",
      message: "权限已就绪.",
      finderPlanPreview: undefined
    });
  });

  it("creates centralized failure task views for renderer actions", () => {
    const actions: TaskActionFailure[] = [
      "stop-current-turn",
      "approve-task",
      "deny-task",
      "open-permission-settings",
      "set-app-policy",
      "set-assistant-agent",
      "set-planner-provider"
    ];

    expect(actions.map(createTaskActionFailureView)).toEqual([
      { status: "failed", message: "停止任务失败." },
      { status: "failed", message: "确认请求失败." },
      { status: "failed", message: "拒绝请求失败." },
      { status: "failed", message: "打开系统设置失败." },
      { status: "failed", message: "切换应用策略失败." },
      { status: "failed", message: "切换 Background Agent 失败." },
      { status: "failed", message: "切换规划模式失败." }
    ]);
  });

  it("maps provider-only retry results to terminal task views", () => {
    expect(createConversationRetryTaskView({
      status: "completed",
      message: "Retry completed."
    })).toEqual({ status: "completed", message: "Retry completed." });
    expect(createConversationRetryTaskView({
      status: "provider-failed",
      message: "Retry failed."
    })).toEqual({ status: "failed", message: "Retry failed." });
    expect(createConversationRetryTaskView({
      status: "computer-use-blocked",
      message: "Computer Use stayed disabled."
    })).toEqual({ status: "blocked", message: "Computer Use stayed disabled." });
  });

  it("preserves route metadata from task events", () => {
    expect(createTaskViewFromEvent({
      status: "blocked",
      message: "Ghostty is blocked by configured app policy.",
      command: "run pwd",
      route: "ghostty",
      routeReason: "Ghostty is denied by configured app policy.",
      denialKind: "app_policy",
      policyKind: "app-policy",
      routeOutcome: {
        kind: "app_policy_denied",
        title: "App policy denied route",
        value: "app_policy_denied",
        detail: "Ghostty is denied by configured app policy.",
        tone: "danger",
        source: "task-event",
        routeLabel: "ghostty",
        state: "blocked",
        denialKind: "app_policy",
        policyKind: "app-policy"
      }
    })).toMatchObject({
      status: "blocked",
      message: "Ghostty is blocked by configured app policy.",
      command: "run pwd",
      route: "ghostty",
      routeReason: "Ghostty is denied by configured app policy.",
      denialKind: "app_policy",
      policyKind: "app-policy",
      routeOutcome: {
        kind: "app_policy_denied",
        detail: "Ghostty is denied by configured app policy.",
        source: "task-event",
        routeLabel: "ghostty"
      }
    });
  });

  it("preserves structured stop-turn behavior from task events", () => {
    expect(createTaskViewFromEvent({
      status: "cancelled",
      message: "Operator interrupted the current turn.",
      route: "chrome",
      stopTurnBehavior: {
        result: "stopped",
        source: "hotkey",
        command: "stop-current-turn",
        beforeStatus: "running",
        beforeMessage: "Observing Chrome.",
        afterStatus: "cancelled",
        afterMessage: "Task stopped."
      }
    })).toMatchObject({
      status: "cancelled",
      message: "Operator interrupted the current turn.",
      route: "chrome",
      stopTurnBehavior: {
        result: "stopped",
        source: "hotkey",
        command: "stop-current-turn",
        beforeStatus: "running",
        beforeMessage: "Observing Chrome.",
        afterStatus: "cancelled",
        afterMessage: "Task stopped."
      }
    });
  });

  it("updates replay records from reset, merge, and idle task events", () => {
    const before = createReplayRecord("before", "/tmp/before.png");
    const after = createReplayRecord("after", "/tmp/after.png");
    const replacementBefore = createReplayRecord("before", "/tmp/before-2.png");

    expect(updateReplayRecordsForTaskEvent([before, after], { status: "planned", replayReset: true })).toEqual([]);
    expect(updateReplayRecordsForTaskEvent([before], {
      status: "observing",
      replayReset: true,
      replayRecord: after
    })).toEqual([after]);

    expect(updateReplayRecordsForTaskEvent([before], {
      status: "observing",
      replayRecord: after
    })).toEqual([before, after]);

    expect(updateReplayRecordsForTaskEvent([before, after], {
      status: "observing",
      replayRecord: replacementBefore
    })).toEqual([replacementBefore, after]);

    expect(updateReplayRecordsForTaskEvent([before, after], { status: "idle" })).toEqual([]);
  });

  it("detects assistant replies and strips provider prefixes from reply text", () => {
    expect(isAssistantConversationReplyEvent({ status: "completed" }, "hello")).toBe(true);
    expect(isAssistantConversationReplyEvent({ status: "completed", command: "observe_app" }, "hello")).toBe(false);
    expect(isAssistantConversationReplyEvent({
      status: "failed",
      command: "original prompt",
      backgroundAgentFailure: true
    }, "original prompt")).toBe(true);
    expect(isAssistantConversationReplyEvent({ status: "failed" }, null)).toBe(false);

    expect(readAssistantConversationReply("Codex: done", "completed")).toBe("done");
    expect(readAssistantConversationReply("  Claude Code: failed  ", "failed")).toBe("failed");
    expect(readAssistantConversationReply("Hermes:   ", "completed")).toBe("完成了.");
    expect(readAssistantConversationReply(undefined, "failed")).toBe("Background Agent 暂时不可用.");
  });

  it("replaces pending assistant messages with terminal replies", () => {
    const messages: AssistantConversationMessage[] = [
      { role: "user", text: "run this" },
      { role: "assistant", text: "Thinking", state: "pending" }
    ];

    expect(appendAssistantConversationReply(messages, {
      status: "failed",
      message: "Codex: provider unavailable"
    })).toEqual([
      { role: "user", text: "run this" },
      { role: "assistant", text: "provider unavailable", state: "error" }
    ]);
  });

  it("removes pending assistant messages without changing settled messages", () => {
    const messages: AssistantConversationMessage[] = [
      { role: "user", text: "run this" },
      { role: "assistant", text: "Thinking", state: "pending" },
      { role: "assistant", text: "Previous result" }
    ];

    expect(removePendingAssistantConversationMessages(messages)).toEqual([
      { role: "user", text: "run this" },
      { role: "assistant", text: "Previous result" }
    ]);
  });

  it("updates assistant conversation from task-event transition actions", () => {
    const messages: AssistantConversationMessage[] = [
      { role: "user", text: "run this" },
      { role: "assistant", text: "Thinking", state: "pending" }
    ];

    expect(updateAssistantConversationForTaskEvent(messages, {
      status: "completed",
      message: "Codex: done"
    }, "append-assistant-reply")).toEqual([
      { role: "user", text: "run this" },
      { role: "assistant", text: "done" }
    ]);
    expect(updateAssistantConversationForTaskEvent(messages, {
      status: "running",
      command: "observe_app"
    }, "remove-pending")).toEqual([
      { role: "user", text: "run this" }
    ]);
    expect(updateAssistantConversationForTaskEvent(messages, { status: "idle" }, "none")).toBe(messages);
  });

  it("derives renderer task-event transitions without React state", () => {
    expect(createTaskEventUiTransition({
      status: "completed",
      message: "Codex: done"
    }, "pending prompt")).toEqual({
      task: {
        status: "completed",
        message: "Codex: done",
        finderPlanPreview: undefined
      },
      conversationAction: "append-assistant-reply",
      clearPendingAssistantPrompt: true,
      finishAssistantInputSubmitting: true,
      panelAction: "assistant-reply"
    });

    expect(createTaskEventUiTransition({
      status: "running",
      command: "observe_app"
    }, "pending prompt")).toEqual({
      task: {
        status: "running",
        message: "正在运行.",
        command: "observe_app",
        finderPlanPreview: undefined
      },
      conversationAction: "remove-pending",
      clearPendingAssistantPrompt: true,
      finishAssistantInputSubmitting: false,
      panelAction: "non-idle-task-event"
    });

    expect(createTaskEventUiTransition({ status: "idle" }, "pending prompt")).toEqual({
      task: {
        status: "idle",
        message: "待命中.",
        finderPlanPreview: undefined
      },
      conversationAction: "none",
      clearPendingAssistantPrompt: false,
      finishAssistantInputSubmitting: false
    });
  });

  it("creates assistant submission task and conversation state", () => {
    const messages: AssistantConversationMessage[] = [
      { role: "user", text: "old prompt" },
      { role: "assistant", text: "Thinking", state: "pending" }
    ];

    expect(createAssistantSubmissionTaskView()).toEqual({
      status: "planned",
      message: "已交给 Background Agent."
    });
    expect(appendAssistantConversationSubmission(messages, "new prompt")).toEqual([
      { role: "user", text: "old prompt" },
      { role: "user", text: "new prompt" },
      { role: "assistant", text: "Background Agent 正在回复...", state: "pending" }
    ]);
  });

  it("creates assistant submission failure task and conversation state", () => {
    const messages: AssistantConversationMessage[] = [
      { role: "user", text: "run this" },
      { role: "assistant", text: "Thinking", state: "pending" }
    ];

    expect(createAssistantSubmissionFailureTaskView()).toEqual({
      status: "failed",
      message: "发送给 Background Agent 失败."
    });
    expect(appendAssistantConversationSubmissionFailure(messages)).toEqual([
      { role: "user", text: "run this" },
      { role: "assistant", text: "发送给 Background Agent 失败.", state: "error" }
    ]);
  });

  it("derives stop-turn UI transition only for stoppable task states", () => {
    expect(createStopTurnUiTransition("running")).toEqual({
      task: {
        status: "cancelled",
        message: "任务已停止."
      },
      panelAction: "non-idle-task-event"
    });
    expect(createStopTurnUiTransition("approval_required")).toMatchObject({
      task: {
        status: "cancelled"
      }
    });
    expect(createStopTurnUiTransition("idle")).toBeNull();
    expect(createStopTurnUiTransition("completed")).toBeNull();
  });

  it("derives stop-turn keyboard shortcuts without React event objects", () => {
    expect(shouldStopCurrentTurnFromKeyboard({ key: "Escape" })).toBe(true);
    expect(shouldStopCurrentTurnFromKeyboard({ key: "Enter" })).toBe(false);
    expect(shouldStopCurrentTurnFromKeyboard({ key: "Esc" })).toBe(false);
  });

  it("derives assistant input submit shortcuts without React event objects", () => {
    expect(shouldSubmitAssistantInputFromKeyboard({ key: "Enter", shiftKey: false })).toBe(true);
    expect(shouldSubmitAssistantInputFromKeyboard({ key: "Enter", shiftKey: true })).toBe(false);
    expect(shouldSubmitAssistantInputFromKeyboard({ key: "Escape", shiftKey: false })).toBe(false);
  });

  it("derives assistant input submission transitions from input and submitting state", () => {
    expect(createAssistantInputSubmissionTransition("", false)).toEqual({
      type: "blocked",
      focusInput: true
    });
    expect(createAssistantInputSubmissionTransition("  run it  ", true)).toEqual({
      type: "blocked",
      focusInput: true
    });
    expect(createAssistantInputSubmissionTransition("  run it  ", false)).toEqual({
      type: "submit",
      command: "run it",
      task: {
        status: "planned",
        message: "已交给 Background Agent."
      },
      panelAction: "open-assistant"
    });
  });
});
