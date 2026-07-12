import { link, lstat, mkdir, readdir, rmdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import {
  createFinderOrganizationPlan,
  type FinderOrganizationOperation
} from "../computer-use/finder-organizer.js";
import { createDesktopSessionDiagnostics } from "../desktop-session-diagnostics.js";
import type {
  DesktopActionResult,
  DesktopExecutableAction,
  DesktopAppState,
  DesktopSessionStatus,
  FinderItemLayoutItem,
  FinderItemLayoutResult,
  FinderSelectionResult
} from "../computer-use/types.js";
import type { RiskDecision } from "../../shared/types.js";

const FINDER_APP_NAME = "Finder";
const FINDER_BUNDLE_ID = "com.apple.finder";
const FINDER_ORGANIZE_PREFIX = "整理 Finder 测试文件夹 ";
const FINDER_ORGANIZE_CURRENT_FOLDER = "整理 Finder 当前文件夹";
const FINDER_ORGANIZE_SELECTED_FOLDER = "整理 Finder 选中文件夹";
const FINDER_DRAG_PROBE_PREFIX = "探测 Finder 拖拽测试文件夹 ";
const FINDER_ITEM_DRAG_DROP_PREFIX = "拖放 Finder 测试文件夹 ";
const FINDER_CURRENT_FOLDER_COMMAND = "Finder current folder";
const FINDER_SELECTED_FOLDER_COMMAND = "Finder selected folder";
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
  | { kind: "drag_probe"; rootPath: string }
  | { kind: "item_drag_drop"; rootPath: string };

type FinderObservationOutcome =
  | { ok: true; appState?: DesktopAppState; selection?: FinderSelectionResult }
  | { ok: false };

type FinderStepOutcome = { ok: true } | { ok: false };

interface FinderFileIdentity {
  device: number;
  inode: number;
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
      actionType: "create_folder" | "move_file" | "drag" | "item_drag_drop";
      status: "passed";
      message: string;
    }
  | {
      type: "verification_failed";
      stage: "input" | "file_operation" | "desktop_session" | "activate" | "observe" | "selection" | "layout" | "drag" | "after";
      reason: string;
    }
  | {
      type: "completed";
      command: string;
      summary: string;
    };

export interface FinderTaskOptions {
  approved?: boolean;
  planApproved?: boolean;
  approvedPlanPreview?: FinderPlanPreview;
  desktopClient?: FinderDesktopClient;
  createScreenshotPath?: (stage: "before") => string;
  signal?: AbortSignal;
}

export interface FinderPlanPreview {
  rootPath: string;
  operationCount: number;
  destructiveOperationCount: number;
  createFolders: string[];
  moveFiles: Array<{ from: string; to: string }>;
}

export interface FinderDesktopClient {
  executeAction(action: DesktopExecutableAction): Promise<DesktopActionResult>;
  getDesktopSessionStatus?(): Promise<DesktopSessionStatus>;
  getFinderSelection?(): Promise<FinderSelectionResult>;
  getFinderItemLayout?(folderPath: string, itemNames: readonly string[]): Promise<FinderItemLayoutResult>;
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

  let observation: FinderObservationOutcome | undefined;

  if (parsed.target.kind === "current_finder_folder" || parsed.target.kind === "selected_finder_folder") {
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

  const entries = (await readdir(rootPath, { withFileTypes: true }))
    .sort((left, right) => left.name.localeCompare(right.name));
  if (options.signal?.aborted) return;
  const plan = createFinderOrganizationPlan({
    rootPath,
    entries: entries.map((entry) => ({
      name: entry.name,
      kind: entry.isDirectory() ? "directory" : "file"
    }))
  });

  const preview = createFinderPlanPreview(rootPath, plan.operations);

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
      reason: "Finder approved plan no longer matches the current Finder target."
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

  if (
    parsed.target.kind === "absolute_path"
    || parsed.target.kind === "drag_probe"
    || parsed.target.kind === "item_drag_drop"
  ) {
    yield {
      type: "locating_app",
      appName: FINDER_APP_NAME
    };

    observation = yield* observeFinder(options);
    if (!observation.ok) {
      return;
    }
    if (options.signal?.aborted) return;
  }

  if (parsed.target.kind === "drag_probe") {
    const dragProbe = yield* performFinderDragProbe(rootPath, options, observation);
    if (!dragProbe.ok) return;
  }

  const handledFolders = new Set<string>();
  const draggedMoveSources = new Set<string>();
  if (parsed.target.kind === "item_drag_drop") {
    const itemDragDrop = yield* performFinderItemDragDrop(rootPath, plan.operations, options, observation);
    if (!itemDragDrop.ok) {
      return;
    }
    for (const folderPath of itemDragDrop.handledFolderPaths) {
      handledFolders.add(path.resolve(folderPath));
    }
    draggedMoveSources.add(path.resolve(itemDragDrop.skippedMoveFrom));
  }

  for (const operation of plan.operations) {
    if (options.signal?.aborted) return;
    if (operation.type === "create_folder") {
      if (handledFolders.has(path.resolve(operation.path))) {
        continue;
      }

      try {
        await mkdir(operation.path);
      } catch (error) {
        yield {
          type: "verification_failed",
          stage: "file_operation",
          reason: `Could not create approved Finder folder: ${readErrorMessage(error)}`
        };
        return;
      }
      yield {
        type: "action_verified",
        actionType: "create_folder",
        status: "passed",
        message: `Created folder: ${operation.path}`
      };
      continue;
    }

    if (draggedMoveSources.has(path.resolve(operation.from))) {
      continue;
    }

    const moved = await moveFinderFileNoClobber(operation.from, operation.to);
    if (!moved.ok) {
      yield {
        type: "verification_failed",
        stage: "file_operation",
        reason: moved.reason
      };
      return;
    }

    yield {
      type: "action_verified",
      actionType: "move_file",
      status: "passed",
      message: `Moved file: ${operation.from} -> ${operation.to}`
    };
  }

  yield {
    type: "completed",
    command: rootPath,
    summary: "Finder test folder organized."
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
  return target.kind === "current_finder_folder" || target.kind === "selected_finder_folder";
}

function readFinderPlanConfirmationReason(target: FinderOrganizationTarget): string {
  if (target.kind === "selected_finder_folder") {
    return "Finder selected-folder organization needs confirmation after plan preview.";
  }

  return "Finder current-folder organization needs confirmation after plan preview.";
}

export function createFinderPlanPreview(
  rootPath: string,
  operations: FinderOrganizationOperation[]
): FinderPlanPreview {
  return {
    rootPath,
    operationCount: operations.length,
    destructiveOperationCount: operations.filter((operation) =>
      !["create_folder", "move_file"].includes(operation.type)
    ).length,
    createFolders: operations
      .filter((operation): operation is Extract<FinderOrganizationOperation, { type: "create_folder" }> =>
        operation.type === "create_folder"
      )
      .map((operation) => operation.path),
    moveFiles: operations
      .filter((operation): operation is Extract<FinderOrganizationOperation, { type: "move_file" }> =>
        operation.type === "move_file"
      )
      .map((operation) => ({
        from: operation.from,
        to: operation.to
      }))
  };
}

export function areFinderPlanPreviewsEquivalent(left: FinderPlanPreview, right: FinderPlanPreview): boolean {
  return path.resolve(left.rootPath) === path.resolve(right.rootPath)
    && left.operationCount === right.operationCount
    && left.destructiveOperationCount === right.destructiveOperationCount
    && haveSamePathSet(left.createFolders, right.createFolders)
    && haveSameMoveSet(left.moveFiles, right.moveFiles);
}

function haveSamePathSet(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }

  const rightPaths = new Set(right.map((entry) => path.resolve(entry)));
  return left.every((entry) => rightPaths.has(path.resolve(entry)));
}

function haveSameMoveSet(
  left: ReadonlyArray<{ from: string; to: string }>,
  right: ReadonlyArray<{ from: string; to: string }>
): boolean {
  if (left.length !== right.length) {
    return false;
  }

  const rightMoves = new Set(right.map((move) => `${path.resolve(move.from)}\0${path.resolve(move.to)}`));
  return left.every((move) => rightMoves.has(`${path.resolve(move.from)}\0${path.resolve(move.to)}`));
}

async function* observeFinder(
  options: FinderTaskOptions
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
      reason: desktopSessionFailure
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
      reason: activationResult.reason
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
      reason: observationResult.reason
    };
    return { ok: false };
  }

  if (!isDesktopAppState(observationResult.result)) {
    yield {
      type: "verification_failed",
      stage: "observe",
      reason: "Finder observation did not return app state."
    };
    return { ok: false };
  }

  yield {
    type: "screenshot_before",
    path: observationResult.result.screenshotPath,
    observation: observationResult.result
  };

  const selection = yield* observeFinderSelection(options.desktopClient);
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
  observation: FinderObservationOutcome | undefined
): AsyncGenerator<FinderTaskEvent, FinderStepOutcome, unknown> {
  if (!options.desktopClient) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: "Finder drag probe requires a desktop client."
    };
    return { ok: false };
  }

  if (!observation?.ok || !observation.appState) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: "Finder drag probe needs a passed Finder observation."
    };
    return { ok: false };
  }

  if (options.signal?.aborted) return { ok: false };

  const focus = await verifyFinderDragFocus(options.desktopClient, rootPath);
  if (!focus.ok) {
    yield { type: "verification_failed", stage: "selection", reason: focus.reason };
    return { ok: false };
  }

  const dragAction = createFinderDragProbeAction(observation.appState);
  if (!dragAction.ok) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: dragAction.reason
    };
    return { ok: false };
  }

  if (options.signal?.aborted) return { ok: false };

  const dragResult = await executeFinderAction(options.desktopClient, dragAction.action);
  if (!dragResult.ok) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: dragResult.reason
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
  observation: FinderObservationOutcome | undefined
): AsyncGenerator<
  FinderTaskEvent,
  { ok: true; skippedMoveFrom: string; handledFolderPaths: string[] } | { ok: false }
> {
  const move = findFinderItemDragDropMove(rootPath, operations);
  const ownedFolders: string[] = [];

  if (!move) {
    yield {
      type: "verification_failed",
      stage: "input",
      reason: "Finder item drag/drop requires a photo.png -> Images/photo.png fixture move."
    };
    return { ok: false };
  }

  if (!options.desktopClient) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: "Finder item drag/drop requires a desktop client."
    };
    return { ok: false };
  }

  if (!observation?.ok || !observation.appState) {
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: "Finder item drag/drop needs a passed Finder observation."
    };
    return { ok: false };
  }

  if (!options.desktopClient.getFinderItemLayout) {
    yield {
      type: "verification_failed",
      stage: "layout",
      reason: "Finder item drag/drop requires Finder item layout coordinates."
    };
    return { ok: false };
  }

  if (options.signal?.aborted) return { ok: false };

  const sourceIdentity = await readFinderFileIdentity(move.from);
  if (!sourceIdentity.ok) {
    yield { type: "verification_failed", stage: "layout", reason: sourceIdentity.reason };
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
      reason: readErrorMessage(error)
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
      reason: sourceProof.reason
    };
    return { ok: false };
  }

  if (options.signal?.aborted) return { ok: false };

  const destination = await inspectFinderPath(move.to);
  if (destination.kind !== "missing") {
    yield {
      type: "verification_failed",
      stage: "file_operation",
      reason: destination.kind === "present"
        ? `Destination already exists: ${move.to}`
        : destination.reason
    };
    return { ok: false };
  }

  const targetFolder = await inspectFinderPath(move.targetFolderPath);
  if (targetFolder.kind === "blocked") {
    yield {
      type: "verification_failed",
      stage: "file_operation",
      reason: targetFolder.reason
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
      reason: `Finder item drag/drop target is not a direct folder: ${move.targetFolderPath}`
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
        reason: `Finder item drag/drop could not create its approved target folder: ${readErrorMessage(error)}`
      };
      return { ok: false };
    }
  }

  if (options.signal?.aborted) {
    await cleanupOwnedEmptyFolders(ownedFolders);
    return { ok: false };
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
      reason: appendFinderCleanupEvidence(readErrorMessage(error), cleanup)
    };
    return { ok: false };
  }

  const layoutAction = createFinderItemDragDropAction(layout, rootPath, move);
  if (!layoutAction.ok) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield {
      type: "verification_failed",
      stage: "layout",
      reason: appendFinderCleanupEvidence(layoutAction.reason, cleanup)
    };
    return { ok: false };
  }

  if (options.signal?.aborted) {
    await cleanupOwnedEmptyFolders(ownedFolders);
    return { ok: false };
  }

  const focus = await verifyFinderDragFocus(options.desktopClient, rootPath);
  if (!focus.ok) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield {
      type: "verification_failed",
      stage: "selection",
      reason: appendFinderCleanupEvidence(focus.reason, cleanup)
    };
    return { ok: false };
  }

  if (options.signal?.aborted) {
    await cleanupOwnedEmptyFolders(ownedFolders);
    return { ok: false };
  }

  const dragResult = await executeFinderAction(options.desktopClient, layoutAction.action);
  if (!dragResult.ok) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield {
      type: "verification_failed",
      stage: "drag",
      reason: appendFinderCleanupEvidence(dragResult.reason, cleanup)
    };
    return { ok: false };
  }

  const moveVerified = await verifyFinderItemDragDropMove(move, sourceIdentity.identity);
  if (!moveVerified.ok) {
    const cleanup = await cleanupOwnedEmptyFolders(ownedFolders);
    yield {
      type: "verification_failed",
      stage: "after",
      reason: appendFinderCleanupEvidence(moveVerified.reason, cleanup)
    };
    return { ok: false };
  }

  if (ownedFolders.length > 0) {
    yield {
      type: "action_verified",
      actionType: "create_folder",
      status: "passed",
      message: `Created folder: ${move.targetFolderPath}`
    };
  }

  yield {
    type: "action_verified",
    actionType: "item_drag_drop",
    status: "passed",
    message: `Dragged Finder item: ${move.from} -> ${move.to}`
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

  if (
    destination.identity.device !== sourceIdentity.device
    || destination.identity.inode !== sourceIdentity.inode
  ) {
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
      identity: { device: entry.dev, inode: entry.ino }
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

async function* observeFinderSelection(
  desktopClient: FinderDesktopClient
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
      reason: readErrorMessage(error)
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
      reason: "Finder organization requires: 整理 Finder 测试文件夹 <absolute-path>, 整理 Finder 当前文件夹, 整理 Finder 选中文件夹, 探测 Finder 拖拽测试文件夹 <absolute-path>, or 拖放 Finder 测试文件夹 <absolute-path>"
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

async function moveFinderFileNoClobber(
  from: string,
  to: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const source = await readFinderFileIdentity(from);
  if (!source.ok) return source;

  try {
    await link(from, to);
  } catch (error) {
    return {
      ok: false,
      reason: readErrorCode(error) === "EEXIST"
        ? `Destination already exists: ${to}`
        : `Finder file move could not reserve its destination: ${readErrorMessage(error)}`
    };
  }

  try {
    await unlink(from);
  } catch (error) {
    let destinationRetained = false;
    try {
      await unlink(to);
    } catch {
      destinationRetained = true;
    }
    return {
      ok: false,
      reason: `Finder file move could not remove its source: ${readErrorMessage(error)}${destinationRetained ? " The reserved destination could not be rolled back; review partial state." : ""}`
    };
  }

  return { ok: true };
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
