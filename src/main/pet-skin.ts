import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile
} from "node:fs/promises";
import path from "node:path";
import { TextDecoder } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

export const LOCAL_ORIGIN_PET_SKIN_SLUG = "luoxiaohei-local";
export const LOCAL_ORIGIN_PET_SKIN_DISPLAY_NAME = "Luo Xiaohei local";
export const MAX_PET_SKIN_ASSET_BYTES = 16 * 1024 * 1024;

const MAX_PET_SKIN_FRAME_DIMENSION = 4_096;
const MAX_PET_SKIN_GRID_SIZE = 64;
const MAX_PET_SKIN_FRAME_DURATION_MS = 60_000;
const MAX_DECODED_PET_SKIN_BYTES = 64 * 1024 * 1024;
const MAX_DECODED_PET_SKIN_PIXELS = Math.floor(MAX_DECODED_PET_SKIN_BYTES / 4);
const MAX_PET_SKIN_ANIMATION_FRAMES = 512;
const MAX_PET_SKIN_PIXELS = MAX_PET_SKIN_FRAME_DIMENSION ** 2;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

export type PetAtlasState =
  | "idle"
  | "running-right"
  | "running-left"
  | "waving"
  | "jumping"
  | "failed"
  | "waiting"
  | "running"
  | "review";

export interface PetAnimationState {
  row: number;
  frames: number;
  frameMs: number;
}

export interface PetSkinOriginMetadata {
  sourcePath?: string;
  licenseSource: string;
  redistribution: "local-only";
  importedAt: string;
}

export type RendererSafePetSkinOrigin = Omit<PetSkinOriginMetadata, "sourcePath">;

export interface PetSkinManifest<
  TOrigin extends PetSkinOriginMetadata | RendererSafePetSkinOrigin = PetSkinOriginMetadata
> {
  displayName: string;
  slug: string;
  asset: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  source: "custom-user";
  rendering?: {
    mode: "sprite-atlas" | "animated-raster";
    ambientMotion?: boolean;
    failureShake?: boolean;
  };
  layout?: {
    hitboxWidth: number;
    hitboxHeight: number;
    visualScale?: number;
  };
  states: Record<PetAtlasState, PetAnimationState>;
  origin: TOrigin;
}

export type RendererSafePetSkinManifest = PetSkinManifest<RendererSafePetSkinOrigin>;

export interface ImportPetSkinInput {
  homeDir: string;
  sourcePath: string;
  slug?: string;
  displayName?: string;
  licenseSource?: string;
  importedAt?: string;
}

export interface ImportPetSkinResult {
  result: "imported";
  skin: {
    slug: string;
    displayName: string;
    licenseSource: string;
    redistribution: "local-only";
  };
  skinDir: string;
  manifestPath: string;
  assetPath: string;
  manifest: RendererSafePetSkinManifest;
}

export interface PetSkinAssetInspection {
  byteLength: number;
  digest: string;
  extension: string;
  frameWidth: number;
  frameHeight: number;
  renderingMode: "sprite-atlas" | "animated-raster";
}

export type PetSkinErrorCode =
  | "home-required"
  | "source-not-file"
  | "empty-source"
  | "too-large"
  | "unsupported-format"
  | "invalid-content"
  | "unsafe-slug"
  | "unsafe-directory";

export class PetSkinError extends Error {
  readonly code: PetSkinErrorCode;

  constructor(code: PetSkinErrorCode, message: string) {
    super(message);
    this.name = "PetSkinError";
    this.code = code;
  }
}

export interface PetSkinIo {
  copyFile(sourcePath: string, destinationPath: string): Promise<void>;
  mkdir(targetPath: string): Promise<void>;
  readBytes(targetPath: string): Promise<Buffer>;
  readText(targetPath: string): Promise<string>;
  realpath(targetPath: string): Promise<string>;
  rename(sourcePath: string, destinationPath: string): Promise<void>;
  rm(targetPath: string, options?: { force?: boolean; recursive?: boolean }): Promise<void>;
  stat(targetPath: string): Promise<{ isFile(): boolean; mtimeMs?: number; size: number }>;
  writeText(targetPath: string, value: string): Promise<void>;
}

export interface PetSkinOperationOptions {
  io?: Partial<PetSkinIo>;
}

const SINGLE_FRAME_STATES: Record<PetAtlasState, PetAnimationState> = {
  idle: { row: 0, frames: 1, frameMs: 170 },
  "running-right": { row: 0, frames: 1, frameMs: 90 },
  "running-left": { row: 0, frames: 1, frameMs: 90 },
  waving: { row: 0, frames: 1, frameMs: 120 },
  jumping: { row: 0, frames: 1, frameMs: 95 },
  failed: { row: 0, frames: 1, frameMs: 150 },
  waiting: { row: 0, frames: 1, frameMs: 190 },
  running: { row: 0, frames: 1, frameMs: 85 },
  review: { row: 0, frames: 1, frameMs: 135 }
};

const SUPPORTED_ORIGIN_ASSET_EXTENSIONS = new Set([
  ".gif",
  ".jpg",
  ".jpeg",
  ".png",
  ".svg"
]);

const ANIMATED_RASTER_EXTENSIONS = new Set([".gif"]);

const NODE_PET_SKIN_IO: PetSkinIo = {
  async copyFile(sourcePath, destinationPath) {
    await copyFile(sourcePath, destinationPath);
  },
  async mkdir(targetPath) {
    await mkdir(targetPath, { recursive: true });
  },
  readBytes(targetPath) {
    return readFile(targetPath);
  },
  readText(targetPath) {
    return readFile(targetPath, "utf8");
  },
  realpath(targetPath) {
    return realpath(targetPath);
  },
  async rename(sourcePath, destinationPath) {
    await rename(sourcePath, destinationPath);
  },
  async rm(targetPath, options) {
    await rm(targetPath, options);
  },
  stat(targetPath) {
    return stat(targetPath);
  },
  async writeText(targetPath, value) {
    await writeFile(targetPath, value, "utf8");
  }
};

export function createPetSkinIo(overrides?: Partial<PetSkinIo>): PetSkinIo {
  return { ...NODE_PET_SKIN_IO, ...overrides };
}

export function createPetSkinsRootPath(homeDir: string): string {
  return path.join(homeDir, "Library", "Application Support", "skfiy", "skins");
}

export async function ensurePetSkinsRootPath(
  homeDir: string,
  options: PetSkinOperationOptions = {}
): Promise<string> {
  if (!homeDir) {
    throw new PetSkinError("home-required", "Home directory is required for pet skins.");
  }
  const io = createPetSkinIo(options.io);
  const resolvedHomeDir = await io.realpath(homeDir);
  return ensureDirectoryPathInsideHome(
    homeDir,
    createPetSkinsRootPath(homeDir),
    resolvedHomeDir,
    io
  );
}

export async function resolveExistingPetSkinsRootPath(
  homeDir: string,
  options: PetSkinOperationOptions = {}
): Promise<string | null> {
  if (!homeDir) return null;
  const io = createPetSkinIo(options.io);
  try {
    const [resolvedHomeDir, resolvedSkinsRoot] = await Promise.all([
      io.realpath(homeDir),
      io.realpath(createPetSkinsRootPath(homeDir))
    ]);
    if (!isPathInside(resolvedHomeDir, resolvedSkinsRoot)) {
      throw new PetSkinError(
        "unsafe-directory",
        "Pet skins root resolves outside the home directory."
      );
    }
    return resolvedSkinsRoot;
  } catch (error) {
    if (isMissingFileError(error)) return null;
    throw error;
  }
}

export function createPetSkinDirectoryPath(homeDir: string, slug: string): string {
  const skinsRoot = path.resolve(createPetSkinsRootPath(homeDir));
  const safeSlug = sanitizePetSkinSlug(slug);
  if (safeSlug === "." || safeSlug === "..") {
    throw new PetSkinError("unsafe-slug", "A safe pet skin slug is required.");
  }

  const skinDir = path.resolve(skinsRoot, safeSlug);
  if (!isPathInside(skinsRoot, skinDir)) {
    throw new PetSkinError("unsafe-slug", "A safe pet skin slug is required.");
  }

  return skinDir;
}

export function createPetSkinManifestPath(
  homeDir: string,
  slug = LOCAL_ORIGIN_PET_SKIN_SLUG
): string {
  return path.join(createPetSkinDirectoryPath(homeDir, slug), "skin.pet.json");
}

export async function inspectPetSkinAsset(
  sourcePathInput: string,
  options: PetSkinOperationOptions = {}
): Promise<PetSkinAssetInspection> {
  const io = createPetSkinIo(options.io);
  const sourcePath = path.resolve(sourcePathInput);
  let sourceStats: Awaited<ReturnType<PetSkinIo["stat"]>>;
  try {
    sourceStats = await io.stat(sourcePath);
  } catch {
    throw new PetSkinError("source-not-file", "Pet skin source is not a file.");
  }
  if (!sourceStats.isFile()) {
    throw new PetSkinError("source-not-file", "Pet skin source is not a file.");
  }
  if (sourceStats.size === 0) {
    throw new PetSkinError("empty-source", "Pet skin source is empty.");
  }
  if (sourceStats.size > MAX_PET_SKIN_ASSET_BYTES) {
    throw new PetSkinError("too-large", "Pet skin source is too large.");
  }

  const extension = path.extname(sourcePath).toLowerCase();
  if (!SUPPORTED_ORIGIN_ASSET_EXTENSIONS.has(extension)) {
    throw new PetSkinError("unsupported-format", "Unsupported pet skin source format.");
  }

  const bytes = await io.readBytes(sourcePath);
  if (
    bytes.length === 0
    || bytes.length > MAX_PET_SKIN_ASSET_BYTES
    || bytes.length !== sourceStats.size
    || !hasValidPetSkinFileContent(bytes, extension)
  ) {
    throw new PetSkinError(
      "invalid-content",
      "Pet skin source content does not match its file format."
    );
  }

  return {
    byteLength: bytes.length,
    digest: createHash("sha256").update(bytes).digest("hex"),
    extension,
    frameWidth: 192,
    frameHeight: 208,
    renderingMode: ANIMATED_RASTER_EXTENSIONS.has(extension)
      ? "animated-raster"
      : "sprite-atlas"
  };
}

export function createRendererSafePetSkinManifest(input: {
  assetUrl: string;
  displayName?: string;
  importedAt?: string;
  inspection: PetSkinAssetInspection;
  licenseSource?: string;
  slug?: string;
}): RendererSafePetSkinManifest {
  const displayName = readDisplayName(input.displayName) ?? LOCAL_ORIGIN_PET_SKIN_DISPLAY_NAME;
  const licenseSource = readDisplayName(input.licenseSource) ?? "local-user-provided";
  const slug = sanitizePetSkinSlug(input.slug ?? LOCAL_ORIGIN_PET_SKIN_SLUG);
  const animatedRaster = input.inspection.renderingMode === "animated-raster";

  return {
    displayName,
    slug,
    asset: input.assetUrl,
    frameWidth: input.inspection.frameWidth,
    frameHeight: input.inspection.frameHeight,
    columns: 1,
    rows: 1,
    source: "custom-user",
    ...(animatedRaster
      ? {
          rendering: {
            mode: "animated-raster" as const,
            ambientMotion: false,
            failureShake: false
          }
        }
      : {}),
    origin: {
      licenseSource,
      redistribution: "local-only",
      importedAt: input.importedAt ?? new Date().toISOString()
    },
    states: cloneSingleFrameStates()
  };
}

export async function importPetSkin(
  input: ImportPetSkinInput,
  options: PetSkinOperationOptions = {}
): Promise<ImportPetSkinResult> {
  if (!input.homeDir) {
    throw new PetSkinError("home-required", "Home directory is required to import a pet skin.");
  }

  const io = createPetSkinIo(options.io);
  const sourcePath = path.resolve(input.sourcePath);
  const inspection = await inspectPetSkinAsset(sourcePath, { io });
  const slug = sanitizePetSkinSlug(input.slug ?? LOCAL_ORIGIN_PET_SKIN_SLUG);
  const skinDir = createPetSkinDirectoryPath(input.homeDir, slug);
  const assetFileName = `origin-${inspection.digest.slice(0, 16)}${inspection.extension}`;
  const assetPath = path.join(skinDir, assetFileName);
  const manifestPath = path.join(skinDir, "skin.pet.json");
  const importedAt = input.importedAt ?? new Date().toISOString();

  await ensurePetSkinDirectoryIsContained(input.homeDir, skinDir, io);

  const rendererManifest = createRendererSafePetSkinManifest({
    assetUrl: pathToFileURL(assetPath).href,
    displayName: input.displayName,
    importedAt,
    inspection,
    licenseSource: input.licenseSource,
    slug
  });
  const storedManifest: RendererSafePetSkinManifest = {
    ...rendererManifest,
    asset: assetFileName
  };
  const importNonce = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const temporaryAssetPath = path.join(skinDir, `.origin-${importNonce}${inspection.extension}`);
  const temporaryManifestPath = path.join(skinDir, `.skin-${importNonce}.pet.json`);

  try {
    await io.copyFile(sourcePath, temporaryAssetPath);
    const copiedInspection = await inspectPetSkinAsset(temporaryAssetPath, { io });
    if (copiedInspection.digest !== inspection.digest) {
      throw new PetSkinError("invalid-content", "Pet skin source changed while importing.");
    }
    await io.writeText(temporaryManifestPath, `${JSON.stringify(storedManifest, null, 2)}\n`);

    const existingAsset = await inspectExistingVersionedAsset(assetPath, skinDir, io);
    if (existingAsset) {
      if (existingAsset.digest !== inspection.digest) {
        throw new PetSkinError("invalid-content", "Installed pet skin asset is inconsistent.");
      }
      await io.rm(temporaryAssetPath, { force: true });
    } else {
      await io.rename(temporaryAssetPath, assetPath);
    }

    await io.rename(temporaryManifestPath, manifestPath);
  } catch (error) {
    await Promise.allSettled([
      io.rm(temporaryAssetPath, { force: true }),
      io.rm(temporaryManifestPath, { force: true })
    ]);
    throw error;
  }

  return {
    result: "imported",
    skin: {
      slug,
      displayName: rendererManifest.displayName,
      licenseSource: rendererManifest.origin.licenseSource,
      redistribution: "local-only"
    },
    skinDir,
    manifestPath,
    assetPath,
    manifest: rendererManifest
  };
}

export async function readDefaultLocalOriginPetSkin(
  input: { homeDir: string },
  options: PetSkinOperationOptions = {}
): Promise<RendererSafePetSkinManifest | null> {
  if (!input.homeDir) return null;
  const io = createPetSkinIo(options.io);

  try {
    const skinDir = createPetSkinDirectoryPath(input.homeDir, LOCAL_ORIGIN_PET_SKIN_SLUG);
    await assertExistingPetSkinDirectoryIsContained(input.homeDir, skinDir, io);
    const rawManifest = await io.readText(createPetSkinManifestPath(
      input.homeDir,
      LOCAL_ORIGIN_PET_SKIN_SLUG
    ));
    const parsed = JSON.parse(rawManifest) as unknown;
    if (!isPetSkinManifest(parsed) || parsed.slug !== LOCAL_ORIGIN_PET_SKIN_SLUG) {
      return null;
    }

    let assetPath: string | null;
    try {
      assetPath = await resolveSafeLocalPetSkinAsset(parsed, skinDir, io);
    } catch (error) {
      if (!(error instanceof PetSkinError) || error.code !== "unsupported-format") {
        return null;
      }
      return readLegacyWebpPetSkinFallback(parsed, skinDir, io);
    }
    if (!assetPath) return null;

    return {
      ...parsed,
      asset: pathToFileURL(assetPath).href,
      origin: {
        licenseSource: parsed.origin.licenseSource,
        redistribution: "local-only",
        importedAt: parsed.origin.importedAt
      },
      states: cloneStates(parsed.states)
    };
  } catch {
    return null;
  }
}

async function readLegacyWebpPetSkinFallback(
  manifest: PetSkinManifest,
  skinDir: string,
  io: PetSkinIo
): Promise<RendererSafePetSkinManifest | null> {
  if (readPetSkinAssetExtension(manifest.asset) !== ".webp") return null;

  try {
    const assetPath = await resolveLegacyPetSkinAssetPath(manifest.asset, skinDir, io);
    const assetStats = await io.stat(assetPath);
    const assetBytes = await io.readBytes(assetPath);
    const inspection = inspectLegacyAnimatedWebpContainer(assetBytes);
    if (
      !assetStats.isFile()
      || assetStats.size !== assetBytes.length
      || assetBytes.length === 0
      || assetBytes.length > MAX_PET_SKIN_ASSET_BYTES
      || !inspection
      || inspection.width !== manifest.frameWidth
      || inspection.height !== manifest.frameHeight
    ) {
      throw new PetSkinError("invalid-content", "Legacy WebP skin is not bounded.");
    }

    return {
      ...manifest,
      asset: pathToFileURL(assetPath).href,
      rendering: {
        mode: "animated-raster",
        ambientMotion: false,
        failureShake: manifest.rendering?.failureShake ?? false
      },
      origin: {
        licenseSource: manifest.origin.licenseSource,
        redistribution: "local-only",
        importedAt: manifest.origin.importedAt
      },
      states: cloneStates(manifest.states)
    };
  } catch {
    return readLegacyTransparentPngFallback(manifest, skinDir, io);
  }
}

async function readLegacyTransparentPngFallback(
  manifest: PetSkinManifest,
  skinDir: string,
  io: PetSkinIo
): Promise<RendererSafePetSkinManifest | null> {
  try {
    const fallbackPath = path.join(skinDir, "origin-transparent.png");
    const [resolvedSkinDir, resolvedFallbackPath] = await Promise.all([
      io.realpath(skinDir),
      io.realpath(fallbackPath)
    ]);
    if (!isPathInside(resolvedSkinDir, resolvedFallbackPath)) return null;

    const inspection = await inspectPetSkinAsset(resolvedFallbackPath, { io });
    return createRendererSafePetSkinManifest({
      assetUrl: pathToFileURL(resolvedFallbackPath).href,
      displayName: manifest.displayName,
      importedAt: manifest.origin.importedAt,
      inspection,
      licenseSource: manifest.origin.licenseSource,
      slug: manifest.slug
    });
  } catch {
    return null;
  }
}

async function resolveLegacyPetSkinAssetPath(
  asset: string,
  skinDir: string,
  io: PetSkinIo
): Promise<string> {
  const assetPath = /^[a-z][a-z0-9+.-]*:/i.test(asset)
    ? fileURLToPath(new URL(asset))
    : path.resolve(skinDir, asset);
  const [resolvedSkinDir, resolvedAssetPath] = await Promise.all([
    io.realpath(skinDir),
    io.realpath(assetPath)
  ]);
  if (!isPathInside(resolvedSkinDir, resolvedAssetPath)) {
    throw new PetSkinError("unsafe-directory", "Legacy pet skin asset is outside its skin directory.");
  }
  return resolvedAssetPath;
}

interface AnimatedWebpInspection {
  frameCount: number;
  height: number;
  width: number;
}

function inspectLegacyAnimatedWebpContainer(bytes: Buffer): AnimatedWebpInspection | null {
  if (
    bytes.length < 30
    || bytes.toString("ascii", 0, 4) !== "RIFF"
    || bytes.readUInt32LE(4) + 8 !== bytes.length
    || bytes.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return null;
  }

  let offset = 12;
  let canvas: { width: number; height: number } | null = null;
  let frameCount = 0;
  let decodedPixels = 0;
  let sawAnimationHeader = false;
  while (offset < bytes.length) {
    const chunk = readWebpChunk(bytes, offset, bytes.length);
    if (!chunk) return null;

    if (chunk.type === "VP8X") {
      if (canvas || chunk.size !== 10 || bytes[chunk.dataStart + 1] !== 0
        || bytes[chunk.dataStart + 2] !== 0 || bytes[chunk.dataStart + 3] !== 0) {
        return null;
      }
      const width = readUint24Le(bytes, chunk.dataStart + 4) + 1;
      const height = readUint24Le(bytes, chunk.dataStart + 7) + 1;
      if (
        (bytes[chunk.dataStart] & 0x02) === 0
        || !hasBoundedImageDimensions(width, height)
      ) {
        return null;
      }
      canvas = { width, height };
    } else if (chunk.type === "ANIM") {
      if (!canvas || sawAnimationHeader || chunk.size !== 6) return null;
      sawAnimationHeader = true;
    } else if (chunk.type === "ANMF") {
      if (!canvas || !sawAnimationHeader || chunk.size < 29) return null;
      const frame = readAnimatedWebpFrame(bytes, chunk.dataStart, chunk.dataEnd, canvas);
      if (!frame) return null;
      frameCount += 1;
      decodedPixels += frame.width * frame.height;
      if (
        frameCount > MAX_PET_SKIN_ANIMATION_FRAMES
        || decodedPixels > MAX_DECODED_PET_SKIN_PIXELS
      ) {
        return null;
      }
    }

    offset = chunk.nextOffset;
  }

  return offset === bytes.length && canvas && sawAnimationHeader && frameCount > 0
    ? { ...canvas, frameCount }
    : null;
}

function readAnimatedWebpFrame(
  bytes: Buffer,
  start: number,
  end: number,
  canvas: { width: number; height: number }
): { width: number; height: number } | null {
  const x = readUint24Le(bytes, start) * 2;
  const y = readUint24Le(bytes, start + 3) * 2;
  const width = readUint24Le(bytes, start + 6) + 1;
  const height = readUint24Le(bytes, start + 9) + 1;
  const duration = readUint24Le(bytes, start + 12);
  if (
    !hasBoundedImageDimensions(width, height)
    || duration === 0
    || duration > MAX_PET_SKIN_FRAME_DURATION_MS
    || (bytes[start + 15] & 0xfc) !== 0
    || x + width > canvas.width
    || y + height > canvas.height
  ) {
    return null;
  }

  let offset = start + 16;
  let imageDimensions: { width: number; height: number } | null = null;
  while (offset < end) {
    const chunk = readWebpChunk(bytes, offset, end);
    if (!chunk) return null;
    if (chunk.type === "VP8L" || chunk.type === "VP8 ") {
      if (imageDimensions) return null;
      imageDimensions = readWebpFrameImageDimensions(bytes, chunk);
      if (!imageDimensions) return null;
    } else if (chunk.type !== "ALPH") {
      return null;
    }
    offset = chunk.nextOffset;
  }

  return offset === end
    && imageDimensions?.width === width
    && imageDimensions.height === height
    ? { width, height }
    : null;
}

interface WebpChunk {
  dataEnd: number;
  dataStart: number;
  nextOffset: number;
  size: number;
  type: string;
}

function readWebpChunk(bytes: Buffer, offset: number, boundary: number): WebpChunk | null {
  if (offset + 8 > boundary) return null;
  const size = bytes.readUInt32LE(offset + 4);
  const dataStart = offset + 8;
  const dataEnd = dataStart + size;
  const nextOffset = dataEnd + (size % 2);
  if (dataEnd < dataStart || nextOffset > boundary) return null;
  return {
    dataEnd,
    dataStart,
    nextOffset,
    size,
    type: bytes.toString("ascii", offset, offset + 4)
  };
}

function readWebpFrameImageDimensions(
  bytes: Buffer,
  chunk: WebpChunk
): { width: number; height: number } | null {
  if (chunk.type === "VP8L") {
    if (chunk.size < 5 || bytes[chunk.dataStart] !== 0x2f) return null;
    const bits = bytes.readUInt32LE(chunk.dataStart + 1);
    if ((bits >>> 29) !== 0) return null;
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1
    };
  }
  if (
    chunk.size < 10
    || bytes[chunk.dataStart + 3] !== 0x9d
    || bytes[chunk.dataStart + 4] !== 0x01
    || bytes[chunk.dataStart + 5] !== 0x2a
  ) {
    return null;
  }
  return {
    width: bytes.readUInt16LE(chunk.dataStart + 6) & 0x3fff,
    height: bytes.readUInt16LE(chunk.dataStart + 8) & 0x3fff
  };
}

function readUint24Le(bytes: Buffer, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function readPetSkinAssetExtension(asset: string): string {
  try {
    return path.extname(/^[a-z][a-z0-9+.-]*:/i.test(asset)
      ? fileURLToPath(new URL(asset))
      : asset).toLowerCase();
  } catch {
    return "";
  }
}

function isPathInside(parentPath: string, candidatePath: string): boolean {
  const relativePath = path.relative(parentPath, candidatePath);
  return relativePath.length > 0
    && !relativePath.startsWith(`..${path.sep}`)
    && relativePath !== ".."
    && !path.isAbsolute(relativePath);
}

function isMissingFileError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && (error as { code?: unknown }).code === "ENOENT";
}

function hasValidPetSkinFileContent(bytes: Buffer, extension: string): boolean {
  try {
    switch (extension) {
      case ".png":
        return isValidPng(bytes);
      case ".gif":
        return isValidGif(bytes);
      case ".jpg":
      case ".jpeg":
        return isValidJpeg(bytes);
      case ".svg":
        return isValidSvg(bytes);
      default:
        return false;
    }
  } catch {
    return false;
  }
}

interface PngHeader {
  bitDepth: number;
  colorType: number;
  height: number;
  interlaceMethod: number;
  width: number;
}

interface PngPass {
  rowBytes: number;
  rows: number;
}

function isValidPng(bytes: Buffer): boolean {
  if (bytes.length < 57 || !bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return false;
  }

  let offset = PNG_SIGNATURE.length;
  let header: PngHeader | undefined;
  let paletteEntries = 0;
  let sawIdat = false;
  let idatClosed = false;
  const idatChunks: Buffer[] = [];

  while (offset < bytes.length) {
    if (bytes.length - offset < 12) return false;
    const dataLength = bytes.readUInt32BE(offset);
    if (dataLength > bytes.length - offset - 12) return false;
    const typeStart = offset + 4;
    const dataStart = offset + 8;
    const dataEnd = dataStart + dataLength;
    const chunkEnd = dataEnd + 4;
    const typeBytes = bytes.subarray(typeStart, dataStart);
    if (!isPngChunkType(typeBytes)) return false;
    const type = typeBytes.toString("ascii");
    if (calculateCrc32(bytes.subarray(typeStart, dataEnd)) !== bytes.readUInt32BE(dataEnd)) {
      return false;
    }

    if (!header && type !== "IHDR") return false;
    if (type === "acTL" || type === "fcTL" || type === "fdAT") return false;
    switch (type) {
      case "IHDR": {
        if (header || offset !== PNG_SIGNATURE.length || dataLength !== 13) return false;
        const width = bytes.readUInt32BE(dataStart);
        const height = bytes.readUInt32BE(dataStart + 4);
        const bitDepth = bytes[dataStart + 8];
        const colorType = bytes[dataStart + 9];
        const compressionMethod = bytes[dataStart + 10];
        const filterMethod = bytes[dataStart + 11];
        const interlaceMethod = bytes[dataStart + 12];
        if (
          !hasBoundedImageDimensions(width, height)
          || !isValidPngBitDepth(bitDepth, colorType)
          || compressionMethod !== 0
          || filterMethod !== 0
          || (interlaceMethod !== 0 && interlaceMethod !== 1)
        ) {
          return false;
        }
        header = { bitDepth, colorType, height, interlaceMethod, width };
        break;
      }
      case "PLTE": {
        if (
          !header
          || sawIdat
          || paletteEntries > 0
          || dataLength < 3
          || dataLength > 768
          || dataLength % 3 !== 0
          || header.colorType === 0
          || header.colorType === 4
        ) {
          return false;
        }
        paletteEntries = dataLength / 3;
        if (header.colorType === 3 && paletteEntries > 2 ** header.bitDepth) return false;
        break;
      }
      case "IDAT":
        if (!header || idatClosed || (header.colorType === 3 && paletteEntries === 0)) {
          return false;
        }
        sawIdat = true;
        idatChunks.push(bytes.subarray(dataStart, dataEnd));
        break;
      case "IEND":
        if (!header || !sawIdat || dataLength !== 0 || chunkEnd !== bytes.length) return false;
        return validatePngImageData(header, idatChunks);
      default:
        if (isCriticalPngChunk(typeBytes)) return false;
        if (sawIdat) idatClosed = true;
        break;
    }

    offset = chunkEnd;
  }

  return false;
}

function validatePngImageData(header: PngHeader, chunks: Buffer[]): boolean {
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as const)[header.colorType as 0];
  if (!channels) return false;
  const layout = createPngDecodeLayout(
    header.width,
    header.height,
    channels * header.bitDepth,
    header.interlaceMethod
  );
  if (!layout || layout.expectedLength > MAX_DECODED_PET_SKIN_BYTES) return false;
  const compressed = Buffer.concat(chunks);
  if (compressed.length === 0) return false;

  try {
    const result = inflateSync(compressed, {
      info: true,
      maxOutputLength: layout.expectedLength
    } as Parameters<typeof inflateSync>[1]) as unknown as {
      buffer: Buffer;
      engine: { bytesWritten: number };
    };
    if (result.engine.bytesWritten !== compressed.length) return false;
    const decoded = result.buffer;
    if (decoded.length !== layout.expectedLength) return false;
    let offset = 0;
    for (const pass of layout.passes) {
      for (let row = 0; row < pass.rows; row += 1) {
        if (decoded[offset] > 4) return false;
        offset += 1 + pass.rowBytes;
      }
    }
    return offset === decoded.length;
  } catch {
    return false;
  }
}

function createPngDecodeLayout(
  width: number,
  height: number,
  bitsPerPixel: number,
  interlaceMethod: number
): { expectedLength: number; passes: PngPass[] } | null {
  const passSpecs = interlaceMethod === 0
    ? [[0, 0, 1, 1]]
    : [
        [0, 0, 8, 8],
        [4, 0, 8, 8],
        [0, 4, 4, 8],
        [2, 0, 4, 4],
        [0, 2, 2, 4],
        [1, 0, 2, 2],
        [0, 1, 1, 2]
      ];
  const passes: PngPass[] = [];
  let expectedLength = 0;

  for (const [startX, startY, stepX, stepY] of passSpecs) {
    const passWidth = width <= startX ? 0 : Math.ceil((width - startX) / stepX);
    const passHeight = height <= startY ? 0 : Math.ceil((height - startY) / stepY);
    if (passWidth === 0 || passHeight === 0) continue;
    const rowBytes = Math.ceil((passWidth * bitsPerPixel) / 8);
    const passLength = passHeight * (1 + rowBytes);
    if (!Number.isSafeInteger(passLength) || passLength > MAX_DECODED_PET_SKIN_BYTES) {
      return null;
    }
    expectedLength += passLength;
    if (expectedLength > MAX_DECODED_PET_SKIN_BYTES) return null;
    passes.push({ rowBytes, rows: passHeight });
  }

  return passes.length > 0 ? { expectedLength, passes } : null;
}

function isPngChunkType(typeBytes: Buffer): boolean {
  return typeBytes.length === 4
    && [...typeBytes].every((byte) =>
      (byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a)
    )
    && (typeBytes[2] & 0x20) === 0;
}

function isCriticalPngChunk(typeBytes: Buffer): boolean {
  return (typeBytes[0] & 0x20) === 0;
}

function isValidPngBitDepth(bitDepth: number, colorType: number): boolean {
  switch (colorType) {
    case 0:
      return [1, 2, 4, 8, 16].includes(bitDepth);
    case 2:
    case 4:
    case 6:
      return bitDepth === 8 || bitDepth === 16;
    case 3:
      return [1, 2, 4, 8].includes(bitDepth);
    default:
      return false;
  }
}

function isValidGif(bytes: Buffer): boolean {
  if (bytes.length < 20) return false;
  const version = bytes.subarray(0, 6).toString("ascii");
  if (version !== "GIF87a" && version !== "GIF89a") return false;
  const canvasWidth = bytes.readUInt16LE(6);
  const canvasHeight = bytes.readUInt16LE(8);
  if (!hasBoundedImageDimensions(canvasWidth, canvasHeight)) return false;

  const logicalPacked = bytes[10];
  const globalPaletteEntries = logicalPacked & 0x80
    ? 1 << ((logicalPacked & 0x07) + 1)
    : 0;
  let offset = 13 + globalPaletteEntries * 3;
  if (offset > bytes.length) return false;
  if (globalPaletteEntries > 0 && bytes[11] >= globalPaletteEntries) return false;
  let imageCount = 0;
  let decodedPixelCount = 0;

  while (offset < bytes.length) {
    const introducer = bytes[offset++];
    if (introducer === 0x3b) {
      return imageCount > 0 && offset === bytes.length;
    }
    if (introducer === 0x21) {
      if (offset >= bytes.length) return false;
      const extensionLabel = bytes[offset++];
      if (extensionLabel === 0xf9) {
        if (offset + 6 > bytes.length || bytes[offset] !== 4 || bytes[offset + 5] !== 0) {
          return false;
        }
        if ((bytes[offset + 1] & 0xe0) !== 0) return false;
        offset += 6;
        continue;
      }
      if (extensionLabel === 0x01 || extensionLabel === 0xff) {
        const expectedBlockLength = extensionLabel === 0x01 ? 12 : 11;
        if (offset >= bytes.length || bytes[offset++] !== expectedBlockLength) return false;
        if (offset + expectedBlockLength > bytes.length) return false;
        offset += expectedBlockLength;
      }
      const extensionData = readGifSubBlocks(bytes, offset);
      if (!extensionData) return false;
      offset = extensionData.endOffset;
      continue;
    }
    if (introducer !== 0x2c || offset + 9 > bytes.length) return false;

    const left = bytes.readUInt16LE(offset);
    const top = bytes.readUInt16LE(offset + 2);
    const width = bytes.readUInt16LE(offset + 4);
    const height = bytes.readUInt16LE(offset + 6);
    const imagePacked = bytes[offset + 8];
    offset += 9;
    if (
      !hasBoundedImageDimensions(width, height)
      || left + width > canvasWidth
      || top + height > canvasHeight
      || (imagePacked & 0x18) !== 0
    ) {
      return false;
    }
    if (imageCount >= MAX_PET_SKIN_ANIMATION_FRAMES) return false;
    // Chromium composites each GIF image onto the logical canvas, even when an
    // incremental frame only updates a tiny rectangle. Charge that full canvas
    // cost so small delta frames cannot bypass the decoded-animation budget.
    const framePixelCount = canvasWidth * canvasHeight;
    if (decodedPixelCount > MAX_DECODED_PET_SKIN_PIXELS - framePixelCount) {
      return false;
    }
    decodedPixelCount += framePixelCount;
    const localPaletteEntries = imagePacked & 0x80
      ? 1 << ((imagePacked & 0x07) + 1)
      : 0;
    const paletteEntries = localPaletteEntries || globalPaletteEntries;
    if (paletteEntries === 0) return false;
    offset += localPaletteEntries * 3;
    if (offset >= bytes.length) return false;
    const minimumCodeSize = bytes[offset++];
    if (minimumCodeSize < 2 || minimumCodeSize > 8) return false;
    const imageData = readGifSubBlocks(bytes, offset);
    if (!imageData || imageData.data.length === 0) return false;
    if (!isValidGifLzw(imageData.data, minimumCodeSize, width * height, paletteEntries)) {
      return false;
    }
    offset = imageData.endOffset;
    imageCount += 1;
  }

  return false;
}

function readGifSubBlocks(
  bytes: Buffer,
  startOffset: number
): { data: Buffer; endOffset: number } | null {
  const chunks: Buffer[] = [];
  let offset = startOffset;
  while (offset < bytes.length) {
    const blockLength = bytes[offset++];
    if (blockLength === 0) return { data: Buffer.concat(chunks), endOffset: offset };
    if (offset + blockLength > bytes.length) return null;
    chunks.push(bytes.subarray(offset, offset + blockLength));
    offset += blockLength;
  }
  return null;
}

function isValidGifLzw(
  data: Buffer,
  minimumCodeSize: number,
  expectedPixels: number,
  paletteEntries: number
): boolean {
  const clearCode = 1 << minimumCodeSize;
  const endCode = clearCode + 1;
  const lengths = new Uint32Array(4_096);
  const firstValues = new Uint16Array(4_096);
  for (let index = 0; index < clearCode; index += 1) {
    lengths[index] = 1;
    firstValues[index] = index;
  }

  let bitOffset = 0;
  let codeSize = minimumCodeSize + 1;
  let nextCode = endCode + 1;
  let previousLength = 0;
  let previousFirst = 0;
  let hasPrevious = false;
  let sawInitialClear = false;
  let outputPixels = 0;

  const readCode = (): number | null => {
    if (bitOffset + codeSize > data.length * 8) return null;
    let code = 0;
    for (let bit = 0; bit < codeSize; bit += 1) {
      const absoluteBit = bitOffset + bit;
      code |= ((data[absoluteBit >>> 3] >>> (absoluteBit & 7)) & 1) << bit;
    }
    bitOffset += codeSize;
    return code;
  };

  while (true) {
    const code = readCode();
    if (code === null) return false;
    if (!sawInitialClear) {
      if (code !== clearCode) return false;
      sawInitialClear = true;
      continue;
    }
    if (code === clearCode) {
      codeSize = minimumCodeSize + 1;
      nextCode = endCode + 1;
      hasPrevious = false;
      continue;
    }
    if (code === endCode) return outputPixels === expectedPixels;

    let currentLength: number;
    let currentFirst: number;
    if (code < clearCode) {
      if (code >= paletteEntries) return false;
      currentLength = 1;
      currentFirst = code;
    } else if (code < nextCode && lengths[code] > 0) {
      currentLength = lengths[code];
      currentFirst = firstValues[code];
    } else if (code === nextCode && hasPrevious) {
      currentLength = previousLength + 1;
      currentFirst = previousFirst;
    } else {
      return false;
    }

    outputPixels += currentLength;
    if (outputPixels > expectedPixels) return false;
    if (hasPrevious && nextCode < 4_096) {
      lengths[nextCode] = previousLength + 1;
      firstValues[nextCode] = previousFirst;
      nextCode += 1;
      if (nextCode === 1 << codeSize && codeSize < 12) codeSize += 1;
    }
    previousLength = currentLength;
    previousFirst = currentFirst;
    hasPrevious = true;
  }
}

interface JpegFrameComponent {
  horizontalSampling: number;
  identifier: number;
  quantizationTableId: number;
  verticalSampling: number;
}

interface JpegFrame {
  components: JpegFrameComponent[];
  height: number;
  width: number;
}

interface JpegHuffmanTable {
  codesByLength: Array<Map<number, number> | undefined>;
}

interface JpegScanComponent {
  acTable: JpegHuffmanTable;
  dcTable: JpegHuffmanTable;
  frameComponent: JpegFrameComponent;
}

interface JpegEntropySegments {
  nextMarkerOffset: number;
  restartMarkers: number[];
  segments: Buffer[];
}

function isValidJpeg(bytes: Buffer): boolean {
  if (bytes.length < 20 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  const quantizationTables = new Set<number>();
  const huffmanTables = new Map<string, JpegHuffmanTable>();
  let frame: JpegFrame | undefined;
  let restartInterval = 0;
  let sawScan = false;
  let offset = 2;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) return false;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return false;
    const marker = bytes[offset++];
    if (marker === 0x00 || marker === 0xd8) return false;
    if (marker === 0xd9) {
      return sawScan && frame !== undefined && offset === bytes.length;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) return false;
    if (offset + 2 > bytes.length) return false;
    const segmentLength = bytes.readUInt16BE(offset);
    if (segmentLength < 2 || segmentLength > bytes.length - offset) return false;
    const dataStart = offset + 2;
    const dataEnd = offset + segmentLength;

    if (marker === 0xc0) {
      if (frame || sawScan) return false;
      frame = parseJpegFrame(bytes, dataStart, dataEnd) ?? undefined;
      if (!frame) return false;
    } else if (isJpegStartOfFrame(marker)) {
      return false;
    } else if (marker === 0xdb) {
      if (!parseJpegQuantizationTables(bytes, dataStart, dataEnd, quantizationTables)) {
        return false;
      }
    } else if (marker === 0xc4) {
      if (!parseJpegHuffmanTables(bytes, dataStart, dataEnd, huffmanTables)) return false;
    } else if (marker === 0xdd) {
      if (segmentLength !== 4) return false;
      restartInterval = bytes.readUInt16BE(dataStart);
    } else if (marker === 0xda) {
      if (!frame || sawScan) return false;
      const scanComponents = parseJpegScanComponents(
        bytes,
        dataStart,
        dataEnd,
        frame,
        huffmanTables
      );
      if (
        !scanComponents
        || frame.components.some((component) =>
          !quantizationTables.has(component.quantizationTableId)
        )
      ) {
        return false;
      }
      const entropy = parseJpegEntropySegments(bytes, dataEnd);
      if (!entropy || !decodeJpegEntropyScan(
        entropy,
        frame,
        scanComponents,
        restartInterval
      )) {
        return false;
      }
      sawScan = true;
      offset = entropy.nextMarkerOffset;
      continue;
    } else if (!((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe)) {
      return false;
    }

    offset = dataEnd;
  }

  return false;
}

function isJpegStartOfFrame(marker: number): boolean {
  return [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]
    .includes(marker);
}

function parseJpegFrame(bytes: Buffer, start: number, end: number): JpegFrame | null {
  if (end - start < 9 || bytes[start] !== 8) return null;
  const height = bytes.readUInt16BE(start + 1);
  const width = bytes.readUInt16BE(start + 3);
  const componentCount = bytes[start + 5];
  if (
    !hasBoundedImageDimensions(width, height)
    || componentCount < 1
    || componentCount > 4
    || end - start !== 6 + componentCount * 3
  ) {
    return null;
  }
  const identifiers = new Set<number>();
  const components: JpegFrameComponent[] = [];
  let blocksPerMcu = 0;
  for (let index = 0; index < componentCount; index += 1) {
    const componentOffset = start + 6 + index * 3;
    const identifier = bytes[componentOffset];
    const sampling = bytes[componentOffset + 1];
    const horizontalSampling = sampling >>> 4;
    const verticalSampling = sampling & 0x0f;
    const quantizationTableId = bytes[componentOffset + 2];
    if (
      identifiers.has(identifier)
      || horizontalSampling < 1
      || horizontalSampling > 4
      || verticalSampling < 1
      || verticalSampling > 4
      || quantizationTableId > 3
    ) {
      return null;
    }
    blocksPerMcu += horizontalSampling * verticalSampling;
    identifiers.add(identifier);
    components.push({
      horizontalSampling,
      identifier,
      quantizationTableId,
      verticalSampling
    });
  }
  return blocksPerMcu <= 10 ? { components, height, width } : null;
}

function parseJpegQuantizationTables(
  bytes: Buffer,
  start: number,
  end: number,
  tables: Set<number>
): boolean {
  let offset = start;
  const parsedTableIds: number[] = [];
  while (offset < end) {
    const tableInfo = bytes[offset++];
    const precision = tableInfo >>> 4;
    const tableId = tableInfo & 0x0f;
    if (precision !== 0 || tableId > 3 || offset + 64 > end) return false;
    for (let index = 0; index < 64; index += 1) {
      if (bytes[offset + index] === 0) return false;
    }
    offset += 64;
    parsedTableIds.push(tableId);
  }
  if (offset !== end || parsedTableIds.length === 0) return false;
  for (const tableId of parsedTableIds) tables.add(tableId);
  return true;
}

function parseJpegHuffmanTables(
  bytes: Buffer,
  start: number,
  end: number,
  tables: Map<string, JpegHuffmanTable>
): boolean {
  let offset = start;
  const parsedTables: Array<[string, JpegHuffmanTable]> = [];
  while (offset < end) {
    if (offset + 17 > end) return false;
    const tableInfo = bytes[offset++];
    const tableClass = tableInfo >>> 4;
    const tableId = tableInfo & 0x0f;
    if (tableClass > 1 || tableId > 3) return false;
    const codeCounts = Array.from(bytes.subarray(offset, offset + 16));
    offset += 16;
    const symbolCount = codeCounts.reduce((sum, count) => sum + count, 0);
    if (symbolCount === 0 || symbolCount > 256 || offset + symbolCount > end) return false;
    const symbols = bytes.subarray(offset, offset + symbolCount);
    offset += symbolCount;
    const table = createJpegHuffmanTable(codeCounts, symbols, tableClass);
    if (!table) return false;
    parsedTables.push([createJpegHuffmanTableKey(tableClass, tableId), table]);
  }
  if (offset !== end || parsedTables.length === 0) return false;
  for (const [key, table] of parsedTables) tables.set(key, table);
  return true;
}

function createJpegHuffmanTable(
  codeCounts: number[],
  symbols: Buffer,
  tableClass: number
): JpegHuffmanTable | null {
  const codesByLength: Array<Map<number, number> | undefined> = Array.from({ length: 17 });
  const seenSymbols = new Set<number>();
  let code = 0;
  let symbolOffset = 0;
  for (let length = 1; length <= 16; length += 1) {
    const count = codeCounts[length - 1];
    if (code + count > 1 << length) return null;
    if (count > 0) codesByLength[length] = new Map<number, number>();
    for (let index = 0; index < count; index += 1) {
      const symbol = symbols[symbolOffset++];
      const size = symbol & 0x0f;
      if (
        seenSymbols.has(symbol)
        || (tableClass === 0 && symbol > 11)
        || (tableClass === 1 && (size > 10 || (size === 0 && symbol !== 0 && symbol !== 0xf0)))
        || code + index === (1 << length) - 1
      ) {
        return null;
      }
      seenSymbols.add(symbol);
      codesByLength[length]?.set(code + index, symbol);
    }
    code = (code + count) << 1;
  }
  return symbolOffset === symbols.length ? { codesByLength } : null;
}

function createJpegHuffmanTableKey(tableClass: number, tableId: number): string {
  return `${tableClass}:${tableId}`;
}

function parseJpegScanComponents(
  bytes: Buffer,
  start: number,
  end: number,
  frame: JpegFrame,
  huffmanTables: Map<string, JpegHuffmanTable>
): JpegScanComponent[] | null {
  if (end - start < 6) return null;
  const componentCount = bytes[start];
  if (
    componentCount !== frame.components.length
    || componentCount < 1
    || end - start !== 4 + componentCount * 2
    || bytes[end - 3] !== 0
    || bytes[end - 2] !== 63
    || bytes[end - 1] !== 0
  ) {
    return null;
  }
  const frameComponentsById = new Map(
    frame.components.map((component) => [component.identifier, component])
  );
  const identifiers = new Set<number>();
  const scanComponents: JpegScanComponent[] = [];
  for (let index = 0; index < componentCount; index += 1) {
    const componentOffset = start + 1 + index * 2;
    const identifier = bytes[componentOffset];
    const tableSelectors = bytes[componentOffset + 1];
    const dcTableId = tableSelectors >>> 4;
    const acTableId = tableSelectors & 0x0f;
    const frameComponent = frameComponentsById.get(identifier);
    const dcTable = huffmanTables.get(createJpegHuffmanTableKey(0, dcTableId));
    const acTable = huffmanTables.get(createJpegHuffmanTableKey(1, acTableId));
    if (
      identifiers.has(identifier)
      || dcTableId > 3
      || acTableId > 3
      || !frameComponent
      || !dcTable
      || !acTable
    ) {
      return null;
    }
    identifiers.add(identifier);
    scanComponents.push({ acTable, dcTable, frameComponent });
  }
  return scanComponents;
}

function parseJpegEntropySegments(bytes: Buffer, start: number): JpegEntropySegments | null {
  const restartMarkers: number[] = [];
  const segments: Buffer[] = [];
  const decodedBytes = Buffer.allocUnsafe(bytes.length - start);
  let decodedLength = 0;
  let segmentStart = 0;
  let offset = start;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      decodedBytes[decodedLength++] = bytes[offset++];
      continue;
    }
    const markerOffset = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return null;
    const marker = bytes[offset];
    if (marker === 0x00) {
      if (offset !== markerOffset + 1) return null;
      decodedBytes[decodedLength++] = 0xff;
      offset += 1;
      continue;
    }
    if (marker >= 0xd0 && marker <= 0xd7) {
      segments.push(decodedBytes.subarray(segmentStart, decodedLength));
      segmentStart = decodedLength;
      restartMarkers.push(marker);
      offset += 1;
      continue;
    }
    segments.push(decodedBytes.subarray(segmentStart, decodedLength));
    return { nextMarkerOffset: markerOffset, restartMarkers, segments };
  }
  return null;
}

function decodeJpegEntropyScan(
  entropy: JpegEntropySegments,
  frame: JpegFrame,
  scanComponents: JpegScanComponent[],
  restartInterval: number
): boolean {
  const maximumHorizontalSampling = Math.max(
    ...frame.components.map((component) => component.horizontalSampling)
  );
  const maximumVerticalSampling = Math.max(
    ...frame.components.map((component) => component.verticalSampling)
  );
  const singleComponentScan = scanComponents.length === 1;
  const mcuColumns = singleComponentScan
    ? Math.ceil(frame.width / 8)
    : Math.ceil(frame.width / (8 * maximumHorizontalSampling));
  const mcuRows = singleComponentScan
    ? Math.ceil(frame.height / 8)
    : Math.ceil(frame.height / (8 * maximumVerticalSampling));
  const mcuCount = mcuColumns * mcuRows;
  const blocksPerMcu = singleComponentScan
    ? 1
    : scanComponents.reduce(
        (sum, component) => sum
          + component.frameComponent.horizontalSampling * component.frameComponent.verticalSampling,
        0
      );
  if (
    !Number.isSafeInteger(mcuCount * blocksPerMcu)
    || mcuCount * blocksPerMcu > MAX_DECODED_PET_SKIN_BYTES / 64
  ) {
    return false;
  }

  const expectedRestartMarkers = restartInterval === 0
    ? 0
    : Math.floor((mcuCount - 1) / restartInterval);
  if (
    entropy.restartMarkers.length !== expectedRestartMarkers
    || entropy.segments.length !== expectedRestartMarkers + 1
  ) {
    return false;
  }
  for (let index = 0; index < entropy.restartMarkers.length; index += 1) {
    if (entropy.restartMarkers[index] !== 0xd0 + (index % 8)) return false;
  }

  let decodedMcus = 0;
  for (const segment of entropy.segments) {
    const segmentMcuCount = restartInterval === 0
      ? mcuCount
      : Math.min(restartInterval, mcuCount - decodedMcus);
    if (!decodeJpegEntropySegment(segment, segmentMcuCount, scanComponents)) return false;
    decodedMcus += segmentMcuCount;
  }
  return decodedMcus === mcuCount;
}

function decodeJpegEntropySegment(
  bytes: Buffer,
  mcuCount: number,
  scanComponents: JpegScanComponent[]
): boolean {
  let bitOffset = 0;
  const readBits = (count: number): number | null => {
    if (bitOffset + count > bytes.length * 8) return null;
    let value = 0;
    for (let index = 0; index < count; index += 1) {
      value = (value << 1) | ((bytes[bitOffset >>> 3] >>> (7 - (bitOffset & 7))) & 1);
      bitOffset += 1;
    }
    return value;
  };
  const readHuffmanSymbol = (table: JpegHuffmanTable): number | null => {
    let code = 0;
    for (let length = 1; length <= 16; length += 1) {
      const bit = readBits(1);
      if (bit === null) return null;
      code = (code << 1) | bit;
      const symbol = table.codesByLength[length]?.get(code);
      if (symbol !== undefined) return symbol;
    }
    return null;
  };

  for (let mcu = 0; mcu < mcuCount; mcu += 1) {
    for (const scanComponent of scanComponents) {
      const blockCount = scanComponents.length === 1
        ? 1
        : scanComponent.frameComponent.horizontalSampling
          * scanComponent.frameComponent.verticalSampling;
      for (let block = 0; block < blockCount; block += 1) {
        const dcSize = readHuffmanSymbol(scanComponent.dcTable);
        if (dcSize === null || readBits(dcSize) === null) return false;
        let coefficientIndex = 1;
        while (coefficientIndex < 64) {
          const symbol = readHuffmanSymbol(scanComponent.acTable);
          if (symbol === null) return false;
          if (symbol === 0) break;
          if (symbol === 0xf0) {
            coefficientIndex += 16;
            if (coefficientIndex > 64) return false;
            continue;
          }
          const zeroRun = symbol >>> 4;
          const size = symbol & 0x0f;
          coefficientIndex += zeroRun;
          if (coefficientIndex >= 64 || readBits(size) === null) return false;
          coefficientIndex += 1;
        }
      }
    }
  }

  const remainingBits = bytes.length * 8 - bitOffset;
  if (remainingBits >= 8) return false;
  while (bitOffset < bytes.length * 8) {
    if (readBits(1) !== 1) return false;
  }
  return true;
}

interface ParsedSvgTag {
  attributes: Map<string, string>;
  endOffset: number;
  name: string;
  selfClosing: boolean;
}

function isValidSvg(bytes: Buffer): boolean {
  let source: string;
  try {
    source = UTF8_DECODER.decode(bytes);
  } catch {
    return false;
  }
  if (source.charCodeAt(0) === 0xfeff) source = source.slice(1);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(source)) return false;

  let offset = 0;
  let sawXmlDeclaration = false;
  let sawRoot = false;
  let rootClosed = false;
  const stack: string[] = [];

  while (offset < source.length) {
    if (source[offset] !== "<") {
      const nextTag = source.indexOf("<", offset);
      const end = nextTag === -1 ? source.length : nextTag;
      const text = source.slice(offset, end);
      if ((stack.length === 0 && text.trim() !== "") || !hasValidXmlEntities(text)) return false;
      offset = end;
      continue;
    }
    if (source.startsWith("<!--", offset)) {
      const commentEnd = source.indexOf("-->", offset + 4);
      if (commentEnd === -1 || source.slice(offset + 4, commentEnd).includes("--")) return false;
      offset = commentEnd + 3;
      continue;
    }
    if (source.startsWith("<?", offset)) {
      const instructionEnd = source.indexOf("?>", offset + 2);
      if (
        instructionEnd === -1
        || sawRoot
        || sawXmlDeclaration
        || !/^<\?xml\s+[\s\S]*\?>$/.test(source.slice(offset, instructionEnd + 2))
      ) {
        return false;
      }
      sawXmlDeclaration = true;
      offset = instructionEnd + 2;
      continue;
    }
    if (source.startsWith("<!", offset)) return false;
    if (source.startsWith("</", offset)) {
      const closingTag = parseSvgClosingTag(source, offset);
      if (!closingTag || stack.at(-1) !== closingTag.name) return false;
      stack.pop();
      offset = closingTag.endOffset;
      if (stack.length === 0) rootClosed = true;
      continue;
    }

    if (rootClosed) return false;
    const tag = parseSvgOpeningTag(source, offset);
    if (!tag || hasActiveSvgContent(tag)) return false;
    if (!sawRoot) {
      if (tag.name !== "svg" || !hasBoundedSvgDimensions(tag.attributes)) return false;
      sawRoot = true;
    } else if (stack.length === 0) {
      return false;
    }
    offset = tag.endOffset;
    if (tag.selfClosing) {
      if (stack.length === 0) rootClosed = true;
    } else {
      stack.push(tag.name);
    }
  }

  return sawRoot && rootClosed && stack.length === 0;
}

function parseSvgOpeningTag(source: string, start: number): ParsedSvgTag | null {
  let offset = start + 1;
  const nameStart = offset;
  while (offset < source.length && isXmlNameCharacter(source[offset], offset === nameStart)) {
    offset += 1;
  }
  if (offset === nameStart) return null;
  const name = source.slice(nameStart, offset);
  const attributes = new Map<string, string>();

  while (offset < source.length) {
    while (isXmlWhitespace(source[offset])) offset += 1;
    if (source[offset] === ">") {
      return { attributes, endOffset: offset + 1, name, selfClosing: false };
    }
    if (source[offset] === "/" && source[offset + 1] === ">") {
      return { attributes, endOffset: offset + 2, name, selfClosing: true };
    }
    const attributeStart = offset;
    while (
      offset < source.length
      && isXmlNameCharacter(source[offset], offset === attributeStart)
    ) {
      offset += 1;
    }
    if (offset === attributeStart) return null;
    const attributeName = source.slice(attributeStart, offset);
    if (attributes.has(attributeName)) return null;
    while (isXmlWhitespace(source[offset])) offset += 1;
    if (source[offset++] !== "=") return null;
    while (isXmlWhitespace(source[offset])) offset += 1;
    const quote = source[offset++];
    if (quote !== '"' && quote !== "'") return null;
    const valueStart = offset;
    while (offset < source.length && source[offset] !== quote) {
      if (source[offset] === "<") return null;
      offset += 1;
    }
    if (offset >= source.length) return null;
    const value = source.slice(valueStart, offset++);
    if (!hasValidXmlEntities(value)) return null;
    attributes.set(attributeName, value);
  }
  return null;
}

function parseSvgClosingTag(
  source: string,
  start: number
): { endOffset: number; name: string } | null {
  let offset = start + 2;
  const nameStart = offset;
  while (offset < source.length && isXmlNameCharacter(source[offset], offset === nameStart)) {
    offset += 1;
  }
  if (offset === nameStart) return null;
  const name = source.slice(nameStart, offset);
  while (isXmlWhitespace(source[offset])) offset += 1;
  return source[offset] === ">" ? { endOffset: offset + 1, name } : null;
}

function hasActiveSvgContent(tag: ParsedSvgTag): boolean {
  const localName = tag.name.toLowerCase().split(":").at(-1) ?? "";
  if ([
    "script",
    "foreignobject",
    "iframe",
    "object",
    "embed",
    "image",
    "use",
    "style",
    "audio",
    "video"
  ].includes(localName)) {
    return true;
  }
  for (const [name, rawValue] of tag.attributes) {
    const normalizedName = name.toLowerCase();
    const normalizedValue = decodeXmlEntities(rawValue).toLowerCase();
    if (normalizedName === "xmlns" || normalizedName.startsWith("xmlns:")) continue;
    if (
      normalizedName.startsWith("on")
      || normalizedName === "href"
      || normalizedName.endsWith(":href")
      || normalizedName === "style"
      || /url\s*\(|@import|javascript\s*:|data\s*:|file\s*:|https?\s*:/.test(normalizedValue)
    ) {
      return true;
    }
  }
  return false;
}

function hasBoundedSvgDimensions(attributes: Map<string, string>): boolean {
  const widthSource = attributes.get("width");
  const heightSource = attributes.get("height");
  const width = widthSource === undefined ? undefined : parseSvgLength(widthSource);
  const height = heightSource === undefined ? undefined : parseSvgLength(heightSource);
  if (width === null || height === null) return false;
  if (width !== undefined && height !== undefined) {
    if (!hasBoundedImageDimensions(width, height)) return false;
  } else if ((widthSource && !widthSource.trim().endsWith("%")) || (heightSource && !heightSource.trim().endsWith("%"))) {
    return false;
  }

  const viewBoxSource = attributes.get("viewBox");
  if (!viewBoxSource) return width !== undefined && height !== undefined;
  const viewBox = viewBoxSource.trim().split(/[\s,]+/).map(Number);
  return viewBox.length === 4
    && viewBox.every(Number.isFinite)
    && hasBoundedImageDimensions(viewBox[2], viewBox[3]);
}

function parseSvgLength(source: string): number | null | undefined {
  const normalized = source.trim();
  if (normalized.endsWith("%")) return undefined;
  const match = /^([+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in)?$/i
    .exec(normalized);
  if (!match) return null;
  const multipliers: Record<string, number> = {
    "": 1,
    cm: 96 / 2.54,
    in: 96,
    mm: 96 / 25.4,
    pc: 16,
    pt: 96 / 72,
    px: 1
  };
  const value = Number(match[1]) * multipliers[(match[2] ?? "").toLowerCase()];
  return Number.isFinite(value) && value > 0 ? value : null;
}

function hasValidXmlEntities(source: string): boolean {
  for (let offset = source.indexOf("&"); offset !== -1; offset = source.indexOf("&", offset + 1)) {
    const end = source.indexOf(";", offset + 1);
    if (end === -1 || !/^(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+)$/i.test(source.slice(offset + 1, end))) {
      return false;
    }
    offset = end;
  }
  return true;
}

function decodeXmlEntities(source: string): string {
  return source.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (_match, entity: string) => {
    switch (entity.toLowerCase()) {
      case "amp": return "&";
      case "lt": return "<";
      case "gt": return ">";
      case "quot": return '"';
      case "apos": return "'";
      default: {
        const codePoint = entity[1].toLowerCase() === "x"
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
        return Number.isSafeInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
          ? String.fromCodePoint(codePoint)
          : "";
      }
    }
  });
}

function isXmlWhitespace(value: string | undefined): boolean {
  return value === " " || value === "\t" || value === "\n" || value === "\r";
}

function isXmlNameCharacter(value: string | undefined, first: boolean): boolean {
  if (!value) return false;
  return first ? /[A-Za-z_:]/.test(value) : /[A-Za-z0-9_.:-]/.test(value);
}

function hasBoundedImageDimensions(width: number, height: number): boolean {
  return Number.isInteger(width)
    && Number.isInteger(height)
    && width > 0
    && height > 0
    && width <= MAX_PET_SKIN_FRAME_DIMENSION
    && height <= MAX_PET_SKIN_FRAME_DIMENSION
    && width * height <= MAX_PET_SKIN_PIXELS;
}

function calculateCrc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const CRC32_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return crc >>> 0;
});

async function ensurePetSkinDirectoryIsContained(
  homeDir: string,
  skinDir: string,
  io: PetSkinIo
): Promise<void> {
  const resolvedHomeDir = await io.realpath(homeDir);
  const resolvedSkinsRoot = await ensurePetSkinsRootPath(homeDir, { io });
  const resolvedSkinDir = await ensureDirectoryPathInsideHome(
    homeDir,
    skinDir,
    resolvedHomeDir,
    io
  );
  if (!isPathInside(resolvedSkinsRoot, resolvedSkinDir)) {
    throw new PetSkinError(
      "unsafe-directory",
      "Pet skin directory resolves outside the pet skins root."
    );
  }
}

async function ensureDirectoryPathInsideHome(
  homeDir: string,
  targetPath: string,
  resolvedHomeDir: string,
  io: PetSkinIo
): Promise<string> {
  const lexicalHomeDir = path.resolve(homeDir);
  const lexicalTargetPath = path.resolve(targetPath);
  const relativePath = path.relative(lexicalHomeDir, lexicalTargetPath);
  if (
    relativePath === ""
    || relativePath === ".."
    || relativePath.startsWith(`..${path.sep}`)
    || path.isAbsolute(relativePath)
  ) {
    throw new PetSkinError("unsafe-directory", "Pet skin directory is outside the home directory.");
  }

  let currentPath = lexicalHomeDir;
  let resolvedCurrentPath = resolvedHomeDir;
  for (const component of relativePath.split(path.sep)) {
    const nextPath = path.join(currentPath, component);
    let resolvedNextPath: string;
    try {
      resolvedNextPath = await io.realpath(nextPath);
    } catch (error) {
      if (!isMissingFileError(error)) throw error;
      // The parent was already resolved and bounded before this single level is
      // created, so an outer symlink cannot make mkdir populate an external tree.
      if (
        resolvedCurrentPath !== resolvedHomeDir
        && !isPathInside(resolvedHomeDir, resolvedCurrentPath)
      ) {
        throw new PetSkinError(
          "unsafe-directory",
          "Pet skin directory resolves outside the home directory."
        );
      }
      await io.mkdir(nextPath);
      resolvedNextPath = await io.realpath(nextPath);
    }
    if (!isPathInside(resolvedHomeDir, resolvedNextPath)) {
      throw new PetSkinError(
        "unsafe-directory",
        "Pet skin directory resolves outside the home directory."
      );
    }
    currentPath = nextPath;
    resolvedCurrentPath = resolvedNextPath;
  }
  return resolvedCurrentPath;
}

async function assertExistingPetSkinDirectoryIsContained(
  homeDir: string,
  skinDir: string,
  io: PetSkinIo
): Promise<void> {
  const skinsRoot = createPetSkinsRootPath(homeDir);
  const [resolvedHomeDir, resolvedSkinsRoot, resolvedSkinDir] = await Promise.all([
    io.realpath(homeDir),
    io.realpath(skinsRoot),
    io.realpath(skinDir)
  ]);
  if (!isPathInside(resolvedHomeDir, resolvedSkinsRoot)) {
    throw new PetSkinError(
      "unsafe-directory",
      "Pet skins root resolves outside the home directory."
    );
  }
  if (!isPathInside(resolvedSkinsRoot, resolvedSkinDir)) {
    throw new PetSkinError(
      "unsafe-directory",
      "Pet skin directory resolves outside the pet skins root."
    );
  }
}

async function resolveSafeLocalPetSkinAsset(
  manifest: PetSkinManifest,
  skinDir: string,
  io: PetSkinIo
): Promise<string | null> {
  let assetPath: string;
  try {
    if (/^[a-z][a-z0-9+.-]*:/i.test(manifest.asset)) {
      const assetUrl = new URL(manifest.asset);
      if (assetUrl.protocol !== "file:") return null;
      assetPath = fileURLToPath(assetUrl);
    } else {
      if (path.isAbsolute(manifest.asset)) return null;
      assetPath = path.resolve(skinDir, manifest.asset);
    }
  } catch {
    return null;
  }

  const [resolvedSkinDir, resolvedAssetPath] = await Promise.all([
    io.realpath(skinDir),
    io.realpath(assetPath)
  ]);
  if (!isPathInside(resolvedSkinDir, resolvedAssetPath)) return null;

  const inspection = await inspectPetSkinAsset(resolvedAssetPath, { io });
  if (
    inspection.frameWidth !== manifest.frameWidth
    || inspection.frameHeight !== manifest.frameHeight
  ) {
    return null;
  }
  return resolvedAssetPath;
}

async function inspectExistingVersionedAsset(
  assetPath: string,
  skinDir: string,
  io: PetSkinIo
): Promise<PetSkinAssetInspection | null> {
  try {
    const inspection = await inspectPetSkinAsset(assetPath, { io });
    const [resolvedSkinDir, resolvedAssetPath] = await Promise.all([
      io.realpath(skinDir),
      io.realpath(assetPath)
    ]);
    if (!isPathInside(resolvedSkinDir, resolvedAssetPath)) {
      throw new PetSkinError(
        "unsafe-directory",
        "Pet skin asset resolves outside the skin directory."
      );
    }
    return inspection;
  } catch (error) {
    if (error instanceof PetSkinError && error.code === "source-not-file") return null;
    throw error;
  }
}

function sanitizePetSkinSlug(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || LOCAL_ORIGIN_PET_SKIN_SLUG;
}

function readDisplayName(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) > 0;
}

function isBoundedPositiveInteger(value: unknown, maximum: number): value is number {
  return isPositiveInteger(value) && Number(value) <= maximum;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0;
}

function isPetAnimationState(
  value: unknown,
  columns: number,
  rows: number
): value is PetAnimationState {
  return isRecord(value)
    && isNonNegativeInteger(value.row)
    && Number(value.row) < rows
    && isBoundedPositiveInteger(value.frames, columns)
    && isBoundedPositiveInteger(value.frameMs, MAX_PET_SKIN_FRAME_DURATION_MS);
}

function isPetSkinManifest(value: unknown): value is PetSkinManifest {
  if (!isRecord(value)) return false;
  const states = isRecord(value.states) ? value.states : {};
  const rendering = isRecord(value.rendering) ? value.rendering : undefined;
  const layout = isRecord(value.layout) ? value.layout : undefined;
  const origin = isRecord(value.origin) ? value.origin : undefined;
  const columns = isBoundedPositiveInteger(value.columns, MAX_PET_SKIN_GRID_SIZE)
    ? value.columns
    : 0;
  const rows = isBoundedPositiveInteger(value.rows, MAX_PET_SKIN_GRID_SIZE)
    ? value.rows
    : 0;

  return typeof value.displayName === "string"
    && value.displayName.trim().length > 0
    && typeof value.slug === "string"
    && value.slug.trim().length > 0
    && typeof value.asset === "string"
    && value.asset.trim().length > 0
    && isBoundedPositiveInteger(value.frameWidth, MAX_PET_SKIN_FRAME_DIMENSION)
    && isBoundedPositiveInteger(value.frameHeight, MAX_PET_SKIN_FRAME_DIMENSION)
    && columns > 0
    && rows > 0
    && value.source === "custom-user"
    && origin !== undefined
    && (origin.sourcePath === undefined || typeof origin.sourcePath === "string")
    && typeof origin.licenseSource === "string"
    && origin.licenseSource.trim().length > 0
    && origin.redistribution === "local-only"
    && typeof origin.importedAt === "string"
    && (
      rendering === undefined
      || rendering.mode === "sprite-atlas"
      || rendering.mode === "animated-raster"
    )
    && (
      rendering === undefined
      || (rendering.ambientMotion === undefined || typeof rendering.ambientMotion === "boolean")
    )
    && (
      rendering === undefined
      || (rendering.failureShake === undefined || typeof rendering.failureShake === "boolean")
    )
    && (
      layout === undefined
      || (
        isBoundedPositiveInteger(layout.hitboxWidth, MAX_PET_SKIN_FRAME_DIMENSION)
        && isBoundedPositiveInteger(layout.hitboxHeight, MAX_PET_SKIN_FRAME_DIMENSION)
        && (layout.visualScale === undefined || isPositiveNumber(layout.visualScale))
      )
    )
    && Object.keys(SINGLE_FRAME_STATES).every((state) =>
      isPetAnimationState(states[state], columns, rows)
    );
}

function cloneSingleFrameStates(): Record<PetAtlasState, PetAnimationState> {
  return cloneStates(SINGLE_FRAME_STATES);
}

function cloneStates(
  states: Record<PetAtlasState, PetAnimationState>
): Record<PetAtlasState, PetAnimationState> {
  return Object.fromEntries(
    Object.entries(states).map(([state, animation]) => [state, { ...animation }])
  ) as Record<PetAtlasState, PetAnimationState>;
}
