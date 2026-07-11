import {
  readMeasuredPanelSize,
  readFiniteNumber,
  readPetWindowMode,
  readVisiblePetRect
} from "./main-ipc-payload.js";
import {
  COMPACT_PET_SIZE,
  createPetWindowModeTransition
} from "./main-window-state.js";
import {
  calculatePetWindowDragMove,
  movePetAnchorByDelta,
  type DisplayLike,
  type PetPanelPlacement,
  type PetWindowBounds,
  type Point,
  type Size
} from "./window-position.js";

export interface PetWindowControlTarget {
  getBounds: () => PetWindowBounds;
  isDestroyed: () => boolean;
  setBounds: (bounds: PetWindowBounds) => void;
  setPosition: (x: number, y: number) => void;
}

export interface PetWindowAnchorState {
  currentPetAnchor: Point | null;
  currentPetSize: Size | null;
}

export interface PetWindowModeResult extends PetWindowAnchorState {
  placement: PetPanelPlacement;
  petOffset: Point;
  windowSize: Size;
}

export interface ApplyPetWindowDragMoveOptions extends PetWindowAnchorState {
  deltaX: unknown;
  deltaY: unknown;
  displays: readonly DisplayLike[];
  visibleRectValue: unknown;
  window: PetWindowControlTarget | null;
}

export interface ApplyPetWindowModeOptions extends PetWindowAnchorState {
  displays: readonly DisplayLike[];
  mode: unknown;
  panelSizeValue?: unknown;
  visibleRectValue?: unknown;
  window: PetWindowControlTarget | null;
}

export interface ApplyPetWindowRehomeOptions extends PetWindowAnchorState {
  displays: readonly DisplayLike[];
  window: PetWindowControlTarget | null;
}

export function applyPetWindowDragMove({
  currentPetAnchor,
  currentPetSize,
  deltaX,
  deltaY,
  displays,
  visibleRectValue,
  window
}: ApplyPetWindowDragMoveOptions): PetWindowAnchorState {
  const x = readFiniteNumber(deltaX);
  const y = readFiniteNumber(deltaY);

  if (!window || window.isDestroyed() || x === undefined || y === undefined) {
    return { currentPetAnchor, currentPetSize };
  }

  const currentBounds = window.getBounds();
  const reportedVisiblePetRect = readVisiblePetRect(visibleRectValue);
  const visiblePetRect = reportedVisiblePetRect && currentPetAnchor && currentPetSize
    ? {
        x: currentPetAnchor.x - currentBounds.x,
        y: currentPetAnchor.y - currentBounds.y,
        ...currentPetSize
      }
    : reportedVisiblePetRect;
  const move = calculatePetWindowDragMove({
    currentBounds,
    delta: { x, y },
    displays,
    ...(visiblePetRect ? { visiblePetRect } : {})
  });

  if (move.kind === "visible-pet-bounds") {
    window.setBounds(move.bounds);
    return {
      currentPetAnchor: move.petAnchor,
      currentPetSize: move.petSize
    };
  }

  window.setPosition(move.position.x, move.position.y);
  return { currentPetAnchor, currentPetSize };
}

export function applyPetWindowMode({
  currentPetAnchor,
  currentPetSize,
  displays,
  mode,
  panelSizeValue,
  visibleRectValue,
  window
}: ApplyPetWindowModeOptions): PetWindowModeResult | null {
  const nextMode = readPetWindowMode(mode);

  if (!window || window.isDestroyed() || !nextMode) {
    return null;
  }

  const currentBounds = window.getBounds();
  const latestVisiblePetRect = readVisiblePetRect(visibleRectValue);
  const transition = createPetWindowModeTransition({
    mode: nextMode,
    currentBounds,
    currentPetAnchor: currentPetAnchor ?? (latestVisiblePetRect
      ? {
          x: currentBounds.x + latestVisiblePetRect.x,
          y: currentBounds.y + latestVisiblePetRect.y
        }
      : null),
    currentPetSize: latestVisiblePetRect
      ? {
          width: latestVisiblePetRect.width,
          height: latestVisiblePetRect.height
        }
      : currentPetSize,
    displays,
    measuredPanelSize: readMeasuredPanelSize(panelSizeValue)
  });

  if (transition.kind === "set-bounds") {
    window.setBounds(transition.bounds);
  }

  return {
    currentPetAnchor: transition.petAnchor,
    currentPetSize: transition.petSize,
    placement: transition.placement,
    petOffset: transition.petOffset,
    windowSize: transition.windowSize
  };
}

export function applyPetWindowRehome({
  currentPetAnchor,
  currentPetSize,
  displays,
  window
}: ApplyPetWindowRehomeOptions): PetWindowAnchorState {
  if (!window || window.isDestroyed() || displays.length === 0) {
    return { currentPetAnchor, currentPetSize };
  }

  const currentBounds = window.getBounds();
  const petSize = currentPetSize ?? {
    width: Math.min(COMPACT_PET_SIZE.width, currentBounds.width),
    height: Math.min(COMPACT_PET_SIZE.height, currentBounds.height)
  };
  const petAnchor = currentPetAnchor ?? {
    x: currentBounds.x + 1,
    y: currentBounds.y + 1
  };
  const nextAnchor = movePetAnchorByDelta({
    anchor: petAnchor,
    delta: { x: 0, y: 0 },
    petSize,
    displays
  });
  const nextPosition = {
    x: Math.round(currentBounds.x + nextAnchor.x - petAnchor.x),
    y: Math.round(currentBounds.y + nextAnchor.y - petAnchor.y)
  };

  if (nextPosition.x !== currentBounds.x || nextPosition.y !== currentBounds.y) {
    window.setPosition(nextPosition.x, nextPosition.y);
  }

  return {
    currentPetAnchor: nextAnchor,
    currentPetSize: petSize
  };
}
