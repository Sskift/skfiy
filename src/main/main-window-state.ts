import type { PetWindowMode } from "./main-ipc-payload.js";
import {
  calculatePetPanelWindowLayout,
  type DisplayLike,
  type PetPanelPlacement,
  type PetWindowBounds,
  type Point,
  type Size
} from "./window-position.js";

export const COMPACT_WINDOW_SIZE: Size = { width: 90, height: 90 };
export const COMPACT_PET_SIZE: Size = { width: 88, height: 88 };
export const EXPANDED_WINDOW_SIZE: Size = { width: 320, height: 500 };
export const COMPACT_PET_OFFSET: Point = { x: 1, y: 1 };

const MEASURED_PANEL_HORIZONTAL_INSET = 12;
const MEASURED_PANEL_VERTICAL_CHROME = 12;

interface PetWindowModeLayout {
  petAnchor: Point;
  petOffset: Point;
  petSize: Size;
  placement: PetPanelPlacement;
  windowSize: Size;
}

export type PetWindowModeTransition = (
  | {
    kind: "unchanged";
  }
  | {
    kind: "set-bounds";
    bounds: PetWindowBounds;
  }
) & PetWindowModeLayout;

export interface CreatePetWindowModeTransitionOptions {
  mode: PetWindowMode;
  currentBounds: PetWindowBounds;
  currentPetAnchor?: Point | null;
  currentPetSize?: Size | null;
  displays: readonly DisplayLike[];
  measuredPanelSize?: Size | null;
}

export function createPetWindowModeTransition({
  mode,
  currentBounds,
  currentPetAnchor,
  currentPetSize,
  displays,
  measuredPanelSize
}: CreatePetWindowModeTransitionOptions): PetWindowModeTransition {
  const petSize = currentPetSize ?? COMPACT_PET_SIZE;
  const petAnchor = currentPetAnchor ?? {
    x: currentBounds.x + COMPACT_PET_OFFSET.x,
    y: currentBounds.y + COMPACT_PET_OFFSET.y
  };
  const desiredWindowSize = mode === "compact"
    ? COMPACT_WINDOW_SIZE
    : readMeasuredExpandedWindowSize(measuredPanelSize, petSize);
  const layout = calculatePetPanelWindowLayout({
    anchor: petAnchor,
    desiredWindowSize,
    displays: mode === "compact"
      ? displays.filter((display) =>
          display.workArea.width >= COMPACT_WINDOW_SIZE.width
          && display.workArea.height >= COMPACT_WINDOW_SIZE.height
        )
      : displays,
    margin: mode === "compact" ? COMPACT_PET_OFFSET.x : 0,
    petSize
  });
  const modeLayout: PetWindowModeLayout = {
    petAnchor: layout.petAnchor,
    petOffset: layout.petOffset,
    petSize,
    placement: mode === "expanded" ? layout.placement : "below-right",
    windowSize: layout.windowSize
  };

  return boundsEqual(currentBounds, layout.bounds)
    ? { kind: "unchanged", ...modeLayout }
    : { kind: "set-bounds", bounds: layout.bounds, ...modeLayout };
}

export function readPetWindowSize(mode: PetWindowMode): Size {
  return mode === "expanded" ? EXPANDED_WINDOW_SIZE : COMPACT_WINDOW_SIZE;
}

function readMeasuredExpandedWindowSize(
  measuredPanelSize: Size | null | undefined,
  petSize: Size
): Size {
  if (!measuredPanelSize) {
    return EXPANDED_WINDOW_SIZE;
  }

  return {
    width: Math.min(
      EXPANDED_WINDOW_SIZE.width,
      Math.max(
        COMPACT_WINDOW_SIZE.width,
        Math.ceil(measuredPanelSize.width) + MEASURED_PANEL_HORIZONTAL_INSET
      )
    ),
    height: Math.min(
      EXPANDED_WINDOW_SIZE.height,
      Math.max(
        COMPACT_WINDOW_SIZE.height,
        Math.ceil(measuredPanelSize.height + petSize.height) + MEASURED_PANEL_VERTICAL_CHROME
      )
    )
  };
}

function boundsEqual(left: PetWindowBounds, right: PetWindowBounds): boolean {
  return left.x === right.x
    && left.y === right.y
    && left.width === right.width
    && left.height === right.height;
}
