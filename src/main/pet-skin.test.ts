import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync
} from "node:fs";
import { rename } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import {
  MAX_PET_SKIN_ASSET_BYTES,
  createPetSkinDirectoryPath,
  createPetSkinManifestPath,
  createPetSkinsRootPath,
  importPetSkin,
  inspectPetSkinAsset,
  readDefaultLocalOriginPetSkin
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
const VALID_GIF_BYTES = Buffer.from(
  "R0lGODlhAQABAPAAAAAAAAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==",
  "base64"
);
const VALID_WEBP_BYTES = Buffer.from(
  "UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAgA0JaQAA3AA/vv9UAA=",
  "base64"
);
const VALID_JPEG_BYTES = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==",
  "base64"
);
const VALID_SVG_BYTES = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1" viewBox="0 0 1 1"><rect width="1" height="1" fill="#000"/></svg>',
  "utf8"
);

const IMAGE_FIXTURES = [
  { extension: ".png", bytes: VALID_PNG_BYTES, magicOnly: VALID_PNG_BYTES.subarray(0, 8) },
  { extension: ".gif", bytes: VALID_GIF_BYTES, magicOnly: VALID_GIF_BYTES.subarray(0, 6) },
  { extension: ".jpg", bytes: VALID_JPEG_BYTES, magicOnly: VALID_JPEG_BYTES.subarray(0, 3) },
  { extension: ".svg", bytes: VALID_SVG_BYTES, magicOnly: Buffer.from('<svg width="1" height="1">') }
] as const;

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

describe("pet skin image decode boundary", () => {
  it.each(IMAGE_FIXTURES)("accepts a complete bounded $extension image", async ({
    bytes,
    extension
  }) => {
    const sourcePath = path.join(createTempRoot(), `skin${extension}`);
    writeFileSync(sourcePath, bytes);

    await expect(inspectPetSkinAsset(sourcePath)).resolves.toMatchObject({
      byteLength: bytes.length,
      extension
    });
  });

  it.each(IMAGE_FIXTURES)("rejects magic-only and truncated $extension images", async ({
    bytes,
    extension,
    magicOnly
  }) => {
    const sourceRoot = createTempRoot();
    const magicPath = path.join(sourceRoot, `magic${extension}`);
    const truncatedPath = path.join(sourceRoot, `truncated${extension}`);
    writeFileSync(magicPath, magicOnly);
    writeFileSync(truncatedPath, bytes.subarray(0, bytes.length - 1));

    await expect(inspectPetSkinAsset(magicPath)).rejects.toThrow(/content does not match/i);
    await expect(inspectPetSkinAsset(truncatedPath)).rejects.toThrow(/content does not match/i);
  });

  it("validates PNG chunk CRCs and the bounded DEFLATE stream", async () => {
    const sourceRoot = createTempRoot();
    const corruptCrcPath = path.join(sourceRoot, "corrupt-crc.png");
    const corruptDeflatePath = path.join(sourceRoot, "corrupt-deflate.png");
    const corruptCrc = Buffer.from(VALID_PNG_BYTES);
    const idatOffset = corruptCrc.indexOf(Buffer.from("IDAT", "ascii"));
    corruptCrc[idatOffset + 4] ^= 0x01;
    writeFileSync(corruptCrcPath, corruptCrc);
    writeFileSync(corruptDeflatePath, createPngFixture({
      compressedImageData: Buffer.from([0x78, 0x9c, 0x00])
    }));

    await expect(inspectPetSkinAsset(corruptCrcPath)).rejects.toThrow(
      /content does not match/i
    );
    await expect(inspectPetSkinAsset(corruptDeflatePath)).rejects.toThrow(
      /content does not match/i
    );
  });

  it.each(["acTL", "fcTL", "fdAT"])(
    "rejects APNG %s chunks instead of treating them as unvalidated ancillary PNG data",
    async (chunkType) => {
      const sourcePath = path.join(createTempRoot(), `${chunkType}.png`);
      writeFileSync(sourcePath, insertPngChunkBeforeIend(
        VALID_PNG_BYTES,
        createPngChunk(chunkType, Buffer.alloc(chunkType === "acTL" ? 8 : 26))
      ));

      await expect(inspectPetSkinAsset(sourcePath)).rejects.toThrow(/content does not match/i);
    }
  );

  it("rejects PNG output dimensions that exceed the bounded decode budget", async () => {
    const sourcePath = path.join(createTempRoot(), "decode-bomb.png");
    writeFileSync(sourcePath, createPngFixture({
      bitDepth: 16,
      colorType: 6,
      compressedImageData: deflateSync(Buffer.alloc(1)),
      height: 4_096,
      width: 4_096
    }));

    await expect(inspectPetSkinAsset(sourcePath)).rejects.toThrow(/content does not match/i);
  });

  it("rejects GIF frame sequences whose cumulative decoded pixels exceed the budget", async () => {
    const sourcePath = path.join(createTempRoot(), "many-large-frames.gif");
    const bytes = createUniformGifFixture({ frameCount: 5, height: 2_048, width: 2_048 });
    expect(bytes.length).toBeLessThan(MAX_PET_SKIN_ASSET_BYTES);
    writeFileSync(sourcePath, bytes);

    await expect(inspectPetSkinAsset(sourcePath)).rejects.toThrow(/content does not match/i);
  });

  it("charges each incremental GIF frame against the full logical canvas", async () => {
    const sourcePath = path.join(createTempRoot(), "tiny-deltas-large-canvas.gif");
    const bytes = createUniformGifFixture({
      frameCount: 2,
      frameHeight: 1,
      frameWidth: 1,
      height: 4_096,
      width: 4_096
    });
    expect(bytes.length).toBeLessThan(MAX_PET_SKIN_ASSET_BYTES);
    writeFileSync(sourcePath, bytes);

    await expect(inspectPetSkinAsset(sourcePath)).rejects.toThrow(/content does not match/i);
  });

  it("caps GIF animation frame count even for a one-pixel canvas", async () => {
    const sourcePath = path.join(createTempRoot(), "too-many-frames.gif");
    const bytes = createUniformGifFixture({ frameCount: 513, height: 1, width: 1 });
    expect(bytes.length).toBeLessThan(MAX_PET_SKIN_ASSET_BYTES);
    writeFileSync(sourcePath, bytes);

    await expect(inspectPetSkinAsset(sourcePath)).rejects.toThrow(/content does not match/i);
  });

  it("rejects oversized GIF, JPEG, and SVG dimensions", async () => {
    const sourceRoot = createTempRoot();
    const oversizedGif = Buffer.from(VALID_GIF_BYTES);
    oversizedGif.writeUInt16LE(0xffff, 6);
    const oversizedJpeg = Buffer.from(VALID_JPEG_BYTES);
    const sofOffset = oversizedJpeg.indexOf(Buffer.from([0xff, 0xc0]));
    oversizedJpeg.writeUInt16BE(0xffff, sofOffset + 5);
    oversizedJpeg.writeUInt16BE(0xffff, sofOffset + 7);
    const cases = [
      ["oversized.gif", oversizedGif],
      ["oversized.jpg", oversizedJpeg],
      ["oversized.svg", Buffer.from('<svg width="99999" height="1"></svg>')]
    ] as const;

    for (const [fileName, bytes] of cases) {
      const sourcePath = path.join(sourceRoot, fileName);
      writeFileSync(sourcePath, bytes);
      await expect(inspectPetSkinAsset(sourcePath)).rejects.toThrow(/content does not match/i);
    }
  });

  it("rejects WebP as unsupported until its VP8 or VP8L stream can be fully decoded", async () => {
    const sourcePath = path.join(createTempRoot(), "skin.webp");
    writeFileSync(sourcePath, VALID_WEBP_BYTES);

    await expect(inspectPetSkinAsset(sourcePath)).rejects.toMatchObject({
      code: "unsupported-format"
    });
  });

  it("requires referenced JPEG quantization and Huffman tables", async () => {
    const sourceRoot = createTempRoot();
    const cases = [
      ["missing-dqt.jpg", removeJpegSegments(VALID_JPEG_BYTES, 0xdb)],
      ["missing-dht.jpg", removeJpegSegments(VALID_JPEG_BYTES, 0xc4)]
    ] as const;

    for (const [fileName, bytes] of cases) {
      const sourcePath = path.join(sourceRoot, fileName);
      writeFileSync(sourcePath, bytes);
      await expect(inspectPetSkinAsset(sourcePath)).rejects.toThrow(/content does not match/i);
    }
  });

  it("fully parses the JPEG entropy stream instead of accepting any non-empty bytes", async () => {
    const sourcePath = path.join(createTempRoot(), "invalid-entropy.jpg");
    writeFileSync(sourcePath, replaceJpegEntropy(VALID_JPEG_BYTES, Buffer.from([0x00])));

    await expect(inspectPetSkinAsset(sourcePath)).rejects.toThrow(/content does not match/i);
  });

  it("requires a complete inert SVG root", async () => {
    const sourceRoot = createTempRoot();
    const cases = [
      '<svg width="1" height="1"><g></svg>',
      '<svg width="1" height="1"><script>alert(1)</script></svg>',
      '<svg width="1" height="1"><a href="file:///tmp/private"><path/></a></svg>',
      '<svg width="1" height="1"></svg><svg width="1" height="1"></svg>'
    ];

    for (const [index, source] of cases.entries()) {
      const sourcePath = path.join(sourceRoot, `unsafe-${index}.svg`);
      writeFileSync(sourcePath, source);
      await expect(inspectPetSkinAsset(sourcePath)).rejects.toThrow(/content does not match/i);
    }
  });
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
    })).rejects.toThrow(/outside/i);
    expect(existsSync(path.join(outsideRoot, "origin.png"))).toBe(false);
    expect(existsSync(path.join(outsideRoot, "skin.pet.json"))).toBe(false);
  });

  it("does not read the default skin through a skin directory symlink outside the skins root", async () => {
    const homeDir = createTempRoot();
    const outsideHomeDir = createTempRoot();
    const sourcePath = path.join(createTempRoot(), "skin.png");
    writeFileSync(sourcePath, VALID_PNG_BYTES);
    const outsideImport = await importPetSkin({ homeDir: outsideHomeDir, sourcePath });
    const skinsRoot = createPetSkinsRootPath(homeDir);
    mkdirSync(skinsRoot, { recursive: true });
    symlinkSync(
      outsideImport.skinDir,
      path.join(skinsRoot, "luoxiaohei-local"),
      "dir"
    );

    await expect(readDefaultLocalOriginPetSkin({ homeDir })).resolves.toBeNull();
  });

  it("rejects a skins root symlink that resolves outside the home boundary", async () => {
    const homeDir = createTempRoot();
    const outsideHomeDir = createTempRoot();
    const sourcePath = path.join(createTempRoot(), "skin.png");
    writeFileSync(sourcePath, VALID_PNG_BYTES);
    await importPetSkin({ homeDir: outsideHomeDir, sourcePath });
    const skinsRoot = createPetSkinsRootPath(homeDir);
    mkdirSync(path.dirname(skinsRoot), { recursive: true });
    symlinkSync(createPetSkinsRootPath(outsideHomeDir), skinsRoot, "dir");

    await expect(readDefaultLocalOriginPetSkin({ homeDir })).resolves.toBeNull();
    await expect(importPetSkin({ homeDir, sourcePath })).rejects.toThrow(
      /outside the home directory/i
    );
  });

  it("does not create skins through an external parent symlink before rejecting it", async () => {
    const homeDir = createTempRoot();
    const outsideRoot = createTempRoot();
    const sourcePath = path.join(createTempRoot(), "skin.png");
    const skinsRoot = createPetSkinsRootPath(homeDir);
    const skfiyRoot = path.dirname(skinsRoot);
    writeFileSync(sourcePath, VALID_PNG_BYTES);
    mkdirSync(path.dirname(skfiyRoot), { recursive: true });
    symlinkSync(outsideRoot, skfiyRoot, "dir");

    await expect(importPetSkin({ homeDir, sourcePath })).rejects.toThrow(
      /outside the home directory/i
    );
    expect(existsSync(path.join(outsideRoot, "skins"))).toBe(false);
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

  it("stores a relative versioned asset without persisting the source path", async () => {
    const homeDir = createTempRoot();
    const sourceRoot = createTempRoot();
    const sourcePath = path.join(sourceRoot, "private-cat.png");
    writeFileSync(sourcePath, VALID_PNG_BYTES);

    const imported = await importPetSkin({
      homeDir,
      sourcePath,
      importedAt: "2026-07-11T00:00:00.000Z"
    });
    const storedManifest = JSON.parse(readFileSync(imported.manifestPath, "utf8"));

    expect(storedManifest.asset).toMatch(/^origin-[a-f0-9]{16}\.png$/);
    expect(storedManifest.origin).toEqual({
      licenseSource: "local-user-provided",
      redistribution: "local-only",
      importedAt: "2026-07-11T00:00:00.000Z"
    });
    expect(JSON.stringify(storedManifest)).not.toContain(sourcePath);
    expect(imported.manifest.asset).toMatch(/^file:/);
    expect(imported.manifest.origin).not.toHaveProperty("sourcePath");
  });

  it("keeps the old manifest and asset byte-for-byte when the manifest commit rename fails", async () => {
    const homeDir = createTempRoot();
    const sourceRoot = createTempRoot();
    const firstSourcePath = path.join(sourceRoot, "first.png");
    const secondSourcePath = path.join(sourceRoot, "second.png");
    writeFileSync(firstSourcePath, VALID_PNG_BYTES);
    writeFileSync(secondSourcePath, SECOND_VALID_PNG_BYTES);
    const firstImport = await importPetSkin({ homeDir, sourcePath: firstSourcePath });
    const oldManifestBytes = readFileSync(firstImport.manifestPath);
    const oldAssetBytes = readFileSync(firstImport.assetPath);

    await expect(importPetSkin({ homeDir, sourcePath: secondSourcePath }, {
      io: {
        async rename(fromPath, toPath) {
          if (toPath === firstImport.manifestPath) {
            throw new Error("injected manifest rename failure");
          }
          await rename(fromPath, toPath);
        }
      }
    })).rejects.toThrow(/injected manifest rename failure/i);

    expect(readFileSync(firstImport.manifestPath)).toEqual(oldManifestBytes);
    expect(readFileSync(firstImport.assetPath)).toEqual(oldAssetBytes);
    const versionedAssets = readdirSync(firstImport.skinDir)
      .filter((name) => name.startsWith("origin-"));
    expect(versionedAssets).toContain(path.basename(firstImport.assetPath));
    expect(versionedAssets).toHaveLength(2);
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

  it("rejects a versioned asset symlink that resolves outside the skin directory", async () => {
    const homeDir = createTempRoot();
    const sourcePath = path.join(createTempRoot(), "seed.png");
    const outsideAssetPath = path.join(createTempRoot(), "outside.png");
    writeFileSync(sourcePath, VALID_PNG_BYTES);
    writeFileSync(outsideAssetPath, VALID_PNG_BYTES);
    const imported = await importPetSkin({ homeDir, sourcePath });
    rmSync(imported.assetPath);
    symlinkSync(outsideAssetPath, imported.assetPath);

    await expect(importPetSkin({ homeDir, sourcePath })).rejects.toThrow(
      /outside the skin directory/i
    );
    expect(readFileSync(outsideAssetPath)).toEqual(VALID_PNG_BYTES);
  });

  it("reads legacy file URL manifests but strips the legacy source path", async () => {
    const homeDir = createTempRoot();
    const sourcePath = path.join(createTempRoot(), "seed.png");
    writeFileSync(sourcePath, VALID_PNG_BYTES);
    const imported = await importPetSkin({ homeDir, sourcePath });
    const storedManifest = JSON.parse(readFileSync(imported.manifestPath, "utf8"));
    storedManifest.asset = pathToFileURL(imported.assetPath).href;
    storedManifest.origin.sourcePath = "/Users/tester/Downloads/private-cat.png";
    writeFileSync(imported.manifestPath, `${JSON.stringify(storedManifest, null, 2)}\n`);

    const loaded = await readDefaultLocalOriginPetSkin({ homeDir });

    expect(loaded?.asset).toBe(pathToFileURL(realpathSync(imported.assetPath)).href);
    expect(loaded?.origin).not.toHaveProperty("sourcePath");
  });

  it("restores a bounded legacy animated WebP without replacing its frame animation", async () => {
    const homeDir = createTempRoot();
    const sourcePath = path.join(createTempRoot(), "seed.png");
    writeFileSync(sourcePath, VALID_PNG_BYTES);
    const imported = await importPetSkin({ homeDir, sourcePath });
    const legacyWebpPath = path.join(imported.skinDir, "origin-visible.webp");
    const transparentPngPath = path.join(imported.skinDir, "origin-transparent.png");
    const storedManifest = JSON.parse(readFileSync(imported.manifestPath, "utf8"));
    writeFileSync(legacyWebpPath, createAnimatedWebpFixture({
      frameCount: 2,
      height: 2,
      width: 2
    }));
    writeFileSync(transparentPngPath, VALID_PNG_BYTES);
    storedManifest.asset = pathToFileURL(legacyWebpPath).href;
    storedManifest.frameWidth = 2;
    storedManifest.frameHeight = 2;
    storedManifest.rendering = {
      mode: "animated-raster",
      ambientMotion: false,
      failureShake: false
    };
    writeFileSync(imported.manifestPath, `${JSON.stringify(storedManifest, null, 2)}\n`);

    const loaded = await readDefaultLocalOriginPetSkin({ homeDir });

    expect(loaded).toMatchObject({
      slug: "luoxiaohei-local",
      asset: pathToFileURL(realpathSync(legacyWebpPath)).href,
      frameWidth: 2,
      frameHeight: 2,
      rendering: {
        mode: "animated-raster",
        ambientMotion: false,
        failureShake: false
      },
      origin: { redistribution: "local-only" }
    });
  });

  it("uses the validated transparent PNG when a legacy animated WebP container is corrupt", async () => {
    const homeDir = createTempRoot();
    const sourcePath = path.join(createTempRoot(), "seed.png");
    writeFileSync(sourcePath, VALID_PNG_BYTES);
    const imported = await importPetSkin({ homeDir, sourcePath });
    const legacyWebpPath = path.join(imported.skinDir, "origin-visible.webp");
    const transparentPngPath = path.join(imported.skinDir, "origin-transparent.png");
    const storedManifest = JSON.parse(readFileSync(imported.manifestPath, "utf8"));
    writeFileSync(legacyWebpPath, Buffer.from("RIFF-corrupt-WEBP"));
    writeFileSync(transparentPngPath, VALID_PNG_BYTES);
    storedManifest.asset = pathToFileURL(legacyWebpPath).href;
    writeFileSync(imported.manifestPath, `${JSON.stringify(storedManifest, null, 2)}\n`);

    const loaded = await readDefaultLocalOriginPetSkin({ homeDir });

    expect(loaded?.asset).toBe(pathToFileURL(realpathSync(transparentPngPath)).href);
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

function createPngFixture(input: {
  bitDepth?: number;
  colorType?: number;
  compressedImageData?: Buffer;
  height?: number;
  width?: number;
} = {}): Buffer {
  const width = input.width ?? 1;
  const height = input.height ?? 1;
  const bitDepth = input.bitDepth ?? 8;
  const colorType = input.colorType ?? 6;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  const imageData = input.compressedImageData ?? deflateSync(Buffer.from([0, 0, 0, 0, 0]));

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    createPngChunk("IHDR", ihdr),
    createPngChunk("IDAT", imageData),
    createPngChunk("IEND", Buffer.alloc(0))
  ]);
}

function createPngChunk(type: string, data: Buffer): Buffer {
  const typeBytes = Buffer.from(type, "ascii");
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  typeBytes.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 8 + data.length);
  return chunk;
}

function insertPngChunkBeforeIend(png: Buffer, chunk: Buffer): Buffer {
  const typeOffset = png.indexOf(Buffer.from("IEND", "ascii"));
  const chunkOffset = typeOffset - 4;
  return Buffer.concat([png.subarray(0, chunkOffset), chunk, png.subarray(chunkOffset)]);
}

function removeJpegSegments(jpeg: Buffer, markerToRemove: number): Buffer {
  const parts = [jpeg.subarray(0, 2)];
  let offset = 2;
  while (offset < jpeg.length) {
    const markerOffset = offset;
    if (jpeg[offset++] !== 0xff) throw new Error("Invalid JPEG fixture.");
    while (jpeg[offset] === 0xff) offset += 1;
    const marker = jpeg[offset++];
    if (marker === 0xd9) {
      parts.push(jpeg.subarray(markerOffset));
      break;
    }
    const segmentLength = jpeg.readUInt16BE(offset);
    const segmentEnd = offset + segmentLength;
    if (marker === 0xda) {
      parts.push(jpeg.subarray(markerOffset));
      break;
    }
    if (marker !== markerToRemove) {
      parts.push(jpeg.subarray(markerOffset, segmentEnd));
    }
    offset = segmentEnd;
  }
  return Buffer.concat(parts);
}

function replaceJpegEntropy(jpeg: Buffer, entropy: Buffer): Buffer {
  const scanMarkerOffset = jpeg.indexOf(Buffer.from([0xff, 0xda]));
  const scanLength = jpeg.readUInt16BE(scanMarkerOffset + 2);
  const entropyOffset = scanMarkerOffset + 2 + scanLength;
  const eoiOffset = jpeg.lastIndexOf(Buffer.from([0xff, 0xd9]));
  return Buffer.concat([
    jpeg.subarray(0, entropyOffset),
    entropy,
    jpeg.subarray(eoiOffset)
  ]);
}

function createUniformGifFixture(input: {
  frameCount: number;
  frameHeight?: number;
  frameWidth?: number;
  height: number;
  width: number;
}): Buffer {
  const frameWidth = input.frameWidth ?? input.width;
  const frameHeight = input.frameHeight ?? input.height;
  const header = Buffer.alloc(13);
  header.write("GIF89a", 0, "ascii");
  header.writeUInt16LE(input.width, 6);
  header.writeUInt16LE(input.height, 8);
  header[10] = 0x80;
  const palette = Buffer.from([0, 0, 0, 0xff, 0xff, 0xff]);
  const compressed = encodeUniformGifLzw(frameWidth * frameHeight);
  const subBlocks: Buffer[] = [];
  for (let offset = 0; offset < compressed.length; offset += 255) {
    const block = compressed.subarray(offset, Math.min(offset + 255, compressed.length));
    subBlocks.push(Buffer.from([block.length]), block);
  }
  subBlocks.push(Buffer.from([0]));
  const imageDescriptor = Buffer.alloc(10);
  imageDescriptor[0] = 0x2c;
  imageDescriptor.writeUInt16LE(frameWidth, 5);
  imageDescriptor.writeUInt16LE(frameHeight, 7);
  const frame = Buffer.concat([
    imageDescriptor,
    Buffer.from([2]),
    ...subBlocks
  ]);
  return Buffer.concat([
    header,
    palette,
    ...Array.from({ length: input.frameCount }, () => frame),
    Buffer.from([0x3b])
  ]);
}

function createAnimatedWebpFixture(input: {
  frameCount: number;
  height: number;
  width: number;
}): Buffer {
  const vp8x = Buffer.alloc(10);
  vp8x[0] = 0x02;
  writeUint24Le(vp8x, input.width - 1, 4);
  writeUint24Le(vp8x, input.height - 1, 7);
  const animation = Buffer.alloc(6);
  const frames = Array.from({ length: input.frameCount }, () => {
    const header = Buffer.alloc(16);
    writeUint24Le(header, input.width - 1, 6);
    writeUint24Le(header, input.height - 1, 9);
    writeUint24Le(header, 100, 12);
    const dimensions = (input.width - 1) | ((input.height - 1) << 14);
    const vp8l = Buffer.alloc(5);
    vp8l[0] = 0x2f;
    vp8l.writeUInt32LE(dimensions, 1);
    return createWebpChunk("ANMF", Buffer.concat([
      header,
      createWebpChunk("VP8L", vp8l)
    ]));
  });
  const payload = Buffer.concat([
    Buffer.from("WEBP", "ascii"),
    createWebpChunk("VP8X", vp8x),
    createWebpChunk("ANIM", animation),
    ...frames
  ]);
  const riff = Buffer.alloc(8);
  riff.write("RIFF", 0, "ascii");
  riff.writeUInt32LE(payload.length, 4);
  return Buffer.concat([riff, payload]);
}

function createWebpChunk(type: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(type, 0, "ascii");
  header.writeUInt32LE(payload.length, 4);
  return Buffer.concat([
    header,
    payload,
    ...(payload.length % 2 === 1 ? [Buffer.alloc(1)] : [])
  ]);
}

function writeUint24Le(buffer: Buffer, value: number, offset: number): void {
  buffer[offset] = value & 0xff;
  buffer[offset + 1] = (value >>> 8) & 0xff;
  buffer[offset + 2] = (value >>> 16) & 0xff;
}

function encodeUniformGifLzw(pixelCount: number): Buffer {
  const clearCode = 4;
  const endCode = 5;
  const codes: number[] = [];
  let remaining = pixelCount;
  while (remaining > 0) {
    const runLength = Math.min(
      4_091,
      Math.floor((Math.sqrt(8 * remaining + 1) - 1) / 2)
    );
    codes.push(clearCode, 0);
    for (let length = 2; length <= runLength; length += 1) {
      codes.push(length + 4);
    }
    remaining -= (runLength * (runLength + 1)) / 2;
  }
  codes.push(endCode);

  const output: number[] = [];
  let accumulator = 0;
  let accumulatorBits = 0;
  let codeSize = 3;
  let nextCode = 6;
  let hasPrevious = false;
  for (const code of codes) {
    accumulator |= code << accumulatorBits;
    accumulatorBits += codeSize;
    while (accumulatorBits >= 8) {
      output.push(accumulator & 0xff);
      accumulator >>>= 8;
      accumulatorBits -= 8;
    }
    if (code === clearCode) {
      codeSize = 3;
      nextCode = 6;
      hasPrevious = false;
    } else if (code !== endCode) {
      if (hasPrevious && nextCode < 4_096) {
        nextCode += 1;
        if (nextCode === 1 << codeSize && codeSize < 12) codeSize += 1;
      }
      hasPrevious = true;
    }
  }
  if (accumulatorBits > 0) output.push(accumulator & 0xff);
  return Buffer.from(output);
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
