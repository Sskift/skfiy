import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("pet display topology wiring", () => {
  it("rehomes the pet when macOS display topology or work-area metrics change", () => {
    const mainSource = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");

    expect(mainSource).toContain("applyPetWindowRehome");
    expect(mainSource).toContain('screen.on("display-added", rehomePetWindow)');
    expect(mainSource).toContain('screen.on("display-removed", rehomePetWindow)');
    expect(mainSource).toContain('screen.on("display-metrics-changed", rehomePetWindow)');
    expect(mainSource).toContain('mainWindow.webContents.send("skfiy:pet-window-layout-invalidated")');
  });
});
