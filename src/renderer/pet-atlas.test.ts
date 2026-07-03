import { describe, expect, it } from "vitest";
import {
  getPetSpriteStyle
} from "./pet-atlas";

describe("pet atlas", () => {
  it("scales pet hitbox and visual sprite for desktop use", () => {
    const style = getPetSpriteStyle("idle");

    expect(style["--pet-atlas-url"]).toContain("skfiy-black-cat-atlas.svg");
    expect(Number.parseFloat(style["--pet-visual-scale"])).toBeLessThan(0.5);
    expect(Number.parseInt(style["--pet-hitbox-width"], 10)).toBeLessThan(100);
  });
});
