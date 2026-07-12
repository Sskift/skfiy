import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Task Control preload contract", () => {
  it("validates and clones Task Control snapshots for hydration, events, and replay", () => {
    const preload = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");

    expect(preload).toContain("isTaskControlSnapshot");
    expect(preload).toContain("cloneTaskControlSnapshot");
    expect(preload).toContain('ipcRenderer.invoke("skfiy:get-task-control")');
    expect(preload).toContain("getTaskControl: () => Promise<TaskControlSnapshot | null>");
    expect(preload).toContain("taskControl?: TaskControlSnapshot");
    expect(preload).toContain("candidate.taskControl === undefined");
    expect(preload).toContain("event.taskControl === undefined");
    expect(preload).toContain('"approval"');
    expect(preload).toContain("isTaskControlApproval");
    expect(preload).toContain("isTaskControlFinderPlanPreview");
    expect(preload).toContain("cloneTaskControlApproval");
    expect(preload).toContain("createFolders: [...approval.finderPlanPreview.createFolders]");
    expect(preload).toContain("moveFiles: approval.finderPlanPreview.moveFiles.map");
    expect(preload).toContain("collisions: approval.finderPlanPreview.collisions.map");
  });

  it("requires exact plan-bound approval decision payloads at the IPC boundary", () => {
    const preload = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");

    expect(preload).toContain("approveTask: (input: TaskApprovalDecisionInput) => Promise<void>");
    expect(preload).toContain("denyTask: (input: TaskApprovalDecisionInput) => Promise<void>");
    expect(preload).toContain("requireTaskApprovalDecisionInput(input)");
    expect(preload).toContain('ipcRenderer.invoke("skfiy:approve-task", decision)');
    expect(preload).toContain('ipcRenderer.invoke("skfiy:deny-task", decision)');
    expect(preload).toContain("selectFinderCollisionPolicy: (input: FinderCollisionPolicySelectionInput) => Promise<void>");
    expect(preload).toContain("requireFinderCollisionPolicySelectionInput(input)");
    expect(preload).toContain('ipcRenderer.invoke("skfiy:select-finder-collision-policy", selection)');
  });

  it("validates and defensively clones Finder reports on every renderer projection", () => {
    const preload = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");

    expect(preload).toContain("function isFinderExecutionReportPayload(");
    expect(preload).toContain("new Set(operationIds).size === operationIds.length");
    expect(preload).toContain("function cloneFinderExecutionReportPayload(");
    expect(preload).toContain("candidate.finderExecutionReport === undefined");
    expect(preload).toContain("action.finderExecutionReport === undefined");
    expect(preload).toContain("event.finderExecutionReport === undefined");
    expect(preload).toContain("finderExecutionReport: cloneFinderExecutionReportPayload");
  });
});
