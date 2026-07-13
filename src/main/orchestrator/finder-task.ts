import { randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, rmdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import {
  createFinderOrganizationPlan,
  isSafeFinderEntryName,
  type FinderEntry,
  type FinderOrganizationOperation
} from "../computer-use/finder-organizer.js";
import { createDesktopSessionDiagnostics } from "../desktop-session-diagnostics.js";
import type {
  AtomicCopyFileNoReplaceRequest,
  AtomicCopyFileNoReplaceResult,
  AtomicMoveFileNoReplaceRequest,
  AtomicMoveFileNoReplaceResult,
  DesktopActionResult,
  DesktopExecutableAction,
  DesktopAppState,
  DesktopSessionStatus,
  FinderItemLayoutItem,
  FinderItemLayoutResult,
  FinderSelectionResult
} from "../computer-use/types.js";
import type { RiskDecision } from "../../shared/types.js";
import type {
  FinderExecutionFailureCode,
  FinderExecutionReport
} from "../../shared/finder-execution-report.js";
import {
  createFinderExecutionLedger,
  type FinderExecutionLedger
} from "../computer-use/finder-execution-ledger.js";

const FINDER_APP_NAME = "Finder";
const FINDER_BUNDLE_ID = "com.apple.finder";
const FINDER_ORGANIZE_PREFIX = "整理 Finder 测试文件夹 ";
const FINDER_ORGANIZE_CURRENT_FOLDER = "整理 Finder 当前文件夹";
const FINDER_ORGANIZE_SELECTED_FOLDER = "整理 Finder 选中文件夹";
const FINDER_ORGANIZE_SELECTED_ITEMS = "整理 Finder 选中项目";
const FINDER_RENAME_SELECTED_FILE_PREFIX = "重命名 Finder 选中文件为 ";
const FINDER_COPY_SELECTED_FILE_PREFIX = "复制 Finder 选中文件为 ";
const FINDER_DRAG_PROBE_PREFIX = "探测 Finder 拖拽测试文件夹 ";
const FINDER_ITEM_DRAG_DROP_PREFIX = "拖放 Finder 测试文件夹 ";
const FINDER_CURRENT_FOLDER_COMMAND = "Finder current folder";
const FINDER_SELECTED_FOLDER_COMMAND = "Finder selected folder";
const FINDER_SELECTED_ITEMS_COMMAND = "Finder selected items";
const FINDER_RENAME_SELECTED_FILE_COMMAND = "Finder selected file rename";
const FINDER_COPY_SELECTED_FILE_COMMAND = "Finder selected file copy";
const FINDER_DRAG_PROBE_COMMAND = "Finder drag probe";
const FINDER_ITEM_DRAG_DROP_COMMAND = "Finder item drag/drop";
const FINDER_DRAG_PROBE_DURATION_MS = 300;
const FINDER_ITEM_DRAG_DROP_DURATION_MS = 300;
const FINDER_ITEM_DRAG_DROP_SOURCE_ITEM = "photo.png";
const FINDER_ITEM_DRAG_DROP_TARGET_ITEM = "Images";

export const FINDER_ORGANIZATION_RISK: RiskDecision = {
  level: "medium",
  reason: "Finder organization moves files inside a user-approved folder.",
  requiresApproval: true
};

export type FinderOrganizationTarget =
  | { kind: "absolute_path"; rootPath: string }
  | { kind: "current_finder_folder" }
  | { kind: "selected_finder_folder" }
  | { kind: "selected_finder_items" }
  | { kind: "rename_selected_finder_file"; newName: string }
  | { kind: "copy_selected_finder_file"; newName: string }
  | { kind: "drag_probe"; rootPath: string }
  | { kind: "item_drag_drop"; rootPath: string };

type FinderObservationOutcome =
  | { ok: true; appState?: DesktopAppState; selection?: FinderSelectionResult }
  | { ok: false };

type FinderStepOutcome = { ok: true } | { ok: false; cancellationFinalized?: boolean };

interface FinderFileIdentity {
  device: number;
  inode: number;
  size: number;
  modifiedAtMs: number;
  changedAtMs: number;
}

export type FinderTaskEvent =
  | {
      type: "started";
      command: string;
      risk: RiskDecision;
    }
  | {
      type: "approval_required";
      command: string;
      risk: RiskDecision;
    }
  | {
      type: "locating_app";
      appName: string;
    }
  | {
      type: "app_activated";
      appName: string;
      bundleId: string;
    }
  | {
      type: "screenshot_before";
      path: string;
      observation: DesktopAppState;
    }
  | {
      type: "finder_selection_observed";
      context: FinderSelectionResult;
    }
  | {
      type: "plan_preview";
      preview: FinderPlanPreview;
    }
  | {
      type: "plan_confirmation_required";
      command: string;
      preview: FinderPlanPreview;
      reason: string;
    }
  | {
      type: "action_verified";
      actionType: "create_folder" | "move_file" | "copy_file" | "drag" | "item_drag_drop";
      status: "passed";
      message: string;
    }
  | {
      type: "verification_failed";
      stage: "input" | "file_operation" | "desktop_session" | "activate" | "observe" | "selection" | "layout" | "drag" | "after";
      reason: string;
      finderExecutionReport?: FinderExecutionReport;
    }
  | {
      type: "completed";
      command: string;
      summary: string;
      finderExecutionReport: FinderExecutionReport;
    }
  | {
      type: "cancelled";
      command: string;
      summary: string;
      finderExecutionReport: FinderExecutionReport;
    };

export interface FinderTaskOptions {
  approved?: boolean;
  planApproved?: boolean;
  approvedPlanPreview?: FinderPlanPreview;
  executionPlan?: FinderExecutionPlanBinding;
  desktopClient?: FinderDesktopClient;
  fileClient?: FinderFileClient;
  onExecutionReport?: (report: FinderExecutionReport) => void;
  createScreenshotPath?: (stage: "before") => string;
  signal?: AbortSignal;
}

export interface FinderPlanPreview {
  rootPath: string;
  operationCount: number;
  destructiveOperationCount: number;
  itemCount?: number;
  collisionPolicy?: FinderCollisionPolicy;
  collisionCount?: number;
  skippedItemCount?: number;
  replacementCount?: number;
  createFolders: string[];
  moveFiles: FinderPlanPreviewMove[];
  copyFiles?: FinderPlanPreviewCopy[];
  collisions?: FinderPlanCollision[];
}

export type FinderCollisionPolicy = "cancel" | "skip" | "rename" | "replace";
export type FinderFileResolution = "move" | "copy" | "unresolved" | "skip" | "rename" | "replace";

export interface FinderPlanPreviewMove {
  from: string;
  to: string;
  operationId?: string;
  requestedTo?: string;
  resolution?: Exclude<FinderFileResolution, "copy">;
}

export interface FinderPlanPreviewCopy {
  from: string;
  to: string;
  operationId?: string;
  requestedTo?: string;
  resolution?: Exclude<FinderFileResolution, "move">;
}

export interface FinderPlanCollision {
  operationId: string;
  from: string;
  requestedTo: string;
  resolution: Exclude<FinderFileResolution, "move" | "copy">;
  resolvedTo?: string;
  replaceEligible: boolean;
}

export interface FinderFileIdentityBinding {
  device: number;
  inode: number;
  size: number;
  modifiedAtMs: number;
  changedAtMs: number;
}

export type FinderExecutionPlanOperation =
  | {
      operationId: string;
      type: "create_folder";
      path: string;
    }
  | {
      operationId: string;
      type: "move_file";
      from: string;
      requestedTo: string;
      to: string;
      resolution: FinderFileResolution;
      replaceEligible: boolean;
      expectedSourceIdentity?: FinderFileIdentityBinding;
      expectedDestinationIdentity?: FinderFileIdentityBinding;
    }
  | {
      operationId: string;
      type: "copy_file";
      from: string;
      requestedTo: string;
      to: string;
      resolution: FinderFileResolution;
      replaceEligible: boolean;
      expectedSourceIdentity?: FinderFileIdentityBinding;
      expectedDestinationIdentity?: FinderFileIdentityBinding;
    };

export interface FinderExecutionPlanBinding {
  schemaVersion: 1;
  targetKind: FinderOrganizationTarget["kind"];
  rootPath: string;
  collisionPolicy: FinderCollisionPolicy;
  operations: FinderExecutionPlanOperation[];
}

export interface FinderDesktopClient {
  executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult>;
  getDesktopSessionStatus?(): Promise<DesktopSessionStatus>;
  getFinderSelection?(): Promise<FinderSelectionResult>;
  getFinderItemLayout?(folderPath: string, itemNames: readonly string[]): Promise<FinderItemLayoutResult>;
}

export interface FinderFileClient {
  atomicCopyFileNoReplace(
    request: AtomicCopyFileNoReplaceRequest
  ): Promise<AtomicCopyFileNoReplaceResult>;
  atomicMoveFileNoReplace(
    request: AtomicMoveFileNoReplaceRequest
  ): Promise<AtomicMoveFileNoReplaceResult>;
}

export async function* runFinderOrganizationTask(
  input: string,
  options: FinderTaskOptions = {}
): AsyncGenerator<FinderTaskEvent> {
  const parsed = parseFinderOrganizationIntent(input);
  const command = parsed.ok ? parsed.command : input.trim();

  yield {
    type: "started",
    command,
    risk: readFinderTaskRisk(input)
  };

  if (!parsed.ok) {
    yield {
      type: "verification_failed",
      stage: "input",
      reason: parsed.reason
    };
    return;
  }

  if (!options.approved) {
    yield {
      type: "approval_required",
      command: parsed.command,
      risk: FINDER_ORGANIZATION_RISK
    };
    return;
  }

  if (options.signal?.aborted) return;

  let rootPath: string;
  let selectedEntries: FinderEntry[] | undefined;
  let explicitOperations: FinderOrganizationOperation[] | undefined;

  let observation: FinderObservationOutcome | undefined;

  if (
    parsed.target.kind === "current_finder_folder"
    || parsed.target.kind === "selected_finder_folder"
    || parsed.target.kind === "selected_finder_items"
    || parsed.target.kind === "rename_selected_finder_file"
    || parsed.target.kind === "copy_selected_finder_file"
  ) {
    yield {
      type: "locating_app",
      appName: FINDER_APP_NAME
    };

    const finderObservation = yield* observeFinder(options);
    if (!finderObservation.ok) {
      return;
    }
    observation = finderObservation;

    if (options.signal?.aborted) return;

    if (
      parsed.target.kind === "rename_selected_finder_file"
      || parsed.target.kind === "copy_selected_finder_file"
    ) {
      const selectedFile = resolveSelectedFinderFile(finderObservation.selection);
      if (!selectedFile.ok || selectedFile.entry.name === parsed.target.newName) {
        yield {
          type: "verification_failed",
          stage: "selection",
          reason: selectedFile.ok
            ? `Finder selected-file ${parsed.target.kind === "copy_selected_finder_file" ? "copy" : "rename"} needs a different destination name.`
            : selectedFile.reason
        };
        return;
      }
      rootPath = selectedFile.rootPath;
      selectedEntries = [selectedFile.entry];
      explicitOperations = [{
        type: parsed.target.kind === "rename_selected_finder_file" ? "move_file" : "copy_file",
        from: selectedFile.path,
        to: path.join(selectedFile.rootPath, parsed.target.newName)
      }];
    } else if (parsed.target.kind === "selected_finder_items") {
      const semanticItems = resolveSelectedFinderItems(finderObservation.selection);
      if (!semanticItems.ok) {
        yield {
          type: "verification_failed",
          stage: "selection",
          reason: semanticItems.reason
        };
        return;
      }
      rootPath = semanticItems.rootPath;
      selectedEntries = semanticItems.entries;
    } else {
      const semanticFolder = resolveSemanticFinderFolder(parsed.target.kind, finderObservation.selection);
      if (!semanticFolder.ok) {
        yield {
          type: "verification_failed",
          stage: "selection",
          reason: semanticFolder.reason
        };
        return;
      }

      rootPath = semanticFolder.rootPath;
    }
  } else {
    rootPath = parsed.target.rootPath;
  }

  const rootStatus = await readDirectoryStatus(rootPath);
  if (options.signal?.aborted) return;
  if (!rootStatus.ok) {
    yield {
      type: "verification_failed",
      stage: "observe",
      reason: rootStatus.reason
    };
    return;
  }

  const entries = selectedEntries ?? (await readdir(rootPath, { withFileTypes: true }))
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((entry) => ({
      name: entry.name,
      kind: entry.isDirectory() ? "directory" as const : "file" as const
    }));
  if (options.signal?.aborted) return;
  const plan = explicitOperations
    ? {
        risk: "medium" as const,
        requiresApproval: true,
        operations: explicitOperations
      }
    : createFinderOrganizationPlan({ rootPath, entries });
  const unboundExecutionPlan = options.executionPlan ?? createFinderExecutionPlanBinding(
    rootPath,
    parsed.target.kind,
    plan.operations
  );
  const sourceBoundExecutionPlan = options.executionPlan
    ? { ok: true as const, executionPlan: unboundExecutionPlan }
    : await bindCurrentFinderSourceIdentities(unboundExecutionPlan);
  if (!sourceBoundExecutionPlan.ok) {
    yield {
      type: "verification_failed",
      stage: "selection",
      reason: sourceBoundExecutionPlan.reason
    };
    return;
  }
  const executionPlan = sourceBoundExecutionPlan.executionPlan;
  if (!doesFinderExecutionPlanMatchOrganizationPlan(
    executionPlan,
    rootPath,
    parsed.target.kind,
    plan.operations
  )) {
    yield {
      type: "verification_failed",
      stage: "selection",
      reason: "Finder execution plan no longer matches the current bounded organization plan."
    };
    return;
  }
  const executionLedger = createFinderExecutionLedger(executionPlan, {
    onChanged: options.onExecutionReport
  });

  const preview = createFinderPlanPreviewFromExecutionPlan(executionPlan);

  yield {
    type: "plan_preview",
    preview
  };

  if (
    needsFinderPlanConfirmation(parsed.target)
    && options.planApproved
    && (
      !options.approvedPlanPreview
      || !areFinderPlanPreviewsEquivalent(preview, options.approvedPlanPreview)
    )
  ) {
    yield {
      type: "verification_failed",
      stage: "selection",
      reason: "Finder approved plan no longer matches the current Finder target.",
      finderExecutionReport: executionLedger.read()
    };
    return;
  }

  if (needsFinderPlanConfirmation(parsed.target) && !options.planApproved) {
    yield {
      type: "plan_confirmation_required",
      command: parsed.command,
      preview,
      reason: readFinderPlanConfirmationReason(parsed.target)
    };
    return;
  }

  if (executionPlan.operations.some((operation) => (
    operation.type !== "create_folder" && operation.resolution === "unresolved"
  ))) {
    const unresolved = executionPlan.operations.find((operation) => (
      operation.type !== "create_folder" && operation.resolution === "unresolved"
    ));
    if (unresolved) executionLedger.fail(unresolved.operationId, "collision");
    yield {
      type: "verification_failed",
      stage: "file_operation",
      reason: "Finder destination collisions require skip, rename, replace, or cancel before execution.",
      finderExecutionReport: executionLedger.read()
    };
    return;
  }

  const firstExecutableFileOperation = executionPlan.operations.find((operation) => (
    operation.type !== "create_folder" && operation.resolution !== "skip"
  ));
  if (firstExecutableFileOperation && !options.fileClient) {
    executionLedger.fail(firstExecutableFileOperation.operationId, "unexpected");
    yield {
      type: "verification_failed",
      stage: "file_operation",
      reason: "Finder file operations are unavailable because the atomic file helper is not configured.",
      finderExecutionReport: executionLedger.read()
    };
    return;
  }

  if (
    parsed.target.kind === "absolute_path"
    || parsed.target.kind === "drag_probe"
    || parsed.target.kind === "item_drag_drop"
  ) {
    yield {
      type: "locating_app",
      appName: FINDER_APP_NAME
    };

    observation = yield* observeFinder(options, executionLedger);
    if (!observation.ok) {
      if (options.signal?.aborted) {
        yield finalizeFinderCancellation(readFinderPublicCommand(parsed.target), executionLedger);
      }
      return;
    }
    if (options.signal?.aborted) {
      yield finalizeFinderCancellation(readFinderPublicCommand(parsed.target), executionLedger);
      return;
    }
  }

  if (parsed.target.kind === "drag_probe") {
    const dragProbe = yield* performFinderDragProbe(
      rootPath,
      options,
      observation,
      executionLedger
    );
    if (!dragProbe.ok) {
      if (options.signal?.aborted && !dragProbe.cancellationFinalized) {
        yield finalizeFinderCancellation(readFinderPublicCommand(parsed.target), executionLedger);
      }
      return;
    }
  }

  const handledFolders = new Set<string>();
  const draggedMoveSources = new Set<string>();
  if (parsed.target.kind === "item_drag_drop") {
    const itemDragDropOperations = readFinderOrganizationOperationsForItemDrag(executionPlan);
    if (!itemDragDropOperations) {
      const unsupportedMove = executionPlan.operations.find((operation) => operation.type === "move_file");
      if (unsupportedMove) executionLedger.fail(unsupportedMove.operationId, "collision");
      yield {
        type: "verification_failed",
        stage: "file_operation",
        reason: "Finder item drag/drop cannot execute a collision-renamed, skipped, or replacement target.",
        finderExecutionReport: executionLedger.read()
      };
      return;
    }
    const itemDragDrop = yield* performFinderItemDragDrop(
      rootPath,
      itemDragDropOperations,
      options,
      observation,
      executionLedger,
      executionPlan
    );
    if (!itemDragDrop.ok) {
      if (options.signal?.aborted && !itemDragDrop.cancellationFinalized) {
        yield finalizeFinderCancellation(readFinderPublicCommand(parsed.target), executionLedger);
      }
      return;
    }
    for (const folderPath of itemDragDrop.handledFolderPaths) {
      handledFolders.add(path.resolve(folderPath));
    }
    draggedMoveSources.add(path.resolve(itemDragDrop.skippedMoveFrom));
  }

  for (const operation of executionPlan.operations) {
    if (options.signal?.aborted) {
      yield finalizeFinderCancellation(readFinderPublicCommand(parsed.target), executionLedger);
      return;
    }
    if (operation.type === "create_folder") {
      if (handledFolders.has(path.resolve(operation.path))) {
        continue;
      }

      try {
        await mkdir(operation.path);
      } catch (error) {
        executionLedger.fail(operation.operationId, readFinderFailureCode(error));
        yield {
          type: "verification_failed",
          stage: "file_operation",
          reason: `Could not create approved Finder folder: ${readErrorMessage(error)}`,
          finderExecutionReport: executionLedger.read()
        };
        return;
      }
      const createdFolder = await verifyFinderCreatedFolder(operation.path);
      if (!createdFolder.ok) {
        executionLedger.fail(operation.operationId, "verification_failed");
        yield {
          type: "verification_failed",
          stage: "file_operation",
          reason: createdFolder.reason,
          finderExecutionReport: executionLedger.read()
        };
        return;
      }
      executionLedger.complete(operation.operationId);
      yield {
        type: "action_verified",
        actionType: "create_folder",
        status: "passed",
        message: `Created folder: ${readFinderRelativeDisplayPath(rootPath, operation.path)}`
      };
      continue;
    }

    if (operation.resolution === "skip") {
      executionLedger.skip(operation.operationId);
      continue;
    }

    if (draggedMoveSources.has(path.resolve(operation.from))) {
      continue;
    }

    const fileOperationResult = operation.type === "copy_file"
      ? operation.resolution === "replace"
        ? await copyFinderFileWithApprovedDestination(
          operation,
          operation.expectedDestinationIdentity,
          options.fileClient
        )
        : await copyFinderFileNoClobber(
          operation.from,
          operation.to,
          operation.expectedSourceIdentity,
          options.fileClient
        )
      : operation.resolution === "replace"
        ? await replaceFinderFileWithApprovedDestination(
          operation,
          operation.expectedDestinationIdentity,
          options.fileClient
        )
        : await moveFinderFileNoClobber(
          operation.from,
          operation.to,
          operation.expectedSourceIdentity,
          options.fileClient
        );
    if (!fileOperationResult.ok) {
      executionLedger.fail(operation.operationId, readFinderMoveFailureCode(fileOperationResult.reason));
      yield {
        type: "verification_failed",
        stage: "file_operation",
        reason: fileOperationResult.reason,
        finderExecutionReport: executionLedger.read()
      };
      return;
    }

    executionLedger.complete(operation.operationId);
    yield {
      type: "action_verified",
      actionType: operation.type,
      status: "passed",
      message: `${operation.type === "copy_file" ? "Copied" : "Moved"} file: ${readFinderRelativeDisplayPath(rootPath, operation.from)} -> ${readFinderRelativeDisplayPath(rootPath, operation.to)}`
    };
  }

  if (options.signal?.aborted) {
    yield finalizeFinderCancellation(readFinderPublicCommand(parsed.target), executionLedger);
    return;
  }

  yield {
    type: "completed",
    command: readFinderPublicCommand(parsed.target),
    summary: "Finder test folder organized.",
    finderExecutionReport: executionLedger.read()
  };
}

function finalizeFinderCancellation(
  command: string,
  executionLedger: FinderExecutionLedger
): Extract<FinderTaskEvent, { type: "cancelled" }> {
  executionLedger.cancelNextPending();
  return createFinderCancellationEvent(command, executionLedger.read());
}

function createFinderCancellationEvent(
  command: string,
  finderExecutionReport: FinderExecutionReport
): Extract<FinderTaskEvent, { type: "cancelled" }> {
  return {
    type: "cancelled",
    command,
    summary: "Finder task stopped after current file operations and cleanup were finalized.",
    finderExecutionReport
  };
}

export function readFinderTaskRisk(input: string): RiskDecision {
  const parsed = parseFinderOrganizationIntent(input);
  return parsed.ok ? { ...FINDER_ORGANIZATION_RISK } : blockedDecision(parsed.reason);
}

export function requiresFinderPlanConfirmation(input: string): boolean {
  const parsed = parseFinderOrganizationIntent(input);
  return parsed.ok && needsFinderPlanConfirmation(parsed.target);
}

function needsFinderPlanConfirmation(target: FinderOrganizationTarget): boolean {
  return target.kind === "current_finder_folder"
    || target.kind === "selected_finder_folder"
    || target.kind === "selected_finder_items"
    || target.kind === "rename_selected_finder_file"
    || target.kind === "copy_selected_finder_file";
}

function readFinderPlanConfirmationReason(target: FinderOrganizationTarget): string {
  if (target.kind === "copy_selected_finder_file") {
    return "Finder selected-file copy needs confirmation after exact source and destination preview.";
  }
  if (target.kind === "rename_selected_finder_file") {
    return "Finder selected-file rename needs confirmation after exact source and destination preview.";
  }
  if (target.kind === "selected_finder_items") {
    return "Finder selected-item organization needs confirmation after exact selection preview.";
  }
  if (target.kind === "selected_finder_folder") {
    return "Finder selected-folder organization needs confirmation after plan preview.";
  }

  return "Finder current-folder organization needs confirmation after plan preview.";
}

export function createFinderPlanPreview(
  rootPath: string,
  operations: FinderOrganizationOperation[]
): FinderPlanPreview {
  return createFinderPlanPreviewFromExecutionPlan(
    createFinderExecutionPlanBinding(
      rootPath,
      "absolute_path",
      operations
    )
  );
}

export function createFinderExecutionPlanBinding(
  rootPath: string,
  targetKind: FinderOrganizationTarget["kind"],
  operations: FinderOrganizationOperation[]
): FinderExecutionPlanBinding {
  const resolvedRoot = path.resolve(rootPath);
  return {
    schemaVersion: 1,
    targetKind,
    rootPath: resolvedRoot,
    collisionPolicy: "cancel",
    operations: operations.map((operation, index) => operation.type === "create_folder"
      ? {
          operationId: createFinderOperationId(index),
          type: "create_folder" as const,
          path: path.resolve(operation.path)
        }
      : {
          operationId: createFinderOperationId(index),
          type: operation.type,
          from: path.resolve(operation.from),
          requestedTo: path.resolve(operation.to),
          to: path.resolve(operation.to),
          resolution: operation.type === "copy_file" ? "copy" as const : "move" as const,
          replaceEligible: false
        })
  };
}

async function bindCurrentFinderSourceIdentities(
  binding: FinderExecutionPlanBinding
): Promise<
  | { ok: true; executionPlan: FinderExecutionPlanBinding }
  | { ok: false; reason: string }
> {
  const operations: FinderExecutionPlanOperation[] = [];
  for (const operation of binding.operations) {
    if (operation.type === "create_folder") {
      operations.push({ ...operation });
      continue;
    }
    const source = await readFinderFileIdentity(operation.from);
    if (!source.ok) {
      return {
        ok: false,
        reason: "Finder source identity could not be bound to the current plan."
      };
    }
    operations.push({
      ...operation,
      expectedSourceIdentity: { ...source.identity }
    });
  }
  return {
    ok: true,
    executionPlan: {
      ...binding,
      operations
    }
  };
}

export function createFinderPlanPreviewFromExecutionPlan(
  binding: FinderExecutionPlanBinding
): FinderPlanPreview {
  const createFolders = binding.operations
    .filter((operation): operation is Extract<FinderExecutionPlanOperation, { type: "create_folder" }> => (
      operation.type === "create_folder"
    ))
    .map((operation) => operation.path);
  const moveOperations = binding.operations.filter(
    (operation): operation is Extract<FinderExecutionPlanOperation, { type: "move_file" }> => (
      operation.type === "move_file"
    )
  );
  const copyOperations = binding.operations.filter(
    (operation): operation is Extract<FinderExecutionPlanOperation, { type: "copy_file" }> => (
      operation.type === "copy_file"
    )
  );
  const fileOperations = [...moveOperations, ...copyOperations];
  const collisions = fileOperations
    .filter((operation) => operation.resolution !== "move" && operation.resolution !== "copy")
    .map((operation): FinderPlanCollision => ({
      operationId: operation.operationId,
      from: operation.from,
      requestedTo: operation.requestedTo,
      resolution: operation.resolution as Exclude<FinderFileResolution, "move" | "copy">,
      ...(operation.resolution === "rename" ? { resolvedTo: operation.to } : {}),
      replaceEligible: operation.replaceEligible
    }));

  return {
    rootPath: binding.rootPath,
    operationCount: binding.operations.length,
    destructiveOperationCount: fileOperations.filter(
      (operation) => operation.resolution === "replace"
    ).length,
    itemCount: fileOperations.length,
    collisionPolicy: binding.collisionPolicy,
    collisionCount: collisions.length,
    skippedItemCount: fileOperations.filter((operation) => operation.resolution === "skip").length,
    replacementCount: fileOperations.filter((operation) => operation.resolution === "replace").length,
    createFolders,
    moveFiles: moveOperations.map((operation) => ({
      operationId: operation.operationId,
      from: operation.from,
      requestedTo: operation.requestedTo,
      to: operation.to,
      resolution: operation.resolution as Exclude<FinderFileResolution, "copy">
    })),
    ...(copyOperations.length > 0 ? {
      copyFiles: copyOperations.map((operation) => ({
        operationId: operation.operationId,
        from: operation.from,
        requestedTo: operation.requestedTo,
        to: operation.to,
        resolution: operation.resolution as Exclude<FinderFileResolution, "move">
      }))
    } : {}),
    collisions
  };
}

function createFinderOperationId(index: number): string {
  return `finder-op-${String(index + 1).padStart(4, "0")}`;
}

export function areFinderPlanPreviewsEquivalent(left: FinderPlanPreview, right: FinderPlanPreview): boolean {
  return path.resolve(left.rootPath) === path.resolve(right.rootPath)
    && left.operationCount === right.operationCount
    && left.destructiveOperationCount === right.destructiveOperationCount
    && (left.itemCount ?? left.moveFiles.length + (left.copyFiles?.length ?? 0))
      === (right.itemCount ?? right.moveFiles.length + (right.copyFiles?.length ?? 0))
    && (left.collisionPolicy ?? "cancel") === (right.collisionPolicy ?? "cancel")
    && (left.collisionCount ?? left.collisions?.length ?? 0)
      === (right.collisionCount ?? right.collisions?.length ?? 0)
    && (left.skippedItemCount ?? 0) === (right.skippedItemCount ?? 0)
    && (left.replacementCount ?? 0) === (right.replacementCount ?? 0)
    && haveSamePathSet(left.createFolders, right.createFolders)
    && haveSameMoveSet(left.moveFiles, right.moveFiles)
    && haveSameMoveSet(left.copyFiles ?? [], right.copyFiles ?? [])
    && haveSameCollisionSet(left.collisions ?? [], right.collisions ?? []);
}

function haveSamePathSet(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }

  const rightPaths = new Set(right.map((entry) => path.resolve(entry)));
  return left.every((entry) => rightPaths.has(path.resolve(entry)));
}

function haveSameMoveSet(
  left: ReadonlyArray<{
    from: string;
    to: string;
    requestedTo?: string;
    resolution?: FinderFileResolution;
  }>,
  right: ReadonlyArray<{
    from: string;
    to: string;
    requestedTo?: string;
    resolution?: FinderFileResolution;
  }>
): boolean {
  if (left.length !== right.length) {
    return false;
  }

  const rightMoves = new Set(right.map(createFinderPreviewMoveKey));
  return left.every((move) => rightMoves.has(createFinderPreviewMoveKey(move)));
}

function createFinderPreviewMoveKey(move: {
  from: string;
  to: string;
  requestedTo?: string;
  resolution?: FinderFileResolution;
}): string {
  return [
    path.resolve(move.from),
    path.resolve(move.requestedTo ?? move.to),
    path.resolve(move.to),
    move.resolution ?? "move"
  ].join("\0");
}

function haveSameCollisionSet(
  left: readonly FinderPlanCollision[],
  right: readonly FinderPlanCollision[]
): boolean {
  if (left.length !== right.length) return false;
  const rightCollisions = new Set(right.map(createFinderCollisionKey));
  return left.every((collision) => rightCollisions.has(createFinderCollisionKey(collision)));
}

function createFinderCollisionKey(collision: FinderPlanCollision): string {
  return [
    path.resolve(collision.from),
    path.resolve(collision.requestedTo),
    collision.resolvedTo ? path.resolve(collision.resolvedTo) : "",
    collision.resolution,
    collision.replaceEligible ? "replace-eligible" : "replace-blocked"
  ].join("\0");
}

function doesFinderExecutionPlanMatchOrganizationPlan(
  binding: FinderExecutionPlanBinding,
  rootPath: string,
  targetKind: FinderOrganizationTarget["kind"],
  operations: FinderOrganizationOperation[]
): boolean {
  if (
    binding.schemaVersion !== 1
    || binding.targetKind !== targetKind
    || path.resolve(binding.rootPath) !== path.resolve(rootPath)
  ) {
    return false;
  }

  const base = createFinderExecutionPlanBinding(rootPath, targetKind, operations);
  if (binding.operations.length !== base.operations.length) return false;
  const baseById = new Map(base.operations.map((operation) => [operation.operationId, operation]));
  const seen = new Set<string>();
  for (const operation of binding.operations) {
    if (seen.has(operation.operationId)) return false;
    seen.add(operation.operationId);
    const expected = baseById.get(operation.operationId);
    if (!expected || operation.type !== expected.type) return false;
    if (operation.type === "create_folder" && expected.type === "create_folder") {
      if (path.resolve(operation.path) !== path.resolve(expected.path)) return false;
      continue;
    }
    if (
      (operation.type !== "move_file" && operation.type !== "copy_file")
      || operation.type !== expected.type
    ) return false;
    if (
      path.resolve(operation.from) !== path.resolve(expected.from)
      || path.resolve(operation.requestedTo) !== path.resolve(expected.requestedTo)
      || !isFinderFileIdentityBinding(operation.expectedSourceIdentity)
      || !isFinderMoveResolutionBoundToPolicy(operation, binding.collisionPolicy)
    ) {
      return false;
    }
  }

  return seen.size === base.operations.length
    && base.operations.every((operation) => seen.has(operation.operationId));
}

function isFinderFileIdentityBinding(
  identity: FinderFileIdentityBinding | undefined
): identity is FinderFileIdentityBinding {
  return Boolean(identity)
    && Number.isSafeInteger(identity!.device)
    && Number.isSafeInteger(identity!.inode)
    && Number.isSafeInteger(identity!.size)
    && identity!.size >= 0
    && Number.isFinite(identity!.modifiedAtMs)
    && Number.isFinite(identity!.changedAtMs);
}

function isFinderMoveResolutionBoundToPolicy(
  operation: Extract<FinderExecutionPlanOperation, { type: "move_file" | "copy_file" }>,
  policy: FinderCollisionPolicy
): boolean {
  if (operation.resolution === "move" || operation.resolution === "copy") {
    const expectedResolution = operation.type === "copy_file" ? "copy" : "move";
    if (operation.resolution !== expectedResolution) return false;
    return path.resolve(operation.to) === path.resolve(operation.requestedTo)
      && operation.expectedDestinationIdentity === undefined;
  }
  if (operation.resolution === "unresolved") {
    return policy === "cancel"
      && path.resolve(operation.to) === path.resolve(operation.requestedTo)
      && operation.expectedDestinationIdentity === undefined;
  }
  if (operation.resolution === "skip") {
    return policy === "skip"
      && path.resolve(operation.to) === path.resolve(operation.requestedTo)
      && operation.expectedDestinationIdentity === undefined;
  }
  if (operation.resolution === "rename") {
    return policy === "rename"
      && path.dirname(path.resolve(operation.to)) === path.dirname(path.resolve(operation.requestedTo))
      && path.resolve(operation.to) !== path.resolve(operation.requestedTo)
      && operation.expectedDestinationIdentity === undefined;
  }
  return policy === "replace"
    && path.resolve(operation.to) === path.resolve(operation.requestedTo)
    && operation.replaceEligible
    && Boolean(operation.expectedDestinationIdentity);
}

function readFinderOrganizationOperationsForItemDrag(
  binding: FinderExecutionPlanBinding
): FinderOrganizationOperation[] | undefined {
  if (binding.operations.some((operation) => (
    operation.type === "copy_file"
    || (operation.type === "move_file" && operation.resolution !== "move")
  ))) {
    return undefined;
  }
  return binding.operations.map((operation) => operation.type === "create_folder"
    ? { type: "create_folder", path: operation.path }
    : { type: "move_file", from: operation.from, to: operation.to });
}

async function* observeFinder(
  options: FinderTaskOptions,
  executionLedger?: FinderExecutionLedger
): AsyncGenerator<FinderTaskEvent, FinderObservationOutcome, unknown> {
  if (!options.desktopClient) {
    return { ok: true };
  }

  const desktopSessionFailure = await readDesktopSessionFailure(options.desktopClient);
  if (options.signal?.aborted) return { ok: false };
  if (desktopSessionFailure) {
    yield {
      type: "verification_failed",
      stage: "desktop_session",
      reason: desktopSessionFailure,
      ...(executionLedger ? { finderExecutionReport: executionLedger.read() } : {})
    };
    return { ok: false };
  }

  const activationResult = await executeFinderAction(
    options.desktopClient,
    { type: "activate_app", bundleId: FINDER_BUNDLE_ID }
  );
  if (options.signal?.aborted) return { ok: false };

  if (!activationResult.ok) {
    yield {
      type: "verification_failed",
      stage: "activate",
      reason: activationResult.reason,
      ...(executionLedger ? { finderExecutionReport: executionLedger.read() } : {})
    };
    return { ok: false };
  }

  yield {
    type: "app_activated",
    appName: FINDER_APP_NAME,
    bundleId: FINDER_BUNDLE_ID
  };

  const screenshotOutputPath = options.createScreenshotPath?.("before")
    ?? defaultFinderScreenshotPath();
  const observationResult = await executeFinderAction(
    options.desktopClient,
    {
      type: "observe_app",
      bundleId: FINDER_BUNDLE_ID,
      screenshotOutputPath
    }
  );
  if (options.signal?.aborted) return { ok: false };

  if (!observationResult.ok) {
    yield {
      type: "verification_failed",
      stage: "observe",
      reason: observationResult.reason,
      ...(executionLedger ? { finderExecutionReport: executionLedger.read() } : {})
    };
    return { ok: false };
  }

  if (!isDesktopAppState(observationResult.result)) {
    yield {
      type: "verification_failed",
      stage: "observe",
      reason: "Finder observation did not return app state.",
      ...(executionLedger ? { finderExecutionReport: executionLedger.read() } : {})
    };
    return { ok: false };
  }

  yield {
    type: "screenshot_before",
    path: observationResult.result.screenshotPath,
    observation: observationResult.result
  };

  const selection = yield* observeFinderSelection(options.desktopClient, executionLedger);
  if (options.signal?.aborted) return { ok: false };
  if (!selection.ok) return { ok: false };
  return { ok: true, appState: observationResult.result, selection: selection.selection };
}

async function readDesktopSessionFailure(client: FinderDesktopClient): Promise<string | undefined> {
  if (!client.getDesktopSessionStatus) {
    return undefined;
  }

  const diagnostics = createDesktopSessionDiagnostics(await client.getDesktopSessionStatus());
  return diagnostics.state === "blocked" ? diagnostics.reason : undefined;
}

async function* performFinderDragProbe(
  rootPath: string,
  options: FinderTaskOptions,
  observation: FinderObservationOutcome | undefined,
  executionLedger: FinderExecutionLedger
): AsyncGenerator<FinderTaskEvent, FinderStepOutcome, unknown> {
  if (!options.desktopClient) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: "Finder drag probe requires a desktop client.",
      finderExecutionReport: executionLedger.read()
    };
    return { ok: false };
  }

  if (!observation?.ok || !observation.appState) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: "Finder drag probe needs a passed Finder observation.",
      finderExecutionReport: executionLedger.read()
    };
    return { ok: false };
  }

  if (options.signal?.aborted) return { ok: false };

  const focus = await verifyFinderDragFocus(options.desktopClient, rootPath);
  if (!focus.ok) {
    yield {
      type: "verification_failed",
      stage: "selection",
      reason: focus.reason,
      finderExecutionReport: executionLedger.read()
    };
    return { ok: false };
  }

  const dragAction = createFinderDragProbeAction(observation.appState);
  if (!dragAction.ok) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: dragAction.reason,
      finderExecutionReport: executionLedger.read()
    };
    return { ok: false };
  }

  if (options.signal?.aborted) return { ok: false };

  const dragResult = await executeFinderAction(options.desktopClient, dragAction.action);
  if (!dragResult.ok) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: dragResult.reason,
      finderExecutionReport: executionLedger.read()
    };
    return { ok: false };
  }

  yield {
    type: "action_verified",
    actionType: "drag",
    status: "passed",
    message: formatFinderDragProbeMessage(dragAction.action)
  };
  return { ok: true };
}

function createFinderDragProbeAction(appState: DesktopAppState):
  | { ok: true; action: Extract<DesktopExecutableAction, { type: "drag" }> }
  | { ok: false; reason: string } {
  const window = appState.windows?.find((candidate) => (
    candidate.layer === 0
    && candidate.bounds.width >= 180
    && candidate.bounds.height >= 120
  ));

  if (!window) {
    return {
      ok: false,
      reason: "Finder drag probe needs a visible Finder window at least 180x120."
    };
  }

  const { x, y, width, height } = window.bounds;
  const from = {
    x: Math.round(x + width * 0.25),
    y: Math.round(y + height * 0.5)
  };
  const to = {
    x: Math.round(x + width * 0.75),
    y: from.y
  };

  return {
    ok: true,
    action: {
      type: "drag",
      from,
      to,
      durationMs: FINDER_DRAG_PROBE_DURATION_MS
    }
  };
}

async function* performFinderItemDragDrop(
  rootPath: string,
  operations: FinderOrganizationOperation[],
  options: FinderTaskOptions,
  observation: FinderObservationOutcome | undefined,
  executionLedger: FinderExecutionLedger,
  executionPlan: FinderExecutionPlanBinding
): AsyncGenerator<
  FinderTaskEvent,
  | { ok: true; skippedMoveFrom: string; handledFolderPaths: string[] }
  | { ok: false; cancellationFinalized?: boolean }
> {
  const move = findFinderItemDragDropMove(rootPath, operations);
  const ownedFolders: string[] = [];
  const moveOperation = executionPlan.operations.find((operation): operation is Extract<
    FinderExecutionPlanOperation,
    { type: "move_file" }
  > => (
    operation.type === "move_file"
    && path.resolve(operation.from) === path.resolve(rootPath, FINDER_ITEM_DRAG_DROP_SOURCE_ITEM)
  ));
  const createFolderOperation = executionPlan.operations.find((operation) => (
    operation.type === "create_folder"
    && path.resolve(operation.path) === path.resolve(rootPath, FINDER_ITEM_DRAG_DROP_TARGET_ITEM)
  ));
  const readFailureReport = (
    failureCode: FinderExecutionFailureCode,
    cleanup?: { retained: readonly string[] }
  ): FinderExecutionReport => {
    if (moveOperation) executionLedger.fail(moveOperation.operationId, failureCode);
    if (cleanup?.retained.length && createFolderOperation) {
      executionLedger.fail(createFolderOperation.operationId, "cleanup_incomplete");
    }
    return executionLedger.read();
  };

  if (!move) {
    yield {
      type: "verification_failed",
      stage: "input",
      reason: "Finder item drag/drop requires a photo.png -> Images/photo.png fixture move.",
      finderExecutionReport: readFailureReport("source_missing")
    };
    return { ok: false };
  }

  if (!options.desktopClient) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: "Finder item drag/drop requires a desktop client.",
      finderExecutionReport: readFailureReport("permission_denied")
    };
    return { ok: false };
  }

  if (!observation?.ok || !observation.appState) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: "Finder item drag/drop needs a passed Finder observation.",
      finderExecutionReport: readFailureReport("verification_failed")
    };
    return { ok: false };
  }

  if (!options.desktopClient.getFinderItemLayout) {
    yield {
      type: "verification_failed",
      stage: "layout",
      reason: "Finder item drag/drop requires Finder item layout coordinates.",
      finderExecutionReport: readFailureReport("permission_denied")
    };
    return { ok: false };
  }

  if (options.signal?.aborted) {
    yield createFinderCancellationEvent(
      FINDER_ITEM_DRAG_DROP_COMMAND,
      readFailureReport("cancelled")
    );
    return { ok: false, cancellationFinalized: true };
  }

  const sourceIdentity = await readFinderFileIdentity(move.from);
  if (!sourceIdentity.ok) {
    yield {
      type: "verification_failed",
      stage: "layout",
      reason: sourceIdentity.reason,
      finderExecutionReport: readFailureReport("source_missing")
    };
    return { ok: false };
  }
  if (
    !moveOperation?.expectedSourceIdentity
    || !areFinderFileIdentitiesEquivalent(
      sourceIdentity.identity,
      moveOperation.expectedSourceIdentity
    )
  ) {
    yield {
      type: "verification_failed",
      stage: "layout",
      reason: "Finder item drag/drop source changed after approval.",
      finderExecutionReport: readFailureReport("target_changed")
    };
    return { ok: false };
  }

  let sourceLayout: FinderItemLayoutResult;
  try {
    sourceLayout = await options.desktopClient.getFinderItemLayout(
      rootPath,
      [FINDER_ITEM_DRAG_DROP_SOURCE_ITEM]
    );
  } catch (error) {
    yield {
      type: "verification_failed",
      stage: "layout",
      reason: readErrorMessage(error),
      finderExecutionReport: readFailureReport(readFinderFailureCode(error))
    };
    return { ok: false };
  }

  const sourceProof = readBoundFinderLayoutItems(sourceLayout, rootPath, [{
    name: FINDER_ITEM_DRAG_DROP_SOURCE_ITEM,
    path: move.from,
    kind: "file"
  }]);
  if (!sourceProof.ok) {
    yield {
      type: "verification_failed",
      stage: "layout",
      reason: sourceProof.reason,
      finderExecutionReport: readFailureReport("target_changed")
    };
    return { ok: false };
  }

  if (options.signal?.aborted) {
    yield createFinderCancellationEvent(
      FINDER_ITEM_DRAG_DROP_COMMAND,
      readFailureReport("cancelled")
    );
    return { ok: false, cancellationFinalized: true };
  }

  const destination = await inspectFinderPath(move.to);
  if (destination.kind !== "missing") {
    yield {
      type: "verification_failed",
      stage: "file_operation",
      reason: destination.kind === "present"
        ? `Destination already exists: ${move.to}`
        : destination.reason,
      finderExecutionReport: readFailureReport(
        destination.kind === "present" ? "collision" : "destination_unavailable"
      )
    };
    return { ok: false };
  }

  const targetFolder = await inspectFinderPath(move.targetFolderPath);
  if (targetFolder.kind === "blocked") {
    yield {
      type: "verification_failed",
      stage: "file_operation",
      reason: targetFolder.reason,
      finderExecutionReport: readFailureReport("destination_unavailable")
    };
    return { ok: false };
  }
  if (
    targetFolder.kind === "present"
    && (!targetFolder.isDirectory || targetFolder.isSymbolicLink)
  ) {
    yield {
      type: "verification_failed",
      stage: "file_operation",
      reason: `Finder item drag/drop target is not a direct folder: ${move.targetFolderPath}`,
      finderExecutionReport: readFailureReport("target_changed")
    };
    return { ok: false };
  }
  if (targetFolder.kind === "present" && createFolderOperation) {
    yield {
      type: "verification_failed",
      stage: "file_operation",
      reason: "Finder item drag/drop target folder appeared after approval.",
      finderExecutionReport: readFailureReport("target_changed")
    };
    return { ok: false };
  }
  if (targetFolder.kind === "missing" && !createFolderOperation) {
    yield {
      type: "verification_failed",
      stage: "file_operation",
      reason: "Finder item drag/drop approved target folder disappeared before execution.",
      finderExecutionReport: readFailureReport("target_changed")
    };
    return { ok: false };
  }
  if (targetFolder.kind === "missing") {
    try {
      await mkdir(move.targetFolderPath);
      ownedFolders.push(move.targetFolderPath);
    } catch (error) {
      yield {
        type: "verification_failed",
        stage: "file_operation",
        reason: `Finder item drag/drop could not create its approved target folder: ${readErrorMessage(error)}`,
        finderExecutionReport: readFailureReport(readFinderFailureCode(error))
      };
      return { ok: false };
    }
    const createdFolder = await verifyFinderCreatedFolder(move.targetFolderPath);
    if (!createdFolder.ok) {
      const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
      yield {
        type: "verification_failed",
        stage: "file_operation",
        reason: appendFinderCleanupEvidence(createdFolder.reason, cleanup),
        finderExecutionReport: readFailureReport("verification_failed", cleanup)
      };
      return { ok: false };
    }
  }

  if (options.signal?.aborted) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield createFinderCancellationEvent(
      FINDER_ITEM_DRAG_DROP_COMMAND,
      readFailureReport("cancelled", cleanup)
    );
    return { ok: false, cancellationFinalized: true };
  }

  let layout: FinderItemLayoutResult;
  try {
    layout = await options.desktopClient.getFinderItemLayout(rootPath, [
      FINDER_ITEM_DRAG_DROP_SOURCE_ITEM,
      FINDER_ITEM_DRAG_DROP_TARGET_ITEM
    ]);
  } catch (error) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield {
      type: "verification_failed",
      stage: "layout",
      reason: appendFinderCleanupEvidence(readErrorMessage(error), cleanup),
      finderExecutionReport: readFailureReport(readFinderFailureCode(error), cleanup)
    };
    return { ok: false };
  }

  const layoutAction = createFinderItemDragDropAction(layout, rootPath, move);
  if (!layoutAction.ok) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield {
      type: "verification_failed",
      stage: "layout",
      reason: appendFinderCleanupEvidence(layoutAction.reason, cleanup),
      finderExecutionReport: readFailureReport("target_changed", cleanup)
    };
    return { ok: false };
  }

  if (options.signal?.aborted) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield createFinderCancellationEvent(
      FINDER_ITEM_DRAG_DROP_COMMAND,
      readFailureReport("cancelled", cleanup)
    );
    return { ok: false, cancellationFinalized: true };
  }

  const focus = await verifyFinderDragFocus(options.desktopClient, rootPath);
  if (!focus.ok) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield {
      type: "verification_failed",
      stage: "selection",
      reason: appendFinderCleanupEvidence(focus.reason, cleanup),
      finderExecutionReport: readFailureReport("target_changed", cleanup)
    };
    return { ok: false };
  }

  if (options.signal?.aborted) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield createFinderCancellationEvent(
      FINDER_ITEM_DRAG_DROP_COMMAND,
      readFailureReport("cancelled", cleanup)
    );
    return { ok: false, cancellationFinalized: true };
  }

  const dragResult = await executeFinderAction(options.desktopClient, layoutAction.action);
  if (!dragResult.ok) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: appendFinderCleanupEvidence(dragResult.reason, cleanup),
      finderExecutionReport: readFailureReport(
        readFinderMoveFailureCode(dragResult.reason),
        cleanup
      )
    };
    return { ok: false };
  }

  const moveVerified = await verifyFinderItemDragDropMove(move, sourceIdentity.identity);
  if (!moveVerified.ok) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield {
      type: "verification_failed",
      stage: "after",
      reason: appendFinderCleanupEvidence(moveVerified.reason, cleanup),
      finderExecutionReport: readFailureReport("verification_failed", cleanup)
    };
    return { ok: false };
  }

  if (ownedFolders.length > 0) {
    if (createFolderOperation) executionLedger.complete(createFolderOperation.operationId);
    yield {
      type: "action_verified",
      actionType: "create_folder",
      status: "passed",
      message: `Created folder: ${readFinderRelativeDisplayPath(rootPath, move.targetFolderPath)}`
    };
  }

  if (moveOperation) executionLedger.complete(moveOperation.operationId);
  yield {
    type: "action_verified",
    actionType: "item_drag_drop",
    status: "passed",
    message: `Dragged Finder item: ${readFinderRelativeDisplayPath(rootPath, move.from)} -> ${readFinderRelativeDisplayPath(rootPath, move.to)}`
  };

  return {
    ok: true,
    skippedMoveFrom: move.from,
    handledFolderPaths: [move.targetFolderPath]
  };
}

async function cleanupOwnedEmptyFolders(
  folderPaths: readonly string[]
): Promise<{ removed: string[]; retained: string[] }> {
  const removed: string[] = [];
  const retained: string[] = [];
  for (const folderPath of [...folderPaths].reverse()) {
    try {
      await rmdir(folderPath);
      removed.push(folderPath);
    } catch {
      retained.push(folderPath);
    }
  }
  return { removed, retained };
}

export function findFinderItemDragDropMove(
  rootPath: string,
  operations: FinderOrganizationOperation[]
):
  | { from: string; to: string; targetFolderPath: string }
  | undefined {
  const expectedFrom = path.resolve(rootPath, FINDER_ITEM_DRAG_DROP_SOURCE_ITEM);
  const expectedTo = path.resolve(
    rootPath,
    FINDER_ITEM_DRAG_DROP_TARGET_ITEM,
    FINDER_ITEM_DRAG_DROP_SOURCE_ITEM
  );

  return operations
    .filter((operation): operation is Extract<FinderOrganizationOperation, { type: "move_file" }> => (
      operation.type === "move_file"
    ))
    .map((operation) => ({
      from: operation.from,
      to: operation.to,
      targetFolderPath: path.dirname(operation.to)
    }))
    .find((operation) => (
      path.resolve(operation.from) === expectedFrom
      && path.resolve(operation.to) === expectedTo
    ));
}

function createFinderItemDragDropAction(
  layout: FinderItemLayoutResult,
  rootPath: string,
  move: { from: string; targetFolderPath: string }
):
  | { ok: true; action: Extract<DesktopExecutableAction, { type: "drag" }> }
  | { ok: false; reason: string } {
  const boundItems = readBoundFinderLayoutItems(layout, rootPath, [
    {
      name: FINDER_ITEM_DRAG_DROP_SOURCE_ITEM,
      path: move.from,
      kind: "file"
    },
    {
      name: FINDER_ITEM_DRAG_DROP_TARGET_ITEM,
      path: move.targetFolderPath,
      kind: "directory"
    }
  ]);
  if (!boundItems.ok) return boundItems;

  const [source, target] = boundItems.items;

  return {
    ok: true,
    action: {
      type: "drag",
      from: source.center,
      to: target.center,
      durationMs: FINDER_ITEM_DRAG_DROP_DURATION_MS
    }
  };
}

async function verifyFinderItemDragDropMove(
  move: { from: string; to: string },
  sourceIdentity: FinderFileIdentity
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const destination = await readFinderFileIdentity(move.to);
  if (!destination.ok) {
    return {
      ok: false,
      reason: `Finder item drag/drop destination verification failed: ${destination.reason}`
    };
  }

  if (!areFinderFileObjectAndContentEquivalent(destination.identity, sourceIdentity)) {
    return {
      ok: false,
      reason: "Finder item drag/drop destination is not the approved source file."
    };
  }

  try {
    await lstat(move.from);
    return {
      ok: false,
      reason: `Finder item drag/drop left source in place: ${move.from}`
    };
  } catch (error) {
    if (!isMissingPathError(error)) {
      return {
        ok: false,
        reason: `Finder item drag/drop could not verify source removal: ${readErrorMessage(error)}`
      };
    }
  }

  return { ok: true };
}

async function verifyFinderDragFocus(
  desktopClient: FinderDesktopClient,
  rootPath: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!desktopClient.getFinderSelection) {
    return {
      ok: false,
      reason: "Finder drag requires a final Finder target and focus check."
    };
  }

  try {
    const context = await desktopClient.getFinderSelection();
    if (context.frontmostBundleId !== FINDER_BUNDLE_ID) {
      return {
        ok: false,
        reason: "Finder is no longer the frontmost app."
      };
    }
    if (!context.targetPath || path.resolve(context.targetPath) !== path.resolve(rootPath)) {
      return {
        ok: false,
        reason: "Finder target changed before drag."
      };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: `Finder target could not be rechecked before drag: ${readErrorMessage(error)}`
    };
  }
}

function readBoundFinderLayoutItems(
  layout: FinderItemLayoutResult,
  rootPath: string,
  requirements: ReadonlyArray<{
    name: string;
    path: string;
    kind: FinderItemLayoutItem["kind"];
  }>
): { ok: true; items: FinderItemLayoutItem[] } | { ok: false; reason: string } {
  if (layout.source !== "finder-applescript-layout") {
    return { ok: false, reason: "Finder item layout came from an unsupported source." };
  }
  if (layout.frontmostBundleId !== FINDER_BUNDLE_ID) {
    return { ok: false, reason: "Finder item layout was captured while Finder was not frontmost." };
  }
  if (path.resolve(layout.folderPath) !== path.resolve(rootPath)) {
    return { ok: false, reason: "Finder item layout no longer matches the approved folder." };
  }

  const items: FinderItemLayoutItem[] = [];
  for (const requirement of requirements) {
    const matches = layout.items.filter((item) => (
      item.name === requirement.name
      && item.kind === requirement.kind
      && path.resolve(item.path) === path.resolve(requirement.path)
    ));
    if (matches.length !== 1) {
      return {
        ok: false,
        reason: `Finder item layout did not uniquely bind ${requirement.name} to its approved path.`
      };
    }
    const [item] = matches;
    if (!hasUsableFinderItemGeometry(item)) {
      return {
        ok: false,
        reason: `Finder item layout returned invalid geometry for ${requirement.name}.`
      };
    }
    items.push(item);
  }

  return { ok: true, items };
}

function hasUsableFinderItemGeometry(item: FinderItemLayoutItem): boolean {
  const { center, bounds } = item;
  return [center.x, center.y, bounds.x, bounds.y, bounds.width, bounds.height]
    .every(Number.isFinite)
    && bounds.width > 0
    && bounds.height > 0
    && center.x >= bounds.x
    && center.x <= bounds.x + bounds.width
    && center.y >= bounds.y
    && center.y <= bounds.y + bounds.height;
}

async function readFinderFileIdentity(
  candidate: string
): Promise<{ ok: true; identity: FinderFileIdentity } | { ok: false; reason: string }> {
  try {
    const entry = await lstat(candidate);
    if (entry.isSymbolicLink() || !entry.isFile()) {
      return {
        ok: false,
        reason: `Finder file is not a direct regular file: ${candidate}`
      };
    }
    return {
      ok: true,
      identity: {
        device: entry.dev,
        inode: entry.ino,
        size: entry.size,
        modifiedAtMs: entry.mtimeMs,
        changedAtMs: entry.ctimeMs
      }
    };
  } catch (error) {
    return {
      ok: false,
      reason: isMissingPathError(error)
        ? `Finder file does not exist: ${candidate}`
        : `Finder file identity could not be read: ${readErrorMessage(error)}`
    };
  }
}

async function inspectFinderPath(candidate: string): Promise<
  | { kind: "missing" }
  | { kind: "present"; isDirectory: boolean; isSymbolicLink: boolean }
  | { kind: "blocked"; reason: string }
> {
  try {
    const entry = await lstat(candidate);
    return {
      kind: "present",
      isDirectory: entry.isDirectory(),
      isSymbolicLink: entry.isSymbolicLink()
    };
  } catch (error) {
    return isMissingPathError(error)
      ? { kind: "missing" }
      : {
          kind: "blocked",
          reason: `Finder path could not be inspected: ${readErrorMessage(error)}`
        };
  }
}

async function verifyFinderCreatedFolder(
  candidate: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const entry = await lstat(candidate);
    return entry.isDirectory() && !entry.isSymbolicLink()
      ? { ok: true }
      : {
          ok: false,
          reason: "Finder folder verification found a changed or indirect destination."
        };
  } catch {
    return {
      ok: false,
      reason: "Finder folder verification could not confirm the approved destination."
    };
  }
}

function appendFinderCleanupEvidence(
  reason: string,
  cleanup: { removed: readonly string[]; retained: readonly string[] }
): string {
  if (cleanup.retained.length === 0) return reason;
  return `${reason} Cleanup could not remove ${cleanup.retained.length} task-created empty target folder(s); review partial state.`;
}

function formatFinderDragProbeMessage(
  action: Extract<DesktopExecutableAction, { type: "drag" }>
): string {
  return `Finder drag probe from ${action.from.x},${action.from.y} to ${action.to.x},${action.to.y} over ${action.durationMs ?? FINDER_DRAG_PROBE_DURATION_MS}ms.`;
}

function readFinderRelativeDisplayPath(rootPath: string, candidatePath: string): string {
  const relative = path.relative(path.resolve(rootPath), path.resolve(candidatePath));
  if (
    !relative
    || relative === ".."
    || relative.startsWith(`..${path.sep}`)
    || path.isAbsolute(relative)
  ) {
    return "[approved item]";
  }
  return relative.split(path.sep).join("/");
}

function readFinderPublicCommand(target: FinderOrganizationTarget): string {
  switch (target.kind) {
    case "current_finder_folder":
      return FINDER_CURRENT_FOLDER_COMMAND;
    case "selected_finder_folder":
      return FINDER_SELECTED_FOLDER_COMMAND;
    case "selected_finder_items":
      return FINDER_SELECTED_ITEMS_COMMAND;
    case "rename_selected_finder_file":
      return FINDER_RENAME_SELECTED_FILE_COMMAND;
    case "copy_selected_finder_file":
      return FINDER_COPY_SELECTED_FILE_COMMAND;
    case "drag_probe":
      return FINDER_DRAG_PROBE_COMMAND;
    case "item_drag_drop":
      return FINDER_ITEM_DRAG_DROP_COMMAND;
    case "absolute_path":
      return "Finder bounded folder organization";
  }
}

async function* observeFinderSelection(
  desktopClient: FinderDesktopClient,
  executionLedger?: FinderExecutionLedger
): AsyncGenerator<
  FinderTaskEvent,
  { ok: true; selection?: FinderSelectionResult } | { ok: false },
  unknown
> {
  if (!desktopClient.getFinderSelection) {
    return { ok: true };
  }

  try {
    const context = await desktopClient.getFinderSelection();
    yield {
      type: "finder_selection_observed",
      context
    };
    return { ok: true, selection: context };
  } catch (error) {
    yield {
      type: "verification_failed",
      stage: "selection",
      reason: readErrorMessage(error),
      ...(executionLedger ? { finderExecutionReport: executionLedger.read() } : {})
    };
    return { ok: false };
  }
}

async function executeFinderAction(
  desktopClient: FinderDesktopClient,
  action: DesktopExecutableAction
): Promise<
  | { ok: true; result: DesktopActionResult }
  | { ok: false; reason: string }
> {
  try {
    const result = await desktopClient.executeAction(action);

    if (isFailedActionResult(result)) {
      return {
        ok: false,
        reason: result.message ?? `Desktop helper could not ${action.type}.`
      };
    }

    return { ok: true, result };
  } catch (error) {
    return {
      ok: false,
      reason: readErrorMessage(error)
    };
  }
}

function isFailedActionResult(result: DesktopActionResult): result is { ok: false; message?: string } {
  return "ok" in result && result.ok === false;
}

function isDesktopAppState(result: DesktopActionResult): result is DesktopAppState {
  return "bundleId" in result
    && "isRunning" in result
    && "isActive" in result
    && "screenshotPath" in result;
}

function defaultFinderScreenshotPath(): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return path.join("/tmp", "skfiy", `finder-before-${timestamp}.png`);
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Finder desktop observation failed.";
}

export function parseFinderOrganizationIntent(input: string):
  | { ok: true; command: string; target: FinderOrganizationTarget }
  | { ok: false; reason: string } {
  const trimmed = input.trim();

  if (trimmed === FINDER_ORGANIZE_CURRENT_FOLDER) {
    return {
      ok: true,
      command: FINDER_CURRENT_FOLDER_COMMAND,
      target: { kind: "current_finder_folder" }
    };
  }

  if (trimmed === FINDER_ORGANIZE_SELECTED_FOLDER) {
    return {
      ok: true,
      command: FINDER_SELECTED_FOLDER_COMMAND,
      target: { kind: "selected_finder_folder" }
    };
  }

  if (trimmed === FINDER_ORGANIZE_SELECTED_ITEMS) {
    return {
      ok: true,
      command: FINDER_SELECTED_ITEMS_COMMAND,
      target: { kind: "selected_finder_items" }
    };
  }

  if (trimmed.startsWith(FINDER_RENAME_SELECTED_FILE_PREFIX)) {
    const newName = trimmed.slice(FINDER_RENAME_SELECTED_FILE_PREFIX.length).trim();
    if (!isSafeFinderEntryName(newName)) {
      return {
        ok: false,
        reason: "Finder selected-file rename requires one safe destination file name."
      };
    }
    return {
      ok: true,
      command: FINDER_RENAME_SELECTED_FILE_COMMAND,
      target: { kind: "rename_selected_finder_file", newName }
    };
  }

  if (trimmed.startsWith(FINDER_COPY_SELECTED_FILE_PREFIX)) {
    const newName = trimmed.slice(FINDER_COPY_SELECTED_FILE_PREFIX.length).trim();
    if (!isSafeFinderEntryName(newName)) {
      return {
        ok: false,
        reason: "Finder selected-file copy requires one safe destination file name."
      };
    }
    return {
      ok: true,
      command: FINDER_COPY_SELECTED_FILE_COMMAND,
      target: { kind: "copy_selected_finder_file", newName }
    };
  }

  if (trimmed.startsWith(FINDER_DRAG_PROBE_PREFIX)) {
    const rootPath = trimmed.slice(FINDER_DRAG_PROBE_PREFIX.length).trim();
    if (!path.isAbsolute(rootPath)) {
      return {
        ok: false,
        reason: "Finder drag probe requires an absolute folder path."
      };
    }

    return {
      ok: true,
      command: FINDER_DRAG_PROBE_COMMAND,
      target: {
        kind: "drag_probe",
        rootPath: path.resolve(rootPath)
      }
    };
  }

  if (trimmed.startsWith(FINDER_ITEM_DRAG_DROP_PREFIX)) {
    const rootPath = trimmed.slice(FINDER_ITEM_DRAG_DROP_PREFIX.length).trim();
    if (!path.isAbsolute(rootPath)) {
      return {
        ok: false,
        reason: "Finder item drag/drop requires an absolute folder path."
      };
    }

    return {
      ok: true,
      command: FINDER_ITEM_DRAG_DROP_COMMAND,
      target: {
        kind: "item_drag_drop",
        rootPath: path.resolve(rootPath)
      }
    };
  }

  if (!trimmed.startsWith(FINDER_ORGANIZE_PREFIX)) {
    return {
      ok: false,
      reason: "Finder organization requires a supported folder, selected-item, selected-file rename, or drag workflow."
    };
  }

  const rootPath = trimmed.slice(FINDER_ORGANIZE_PREFIX.length).trim();
  if (!path.isAbsolute(rootPath)) {
    return {
      ok: false,
      reason: "Finder organization requires an absolute folder path."
    };
  }

  return {
    ok: true,
    command: path.resolve(rootPath),
    target: {
      kind: "absolute_path",
      rootPath: path.resolve(rootPath)
    }
  };
}

export function resolveSemanticFinderFolder(
  kind: "current_finder_folder" | "selected_finder_folder",
  selection: FinderSelectionResult | undefined
):
  | { ok: true; rootPath: string }
  | { ok: false; reason: string } {
  if (kind === "current_finder_folder") {
    return resolveCurrentFinderFolder(selection);
  }

  return resolveSelectedFinderFolder(selection);
}

export function resolveSelectedFinderItems(
  selection: FinderSelectionResult | undefined
):
  | { ok: true; rootPath: string; entries: FinderEntry[] }
  | { ok: false; reason: string } {
  if (!selection?.targetPath || !path.isAbsolute(selection.targetPath)) {
    return {
      ok: false,
      reason: "Finder selected-item organization needs a current Finder folder."
    };
  }
  const rootPath = path.resolve(selection.targetPath);
  if (selection.selection.length === 0) {
    return {
      ok: false,
      reason: "Finder selected-item organization needs at least one selected file."
    };
  }
  const selectedPaths = new Set<string>();
  const entries: FinderEntry[] = [];
  for (const item of selection.selection) {
    if (item.kind !== "file" || !path.isAbsolute(item.path)) {
      return {
        ok: false,
        reason: "Finder selected-item organization accepts only direct files in the current Finder folder."
      };
    }
    const itemPath = path.resolve(item.path);
    if (
      path.dirname(itemPath) !== rootPath
      || path.basename(itemPath) !== item.name
      || selectedPaths.has(itemPath)
    ) {
      return {
        ok: false,
        reason: "Finder selected-item organization could not bind every selected file to the current Finder folder."
      };
    }
    selectedPaths.add(itemPath);
    entries.push({ name: item.name, kind: "file" });
  }
  entries.sort((left, right) => left.name.localeCompare(right.name));
  return { ok: true, rootPath, entries };
}

export function resolveSelectedFinderFile(
  selection: FinderSelectionResult | undefined
):
  | { ok: true; rootPath: string; path: string; entry: FinderEntry }
  | { ok: false; reason: string } {
  const resolved = resolveSelectedFinderItems(selection);
  if (!resolved.ok) return resolved;
  if (resolved.entries.length !== 1 || !selection) {
    return {
      ok: false,
      reason: "Finder selected-file rename needs exactly one selected direct file."
    };
  }
  const [entry] = resolved.entries;
  return {
    ok: true,
    rootPath: resolved.rootPath,
    path: path.join(resolved.rootPath, entry.name),
    entry
  };
}

function resolveSelectedFinderFolder(selection: FinderSelectionResult | undefined):
  | { ok: true; rootPath: string }
  | { ok: false; reason: string } {
  const selectedFolders = selection?.selection
    .filter((item) => item.kind === "directory" && path.isAbsolute(item.path))
    ?? [];

  if (selectedFolders.length === 1) {
    return {
      ok: true,
      rootPath: path.resolve(selectedFolders[0].path)
    };
  }

  return {
    ok: false,
    reason: "Finder selected-folder organization needs exactly one selected folder."
  };
}

function resolveCurrentFinderFolder(selection: FinderSelectionResult | undefined):
  | { ok: true; rootPath: string }
  | { ok: false; reason: string } {
  if (selection?.targetPath && path.isAbsolute(selection.targetPath)) {
    return {
      ok: true,
      rootPath: path.resolve(selection.targetPath)
    };
  }

  const selectedFolder = resolveSelectedFinderFolder(selection);

  if (selectedFolder.ok) {
    return selectedFolder;
  }

  return {
    ok: false,
    reason: "Finder current-folder organization needs a Finder window target path or one selected folder."
  };
}

function blockedDecision(reason: string): RiskDecision {
  return {
    level: "blocked",
    reason,
    requiresApproval: true
  };
}

async function readDirectoryStatus(rootPath: string): Promise<
  | { ok: true }
  | { ok: false; reason: string }
> {
  try {
    const root = await stat(rootPath);
    return root.isDirectory()
      ? { ok: true }
      : { ok: false, reason: `Finder organization root is not a directory: ${rootPath}` };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error
        ? error.message
        : `Finder organization root is unavailable: ${rootPath}`
    };
  }
}

async function copyFinderFileNoClobber(
  from: string,
  to: string,
  expectedSourceIdentity: FinderFileIdentityBinding | undefined,
  fileClient: FinderFileClient | undefined
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!fileClient) {
    return {
      ok: false,
      reason: "Finder file copy is unavailable because the atomic file helper is not configured."
    };
  }
  const source = await readFinderFileIdentity(from);
  if (!source.ok) return source;
  if (
    !expectedSourceIdentity
    || !areFinderFileIdentitiesEquivalent(source.identity, expectedSourceIdentity)
  ) {
    return { ok: false, reason: "Finder source changed after approval." };
  }

  let result: AtomicCopyFileNoReplaceResult;
  try {
    result = await fileClient.atomicCopyFileNoReplace({
      sourcePath: from,
      destinationPath: to,
      expectedSourceIdentity: source.identity
    });
  } catch (error) {
    return {
      ok: false,
      reason: `Finder atomic file copy failed: ${readErrorMessage(error)}`
    };
  }
  if (result.state !== "copied") {
    return { ok: false, reason: readAtomicCopyFailureReason(result.state, to) };
  }

  const finalSource = await readFinderFileIdentity(from);
  const finalDestination = await readFinderFileIdentity(to);
  if (
    !finalSource.ok
    || !areFinderFileIdentitiesEquivalent(finalSource.identity, source.identity)
    || !finalDestination.ok
    || finalDestination.identity.size !== source.identity.size
    || (
      finalDestination.identity.device === source.identity.device
      && finalDestination.identity.inode === source.identity.inode
    )
  ) {
    return {
      ok: false,
      reason: "Finder file copy completed, but its source or destination identity changed; review partial state."
    };
  }

  return { ok: true };
}

async function copyFinderFileWithApprovedDestination(
  operation: Extract<FinderExecutionPlanOperation, { type: "copy_file" }>,
  expectedIdentity: FinderFileIdentityBinding | undefined,
  fileClient: FinderFileClient | undefined
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!fileClient) {
    return {
      ok: false,
      reason: "Finder copy replacement is unavailable because the atomic file helper is not configured."
    };
  }
  if (!expectedIdentity) {
    return {
      ok: false,
      reason: "Finder copy replacement is missing its approved destination identity."
    };
  }

  const currentSource = await readFinderFileIdentity(operation.from);
  if (
    !currentSource.ok
    || !operation.expectedSourceIdentity
    || !areFinderFileIdentitiesEquivalent(currentSource.identity, operation.expectedSourceIdentity)
  ) {
    return { ok: false, reason: "Finder source changed after approval." };
  }
  const currentDestination = await readFinderFileIdentity(operation.to);
  if (
    !currentDestination.ok
    || !areFinderFileIdentitiesEquivalent(currentDestination.identity, expectedIdentity)
  ) {
    return { ok: false, reason: "Finder copy replacement destination changed after approval." };
  }

  const backupPath = path.join(
    path.dirname(operation.to),
    `.${path.basename(operation.to)}.skfiy-replace-${randomUUID()}`
  );
  let preservedResult: AtomicMoveFileNoReplaceResult;
  try {
    preservedResult = await fileClient.atomicMoveFileNoReplace({
      sourcePath: operation.to,
      destinationPath: backupPath,
      expectedSourceIdentity: currentDestination.identity
    });
  } catch (error) {
    return {
      ok: false,
      reason: `Finder copy replacement could not preserve its approved destination: ${readErrorMessage(error)}`
    };
  }
  if (preservedResult.state !== "moved") {
    return {
      ok: false,
      reason: `Finder copy replacement could not preserve its approved destination: ${readAtomicMoveFailureReason(preservedResult.state, backupPath)}`
    };
  }

  const copied = await copyFinderFileNoClobber(
    operation.from,
    operation.to,
    operation.expectedSourceIdentity,
    fileClient
  );
  if (!copied.ok) {
    const destination = await inspectFinderPath(operation.to);
    const restored = destination.kind === "missing"
      && await restoreFinderReplacementBackupNoClobber(
        backupPath,
        operation.to,
        expectedIdentity,
        fileClient
      );
    return {
      ok: false,
      reason: `${copied.reason}${restored ? " The original destination was restored." : " The preserved destination could not be restored automatically; review partial state."}`
    };
  }

  const finalBackup = await readFinderFileIdentity(backupPath);
  if (
    !finalBackup.ok
    || !areFinderFileObjectAndContentEquivalent(finalBackup.identity, expectedIdentity)
  ) {
    return {
      ok: false,
      reason: "Finder copy replacement completed, but its preserved destination identity changed; review partial state."
    };
  }
  try {
    await unlink(backupPath);
  } catch (error) {
    return {
      ok: false,
      reason: `Finder copy replacement completed, but its preserved destination could not be removed: ${readErrorMessage(error)} Review partial state.`
    };
  }
  return { ok: true };
}

async function moveFinderFileNoClobber(
  from: string,
  to: string,
  expectedSourceIdentity: FinderFileIdentityBinding | undefined,
  fileClient: FinderFileClient | undefined
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!fileClient) {
    return {
      ok: false,
      reason: "Finder file move is unavailable because the atomic file helper is not configured."
    };
  }
  const source = await readFinderFileIdentity(from);
  if (!source.ok) return source;
  if (
    !expectedSourceIdentity
    || !areFinderFileIdentitiesEquivalent(source.identity, expectedSourceIdentity)
  ) {
    return { ok: false, reason: "Finder source changed after approval." };
  }

  let result: AtomicMoveFileNoReplaceResult;
  try {
    result = await fileClient.atomicMoveFileNoReplace({
      sourcePath: from,
      destinationPath: to,
      expectedSourceIdentity: source.identity
    });
  } catch (error) {
    return {
      ok: false,
      reason: `Finder atomic file move failed: ${readErrorMessage(error)}`
    };
  }
  if (result.state !== "moved") {
    return { ok: false, reason: readAtomicMoveFailureReason(result.state, to) };
  }

  const finalDestination = await readFinderFileIdentity(to);
  const finalSource = await inspectFinderPath(from);
  if (
    !finalDestination.ok
    || !areFinderFileObjectAndContentEquivalent(finalDestination.identity, source.identity)
    || finalSource.kind !== "missing"
  ) {
    return {
      ok: false,
      reason: "Finder file move completed, but its destination identity changed; review partial state."
    };
  }

  return { ok: true };
}

async function replaceFinderFileWithApprovedDestination(
  operation: Extract<FinderExecutionPlanOperation, { type: "move_file" }>,
  expectedIdentity: FinderFileIdentityBinding | undefined,
  fileClient: FinderFileClient | undefined
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!fileClient) {
    return {
      ok: false,
      reason: "Finder replacement is unavailable because the atomic file helper is not configured."
    };
  }
  if (!expectedIdentity) {
    return {
      ok: false,
      reason: "Finder replacement is missing its approved destination identity."
    };
  }

  const currentSource = await readFinderFileIdentity(operation.from);
  if (
    !currentSource.ok
    || !operation.expectedSourceIdentity
    || !areFinderFileIdentitiesEquivalent(
      currentSource.identity,
      operation.expectedSourceIdentity
    )
  ) {
    return {
      ok: false,
      reason: "Finder source changed after approval."
    };
  }

  const currentDestination = await readFinderFileIdentity(operation.to);
  if (
    !currentDestination.ok
    || !areFinderFileIdentitiesEquivalent(currentDestination.identity, expectedIdentity)
  ) {
    return {
      ok: false,
      reason: "Finder replacement destination changed after approval."
    };
  }

  const backupPath = path.join(
    path.dirname(operation.to),
    `.${path.basename(operation.to)}.skfiy-replace-${randomUUID()}`
  );
  let preservedResult: AtomicMoveFileNoReplaceResult;
  try {
    preservedResult = await fileClient.atomicMoveFileNoReplace({
      sourcePath: operation.to,
      destinationPath: backupPath,
      expectedSourceIdentity: currentDestination.identity
    });
  } catch (error) {
    return {
      ok: false,
      reason: `Finder replacement could not preserve its approved destination: ${readErrorMessage(error)}`
    };
  }
  if (preservedResult.state !== "moved") {
    return {
      ok: false,
      reason: `Finder replacement could not preserve its approved destination: ${readAtomicMoveFailureReason(preservedResult.state, backupPath)}`
    };
  }

  const preservedDestination = await readFinderFileIdentity(backupPath);
  if (
    !preservedDestination.ok
    || !areFinderFileObjectAndContentEquivalent(
      preservedDestination.identity,
      expectedIdentity
    )
  ) {
    return {
      ok: false,
      reason: "Finder replacement destination changed during execution. The unknown preserved path was not restored; review partial state."
    };
  }

  const moved = await moveFinderFileNoClobber(
    operation.from,
    operation.to,
    operation.expectedSourceIdentity,
    fileClient
  );
  if (!moved.ok) {
    const destination = await inspectFinderPath(operation.to);
    const restored = destination.kind === "missing"
      && await restoreFinderReplacementBackupNoClobber(
        backupPath,
        operation.to,
        expectedIdentity,
        fileClient
      );
    return {
      ok: false,
      reason: `${moved.reason}${restored ? " The original destination was restored." : " The preserved destination could not be restored automatically; review partial state."}`
    };
  }

  const finalBackup = await readFinderFileIdentity(backupPath);
  if (
    !finalBackup.ok
    || !areFinderFileObjectAndContentEquivalent(finalBackup.identity, expectedIdentity)
  ) {
    return {
      ok: false,
      reason: "Finder replacement completed, but its preserved destination identity changed; review partial state."
    };
  }
  try {
    await unlink(backupPath);
  } catch (error) {
    return {
      ok: false,
      reason: `Finder replacement completed, but its preserved destination could not be removed: ${readErrorMessage(error)} Review partial state.`
    };
  }
  return { ok: true };
}

function areFinderFileIdentitiesEquivalent(
  left: FinderFileIdentity,
  right: FinderFileIdentityBinding
): boolean {
  return areFinderFileObjectAndContentEquivalent(left, right)
    && left.changedAtMs === right.changedAtMs;
}

function areFinderFileObjectAndContentEquivalent(
  left: FinderFileIdentity,
  right: FinderFileIdentityBinding
): boolean {
  return left.device === right.device
    && left.inode === right.inode
    && left.size === right.size
    && left.modifiedAtMs === right.modifiedAtMs;
}

export async function restoreFinderReplacementBackupNoClobber(
  backupPath: string,
  destinationPath: string,
  expectedIdentity: FinderFileIdentityBinding,
  fileClient: FinderFileClient
): Promise<boolean> {
  const backup = await readFinderFileIdentity(backupPath);
  if (
    !backup.ok
    || !areFinderFileObjectAndContentEquivalent(backup.identity, expectedIdentity)
  ) {
    return false;
  }
  let result: AtomicMoveFileNoReplaceResult;
  try {
    result = await fileClient.atomicMoveFileNoReplace({
      sourcePath: backupPath,
      destinationPath,
      expectedSourceIdentity: backup.identity
    });
  } catch {
    return false;
  }
  if (result.state !== "moved") return false;
  const restored = await readFinderFileIdentity(destinationPath);
  if (
    !restored.ok
    || !areFinderFileObjectAndContentEquivalent(restored.identity, expectedIdentity)
  ) {
    return false;
  }
  const currentBackup = await inspectFinderPath(backupPath);
  return currentBackup.kind === "missing";
}

function readAtomicMoveFailureReason(
  state: AtomicMoveFileNoReplaceResult["state"],
  destinationPath: string
): string {
  switch (state) {
    case "destination-exists":
      return `Destination already exists: ${destinationPath}`;
    case "source-missing":
      return "Finder source disappeared during the approved move.";
    case "source-changed":
      return "Finder source changed after approval.";
    case "cross-device":
      return "Finder file move crosses filesystem boundaries and cannot be completed atomically.";
    case "permission-denied":
      return "Finder file move was denied by filesystem permissions.";
    case "rollback-incomplete":
      return "Finder atomic file move could not establish a single final location; review partial state.";
    case "filesystem-error":
      return "Finder atomic file move failed because the filesystem is unavailable.";
    case "moved":
      return "Finder atomic file move returned an inconsistent result."
  }
}

function readAtomicCopyFailureReason(
  state: AtomicCopyFileNoReplaceResult["state"],
  destinationPath: string
): string {
  switch (state) {
    case "destination-exists":
      return `Destination already exists: ${destinationPath}`;
    case "source-missing":
      return "Finder source disappeared during the approved copy.";
    case "source-changed":
      return "Finder source changed after approval.";
    case "permission-denied":
      return "Finder file copy was denied by filesystem permissions.";
    case "cleanup-incomplete":
      return "Finder atomic file copy could not clean up its owned partial file; review partial state.";
    case "filesystem-error":
      return "Finder atomic file copy failed because the filesystem is unavailable.";
    case "copied":
      return "Finder atomic file copy returned an inconsistent result.";
  }
}

function isMissingPathError(error: unknown): boolean {
  return readErrorCode(error) === "ENOENT";
}

function readErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  return typeof error.code === "string" ? error.code : undefined;
}

function readFinderFailureCode(error: unknown): FinderExecutionFailureCode {
  const code = readErrorCode(error);
  if (code === "EACCES" || code === "EPERM") return "permission_denied";
  if (code === "ENOENT") return "source_missing";
  if (code === "EEXIST") return "collision";
  return "unexpected";
}

function readFinderMoveFailureCode(reason: string): FinderExecutionFailureCode {
  const normalized = reason.toLowerCase();
  if (normalized.includes("review partial state") || normalized.includes("could not be removed")) {
    return "cleanup_incomplete";
  }
  if (normalized.includes("already exists") || normalized.includes("collision")) return "collision";
  if (normalized.includes("permission") || normalized.includes("accessibility")) {
    return "permission_denied";
  }
  if (normalized.includes("changed after approval") || normalized.includes("target changed")) {
    return "target_changed";
  }
  if (normalized.includes("does not exist") || normalized.includes("source")) return "source_missing";
  return "verification_failed";
}
