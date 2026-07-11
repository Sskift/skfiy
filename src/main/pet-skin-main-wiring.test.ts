import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("pet skin product wiring", () => {
  it("keeps file selection and two-stage import in the main process", () => {
    const mainSource = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");

    expect(mainSource).toContain("createPetSkinController");
    expect(mainSource).toContain("dialog.showOpenDialog");
    expect(mainSource).toContain("SKFIY_SMOKE_PET_SKIN_SOURCE");
    expect(mainSource).toContain('ipcMain.handle("skfiy:get-pet-skin-state"');
    expect(mainSource).toContain('ipcMain.handle("skfiy:begin-pet-skin-import"');
    expect(mainSource).toContain('ipcMain.handle("skfiy:confirm-pet-skin-import"');
    expect(mainSource).toContain('ipcMain.handle("skfiy:cancel-pet-skin-import"');
    expect(mainSource).toContain('ipcMain.handle("skfiy:select-pet-skin"');
    expect(mainSource).toContain('ipcMain.handle("skfiy:reset-pet-skin"');
  });

  it("exposes narrow preload methods without accepting a renderer file path", () => {
    const preloadSource = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");
    const appTypesSource = readFileSync(path.join(process.cwd(), "src/renderer/app-types.ts"), "utf8");

    for (const method of [
      "getPetSkinState",
      "beginPetSkinImport",
      "confirmPetSkinImport",
      "cancelPetSkinImport",
      "selectPetSkin",
      "resetPetSkin"
    ]) {
      expect(preloadSource).toContain(`${method}(`);
      expect(appTypesSource).toContain(`${method}:`);
    }

    expect(preloadSource).toContain('ipcRenderer.invoke("skfiy:begin-pet-skin-import")');
    expect(appTypesSource).not.toContain("beginPetSkinImport: (sourcePath");
  });
});
