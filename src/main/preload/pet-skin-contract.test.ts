import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createDefaultPetSkinState,
  createPetSkinBlockedResult,
  readBeginPetSkinImportResult,
  readPetSkinIdentifier,
  readPetSkinManifest,
  readPetSkinState
} from "./pet-skin-contract";

const stateNames = [
  "idle",
  "running-right",
  "running-left",
  "waving",
  "jumping",
  "failed",
  "waiting",
  "running",
  "review"
] as const;

function createManifest() {
  return {
    displayName: "Night Cat",
    slug: "night-cat",
    asset: "file:///Users/example/night-cat.png",
    frameWidth: 64,
    frameHeight: 64,
    columns: 4,
    rows: stateNames.length,
    source: "custom-user",
    origin: "must-not-cross-the-preload-boundary",
    rendering: {
      mode: "sprite-atlas",
      ambientMotion: true,
      failureShake: false
    },
    layout: {
      hitboxWidth: 48,
      hitboxHeight: 52,
      visualScale: 1.25
    },
    states: Object.fromEntries(
      stateNames.map((name, row) => [name, { row, frames: 4, frameMs: 120 }])
    )
  };
}

describe("preload Pet Skin contract", () => {
  it("keeps Pet Skin validation outside the preload entrypoint", () => {
    const preloadSource = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");
    const contractSource = readFileSync(
      path.join(process.cwd(), "src/main/preload/pet-skin-contract.ts"),
      "utf8"
    );

    expect(preloadSource).toContain('from "./preload/pet-skin-contract.js"');
    expect(preloadSource).not.toContain("function readPetSkinManifest");
    expect(contractSource).toContain("function readPetSkinManifest");
  });

  it("accepts safe local manifests and strips main-process-only fields", () => {
    const manifest = readPetSkinManifest(createManifest());

    expect(manifest).toMatchObject({
      displayName: "Night Cat",
      slug: "night-cat",
      asset: "file:///Users/example/night-cat.png",
      source: "custom-user"
    });
    expect(manifest).not.toHaveProperty("origin");
    expect(manifest?.states.review).toEqual({ row: 8, frames: 4, frameMs: 120 });
  });

  it("rejects remote assets and malformed required animation states", () => {
    expect(readPetSkinManifest({ ...createManifest(), asset: "https://example.com/cat.png" }))
      .toBeNull();
    expect(readPetSkinManifest({
      ...createManifest(),
      states: { ...createManifest().states, review: { row: 99, frames: 4, frameMs: 120 } }
    })).toBeNull();
  });

  it("normalizes renderer results and canonical fallbacks", () => {
    const manifest = createManifest();

    expect(readPetSkinState({ selectedSkinId: "night-cat", installedSkin: manifest }))
      .toMatchObject({ selectedSkinId: "night-cat" });
    expect(readBeginPetSkinImportResult({
      result: "preview-ready",
      previewId: "preview-1",
      manifest
    })).toMatchObject({ result: "preview-ready", previewId: "preview-1" });
    expect(createDefaultPetSkinState()).toEqual({
      selectedSkinId: "skfiy-black-cat",
      installedSkin: null
    });
    expect(createPetSkinBlockedResult("stale-preview")).toEqual({
      result: "blocked",
      reason: "stale-preview",
      message: "皮肤预览已过期，请重新选择本地图片。"
    });
    expect(readPetSkinIdentifier("  preview-1  ")).toBe("preview-1");
    expect(readPetSkinIdentifier("../preview")).toBe("");
  });
});
