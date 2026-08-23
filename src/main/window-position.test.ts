import { describe, expect, it } from "vitest";
import {
  calculatePetPanelWindowLayout,
  calculatePetWindowOffsetForMode,
  calculatePetWindowBounds,
  calculatePetWindowDragMove,
  movePetAnchorByDelta,
  readWindowPositionOverride,
  resizePetWindowBoundsKeepingBottom,
  resizePetWindowBoundsKeepingPetAnchor
} from "./window-position";

const PET_SIZE = { width: 88, height: 88 };

const PANEL_LAYOUT_DISPLAY = {
  bounds: { x: 0, y: 0, width: 1000, height: 820 },
  workArea: { x: 0, y: 20, width: 1000, height: 800 }
};

describe("calculatePetWindowBounds", () => {
  it.each([
    {
      label: "top-left",
      anchor: { x: 0, y: 20 },
      placement: "below-right",
      petOffset: { x: 0, y: 0 },
      bounds: { x: 0, y: 20, width: 320, height: 500 }
    },
    {
      label: "top-right",
      anchor: { x: 912, y: 20 },
      placement: "below-left",
      petOffset: { x: 232, y: 0 },
      bounds: { x: 680, y: 20, width: 320, height: 500 }
    },
    {
      label: "bottom-left",
      anchor: { x: 0, y: 732 },
      placement: "above-right",
      petOffset: { x: 0, y: 412 },
      bounds: { x: 0, y: 320, width: 320, height: 500 }
    },
    {
      label: "bottom-right",
      anchor: { x: 912, y: 732 },
      placement: "above-left",
      petOffset: { x: 232, y: 412 },
      bounds: { x: 680, y: 320, width: 320, height: 500 }
    }
  ])("keeps the pet anchored while placing a panel at the $label work-area corner", ({
    anchor,
    bounds,
    petOffset,
    placement
  }) => {
    expect(calculatePetPanelWindowLayout({
      anchor,
      desiredWindowSize: { width: 320, height: 500 },
      displays: [PANEL_LAYOUT_DISPLAY],
      petSize: PET_SIZE
    })).toEqual({
      bounds,
      petAnchor: anchor,
      petOffset,
      placement,
      windowSize: { width: bounds.width, height: bounds.height }
    });
  });

  it("uses the work area containing the pet at a negative-display seam", () => {
    expect(calculatePetPanelWindowLayout({
      anchor: { x: -88, y: 40 },
      desiredWindowSize: { width: 320, height: 500 },
      displays: [
        {
          bounds: { x: -1000, y: 0, width: 1000, height: 820 },
          workArea: { x: -1000, y: 20, width: 1000, height: 800 }
        },
        {
          bounds: { x: 0, y: 0, width: 800, height: 620 },
          workArea: { x: 0, y: 20, width: 800, height: 600 }
        }
      ],
      petSize: PET_SIZE
    })).toEqual({
      bounds: { x: -320, y: 40, width: 320, height: 500 },
      petAnchor: { x: -88, y: 40 },
      petOffset: { x: 232, y: 0 },
      placement: "below-left",
      windowSize: { width: 320, height: 500 }
    });
  });

  it("keeps a seam-straddling pet anchored when the expanded window fits the work-area union", () => {
    expect(calculatePetPanelWindowLayout({
      anchor: { x: -44, y: 100 },
      desiredWindowSize: { width: 320, height: 500 },
      displays: [
        { workArea: { x: -1000, y: 0, width: 1000, height: 800 } },
        { workArea: { x: 0, y: 0, width: 800, height: 800 } }
      ],
      petSize: PET_SIZE
    })).toEqual({
      bounds: { x: -44, y: 100, width: 320, height: 500 },
      petAnchor: { x: -44, y: 100 },
      petOffset: { x: 0, y: 0 },
      placement: "below-right",
      windowSize: { width: 320, height: 500 }
    });
  });

  it("shrinks the panel viewport around the pet when neither full-size direction fits", () => {
    expect(calculatePetPanelWindowLayout({
      anchor: { x: 66, y: 46 },
      desiredWindowSize: { width: 320, height: 500 },
      displays: [
        {
          workArea: { x: 0, y: 0, width: 220, height: 180 }
        }
      ],
      petSize: PET_SIZE
    })).toEqual({
      bounds: { x: 66, y: 46, width: 154, height: 134 },
      petAnchor: { x: 66, y: 46 },
      petOffset: { x: 0, y: 0 },
      placement: "below-right",
      windowSize: { width: 154, height: 134 }
    });
  });

  it("keeps every feasible interior pet anchor while containing the resized panel window", () => {
    const workArea = { x: -220, y: -180, width: 220, height: 180 };

    for (const x of [-220, -200, -154, -120, -88]) {
      for (const y of [-180, -160, -134, -110, -88]) {
        const layout = calculatePetPanelWindowLayout({
          anchor: { x, y },
          desiredWindowSize: { width: 320, height: 500 },
          displays: [{ workArea }],
          petSize: PET_SIZE
        });

        expect(layout.petAnchor).toEqual({ x, y });
        expect(layout.bounds.x).toBeGreaterThanOrEqual(workArea.x);
        expect(layout.bounds.y).toBeGreaterThanOrEqual(workArea.y);
        expect(layout.bounds.x + layout.bounds.width).toBeLessThanOrEqual(
          workArea.x + workArea.width
        );
        expect(layout.bounds.y + layout.bounds.height).toBeLessThanOrEqual(
          workArea.y + workArea.height
        );
      }
    }
  });

  it("anchors the pet to the display containing the cursor instead of the primary display", () => {
    const bounds = calculatePetWindowBounds({
      cursorPoint: { x: 512, y: 500 },
      displays: [
        { workArea: { x: 2048, y: 0, width: 1792, height: 1120 } },
        { workArea: { x: 0, y: 0, width: 2048, height: 1152 } }
      ],
      windowSize: { width: 320, height: 224 },
      margin: 28
    });

    expect(bounds).toEqual({
      x: 1700,
      y: 900,
      width: 320,
      height: 224
    });
  });

  it("keeps the pet bottom anchored when the transparent window changes height", () => {
    expect(
      resizePetWindowBoundsKeepingBottom(
        { x: 80, y: 900, width: 320, height: 224 },
        { width: 320, height: 360 }
      )
    ).toEqual({
      x: 80,
      y: 764,
      width: 320,
      height: 360
    });
  });

  it("keeps the visible pet offset stable when switching between compact and expanded windows", () => {
    const anchor = { x: 420, y: 520 };
    const petSize = { width: 90, height: 66 };

    expect(
      calculatePetWindowOffsetForMode({
        mode: "expanded",
        windowSize: { width: 320, height: 500 },
        petSize
      })
    ).toEqual({ x: 1, y: 1 });

    expect(
      calculatePetWindowOffsetForMode({
        mode: "compact",
        windowSize: { width: 90, height: 66 },
        petSize
      })
    ).toEqual({ x: 1, y: 1 });

    expect(
      resizePetWindowBoundsKeepingPetAnchor({
        anchor,
        nextSize: { width: 90, height: 66 },
        nextOffset: { x: 1, y: 1 },
        displays: [
          {
            bounds: { x: 0, y: 0, width: 1440, height: 900 },
            workArea: { x: 0, y: 25, width: 1440, height: 875 }
          }
        ]
      })
    ).toEqual({
      x: 419,
      y: 519,
      width: 90,
      height: 66
    });
  });

  it("allows an explicit debug position override", () => {
    const override = readWindowPositionOverride({
      SKFIY_WINDOW_X: "80",
      SKFIY_WINDOW_Y: "120"
    });

    expect(override).toEqual({ x: 80, y: 120 });
  });

  it("clamps the visible pet anchor to the display work area", () => {
    const displays = [
      {
        bounds: { x: 0, y: 0, width: 1440, height: 900 },
        workArea: { x: 0, y: 25, width: 1440, height: 875 }
      }
    ];

    expect(movePetAnchorByDelta({
      anchor: { x: 100, y: 100 },
      delta: { x: -1000, y: -1000 },
      petSize: { width: 90, height: 66 },
      displays
    })).toEqual({ x: 0, y: 25 });

    expect(movePetAnchorByDelta({
      anchor: { x: 100, y: 100 },
      delta: { x: 10000, y: 10000 },
      petSize: { width: 90, height: 66 },
      displays
    })).toEqual({ x: 1350, y: 834 });
  });

  it("uses the display nearest to the requested pet anchor", () => {
    const displays = [
      {
        bounds: { x: 0, y: 0, width: 1440, height: 900 },
        workArea: { x: 0, y: 25, width: 1440, height: 875 }
      },
      {
        bounds: { x: 1440, y: 0, width: 1280, height: 720 },
        workArea: { x: 1440, y: 0, width: 1280, height: 720 }
      }
    ];

    const anchor = movePetAnchorByDelta({
      anchor: { x: 1500, y: 40 },
      delta: { x: 2000, y: 1000 },
      petSize: { width: 90, height: 66 },
      displays
    });

    expect(anchor).toEqual({ x: 2630, y: 654 });
  });

  it("crosses an adjacent display seam with incremental drag deltas", () => {
    const seamDisplays = [
      { workArea: { x: -1000, y: 0, width: 1000, height: 800 } },
      { workArea: { x: 0, y: 0, width: 800, height: 800 } }
    ];

    expect(movePetAnchorByDelta({
      anchor: { x: -88, y: 100 },
      delta: { x: 10, y: 0 },
      petSize: PET_SIZE,
      displays: seamDisplays
    })).toEqual({ x: -78, y: 100 });

    expect(movePetAnchorByDelta({
      anchor: { x: 0, y: 100 },
      delta: { x: -10, y: 0 },
      petSize: PET_SIZE,
      displays: seamDisplays
    })).toEqual({ x: -10, y: 100 });
  });

  it("crosses a vertical seam continuously but not through a staggered work-area gap", () => {
    expect(movePetAnchorByDelta({
      anchor: { x: 100, y: -88 },
      delta: { x: 0, y: 10 },
      petSize: PET_SIZE,
      displays: [
        { workArea: { x: 0, y: -800, width: 800, height: 800 } },
        { workArea: { x: 0, y: 0, width: 800, height: 800 } }
      ]
    })).toEqual({ x: 100, y: -78 });

    const staggeredDisplays = [
      { workArea: { x: -1000, y: 0, width: 1000, height: 800 } },
      { workArea: { x: 0, y: 100, width: 800, height: 700 } }
    ];
    expect(movePetAnchorByDelta({
      anchor: { x: -88, y: 20 },
      delta: { x: 10, y: 0 },
      petSize: PET_SIZE,
      displays: staggeredDisplays
    })).toEqual({ x: -88, y: 20 });
    expect(movePetAnchorByDelta({
      anchor: { x: -88, y: 100 },
      delta: { x: 10, y: 0 },
      petSize: PET_SIZE,
      displays: staggeredDisplays
    })).toEqual({ x: -78, y: 100 });
  });

  it("calculates a plain window position drag when the visible pet rect is unavailable", () => {
    expect(calculatePetWindowDragMove({
      currentBounds: { x: 80, y: 120, width: 90, height: 66 },
      delta: { x: 10.4, y: -20.6 },
      displays: []
    })).toEqual({
      kind: "window-position",
      position: {
        x: 90,
        y: 99
      }
    });
  });

  it("calculates clamped visible pet bounds and anchor for drag movement", () => {
    const displays = [
      {
        bounds: { x: 0, y: 0, width: 1440, height: 900 },
        workArea: { x: 0, y: 25, width: 1440, height: 875 }
      }
    ];

    expect(calculatePetWindowDragMove({
      currentBounds: { x: 20, y: 30, width: 320, height: 500 },
      delta: { x: -100, y: -1000 },
      visiblePetRect: { x: 1, y: 433, width: 90, height: 66 },
      displays
    })).toEqual({
      kind: "visible-pet-bounds",
      bounds: { x: -1, y: -408, width: 320, height: 500 },
      petAnchor: { x: 0, y: 25 },
      petSize: { width: 90, height: 66 }
    });
  });

  it("clamps an explicit debug override into the nearest work area", () => {
    expect(calculatePetWindowBounds({
      cursorPoint: { x: 100, y: 100 },
      displays: [
        {
          bounds: { x: 0, y: 0, width: 1440, height: 900 },
          workArea: { x: 0, y: 25, width: 1400, height: 835 }
        }
      ],
      windowSize: { width: 320, height: 500 },
      margin: 28,
      positionOverride: { x: 10_000, y: -10_000 }
    })).toEqual({
      x: 1080,
      y: 25,
      width: 320,
      height: 500
    });
  });

  it("keeps the initial compact pet fully inside a small work area", () => {
    expect(calculatePetWindowBounds({
      cursorPoint: { x: 50, y: 40 },
      displays: [
        {
          bounds: { x: 0, y: 0, width: 100, height: 80 },
          workArea: { x: 0, y: 0, width: 100, height: 80 }
        }
      ],
      windowSize: { width: 90, height: 66 },
      margin: 28
    })).toEqual({
      x: 10,
      y: 14,
      width: 90,
      height: 66
    });
  });

  it("clamps fallback window movement when a visible pet rect is unavailable", () => {
    expect(calculatePetWindowDragMove({
      currentBounds: { x: 100, y: 100, width: 90, height: 66 },
      delta: { x: -10_000, y: -10_000 },
      displays: [
        {
          bounds: { x: 0, y: 0, width: 1440, height: 900 },
          workArea: { x: 0, y: 25, width: 1400, height: 835 }
        }
      ]
    })).toEqual({
      kind: "window-position",
      position: { x: 0, y: 25 }
    });
  });
});
