import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  MAX_PET_SKIN_ASSET_BYTES,
  createPetSkinDirectoryPath,
  createPetSkinManifestPath,
  createPetSkinsRootPath,
  importPetSkin,
  readDefaultLocalOriginPetSkin
} from "./pet-skin";

const tempRoots: string[] = [];
const VALID_PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function createTempRoot(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "skfiy-pet-skin-"));
  tempRoots.push(root);
  return root;
}

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("pet skin storage boundary", () => {
  it.each([".", ".."])("rejects the reserved slug %s", async (slug) => {
    const homeDir = createTempRoot();
    const sourceRoot = createTempRoot();
    const sourcePath = path.join(sourceRoot, "skin.png");
    writeFileSync(sourcePath, VALID_PNG_BYTES);

    expect(() => createPetSkinDirectoryPath(homeDir, slug)).toThrow(/safe pet skin slug/i);
    await expect(importPetSkin({ homeDir, sourcePath, slug })).rejects.toThrow(
      /safe pet skin slug/i
    );
  });

  it("keeps normalized skin directories inside the skins root", () => {
    const homeDir = createTempRoot();
    const skinsRoot = createPetSkinsRootPath(homeDir);
    const skinDir = createPetSkinDirectoryPath(homeDir, "  My licensed cat  ");
    const relativePath = path.relative(skinsRoot, skinDir);

    expect(relativePath).toBe("my-licensed-cat");
    expect(relativePath.startsWith("..")).toBe(false);
    expect(path.isAbsolute(relativePath)).toBe(false);
  });

  it("rejects a skin directory symlink that resolves outside the skins root", async () => {
    const homeDir = createTempRoot();
    const sourceRoot = createTempRoot();
    const outsideRoot = createTempRoot();
    const sourcePath = path.join(sourceRoot, "skin.png");
    const skinsRoot = createPetSkinsRootPath(homeDir);
    writeFileSync(sourcePath, VALID_PNG_BYTES);
    mkdirSync(skinsRoot, { recursive: true });
    symlinkSync(outsideRoot, path.join(skinsRoot, "linked-skin"), "dir");

    await expect(importPetSkin({
      homeDir,
      sourcePath,
      slug: "linked-skin"
    })).rejects.toThrow(/outside the pet skins root/i);
    expect(existsSync(path.join(outsideRoot, "origin.png"))).toBe(false);
    expect(existsSync(path.join(outsideRoot, "skin.pet.json"))).toBe(false);
  });

  it("rejects empty and oversized local assets before copying them", async () => {
    const homeDir = createTempRoot();
    const sourceRoot = createTempRoot();
    const emptySource = path.join(sourceRoot, "empty.png");
    const oversizedSource = path.join(sourceRoot, "oversized.png");
    writeFileSync(emptySource, "");
    writeFileSync(oversizedSource, "x");
    truncateSync(oversizedSource, MAX_PET_SKIN_ASSET_BYTES + 1);

    await expect(importPetSkin({ homeDir, sourcePath: emptySource })).rejects.toThrow(
      /empty/i
    );
    await expect(importPetSkin({ homeDir, sourcePath: oversizedSource })).rejects.toThrow(
      /too large/i
    );
    expect(existsSync(createPetSkinManifestPath(homeDir))).toBe(false);
  });

  it("rejects fake-by-extension content without replacing the installed skin", async () => {
    const homeDir = createTempRoot();
    const sourceRoot = createTempRoot();
    const validSource = path.join(sourceRoot, "valid.png");
    const fakeSource = path.join(sourceRoot, "fake.png");
    writeFileSync(validSource, VALID_PNG_BYTES);
    writeFileSync(fakeSource, "not really a png");
    const imported = await importPetSkin({
      homeDir,
      sourcePath: validSource,
      importedAt: "2026-07-11T00:00:00.000Z"
    });
    const installedManifest = readFileSync(imported.manifestPath, "utf8");

    await expect(importPetSkin({ homeDir, sourcePath: fakeSource })).rejects.toThrow(
      /content does not match/i
    );
    expect(readFileSync(imported.manifestPath, "utf8")).toBe(installedManifest);
    await expect(readDefaultLocalOriginPetSkin({ homeDir })).resolves.toMatchObject({
      slug: "luoxiaohei-local",
      origin: { redistribution: "local-only" }
    });
  });

  it("rejects a manifest whose asset escapes its skin directory", async () => {
    const homeDir = createTempRoot();
    const skinDir = createPetSkinDirectoryPath(homeDir, "luoxiaohei-local");
    const outsideAsset = path.join(homeDir, "outside.png");
    const manifestPath = createPetSkinManifestPath(homeDir);
    writeFileSync(outsideAsset, VALID_PNG_BYTES);
    await importPetSkin({
      homeDir,
      sourcePath: outsideAsset,
      importedAt: "2026-07-11T00:00:00.000Z"
    });

    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    manifest.asset = pathToFileURL(outsideAsset).href;
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    expect(existsSync(skinDir)).toBe(true);
    await expect(readDefaultLocalOriginPetSkin({ homeDir })).resolves.toBeNull();
  });

  it("rejects state rows and frame counts outside the declared atlas", async () => {
    const homeDir = createTempRoot();
    const sourcePath = path.join(createTempRoot(), "seed.png");
    writeFileSync(sourcePath, VALID_PNG_BYTES);
    const imported = await importPetSkin({ homeDir, sourcePath });
    const manifest = JSON.parse(readFileSync(imported.manifestPath, "utf8"));
    manifest.states.review = { row: 1, frames: 2, frameMs: 100 };
    writeFileSync(imported.manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    await expect(readDefaultLocalOriginPetSkin({ homeDir })).resolves.toBeNull();
  });
});
