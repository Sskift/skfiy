import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

describe("preload Task Control recovery contract", () => {
  it("keeps preparation and explicit stage dispatch as separate narrow IPC methods", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");
    const prepareMethod = sliceSource(
      source,
      "async prepareTaskRecovery(input)",
      "async dispatchTaskRecovery(input)"
    );
    const dispatchMethod = sliceSource(
      source,
      "async dispatchTaskRecovery(input)",
      "async takeScreenshot()"
    );

    expect(source).toContain("prepareTaskRecovery: (");
    expect(source).toContain("dispatchTaskRecovery: (");
    expect(prepareMethod).toContain("requireTaskControlRecoveryRequest(input)");
    expect(prepareMethod).toContain('ipcRenderer.invoke("skfiy:prepare-task-recovery", request)');
    expect(prepareMethod).toContain("isTaskControlRecoveryPreparationResult(payload)");
    expect(prepareMethod).toContain("taskControlRecoveryRequestMatchesDescriptor(request, payload.descriptor)");
    expect(dispatchMethod).toContain("requireTaskControlRecoveryRequest(input)");
    expect(dispatchMethod).toContain('ipcRenderer.invoke("skfiy:dispatch-task-recovery", request)');
    expect(dispatchMethod).toContain("isTaskControlRecoveryDispatchResult(payload)");
    expect(dispatchMethod).toContain("taskControlRecoveryRequestMatchesDescriptor(request, payload.descriptor)");
    expect(dispatchMethod).toContain('code: "recovery-dispatch-invalid-response"');
    expect(prepareMethod).not.toContain("dispatchTaskRecovery");
    expect(prepareMethod).not.toContain("runCommand");
    expect(dispatchMethod).not.toContain("runCommand");
    expect(dispatchMethod).not.toContain("approveTask");
  });

  it("strictly validates every recovery binding field and bounded result", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");
    const validator = sliceSource(
      source,
      "function requireTaskControlRecoveryRequest(",
      "function isTaskControlText("
    );

    for (const field of [
      "recoveryId",
      "action",
      "executionId",
      "planId",
      "route",
      "outcome",
      "failureStage"
    ]) {
      expect(validator).toContain(field);
    }
    expect(validator).toContain("hasStrictTaskControlKeys");
    expect(source).toContain("function isTaskControlRecoveryPreparationResult(");
    expect(source).toContain("function isTaskControlRecoveryDispatchResult(");
    expect(source).toContain('code: "recovery-invalid-response"');
    expect(source).toContain("recoveryDescriptors");
  });
});

function sliceSource(source: string, startNeedle: string, endNeedle: string): string {
  const start = source.indexOf(startNeedle);
  const end = source.indexOf(endNeedle, start + startNeedle.length);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}
