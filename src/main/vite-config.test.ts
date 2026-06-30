import { describe, expect, it } from "vitest";
import { fixInvalidCssCalcSpacing } from "./vite-css-fixes";

describe("vite config", () => {
  it("patches invalid HeroUI calc spacing before CSS minification", () => {
    expect(fixInvalidCssCalcSpacing(
      "ms-[calc(100%-1.5rem)] ms-[calc(100%-1.15625rem)]"
    )).toBe(
      "ms-[calc(100% - 1.5rem)] ms-[calc(100% - 1.15625rem)]"
    );
  });
});
