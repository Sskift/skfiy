import { constants as fsConstants } from "node:fs";
import path from "node:path";

import type {
  FinderAutomationStatus,
  FinderSelectionResult
} from "./computer-use/types.js";
import {
  createFinderOrganizationPlan,
  type FinderOrganizationOperation,
  type FinderEntry
} from "./computer-use/finder-organizer.js";
import {
  FINDER_EXECUTION_REPORT_MAX_OPERATIONS,
  isFinderExecutionReportRelativePath
} from "../shared/finder-execution-report.js";
import {
  areFinderPlanPreviewsEquivalent,
  createFinderExecutionPlanBinding,
  createFinderPlanPreviewFromExecutionPlan,
  findFinderItemDragDropMove,
  parseFinderOrganizationIntent,
  resolveSemanticFinderFolder,
  resolveSelectedFinderFile,
  resolveSelectedFinderItems,
  type FinderCollisionPolicy,
  type FinderExecutionPlanBinding,
  type FinderExecutionPlanOperation,
  type FinderOrganizationTarget,
  type FinderPlanPreview
} from "./orchestrator/finder-task.js";

const MAX_BLOCKER_TEXT_LENGTH = 320;

export type FinderExecutionReadinessBlockerCode =
  | "finder_automation_blocked"
  | "finder_automation_unproven"
  | "finder_command_unsupported"
  | "finder_destination_collision"
  | "finder_destination_unavailable"
  | "finder_destination_unwritable"
  | "finder_drag_fixture_missing"
  | "finder_not_running"
  | "finder_plan_noop"
  | "finder_plan_too_large"
  | "finder_plan_unavailable"
  | "finder_root_not_directory"
  | "finder_root_unavailable"
  | "finder_root_unreadable"
  | "finder_root_unwritable"
  | "finder_selection_unavailable"
  | "finder_target_unresolved";

export interface FinderExecutionReadinessBlocker {
  code: FinderExecutionReadinessBlockerCode;
  reason: string;
  nextAction: string;
}

export interface FinderExecutionReadinessPathStatus {
  isDirectory(): boolean;
  isFile?(): boolean;
  isSymbolicLink?(): boolean;
  dev?: number;
  ino?: number;
  size?: number;
  mtimeMs?: number;
  ctimeMs?: number;
}

export interface FinderExecutionReadinessDirectoryEntry {
  name: string;
  isDirectory(): boolean;
}

export interface FinderExecutionReadinessIo {
  statPath(candidatePath: string): Promise<FinderExecutionReadinessPathStatus>;
  readDirectoryEntries(rootPath: string): Promise<readonly FinderExecutionReadinessDirectoryEntry[]>;
  checkAccess(candidatePath: string, mode: number): Promise<void>;
}

export interface PrepareFinderExecutionReadinessInput {
  command: string;
  automationStatus: FinderAutomationStatus;
  io: FinderExecutionReadinessIo;
  getFinderSelection?: () => Promise<FinderSelectionResult>;
  collisionPolicy?: FinderCollisionPolicy;
}

export interface ReadyFinderExecutionPreparation {
  kind: "ready";
  targetKind: FinderOrganizationTarget["kind"];
  resolvedRoot: string;
  preview: FinderPlanPreview;
  executionPlan: FinderExecutionPlanBinding;
}

export type FinderExecutionReadinessResult =
  | ReadyFinderExecutionPreparation
  | {
      kind: "blocked";
      blocker: FinderExecutionReadinessBlocker;
    };

export async function prepareFinderExecutionReadiness({
  automationStatus,
  collisionPolicy = "cancel",
  command,
  getFinderSelection,
  io
}: PrepareFinderExecutionReadinessInput): Promise<FinderExecutionReadinessResult> {
  const parsed = parseFinderOrganizationIntent(command);
  if (!parsed.ok) {
    return blocked(
      "finder_command_unsupported",
      "This Finder command is not a supported bounded organization target.",
      "Revise the plan to use an absolute, current Finder folder, selected Finder folder, or supported drag target."
    );
  }

  if (!automationStatus.finderRunning) {
    return blocked(
      "finder_not_running",
      "Finder is not running, so the route cannot be inspected without launching it.",
      "Open Finder yourself, then retry the read-only preparation."
    );
  }

  if (automationStatus.state !== "granted") {
    return automationStatus.state === "denied"
      ? blocked(
        "finder_automation_blocked",
        "Finder Automation is blocked, so this route cannot be prepared safely.",
        "Open readiness details, allow skfiy to control Finder, then retry."
      )
      : blocked(
        "finder_automation_unproven",
        "Finder Automation readiness was not granted by the no-prompt status probe.",
        "Open readiness details and run the read-only Finder Automation test before retrying."
      );
  }

  const root = await resolveFinderExecutionRoot(parsed.target, getFinderSelection);
  if (root.kind === "blocked") {
    return root;
  }

  const rootStatus = await readRootStatus(root.resolvedRoot, io);
  if (rootStatus.kind === "blocked") {
    return rootStatus;
  }

  const access = await inspectRootAccess(root.resolvedRoot, io);
  if (access.kind === "blocked") {
    return access;
  }

  let entries: FinderEntry[];
  let preview: FinderPlanPreview;
  let executionPlan: FinderExecutionPlanBinding;
  try {
    if (root.operations) {
      entries = [];
    } else if (root.selectedEntries) {
      entries = root.selectedEntries.map((entry) => ({ ...entry }));
    } else {
      let directoryEntries: readonly FinderExecutionReadinessDirectoryEntry[];
      try {
        directoryEntries = await io.readDirectoryEntries(root.resolvedRoot);
      } catch {
        return blocked(
          "finder_root_unreadable",
          "The Finder target folder cannot be read safely.",
          "Choose a readable folder and retry."
        );
      }
      entries = [...directoryEntries]
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((entry) => ({
          name: entry.name,
          kind: entry.isDirectory() ? "directory" : "file"
        }));
    }
    const plan = root.operations
      ? {
          risk: "medium" as const,
          requiresApproval: true,
          operations: root.operations
        }
      : createFinderOrganizationPlan({ rootPath: root.resolvedRoot, entries });
    if (plan.operations.length > FINDER_EXECUTION_REPORT_MAX_OPERATIONS) {
      return blocked(
        "finder_plan_too_large",
        "The Finder plan exceeds the bounded operation and result-report limit.",
        "Select a smaller folder or split the organization into multiple approved plans."
      );
    }
    if (!plan.operations.every((operation) => (
      isFinderOrganizationOperationReportable(root.resolvedRoot, operation)
    ))) {
      return blocked(
        "finder_plan_unavailable",
        "The Finder plan contains a file name that cannot be represented safely in a bounded result report.",
        "Rename the unsupported item, then prepare the Finder plan again."
      );
    }
    const baseExecutionPlan = createFinderExecutionPlanBinding(
      root.resolvedRoot,
      parsed.target.kind,
      plan.operations
    );
    const resolvedExecutionPlan = await resolveFinderExecutionPlanCollisions(
      baseExecutionPlan,
      collisionPolicy,
      io
    );
    if (resolvedExecutionPlan.kind === "blocked") {
      return resolvedExecutionPlan;
    }
    executionPlan = resolvedExecutionPlan.executionPlan;
    preview = createFinderPlanPreviewFromExecutionPlan(executionPlan);

    if (preview.operationCount === 0) {
      return blocked(
        "finder_plan_noop",
        "The Finder target has no supported file operations to approve.",
        "Choose a folder containing supported files or revise the plan."
      );
    }

    if (
      parsed.target.kind === "item_drag_drop"
      && !findFinderItemDragDropMove(root.resolvedRoot, plan.operations)
    ) {
      return blocked(
        "finder_drag_fixture_missing",
        "The bounded Finder drag target does not contain the required photo.png to Images fixture move.",
        "Prepare the supported drag fixture or revise the plan."
      );
    }
  } catch {
    return blocked(
      "finder_plan_unavailable",
      "A bounded Finder plan could not be prepared from the target folder.",
      "Review the folder contents and revise the plan."
    );
  }

  return {
    kind: "ready",
    targetKind: parsed.target.kind,
    resolvedRoot: root.resolvedRoot,
    preview,
    executionPlan
  };
}

function isFinderOrganizationOperationReportable(
  rootPath: string,
  operation: FinderOrganizationOperation
): boolean {
  const candidates = operation.type === "create_folder"
    ? [operation.path]
    : [operation.from, operation.to];
  return candidates.every((candidate) => {
    const relative = path.relative(path.resolve(rootPath), path.resolve(candidate));
    return isFinderExecutionReportRelativePath(relative.split(path.sep).join("/"));
  });
}

export function areFinderExecutionPreparationsEquivalent(
  left: ReadyFinderExecutionPreparation,
  right: ReadyFinderExecutionPreparation
): boolean {
  return left.targetKind === right.targetKind
    && path.resolve(left.resolvedRoot) === path.resolve(right.resolvedRoot)
    && areFinderPlanPreviewsEquivalent(left.preview, right.preview)
    && areFinderExecutionPlanBindingsEquivalent(left.executionPlan, right.executionPlan);
}

async function resolveFinderExecutionRoot(
  target: FinderOrganizationTarget,
  getFinderSelection: PrepareFinderExecutionReadinessInput["getFinderSelection"]
): Promise<
  | {
      kind: "ready";
      resolvedRoot: string;
      selectedEntries?: FinderEntry[];
      operations?: FinderOrganizationOperation[];
    }
  | Extract<FinderExecutionReadinessResult, { kind: "blocked" }>
> {
  if (
    target.kind !== "current_finder_folder"
    && target.kind !== "selected_finder_folder"
    && target.kind !== "selected_finder_items"
    && target.kind !== "rename_selected_finder_file"
    && target.kind !== "copy_selected_finder_file"
  ) {
    return { kind: "ready", resolvedRoot: target.rootPath };
  }

  if (!getFinderSelection) {
    return blocked(
      "finder_selection_unavailable",
      "Read-only Finder selection inspection is unavailable.",
      "Open readiness details and retry after Finder selection inspection is available."
    );
  }

  let selection: FinderSelectionResult;
  try {
    selection = await getFinderSelection();
  } catch {
    return blocked(
      "finder_selection_unavailable",
      "Read-only Finder selection inspection did not complete.",
      "Check Finder Automation readiness, then retry without changing the target."
    );
  }

  if (target.kind === "selected_finder_items") {
    const resolved = resolveSelectedFinderItems(selection);
    return resolved.ok
      ? {
          kind: "ready",
          resolvedRoot: resolved.rootPath,
          selectedEntries: resolved.entries
        }
      : blocked(
        "finder_target_unresolved",
        "The Finder route needs one or more directly selected files in the current folder.",
        "Select only the files to organize, then retry the read-only preparation."
      );
  }

  if (
    target.kind === "rename_selected_finder_file"
    || target.kind === "copy_selected_finder_file"
  ) {
    const resolved = resolveSelectedFinderFile(selection);
    if (!resolved.ok || resolved.entry.name === target.newName) {
      return blocked(
        "finder_target_unresolved",
        resolved.ok
          ? "The Finder selected file already has the requested name."
          : "The Finder route needs exactly one directly selected file.",
        "Select one file and choose a different safe name, then retry."
      );
    }
    return {
      kind: "ready",
      resolvedRoot: resolved.rootPath,
      operations: [{
        type: target.kind === "rename_selected_finder_file" ? "move_file" : "copy_file",
        from: resolved.path,
        to: path.join(resolved.rootPath, target.newName)
      }]
    };
  }

  const resolved = resolveSemanticFinderFolder(target.kind, selection);
  if (!resolved.ok) {
    return target.kind === "selected_finder_folder"
      ? blocked(
        "finder_target_unresolved",
        "The Finder route needs exactly one selected folder before it can be prepared.",
        "Select exactly one Finder folder, then retry."
      )
      : blocked(
        "finder_target_unresolved",
        "The current Finder folder could not be resolved by read-only inspection.",
        "Open one Finder folder or select exactly one folder, then retry."
      );
  }

  return { kind: "ready", resolvedRoot: resolved.rootPath };
}

async function readRootStatus(
  rootPath: string,
  io: FinderExecutionReadinessIo
): Promise<
  | { kind: "ready" }
  | Extract<FinderExecutionReadinessResult, { kind: "blocked" }>
> {
  let status: FinderExecutionReadinessPathStatus;
  try {
    status = await io.statPath(rootPath);
  } catch {
    return blocked(
      "finder_root_unavailable",
      "The Finder target folder is unavailable.",
      "Choose an existing local folder and retry."
    );
  }

  return status.isDirectory()
    ? { kind: "ready" }
    : blocked(
      "finder_root_not_directory",
      "The Finder target is not a directory.",
      "Choose a folder target and retry."
    );
}

async function inspectRootAccess(
  rootPath: string,
  io: FinderExecutionReadinessIo
): Promise<
  | { kind: "ready" }
  | Extract<FinderExecutionReadinessResult, { kind: "blocked" }>
> {
  try {
    await io.checkAccess(rootPath, fsConstants.R_OK | fsConstants.X_OK);
  } catch {
    return blocked(
      "finder_root_unreadable",
      "The Finder target folder is not readable.",
      "Choose a readable folder and retry."
    );
  }

  try {
    await io.checkAccess(rootPath, fsConstants.W_OK | fsConstants.X_OK);
  } catch {
    return blocked(
      "finder_root_unwritable",
      "The Finder target folder is not writable.",
      "Choose a writable folder and retry."
    );
  }

  return { kind: "ready" };
}

async function resolveFinderExecutionPlanCollisions(
  base: FinderExecutionPlanBinding,
  collisionPolicy: FinderCollisionPolicy,
  io: FinderExecutionReadinessIo
): Promise<
  | { kind: "ready"; executionPlan: FinderExecutionPlanBinding }
  | Extract<FinderExecutionReadinessResult, { kind: "blocked" }>
> {
  const operations: FinderExecutionPlanOperation[] = [];

  for (const operation of base.operations) {
    if (operation.type === "create_folder") {
      const folderStatus = await inspectOptionalPath(operation.path, io);
      if (folderStatus.kind === "blocked") return folderStatus;
      if (folderStatus.kind === "missing") {
        operations.push({ ...operation });
        continue;
      }
      if (!folderStatus.status.isDirectory()) return collisionBlocker();
      try {
        await io.checkAccess(operation.path, fsConstants.W_OK | fsConstants.X_OK);
      } catch {
        return blocked(
          "finder_destination_unwritable",
          "An existing Finder destination folder is not writable.",
          "Choose another target or revise the plan before approval."
        );
      }
      continue;
    }

    const destinationStatus = await inspectOptionalPath(operation.requestedTo, io);
    const sourceStatus = await inspectOptionalPath(operation.from, io);
    if (sourceStatus.kind === "blocked") return sourceStatus;
    if (sourceStatus.kind === "missing") {
      return blocked(
        "finder_plan_unavailable",
        "A Finder source disappeared while the exact plan was being prepared.",
        "Refresh the Finder target and prepare a new plan before approval."
      );
    }
    const expectedSourceIdentity = readDirectFileIdentity(sourceStatus.status);
    if (!expectedSourceIdentity) {
      return blocked(
        "finder_plan_unavailable",
        "A Finder source is no longer a direct regular file.",
        "Refresh the Finder target and prepare a new plan before approval."
      );
    }
    if (destinationStatus.kind === "blocked") return destinationStatus;
    if (destinationStatus.kind === "missing") {
      operations.push({
        ...operation,
        expectedSourceIdentity,
        to: operation.requestedTo,
        resolution: operation.type === "copy_file" ? "copy" : "move",
        replaceEligible: false
      });
      continue;
    }

    if (base.targetKind === "item_drag_drop") {
      return blocked(
        "finder_destination_collision",
        "Finder item drag/drop cannot safely execute a destination collision.",
        "Choose cancel, clear the destination, or use the bounded Finder organization workflow."
      );
    }

    const replaceIdentity = readDirectFileIdentity(destinationStatus.status);
    const replaceEligible = replaceIdentity !== undefined;
    if (collisionPolicy === "cancel") {
      operations.push({
        ...operation,
        expectedSourceIdentity,
        resolution: "unresolved",
        replaceEligible
      });
      continue;
    }
    if (collisionPolicy === "skip") {
      operations.push({
        ...operation,
        expectedSourceIdentity,
        resolution: "skip",
        replaceEligible
      });
      continue;
    }
    if (collisionPolicy === "replace") {
      if (!replaceIdentity) {
        return blocked(
          "finder_destination_collision",
          "A Finder collision is not a direct regular file and cannot be replaced safely.",
          "Choose skip, rename, or cancel for this collision."
        );
      }
      operations.push({
        ...operation,
        expectedSourceIdentity,
        resolution: "replace",
        replaceEligible: true,
        expectedDestinationIdentity: replaceIdentity
      });
      continue;
    }

    const renamedDestination = await findAvailableFinderRenameDestination(
      operation.requestedTo,
      io
    );
    if (renamedDestination.kind === "blocked") return renamedDestination;
    operations.push({
      ...operation,
      expectedSourceIdentity,
      to: renamedDestination.path,
      resolution: "rename",
      replaceEligible
    });
  }

  return {
    kind: "ready",
    executionPlan: {
      ...base,
      collisionPolicy,
      operations
    }
  };
}

async function findAvailableFinderRenameDestination(
  requestedTo: string,
  io: FinderExecutionReadinessIo
): Promise<
  | { kind: "ready"; path: string }
  | Extract<FinderExecutionReadinessResult, { kind: "blocked" }>
> {
  const extension = path.extname(requestedTo);
  const stem = path.basename(requestedTo, extension);
  const parent = path.dirname(requestedTo);
  for (let suffix = 1; suffix <= 2_000; suffix += 1) {
    const candidate = path.join(parent, `${stem} (${suffix})${extension}`);
    const status = await inspectOptionalPath(candidate, io);
    if (status.kind === "blocked") return status;
    if (status.kind === "missing") return { kind: "ready", path: candidate };
  }
  return blocked(
    "finder_destination_collision",
    "Finder could not reserve a bounded collision-free rename target.",
    "Choose skip or cancel, or clear existing rename candidates before retrying."
  );
}

function readDirectFileIdentity(
  status: FinderExecutionReadinessPathStatus
): {
  device: number;
  inode: number;
  size: number;
  modifiedAtMs: number;
  changedAtMs: number;
} | undefined {
  return status.isFile?.() === true
    && status.isSymbolicLink?.() === false
    && Number.isSafeInteger(status.dev)
    && Number.isSafeInteger(status.ino)
    && Number.isSafeInteger(status.size)
    && status.size! >= 0
    && Number.isFinite(status.mtimeMs)
    && Number.isFinite(status.ctimeMs)
    ? {
        device: status.dev!,
        inode: status.ino!,
        size: status.size!,
        modifiedAtMs: status.mtimeMs!,
        changedAtMs: status.ctimeMs!
      }
    : undefined;
}

export function areFinderExecutionPlanBindingsEquivalent(
  left: FinderExecutionPlanBinding,
  right: FinderExecutionPlanBinding
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function areFinderExecutionPlanIntentsEquivalent(
  left: FinderExecutionPlanBinding,
  right: FinderExecutionPlanBinding
): boolean {
  if (
    left.schemaVersion !== right.schemaVersion
    || left.targetKind !== right.targetKind
    || path.resolve(left.rootPath) !== path.resolve(right.rootPath)
    || left.operations.length !== right.operations.length
  ) {
    return false;
  }
  return left.operations.every((operation, index) => {
    const candidate = right.operations[index];
    if (
      !candidate
      || operation.operationId !== candidate.operationId
      || operation.type !== candidate.type
    ) {
      return false;
    }
    if (operation.type === "create_folder" && candidate.type === "create_folder") {
      return path.resolve(operation.path) === path.resolve(candidate.path);
    }
    if (
      (operation.type !== "move_file" && operation.type !== "copy_file")
      || operation.type !== candidate.type
    ) return false;
    return path.resolve(operation.from) === path.resolve(candidate.from)
      && path.resolve(operation.requestedTo) === path.resolve(candidate.requestedTo)
      && (
        operation.resolution !== (operation.type === "copy_file" ? "copy" : "move")
      ) === (
        candidate.resolution !== (candidate.type === "copy_file" ? "copy" : "move")
      )
      && JSON.stringify(operation.expectedSourceIdentity)
        === JSON.stringify(candidate.expectedSourceIdentity);
  });
}

async function inspectOptionalPath(
  candidatePath: string,
  io: FinderExecutionReadinessIo
): Promise<
  | { kind: "missing" }
  | { kind: "present"; status: FinderExecutionReadinessPathStatus }
  | Extract<FinderExecutionReadinessResult, { kind: "blocked" }>
> {
  try {
    return { kind: "present", status: await io.statPath(candidatePath) };
  } catch (error) {
    if (isMissingPathError(error)) {
      return { kind: "missing" };
    }
    return blocked(
      "finder_destination_unavailable",
      "A Finder destination cannot be inspected safely.",
      "Review destination access and revise the plan before approval."
    );
  }
}

function collisionBlocker(): Extract<FinderExecutionReadinessResult, { kind: "blocked" }> {
  return blocked(
    "finder_destination_collision",
    "The Finder plan has an existing destination collision.",
    "Resolve the collision or revise the plan before approval."
  );
}

function isMissingPathError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === "ENOENT";
}

function blocked(
  code: FinderExecutionReadinessBlockerCode,
  reason: string,
  nextAction: string
): Extract<FinderExecutionReadinessResult, { kind: "blocked" }> {
  return {
    kind: "blocked",
    blocker: {
      code,
      reason: boundedBlockerText(reason),
      nextAction: boundedBlockerText(nextAction)
    }
  };
}

function boundedBlockerText(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, MAX_BLOCKER_TEXT_LENGTH);
}
