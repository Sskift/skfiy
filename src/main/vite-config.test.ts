import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fixInvalidCssCalcSpacing } from "./vite-css-fixes";

describe("vite config", () => {
  it("uses relative asset URLs so Electron loadFile can render production builds", () => {
    const configSource = readFileSync(path.join(process.cwd(), "vite.config.ts"), "utf8");

    expect(configSource).toContain('base: "./"');
  });

  it("patches invalid HeroUI calc spacing before CSS minification", () => {
    expect(fixInvalidCssCalcSpacing(
      "ms-[calc(100%-1.5rem)] ms-[calc(100%-1.15625rem)]"
    )).toBe(
      "ms-[calc(100% - 1.5rem)] ms-[calc(100% - 1.15625rem)]"
    );
  });
});
