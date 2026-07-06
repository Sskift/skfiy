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
  | "waving"
  | "failed"
  | "waiting"
  | "running"
  | "review";

interface PetAnimationState {
  row: number;
  frames: number;
  frameMs: number;
}

interface PetAtlasManifest {
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  layout?: {
    hitboxWidth: number;
    hitboxHeight: number;
    visualScale?: number;
  };
  states: Record<PetAtlasState, PetAnimationState>;
}

interface PetAtlas extends PetAtlasManifest {
  assetUrl: string;
}

type PetSpriteStyle = CSSProperties & Record<`--${string}`, string>;

const PET_ATLAS: PetAtlas = {
  ...(blackCatManifest as PetAtlasManifest),
  assetUrl: new URL("./assets/skfiy-black-cat-atlas.svg", import.meta.url).href
};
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
  state: PetAtlasState
): PetSpriteStyle {
  const animation = PET_ATLAS.states[state];
  const sourceVisualScale = PET_ATLAS.layout?.visualScale ?? 0.82;
  const visualScale = sourceVisualScale * PRODUCT_PET_DISPLAY_SCALE;
  const sourceHitboxWidth = PET_ATLAS.layout?.hitboxWidth ?? Math.round(PET_ATLAS.frameWidth * sourceVisualScale);
  const sourceHitboxHeight = PET_ATLAS.layout?.hitboxHeight ?? Math.round(PET_ATLAS.frameHeight * sourceVisualScale);
  const hitboxWidth = Math.round(sourceHitboxWidth * PRODUCT_PET_DISPLAY_SCALE);
  const hitboxHeight = Math.round(sourceHitboxHeight * PRODUCT_PET_DISPLAY_SCALE);
  const lastColumn = Math.max(1, PET_ATLAS.columns - 1);
  const lastRow = Math.max(1, PET_ATLAS.rows - 1);
  const finalColumn = Math.max(0, Math.min(animation.frames - 1, lastColumn));

  return {
    "--pet-atlas-url": `url(${PET_ATLAS.assetUrl})`,
    "--pet-frame-width": `${PET_ATLAS.frameWidth}px`,
    "--pet-frame-height": `${PET_ATLAS.frameHeight}px`,
    "--pet-bg-width": `${PET_ATLAS.columns * 100}%`,
    "--pet-bg-height": `${PET_ATLAS.rows * 100}%`,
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
