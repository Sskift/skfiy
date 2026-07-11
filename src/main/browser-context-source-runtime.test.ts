import { describe, expect, it, vi } from "vitest";
import {
  BrowserContextSourceRuntimeError,
  createBrowserContextSourceRuntime
} from "./browser-context-source-runtime";

const EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";
const NOW = "2026-07-12T08:00:00.000Z";

describe("Browser Context source runtime", () => {
  it("uses the live extension identity for bounded tab discovery", async () => {
    const discoverTabs = vi.fn(async (input) => ({
      schemaVersion: 1 as const,
      result: "verified" as const,
      extensionId: input.extensionId,
      wakeUrl: `chrome-extension://${input.extensionId}/popup.html`,
      tabs: [{
        id: 42,
        windowId: 7,
        title: "Work queue",
        host: "work.example",
        state: "eligible" as const,
        eligible: true
      }],
      extensionConnection: connected()
    }));
    const readNativeHostStatus = vi.fn();
    const runtime = createBrowserContextSourceRuntime({
      homeDir: "/Users/tester",
      cliShimPath: "/repo/dist/skfiy",
      now: () => Date.parse(NOW),
      createRequestId: () => "tabs-request",
      readConnectionStatus: async () => connected(),
      readNativeHostStatus,
      discoverTabs,
      observePage: vi.fn()
    });

    await expect(runtime.discoverTabs()).resolves.toEqual([
      expect.objectContaining({ id: 42, eligible: true })
    ]);
    expect(discoverTabs).toHaveBeenCalledWith(expect.objectContaining({
      extensionId: EXTENSION_ID,
      homeDir: "/Users/tester",
      requestId: "tabs-request",
      generatedAt: NOW
    }));
    expect(readNativeHostStatus).not.toHaveBeenCalled();
  });

  it("falls back to the installed native-host origin when no live launch origin exists", async () => {
    const discoverTabs = vi.fn(async (input) => ({
      schemaVersion: 1 as const,
      result: "verified" as const,
      extensionId: input.extensionId,
      wakeUrl: "chrome-extension://wake",
      tabs: [],
      extensionConnection: disconnected()
    }));
    const runtime = createBrowserContextSourceRuntime({
      homeDir: "/Users/tester",
      cliShimPath: "/repo/dist/skfiy",
      now: () => Date.parse(NOW),
      createRequestId: () => "tabs-request",
      readConnectionStatus: async () => disconnected(),
      readNativeHostStatus: async () => ({
        state: "installed",
        manifestDiagnostics: {
          installedAllowedOrigins: [`chrome-extension://${EXTENSION_ID}/`]
        }
      }),
      discoverTabs,
      observePage: vi.fn()
    });

    await runtime.discoverTabs();
    expect(discoverTabs).toHaveBeenCalledWith(expect.objectContaining({
      extensionId: EXTENSION_ID
    }));
  });

  it("returns a typed native-host error without opening Chrome when setup is missing", async () => {
    const discoverTabs = vi.fn();
    const runtime = createBrowserContextSourceRuntime({
      homeDir: "/Users/tester",
      cliShimPath: "/repo/dist/skfiy",
      now: () => Date.parse(NOW),
      readConnectionStatus: async () => disconnected(),
      readNativeHostStatus: async () => ({ state: "missing" }),
      discoverTabs,
      observePage: vi.fn()
    });

    await expect(runtime.discoverTabs()).rejects.toMatchObject({
      name: "BrowserContextSourceRuntimeError",
      code: "native_host_unavailable"
    });
    expect(discoverTabs).not.toHaveBeenCalled();
  });

  it("observes one explicit target and normalizes only matching fresh evidence", async () => {
    const observePage = vi.fn(async (input) => ({
      schemaVersion: 1 as const,
      result: "verified" as const,
      action: "observe" as const,
      extensionId: input.extensionId,
      wakeUrl: "chrome-extension://wake",
      extensionConnection: connected({
        requestId: input.requestId,
        pageObservation: {
          result: "passed",
          state: "ready",
          requestId: input.requestId,
          observedAt: NOW,
          tabId: 42,
          windowId: 7,
          host: "work.example",
          url: "https://work.example/queue",
          title: "Work queue",
          visibleText: "Bounded page text"
        }
      })
    }));
    const runtime = createBrowserContextSourceRuntime({
      homeDir: "/Users/tester",
      cliShimPath: "/repo/dist/skfiy",
      now: () => Date.parse(NOW),
      createRequestId: () => "observe-request",
      readConnectionStatus: async () => connected(),
      readNativeHostStatus: vi.fn(),
      discoverTabs: vi.fn(),
      observePage
    });

    await expect(runtime.observeTab(42)).resolves.toMatchObject({
      state: "ready",
      tabId: 42,
      windowId: 7,
      host: "work.example",
      requestId: "observe-request",
      observedAt: NOW
    });
    expect(observePage).toHaveBeenCalledWith(expect.objectContaining({
      action: "observe",
      extensionId: EXTENSION_ID,
      targetTabId: 42,
      requestId: "observe-request",
      generatedAt: NOW
    }));
  });

  it("does not leak runtime error details through its typed public reason", () => {
    const error = new BrowserContextSourceRuntimeError(
      "tab_discovery_failed",
      "https://private.example/?token=secret"
    );

    expect(error.code).toBe("tab_discovery_failed");
    expect(error.message).not.toContain("private.example");
    expect(error.message).not.toContain("secret");
  });
});

function connected(overrides = {}) {
  return {
    state: "connected" as const,
    liveConnection: "connected" as const,
    path: "/tmp/chrome-extension-connection.json",
    observedAt: NOW,
    launchOrigin: `chrome-extension://${EXTENSION_ID}/`,
    ...overrides
  };
}

function disconnected() {
  return {
    state: "unknown" as const,
    liveConnection: "unknown" as const,
    path: "/tmp/chrome-extension-connection.json"
  };
}
