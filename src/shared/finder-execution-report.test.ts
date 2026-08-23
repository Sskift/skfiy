import { describe, expect, it } from "vitest";

import {
  cloneFinderExecutionReport,
  isFinderExecutionReport,
  type FinderExecutionReport
} from "./finder-execution-report";

function createReport(): FinderExecutionReport {
  return {
    schemaVersion: 1,
    outcome: "partial",
    counts: {
      planned: 4,
      completed: 1,
      failed: 1,
      skipped: 1,
      notRun: 1
    },
    completedItems: [{
      operationId: "finder-op-0001",
      kind: "create_folder",
      destinationRelativePath: "Images"
    }],
    failedItems: [{
      operationId: "finder-op-0002",
      kind: "move_file",
      sourceRelativePath: "photo.png",
      destinationRelativePath: "Images/photo.png",
      failureCode: "collision"
    }],
    omittedItems: { completed: 0, failed: 0 }
  };
}

describe("Finder execution report", () => {
  it("accepts a bounded relative-path ledger and clones it defensively", () => {
    const report = createReport();
    expect(isFinderExecutionReport(report)).toBe(true);
    const cloned = cloneFinderExecutionReport(report);
    report.completedItems[0].destinationRelativePath = "mutated";
    expect(cloned.completedItems[0].destinationRelativePath).toBe("Images");
  });

  it("accepts a copy result only when it includes both bounded paths", () => {
    const report = createReport();
    report.failedItems[0].kind = "copy_file";
    expect(isFinderExecutionReport(report)).toBe(true);
    delete report.failedItems[0].sourceRelativePath;
    expect(isFinderExecutionReport(report)).toBe(false);
  });

  it("redacts secret-like file names in safe report clones", () => {
    const report = createReport();
    report.failedItems[0].sourceRelativePath = "token=runtime-secret.txt";
    report.failedItems[0].destinationRelativePath = "Images/password=runtime-secret.txt";

    const cloned = cloneFinderExecutionReport(report);
    expect(JSON.stringify(cloned)).not.toContain("runtime-secret");
    expect(cloned.failedItems[0]).toMatchObject({
      sourceRelativePath: "token=[redacted]",
      destinationRelativePath: "Images/password=[redacted]"
    });
  });

  it.each([
    ["absolute source", { sourceRelativePath: "/Users/private/photo.png" }],
    ["escaping destination", { destinationRelativePath: "../outside" }],
    ["free-form failure", { failureCode: "token=secret" }]
  ])("rejects %s data", (_label, mutation) => {
    const report = createReport();
    Object.assign(report.failedItems[0], mutation);
    expect(isFinderExecutionReport(report)).toBe(false);
  });

  it("rejects inconsistent counts and outcome claims", () => {
    const report = createReport();
    report.counts.completed = 2;
    expect(isFinderExecutionReport(report)).toBe(false);

    const completed = createReport();
    completed.outcome = "completed";
    expect(isFinderExecutionReport(completed)).toBe(false);
  });

  it("rejects duplicate operation ids within and across result lists", () => {
    const duplicatedAcrossLists = createReport();
    duplicatedAcrossLists.failedItems[0].operationId = "finder-op-0001";
    expect(isFinderExecutionReport(duplicatedAcrossLists)).toBe(false);

    const duplicatedCompleted = createReport();
    duplicatedCompleted.counts = {
      planned: 3,
      completed: 2,
      failed: 0,
      skipped: 0,
      notRun: 1
    };
    duplicatedCompleted.completedItems.push({ ...duplicatedCompleted.completedItems[0] });
    duplicatedCompleted.failedItems = [];
    expect(isFinderExecutionReport(duplicatedCompleted)).toBe(false);
  });
});
