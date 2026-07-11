import { copyFile, mkdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const LOCAL_ORIGIN_PET_SKIN_SLUG = "luoxiaohei-local";
export const LOCAL_ORIGIN_PET_SKIN_DISPLAY_NAME = "Luo Xiaohei local";
export const MAX_PET_SKIN_ASSET_BYTES = 16 * 1024 * 1024;

const MAX_PET_SKIN_FRAME_DIMENSION = 4_096;
const MAX_PET_SKIN_GRID_SIZE = 64;
const MAX_PET_SKIN_FRAME_DURATION_MS = 60_000;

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

export interface PetSkinManifest {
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
  origin?: {
    sourcePath: string;
    licenseSource: string;
    redistribution: "local-only";
    importedAt: string;
  };
}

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
  manifest: PetSkinManifest;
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
  ".svg",
  ".webp"
]);

const ANIMATED_RASTER_EXTENSIONS = new Set([
  ".gif",
  ".webp"
]);

export function createPetSkinsRootPath(homeDir: string): string {
  return path.join(homeDir, "Library", "Application Support", "skfiy", "skins");
}

export function createPetSkinDirectoryPath(homeDir: string, slug: string): string {
  const skinsRoot = path.resolve(createPetSkinsRootPath(homeDir));
  const safeSlug = sanitizePetSkinSlug(slug);
  if (safeSlug === "." || safeSlug === "..") {
    throw new Error("A safe pet skin slug is required.");
  }

  const skinDir = path.resolve(skinsRoot, safeSlug);
  if (!isPathInside(skinsRoot, skinDir)) {
    throw new Error("A safe pet skin slug is required.");
  }

  return skinDir;
}

export function createPetSkinManifestPath(homeDir: string, slug = LOCAL_ORIGIN_PET_SKIN_SLUG): string {
  return path.join(createPetSkinDirectoryPath(homeDir, slug), "skin.pet.json");
}

export async function importPetSkin(input: ImportPetSkinInput): Promise<ImportPetSkinResult> {
  if (!input.homeDir) {
    throw new Error("Home directory is required to import a pet skin.");
  }

  const sourcePath = path.resolve(input.sourcePath);
  const sourceStats = await stat(sourcePath);
  if (!sourceStats.isFile()) {
    throw new Error(`Pet skin source is not a file: ${sourcePath}`);
  }
  if (sourceStats.size === 0) {
    throw new Error("Pet skin source is empty.");
  }
  if (sourceStats.size > MAX_PET_SKIN_ASSET_BYTES) {
    throw new Error("Pet skin source is too large.");
  }

  const extension = path.extname(sourcePath).toLowerCase();
  if (!SUPPORTED_ORIGIN_ASSET_EXTENSIONS.has(extension)) {
    throw new Error(`Unsupported pet skin source extension: ${extension || "(none)"}`);
  }
  if (!await hasSupportedPetSkinFileSignature(sourcePath, extension)) {
    throw new Error(`Pet skin source content does not match ${extension}.`);
  }

  const slug = sanitizePetSkinSlug(input.slug ?? LOCAL_ORIGIN_PET_SKIN_SLUG);
  const displayName = readDisplayName(input.displayName) ?? LOCAL_ORIGIN_PET_SKIN_DISPLAY_NAME;
  const licenseSource = readDisplayName(input.licenseSource) ?? "local-user-provided";
  const skinDir = createPetSkinDirectoryPath(input.homeDir, slug);
  const assetPath = path.join(skinDir, `origin${extension}`);
  const manifestPath = path.join(skinDir, "skin.pet.json");
  const importedAt = input.importedAt ?? new Date().toISOString();

  await ensurePetSkinDirectoryIsContained(input.homeDir, skinDir);

  const manifest: PetSkinManifest = {
    displayName,
    slug,
    asset: pathToFileURL(assetPath).href,
    frameWidth: 192,
    frameHeight: 208,
    columns: 1,
    rows: 1,
    source: "custom-user",
    ...(ANIMATED_RASTER_EXTENSIONS.has(extension)
      ? {
          rendering: {
            mode: "animated-raster" as const,
            ambientMotion: false,
            failureShake: false
          }
        }
      : {}),
    origin: {
      sourcePath,
      licenseSource,
      redistribution: "local-only",
      importedAt
    },
    states: SINGLE_FRAME_STATES
  };

  const importNonce = `${process.pid}-${Date.now()}`;
  const temporaryAssetPath = path.join(skinDir, `.origin-${importNonce}${extension}`);
  const temporaryManifestPath = path.join(skinDir, `.skin-${importNonce}.pet.json`);

  try {
    await copyFile(sourcePath, temporaryAssetPath);
    await writeFile(temporaryManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    await rename(temporaryAssetPath, assetPath);
    await rename(temporaryManifestPath, manifestPath);
  } catch (error) {
    await Promise.all([
      rm(temporaryAssetPath, { force: true }),
      rm(temporaryManifestPath, { force: true })
    ]);
    throw error;
  }

  return {
    result: "imported",
    skin: {
      slug,
      displayName,
      licenseSource,
      redistribution: "local-only"
    },
    skinDir,
    manifestPath,
    assetPath,
    manifest
  };
}

export async function readDefaultLocalOriginPetSkin(input: {
  homeDir: string;
}): Promise<PetSkinManifest | null> {
  if (!input.homeDir) {
    return null;
  }

  try {
    const skinDir = createPetSkinDirectoryPath(input.homeDir, LOCAL_ORIGIN_PET_SKIN_SLUG);
    const rawManifest = await readFile(createPetSkinManifestPath(
      input.homeDir,
      LOCAL_ORIGIN_PET_SKIN_SLUG
    ), "utf8");
    const parsed = JSON.parse(rawManifest) as unknown;
    if (
      !isPetSkinManifest(parsed)
      || parsed.slug !== LOCAL_ORIGIN_PET_SKIN_SLUG
      || !await isSafeLocalPetSkinAsset(parsed, skinDir)
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function isPathInside(parentPath: string, candidatePath: string): boolean {
  const relativePath = path.relative(parentPath, candidatePath);
  return relativePath.length > 0
    && !relativePath.startsWith(`..${path.sep}`)
    && relativePath !== ".."
    && !path.isAbsolute(relativePath);
}

async function hasSupportedPetSkinFileSignature(
  sourcePath: string,
  extension: string
): Promise<boolean> {
  const bytes = await readFile(sourcePath);
  if (bytes.length === 0 || bytes.length > MAX_PET_SKIN_ASSET_BYTES) {
    return false;
  }

  switch (extension) {
    case ".png":
      return bytes.length >= 8
        && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case ".gif":
      return bytes.subarray(0, 6).toString("ascii") === "GIF87a"
        || bytes.subarray(0, 6).toString("ascii") === "GIF89a";
    case ".jpg":
    case ".jpeg":
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case ".webp":
      return bytes.length >= 12
        && bytes.subarray(0, 4).toString("ascii") === "RIFF"
        && bytes.subarray(8, 12).toString("ascii") === "WEBP";
    case ".svg": {
      const source = bytes.toString("utf8");
      const beginsWithSvg = /^\uFEFF?\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)?<svg(?:\s|>)/i.test(source);
      const containsActiveContent = /<\s*(?:script|foreignObject)\b|\bon\w+\s*=|(?:href|xlink:href)\s*=\s*["'](?:https?:|file:|javascript:)/i.test(source);
      return beginsWithSvg && !containsActiveContent;
    }
    default:
      return false;
  }
}

async function ensurePetSkinDirectoryIsContained(
  homeDir: string,
  skinDir: string
): Promise<void> {
  const skinsRoot = createPetSkinsRootPath(homeDir);
  await mkdir(skinsRoot, { recursive: true });
  await mkdir(skinDir, { recursive: true });
  const [resolvedSkinsRoot, resolvedSkinDir] = await Promise.all([
    realpath(skinsRoot),
    realpath(skinDir)
  ]);
  if (!isPathInside(resolvedSkinsRoot, resolvedSkinDir)) {
    throw new Error("Pet skin directory resolves outside the pet skins root.");
  }
}

async function isSafeLocalPetSkinAsset(
  manifest: PetSkinManifest,
  skinDir: string
): Promise<boolean> {
  let assetPath: string;
  try {
    const assetUrl = new URL(manifest.asset);
    if (assetUrl.protocol !== "file:") {
      return false;
    }
    assetPath = fileURLToPath(assetUrl);
  } catch {
    return false;
  }

  const resolvedSkinDir = await realpath(skinDir);
  const resolvedAssetPath = await realpath(assetPath);
  if (!isPathInside(resolvedSkinDir, resolvedAssetPath)) {
    return false;
  }

  const extension = path.extname(resolvedAssetPath).toLowerCase();
  if (!SUPPORTED_ORIGIN_ASSET_EXTENSIONS.has(extension)) {
    return false;
  }

  const assetStats = await stat(resolvedAssetPath);
  return assetStats.isFile()
    && assetStats.size > 0
    && assetStats.size <= MAX_PET_SKIN_ASSET_BYTES
    && await hasSupportedPetSkinFileSignature(resolvedAssetPath, extension);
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
  return (
    isRecord(value)
    && isNonNegativeInteger(value.row)
    && Number(value.row) < rows
    && isBoundedPositiveInteger(value.frames, columns)
    && isBoundedPositiveInteger(value.frameMs, MAX_PET_SKIN_FRAME_DURATION_MS)
  );
}

function isPetSkinManifest(value: unknown): value is PetSkinManifest {
  if (!isRecord(value)) {
    return false;
  }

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
  return (
    typeof value.displayName === "string"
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
    && typeof origin.sourcePath === "string"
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
        isPositiveInteger(layout.hitboxWidth)
        && isPositiveInteger(layout.hitboxHeight)
        && (layout.visualScale === undefined || isPositiveNumber(layout.visualScale))
      )
    )
    && Object.keys(SINGLE_FRAME_STATES).every((state) =>
      isPetAnimationState(states[state], columns, rows)
    )
  );
}
