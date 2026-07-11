import { describe, expect, it } from "vitest";

import {
  createBrowserPageContextReadFailure,
  readLatestBrowserPageContext
} from "./main-browser-context-reader";
import type { ChromeExtensionConnectionStatus } from "./chrome-native-host";

describe("main Browser Context reader", () => {
  it("reads Chrome extension connection status into Browser Context", async () => {
    const connection: ChromeExtensionConnectionStatus = {
      state: "connected",
      liveConnection: "connected",
      path: "/tmp/skfiy/chrome-connection.json",
      observedAt: "2026-07-07T00:00:02.000Z",
      requestId: "observe-current",
      pageControl: {
        state: "ready"
      },
      pageObservation: {
        result: "passed",
        state: "ready",
        requestId: "observe-current",
        tabId: 42,
        windowId: 7,
        host: "example.test",
        url: "https://example.test/current",
        title: "Current tab",
        visibleText: "Visible page text",
        observedAt: "2026-07-07T00:00:01.000Z"
      }
    };
    const calls: string[] = [];

    await expect(readLatestBrowserPageContext({
      homeDir: "/Users/tester",
      generatedAt: "2026-07-07T00:00:02.000Z",
      targetTabId: 42,
      readConnectionStatus: async ({ homeDir, generatedAt }) => {
        calls.push(`${homeDir}:${generatedAt}`);
        return connection;
      }
    })).resolves.toEqual({
      state: "ready",
      tabId: 42,
      windowId: 7,
      requestId: "observe-current",
      host: "example.test",
      url: "https://example.test/current",
      title: "Current tab",
      visibleText: "Visible page text",
      observedAt: "2026-07-07T00:00:01.000Z",
      ageSeconds: 1,
      metadata: {
        categories: ["title", "url", "visible_text"]
      }
    });
    expect(calls).toEqual(["/Users/tester:2026-07-07T00:00:02.000Z"]);
  });

  it("uses an injected clock to expire page evidence independently from connection status", async () => {
    await expect(readLatestBrowserPageContext({
      homeDir: "/Users/tester",
      now: () => new Date("2026-07-07T00:10:00.000Z"),
      readConnectionStatus: async () => ({
        state: "connected",
        liveConnection: "connected",
        path: "/tmp/skfiy/chrome-connection.json",
        observedAt: "2026-07-07T00:10:00.000Z",
        latestCommand: {
          observedAt: "2026-07-07T00:00:00.000Z",
          messageType: "skfiy.page.observe",
          requestId: "observe-old",
          pageObservation: {
            result: "passed",
            state: "ready",
            requestId: "observe-old",
            observedAt: "2026-07-07T00:00:00.000Z",
            tabId: 42,
            windowId: 7,
            host: "example.test",
            url: "https://example.test/old",
            visibleText: "Old private text"
          }
        }
      })
    })).resolves.toMatchObject({
      state: "stale",
      observedAt: "2026-07-07T00:00:00.000Z"
    });
  });

  it("maps Browser Context read failures to the unavailable fallback", async () => {
    await expect(readLatestBrowserPageContext({
      homeDir: "/Users/tester",
      readConnectionStatus: async () => {
        throw new Error("native host missing");
      }
    })).resolves.toEqual({
      state: "unavailable",
      reason: "native host missing",
      nextAction: "Open an http or https page in Chrome and refresh the skfiy extension."
    });

    expect(createBrowserPageContextReadFailure("boom")).toEqual({
      state: "unavailable",
      reason: "Chrome extension diagnostics could not be read.",
      nextAction: "Open an http or https page in Chrome and refresh the skfiy extension."
    });
  });
});
