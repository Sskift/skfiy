import { describe, expect, it } from "vitest";

import { createFinderExecutionLedger } from "./finder-execution-ledger";
import { createFinderExecutionPlanBinding } from "../orchestrator/finder-task";

describe("Finder execution ledger", () => {
  it("keeps completed, failed, skipped, and not-run counts together", () => {
    const binding = createFinderExecutionPlanBinding("/tmp/fixture", "absolute_path", [
      { type: "create_folder", path: "/tmp/fixture/Images" },
      {
        type: "move_file",
        from: "/tmp/fixture/photo.png",
        to: "/tmp/fixture/Images/photo.png"
      },
      {
        type: "move_file",
        from: "/tmp/fixture/other.png",
        to: "/tmp/fixture/Images/other.png"
      },
      {
        type: "move_file",
        from: "/tmp/fixture/last.png",
        to: "/tmp/fixture/Images/last.png"
      }
    ]);
    const ledger = createFinderExecutionLedger(binding);
    ledger.complete("finder-op-0001");
    ledger.fail("finder-op-0002", "collision");
    ledger.skip("finder-op-0003");

    expect(ledger.read()).toEqual({
      schemaVersion: 1,
      outcome: "partial",
      counts: { planned: 4, completed: 1, failed: 1, skipped: 1, notRun: 1 },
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
    });
  });

  it("caps item details without losing exact counts", () => {
    const operations = Array.from({ length: 10 }, (_, index) => ({
      type: "move_file" as const,
      from: `/tmp/fixture/source-${index}.txt`,
      to: `/tmp/fixture/Documents/source-${index}.txt`
    }));
    const binding = createFinderExecutionPlanBinding("/tmp/fixture", "absolute_path", operations);
    const ledger = createFinderExecutionLedger(binding);
    for (const operation of binding.operations) ledger.complete(operation.operationId);

    expect(ledger.read()).toMatchObject({
      outcome: "completed",
      counts: { planned: 10, completed: 10, failed: 0, skipped: 0, notRun: 0 },
      completedItems: expect.any(Array),
      omittedItems: { completed: 2, failed: 0 }
    });
    expect(ledger.read().completedItems).toHaveLength(8);
  });

  it("reports copies distinctly from moves", () => {
    const binding = createFinderExecutionPlanBinding("/tmp/fixture", "copy_selected_finder_file", [{
      type: "copy_file",
      from: "/tmp/fixture/source.txt",
      to: "/tmp/fixture/copy.txt"
    }]);
    const ledger = createFinderExecutionLedger(binding);
    ledger.complete("finder-op-0001");

    expect(ledger.read().completedItems).toEqual([{
      operationId: "finder-op-0001",
      kind: "copy_file",
      sourceRelativePath: "source.txt",
      destinationRelativePath: "copy.txt"
    }]);
  });

  it("rejects duplicate operation ids before recording any result", () => {
    const binding = createFinderExecutionPlanBinding("/tmp/fixture", "absolute_path", [
      { type: "create_folder", path: "/tmp/fixture/Images" },
      {
        type: "move_file",
        from: "/tmp/fixture/photo.png",
        to: "/tmp/fixture/Images/photo.png"
      }
    ]);
    binding.operations[1].operationId = binding.operations[0].operationId;

    expect(() => createFinderExecutionLedger(binding)).toThrow(
      "Finder execution ledger requires unique operation ids."
    );
  });

  it("publishes initial and changed snapshots and binds cancellation to one pending operation", () => {
    const binding = createFinderExecutionPlanBinding("/tmp/fixture", "absolute_path", [
      { type: "create_folder", path: "/tmp/fixture/Images" },
      {
        type: "move_file",
        from: "/tmp/fixture/photo.png",
        to: "/tmp/fixture/Images/photo.png"
      }
    ]);
    const snapshots: ReturnType<ReturnType<typeof createFinderExecutionLedger>["read"]>[] = [];
    const ledger = createFinderExecutionLedger(binding, {
      onChanged: (report) => snapshots.push(report)
    });

    ledger.complete("finder-op-0001");
    expect(ledger.cancelNextPending()).toBe(true);
    expect(ledger.cancelNextPending()).toBe(false);

    expect(snapshots).toHaveLength(3);
    expect(snapshots.at(-1)).toMatchObject({
      outcome: "partial",
      counts: { planned: 2, completed: 1, failed: 1, skipped: 0, notRun: 0 },
      failedItems: [{ operationId: "finder-op-0002", failureCode: "cancelled" }]
    });
  });
});
