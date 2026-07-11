import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("preload Browser Context source contract", () => {
  it("validates sanitized source snapshots and exposes only bounded source actions", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");

    expect(source).toContain("function isBrowserContextSourceSnapshot");
    expect(source).toContain("function isBrowserContextSourceScreenshot");
    expect(source).toContain('"screenshot"');
    expect(source).toContain("function createDisconnectedBrowserContextSourceSnapshot");
    expect(source).not.toContain("browserContext.visibleText");
    for (const method of [
      "getBrowserContextSource",
      "refreshBrowserContextSource",
      "selectBrowserContextTab",
      "pauseBrowserContextSource",
      "resumeBrowserContextSource",
      "clearBrowserContextSource",
      "disconnectBrowserContextSource",
      "onBrowserContextSourceChanged"
    ]) {
      expect(source).toContain(`${method}(`);
    }
    for (const channel of [
      "get-browser-context-source",
      "refresh-browser-context-source",
      "select-browser-context-tab",
      "pause-browser-context-source",
      "resume-browser-context-source",
      "clear-browser-context-source",
      "disconnect-browser-context-source",
      "browser-context-source-changed"
    ]) {
      expect(source).toContain(`skfiy:${channel}`);
    }
    expect(source).toContain("isPositiveInteger(tabId)");
    expect(source).toContain("ipcRenderer.removeListener(\"skfiy:browser-context-source-changed\"");
  });
});
