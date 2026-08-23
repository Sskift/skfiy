import { describe, expect, it, vi } from "vitest";
import type { BrowserPageContext } from "./browser-page-context";
import type { ChromeExtensionTabSummary } from "./chrome-extension-page-control";
import { createBrowserContextTurnController } from "./browser-context-turn-controller";

const NOW = Date.parse("2026-07-12T08:00:00.000Z");

describe("Browser Context turn controller", () => {
  it("discovers the active eligible tab and exposes only bounded metadata", async () => {
    const visibleText = "Private form value: api_token=page-secret";
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [
        tab({
          id: 42,
          windowId: 8,
          active: true,
          title: `  Work\u0000 queue ${"x".repeat(300)}  `,
          url: "https://work.example/path?token=query-secret#private",
          host: "work.example",
          screenshot: {
            state: "blocked",
            code: "chrome_capture_permission_missing",
            reason: "Chrome visible-tab capture permission is missing.",
            nextAction: "Grant Chrome capture permission."
          }
        })
      ],
      observeTab: async () => context({
        tabId: 42,
        windowId: 8,
        requestId: "private-request-id",
        url: "https://work.example/path?token=query-secret#private",
        host: "work.example",
        title: "Work queue",
        visibleText,
        metadata: {
          categories: [
            "title",
            "url",
            "visible_text",
            "forms",
            "interactive_elements",
            "raw_form_values"
          ],
          counts: {
            forms: 2,
            interactiveElements: 7,
            fillableForms: 1,
            sensitiveForms: 1,
            rawValues: 99
          }
        }
      })
    });

    const snapshot = await controller.refresh();

    expect(snapshot).toMatchObject({
      state: "ready",
      selectedTabId: 42,
      selectedWindowId: 8,
      title: "Work queue",
      host: "work.example",
      freshness: {
        state: "fresh",
        observedAt: "2026-07-12T08:00:00.000Z",
        ageMs: 0
      },
      preview: {
        categories: ["title", "url", "visible_text", "forms", "interactive_elements"],
        counts: {
          forms: 2,
          interactiveElements: 7,
          fillableForms: 1,
          sensitiveForms: 1
        },
        visibleTextChars: visibleText.length
      }
    });
    expect(snapshot.tabs).toHaveLength(1);
    expect(snapshot.tabs[0]).toMatchObject({
      tabId: 42,
      windowId: 8,
      state: "eligible",
      host: "work.example",
      screenshot: {
        state: "blocked",
        code: "chrome_capture_permission_missing",
        reason: "Chrome visible-tab capture permission is missing.",
        nextAction: "Grant Chrome capture permission."
      }
    });
    expect(snapshot.tabs[0]?.title?.length).toBeLessThanOrEqual(160);

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('"visibleText":');
    expect(serialized).not.toContain("page-secret");
    expect(serialized).not.toContain("query-secret");
    expect(serialized).not.toContain("private-request-id");
    expect(serialized).not.toContain("raw_form_values");
    expect(serialized).not.toContain("rawValues");
  });

  it("selects only a discovered eligible tab", async () => {
    const observeTab = vi.fn(async (tabId: number) => context({ tabId }));
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [
        tab({ id: 7, state: "blocked", eligible: false, blocker: "internal_chrome_page" }),
        tab({ id: 8 }),
        tab({
          id: 9,
          state: "blocked",
          eligible: false,
          blocker: "file_url_not_supported"
        }),
        tab({
          id: 10,
          state: "blocked",
          eligible: false,
          blocker: "content_script_not_loaded"
        })
      ],
      observeTab
    });

    await controller.refresh();
    expect(observeTab).not.toHaveBeenCalled();
    expect(controller.read().tabs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        tabId: 9,
        code: "file_url_not_supported",
        reason: "Only HTTP(S) pages are eligible for Browser Context."
      }),
      expect.objectContaining({
        tabId: 10,
        code: "content_script_not_loaded",
        reason: "The skfiy content script is not loaded in this Chrome tab."
      })
    ]));

    expect(await controller.selectTab(999)).toMatchObject({
      state: "blocked",
      code: "tab_not_discovered"
    });
    expect(await controller.selectTab(7)).toMatchObject({
      state: "blocked",
      code: "internal_chrome_page"
    });
    expect(observeTab).not.toHaveBeenCalled();

    expect(await controller.selectTab(8)).toMatchObject({
      state: "ready",
      selectedTabId: 8
    });
    expect(observeTab).toHaveBeenCalledTimes(1);
    expect(observeTab).toHaveBeenCalledWith(8);
  });

  it("bounds discovered tabs, preview counts, and visible-text size metadata", async () => {
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => Array.from({ length: 80 }, (_, index) => tab({
        id: index + 1,
        active: index === 0
      })),
      observeTab: async () => context({
        tabId: 1,
        visibleText: "x".repeat(20_000),
        metadata: {
          categories: Array.from({ length: 100 }, () => "visible_text"),
          counts: {
            forms: 99_999_999,
            interactiveElements: -1,
            fillableForms: 4.9,
            sensitiveForms: Number.NaN
          }
        }
      })
    });

    const snapshot = await controller.refresh();

    expect(snapshot.tabs).toHaveLength(50);
    expect(snapshot.preview).toEqual({
      categories: ["visible_text"],
      counts: {
        forms: 10_000,
        fillableForms: 4
      },
      visibleTextChars: 2_000
    });
  });

  it("fails closed when the observation identity does not match the selected tab", async () => {
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 42, windowId: 8 })],
      observeTab: async () => context({
        tabId: 43,
        windowId: 8,
        visibleText: "wrong tab private text"
      })
    });

    await controller.refresh();
    const snapshot = await controller.selectTab(42);

    expect(snapshot).toMatchObject({
      state: "target-mismatch",
      code: "target-mismatch",
      selectedTabId: 42
    });
    expect(JSON.stringify(snapshot)).not.toContain("wrong tab private text");
    expect(controller.consumeForTurn()).toBeUndefined();
  });

  it.each([
    ["request id", { requestId: undefined }, "blocked", "observation_identity_incomplete"],
    ["window id", { windowId: undefined }, "blocked", "observation_identity_incomplete"],
    ["selected window", { windowId: 9 }, "target-mismatch", "target-mismatch"]
  ] as const)(
    "fails closed when a ready observation lacks or mismatches its %s",
    async (_name, overrides, state, code) => {
      const controller = createBrowserContextTurnController({
        now: () => NOW,
        discoverTabs: async () => [tab({ id: 42, windowId: 8 })],
        observeTab: async () => context({
          ...overrides,
          visibleText: "identity-incomplete private text"
        })
      });

      await controller.refresh();
      const snapshot = await controller.selectTab(42);

      expect(snapshot).toMatchObject({ state, code, selectedTabId: 42 });
      expect(JSON.stringify(snapshot)).not.toContain("identity-incomplete private text");
      expect(controller.consumeForTurn()).toBeUndefined();
    }
  );

  it("does not advertise a discovered tab without complete tab and window identity as eligible", async () => {
    const observeTab = vi.fn(async () => context());
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 42, windowId: undefined })],
      observeTab
    });

    const snapshot = await controller.refresh();

    expect(snapshot).toMatchObject({
      state: "empty",
      tabs: [expect.objectContaining({
        tabId: 42,
        state: "blocked",
        code: "missing_tab_identity"
      })]
    });
    expect(observeTab).not.toHaveBeenCalled();
  });

  it.each([
    ["chrome://settings", "settings", "blocked", "observation_host_missing"],
    ["https://actual.example/path", "claimed.example", "target-mismatch", "target-mismatch"]
  ] as const)(
    "rejects a ready observation whose URL and host do not prove one eligible host (%s)",
    async (url, host, state, code) => {
      const controller = createBrowserContextTurnController({
        now: () => NOW,
        discoverTabs: async () => [tab({ id: 42 })],
        observeTab: async () => context({ url, host })
      });

      await controller.refresh();
      expect(await controller.selectTab(42)).toMatchObject({ state, code });
      expect(controller.consumeForTurn()).toBeUndefined();
    }
  );

  it("does not consume missing, partial, stale, or future-dated observations", async () => {
    let observed = context({ state: "partial" });
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 42 })],
      observeTab: async () => observed
    });

    await controller.refresh();
    expect(await controller.selectTab(42)).toMatchObject({ state: "partial" });
    expect(controller.consumeForTurn()).toBeUndefined();
    expect(controller.read().preview).toBeUndefined();
    expect(controller.consumeForTurn()).toBeUndefined();

    observed = context({ observedAt: new Date(NOW - 300_001).toISOString() });
    expect(await controller.selectTab(42)).toMatchObject({
      state: "stale",
      freshness: { state: "stale", ageMs: 300_001 }
    });
    expect(controller.consumeForTurn()).toBeUndefined();
    expect(controller.read()).toMatchObject({ state: "stale" });
    expect(controller.read().preview).toBeUndefined();

    observed = context({ observedAt: new Date(NOW + 30_001).toISOString() });
    expect(await controller.selectTab(42)).toMatchObject({
      state: "stale",
      freshness: { state: "stale" }
    });
    expect(controller.consumeForTurn()).toBeUndefined();

    observed = context({ observedAt: undefined });
    expect(await controller.selectTab(42)).toMatchObject({
      state: "stale",
      freshness: { state: "unknown" }
    });
    expect(controller.consumeForTurn()).toBeUndefined();
  });

  it("preserves context across pause and resume before consuming it once", async () => {
    const privateContext = context({ visibleText: "private one-shot page text" });
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 42, active: true })],
      observeTab: async () => privateContext
    });

    await controller.refresh();
    expect(controller.pause()).toMatchObject({
      state: "paused",
      selectedTabId: 42,
      freshness: { state: "fresh" }
    });
    expect(controller.resume()).toMatchObject({ state: "ready", selectedTabId: 42 });

    expect(controller.consumeForTurn()).toBe(privateContext);
    expect(controller.read()).toMatchObject({
      state: "empty",
      selectedTabId: 42
    });
    expect(controller.consumeForTurn()).toBeUndefined();
  });

  it("destroys paused private context when a turn attempts to consume it", async () => {
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 42, active: true })],
      observeTab: async () => context({ visibleText: "must stay one-turn scoped" })
    });

    await controller.refresh();
    controller.pause();

    expect(controller.consumeForTurn()).toBeUndefined();
    expect(controller.read().preview).toBeUndefined();
    expect(controller.resume()).toMatchObject({ state: "empty", selectedTabId: 42 });
    expect(controller.consumeForTurn()).toBeUndefined();
  });

  it("clears a paused attachment and immediately leaves the source empty", async () => {
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 42, active: true })],
      observeTab: async () => context({ visibleText: "clear this private text" })
    });

    await controller.refresh();
    controller.pause();

    expect(controller.clear()).toMatchObject({
      state: "empty",
      tabs: [expect.objectContaining({ tabId: 42 })],
      freshness: { state: "unknown" }
    });
    expect(controller.resume()).toMatchObject({ state: "empty" });
    expect(controller.consumeForTurn()).toBeUndefined();
  });

  it("keeps discovered tabs but prevents an in-flight refresh from reviving cleared context", async () => {
    const observation = deferred<BrowserPageContext>();
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 42, active: true })],
      observeTab: async () => observation.promise
    });

    const refresh = controller.refresh();
    await waitFor(() => controller.read().tabs.length === 1);
    expect(controller.clear()).toMatchObject({
      state: "empty",
      tabs: [expect.objectContaining({ tabId: 42 })]
    });

    observation.resolve(context({ tabId: 42, visibleText: "must not revive" }));
    await refresh;

    expect(controller.read()).toMatchObject({ state: "empty" });
    expect(controller.read().selectedTabId).toBeUndefined();
    expect(controller.consumeForTurn()).toBeUndefined();
  });

  it("disconnects destructively and prevents an in-flight selection from reviving state", async () => {
    const observation = deferred<BrowserPageContext>();
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 42 })],
      observeTab: async () => observation.promise
    });

    await controller.refresh();
    const selection = controller.selectTab(42);
    expect(controller.disconnect()).toEqual({
      state: "disconnected",
      tabs: [],
      freshness: { state: "unknown" }
    });

    observation.resolve(context({ tabId: 42, visibleText: "must not reconnect" }));
    await selection;

    expect(controller.read()).toEqual({
      state: "disconnected",
      tabs: [],
      freshness: { state: "unknown" }
    });
    expect(controller.resume()).toEqual(controller.read());
  });

  it("lets the newest asynchronous selection win", async () => {
    const first = deferred<BrowserPageContext>();
    const second = deferred<BrowserPageContext>();
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 1 }), tab({ id: 2 })],
      observeTab: (tabId) => tabId === 1 ? first.promise : second.promise
    });

    await controller.refresh();
    const selectFirst = controller.selectTab(1);
    const selectSecond = controller.selectTab(2);
    second.resolve(context({ tabId: 2, title: "Second" }));
    await selectSecond;
    first.resolve(context({ tabId: 1, title: "First" }));
    await selectFirst;

    expect(controller.read()).toMatchObject({
      state: "ready",
      selectedTabId: 2,
      title: "Second"
    });
  });

  it("does not let consumeForTurn race with an in-flight selection", async () => {
    const observation = deferred<BrowserPageContext>();
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 42 })],
      observeTab: async () => observation.promise
    });

    await controller.refresh();
    const selection = controller.selectTab(42);
    expect(controller.consumeForTurn()).toBeUndefined();
    observation.resolve(context({ tabId: 42, visibleText: "late private text" }));
    await selection;

    expect(controller.read()).toMatchObject({ state: "empty" });
    expect(controller.consumeForTurn()).toBeUndefined();
  });

  it("preserves host policy and Chrome site-access blockers as distinct states and codes", async () => {
    let blockedState: BrowserPageContext["state"] = "blocked_by_host_policy";
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => [tab({ id: 42 })],
      observeTab: async () => context({
        state: blockedState,
        tabId: undefined,
        reason: blockedState === "blocked_by_host_policy"
          ? "Host is denied by skfiy policy."
          : "Chrome site access is missing.",
        nextAction: blockedState === "blocked_by_host_policy"
          ? "Allow this host for the turn."
          : "Grant site access in the extension popup."
      })
    });

    await controller.refresh();
    expect(await controller.selectTab(42)).toMatchObject({
      state: "blocked_by_host_policy",
      code: "blocked_by_host_policy",
      reason: "Host is denied by skfiy policy."
    });
    expect(controller.consumeForTurn()).toBeUndefined();

    blockedState = "blocked_by_chrome_host_permission";
    expect(await controller.selectTab(42)).toMatchObject({
      state: "blocked_by_chrome_host_permission",
      code: "blocked_by_chrome_host_permission",
      reason: "Chrome site access is missing."
    });
    expect(controller.consumeForTurn()).toBeUndefined();
  });

  it.each([
    ["extension_disconnected", "disconnected"],
    ["native_host_unavailable", "unavailable"],
    ["tab_discovery_failed", "unavailable"]
  ] as const)("preserves the typed %s discovery blocker", async (code, state) => {
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => {
        throw Object.assign(new Error("bounded public reason"), { code });
      },
      observeTab: async () => context()
    });

    await expect(controller.refresh()).resolves.toMatchObject({ state, code });
  });

  it("sanitizes discovery failures without serializing URL query or form values", async () => {
    const controller = createBrowserContextTurnController({
      now: () => NOW,
      discoverTabs: async () => {
        throw new Error(
          "Could not inspect https://private.example/form?token=query-secret value=typed-secret"
        );
      },
      observeTab: async () => context()
    });

    const snapshot = await controller.refresh();

    expect(snapshot).toMatchObject({ state: "unavailable", code: "discovery_failed" });
    expect(JSON.stringify(snapshot)).not.toContain("query-secret");
    expect(JSON.stringify(snapshot)).not.toContain("typed-secret");
  });
});

function tab(overrides: Partial<ChromeExtensionTabSummary> = {}): ChromeExtensionTabSummary {
  return {
    id: 42,
    windowId: 8,
    title: "Example",
    url: "https://example.test/path",
    host: "example.test",
    state: "eligible",
    eligible: true,
    ...overrides
  };
}

function context(
  overrides: Record<string, unknown> = {}
): BrowserPageContext {
  return {
    state: "ready",
    tabId: 42,
    windowId: 8,
    requestId: "observe-context",
    host: "example.test",
    url: "https://example.test/path?private=query",
    title: "Example",
    visibleText: "Example page text",
    observedAt: new Date(NOW).toISOString(),
    metadata: {
      categories: ["title", "url", "visible_text"],
      counts: {}
    },
    ...overrides
  } as BrowserPageContext;
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((fulfill) => {
    resolve = fulfill;
  });
  return { promise, resolve };
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) {
      return;
    }
    await Promise.resolve();
  }
  throw new Error("Timed out waiting for Browser Context controller state.");
}
