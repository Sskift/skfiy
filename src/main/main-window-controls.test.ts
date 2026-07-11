import { describe, expect, it, vi } from "vitest";

import {
  applyPetWindowDragMove,
  applyPetWindowMode,
  applyPetWindowRehome,
  type PetWindowControlTarget
} from "./main-window-controls";
import { COMPACT_PET_SIZE, COMPACT_WINDOW_SIZE } from "./main-window-state";
import type { DisplayLike, PetWindowBounds } from "./window-position";

const displays: DisplayLike[] = [
  {
    bounds: { x: 0, y: 0, width: 1440, height: 900 },
    workArea: { x: 0, y: 25, width: 1440, height: 875 }
  }
];

function createWindow(bounds: PetWindowBounds, destroyed = false): PetWindowControlTarget {
  return {
    getBounds: vi.fn(() => bounds),
    isDestroyed: vi.fn(() => destroyed),
    setBounds: vi.fn(),
    setPosition: vi.fn()
  };
}

function createMutableWindow(initialBounds: PetWindowBounds): PetWindowControlTarget {
  let bounds = initialBounds;

  return {
    getBounds: vi.fn(() => bounds),
    isDestroyed: vi.fn(() => false),
    setBounds: vi.fn((nextBounds) => {
      bounds = nextBounds;
    }),
    setPosition: vi.fn((x, y) => {
      bounds = { ...bounds, x, y };
    })
  };
}

describe("main window controls", () => {
  it("applies plain pet window drag movement without changing visible pet anchor state", () => {
    const window = createWindow({ x: 80, y: 120, width: 90, height: 66 });
    const anchorState = {
      currentPetAnchor: { x: 120, y: 140 },
      currentPetSize: { width: 90, height: 66 }
    };

    expect(applyPetWindowDragMove({
      ...anchorState,
      deltaX: 10.4,
      deltaY: -20.6,
      displays,
      visibleRectValue: null,
      window
    })).toEqual(anchorState);

    expect(window.setPosition).toHaveBeenCalledWith(90, 99);
    expect(window.setBounds).not.toHaveBeenCalled();
  });

  it("updates visible pet anchor state when drag movement is bounded by the visible pet rect", () => {
    const window = createWindow({ x: 20, y: 30, width: 320, height: 500 });

    expect(applyPetWindowDragMove({
      currentPetAnchor: null,
      currentPetSize: null,
      deltaX: -100,
      deltaY: -1000,
      displays,
      visibleRectValue: { x: 1, y: 433, width: 90, height: 66 },
      window
    })).toEqual({
      currentPetAnchor: { x: 0, y: 25 },
      currentPetSize: { width: 90, height: 66 }
    });

    expect(window.setBounds).toHaveBeenCalledWith({
      x: -1,
      y: -408,
      width: 320,
      height: 500
    });
    expect(window.setPosition).not.toHaveBeenCalled();
  });

  it("keeps the tracked anchor authoritative after an expanded drag compacts", () => {
    const window = createMutableWindow({ x: -232, y: -387, width: 320, height: 500 });
    const expandedVisiblePetRect = { x: 232, y: 412, ...COMPACT_PET_SIZE };
    const firstMove = applyPetWindowDragMove({
      currentPetAnchor: { x: 0, y: 25 },
      currentPetSize: COMPACT_PET_SIZE,
      deltaX: 10,
      deltaY: 15,
      displays,
      visibleRectValue: expandedVisiblePetRect,
      window
    });

    expect(firstMove).toEqual({
      currentPetAnchor: { x: 10, y: 40 },
      currentPetSize: COMPACT_PET_SIZE
    });
    expect(window.getBounds()).toEqual({ x: -222, y: -372, width: 320, height: 500 });

    const compactState = applyPetWindowMode({
      ...firstMove,
      displays,
      mode: "compact",
      visibleRectValue: expandedVisiblePetRect,
      window
    });

    expect(compactState).toMatchObject({
      currentPetAnchor: { x: 10, y: 40 },
      currentPetSize: COMPACT_PET_SIZE,
      petOffset: { x: 1, y: 1 },
      windowSize: COMPACT_WINDOW_SIZE
    });
    expect(window.getBounds()).toEqual({ x: 9, y: 39, ...COMPACT_WINDOW_SIZE });

    const secondMove = applyPetWindowDragMove({
      currentPetAnchor: compactState!.currentPetAnchor,
      currentPetSize: compactState!.currentPetSize,
      deltaX: 5,
      deltaY: 6,
      displays,
      visibleRectValue: expandedVisiblePetRect,
      window
    });

    expect(secondMove).toEqual({
      currentPetAnchor: { x: 15, y: 46 },
      currentPetSize: COMPACT_PET_SIZE
    });
    expect(window.getBounds()).toEqual({ x: 14, y: 45, ...COMPACT_WINDOW_SIZE });
  });

  it("ignores destroyed windows and invalid movement payloads", () => {
    const destroyedWindow = createWindow({ x: 80, y: 120, width: 90, height: 66 }, true);
    const anchorState = {
      currentPetAnchor: null,
      currentPetSize: null
    };

    expect(applyPetWindowDragMove({
      ...anchorState,
      deltaX: 10,
      deltaY: 20,
      displays,
      visibleRectValue: null,
      window: destroyedWindow
    })).toEqual(anchorState);
    expect(destroyedWindow.setPosition).not.toHaveBeenCalled();

    const window = createWindow({ x: 80, y: 120, width: 90, height: 66 });
    expect(applyPetWindowDragMove({
      ...anchorState,
      deltaX: "10",
      deltaY: 20,
      displays,
      visibleRectValue: null,
      window
    })).toEqual(anchorState);
    expect(window.setPosition).not.toHaveBeenCalled();
  });

  it("applies measured mode changes from the latest visible pet rect", () => {
    const window = createWindow({ x: 20, y: 30, ...COMPACT_WINDOW_SIZE });

    expect(applyPetWindowMode({
      currentPetAnchor: null,
      currentPetSize: null,
      displays,
      mode: "expanded",
      panelSizeValue: { width: 200, height: 120 },
      visibleRectValue: { x: 1, y: 1, ...COMPACT_PET_SIZE },
      window
    })).toEqual({
      currentPetAnchor: { x: 21, y: 31 },
      currentPetSize: COMPACT_PET_SIZE,
      placement: "below-right",
      petOffset: { x: 0, y: 0 },
      windowSize: { width: 212, height: 220 }
    });

    expect(window.setBounds).toHaveBeenCalledWith({
      x: 21,
      y: 31,
      width: 212,
      height: 220
    });
  });

  it("prefers the tracked anchor when renderer layout coordinates are stale", () => {
    const window = createMutableWindow({ x: 680, y: 320, width: 320, height: 500 });

    expect(applyPetWindowMode({
      currentPetAnchor: { x: 912, y: 732 },
      currentPetSize: COMPACT_PET_SIZE,
      displays,
      mode: "compact",
      visibleRectValue: { x: 1, y: 1, ...COMPACT_PET_SIZE },
      window
    })).toMatchObject({
      currentPetAnchor: { x: 912, y: 732 },
      currentPetSize: COMPACT_PET_SIZE,
      petOffset: { x: 1, y: 1 },
      windowSize: COMPACT_WINDOW_SIZE
    });
    expect(window.getBounds()).toEqual({ x: 911, y: 731, ...COMPACT_WINDOW_SIZE });
  });

  it("derives the actual pet anchor before the first drag even without a rect payload", () => {
    const window = createWindow({ x: 80, y: 780, ...COMPACT_WINDOW_SIZE });

    expect(applyPetWindowMode({
      currentPetAnchor: null,
      currentPetSize: null,
      displays,
      mode: "expanded",
      window
    })).toEqual({
      currentPetAnchor: { x: 81, y: 781 },
      currentPetSize: COMPACT_PET_SIZE,
      placement: "above-right",
      petOffset: { x: 0, y: 412 },
      windowSize: { width: 320, height: 500 }
    });

    expect(window.setBounds).toHaveBeenCalledWith({
      x: 81,
      y: 369,
      width: 320,
      height: 500
    });
  });

  it("ignores invalid mode changes", () => {
    const window = createWindow({ x: 20, y: 30, ...COMPACT_WINDOW_SIZE });

    expect(applyPetWindowMode({
      currentPetAnchor: null,
      currentPetSize: null,
      displays,
      mode: "maximized",
      window
    })).toBeNull();

    expect(window.setBounds).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "left",
      originalDisplay: {
        bounds: { x: -1440, y: 0, width: 1440, height: 900 },
        workArea: { x: -1440, y: 25, width: 1440, height: 875 }
      },
      compactBounds: { x: -90, y: 25, ...COMPACT_WINDOW_SIZE },
      anchor: { x: -89, y: 26 },
      expectedExpandedBounds: { x: -321, y: 26, width: 320, height: 500 },
      expectedPlacement: "below-left" as const,
      expectedPetOffset: { x: 232, y: 0 },
      expectedTrackedAnchor: { x: -89, y: 26 },
      expectedRehomedAnchor: { x: 0, y: 26 },
      expectedPosition: [-232, 26] as const
    },
    {
      label: "above",
      originalDisplay: {
        bounds: { x: 0, y: -900, width: 1440, height: 900 },
        workArea: { x: 0, y: -875, width: 1440, height: 875 }
      },
      compactBounds: { x: 0, y: -90, ...COMPACT_WINDOW_SIZE },
      anchor: { x: 1, y: -89 },
      expectedExpandedBounds: { x: 1, y: -501, width: 320, height: 500 },
      expectedPlacement: "above-right" as const,
      expectedPetOffset: { x: 0, y: 412 },
      expectedTrackedAnchor: { x: 1, y: -89 },
      expectedRehomedAnchor: { x: 1, y: 25 },
      expectedPosition: [1, -387] as const
    }
  ])("tracks the actual expanded pet before rehoming from a removed $label display", ({
    originalDisplay,
    compactBounds,
    anchor,
    expectedExpandedBounds,
    expectedPlacement,
    expectedPetOffset,
    expectedTrackedAnchor,
    expectedRehomedAnchor,
    expectedPosition
  }) => {
    const window = createMutableWindow(compactBounds);
    const expandedState = applyPetWindowMode({
      currentPetAnchor: anchor,
      currentPetSize: COMPACT_PET_SIZE,
      displays: [originalDisplay],
      mode: "expanded",
      window
    });

    expect(window.setBounds).toHaveBeenCalledWith(expectedExpandedBounds);
    expect(expandedState).toEqual({
      currentPetAnchor: expectedTrackedAnchor,
      currentPetSize: COMPACT_PET_SIZE,
      placement: expectedPlacement,
      petOffset: expectedPetOffset,
      windowSize: { width: 320, height: 500 }
    });

    const rehomedState = applyPetWindowRehome({
      currentPetAnchor: expandedState!.currentPetAnchor,
      currentPetSize: expandedState!.currentPetSize,
      displays,
      window
    });

    expect(rehomedState).toEqual({
      currentPetAnchor: expectedRehomedAnchor,
      currentPetSize: COMPACT_PET_SIZE
    });
    expect(window.setPosition).toHaveBeenCalledWith(...expectedPosition);

    const relaidOutState = applyPetWindowMode({
      ...rehomedState,
      displays,
      mode: "expanded",
      panelSizeValue: { width: 308, height: 400 },
      visibleRectValue: {
        ...expectedPetOffset,
        ...COMPACT_PET_SIZE
      },
      window
    });

    expect(relaidOutState).toEqual({
      currentPetAnchor: expectedRehomedAnchor,
      currentPetSize: COMPACT_PET_SIZE,
      placement: "below-right",
      petOffset: { x: 0, y: 0 },
      windowSize: { width: 320, height: 500 }
    });
    expect(window.getBounds()).toEqual({
      ...expectedRehomedAnchor,
      width: 320,
      height: 500
    });
  });

  it("rehomes an off-screen pet while preserving its renderer offset", () => {
    const window = createWindow({ x: 1800, y: -20, width: 320, height: 500 });

    expect(applyPetWindowRehome({
      currentPetAnchor: { x: 1801, y: -19 },
      currentPetSize: { width: 90, height: 66 },
      displays,
      window
    })).toEqual({
      currentPetAnchor: { x: 1350, y: 25 },
      currentPetSize: { width: 90, height: 66 }
    });
    expect(window.setPosition).toHaveBeenCalledWith(1349, 24);
  });

  it("derives a safe pet anchor when display topology changes before the first drag", () => {
    const window = createWindow({ x: 1800, y: 100, ...COMPACT_WINDOW_SIZE });

    expect(applyPetWindowRehome({
      currentPetAnchor: null,
      currentPetSize: null,
      displays,
      window
    })).toEqual({
      currentPetAnchor: { x: 1352, y: 101 },
      currentPetSize: COMPACT_PET_SIZE
    });
    expect(window.setPosition).toHaveBeenCalledWith(1351, 100);
  });
});
