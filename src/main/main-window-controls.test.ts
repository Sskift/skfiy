import { describe, expect, it, vi } from "vitest";

import {
  applyPetWindowDragMove,
  applyPetWindowMode,
  applyPetWindowRehome,
  type PetWindowControlTarget
} from "./main-window-controls";
import { COMPACT_WINDOW_SIZE } from "./main-window-state";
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

  it("applies mode changes while preserving the visible pet anchor", () => {
    const window = createWindow({ x: 20, y: 30, ...COMPACT_WINDOW_SIZE });

    expect(applyPetWindowMode({
      currentPetAnchor: { x: 110, y: 96 },
      currentPetSize: COMPACT_WINDOW_SIZE,
      displays,
      mode: "expanded",
      window
    })).toEqual({
      currentPetAnchor: { x: 110, y: 96 },
      currentPetSize: COMPACT_WINDOW_SIZE
    });

    expect(window.setBounds).toHaveBeenCalledWith({
      x: 109,
      y: 95,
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
      compactBounds: { x: -91, y: 25, ...COMPACT_WINDOW_SIZE },
      anchor: { x: -90, y: 26 },
      expectedExpandedBounds: { x: -320, y: 25, width: 320, height: 500 },
      expectedTrackedAnchor: { x: -319, y: 26 },
      expectedRehomedAnchor: { x: 0, y: 26 },
      expectedPosition: [-1, 25] as const
    },
    {
      label: "above",
      originalDisplay: {
        bounds: { x: 0, y: -900, width: 1440, height: 900 },
        workArea: { x: 0, y: -875, width: 1440, height: 875 }
      },
      compactBounds: { x: 0, y: -65, ...COMPACT_WINDOW_SIZE },
      anchor: { x: 1, y: -64 },
      expectedExpandedBounds: { x: 0, y: -500, width: 320, height: 500 },
      expectedTrackedAnchor: { x: 1, y: -499 },
      expectedRehomedAnchor: { x: 1, y: 25 },
      expectedPosition: [0, 24] as const
    }
  ])("tracks the actual expanded pet before rehoming from a removed $label display", ({
    originalDisplay,
    compactBounds,
    anchor,
    expectedExpandedBounds,
    expectedTrackedAnchor,
    expectedRehomedAnchor,
    expectedPosition
  }) => {
    const window = createMutableWindow(compactBounds);
    const expandedState = applyPetWindowMode({
      currentPetAnchor: anchor,
      currentPetSize: COMPACT_WINDOW_SIZE,
      displays: [originalDisplay],
      mode: "expanded",
      window
    });

    expect(window.setBounds).toHaveBeenCalledWith(expectedExpandedBounds);
    expect(expandedState).toEqual({
      currentPetAnchor: expectedTrackedAnchor,
      currentPetSize: COMPACT_WINDOW_SIZE
    });

    const rehomedState = applyPetWindowRehome({
      currentPetAnchor: expandedState!.currentPetAnchor,
      currentPetSize: expandedState!.currentPetSize,
      displays,
      window
    });

    expect(rehomedState).toEqual({
      currentPetAnchor: expectedRehomedAnchor,
      currentPetSize: COMPACT_WINDOW_SIZE
    });
    expect(window.setPosition).toHaveBeenCalledWith(...expectedPosition);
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
    const window = createWindow({ x: 1800, y: 100, width: 90, height: 66 });

    expect(applyPetWindowRehome({
      currentPetAnchor: null,
      currentPetSize: null,
      displays,
      window
    })).toEqual({
      currentPetAnchor: { x: 1350, y: 101 },
      currentPetSize: { width: 90, height: 66 }
    });
    expect(window.setPosition).toHaveBeenCalledWith(1349, 100);
  });
});
