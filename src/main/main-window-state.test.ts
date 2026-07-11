import { describe, expect, it } from "vitest";
import {
  COMPACT_PET_SIZE,
  COMPACT_WINDOW_SIZE,
  EXPANDED_WINDOW_SIZE,
  createPetWindowModeTransition,
  readPetWindowSize
} from "./main-window-state";

const displays = [
  {
    bounds: { x: 0, y: 0, width: 1440, height: 900 },
    workArea: { x: 0, y: 25, width: 1440, height: 875 }
  }
];

describe("main window state", () => {
  it("keeps the current bounds when the requested mode already matches the window size", () => {
    expect(createPetWindowModeTransition({
      mode: "compact",
      currentBounds: { x: 80, y: 120, ...COMPACT_WINDOW_SIZE },
      displays
    })).toEqual({
      kind: "unchanged",
      petAnchor: { x: 81, y: 121 },
      petOffset: { x: 1, y: 1 },
      petSize: COMPACT_PET_SIZE,
      placement: "below-right",
      windowSize: COMPACT_WINDOW_SIZE
    });
  });

  it("derives the first expanded anchor from the compact pet before any drag", () => {
    expect(createPetWindowModeTransition({
      mode: "expanded",
      currentBounds: { x: 80, y: 780, ...COMPACT_WINDOW_SIZE },
      displays
    })).toEqual({
      kind: "set-bounds",
      bounds: {
        x: 81,
        y: 369,
        ...EXPANDED_WINDOW_SIZE
      },
      petAnchor: { x: 81, y: 781 },
      petOffset: { x: 0, y: 412 },
      petSize: COMPACT_PET_SIZE,
      placement: "above-right",
      windowSize: EXPANDED_WINDOW_SIZE
    });
  });

  it("keeps the visible pet anchored when changing between compact and expanded modes", () => {
    expect(createPetWindowModeTransition({
      mode: "expanded",
      currentBounds: { x: 20, y: 30, ...COMPACT_WINDOW_SIZE },
      currentPetAnchor: { x: 110, y: 96 },
      currentPetSize: COMPACT_PET_SIZE,
      displays
    })).toEqual({
      kind: "set-bounds",
      bounds: {
        x: 110,
        y: 96,
        ...EXPANDED_WINDOW_SIZE
      },
      petAnchor: { x: 110, y: 96 },
      petOffset: { x: 0, y: 0 },
      petSize: COMPACT_PET_SIZE,
      placement: "below-right",
      windowSize: EXPANDED_WINDOW_SIZE
    });

    expect(createPetWindowModeTransition({
      mode: "compact",
      currentBounds: { x: 109, y: 0, ...EXPANDED_WINDOW_SIZE },
      currentPetAnchor: { x: 110, y: 434 },
      currentPetSize: COMPACT_PET_SIZE,
      displays
    })).toEqual({
      kind: "set-bounds",
      bounds: {
        x: 109,
        y: 433,
        ...COMPACT_WINDOW_SIZE
      },
      petAnchor: { x: 110, y: 434 },
      petOffset: { x: 1, y: 1 },
      petSize: COMPACT_PET_SIZE,
      placement: "below-right",
      windowSize: COMPACT_WINDOW_SIZE
    });
  });

  it("shrinks expanded bounds to the measured panel content", () => {
    expect(createPetWindowModeTransition({
      mode: "expanded",
      currentBounds: { x: 20, y: 30, ...COMPACT_WINDOW_SIZE },
      currentPetAnchor: { x: 21, y: 31 },
      currentPetSize: COMPACT_PET_SIZE,
      measuredPanelSize: { width: 200, height: 120 },
      displays
    })).toEqual({
      kind: "set-bounds",
      bounds: { x: 21, y: 31, width: 212, height: 220 },
      petAnchor: { x: 21, y: 31 },
      petOffset: { x: 0, y: 0 },
      petSize: COMPACT_PET_SIZE,
      placement: "below-right",
      windowSize: { width: 212, height: 220 }
    });
  });

  it("maps pet window modes to stable window sizes", () => {
    expect(COMPACT_WINDOW_SIZE).toEqual({ width: 90, height: 90 });
    expect(readPetWindowSize("compact")).toEqual({ width: 90, height: 90 });
    expect(readPetWindowSize("expanded")).toEqual(EXPANDED_WINDOW_SIZE);
  });
});
