import blackCatManifest from "./assets/skfiy-black-cat.pet.json";
import type { CSSProperties } from "react";

export type TaskStatusName =
  | "idle"
  | "planned"
  | "observing"
  | "executing"
  | "running"
  | "approval_required"
  | "needs_confirmation"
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

const TASK_STATUS_TO_PET_STATE: Record<TaskStatusName, PetAtlasState> = {
  idle: "idle",
  planned: "review",
  observing: "review",
  executing: "running",
  running: "running",
  approval_required: "waiting",
  needs_confirmation: "waiting",
  completed: "waving",
  denied: "review",
  blocked: "waiting",
  failed: "failed",
  cancelled: "waving"
};

export function getPetStateForTask(status: TaskStatusName): PetAtlasState {
  return TASK_STATUS_TO_PET_STATE[status];
}

export function getPetSpriteStyle(
  state: PetAtlasState,
  atlas: PetAtlas = PET_ATLAS
): PetSpriteStyle {
  const animation = atlas.states[state];
  const sourceVisualScale = atlas.layout?.visualScale ?? 0.82;
  const visualScale = sourceVisualScale * PRODUCT_PET_DISPLAY_SCALE;
  const sourceHitboxWidth = atlas.layout?.hitboxWidth ?? Math.round(atlas.frameWidth * sourceVisualScale);
  const sourceHitboxHeight = atlas.layout?.hitboxHeight ?? Math.round(atlas.frameHeight * sourceVisualScale);
  const hitboxWidth = Math.round(sourceHitboxWidth * PRODUCT_PET_DISPLAY_SCALE);
  const hitboxHeight = Math.round(sourceHitboxHeight * PRODUCT_PET_DISPLAY_SCALE);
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
    "--pet-atlas-animation-name": "pet-atlas-play",
    "--pet-motion-animation-name": "pet-bob",
    "--pet-failed-animation-name": "pet-error-shake",
    "--pet-hitbox-width": `${hitboxWidth}px`,
    "--pet-hitbox-height": `${hitboxHeight}px`,
    "--pet-visual-scale": String(visualScale)
  };
}
