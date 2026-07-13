import {
  MAX_BROWSER_CONTEXT_PREVIEW_COUNT,
  MAX_BROWSER_CONTEXT_PREVIEW_VISIBLE_TEXT_CHARS,
  MAX_BROWSER_CONTEXT_SOURCE_TABS,
  MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS,
  MAX_BROWSER_CONTEXT_SOURCE_TITLE_CHARS,
  type BrowserContextSourceFreshness,
  type BrowserContextSourcePreview,
  type BrowserContextSourceScreenshot,
  type BrowserContextSourceSnapshot,
  type BrowserContextSourceTabSnapshot
} from "../../shared/browser-context-source.js";

const browserContextSourceSnapshotKeys = new Set([
  "state",
  "code",
  "tabs",
  "selectedTabId",
  "selectedWindowId",
  "title",
  "host",
  "reason",
  "nextAction",
  "freshness",
  "preview"
]);
const browserContextSourceTabKeys = new Set([
  "tabId",
  "windowId",
  "title",
  "host",
  "state",
  "code",
  "reason",
  "nextAction",
  "screenshot"
]);
const browserContextSourceScreenshotKeys = new Set([
  "state",
  "code",
  "reason",
  "nextAction"
]);
const browserContextSourceFreshnessKeys = new Set(["state", "observedAt", "ageMs"]);
const browserContextSourcePreviewKeys = new Set([
  "categories",
  "counts",
  "visibleTextChars"
]);
const browserContextSourcePreviewCountKeys = new Set([
  "forms",
  "interactiveElements",
  "fillableForms",
  "sensitiveForms"
]);

export function isBrowserContextSourceSnapshot(
  value: unknown
): value is BrowserContextSourceSnapshot {
  const snapshot = readRecord(value);
  if (!snapshot || !hasStrictKeys(
    snapshot,
    browserContextSourceSnapshotKeys,
    ["state", "tabs", "freshness"]
  )) {
    return false;
  }
  if (
    !isBrowserContextSourceState(snapshot.state)
    || (snapshot.code !== undefined && !isBrowserContextSourceCode(snapshot.code))
    || !Array.isArray(snapshot.tabs)
    || snapshot.tabs.length > MAX_BROWSER_CONTEXT_SOURCE_TABS
    || !snapshot.tabs.every(isBrowserContextSourceTab)
    || (snapshot.selectedTabId !== undefined && !isPositiveInteger(snapshot.selectedTabId))
    || (snapshot.selectedWindowId !== undefined && !isPositiveInteger(snapshot.selectedWindowId))
    || !isOptionalBrowserContextSourceText(snapshot.title, MAX_BROWSER_CONTEXT_SOURCE_TITLE_CHARS)
    || !isOptionalBrowserContextSourceHost(snapshot.host)
    || !isOptionalBrowserContextSourceText(snapshot.reason, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
    || !isOptionalBrowserContextSourceText(snapshot.nextAction, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
    || !isBrowserContextSourceFreshness(snapshot.freshness)
    || (snapshot.preview !== undefined && !isBrowserContextSourcePreview(snapshot.preview))
  ) {
    return false;
  }

  if (snapshot.state === "disconnected") {
    return snapshot.tabs.length === 0
      && snapshot.selectedTabId === undefined
      && snapshot.preview === undefined
      && (snapshot.freshness as BrowserContextSourceFreshness).state === "unknown";
  }
  if (snapshot.state === "ready") {
    return isPositiveInteger(snapshot.selectedTabId)
      && typeof snapshot.host === "string"
      && (snapshot.freshness as BrowserContextSourceFreshness).state === "fresh"
      && snapshot.preview !== undefined;
  }
  return true;
}

function isBrowserContextSourceTab(value: unknown): value is BrowserContextSourceTabSnapshot {
  const tab = readRecord(value);
  return Boolean(
    tab
    && hasStrictKeys(tab, browserContextSourceTabKeys, ["state"])
    && (tab.state === "eligible" || tab.state === "blocked")
    && (tab.tabId === undefined || isPositiveInteger(tab.tabId))
    && (tab.windowId === undefined || isPositiveInteger(tab.windowId))
    && isOptionalBrowserContextSourceText(tab.title, MAX_BROWSER_CONTEXT_SOURCE_TITLE_CHARS)
    && isOptionalBrowserContextSourceHost(tab.host)
    && (tab.code === undefined || isBrowserContextSourceCode(tab.code))
    && isOptionalBrowserContextSourceText(tab.reason, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
    && isOptionalBrowserContextSourceText(tab.nextAction, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
    && (tab.screenshot === undefined || isBrowserContextSourceScreenshot(tab.screenshot))
    && (
      tab.state !== "eligible"
      || (isPositiveInteger(tab.tabId) && isPositiveInteger(tab.windowId))
    )
  );
}

function isBrowserContextSourceScreenshot(
  value: unknown
): value is BrowserContextSourceScreenshot {
  const screenshot = readRecord(value);
  if (
    !screenshot
    || !hasStrictKeys(screenshot, browserContextSourceScreenshotKeys, ["state"])
    || (
      screenshot.state !== "available"
      && screenshot.state !== "blocked"
      && screenshot.state !== "unknown"
    )
    || (screenshot.code !== undefined && !isBrowserContextSourceCode(screenshot.code))
    || !isOptionalBrowserContextSourceText(screenshot.reason, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
    || !isOptionalBrowserContextSourceText(screenshot.nextAction, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
  ) {
    return false;
  }
  return screenshot.state === "available" || typeof screenshot.code === "string";
}

function isBrowserContextSourceFreshness(value: unknown): value is BrowserContextSourceFreshness {
  const freshness = readRecord(value);
  if (!freshness || !hasStrictKeys(
    freshness,
    browserContextSourceFreshnessKeys,
    ["state"]
  )) {
    return false;
  }
  return (freshness.state === "fresh" || freshness.state === "stale" || freshness.state === "unknown")
    && (
      freshness.observedAt === undefined
      || (typeof freshness.observedAt === "string" && Number.isFinite(Date.parse(freshness.observedAt)))
    )
    && (
      freshness.ageMs === undefined
      || (
        typeof freshness.ageMs === "number"
        && Number.isFinite(freshness.ageMs)
        && freshness.ageMs >= 0
      )
    )
    && (freshness.state === "unknown" || typeof freshness.observedAt === "string");
}

function isBrowserContextSourcePreview(value: unknown): value is BrowserContextSourcePreview {
  const preview = readRecord(value);
  const counts = readRecord(preview?.counts);
  if (
    !preview
    || !hasStrictKeys(
      preview,
      browserContextSourcePreviewKeys,
      ["categories", "counts", "visibleTextChars"]
    )
    || !Array.isArray(preview.categories)
    || preview.categories.length > 5
    || preview.categories.some((category, index, categories) => (
      !isBrowserContextPreviewCategory(category) || categories.indexOf(category) !== index
    ))
    || !counts
    || !hasStrictKeys(counts, browserContextSourcePreviewCountKeys, [])
    || !Object.values(counts).every((count) => isBrowserContextPreviewCount(count))
    || !isBrowserContextPreviewCount(
      preview.visibleTextChars,
      MAX_BROWSER_CONTEXT_PREVIEW_VISIBLE_TEXT_CHARS
    )
  ) {
    return false;
  }
  return true;
}

function isBrowserContextSourceState(value: unknown): boolean {
  return value === "disconnected"
    || value === "discovering"
    || value === "selecting"
    || value === "empty"
    || value === "ready"
    || value === "partial"
    || value === "paused"
    || value === "blocked"
    || value === "blocked_by_chrome_host_permission"
    || value === "blocked_by_host_policy"
    || value === "active_tab_unavailable"
    || value === "content_script_not_loaded"
    || value === "not_loaded"
    || value === "sensitive-paused"
    || value === "not-probed"
    || value === "missing"
    || value === "target-mismatch"
    || value === "stale"
    || value === "unavailable";
}

function isBrowserContextPreviewCategory(value: unknown): boolean {
  return value === "title"
    || value === "url"
    || value === "visible_text"
    || value === "forms"
    || value === "interactive_elements";
}

function isBrowserContextPreviewCount(
  value: unknown,
  maximum = MAX_BROWSER_CONTEXT_PREVIEW_COUNT
): boolean {
  return typeof value === "number"
    && Number.isInteger(value)
    && value >= 0
    && value <= maximum;
}

function isBrowserContextSourceCode(value: unknown): boolean {
  return typeof value === "string" && /^[a-z0-9_-]{1,64}$/u.test(value);
}

function isOptionalBrowserContextSourceText(value: unknown, maximum: number): boolean {
  return value === undefined || (
    typeof value === "string"
    && value.length > 0
    && value.length <= maximum
    && !/[\u0000-\u001f\u007f]/u.test(value)
  );
}

function isOptionalBrowserContextSourceHost(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value !== "string" || value.length === 0 || value.length > 255) return false;
  try {
    const url = new URL(`https://${value}`);
    return url.host === value;
  } catch {
    return false;
  }
}

export function createDisconnectedBrowserContextSourceSnapshot(): BrowserContextSourceSnapshot {
  return {
    state: "disconnected",
    tabs: [],
    freshness: { state: "unknown" }
  };
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function hasStrictKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  required: readonly string[]
): boolean {
  return Object.keys(record).every((key) => allowed.has(key))
    && required.every((key) => Object.hasOwn(record, key));
}
