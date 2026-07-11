import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_PET_SKIN_PREVIEW_MAX_AGE_MS,
  DEFAULT_PET_SKIN_ID,
  createPetSkinController,
  createPetSkinSelectionPath
} from "./pet-skin-controller";
import {
  LOCAL_ORIGIN_PET_SKIN_SLUG,
  MAX_PET_SKIN_ASSET_BYTES,
  createPetSkinManifestPath,
  createPetSkinsRootPath,
  importPetSkin
} from "./pet-skin";

const tempRoots: string[] = [];
const VALID_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQAAAAA3bvkkAAAACklEQVQI12NgAAAAAgAB4iG8MwAAAABJRU5ErkJggg==",
  "base64"
);
const SECOND_VALID_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQAAAAA3bvkkAAAACklEQVQI12NoAAAAggCB3UNq9AAAAABJRU5ErkJggg==",
  "base64"
);

function createTempRoot(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "skfiy-pet-skin-controller-"));
  tempRoots.push(root);
  return root;
}

function createSource(extension = ".png", bytes = VALID_PNG_BYTES): string {
  const sourcePath = path.join(createTempRoot(), `private-source${extension}`);
  writeFileSync(sourcePath, bytes);
  return sourcePath;
}

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("main-owned pet skin model", () => {
  it("preserves the legacy local-first selection, persists explicit choices, and resets without deletion", async () => {
    const homeDir = createTempRoot();
    await importPetSkin({ homeDir, sourcePath: createSource() });
    const legacyController = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => null
    });

    await expect(legacyController.getState()).resolves.toMatchObject({
      selectedSkinId: LOCAL_ORIGIN_PET_SKIN_SLUG,
      installedSkin: { slug: LOCAL_ORIGIN_PET_SKIN_SLUG }
    });
    await expect(legacyController.reset()).resolves.toMatchObject({
      result: "reset",
      state: {
        selectedSkinId: DEFAULT_PET_SKIN_ID,
        installedSkin: { slug: LOCAL_ORIGIN_PET_SKIN_SLUG }
      }
    });
    expect(existsSync(createPetSkinManifestPath(homeDir))).toBe(true);

    const restarted = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => null
    });
    await expect(restarted.getState()).resolves.toMatchObject({
      selectedSkinId: DEFAULT_PET_SKIN_ID,
      installedSkin: { slug: LOCAL_ORIGIN_PET_SKIN_SLUG }
    });
    await expect(restarted.select(LOCAL_ORIGIN_PET_SKIN_SLUG)).resolves.toMatchObject({
      result: "selected",
      state: { selectedSkinId: LOCAL_ORIGIN_PET_SKIN_SLUG }
    });
    await expect(createPetSkinController({
      homeDir,
      chooseSourcePath: async () => null
    }).getState()).resolves.toMatchObject({ selectedSkinId: LOCAL_ORIGIN_PET_SKIN_SLUG });
  });

  it("uses legacy local-first only when selection is absent, not when it is corrupt or unknown", async () => {
    const homeDir = createTempRoot();
    await importPetSkin({ homeDir, sourcePath: createSource() });
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => null
    });

    await expect(controller.getState()).resolves.toMatchObject({
      selectedSkinId: LOCAL_ORIGIN_PET_SKIN_SLUG
    });

    const selectionPath = createPetSkinSelectionPath(homeDir);
    writeFileSync(selectionPath, "not-json");
    await expect(controller.getState()).resolves.toMatchObject({
      selectedSkinId: DEFAULT_PET_SKIN_ID
    });

    writeFileSync(selectionPath, JSON.stringify({
      schemaVersion: 1,
      selectedSkinId: "unknown-skin"
    }));
    await expect(controller.getState()).resolves.toMatchObject({
      selectedSkinId: DEFAULT_PET_SKIN_ID
    });
  });

  it("stages a renderer-safe preview without writing the active manifest or selection", async () => {
    const homeDir = createTempRoot();
    const sourcePath = createSource();
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => sourcePath,
      createPreviewId: () => "preview-one"
    });

    const preview = await controller.beginImport();

    expect(preview).toMatchObject({
      result: "preview-ready",
      previewId: "preview-one",
      manifest: {
        slug: LOCAL_ORIGIN_PET_SKIN_SLUG,
        origin: { redistribution: "local-only" }
      }
    });
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");
    expect(preview.manifest.origin).not.toHaveProperty("sourcePath");
    expect(JSON.stringify(preview)).not.toContain(sourcePath);
    expect(existsSync(fileURLToPath(preview.manifest.asset))).toBe(true);
    expect(existsSync(createPetSkinManifestPath(homeDir))).toBe(false);
    expect(existsSync(createPetSkinSelectionPath(homeDir))).toBe(false);

    await expect(controller.cancelImport(preview.previewId)).resolves.toEqual({ result: "cancelled" });
    expect(existsSync(fileURLToPath(preview.manifest.asset))).toBe(false);
    await expect(controller.getState()).resolves.toEqual({
      selectedSkinId: DEFAULT_PET_SKIN_ID,
      installedSkin: null
    });
  });

  it("retains a preview token until staged files are successfully removed", async () => {
    const homeDir = createTempRoot();
    let failRemoval = false;
    let stagedDirectoryPath = "";
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => createSource(),
      createPreviewId: () => "preview-cancel-retry",
      io: {
        async rm(targetPath, options) {
          if (failRemoval && targetPath === stagedDirectoryPath) {
            throw new Error("injected preview cleanup failure");
          }
          rmSync(targetPath, options);
        }
      }
    });
    const preview = await controller.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");
    stagedDirectoryPath = path.dirname(fileURLToPath(preview.manifest.asset));
    failRemoval = true;

    await expect(controller.cancelImport(preview.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    expect(existsSync(fileURLToPath(preview.manifest.asset))).toBe(true);

    failRemoval = false;
    await expect(controller.cancelImport(preview.previewId)).resolves.toEqual({
      result: "cancelled"
    });
    expect(existsSync(fileURLToPath(preview.manifest.asset))).toBe(false);
  });

  it("rejects a preview-root symlink outside the skins root without touching external data", async () => {
    const homeDir = createTempRoot();
    const outsideRoot = createTempRoot();
    const skinsRoot = createPetSkinsRootPath(homeDir);
    const sentinelPath = path.join(outsideRoot, "keep.txt");
    mkdirSync(skinsRoot, { recursive: true });
    writeFileSync(sentinelPath, "keep");
    symlinkSync(outsideRoot, path.join(skinsRoot, ".preview"), "dir");
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => createSource(),
      createPreviewId: () => "preview-escape"
    });

    await expect(controller.beginImport()).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    expect(readFileSync(sentinelPath, "utf8")).toBe("keep");
    expect(existsSync(path.join(outsideRoot, "preview-escape"))).toBe(false);
  });

  it("never reads, writes, or cleans through a skins-root symlink outside home", async () => {
    const homeDir = createTempRoot();
    const outsideRoot = createTempRoot();
    const sourcePath = createSource();
    const skinsRoot = createPetSkinsRootPath(homeDir);
    const outsidePreview = path.join(
      outsideRoot,
      ".preview",
      "preview-root-escape",
      "keep.png"
    );
    const outsideSelection = path.join(outsideRoot, "selection.json");
    mkdirSync(path.dirname(skinsRoot), { recursive: true });
    mkdirSync(path.dirname(outsidePreview), { recursive: true });
    writeFileSync(outsidePreview, VALID_PNG_BYTES);
    writeFileSync(outsideSelection, JSON.stringify({
      schemaVersion: 1,
      selectedSkinId: LOCAL_ORIGIN_PET_SKIN_SLUG
    }));
    symlinkSync(outsideRoot, skinsRoot, "dir");
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => sourcePath,
      createPreviewId: () => "preview-root-escape",
      now: () => Date.now() + DEFAULT_PET_SKIN_PREVIEW_MAX_AGE_MS + 1
    });

    await expect(controller.getState()).resolves.toEqual({
      selectedSkinId: DEFAULT_PET_SKIN_ID,
      installedSkin: null
    });
    await expect(controller.beginImport()).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    await expect(controller.select(DEFAULT_PET_SKIN_ID)).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    await expect(controller.reset()).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    expect(readFileSync(outsidePreview)).toEqual(VALID_PNG_BYTES);
    expect(JSON.parse(readFileSync(outsideSelection, "utf8"))).toMatchObject({
      selectedSkinId: LOCAL_ORIGIN_PET_SKIN_SLUG
    });
    expect(existsSync(outsidePreview)).toBe(true);
    expect(existsSync(path.join(path.dirname(outsidePreview), "asset.png"))).toBe(false);
  });

  it("does not create controller storage through an external skfiy parent symlink", async () => {
    const homeDir = createTempRoot();
    const outsideRoot = createTempRoot();
    const sourcePath = createSource();
    const skinsRoot = createPetSkinsRootPath(homeDir);
    const skfiyRoot = path.dirname(skinsRoot);
    mkdirSync(path.dirname(skfiyRoot), { recursive: true });
    symlinkSync(outsideRoot, skfiyRoot, "dir");
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => sourcePath,
      createPreviewId: () => "preview-parent-escape"
    });

    await expect(controller.beginImport()).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    await expect(controller.reset()).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    expect(existsSync(path.join(outsideRoot, "skins"))).toBe(false);
  });

  it("rejects a different valid image after preview, consumes the token once, and leaves the active skin unchanged", async () => {
    const homeDir = createTempRoot();
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => createSource(),
      createPreviewId: () => "preview-tampered"
    });
    const preview = await controller.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");
    writeFileSync(fileURLToPath(preview.manifest.asset), SECOND_VALID_PNG_BYTES);

    await expect(controller.confirmImport(preview.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "invalid-source"
    });
    await expect(controller.confirmImport(preview.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "unknown-preview"
    });
    expect(existsSync(createPetSkinManifestPath(homeDir))).toBe(false);
    await expect(controller.getState()).resolves.toEqual({
      selectedSkinId: DEFAULT_PET_SKIN_ID,
      installedSkin: null
    });
  });

  it("atomically applies a confirmed preview and persists the local selection", async () => {
    const homeDir = createTempRoot();
    const sourcePath = createSource();
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => sourcePath,
      createPreviewId: () => "preview-confirm"
    });
    const preview = await controller.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");

    const confirmed = await controller.confirmImport(preview.previewId);

    expect(confirmed).toMatchObject({
      result: "imported",
      state: {
        selectedSkinId: LOCAL_ORIGIN_PET_SKIN_SLUG,
        installedSkin: { slug: LOCAL_ORIGIN_PET_SKIN_SLUG }
      }
    });
    expect(JSON.stringify(confirmed)).not.toContain(sourcePath);
    const storedManifest = JSON.parse(readFileSync(createPetSkinManifestPath(homeDir), "utf8"));
    expect(storedManifest.asset).not.toMatch(/^file:/);
    expect(storedManifest.origin).not.toHaveProperty("sourcePath");
    await expect(controller.confirmImport(preview.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "unknown-preview"
    });
  });

  it("serializes concurrent confirms so the final manifest always references an existing asset", async () => {
    const homeDir = createTempRoot();
    const sources = [createSource(), createSource(".png", SECOND_VALID_PNG_BYTES)];
    const previewIds = ["preview-race-one", "preview-race-two"];
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => sources.shift() ?? null,
      createPreviewId: () => previewIds.shift() ?? "preview-race-fallback"
    });
    const first = await controller.beginImport();
    const second = await controller.beginImport();
    if (first.result !== "preview-ready" || second.result !== "preview-ready") {
      throw new Error("previews unavailable");
    }

    const results = await Promise.all([
      controller.confirmImport(first.previewId),
      controller.confirmImport(second.previewId)
    ]);

    expect(results.map((result) => result.result)).toEqual(["imported", "imported"]);
    const state = await controller.getState();
    expect(state.installedSkin).not.toBeNull();
    expect(existsSync(fileURLToPath(state.installedSkin?.asset ?? ""))).toBe(true);
  });

  it("expires previews with a typed path-free blocker and removes staged data", async () => {
    const homeDir = createTempRoot();
    const sourcePath = createSource();
    let now = 1_000;
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => sourcePath,
      createPreviewId: () => "preview-expired",
      maxPreviewAgeMs: 500,
      now: () => now
    });
    const preview = await controller.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");
    const stagedPath = fileURLToPath(preview.manifest.asset);
    now += 501;

    const expired = await controller.confirmImport(preview.previewId);

    expect(expired).toMatchObject({ result: "blocked", reason: "stale-preview" });
    expect(JSON.stringify(expired)).not.toContain(sourcePath);
    expect(existsSync(stagedPath)).toBe(false);
  });

  it("disposes every pending preview and invalidates their tokens", async () => {
    const homeDir = createTempRoot();
    const sourcePath = createSource();
    const previewIds = ["preview-dispose-one", "preview-dispose-two"];
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => sourcePath,
      createPreviewId: () => previewIds.shift() ?? "preview-dispose-fallback"
    });
    const first = await controller.beginImport();
    const second = await controller.beginImport();
    if (first.result !== "preview-ready" || second.result !== "preview-ready") {
      throw new Error("previews unavailable");
    }
    const stagedPaths = [first, second].map((preview) => fileURLToPath(preview.manifest.asset));

    await controller.dispose();

    expect(stagedPaths.every((stagedPath) => !existsSync(stagedPath))).toBe(true);
    await expect(controller.confirmImport(first.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "unknown-preview"
    });
    await expect(controller.cancelImport(second.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "unknown-preview"
    });
  });

  it("cleans contained preview data left by a previous process on startup", async () => {
    const homeDir = createTempRoot();
    const previewRoot = path.join(createPetSkinsRootPath(homeDir), ".preview");
    const orphanPath = path.join(previewRoot, "orphan-preview", "private.png");
    mkdirSync(path.dirname(orphanPath), { recursive: true });
    writeFileSync(orphanPath, VALID_PNG_BYTES);

    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => null,
      now: () => Date.now() + DEFAULT_PET_SKIN_PREVIEW_MAX_AGE_MS + 1
    });
    await controller.getState();

    expect(existsSync(previewRoot)).toBe(false);
  });

  it("does not delete a recent preview root that may belong to another app instance", async () => {
    const homeDir = createTempRoot();
    const activePreviewPath = path.join(
      createPetSkinsRootPath(homeDir),
      ".preview",
      "other-instance",
      "private.png"
    );
    mkdirSync(path.dirname(activePreviewPath), { recursive: true });
    writeFileSync(activePreviewPath, VALID_PNG_BYTES);

    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => null
    });
    await controller.getState();

    expect(existsSync(activePreviewPath)).toBe(true);
  });

  it("maps source selection, size, and write failures to typed path-free blockers", async () => {
    const homeDir = createTempRoot();
    const sourcePath = createSource();
    truncateSync(sourcePath, MAX_PET_SKIN_ASSET_BYTES + 1);
    const tooLarge = await createPetSkinController({
      homeDir,
      chooseSourcePath: async () => sourcePath
    }).beginImport();
    expect(tooLarge).toMatchObject({ result: "blocked", reason: "too-large" });
    expect(JSON.stringify(tooLarge)).not.toContain(sourcePath);

    await expect(createPetSkinController({
      homeDir,
      chooseSourcePath: async () => {
        throw new Error(`dialog failed for ${sourcePath}`);
      }
    }).beginImport()).resolves.toMatchObject({
      result: "blocked",
      reason: "source-selection-failed"
    });

    await expect(createPetSkinController({
      homeDir,
      chooseSourcePath: async () => createSource(),
      io: {
        async copyFile() {
          throw new Error(`copy failed for ${sourcePath}`);
        }
      }
    }).beginImport()).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
  });

  it("does not start the import or replace installed bytes when selection prepare fails", async () => {
    const homeDir = createTempRoot();
    const firstImport = await importPetSkin({ homeDir, sourcePath: createSource() });
    const oldManifest = readFileSync(firstImport.manifestPath);
    const oldAsset = readFileSync(firstImport.assetPath);
    const selectionPath = createPetSkinSelectionPath(homeDir);
    writeFileSync(selectionPath, JSON.stringify({
      schemaVersion: 1,
      selectedSkinId: DEFAULT_PET_SKIN_ID
    }));
    let importWriteAttempted = false;
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => createSource(".png", SECOND_VALID_PNG_BYTES),
      createPreviewId: () => "preview-selection-failure",
      io: {
        async writeText(targetPath, value) {
          if (path.basename(targetPath).startsWith(".skin-")) {
            importWriteAttempted = true;
          }
          if (path.basename(targetPath).startsWith(".selection-")) {
            throw new Error("injected selection write failure");
          }
          writeFileSync(targetPath, value);
        }
      }
    });
    const preview = await controller.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");

    await expect(controller.confirmImport(preview.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    expect(readFileSync(firstImport.manifestPath)).toEqual(oldManifest);
    expect(readFileSync(firstImport.assetPath)).toEqual(oldAsset);
    expect(importWriteAttempted).toBe(false);
    await expect(controller.getState()).resolves.toMatchObject({
      selectedSkinId: DEFAULT_PET_SKIN_ID
    });
  });

  it("leaves the committed selection unchanged when import and selection cleanup both fail", async () => {
    const homeDir = createTempRoot();
    const firstImport = await importPetSkin({ homeDir, sourcePath: createSource() });
    const oldManifest = readFileSync(firstImport.manifestPath);
    const oldAsset = readFileSync(firstImport.assetPath);
    const selectionPath = createPetSkinSelectionPath(homeDir);
    const defaultSelection = `${JSON.stringify({
      schemaVersion: 1,
      selectedSkinId: DEFAULT_PET_SKIN_ID
    }, null, 2)}\n`;
    writeFileSync(selectionPath, defaultSelection);
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => createSource(".png", SECOND_VALID_PNG_BYTES),
      createPreviewId: () => "preview-import-rollback-failure",
      io: {
        async writeText(targetPath, value) {
          const basename = path.basename(targetPath);
          if (basename.startsWith(".skin-") || basename.startsWith(".selection-rollback-")) {
            throw new Error("injected import or rollback write failure");
          }
          writeFileSync(targetPath, value);
        },
        async rm(targetPath, options) {
          const basename = path.basename(targetPath);
          if (
            basename.startsWith(".selection-pending-")
            || basename.startsWith(".selection-rollback-")
          ) {
            throw new Error("injected selection cleanup failure");
          }
          rmSync(targetPath, options);
        }
      }
    });
    const preview = await controller.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");

    await expect(controller.confirmImport(preview.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    expect(readFileSync(selectionPath, "utf8")).toBe(defaultSelection);
    expect(readFileSync(firstImport.manifestPath)).toEqual(oldManifest);
    expect(readFileSync(firstImport.assetPath)).toEqual(oldAsset);
    await expect(createPetSkinController({
      homeDir,
      chooseSourcePath: async () => null
    }).getState()).resolves.toMatchObject({
      selectedSkinId: DEFAULT_PET_SKIN_ID
    });
  });

  it("commits selection only after import and keeps a prior default on commit failure", async () => {
    const homeDir = createTempRoot();
    const selectionPath = createPetSkinSelectionPath(homeDir);
    mkdirSync(path.dirname(selectionPath), { recursive: true });
    writeFileSync(selectionPath, `${JSON.stringify({
      schemaVersion: 1,
      selectedSkinId: DEFAULT_PET_SKIN_ID
    }, null, 2)}\n`);
    let manifestCommitted = false;
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => createSource(),
      createPreviewId: () => "preview-selection-commit-failure",
      io: {
        async rename(sourcePath, destinationPath) {
          if (destinationPath === selectionPath) {
            throw new Error("injected selection commit failure");
          }
          renameSync(sourcePath, destinationPath);
          if (destinationPath === createPetSkinManifestPath(homeDir)) {
            manifestCommitted = true;
          }
        }
      }
    });
    const preview = await controller.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");

    await expect(controller.confirmImport(preview.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    expect(manifestCommitted).toBe(true);
    expect(existsSync(createPetSkinManifestPath(homeDir))).toBe(true);
    await expect(controller.getState()).resolves.toMatchObject({
      selectedSkinId: DEFAULT_PET_SKIN_ID,
      installedSkin: { slug: LOCAL_ORIGIN_PET_SKIN_SLUG }
    });
    await expect(createPetSkinController({
      homeDir,
      chooseSourcePath: async () => null
    }).getState()).resolves.toMatchObject({
      selectedSkinId: DEFAULT_PET_SKIN_ID
    });
  });

  it("persists an explicit default before importing when selection was missing", async () => {
    const homeDir = createTempRoot();
    const selectionPath = createPetSkinSelectionPath(homeDir);
    let selectionCommitCount = 0;
    let manifestCommitted = false;
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => createSource(),
      createPreviewId: () => "preview-missing-selection-commit-failure",
      io: {
        async rename(sourcePath, destinationPath) {
          if (destinationPath === selectionPath) {
            selectionCommitCount += 1;
            if (selectionCommitCount === 2) {
              throw new Error("injected final local selection commit failure");
            }
          }
          renameSync(sourcePath, destinationPath);
          if (destinationPath === createPetSkinManifestPath(homeDir)) {
            manifestCommitted = true;
          }
        }
      }
    });
    const preview = await controller.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");

    await expect(controller.confirmImport(preview.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    expect(selectionCommitCount).toBe(2);
    expect(manifestCommitted).toBe(true);
    expect(JSON.parse(readFileSync(selectionPath, "utf8"))).toMatchObject({
      selectedSkinId: DEFAULT_PET_SKIN_ID
    });
    await expect(createPetSkinController({
      homeDir,
      chooseSourcePath: async () => null
    }).getState()).resolves.toMatchObject({
      selectedSkinId: DEFAULT_PET_SKIN_ID
    });
  });

  it("does not replace a legacy local skin when its explicit-selection freeze fails", async () => {
    const homeDir = createTempRoot();
    const firstImport = await importPetSkin({ homeDir, sourcePath: createSource() });
    const oldManifest = readFileSync(firstImport.manifestPath);
    const selectionPath = createPetSkinSelectionPath(homeDir);
    let manifestWriteAttempted = false;
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => createSource(".png", SECOND_VALID_PNG_BYTES),
      createPreviewId: () => "preview-legacy-selection-freeze-failure",
      io: {
        async rename(sourcePath, destinationPath) {
          if (destinationPath === selectionPath) {
            throw new Error("injected legacy selection freeze failure");
          }
          renameSync(sourcePath, destinationPath);
        },
        async writeText(targetPath, value) {
          if (path.basename(targetPath).startsWith(".skin-")) {
            manifestWriteAttempted = true;
          }
          writeFileSync(targetPath, value);
        }
      }
    });
    const preview = await controller.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");

    await expect(controller.confirmImport(preview.previewId)).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    expect(manifestWriteAttempted).toBe(false);
    expect(readFileSync(firstImport.manifestPath)).toEqual(oldManifest);
    expect(existsSync(selectionPath)).toBe(false);
  });

  it("updates an explicitly selected local skin without a redundant selection commit", async () => {
    const homeDir = createTempRoot();
    await importPetSkin({ homeDir, sourcePath: createSource() });
    const selectionPath = createPetSkinSelectionPath(homeDir);
    writeFileSync(selectionPath, JSON.stringify({
      schemaVersion: 1,
      selectedSkinId: LOCAL_ORIGIN_PET_SKIN_SLUG
    }));
    let selectionCommitCount = 0;
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => createSource(".png", SECOND_VALID_PNG_BYTES),
      createPreviewId: () => "preview-already-local",
      io: {
        async rename(sourcePath, destinationPath) {
          if (destinationPath === selectionPath) selectionCommitCount += 1;
          renameSync(sourcePath, destinationPath);
        }
      }
    });
    const preview = await controller.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");

    await expect(controller.confirmImport(preview.previewId)).resolves.toMatchObject({
      result: "imported",
      state: { selectedSkinId: LOCAL_ORIGIN_PET_SKIN_SLUG }
    });
    expect(selectionCommitCount).toBe(0);
  });

  it("queues selection changes behind an open source chooser", async () => {
    const homeDir = createTempRoot();
    let releaseChooser: ((value: string | null) => void) | undefined;
    let announceChooser: (() => void) | undefined;
    const chooserStarted = new Promise<void>((resolve) => {
      announceChooser = resolve;
    });
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: () => new Promise<string | null>((resolve) => {
        releaseChooser = resolve;
        announceChooser?.();
      })
    });

    const importing = controller.beginImport();
    await chooserStarted;
    const resetting = controller.reset();
    await Promise.resolve();
    expect(existsSync(createPetSkinSelectionPath(homeDir))).toBe(false);

    releaseChooser?.(null);
    await expect(importing).resolves.toEqual({ result: "cancelled" });
    await expect(resetting).resolves.toMatchObject({ result: "reset" });
  });

  it("maps confirm and selection persistence failures without exposing filesystem errors", async () => {
    const confirmHomeDir = createTempRoot();
    const sourcePath = createSource();
    const confirmController = createPetSkinController({
      homeDir: confirmHomeDir,
      chooseSourcePath: async () => sourcePath,
      createPreviewId: () => "preview-write-failure",
      io: {
        async writeText(targetPath, value) {
          if (path.basename(targetPath).startsWith(".skin-")) {
            throw new Error(`cannot write ${targetPath}`);
          }
          writeFileSync(targetPath, value);
        }
      }
    });
    const preview = await confirmController.beginImport();
    if (preview.result !== "preview-ready") throw new Error("preview unavailable");

    const confirmFailure = await confirmController.confirmImport(preview.previewId);

    expect(confirmFailure).toMatchObject({ result: "blocked", reason: "write-failed" });
    expect(JSON.stringify(confirmFailure)).not.toContain(sourcePath);
    expect(existsSync(createPetSkinManifestPath(confirmHomeDir))).toBe(false);

    const selectionHomeDir = createTempRoot();
    const selectionController = createPetSkinController({
      homeDir: selectionHomeDir,
      chooseSourcePath: async () => null,
      io: {
        async writeText(targetPath) {
          throw new Error(`cannot write ${targetPath}`);
        }
      }
    });
    await expect(selectionController.select(DEFAULT_PET_SKIN_ID)).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
    await expect(selectionController.reset()).resolves.toMatchObject({
      result: "blocked",
      reason: "write-failed"
    });
  });

  it("rejects selecting an unavailable skin without changing the persisted selection", async () => {
    const homeDir = createTempRoot();
    const controller = createPetSkinController({
      homeDir,
      chooseSourcePath: async () => null
    });

    await expect(controller.select("missing-skin")).resolves.toMatchObject({
      result: "blocked",
      reason: "selection-unavailable"
    });
    await expect(controller.getState()).resolves.toEqual({
      selectedSkinId: DEFAULT_PET_SKIN_ID,
      installedSkin: null
    });
  });
});
