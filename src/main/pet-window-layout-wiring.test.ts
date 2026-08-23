import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("pet window layout wiring", () => {
  it("round-trips measured layout through narrow async IPC", () => {
    const mainSource = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const preloadSource = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");
    const appSource = readFileSync(path.join(process.cwd(), "src/renderer/App.tsx"), "utf8");

    expect(mainSource).toContain('ipcMain.handle("skfiy:set-window-mode"');
    expect(mainSource).toContain("visibleRectValue");
    expect(mainSource).toContain("panelSizeValue");
    expect(preloadSource).toContain('ipcRenderer.invoke(\n      "skfiy:set-window-mode"');
    expect(preloadSource).toContain("readPetWindowLayout(payload)");
    expect(preloadSource).toContain('ipcRenderer.on("skfiy:pet-window-layout-invalidated"');
    expect(appSource).toContain("readPetWindowModeMeasurement(");
    expect(appSource).toContain("revision === petWindowLayoutRevisionRef.current");
    expect(appSource).toContain("api.onPetWindowLayoutInvalidated(");
  });

  it("waits for the first layout before observing renderer resizes", () => {
    const appSource = readFileSync(path.join(process.cwd(), "src/renderer/App.tsx"), "utf8");

    const firstRequest = appSource.indexOf("await requestLayout();");
    const observerInstall = appSource.indexOf("resizeObserver = new ResizeObserver");
    expect(firstRequest).toBeGreaterThan(0);
    expect(observerInstall).toBeGreaterThan(firstRequest);
    expect(appSource).toContain("if (requestPending)");
    expect(appSource).toContain("rerunRequested = true");
    expect(appSource).not.toContain('api.setWindowMode("compact")');
  });
});
