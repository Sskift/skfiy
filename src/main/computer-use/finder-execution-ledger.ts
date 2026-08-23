import path from "node:path";

import {
  FINDER_EXECUTION_REPORT_ITEM_LIMIT,
  FINDER_EXECUTION_REPORT_MAX_OPERATIONS,
  sanitizeFinderExecutionReportRelativePath,
  type FinderExecutionFailureCode,
  type FinderExecutionFailedItem,
  type FinderExecutionReport,
  type FinderExecutionReportItem
} from "../../shared/finder-execution-report.js";
import type {
  FinderExecutionPlanBinding,
  FinderExecutionPlanOperation
} from "../orchestrator/finder-task.js";

type OperationState = "pending" | "completed" | "failed" | "skipped";

interface LedgerEntry {
  operation: FinderExecutionPlanOperation;
  state: OperationState;
  failureCode?: FinderExecutionFailureCode;
}

export interface FinderExecutionLedger {
  cancelNextPending(): boolean;
  complete(operationId: string): void;
  fail(operationId: string, failureCode: FinderExecutionFailureCode): void;
  read(): FinderExecutionReport;
  skip(operationId: string): void;
}

export interface FinderExecutionLedgerOptions {
  onChanged?: (report: FinderExecutionReport) => void;
}

export function createFinderExecutionLedger(
  binding: FinderExecutionPlanBinding,
  options: FinderExecutionLedgerOptions = {}
): FinderExecutionLedger {
  const operationIds = binding.operations.map((operation) => operation.operationId);
  if (new Set(operationIds).size !== operationIds.length) {
    throw new Error("Finder execution ledger requires unique operation ids.");
  }
  if (binding.operations.length > FINDER_EXECUTION_REPORT_MAX_OPERATIONS) {
    throw new Error("Finder execution ledger exceeds the bounded operation limit.");
  }
  const entries = binding.operations.map((operation): LedgerEntry => ({
    operation: cloneOperation(operation),
    state: "pending"
  }));
  const byId = new Map(entries.map((entry) => [entry.operation.operationId, entry]));
  const publish = () => options.onChanged?.(createReport(binding.rootPath, entries));

  const requirePending = (operationId: string): LedgerEntry => {
    const entry = byId.get(operationId);
    if (!entry || entry.state !== "pending") {
      throw new Error(`Finder execution ledger operation ${operationId} is not pending.`);
    }
    return entry;
  };

  const ledger: FinderExecutionLedger = {
    cancelNextPending() {
      const entry = entries.find((candidate) => candidate.state === "pending");
      if (!entry) return false;
      entry.state = "failed";
      entry.failureCode = "cancelled";
      publish();
      return true;
    },
    complete(operationId) {
      requirePending(operationId).state = "completed";
      publish();
    },
    fail(operationId, failureCode) {
      const entry = requirePending(operationId);
      entry.state = "failed";
      entry.failureCode = failureCode;
      publish();
    },
    skip(operationId) {
      requirePending(operationId).state = "skipped";
      publish();
    },
    read() {
      return createReport(binding.rootPath, entries);
    }
  };
  publish();
  return ledger;
}

function createReport(rootPath: string, entries: readonly LedgerEntry[]): FinderExecutionReport {
  const completed = entries.filter((entry) => entry.state === "completed");
  const failed = entries.filter((entry) => entry.state === "failed");
  const skipped = entries.filter((entry) => entry.state === "skipped");
  const notRun = entries.filter((entry) => entry.state === "pending");
  const outcome = failed.length + notRun.length === 0
    ? "completed"
    : completed.length > 0
      ? "partial"
      : "failed";
  const completedItems = completed
    .slice(0, FINDER_EXECUTION_REPORT_ITEM_LIMIT)
    .map((entry) => createReportItem(rootPath, entry.operation));
  const failedItems = failed
    .slice(0, FINDER_EXECUTION_REPORT_ITEM_LIMIT)
    .map((entry): FinderExecutionFailedItem => ({
      ...createReportItem(rootPath, entry.operation),
      failureCode: entry.failureCode ?? "unexpected"
    }));

  return {
    schemaVersion: 1,
    outcome,
    counts: {
      planned: entries.length,
      completed: completed.length,
      failed: failed.length,
      skipped: skipped.length,
      notRun: notRun.length
    },
    completedItems,
    failedItems,
    omittedItems: {
      completed: completed.length - completedItems.length,
      failed: failed.length - failedItems.length
    }
  };
}

function createReportItem(
  rootPath: string,
  operation: FinderExecutionPlanOperation
): FinderExecutionReportItem {
  return operation.type === "create_folder"
    ? {
        operationId: operation.operationId,
        kind: "create_folder",
        destinationRelativePath: readRelativePath(rootPath, operation.path)
      }
    : {
        operationId: operation.operationId,
        kind: operation.type,
        sourceRelativePath: readRelativePath(rootPath, operation.from),
        destinationRelativePath: readRelativePath(rootPath, operation.to)
      };
}

function readRelativePath(rootPath: string, candidatePath: string): string {
  const relative = path.relative(path.resolve(rootPath), path.resolve(candidatePath));
  if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("Finder execution report path escaped its approved root.");
  }
  return sanitizeFinderExecutionReportRelativePath(relative.split(path.sep).join("/"));
}

function cloneOperation(operation: FinderExecutionPlanOperation): FinderExecutionPlanOperation {
  return {
    ...operation,
    ...(operation.type !== "create_folder" && operation.expectedSourceIdentity ? {
      expectedSourceIdentity: { ...operation.expectedSourceIdentity }
    } : {}),
    ...(operation.type !== "create_folder" && operation.expectedDestinationIdentity ? {
      expectedDestinationIdentity: { ...operation.expectedDestinationIdentity }
    } : {})
  };
}
