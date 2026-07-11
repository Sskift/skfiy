import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("pet accessibility styling", () => {
  it("keeps a visible keyboard focus ring and honors reduced motion", () => {
    const styles = readFileSync(path.join(process.cwd(), "src/renderer/styles.css"), "utf8");

    expect(styles).toContain(".skfiy-pet:focus-visible");
    expect(styles).toContain("outline: 2px solid #8ee8ff");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(styles).toContain("animation-iteration-count: 3");
  });
});
