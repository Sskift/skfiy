import { describe, expect, it, vi } from "vitest";

import {
  createPetWindowLayoutStyle,
  readPetWindowModeMeasurement
} from "./app-pet-window-layout";

describe("app pet window layout", () => {
  it("reports the stable pet rect and measured panel content", () => {
    const pet = document.createElement("button");
    const panel = document.createElement("section");
    vi.spyOn(pet, "getBoundingClientRect").mockReturnValue({
      x: 1,
      y: 1,
      left: 1,
      top: 1,
      right: 89,
      bottom: 89,
      width: 88,
      height: 88,
      toJSON: () => ({})
    } as DOMRect);
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue({
      x: 8,
      y: 98,
      left: 8,
      top: 98,
      right: 276,
      bottom: 398,
      width: 268,
      height: 300,
      toJSON: () => ({})
    } as DOMRect);
    Object.defineProperties(panel, {
      scrollWidth: { configurable: true, value: 300 },
      scrollHeight: { configurable: true, value: 420 }
    });
    panel.dataset.panelPreferredWidth = "306";

    expect(readPetWindowModeMeasurement(pet, panel)).toEqual({
      visiblePetRect: { x: 1, y: 1, width: 88, height: 88 },
      panelSize: { width: 306, height: 420 }
    });
  });

  it("omits invalid zero-sized DOM measurements", () => {
    expect(readPetWindowModeMeasurement(
      document.createElement("button"),
      document.createElement("section")
    )).toEqual({});
  });

  it("turns main-owned placement into stage CSS variables", () => {
    expect(createPetWindowLayoutStyle({
      placement: "above-left",
      petOffset: { x: 231, y: 411 },
      windowSize: { width: 320, height: 500 }
    })).toEqual({
      "--pet-offset-x": "231px",
      "--pet-offset-y": "411px",
      "--pet-window-width": "320px",
      "--pet-window-height": "500px"
    });
  });
});
