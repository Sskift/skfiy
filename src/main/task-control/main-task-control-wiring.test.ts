import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Task Control main-process wiring", () => {
  it("owns one current plan, exposes hydration, and clears a terminal card for the next turn", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const runCommand = sliceSource(source, "async function runCommandTask(", "async function createWindow()");
    const clearIndex = runCommand.indexOf("taskControlStore.clear();");
    const beginTurnIndex = runCommand.indexOf("conversationStore.beginTurn({");

    expect(source).toContain("const taskControlStore = createTaskControlStore({");
    expect(source).toContain("startTaskControlForComputerUse({");
    expect(source).toContain("emitTaskControlEventForTool(window, event, toolIdentity)");
    expect(source).toContain('ipcMain.handle("skfiy:get-task-control", () => {');
    expect(source).toContain("return taskControlStore.read();");
    expect(clearIndex).toBeGreaterThan(-1);
    expect(clearIndex).toBeLessThan(beginTurnIndex);
  });

  it("binds approval gates to plan ids and gives Stop an authoritative Task Control outcome", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const approval = sliceSource(
      source,
      "function requireComputerUseApproval({",
      "function completeComputerUseToolCall("
    );
    const stop = sliceSource(
      source,
      'ipcMain.handle("skfiy:stop-task"',
      'ipcMain.handle("skfiy:get-permissions"'
    );

    expect(approval).toContain('gate === "action-plan"');
    expect(approval).toContain("planId !== taskControl.plan.planId");
    expect(approval).toContain("planId !== createDerivedComputerUsePlanId(");
    expect(approval).toContain("createPendingApproval({");
    expect(stop).toContain("createTaskControlStopMessage(activeTaskControl)");
    expect(stop).toContain("emitTaskControlTurnReplayTaskEvent(window, stopTask.event");
    expect(stop.indexOf("if (activeTaskControl)"))
      .toBeLessThan(stop.indexOf('if (stopTask.delivery === "turn-replay"'));
  });

  it("defers an in-flight Finder Stop until the atomic operation ledger is finalized", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const continuation = sliceSource(
      source,
      "async function continueComputerUseTask({",
      "async function runTmuxSupervisionCommandTask("
    );
    const stop = sliceSource(
      source,
      'ipcMain.handle("skfiy:stop-task"',
      'ipcMain.handle("skfiy:get-permissions"'
    );

    expect(stop).toContain("shouldDeferFinderStopFinalization({");
    expect(stop).toContain("pendingFinderStopFinalizationTaskId = currentTaskId");
    expect(stop).toContain("activeTaskController?.abort(");
    expect(stop.indexOf("if (deferFinderFinalization"))
      .toBeLessThan(stop.indexOf("cancelActiveComputerUseToolCall(stopTask.cancellationReason)"));
    expect(continuation).toContain("onExecutionReport:");
    expect(continuation).toContain("finalizePendingFinderStop({");
    const finder = sliceSource(
      continuation,
      'if (route.kind === "finder") {',
      'if (route.kind === "chrome") {'
    );
    expect(finder).toContain("if (taskId !== currentTaskId)");
    expect(finder).not.toContain(
      "if (controller.signal.aborted || taskId !== currentTaskId)"
    );
  });

  it("binds an external Ghostty planner result before any plan approval or execution", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const binder = sliceSource(
      source,
      "async function bindGhosttyPlannerCommand({",
      "function dispatchComputerUseTaskEvent({"
    );
    const continuation = sliceSource(
      source,
      "async function continueComputerUseTask({",
      "async function runTmuxSupervisionCommandTask("
    );
    const runCommand = sliceSource(source, "async function runCommandTask(", "async function createWindow()");

    expect(binder.indexOf("await resolvePlannerCommand({"))
      .toBeLessThan(binder.indexOf("taskControlStore.bindPlan({"));
    expect(binder.indexOf("await resolvePlannerCommand({"))
      .toBeLessThan(binder.indexOf("const latestAppPolicy = decideAppPolicy("));
    expect(binder).toContain("createAppPolicyBoundComputerUsePlanPreview({");
    expect(continuation).not.toContain("resolvePlannerCommand({");
    expect(continuation).toContain("appPolicyPreflight.kind === \"approval_required\"");
    expect(continuation).toContain("taskControl = taskControlStore.bindPlan({");
    expect(continuation).toContain("taskControl.plan.approvalRequired\n      || appPolicyPreflight.kind === \"approval_required\"");
    expect(runCommand.indexOf("await bindGhosttyPlannerCommand({"))
      .toBeLessThan(runCommand.indexOf("await continueComputerUseTask({"));
    expect(runCommand).toContain("activeComputerUseRoute = routeDecision.executionRoute;");
  });

  it("rejects stale approval and denial IPC before mutating the active task", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const approve = sliceSource(
      source,
      'ipcMain.handle("skfiy:approve-task"',
      'ipcMain.handle("skfiy:deny-task"'
    );
    const deny = sliceSource(
      source,
      'ipcMain.handle("skfiy:deny-task"',
      'ipcMain.handle("skfiy:take-screenshot"'
    );

    for (const handler of [approve, deny]) {
      expect(handler).toContain("readTaskApprovalDecisionRequest(value)");
      expect(handler).toContain("taskControl.executionId !== request.executionId");
      expect(handler).toContain("approval.planId !== request.planId");
      expect(handler).toContain("taskControl.approval?.planId !== request.planId");
    }
    expect(deny.indexOf("throw new Error("))
      .toBeLessThan(deny.indexOf("clearActiveComputerUseTask();"));
  });

  it("leaves approval before async continuation and terminalizes a claimed approval failure", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const resume = sliceSource(
      source,
      "async function resumePendingApprovalTask(",
      "async function continueComputerUseTask("
    );

    expect(resume.indexOf("assistantComputerUseExecutor.resumeApproval({"))
      .toBeLessThan(resume.indexOf("pendingApproval = null;"));
    expect(resume.indexOf("pendingApproval = null;"))
      .toBeLessThan(resume.indexOf("Approval accepted. Rechecking"));
    expect(resume.indexOf("Approval accepted. Rechecking"))
      .toBeLessThan(resume.indexOf("continueTask: () => continueComputerUseTask({"));
    expect(resume).toContain("runClaimedTaskApprovalContinuation({");
    expect(resume).toContain("finishFailure: (error) => finishClaimedApprovalFailure({");
  });

  it("runs live execution readiness before creating any pending approval", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const continuation = sliceSource(
      source,
      "async function continueComputerUseTask(",
      "async function runTmuxSupervisionCommandTask("
    );
    const readinessIndex = continuation.indexOf("readComputerUseExecutionReadiness({");
    const approvalIndex = continuation.indexOf("requireComputerUseApproval({", readinessIndex);

    expect(readinessIndex).toBeGreaterThan(-1);
    expect(approvalIndex).toBeGreaterThan(readinessIndex);
    expect(continuation).toContain('executionReadiness.kind === "blocked"');
    expect(continuation.indexOf('executionReadiness.kind === "blocked"'))
      .toBeLessThan(approvalIndex);
  });

  it("uses the read-only tmux session probe instead of assuming supervision is executable", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const readiness = sliceSource(
      source,
      "async function readComputerUseExecutionReadiness(",
      "async function continueComputerUseTask("
    );

    expect(readiness).toContain("createTmuxSupervisionClient().probeSession(route.sessionName)");
    expect(readiness).toContain("createTmuxSupervisionExecutionReadinessPreflightDecision({");
    expect(readiness).not.toContain('if (route.kind === "tmux_supervision") {\n    return { kind: "continue" };');
  });

  it("prepares only an exact registered recovery and never routes it through Computer Use", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const handler = sliceSource(
      source,
      'ipcMain.handle("skfiy:prepare-task-recovery"',
      'ipcMain.handle("skfiy:take-screenshot"'
    );

    expect(source).toContain("const taskRecoveryRegistry = createTaskRecoveryRegistry();");
    expect(source).toContain("onChanged: (snapshot) => taskRecoveryRegistry.sync(snapshot)");
    expect(handler).toContain("taskRecoveryRegistry.prepare(value, taskControlStore.read())");
    expect(handler).not.toContain("runCommandTask");
    expect(handler).not.toContain("continueComputerUseTask");
    expect(handler).not.toContain("executeAction");
    expect(handler).not.toContain("resumeApproval");
  });

  it("dispatches only the claimed read-only recovery stage through route probes", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const handler = sliceSource(
      source,
      'ipcMain.handle("skfiy:dispatch-task-recovery"',
      'ipcMain.handle("skfiy:take-screenshot"'
    );

    expect(handler).toContain("startTaskRecoveryDispatch({");
    expect(handler).toContain("runTaskRecoveryStage(input, {");
    expect(handler).toContain("readTaskRecoveryPathStatus(candidatePath)");
    expect(handler).toContain("helper.listApps()");
    expect(handler).toContain('buildCdpCommand({ type: "extract_page_snapshot" })');
    expect(handler).toContain("createTmuxSupervisionClient().probeSession(sessionName)");
    expect(handler).toContain("emitTurnReplayTaskEvent(window, decorateTaskEventWithTaskControl(");
    expect(handler).not.toContain("runFinderOrganizationTask");
    expect(handler).not.toContain("runChromePageTask");
    expect(handler).not.toContain("runGhosttyCommandTask");
    expect(handler).not.toContain("continueComputerUseTask");
    expect(handler).not.toContain("executeAction");
  });

  it("retains the exact private execution context for terminal stage recovery", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const continuation = sliceSource(
      source,
      "async function continueComputerUseTask(",
      "async function runTmuxSupervisionCommandTask("
    );
    const firstBindingIndex = continuation.indexOf("taskRecoveryRegistry.bindExecutionContext({");
    const firstPreflightIndex = continuation.indexOf("let appPolicyPreflight =");
    const finderPlanIndex = continuation.indexOf("const preparedFinderExecutionPlan =");
    const secondBindingIndex = continuation.indexOf(
      "taskRecoveryRegistry.bindExecutionContext({",
      firstBindingIndex + 1
    );

    expect(firstBindingIndex).toBeGreaterThan(-1);
    expect(firstBindingIndex).toBeLessThan(firstPreflightIndex);
    expect(continuation.slice(firstBindingIndex, firstPreflightIndex)).toContain(
      "executionId: taskControl.executionId"
    );
    expect(continuation.slice(firstBindingIndex, firstPreflightIndex)).toContain("command,");
    expect(continuation.slice(firstBindingIndex, firstPreflightIndex)).toContain("mode,");
    expect(continuation.slice(firstBindingIndex, firstPreflightIndex)).toContain("route,");
    expect(secondBindingIndex).toBeGreaterThan(finderPlanIndex);
    expect(continuation.slice(secondBindingIndex, secondBindingIndex + 320)).toContain(
      "finderExecutionPlan: preparedFinderExecutionPlan"
    );
  });

  it("prepares and rechecks an exact Finder plan before one plan-bound approval", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const readiness = sliceSource(
      source,
      "async function readComputerUseExecutionReadiness(",
      "async function continueComputerUseTask("
    );
    const continuation = sliceSource(
      source,
      "async function continueComputerUseTask(",
      "async function runTmuxSupervisionCommandTask("
    );

    expect(readiness).toContain("helper.getFinderAutomationStatus()");
    expect(readiness).toContain("prepareFinderExecutionReadiness({");
    expect(readiness).toContain("getFinderSelection: () => helper.getFinderSelection()");
    expect(readiness).toContain("fs.promises.access(candidatePath, mode)");
    expect(readiness).toContain("fs.promises.readdir(rootPath, { withFileTypes: true })");
    expect(readiness).toContain("fs.promises.lstat(candidatePath)");
    expect(readiness).toContain("createFinderExecutionReadinessPreflightDecision({");
    expect(continuation).toContain("approvedExecutionPlan,");
    expect(continuation).toContain("approvedPlanPreview,");
    expect(continuation).toContain('const approvalGate = preparedFinderPlanPreview ? "finder-plan" : "action-plan";');
    expect(continuation).toContain("preparedFinderExecutionPlan ?? preparedFinderPlanPreview");
    expect(continuation).toContain("approvedExecutionPlan: preparedFinderExecutionPlan");
    expect(continuation).toContain("approvedPlanPreview: preparedFinderPlanPreview");
    expect(continuation.indexOf("readComputerUseExecutionReadiness({"))
      .toBeLessThan(continuation.indexOf("requireComputerUseApproval({"));
  });

  it("reprepares Finder collision policy without resuming or executing the approval", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const selection = sliceSource(
      source,
      "async function selectPendingFinderCollisionPolicy(",
      "function finishClaimedApprovalFailure("
    );
    const handler = sliceSource(
      source,
      'ipcMain.handle("skfiy:select-finder-collision-policy"',
      'ipcMain.handle("skfiy:deny-task"'
    );

    expect(handler).toContain("readFinderCollisionPolicySelectionRequest(value)");
    expect(selection).toContain("readComputerUseExecutionReadiness({");
    expect(selection).toContain("areFinderExecutionPlanIntentsEquivalent(");
    expect(selection).toContain("currentApproval !== expectedApproval");
    expect(selection).toContain("taskControlStore.replaceApproval({");
    expect(selection).toContain("createDerivedComputerUsePlanId(");
    expect(selection).toContain("turnReplayStore.recordComputerUseEvent({");
    expect(selection).toContain('type: "plan_preview"');
    expect(selection).not.toContain("resumeApproval");
    expect(selection).not.toContain("runFinderOrganizationTask");
    expect(selection).not.toContain("executeAction");
  });

  it("stops every task adapter consumer after dispatching its first terminal result", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const dispatch = sliceSource(
      source,
      "function dispatchComputerUseTaskEvent({",
      "function requireComputerUseApproval({"
    );
    const continuation = sliceSource(
      source,
      "async function continueComputerUseTask({",
      "async function runTmuxSupervisionCommandTask("
    );
    const finder = sliceSource(
      continuation,
      'if (route.kind === "finder") {',
      'if (route.kind === "chrome") {'
    );
    const tmux = sliceSource(
      source,
      "async function runTmuxSupervisionCommandTask(",
      "async function runCommandTask("
    );

    expect(dispatch).toContain("}): boolean {");
    expect(dispatch).toContain("if (dispatch.toolResult) {");
    expect(dispatch).toContain("return true;");
    expect(dispatch.trimEnd().endsWith("return false;\n}")).toBe(true);
    expect(continuation.match(/const terminal = dispatchComputerUseTaskEvent\(\{/g)).toHaveLength(3);
    expect(continuation.match(/if \(terminal\) \{\s+return;\s+\}/g)).toHaveLength(3);
    expect(tmux.match(/const terminal = dispatchComputerUseTaskEvent\(\{/g)).toHaveLength(1);
    expect(tmux.match(/if \(terminal\) \{\s+return;\s+\}/g)).toHaveLength(1);
    expect(finder).toContain("signal: controller.signal");
  });

  it("marks a mutating Finder execution possible before starting its runner", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const continuation = sliceSource(
      source,
      "async function continueComputerUseTask(",
      "async function runTmuxSupervisionCommandTask("
    );
    expect(continuation).toContain("readFinderExecutionPlanPreMutationSideEffectState(");
    expect(continuation.indexOf("readFinderExecutionPlanPreMutationSideEffectState("))
      .toBeLessThan(continuation.indexOf("runFinderOrganizationTask(command"));
  });
});

function sliceSource(source: string, startNeedle: string, endNeedle: string): string {
  const start = source.indexOf(startNeedle);
  const end = source.indexOf(endNeedle, start + startNeedle.length);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}
