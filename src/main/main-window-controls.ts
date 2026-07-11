import {
  readFiniteNumber,
  readPetWindowMode,
  readVisiblePetRect
} from "./main-ipc-payload.js";
import {
  COMPACT_WINDOW_SIZE,
  createPetWindowModeTransition
} from "./main-window-state.js";
import {
  calculatePetWindowDragMove,
  calculatePetWindowOffsetForMode,
  movePetAnchorByDelta,
  type DisplayLike,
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

  const visiblePetRect = readVisiblePetRect(visibleRectValue);
  const move = calculatePetWindowDragMove({
    currentBounds: window.getBounds(),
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
  window
}: ApplyPetWindowModeOptions): PetWindowAnchorState | null {
  const nextMode = readPetWindowMode(mode);

  if (!window || window.isDestroyed() || !nextMode) {
    return null;
  }

  const transition = createPetWindowModeTransition({
    mode: nextMode,
    currentBounds: window.getBounds(),
    currentPetAnchor,
    currentPetSize,
    displays
  });

  if (transition.kind === "set-bounds") {
    window.setBounds(transition.bounds);

    if (currentPetAnchor && currentPetSize) {
      const nextOffset = calculatePetWindowOffsetForMode({
        mode: nextMode,
        windowSize: {
          width: transition.bounds.width,
          height: transition.bounds.height
        },
        petSize: currentPetSize
      });

      return {
        currentPetAnchor: {
          x: transition.bounds.x + nextOffset.x,
          y: transition.bounds.y + nextOffset.y
        },
        currentPetSize
      };
    }
  }

  return { currentPetAnchor, currentPetSize };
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
    width: Math.min(COMPACT_WINDOW_SIZE.width, currentBounds.width),
    height: Math.min(COMPACT_WINDOW_SIZE.height, currentBounds.height)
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
