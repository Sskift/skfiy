import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const RENDERER_ASSETS_DIR = path.resolve(process.cwd(), "src/renderer/assets");

describe("pet skin release asset boundary", () => {
  it("bundles only manifest-declared original assets", () => {
    const entries = readdirSync(RENDERER_ASSETS_DIR).sort();
    const manifestNames = entries.filter((name) => name.endsWith(".pet.json"));
    const manifests = manifestNames.map((name) => JSON.parse(
      readFileSync(path.join(RENDERER_ASSETS_DIR, name), "utf8")
    ));
    const declaredAssets = manifests.map((manifest) => manifest.asset).sort();
    const bundledAssets = entries.filter((name) => !name.endsWith(".pet.json"));

    expect(manifests.length).toBeGreaterThan(0);
    expect(manifests.every((manifest) => manifest.source === "bundled-original")).toBe(true);
    expect(manifests.every((manifest) => manifest.origin?.redistribution !== "local-only")).toBe(true);
    expect(declaredAssets).toEqual(bundledAssets);
  });
});
