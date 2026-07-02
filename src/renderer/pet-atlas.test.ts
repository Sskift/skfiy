import { describe, expect, it } from "vitest";
import {
  DEFAULT_PET_SKIN_ID,
  PET_ATLAS,
  getPetSpriteStyle
} from "./pet-atlas";

describe("pet atlas", () => {
  it("uses the black cat as the default bundled skin", () => {
    expect(DEFAULT_PET_SKIN_ID).toBe("skfiy-black-cat");
    expect(PET_ATLAS.slug).toBe("skfiy-black-cat");
    expect(PET_ATLAS.assetUrl).toContain("skfiy-black-cat-atlas.svg");
  });

  it("scales pet hitbox and visual sprite for desktop use", () => {
    const style = getPetSpriteStyle("idle");

    expect(Number.parseFloat(style["--pet-visual-scale"])).toBeLessThan(0.5);
    expect(Number.parseInt(style["--pet-hitbox-width"], 10)).toBeLessThan(100);
  });
});
