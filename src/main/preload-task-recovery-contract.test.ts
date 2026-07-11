import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

describe("preload Task Control recovery contract", () => {
  it("exposes one narrow typed prepare-only IPC method", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");
    const method = sliceSource(
      source,
      "async prepareTaskRecovery(input)",
      "async takeScreenshot()"
    );

    expect(source).toContain("prepareTaskRecovery: (");
    expect(method).toContain("requireTaskControlRecoveryRequest(input)");
    expect(method).toContain('ipcRenderer.invoke("skfiy:prepare-task-recovery", request)');
    expect(method).toContain("isTaskControlRecoveryPreparationResult(payload)");
    expect(method).toContain("taskControlRecoveryRequestMatchesDescriptor(request, payload.descriptor)");
    expect(method).not.toContain("runCommand");
    expect(method).not.toContain("approveTask");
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
