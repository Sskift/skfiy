import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type {
  TaskControlRecoveryDescriptor,
  TaskControlSnapshot
} from "../shared/task-control";
import { TaskControlCard } from "./app-components";

function createTaskControlSnapshot(
  overrides: Partial<TaskControlSnapshot> = {}
): TaskControlSnapshot {
  return {
    schemaVersion: 1,
    executionId: "execution-1",
    phase: "waiting",
    status: "waiting",
    message: "Waiting for the supported app adapter.",
    plan: {
      planId: "plan-1",
      route: "chrome",
      appName: "Chrome",
      target: "example.test",
      risk: {
        level: "medium",
        reason: "This workflow can change the current page.",
        requiresApproval: true
      },
      approvalRequired: true,
      expectedVerification: "Confirm the page reports the requested result.",
      mutating: true
    },
    sideEffectState: "none",
    replayAvailable: false,
    recoveryActions: [],
    ...overrides
  };
}

function createApprovalSnapshot({
  finderPlanPreview,
  gate = "action-plan"
}: {
  finderPlanPreview?: NonNullable<TaskControlSnapshot["approval"]>["finderPlanPreview"];
  gate?: NonNullable<TaskControlSnapshot["approval"]>["gate"];
} = {}): TaskControlSnapshot {
  const snapshot = createTaskControlSnapshot({
    phase: "approval",
    status: "approval_required"
  });
  return {
    ...snapshot,
    approval: {
      gate,
      planId: gate === "finder-plan" ? `${snapshot.plan.planId}:finder-1` : snapshot.plan.planId,
      ...(finderPlanPreview ? { finderPlanPreview } : {})
    }
  };
}

function createRecoveryDescriptor(
  action: TaskControlRecoveryDescriptor["action"],
  overrides: Partial<TaskControlRecoveryDescriptor> = {}
): TaskControlRecoveryDescriptor {
  return {
    recoveryId: `task-recovery-${action}`,
    action,
    mode: action === "open_readiness"
      ? "navigation"
      : action === "revise_plan"
        ? "draft_only"
        : "prepare_only",
    executionId: "execution-1",
    planId: "plan-1",
    route: "chrome",
    outcome: "failed",
    failureStage: "verification",
    ...overrides
  };
}

describe("TaskControlCard", () => {
  it("exposes one labelled region with an exact atomic live status", () => {
    render(
      <TaskControlCard
        snapshot={createApprovalSnapshot()}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    const card = screen.getByLabelText("Computer Use task control");
    const heading = within(card).getByRole("heading", { level: 2, name: "Task Control" });
    expect(card).toHaveAttribute("aria-labelledby", heading.id);
    expect(card).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("region", { name: "Task Control" })).toBe(card);

    const liveStatus = within(card).getByRole("status");
    expect(liveStatus).toHaveAttribute("aria-live", "polite");
    expect(liveStatus).toHaveAttribute("aria-atomic", "true");
    expect(liveStatus).toHaveTextContent("Task status approval_required. Approval required.");
    expect(liveStatus).toHaveTextContent("Waiting for the supported app adapter.");
  });

  it("keeps Task Control actions on the native Tab, Enter, and Space button contract", () => {
    render(
      <TaskControlCard
        snapshot={createApprovalSnapshot()}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    const actions = screen.getByRole("group", { name: "Task Control actions" });
    const buttons = within(actions).getAllByRole("button");
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Stop task",
      "Approve task plan",
      "Deny task plan"
    ]);
    for (const button of buttons) {
      expect(button.tagName).toBe("BUTTON");
      expect(button).toHaveAttribute("type", "button");
      expect(button.tabIndex).toBe(0);
    }

    const approve = screen.getByRole("button", { name: "Approve task plan" });
    approve.focus();
    expect(document.activeElement).toBe(approve);
    const stop = screen.getByRole("button", { name: "Stop task" });
    expect(stop).toHaveAttribute("aria-keyshortcuts", "Escape");
  });

  it("shows a compact safe plan preview and a persistent stop in every active phase", () => {
    const onStop = vi.fn();
    const { rerender } = render(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          message: "Waiting after /tmp/private-screen.png was captured."
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={onStop}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    const card = screen.getByLabelText("Computer Use task control");
    expect(card).toHaveAttribute("data-phase", "waiting");
    expect(card).toHaveAttribute("data-status", "waiting");
    expect(card).toHaveTextContent("Chrome");
    expect(card).toHaveTextContent("example.test");
    expect(card).toHaveTextContent("Medium");
    expect(card).toHaveTextContent("Required");
    expect(card).toHaveTextContent("Confirm the page reports the requested result.");
    expect(card).not.toHaveTextContent("/tmp/private-screen.png");
    expect(screen.getByRole("button", { name: "Stop task" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Stop task" }));
    expect(onStop).toHaveBeenCalledTimes(1);

    for (const [phase, status] of [
      ["approval", "approval_required"],
      ["executing", "executing"],
      ["verifying", "verifying"]
    ] as const) {
      rerender(
        <TaskControlCard
          snapshot={phase === "approval"
            ? createApprovalSnapshot()
            : createTaskControlSnapshot({ phase, status })}
          onApprove={vi.fn()}
          onDeny={vi.fn()}
          onOpenReplay={vi.fn()}
          onRecover={vi.fn()}
          onStop={onStop}
          approvalDecisionPending={false}
          stopPending={false}
        />
      );
      expect(card).toHaveAttribute("data-phase", phase);
      expect(card).toHaveAttribute("data-status", status);
      expect(screen.getByRole("button", { name: "Stop task" })).toBeEnabled();
    }
  });

  it("only exposes approval for an executable approval-bound plan", () => {
    const { rerender } = render(
      <TaskControlCard
        snapshot={createApprovalSnapshot()}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    expect(screen.getByRole("button", { name: "Approve task plan" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Deny task plan" })).toBeEnabled();

    rerender(
      <TaskControlCard
        snapshot={{
          ...createApprovalSnapshot(),
          plan: {
            ...createTaskControlSnapshot().plan,
            risk: {
              level: "low",
              reason: "Read-only work is gated by the configured app policy.",
              requiresApproval: false
            },
            approvalRequired: true,
            mutating: false
          }
        }}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    expect(screen.getByRole("button", { name: "Approve task plan" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Deny task plan" })).toBeEnabled();

    rerender(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "terminal",
          status: "blocked",
          outcome: "blocked",
          plan: {
            ...createTaskControlSnapshot().plan,
            risk: {
              level: "blocked",
              reason: "This action is not executable.",
              requiresApproval: false
            },
            approvalRequired: false,
            mutating: false
          }
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    expect(screen.queryByRole("button", { name: "Approve task plan" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deny task plan" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop task" })).not.toBeInTheDocument();
  });

  it("keeps exact terminal outcomes distinct and exposes replay and recovery entry points", () => {
    const onOpenReplay = vi.fn();
    const onRecover = vi.fn();
    const { rerender } = render(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "terminal",
          status: "failed",
          outcome: "failed",
          message: "Verification did not pass.",
          sideEffectState: "possible",
          replayAvailable: true,
          recoveryActions: [
            "retry_observation",
            "retry_verification",
            "revise_plan"
          ],
          executionPlanId: "plan-1",
          failureStage: "verification",
          recoveryDescriptors: [
            createRecoveryDescriptor("retry_observation"),
            createRecoveryDescriptor("retry_verification"),
            createRecoveryDescriptor("revise_plan")
          ]
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={onOpenReplay}
        onRecover={onRecover}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    const card = screen.getByLabelText("Computer Use task control");
    const liveStatus = within(card).getByRole("status");
    expect(card).toHaveAttribute("data-status", "failed");
    expect(liveStatus).toHaveTextContent("Task status failed. Failed.");
    expect(liveStatus).toHaveTextContent("Dispatched or completed actions, if any, were not undone.");
    expect(card).toHaveTextContent("Dispatched or completed actions, if any, were not undone.");
    expect(screen.getByLabelText("Task Control completion summary")).toHaveTextContent(
      "Dispatched or completed actions, if any, were not undone."
    );
    fireEvent.click(screen.getByRole("button", { name: "Open task replay" }));
    fireEvent.click(screen.getByRole("button", { name: "Prepare observation retry" }));
    fireEvent.click(screen.getByRole("button", { name: "Prepare verification retry" }));
    fireEvent.click(screen.getByRole("button", { name: "Prepare plan revision" }));
    expect(screen.getByRole("group", { name: "Task recovery actions" })).toBeInTheDocument();
    expect(onOpenReplay).toHaveBeenCalledTimes(1);
    expect(onRecover.mock.calls.map(([descriptor]) => descriptor)).toEqual([
      createRecoveryDescriptor("retry_observation"),
      createRecoveryDescriptor("retry_verification"),
      createRecoveryDescriptor("revise_plan")
    ]);

    for (const outcome of [
      "app_policy_denied",
      "user_denied",
      "blocked",
      "confirmation_required",
      "failed",
      "cancelled",
      "completed"
    ] as const) {
      rerender(
        <TaskControlCard
          snapshot={createTaskControlSnapshot({
            phase: "terminal",
            status: outcome,
            outcome,
            replayAvailable: true
          })}
          onApprove={vi.fn()}
          onDeny={vi.fn()}
          onOpenReplay={onOpenReplay}
          onRecover={onRecover}
          onStop={vi.fn()}
          approvalDecisionPending={false}
          stopPending={false}
        />
      );
      expect(card).toHaveAttribute("data-status", outcome);
      expect(card).toHaveTextContent(outcome);
      expect(liveStatus).toHaveTextContent(`Task status ${outcome}.`);
    }
  });

  it("exposes schema-valid readiness navigation from an observation failure", () => {
    const descriptor = createRecoveryDescriptor("open_readiness", {
      failureStage: "observation"
    });
    const onRecover = vi.fn();
    render(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "terminal",
          status: "failed",
          outcome: "failed",
          executionPlanId: descriptor.planId,
          failureStage: descriptor.failureStage,
          recoveryActions: [descriptor.action],
          recoveryDescriptors: [descriptor]
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={onRecover}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Open readiness details" }));
    expect(onRecover).toHaveBeenCalledWith(descriptor);
  });

  it("never promotes legacy recovery action projection to clickable controls", () => {
    const onRecover = vi.fn();
    render(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "terminal",
          status: "failed",
          outcome: "failed",
          recoveryActions: ["retry_verification", "revise_plan"]
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={onRecover}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    expect(screen.queryByRole("button", { name: "Prepare verification retry" }))
      .not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prepare plan revision" }))
      .not.toBeInTheDocument();
    expect(screen.getByRole("note", { name: "Task recovery unavailable" }))
      .toHaveTextContent("authoritative recovery details");
    expect(onRecover).not.toHaveBeenCalled();
  });

  it("keeps authoritative recovery pending focusable and prevents repeated activation", () => {
    const descriptor = createRecoveryDescriptor("retry_verification");
    const onRecover = vi.fn();
    const { rerender } = render(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "terminal",
          status: "failed",
          outcome: "failed",
          executionPlanId: descriptor.planId,
          failureStage: descriptor.failureStage,
          recoveryActions: [descriptor.action],
          recoveryDescriptors: [descriptor]
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={onRecover}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    const button = screen.getByRole("button", { name: "Prepare verification retry" });
    button.focus();
    fireEvent.click(button);
    expect(onRecover).toHaveBeenCalledWith(descriptor);

    rerender(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "terminal",
          status: "failed",
          outcome: "failed",
          executionPlanId: descriptor.planId,
          failureStage: descriptor.failureStage,
          recoveryActions: [descriptor.action],
          recoveryDescriptors: [descriptor]
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={onRecover}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        recoveryPreparationPending
        stopPending={false}
      />
    );
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("group", { name: "Task recovery actions" }))
      .toHaveAttribute("aria-busy", "true");
    expect(fireEvent.keyDown(button, { key: "Enter" })).toBe(false);
    expect(fireEvent.keyDown(button, { key: " " })).toBe(false);
    fireEvent.click(button);
    expect(onRecover).toHaveBeenCalledTimes(1);
  });

  it("uses outcome-specific completion copy instead of describing every terminal as cancellation", () => {
    const { rerender } = render(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "terminal",
          status: "completed",
          outcome: "completed",
          message: "The requested read-only check completed.",
          sideEffectState: "none",
          replayAvailable: true
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    const summary = screen.getByLabelText("Task Control completion summary");
    expect(summary).toHaveTextContent("Completed without a recorded external mutation.");
    expect(summary).not.toHaveTextContent("cancellation");
    expect(summary).not.toHaveTextContent("were not undone");

    rerender(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "terminal",
          status: "completed",
          outcome: "completed",
          message: "The requested change completed and verification passed.",
          sideEffectState: "occurred",
          replayAvailable: true
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );
    expect(summary).toHaveTextContent("Completed and recorded an external change. Review replay for verification evidence.");
    expect(summary).not.toHaveTextContent("cancellation");

    rerender(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "terminal",
          status: "cancelled",
          outcome: "cancelled",
          message: "Task stopped.",
          sideEffectState: "possible",
          replayAvailable: true
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );
    expect(summary).toHaveTextContent("Dispatched or completed actions, if any, were not undone.");
  });

  it("shows the existing safe Finder operation summary for a bound second approval", () => {
    const finderPlanPreview = {
      rootPath: "/Users/tester/Private/Downloads",
      operationCount: 2,
      destructiveOperationCount: 0,
      createFolders: ["Images"],
      moveFiles: [{
        from: "/Users/tester/Private/Downloads/photo.png",
        to: "/Users/tester/Private/Downloads/Images/photo.png"
      }]
    };
    render(
      <TaskControlCard
        snapshot={{
          ...createApprovalSnapshot({ gate: "finder-plan", finderPlanPreview }),
          plan: {
            ...createTaskControlSnapshot().plan,
            route: "finder",
            appName: "Finder",
            target: "Selected Finder folder"
          }
        }}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    expect(screen.getByLabelText("Finder plan preview")).toHaveTextContent("photo.png -> Images/photo.png");
    expect(screen.getByLabelText("Finder plan preview")).not.toHaveTextContent("/Users/tester/Private");
  });

  it("requires a separately prepared collision policy before Finder approval", () => {
    const onSelectFinderCollisionPolicy = vi.fn();
    const onDeny = vi.fn();
    const preview = {
      rootPath: "/Users/tester/Private/Downloads",
      operationCount: 1,
      destructiveOperationCount: 0,
      itemCount: 1,
      collisionPolicy: "cancel" as const,
      collisionCount: 1,
      skippedItemCount: 0,
      replacementCount: 0,
      createFolders: [],
      moveFiles: [{
        operationId: "finder-op-0001",
        from: "/Users/tester/Private/Downloads/photo.png",
        requestedTo: "/Users/tester/Private/Downloads/Images/photo.png",
        to: "/Users/tester/Private/Downloads/Images/photo.png",
        resolution: "unresolved" as const
      }],
      collisions: [{
        operationId: "finder-op-0001",
        from: "/Users/tester/Private/Downloads/photo.png",
        requestedTo: "/Users/tester/Private/Downloads/Images/photo.png",
        resolution: "unresolved" as const,
        replaceEligible: false
      }]
    };
    const snapshot = createApprovalSnapshot({ gate: "finder-plan", finderPlanPreview: preview });
    render(
      <TaskControlCard
        snapshot={{
          ...snapshot,
          plan: { ...snapshot.plan, route: "finder", appName: "Finder" }
        }}
        onApprove={vi.fn()}
        onDeny={onDeny}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onSelectFinderCollisionPolicy={onSelectFinderCollisionPolicy}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    expect(screen.getByRole("group", { name: "Collision policy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve task plan" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Replace approved files" })).toBeDisabled();
    expect(screen.getByText(/Replace is unavailable/)).toHaveTextContent(
      "one or more destinations are not direct regular files"
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel task" }));
    expect(onDeny).toHaveBeenCalledWith({
      executionId: snapshot.executionId,
      planId: snapshot.approval?.planId
    });
    fireEvent.click(screen.getByRole("radio", { name: "Keep both (rename)" }));
    expect(onSelectFinderCollisionPolicy).toHaveBeenCalledWith({
      executionId: snapshot.executionId,
      planId: snapshot.approval?.planId,
      policy: "rename"
    });
  });

  it("submits the exact displayed approval binding and disables both decisions together", () => {
    const onApprove = vi.fn();
    const onDeny = vi.fn();
    const snapshot = createApprovalSnapshot();
    const { rerender } = render(
      <TaskControlCard
        snapshot={snapshot}
        onApprove={onApprove}
        onDeny={onDeny}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Approve task plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Deny task plan" }));
    expect(onApprove).toHaveBeenCalledWith({
      executionId: snapshot.executionId,
      planId: snapshot.approval?.planId
    });
    expect(onDeny).toHaveBeenCalledWith({
      executionId: snapshot.executionId,
      planId: snapshot.approval?.planId
    });

    rerender(
      <TaskControlCard
        snapshot={snapshot}
        onApprove={onApprove}
        onDeny={onDeny}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending
        stopPending={false}
      />
    );
    expect(screen.getByLabelText("Task Control actions")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("group", { name: "Task Control actions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve task plan" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Deny task plan" })).toBeDisabled();
  });

  it("never exposes approval controls when the snapshot has no bound approval", () => {
    render(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "approval",
          status: "approval_required"
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending={false}
      />
    );

    expect(screen.queryByRole("button", { name: "Approve task plan" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deny task plan" })).not.toBeInTheDocument();
  });

  it("leaves the active phase authoritative while a stop request is pending", () => {
    render(
      <TaskControlCard
        snapshot={createTaskControlSnapshot({
          phase: "executing",
          status: "executing"
        })}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onOpenReplay={vi.fn()}
        onRecover={vi.fn()}
        onStop={vi.fn()}
        approvalDecisionPending={false}
        stopPending
      />
    );

    expect(screen.getByLabelText("Computer Use task control")).toHaveAttribute(
      "data-status",
      "executing"
    );
    expect(screen.getByRole("group", { name: "Task Control actions" })).toHaveAttribute(
      "aria-busy",
      "true"
    );
    expect(screen.getByRole("button", { name: "Stopping task" })).toBeDisabled();
    expect(screen.queryByText("cancelled")).not.toBeInTheDocument();
  });
});
