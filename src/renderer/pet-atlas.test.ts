import { describe, expect, it } from "vitest";
import {
  CUSTOM_PET_SKIN_STORAGE_KEY,
  DEFAULT_PET_SKIN_ID,
  PET_ATLAS,
  PET_VISUAL_MAX_HEIGHT_PX,
  PET_VISUAL_MAX_WIDTH_PX,
  SELECTED_PET_SKIN_STORAGE_KEY,
  getConfiguredPetAtlas,
  getPetStateForTask,
  getPetSpriteStyle,
  isPetAtlasManifest,
  resolvePetAtlas,
  type PetAtlasManifest
} from "./pet-atlas";

const CUSTOM_MANIFEST: PetAtlasManifest = {
  displayName: "licensed local cat",
  slug: "licensed-local-cat",
  asset: "file:///Users/example/Library/Application%20Support/skfiy/skins/cat/atlas.png",
  frameWidth: 192,
  frameHeight: 208,
  columns: 8,
  rows: 9,
  source: "custom-user",
  states: {
    idle: { row: 0, frames: 6, frameMs: 170 },
    "running-right": { row: 1, frames: 8, frameMs: 90 },
    "running-left": { row: 2, frames: 8, frameMs: 90 },
    waving: { row: 3, frames: 6, frameMs: 120 },
    jumping: { row: 4, frames: 6, frameMs: 95 },
    failed: { row: 5, frames: 4, frameMs: 150 },
    waiting: { row: 6, frames: 6, frameMs: 190 },
    running: { row: 7, frames: 8, frameMs: 85 },
    review: { row: 8, frames: 6, frameMs: 135 }
  }
};

const ANIMATED_RASTER_MANIFEST: PetAtlasManifest = {
  ...CUSTOM_MANIFEST,
  slug: "animated-local-cat",
  asset: "file:///Users/example/Library/Application%20Support/skfiy/skins/cat/origin.webp",
  frameWidth: 144,
  frameHeight: 128,
  columns: 1,
  rows: 1,
  rendering: {
    mode: "animated-raster",
    ambientMotion: false,
    failureShake: false
  },
  layout: {
    hitboxWidth: 144,
    hitboxHeight: 128,
    visualScale: 1
  },
  states: {
    idle: { row: 0, frames: 1, frameMs: 100 },
    "running-right": { row: 0, frames: 1, frameMs: 100 },
    "running-left": { row: 0, frames: 1, frameMs: 100 },
    waving: { row: 0, frames: 1, frameMs: 100 },
    jumping: { row: 0, frames: 1, frameMs: 100 },
    failed: { row: 0, frames: 1, frameMs: 100 },
    waiting: { row: 0, frames: 1, frameMs: 100 },
    running: { row: 0, frames: 1, frameMs: 100 },
    review: { row: 0, frames: 1, frameMs: 100 }
  }
};

function createMemoryStorage(): Storage {
  const values = new Map<string, string>();

  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(values.keys())[index] ?? null;
    },
    removeItem(key: string) {
      values.delete(key);
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    }
  };
}

describe("pet atlas", () => {
  it("uses the black cat as the default bundled skin", () => {
    expect(DEFAULT_PET_SKIN_ID).toBe("skfiy-black-cat");
    expect(PET_ATLAS.slug).toBe("skfiy-black-cat");
    expect(PET_ATLAS.assetUrl).toContain("skfiy-black-cat-atlas.svg");
  });

  it("scales the default visual sprite into the motion-safe pet footprint", () => {
    const style = getPetSpriteStyle("idle");
    const visualScale = Number.parseFloat(style["--pet-visual-scale"]);

    expect(visualScale).toBeLessThan(0.5);
    expect(PET_ATLAS.frameWidth * visualScale).toBeLessThanOrEqual(PET_VISUAL_MAX_WIDTH_PX);
    expect(PET_ATLAS.frameHeight * visualScale).toBeLessThanOrEqual(PET_VISUAL_MAX_HEIGHT_PX);
  });

  it.each([
    { frameWidth: 1_000, frameHeight: 100 },
    { frameWidth: 100, frameHeight: 1_000 }
  ])("caps valid custom skin visuals to the motion-safe footprint", ({ frameWidth, frameHeight }) => {
    const manifest: PetAtlasManifest = {
      ...CUSTOM_MANIFEST,
      frameWidth,
      frameHeight,
      layout: {
        hitboxWidth: frameWidth,
        hitboxHeight: frameHeight,
        visualScale: 100
      }
    };
    const atlas = resolvePetAtlas({
      selectedSkinId: manifest.slug,
      customManifest: manifest
    });
    const style = getPetSpriteStyle("idle", atlas);
    const visualScale = Number.parseFloat(style["--pet-visual-scale"]);

    expect(isPetAtlasManifest(manifest)).toBe(true);
    expect(frameWidth * visualScale).toBeLessThanOrEqual(PET_VISUAL_MAX_WIDTH_PX);
    expect(frameHeight * visualScale).toBeLessThanOrEqual(PET_VISUAL_MAX_HEIGHT_PX);
  });

  it("turns a skin manifest into CSS variables without depending on backend state", () => {
    const atlas = resolvePetAtlas({
      selectedSkinId: CUSTOM_MANIFEST.slug,
      customManifest: CUSTOM_MANIFEST
    });
    const style = getPetSpriteStyle("review", atlas);

    expect(atlas.assetUrl).toBe(CUSTOM_MANIFEST.asset);
    expect(style["--pet-atlas-url"]).toContain(CUSTOM_MANIFEST.asset);
    expect(style["--pet-y"]).toBe("100%");
    expect(style["--pet-steps"]).toBe("5");
  });

  it("lets animated raster skins keep native image animation instead of sprite stepping", () => {
    const atlas = resolvePetAtlas({
      selectedSkinId: ANIMATED_RASTER_MANIFEST.slug,
      customManifest: ANIMATED_RASTER_MANIFEST
    });
    const style = getPetSpriteStyle("idle", atlas);

    expect(isPetAtlasManifest(ANIMATED_RASTER_MANIFEST)).toBe(true);
    expect(atlas.rendering).toEqual({
      mode: "animated-raster",
      ambientMotion: false,
      failureShake: false
    });
    expect(style["--pet-atlas-animation-name"]).toBe("none");
    expect(style["--pet-motion-animation-name"]).toBe("none");
    expect(style["--pet-failed-animation-name"]).toBe("none");
    expect(style["--pet-visual-scale"]).toBe("0.48");
    expect(style["--pet-bg-width"]).toBe("100%");
    expect(style["--pet-bg-height"]).toBe("100%");
  });

  it("does not trust a custom skin manifest injected through renderer storage", () => {
    const storage = createMemoryStorage();
    storage.setItem(SELECTED_PET_SKIN_STORAGE_KEY, CUSTOM_MANIFEST.slug);
    storage.setItem(CUSTOM_PET_SKIN_STORAGE_KEY, JSON.stringify(CUSTOM_MANIFEST));

    expect(isPetAtlasManifest(CUSTOM_MANIFEST)).toBe(true);
    expect(getConfiguredPetAtlas(storage).slug).toBe(DEFAULT_PET_SKIN_ID);
    expect(storage.getItem(CUSTOM_PET_SKIN_STORAGE_KEY)).toBeNull();
  });

  it("falls back to the default skin when custom storage is incomplete", () => {
    const storage = createMemoryStorage();
    storage.setItem(SELECTED_PET_SKIN_STORAGE_KEY, "broken-skin");
    storage.setItem(CUSTOM_PET_SKIN_STORAGE_KEY, JSON.stringify({ slug: "broken-skin" }));

    expect(getConfiguredPetAtlas(storage).slug).toBe("skfiy-black-cat");
  });

  it("falls back to the default skin for removed legacy bundled skin ids", () => {
    expect(resolvePetAtlas({ selectedSkinId: "skfiy-cloudbot" }).slug).toBe("skfiy-black-cat");
  });

  it("rejects remote custom assets and atlas states outside the declared grid", () => {
    expect(isPetAtlasManifest({
      ...CUSTOM_MANIFEST,
      asset: "https://example.com/remote-skin.png"
    })).toBe(false);
    expect(isPetAtlasManifest({
      ...CUSTOM_MANIFEST,
      asset: "file://example.com/remote-skin.png"
    })).toBe(false);
    expect(isPetAtlasManifest({
      ...CUSTOM_MANIFEST,
      states: {
        ...CUSTOM_MANIFEST.states,
        review: { row: CUSTOM_MANIFEST.rows, frames: 1, frameMs: 100 }
      }
    })).toBe(false);
    expect(isPetAtlasManifest({
      ...CUSTOM_MANIFEST,
      states: {
        ...CUSTOM_MANIFEST.states,
        review: { row: 0, frames: CUSTOM_MANIFEST.columns + 1, frameMs: 100 }
      }
    })).toBe(false);
  });

  it("uses neutral or failure motion for denied, cancelled, and blocked terminals", () => {
    expect(getPetStateForTask("denied")).toBe("idle");
    expect(getPetStateForTask("cancelled")).toBe("idle");
    expect(getPetStateForTask("blocked")).toBe("failed");
  });
});
