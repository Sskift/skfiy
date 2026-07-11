import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("pet accessibility styling", () => {
  const styles = readFileSync(path.join(process.cwd(), "src/renderer/styles.css"), "utf8");
  const components = readFileSync(path.join(process.cwd(), "src/renderer/app-components.tsx"), "utf8");

  function readRule(selector: string): string {
    const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = styles.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`));
    expect(match, `missing CSS rule for ${selector}`).not.toBeNull();
    return match?.[1] ?? "";
  }

  it("keeps the native-window pet button stationary inside a stage-sized hitbox", () => {
    const stageRule = readRule(".pet-stage");
    const petRule = readRule(".skfiy-pet");

    expect(stageRule).toContain("--pet-hitbox-width: 88px");
    expect(stageRule).toContain("--pet-hitbox-height: 88px");
    expect(petRule).toContain("left: 1px");
    expect(petRule).toContain("top: 1px");
    expect(petRule).toContain("width: var(--pet-hitbox-width)");
    expect(petRule).toContain("height: var(--pet-hitbox-height)");
    expect(petRule).not.toContain("animation-");
    expect(petRule).not.toContain("transform:");
  });

  it("separates visual motion from atlas animation and preserves finite terminal cycles", () => {
    expect(components).toContain('<span className="pet-motion-frame" aria-hidden="true">');
    expect(components).toContain('<span className="pet-sprite-frame" />');
    expect(readRule(".pet-motion-frame")).toContain(
      "animation-name: var(--pet-motion-animation-name, pet-bob)"
    );
    expect(readRule(".pet-sprite-frame")).toContain(
      "animation-name: var(--pet-atlas-animation-name, pet-atlas-play)"
    );
    expect(styles).toContain(".pet-stage.status-completed .pet-motion-frame");
    expect(styles).toContain("animation-iteration-count: 3");
  });

  it("keeps panels below the stage hitbox", () => {
    expect(readRule(".assistant-bubble")).toContain(
      "top: calc(var(--pet-hitbox-height) + 10px)"
    );
    expect(readRule(".assistant-bubble.settings-bubble")).toContain(
      "max-height: calc(100vh - var(--pet-hitbox-height) - 18px)"
    );
  });

  it("keeps a visible keyboard focus ring and disables visual motion for reduced motion", () => {
    const styles = readFileSync(path.join(process.cwd(), "src/renderer/styles.css"), "utf8");

    expect(styles).toContain(".skfiy-pet:focus-visible");
    expect(styles).toContain("outline: 2px solid #8ee8ff");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(styles).toContain(".pet-motion-frame,\n  .pet-sprite-frame");
    expect(styles).not.toContain(".skfiy-pet,\n  .pet-sprite-frame");
  });
});
