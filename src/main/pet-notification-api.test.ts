import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("pet notification product API", () => {
  it("keeps renderer notification requests narrow across preload and main", () => {
    const mainSource = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const preloadSource = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");
    const rendererTypes = readFileSync(path.join(process.cwd(), "src/renderer/app-types.ts"), "utf8");

    expect(mainSource).toContain('ipcMain.handle("skfiy:notify-pet-attention"');
    expect(mainSource).toContain("createPetNotificationCoordinator");
    expect(mainSource).toContain("createAutomationMonitorNotificationCoordinator");
    expect(mainSource).toContain("onRunTerminal: showAutomationMonitorNotification");
    expect(preloadSource).toContain('ipcRenderer.invoke("skfiy:notify-pet-attention"');
    expect(rendererTypes).toContain("notifyPetAttention: (input: PetAttentionRequest) => Promise<void>");
  });
});
