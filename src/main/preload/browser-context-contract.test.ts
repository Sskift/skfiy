import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createDisconnectedBrowserContextSourceSnapshot,
  isBrowserContextSourceSnapshot
} from "./browser-context-contract";

describe("preload Browser Context source contract", () => {
  it("validates sanitized source snapshots and exposes only bounded source actions", () => {
    const preloadSource = readFileSync(path.join(process.cwd(), "src/main/preload.cts"), "utf8");
    const contractSource = readFileSync(
      path.join(process.cwd(), "src/main/preload/browser-context-contract.ts"),
      "utf8"
    );

    expect(preloadSource).toContain('from "./preload/browser-context-contract.js"');
    expect(preloadSource).not.toContain("function isBrowserContextSourceSnapshot");
    expect(contractSource).toContain("function isBrowserContextSourceSnapshot");
    expect(contractSource).toContain("function isBrowserContextSourceScreenshot");
    expect(contractSource).toContain('"screenshot"');
    expect(contractSource).toContain("function createDisconnectedBrowserContextSourceSnapshot");
    expect(preloadSource).not.toContain("browserContext.visibleText");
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
      expect(preloadSource).toContain(`${method}(`);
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
      expect(preloadSource).toContain(`skfiy:${channel}`);
    }
    expect(preloadSource).toContain("isPositiveInteger(tabId)");
    expect(preloadSource).toContain("ipcRenderer.removeListener(\"skfiy:browser-context-source-changed\"");
  });

  it("accepts bounded ready snapshots and rejects structurally unsafe payloads", () => {
    const ready = {
      state: "ready",
      tabs: [{
        tabId: 7,
        windowId: 3,
        state: "eligible",
        title: "Example",
        host: "example.com",
        screenshot: { state: "available" }
      }],
      selectedTabId: 7,
      selectedWindowId: 3,
      title: "Example",
      host: "example.com",
      freshness: {
        state: "fresh",
        observedAt: "2026-07-13T04:00:00.000Z",
        ageMs: 250
      },
      preview: {
        categories: ["title", "visible_text"],
        counts: { interactiveElements: 4 },
        visibleTextChars: 120
      }
    };

    expect(isBrowserContextSourceSnapshot(ready)).toBe(true);
    expect(isBrowserContextSourceSnapshot({ ...ready, unexpected: true })).toBe(false);
    expect(isBrowserContextSourceSnapshot({ ...ready, preview: undefined })).toBe(false);
    expect(isBrowserContextSourceSnapshot({ ...ready, host: "https://example.com" })).toBe(false);
  });

  it("creates the canonical disconnected fallback snapshot", () => {
    expect(createDisconnectedBrowserContextSourceSnapshot()).toEqual({
      state: "disconnected",
      tabs: [],
      freshness: { state: "unknown" }
    });
  });
});
