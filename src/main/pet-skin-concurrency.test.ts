import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { rename, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createPetSkinDirectoryPath,
  createPetSkinManifestPath,
  importPetSkin,
  type PetSkinIo
} from "./pet-skin";

const VALID_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABAQAAAAA3bvkkAAAACklEQVQI12NgAAAAAgAB4iG8MwAAAABJRU5ErkJggg==",
  "base64"
);
const tempRoots: string[] = [];

function createTempRoot(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "skfiy-pet-skin-concurrency-"));
  tempRoots.push(root);
  return root;
}

function createDeferred(): {
  promise: Promise<void>;
  resolve(): void;
} {
  let resolvePromise!: () => void;
  const promise = new Promise<void>((resolve) => {
    resolvePromise = resolve;
  });
  return { promise, resolve: resolvePromise };
}

function createMissingFileError(targetPath: string): NodeJS.ErrnoException {
  const error = new Error(
    `ENOENT: no such file or directory, stat '${targetPath}'`
  ) as NodeJS.ErrnoException;
  error.code = "ENOENT";
  return error;
}

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { force: true, recursive: true });
  }
});

describe("pet skin cross-process import concurrency", () => {
  it("does not let a failed same-digest import delete the asset committed by another importer", async () => {
    const homeDir = createTempRoot();
    const sourceRoot = createTempRoot();
    const sourcePathA = path.join(sourceRoot, "skin-a.png");
    const sourcePathB = path.join(sourceRoot, "skin-b.png");
    writeFileSync(sourcePathA, VALID_PNG_BYTES);
    writeFileSync(sourcePathB, VALID_PNG_BYTES);

    const digest = createHash("sha256").update(VALID_PNG_BYTES).digest("hex");
    const skinDir = createPetSkinDirectoryPath(homeDir, "luoxiaohei-local");
    const assetPath = path.join(skinDir, `origin-${digest.slice(0, 16)}.png`);
    const manifestPath = createPetSkinManifestPath(homeDir);
    const bothMissingAssetChecksReached = createDeferred();
    const importerAManifestCommitted = createDeferred();
    let missingAssetCheckCount = 0;
    const events: string[] = [];

    const createImporterIo = (importer: "A" | "B"): Partial<PetSkinIo> => {
      let reportedAssetMissing = false;
      return {
        async stat(targetPath) {
          if (targetPath === assetPath && !reportedAssetMissing) {
            reportedAssetMissing = true;
            missingAssetCheckCount += 1;
            if (missingAssetCheckCount === 2) {
              bothMissingAssetChecksReached.resolve();
            }
            await bothMissingAssetChecksReached.promise;
            throw createMissingFileError(targetPath);
          }
          return stat(targetPath);
        },
        async rename(sourcePath, destinationPath) {
          if (destinationPath === assetPath) {
            if (importer === "B") {
              await importerAManifestCommitted.promise;
            }
            await rename(sourcePath, destinationPath);
            events.push(`${importer}:asset-installed`);
            return;
          }

          if (destinationPath === manifestPath) {
            if (importer === "B") {
              events.push("B:manifest-rejected");
              throw new Error("injected importer B manifest rename failure");
            }
            await rename(sourcePath, destinationPath);
            events.push("A:manifest-committed");
            importerAManifestCommitted.resolve();
            return;
          }

          await rename(sourcePath, destinationPath);
        }
      };
    };

    const [importA, importB] = await Promise.allSettled([
      importPetSkin({ homeDir, sourcePath: sourcePathA }, { io: createImporterIo("A") }),
      importPetSkin({ homeDir, sourcePath: sourcePathB }, { io: createImporterIo("B") })
    ]);

    if (importA.status !== "fulfilled") throw importA.reason;
    expect(importB.status).toBe("rejected");
    if (importB.status !== "rejected") {
      throw new Error("Importer B unexpectedly committed its manifest.");
    }
    expect(importB.reason).toMatchObject({
      message: "injected importer B manifest rename failure"
    });
    expect(events).toEqual([
      "A:asset-installed",
      "A:manifest-committed",
      "B:asset-installed",
      "B:manifest-rejected"
    ]);

    const committedManifest = JSON.parse(readFileSync(importA.value.manifestPath, "utf8")) as {
      asset: string;
    };
    expect(importA.value.manifestPath).toBe(manifestPath);
    expect(committedManifest.asset).toBe(path.basename(assetPath));
    expect(
      existsSync(assetPath),
      "Importer B rollback deleted importer A's committed content-versioned asset."
    ).toBe(true);
    expect(readFileSync(assetPath)).toEqual(VALID_PNG_BYTES);
  });
});
