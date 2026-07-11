import { constants as fsConstants } from "node:fs";
import path from "node:path";

import type {
  FinderAutomationStatus,
  FinderSelectionResult
} from "./computer-use/types.js";
import {
  createFinderOrganizationPlan,
  type FinderEntry
} from "./computer-use/finder-organizer.js";
import {
  areFinderPlanPreviewsEquivalent,
  createFinderPlanPreview,
  findFinderItemDragDropMove,
  parseFinderOrganizationIntent,
  resolveSemanticFinderFolder,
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
}

export interface ReadyFinderExecutionPreparation {
  kind: "ready";
  targetKind: FinderOrganizationTarget["kind"];
  resolvedRoot: string;
  preview: FinderPlanPreview;
}

export type FinderExecutionReadinessResult =
  | ReadyFinderExecutionPreparation
  | {
      kind: "blocked";
      blocker: FinderExecutionReadinessBlocker;
    };

export async function prepareFinderExecutionReadiness({
  automationStatus,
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

  let entries: FinderEntry[];
  let preview: FinderPlanPreview;
  try {
    entries = [...directoryEntries]
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((entry) => ({
        name: entry.name,
        kind: entry.isDirectory() ? "directory" : "file"
      }));
    const plan = createFinderOrganizationPlan({
      rootPath: root.resolvedRoot,
      entries
    });
    preview = createFinderPlanPreview(root.resolvedRoot, plan.operations);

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

  const destinationReadiness = await inspectPlanDestinations(preview, io);
  if (destinationReadiness.kind === "blocked") {
    return destinationReadiness;
  }

  return {
    kind: "ready",
    targetKind: parsed.target.kind,
    resolvedRoot: root.resolvedRoot,
    preview
  };
}

export function areFinderExecutionPreparationsEquivalent(
  left: ReadyFinderExecutionPreparation,
  right: ReadyFinderExecutionPreparation
): boolean {
  return left.targetKind === right.targetKind
    && path.resolve(left.resolvedRoot) === path.resolve(right.resolvedRoot)
    && areFinderPlanPreviewsEquivalent(left.preview, right.preview);
}

async function resolveFinderExecutionRoot(
  target: FinderOrganizationTarget,
  getFinderSelection: PrepareFinderExecutionReadinessInput["getFinderSelection"]
): Promise<
  | { kind: "ready"; resolvedRoot: string }
  | Extract<FinderExecutionReadinessResult, { kind: "blocked" }>
> {
  if (target.kind !== "current_finder_folder" && target.kind !== "selected_finder_folder") {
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

async function inspectPlanDestinations(
  preview: FinderPlanPreview,
  io: FinderExecutionReadinessIo
): Promise<
  | { kind: "ready" }
  | Extract<FinderExecutionReadinessResult, { kind: "blocked" }>
> {
  for (const folderPath of preview.createFolders) {
    const folderStatus = await inspectOptionalPath(folderPath, io);
    if (folderStatus.kind === "blocked") {
      return folderStatus;
    }
    if (folderStatus.kind === "present") {
      if (!folderStatus.status.isDirectory()) {
        return collisionBlocker();
      }
      try {
        await io.checkAccess(folderPath, fsConstants.W_OK | fsConstants.X_OK);
      } catch {
        return blocked(
          "finder_destination_unwritable",
          "An existing Finder destination folder is not writable.",
          "Choose another target or revise the plan before approval."
        );
      }
    }
  }

  for (const move of preview.moveFiles) {
    const destinationStatus = await inspectOptionalPath(move.to, io);
    if (destinationStatus.kind === "blocked") {
      return destinationStatus;
    }
    if (destinationStatus.kind === "present") {
      return collisionBlocker();
    }
  }

  return { kind: "ready" };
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
