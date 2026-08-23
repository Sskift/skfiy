import type { AppPolicyDecision } from "./app-policy-settings.js";
import type { AssistantComputerUseToolResult } from "./assistant-computer-use-executor.js";
import type { ApprovedChromeHostPolicyResult } from "./chrome/chrome-approval-policy.js";
import type { DesktopSessionDiagnostics } from "./desktop-session-diagnostics.js";
import { createToolResult } from "./main-computer-use-tool-result.js";
import {
  createAppPolicyApprovalRequiredTaskEvent,
  createAppPolicyBlockedTaskEvent,
  createChromeHostPolicyAllowedTaskEvent,
  createChromeHostPolicyApprovalFailedTaskEvent,
  createChromeHostPolicyBlockedTaskEvent,
  createComputerUsePlanBlockedTaskEvent
} from "./task-control/main-route-task-events.js";
import type { ExecutableCommandRoute } from "./task-routing.js";
import type { ManualMode, TaskEvent } from "./task-control/task-event-view.js";
import type { PermissionState, PermissionSummary } from "./computer-use/types.js";
import type { TmuxSupervisionSessionProbe } from "./tmux-supervision-client.js";
import type {
  FinderExecutionReadinessResult,
  ReadyFinderExecutionPreparation
} from "./finder-execution-readiness.js";
import { areFinderExecutionPlanBindingsEquivalent } from "./finder-execution-readiness.js";
import {
  areFinderPlanPreviewsEquivalent,
  type FinderExecutionPlanBinding,
  type FinderPlanPreview
} from "./orchestrator/finder-task.js";

export type AppPolicyCommandRoute = Exclude<ExecutableCommandRoute, { kind: "tmux_supervision" }>;

export type ComputerUseExecutionReadinessPreflightDecision =
  | {
      kind: "continue";
      finderPlanPreview?: FinderPlanPreview;
      finderExecutionPlan?: FinderExecutionPlanBinding;
    }
  | {
      kind: "blocked";
      taskEvent: TaskEvent;
      toolResult: AssistantComputerUseToolResult;
    };

export function createFinderExecutionReadinessPreflightDecision({
  approvedExecutionPlan,
  approvedPlanPreview,
  command,
  preparation,
  route
}: {
  approvedExecutionPlan?: FinderExecutionPlanBinding;
  approvedPlanPreview?: FinderPlanPreview;
  command: string;
  preparation: FinderExecutionReadinessResult;
  route: Extract<ExecutableCommandRoute, { kind: "finder" }>;
}): ComputerUseExecutionReadinessPreflightDecision {
  if (preparation.kind === "blocked") {
    return createFinderBlockedReadinessDecision({
      code: preparation.blocker.code,
      command,
      reason: `${preparation.blocker.reason} ${preparation.blocker.nextAction}`,
      route
    });
  }

  if (
    (approvedPlanPreview && !areFinderPlanPreviewsEquivalent(preparation.preview, approvedPlanPreview))
    || (approvedExecutionPlan
      && !areFinderExecutionPlanBindingsEquivalent(preparation.executionPlan, approvedExecutionPlan))
  ) {
    return createFinderBlockedReadinessDecision({
      code: "finder-plan-changed-after-approval",
      command,
      reason: "The Finder target changed after approval. Review the new preview and approve a new plan before any action.",
      route
    });
  }

  return {
    kind: "continue",
    finderPlanPreview: cloneFinderPlanPreview(preparation),
    finderExecutionPlan: cloneFinderExecutionPlan(preparation.executionPlan)
  };
}

function createFinderBlockedReadinessDecision({
  code,
  command,
  reason,
  route
}: {
  code: string;
  command: string;
  reason: string;
  route: Extract<ExecutableCommandRoute, { kind: "finder" }>;
}): Extract<ComputerUseExecutionReadinessPreflightDecision, { kind: "blocked" }> {
  const bounded = boundedReason(
    reason,
    "Finder readiness could not be proven safely. Open readiness details and retry."
  );
  return {
    kind: "blocked",
    taskEvent: {
      ...createComputerUsePlanBlockedTaskEvent({ command, reason: bounded, route }),
      policyKind: code.slice(0, 160)
    },
    toolResult: createToolResult("blocked", bounded)
  };
}

function cloneFinderPlanPreview(
  preparation: ReadyFinderExecutionPreparation
): FinderPlanPreview {
  return {
    ...preparation.preview,
    createFolders: [...preparation.preview.createFolders],
    moveFiles: preparation.preview.moveFiles.map((move) => ({ ...move })),
    ...(preparation.preview.copyFiles ? {
      copyFiles: preparation.preview.copyFiles.map((copy) => ({ ...copy }))
    } : {}),
    ...(preparation.preview.collisions ? {
      collisions: preparation.preview.collisions.map((collision) => ({ ...collision }))
    } : {})
  };
}

function cloneFinderExecutionPlan(
  executionPlan: FinderExecutionPlanBinding
): FinderExecutionPlanBinding {
  return {
    ...executionPlan,
    operations: executionPlan.operations.map((operation) => ({
      ...operation,
      ...(operation.type !== "create_folder" && operation.expectedSourceIdentity ? {
        expectedSourceIdentity: { ...operation.expectedSourceIdentity }
      } : {}),
      ...(operation.type !== "create_folder" && operation.expectedDestinationIdentity ? {
        expectedDestinationIdentity: { ...operation.expectedDestinationIdentity }
      } : {})
    }))
  };
}

export function createTmuxSupervisionExecutionReadinessPreflightDecision({
  command,
  probe,
  route
}: {
  command: string;
  probe: TmuxSupervisionSessionProbe;
  route: Extract<ExecutableCommandRoute, { kind: "tmux_supervision" }>;
}): ComputerUseExecutionReadinessPreflightDecision {
  if (
    probe.state === "observable"
    && probe.sessionName === route.sessionName
    && probe.mutatesSession === false
  ) {
    return { kind: "continue" };
  }

  const reason = probe.sessionName !== route.sessionName
    ? "tmux readiness probe did not match the requested session. Refresh readiness, then retry."
    : boundedReason(
      probe.reason,
      "tmux readiness could not be confirmed with read-only probes. Check tmux readiness, then retry."
    );
  return {
    kind: "blocked",
    taskEvent: createComputerUsePlanBlockedTaskEvent({ command, reason, route }),
    toolResult: createToolResult("blocked", reason)
  };
}

export function createComputerUseExecutionReadinessPreflightDecision({
  command,
  desktopSession,
  permissions,
  route
}: {
  command: string;
  desktopSession: DesktopSessionDiagnostics;
  permissions: PermissionSummary;
  route: AppPolicyCommandRoute;
}): ComputerUseExecutionReadinessPreflightDecision {
  const reason = readExecutionReadinessBlocker({ desktopSession, permissions });
  if (!reason) {
    return { kind: "continue" };
  }

  return {
    kind: "blocked",
    taskEvent: createComputerUsePlanBlockedTaskEvent({ command, reason, route }),
    toolResult: createToolResult("blocked", reason)
  };
}

function readExecutionReadinessBlocker({
  desktopSession,
  permissions
}: {
  desktopSession: DesktopSessionDiagnostics;
  permissions: PermissionSummary;
}): string | undefined {
  if (desktopSession.state === "blocked") {
    return boundedReason(
      desktopSession.reason,
      "Desktop session is not controllable. Wake and unlock the Mac, then retry."
    );
  }
  if (desktopSession.state !== "controllable") {
    const reason = boundedReason(
      desktopSession.reason,
      "Desktop session status is unknown."
    );
    return `${stripTrailingPeriod(reason)}. Open readiness details and retry.`;
  }

  const screenRecording = readPermissionBlocker(
    "Screen Recording",
    permissions.screenRecording.state
  );
  if (screenRecording) {
    return screenRecording;
  }

  return readPermissionBlocker("Accessibility", permissions.accessibility.state);
}

function readPermissionBlocker(label: string, state: PermissionState): string | undefined {
  if (state === "granted") {
    return undefined;
  }
  if (state === "denied") {
    return `${label} permission is denied. Open readiness details, grant it to skfiy, then retry.`;
  }
  if (state === "not-determined") {
    return `${label} permission has not been granted. Open readiness details, grant it to skfiy, then retry.`;
  }

  return `${label} permission status is unknown. Open readiness details and retry.`;
}

function boundedReason(value: string, fallback: string): string {
  const reason = value
    .replace(/[\u0000-\u001f\u007f]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 500);
  return reason || fallback;
}

function stripTrailingPeriod(value: string): string {
  return value.replace(/[.!?]+$/u, "");
}

export type AppPolicyPreflightDecision =
  | { kind: "continue" }
  | {
      kind: "blocked";
      taskEvent: TaskEvent;
      toolResult: AssistantComputerUseToolResult;
    }
  | {
      kind: "approval_required";
      approvalRequest: {
        command: string;
        mode: ManualMode;
        route: AppPolicyCommandRoute;
        reason: string;
      };
      taskEvent: TaskEvent;
    };

export function createAppPolicyPreflightDecision({
  appPolicy,
  approved,
  command,
  mode,
  route
}: {
  appPolicy: AppPolicyDecision;
  approved: boolean;
  command: string;
  mode: ManualMode;
  route: AppPolicyCommandRoute;
}): AppPolicyPreflightDecision {
  if (appPolicy.decision === "deny") {
    return {
      kind: "blocked",
      taskEvent: createAppPolicyBlockedTaskEvent({
        command,
        reason: appPolicy.reason,
        route
      }),
      toolResult: createToolResult("blocked", appPolicy.reason)
    };
  }

  if (appPolicy.decision === "ask" && !approved) {
    return {
      kind: "approval_required",
      approvalRequest: {
        command,
        mode,
        route,
        reason: appPolicy.reason
      },
      taskEvent: createAppPolicyApprovalRequiredTaskEvent({
        command,
        reason: appPolicy.reason,
        route
      })
    };
  }

  return { kind: "continue" };
}

export type ChromeHostPolicyPreflightDecision =
  | { kind: "continue" }
  | {
      kind: "allowed_current_turn";
      taskEvent: TaskEvent;
    }
  | {
      kind: "blocked";
      taskEvent: TaskEvent;
      toolResult: AssistantComputerUseToolResult;
    }
  | {
      kind: "failed";
      taskEvent: TaskEvent;
      toolResult: AssistantComputerUseToolResult;
    };

export function createChromeHostPolicyPreflightDecision({
  command,
  result,
  route
}: {
  command: string;
  result: ApprovedChromeHostPolicyResult;
  route: Extract<ExecutableCommandRoute, { kind: "chrome" }>;
}): ChromeHostPolicyPreflightDecision {
  if (result.status === "blocked") {
    const taskEvent = createChromeHostPolicyBlockedTaskEvent({
      command,
      host: result.host,
      route
    });

    return {
      kind: "blocked",
      taskEvent,
      toolResult: createToolResult(
        "blocked",
        taskEvent.message ?? `Chrome host policy blocked this approved task: ${result.host}`
      )
    };
  }

  if (result.status === "failed") {
    const taskEvent = createChromeHostPolicyApprovalFailedTaskEvent({
      command,
      message: result.message,
      route
    });

    return {
      kind: "failed",
      taskEvent,
      toolResult: createToolResult(
        "failed",
        taskEvent.message ?? `Chrome host policy approval failed: ${result.message}`
      )
    };
  }

  if (result.status === "updated") {
    return {
      kind: "allowed_current_turn",
      taskEvent: createChromeHostPolicyAllowedTaskEvent({
        command,
        host: result.host,
        route
      })
    };
  }

  return { kind: "continue" };
}
