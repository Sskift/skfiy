import { randomUUID } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  LOCAL_ORIGIN_PET_SKIN_DISPLAY_NAME,
  LOCAL_ORIGIN_PET_SKIN_SLUG,
  PetSkinError,
  createPetSkinIo,
  createPetSkinsRootPath,
  createRendererSafePetSkinManifest,
  ensurePetSkinsRootPath,
  importPetSkin,
  inspectPetSkinAsset,
  readDefaultLocalOriginPetSkin,
  resolveExistingPetSkinsRootPath,
  type PetSkinIo,
  type RendererSafePetSkinManifest
} from "./pet-skin.js";

export const DEFAULT_PET_SKIN_ID = "skfiy-black-cat";
export const DEFAULT_PET_SKIN_PREVIEW_MAX_AGE_MS = 10 * 60 * 1_000;

export interface PetSkinState {
  selectedSkinId: string;
  installedSkin: RendererSafePetSkinManifest | null;
}

export type PetSkinBlockedReason =
  | "invalid-source"
  | "too-large"
  | "unsupported-format"
  | "source-selection-failed"
  | "unknown-preview"
  | "stale-preview"
  | "write-failed"
  | "selection-unavailable";

export interface PetSkinBlockedResult {
  result: "blocked";
  reason: PetSkinBlockedReason;
  message: string;
}

export type BeginPetSkinImportResult =
  | { result: "cancelled" }
  | {
      result: "preview-ready";
      previewId: string;
      manifest: RendererSafePetSkinManifest;
    }
  | PetSkinBlockedResult;

export type ConfirmPetSkinImportResult =
  | { result: "imported"; state: PetSkinState }
  | PetSkinBlockedResult;

export type SelectPetSkinResult =
  | { result: "selected"; state: PetSkinState }
  | PetSkinBlockedResult;

export type ResetPetSkinResult =
  | { result: "reset"; state: PetSkinState }
  | PetSkinBlockedResult;

export type CancelPetSkinImportResult =
  | { result: "cancelled" }
  | PetSkinBlockedResult;

export interface PetSkinController {
  getState(): Promise<PetSkinState>;
  beginImport(): Promise<BeginPetSkinImportResult>;
  confirmImport(previewId: string): Promise<ConfirmPetSkinImportResult>;
  cancelImport(previewId: string): Promise<CancelPetSkinImportResult>;
  select(skinId: string): Promise<SelectPetSkinResult>;
  reset(): Promise<ResetPetSkinResult>;
  dispose(): Promise<void>;
}

export interface CreatePetSkinControllerOptions {
  homeDir: string;
  chooseSourcePath(): Promise<string | null>;
  createPreviewId?: () => string;
  maxPreviewAgeMs?: number;
  now?: () => number;
  io?: Partial<PetSkinIo>;
}

interface PendingPetSkinPreview {
  createdAt: number;
  digest: string;
  directoryPath: string;
  importedAt: string;
  manifest: RendererSafePetSkinManifest;
  sourcePath: string;
}

interface PetSkinSelectionFile {
  schemaVersion: 1;
  selectedSkinId: string;
}

type PetSkinSelectionRead =
  | { status: "missing" }
  | { status: "invalid" }
  | { status: "valid"; selectedSkinId: string };

interface PreparedPetSkinSelection {
  selectionPath: string;
  temporaryPath: string;
}

const BLOCKED_MESSAGES: Record<PetSkinBlockedReason, string> = {
  "invalid-source": "The selected file is not a valid pet skin image.",
  "too-large": "The selected pet skin image is too large.",
  "unsupported-format": "The selected pet skin image format is not supported.",
  "source-selection-failed": "The pet skin file chooser could not be opened.",
  "unknown-preview": "This pet skin preview is no longer available.",
  "stale-preview": "This pet skin preview expired. Choose the image again.",
  "write-failed": "The pet skin could not be saved locally.",
  "selection-unavailable": "That pet skin is not available on this Mac."
};

export function createPetSkinSelectionPath(homeDir: string): string {
  return path.join(createPetSkinsRootPath(homeDir), "selection.json");
}

export function createPetSkinController(
  options: CreatePetSkinControllerOptions
): PetSkinController {
  const io = createPetSkinIo(options.io);
  const pendingPreviews = new Map<string, PendingPetSkinPreview>();
  const now = options.now ?? Date.now;
  const maxPreviewAgeMs = normalizePreviewAge(options.maxPreviewAgeMs);
  const createPreviewId = options.createPreviewId ?? randomUUID;
  const initialization = cleanupOrphanedPreviewRoot(
    options.homeDir,
    io,
    now,
    maxPreviewAgeMs
  );
  let operationQueue: Promise<void> = Promise.resolve();

  async function getState(): Promise<PetSkinState> {
    await initialization;
    const installedSkin = await readDefaultLocalOriginPetSkin(
      { homeDir: options.homeDir },
      { io }
    );
    const persistedSelection = await readPetSkinSelection(options.homeDir, io);
    const selectedSkinId = resolveSelectedSkinId(persistedSelection, installedSkin);

    return { selectedSkinId, installedSkin };
  }

  async function beginImport(): Promise<BeginPetSkinImportResult> {
    await initialization;
    let selectedSourcePath: string | null;
    try {
      selectedSourcePath = await options.chooseSourcePath();
    } catch {
      return blocked("source-selection-failed");
    }
    if (selectedSourcePath === null) return { result: "cancelled" };
    if (!selectedSourcePath.trim()) return blocked("invalid-source");

    let sourceInspection;
    try {
      sourceInspection = await inspectPetSkinAsset(selectedSourcePath, { io });
    } catch (error) {
      return classifyPetSkinError(error, "invalid-source");
    }

    const previewId = createSafePreviewId(createPreviewId, pendingPreviews);
    const previewRootPath = path.join(createPetSkinsRootPath(options.homeDir), ".preview");
    const requestedPreviewDirectoryPath = path.join(previewRootPath, previewId);
    let containedPreviewDirectoryPath: string | null = null;

    try {
      containedPreviewDirectoryPath = await createContainedPreviewDirectory(
        options.homeDir,
        previewRootPath,
        requestedPreviewDirectoryPath,
        io
      );
      const stagedSourcePath = path.join(
        containedPreviewDirectoryPath,
        `asset${sourceInspection.extension}`
      );
      await io.copyFile(path.resolve(selectedSourcePath), stagedSourcePath);
      const stagedInspection = await inspectPetSkinAsset(stagedSourcePath, { io });
      if (stagedInspection.digest !== sourceInspection.digest) {
        await io.rm(containedPreviewDirectoryPath, { recursive: true, force: true });
        return blocked("invalid-source");
      }

      const importedAt = new Date(now()).toISOString();
      const manifest = createRendererSafePetSkinManifest({
        assetUrl: pathToFileURL(stagedSourcePath).href,
        displayName: LOCAL_ORIGIN_PET_SKIN_DISPLAY_NAME,
        importedAt,
        inspection: stagedInspection,
        licenseSource: "local-user-provided",
        slug: LOCAL_ORIGIN_PET_SKIN_SLUG
      });
      pendingPreviews.set(previewId, {
        createdAt: now(),
        digest: stagedInspection.digest,
        directoryPath: containedPreviewDirectoryPath,
        importedAt,
        manifest,
        sourcePath: stagedSourcePath
      });
      return { result: "preview-ready", previewId, manifest };
    } catch (error) {
      if (containedPreviewDirectoryPath) {
        await io.rm(containedPreviewDirectoryPath, { recursive: true, force: true })
          .catch(() => undefined);
      }
      return classifyPetSkinError(error, "write-failed");
    }
  }

  async function confirmImport(previewId: string): Promise<ConfirmPetSkinImportResult> {
    await initialization;
    const preview = pendingPreviews.get(previewId);
    if (!preview) return blocked("unknown-preview");
    pendingPreviews.delete(previewId);

    if (now() - preview.createdAt > maxPreviewAgeMs) {
      await io.rm(preview.directoryPath, { recursive: true, force: true }).catch(() => undefined);
      return blocked("stale-preview");
    }

    try {
      const confirmedInspection = await inspectPetSkinAsset(preview.sourcePath, { io });
      if (confirmedInspection.digest !== preview.digest) {
        return blocked("invalid-source");
      }

      const installedBeforeImport = await readDefaultLocalOriginPetSkin(
        { homeDir: options.homeDir },
        { io }
      );
      const persistedSelection = await readPetSkinSelection(options.homeDir, io);
      const selectedBeforeImport = resolveSelectedSkinId(
        persistedSelection,
        installedBeforeImport
      );
      if (
        persistedSelection.status !== "valid"
        || persistedSelection.selectedSkinId !== selectedBeforeImport
      ) {
        // Freeze the legacy/malformed fallback into an explicit safe selection
        // before changing the installed manifest. A later commit failure can
        // then never turn a missing selection into an implicitly active skin.
        await writePetSkinSelection(options.homeDir, selectedBeforeImport, io);
      }

      const preparedSelection = selectedBeforeImport === LOCAL_ORIGIN_PET_SKIN_SLUG
        ? null
        : await preparePetSkinSelection(
            options.homeDir,
            LOCAL_ORIGIN_PET_SKIN_SLUG,
            io
          );
      try {
        await importPetSkin({
          homeDir: options.homeDir,
          sourcePath: preview.sourcePath,
          slug: LOCAL_ORIGIN_PET_SKIN_SLUG,
          displayName: preview.manifest.displayName,
          licenseSource: preview.manifest.origin.licenseSource,
          importedAt: preview.importedAt
        }, { io });
        if (preparedSelection) {
          await commitPreparedPetSkinSelection(preparedSelection, io);
        }
      } finally {
        if (preparedSelection) {
          await discardPreparedPetSkinSelection(preparedSelection, io).catch(() => undefined);
        }
      }
      const state = await getState();
      return { result: "imported", state };
    } catch (error) {
      return classifyPetSkinError(error, "write-failed");
    } finally {
      await io.rm(preview.directoryPath, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async function cancelImport(previewId: string): Promise<CancelPetSkinImportResult> {
    await initialization;
    const preview = pendingPreviews.get(previewId);
    if (!preview) return blocked("unknown-preview");

    try {
      await io.rm(preview.directoryPath, { recursive: true, force: true });
      pendingPreviews.delete(previewId);
      return { result: "cancelled" };
    } catch {
      return blocked("write-failed");
    }
  }

  async function select(skinId: string): Promise<SelectPetSkinResult> {
    await initialization;
    const currentState = await getState();
    const selectable = skinId === DEFAULT_PET_SKIN_ID
      || (currentState.installedSkin !== null && skinId === currentState.installedSkin.slug);
    if (!selectable) return blocked("selection-unavailable");

    try {
      await writePetSkinSelection(options.homeDir, skinId, io);
      return { result: "selected", state: await getState() };
    } catch {
      return blocked("write-failed");
    }
  }

  async function reset(): Promise<ResetPetSkinResult> {
    await initialization;
    try {
      await writePetSkinSelection(options.homeDir, DEFAULT_PET_SKIN_ID, io);
      return { result: "reset", state: await getState() };
    } catch {
      return blocked("write-failed");
    }
  }

  async function dispose(): Promise<void> {
    await initialization;
    const previews = Array.from(pendingPreviews.values());
    pendingPreviews.clear();
    await Promise.allSettled(previews.map((preview) =>
      io.rm(preview.directoryPath, { recursive: true, force: true })
    ));
  }

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = operationQueue.then(operation, operation);
    operationQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  return {
    getState: () => enqueue(getState),
    beginImport: () => enqueue(beginImport),
    confirmImport: (previewId) => enqueue(() => confirmImport(previewId)),
    cancelImport: (previewId) => enqueue(() => cancelImport(previewId)),
    select: (skinId) => enqueue(() => select(skinId)),
    reset: () => enqueue(reset),
    dispose: () => enqueue(dispose)
  };
}

function blocked(reason: PetSkinBlockedReason): PetSkinBlockedResult {
  return { result: "blocked", reason, message: BLOCKED_MESSAGES[reason] };
}

function classifyPetSkinError(
  error: unknown,
  fallback: PetSkinBlockedReason
): PetSkinBlockedResult {
  if (!(error instanceof PetSkinError)) return blocked(fallback);
  switch (error.code) {
    case "too-large":
      return blocked("too-large");
    case "unsupported-format":
      return blocked("unsupported-format");
    case "source-not-file":
    case "empty-source":
    case "invalid-content":
      return blocked("invalid-source");
    default:
      return blocked(fallback);
  }
}

async function readPetSkinSelection(
  homeDir: string,
  io: PetSkinIo
): Promise<PetSkinSelectionRead> {
  const selectionPath = createPetSkinSelectionPath(homeDir);
  let resolvedSelectionPath: string;
  try {
    const resolvedSkinsRoot = await resolveExistingPetSkinsRootPath(homeDir, { io });
    if (!resolvedSkinsRoot) return { status: "missing" };
    resolvedSelectionPath = await io.realpath(selectionPath);
    if (!isPathContainedBy(resolvedSkinsRoot, resolvedSelectionPath)) {
      return { status: "invalid" };
    }
    const selectionStats = await io.stat(resolvedSelectionPath);
    if (!selectionStats.isFile()) return { status: "invalid" };
  } catch (error) {
    return isMissingFileError(error) ? { status: "missing" } : { status: "invalid" };
  }

  try {
    const parsed = JSON.parse(await io.readText(resolvedSelectionPath)) as unknown;
    if (!isSelectionFile(parsed)) return { status: "invalid" };
    if (
      parsed.selectedSkinId !== DEFAULT_PET_SKIN_ID
      && parsed.selectedSkinId !== LOCAL_ORIGIN_PET_SKIN_SLUG
    ) {
      return { status: "invalid" };
    }
    return { status: "valid", selectedSkinId: parsed.selectedSkinId };
  } catch {
    return { status: "invalid" };
  }
}

async function writePetSkinSelection(
  homeDir: string,
  selectedSkinId: string,
  io: PetSkinIo
): Promise<void> {
  const preparedSelection = await preparePetSkinSelection(homeDir, selectedSkinId, io);
  try {
    await commitPreparedPetSkinSelection(preparedSelection, io);
  } finally {
    await discardPreparedPetSkinSelection(preparedSelection, io).catch(() => undefined);
  }
}

async function preparePetSkinSelection(
  homeDir: string,
  selectedSkinId: string,
  io: PetSkinIo
): Promise<PreparedPetSkinSelection> {
  const skinsRootPath = createPetSkinsRootPath(homeDir);
  const selectionPath = createPetSkinSelectionPath(homeDir);
  const temporaryPath = path.join(
    skinsRootPath,
    `.selection-pending-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}.json`
  );
  const selection: PetSkinSelectionFile = {
    schemaVersion: 1,
    selectedSkinId
  };

  await ensurePetSkinsRootPath(homeDir, { io });
  try {
    await io.writeText(temporaryPath, `${JSON.stringify(selection, null, 2)}\n`);
    return { selectionPath, temporaryPath };
  } catch (error) {
    await io.rm(temporaryPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

async function commitPreparedPetSkinSelection(
  preparedSelection: PreparedPetSkinSelection,
  io: PetSkinIo
): Promise<void> {
  await io.rename(preparedSelection.temporaryPath, preparedSelection.selectionPath);
}

async function discardPreparedPetSkinSelection(
  preparedSelection: PreparedPetSkinSelection,
  io: PetSkinIo
): Promise<void> {
  await io.rm(preparedSelection.temporaryPath, { force: true });
}

function resolveSelectedSkinId(
  persistedSelection: PetSkinSelectionRead,
  installedSkin: RendererSafePetSkinManifest | null
): string {
  if (persistedSelection.status === "missing") {
    return installedSkin ? LOCAL_ORIGIN_PET_SKIN_SLUG : DEFAULT_PET_SKIN_ID;
  }
  if (persistedSelection.status === "invalid") return DEFAULT_PET_SKIN_ID;
  if (persistedSelection.selectedSkinId === DEFAULT_PET_SKIN_ID) return DEFAULT_PET_SKIN_ID;
  if (persistedSelection.selectedSkinId === LOCAL_ORIGIN_PET_SKIN_SLUG) {
    return installedSkin ? LOCAL_ORIGIN_PET_SKIN_SLUG : DEFAULT_PET_SKIN_ID;
  }
  return DEFAULT_PET_SKIN_ID;
}

function isSelectionFile(value: unknown): value is PetSkinSelectionFile {
  return typeof value === "object"
    && value !== null
    && (value as Partial<PetSkinSelectionFile>).schemaVersion === 1
    && typeof (value as Partial<PetSkinSelectionFile>).selectedSkinId === "string";
}

function isMissingFileError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && (error as { code?: unknown }).code === "ENOENT";
}

function normalizePreviewAge(value: number | undefined): number {
  return Number.isFinite(value) && Number(value) > 0
    ? Number(value)
    : DEFAULT_PET_SKIN_PREVIEW_MAX_AGE_MS;
}

function createSafePreviewId(
  createPreviewId: () => string,
  pendingPreviews: Map<string, PendingPetSkinPreview>
): string {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = createPreviewId();
    if (/^[a-zA-Z0-9_-]{8,128}$/.test(candidate) && !pendingPreviews.has(candidate)) {
      return candidate;
    }
  }
  return randomUUID();
}

async function createContainedPreviewDirectory(
  homeDir: string,
  previewRootPath: string,
  previewDirectoryPath: string,
  io: PetSkinIo
): Promise<string> {
  const resolvedSkinsRoot = await ensurePetSkinsRootPath(homeDir, { io });
  await io.mkdir(previewRootPath);
  const resolvedPreviewRoot = await io.realpath(previewRootPath);
  if (path.resolve(resolvedPreviewRoot) !== path.resolve(resolvedSkinsRoot, ".preview")) {
    throw new PetSkinError("unsafe-directory", "Pet skin preview root is unsafe.");
  }

  await io.rm(previewDirectoryPath, { recursive: true, force: true });
  await io.mkdir(previewDirectoryPath);
  const resolvedDirectory = await io.realpath(previewDirectoryPath);
  if (
    path.resolve(resolvedDirectory)
    !== path.resolve(resolvedPreviewRoot, path.basename(previewDirectoryPath))
  ) {
    await io.rm(previewDirectoryPath, { recursive: true, force: true });
    throw new PetSkinError("unsafe-directory", "Pet skin preview directory is unsafe.");
  }
  return resolvedDirectory;
}

async function cleanupOrphanedPreviewRoot(
  homeDir: string,
  io: PetSkinIo,
  now: () => number,
  maxPreviewAgeMs: number
): Promise<void> {
  const previewRootPath = path.join(createPetSkinsRootPath(homeDir), ".preview");
  try {
    const resolvedSkinsRoot = await resolveExistingPetSkinsRootPath(homeDir, { io });
    if (!resolvedSkinsRoot) return;
    const resolvedPreviewRoot = await io.realpath(previewRootPath);
    if (path.resolve(resolvedPreviewRoot) !== path.resolve(resolvedSkinsRoot, ".preview")) {
      return;
    }
    const previewStats = await io.stat(resolvedPreviewRoot);
    if (
      !Number.isFinite(previewStats.mtimeMs)
      || now() - Number(previewStats.mtimeMs) <= maxPreviewAgeMs
    ) {
      return;
    }
    await io.rm(resolvedPreviewRoot, { recursive: true, force: true });
  } catch {
    // Missing, recent, unreadable, or unsafe preview roots are left untouched.
  }
}

function isPathContainedBy(parentPath: string, candidatePath: string): boolean {
  const relativePath = path.relative(parentPath, candidatePath);
  return Boolean(relativePath)
    && relativePath !== ".."
    && !relativePath.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relativePath);
}
