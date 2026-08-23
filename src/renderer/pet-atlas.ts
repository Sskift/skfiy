import blackCatManifest from "./assets/skfiy-black-cat.pet.json";
import type { CSSProperties } from "react";

export type TaskStatusName =
  | "idle"
  | "planned"
  | "waiting"
  | "observing"
  | "executing"
  | "verifying"
  | "running"
  | "approval_required"
  | "needs_confirmation"
  | "needs_clarification"
  | "completed"
  | "denied"
  | "blocked"
  | "failed"
  | "cancelled";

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

export interface PetAtlasManifest {
  displayName: string;
  slug: string;
  asset: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  source?: "bundled-original" | "custom-user";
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
  notes?: string;
  states: Record<PetAtlasState, PetAnimationState>;
}

export interface PetAtlas extends PetAtlasManifest {
  assetUrl: string;
}

type PetSpriteStyle = CSSProperties & Record<`--${string}`, string>;

export type BundledPetSkinId = "skfiy-black-cat";

export const DEFAULT_PET_SKIN_ID: BundledPetSkinId = "skfiy-black-cat";
export const SELECTED_PET_SKIN_STORAGE_KEY = "skfiy.petSkin.selectedId";
export const CUSTOM_PET_SKIN_STORAGE_KEY = "skfiy.petSkin.customManifest";

const PET_STATE_NAMES: PetAtlasState[] = [
  "idle",
  "running-right",
  "running-left",
  "waving",
  "jumping",
  "failed",
  "waiting",
  "running",
  "review"
];

function createBundledPetAtlas(manifest: PetAtlasManifest, assetUrl: string): PetAtlas {
  return {
    ...manifest,
    assetUrl
  };
}

export const BUNDLED_PET_SKINS: Record<BundledPetSkinId, PetAtlas> = {
  "skfiy-black-cat": createBundledPetAtlas(
    blackCatManifest as PetAtlasManifest,
    new URL("./assets/skfiy-black-cat-atlas.svg", import.meta.url).href
  )
};

export const PET_ATLAS = BUNDLED_PET_SKINS[DEFAULT_PET_SKIN_ID];
const PRODUCT_PET_DISPLAY_SCALE = 0.48;
export const PET_VISUAL_MAX_WIDTH_PX = 80;
export const PET_VISUAL_MAX_HEIGHT_PX = 82;

export const TASK_STATUS_TO_PET_STATE: Record<TaskStatusName, PetAtlasState> = {
  idle: "idle",
  planned: "review",
  waiting: "waiting",
  observing: "review",
  executing: "running",
  verifying: "review",
  running: "running",
  approval_required: "waiting",
  needs_confirmation: "waiting",
  needs_clarification: "waiting",
  completed: "waving",
  denied: "idle",
  blocked: "failed",
  failed: "failed",
  cancelled: "idle"
};

export function getPetStateForTask(status: TaskStatusName): PetAtlasState {
  return TASK_STATUS_TO_PET_STATE[status];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) > 0;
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
    && value.row < rows
    && isPositiveInteger(value.frames)
    && value.frames <= columns
    && isPositiveInteger(value.frameMs)
  );
}

function hasCompleteStateMap(
  value: unknown,
  columns: number,
  rows: number
): value is Record<PetAtlasState, PetAnimationState> {
  if (!isRecord(value)) {
    return false;
  }

  return PET_STATE_NAMES.every((state) =>
    isPetAnimationState(value[state], columns, rows)
  );
}

function isSafePetSkinAsset(value: unknown, source: unknown): value is string {
  if (typeof value !== "string" || value.trim().length === 0) {
    return false;
  }

  if (source !== "custom-user") {
    return true;
  }

  try {
    const assetUrl = new URL(value);
    return assetUrl.protocol === "file:"
      && assetUrl.hostname === ""
      && assetUrl.username === ""
      && assetUrl.password === "";
  } catch {
    return false;
  }
}

export function isPetAtlasManifest(value: unknown): value is PetAtlasManifest {
  const rendering = isRecord(value) && isRecord(value.rendering)
    ? value.rendering
    : undefined;
  const layout = isRecord(value) && isRecord(value.layout)
    ? value.layout
    : undefined;

  return (
    isRecord(value)
    && typeof value.displayName === "string"
    && value.displayName.trim().length > 0
    && typeof value.slug === "string"
    && value.slug.trim().length > 0
    && isSafePetSkinAsset(value.asset, value.source)
    && isPositiveInteger(value.frameWidth)
    && isPositiveInteger(value.frameHeight)
    && isPositiveInteger(value.columns)
    && isPositiveInteger(value.rows)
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
    && hasCompleteStateMap(value.states, Number(value.columns), Number(value.rows))
  );
}

export function resolvePetAtlas(input?: {
  selectedSkinId?: string | null;
  customManifest?: PetAtlasManifest | null;
}): PetAtlas {
  const selectedSkinId = input?.selectedSkinId ?? DEFAULT_PET_SKIN_ID;
  const customManifest = input?.customManifest;

  if (
    customManifest
    && isPetAtlasManifest(customManifest)
    && selectedSkinId === customManifest.slug
  ) {
    return {
      ...customManifest,
      assetUrl: customManifest.asset,
      source: "custom-user"
    };
  }

  if (selectedSkinId in BUNDLED_PET_SKINS) {
    return BUNDLED_PET_SKINS[selectedSkinId as BundledPetSkinId];
  }

  return PET_ATLAS;
}

function hasStorageApi(value: unknown): value is Storage {
  return (
    isRecord(value)
    && typeof value.getItem === "function"
    && typeof value.setItem === "function"
    && typeof value.removeItem === "function"
  );
}

export function getConfiguredPetAtlas(storage?: Storage): PetAtlas {
  const targetStorage =
    storage ?? (typeof window === "undefined" ? undefined : window.localStorage);

  if (!hasStorageApi(targetStorage)) {
    return PET_ATLAS;
  }

  const selectedSkinId = targetStorage.getItem(SELECTED_PET_SKIN_STORAGE_KEY);
  targetStorage.removeItem(CUSTOM_PET_SKIN_STORAGE_KEY);

  return resolvePetAtlas({ selectedSkinId });
}

export function getPetSpriteStyle(
  state: PetAtlasState,
  atlas: PetAtlas = PET_ATLAS
): PetSpriteStyle {
  const animation = atlas.states[state];
  const animatedRaster = atlas.rendering?.mode === "animated-raster";
  const sourceVisualScale = atlas.layout?.visualScale ?? 0.82;
  const visualScale = Math.min(
    sourceVisualScale * PRODUCT_PET_DISPLAY_SCALE,
    PET_VISUAL_MAX_WIDTH_PX / atlas.frameWidth,
    PET_VISUAL_MAX_HEIGHT_PX / atlas.frameHeight
  );
  const lastColumn = Math.max(1, atlas.columns - 1);
  const lastRow = Math.max(1, atlas.rows - 1);
  const finalColumn = Math.max(0, Math.min(animation.frames - 1, lastColumn));

  return {
    "--pet-atlas-url": `url(${atlas.assetUrl})`,
    "--pet-frame-width": `${atlas.frameWidth}px`,
    "--pet-frame-height": `${atlas.frameHeight}px`,
    "--pet-bg-width": `${atlas.columns * 100}%`,
    "--pet-bg-height": `${atlas.rows * 100}%`,
    "--pet-y": `${(animation.row / lastRow) * 100}%`,
    "--pet-x-end": `${(finalColumn / lastColumn) * 100}%`,
    "--pet-steps": String(Math.max(1, animation.frames - 1)),
    "--pet-duration": `${animation.frames * animation.frameMs}ms`,
    "--pet-atlas-animation-name": animatedRaster ? "none" : "pet-atlas-play",
    "--pet-motion-animation-name": atlas.rendering?.ambientMotion === false ? "none" : "pet-bob",
    "--pet-failed-animation-name": atlas.rendering?.failureShake === false ? "none" : "pet-error-shake",
    "--pet-visual-scale": String(visualScale)
  };
}
