export const MAX_BROWSER_CONTEXT_SOURCE_TABS = 50;
export const MAX_BROWSER_CONTEXT_SOURCE_TITLE_CHARS = 160;
export const MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS = 320;
export const MAX_BROWSER_CONTEXT_PREVIEW_COUNT = 10_000;
export const MAX_BROWSER_CONTEXT_PREVIEW_VISIBLE_TEXT_CHARS = 2_000;
export const BROWSER_CONTEXT_SOURCE_FRESHNESS_MS = 300_000;

export type BrowserContextSourceState =
  | "disconnected"
  | "discovering"
  | "selecting"
  | "empty"
  | "ready"
  | "partial"
  | "paused"
  | "blocked"
  | "blocked_by_chrome_host_permission"
  | "blocked_by_host_policy"
  | "active_tab_unavailable"
  | "content_script_not_loaded"
  | "not_loaded"
  | "sensitive-paused"
  | "not-probed"
  | "missing"
  | "target-mismatch"
  | "stale"
  | "unavailable";

export type BrowserContextSourceFreshnessState = "fresh" | "stale" | "unknown";

export type BrowserContextPreviewCategory =
  | "title"
  | "url"
  | "visible_text"
  | "forms"
  | "interactive_elements";

export interface BrowserContextSourceFreshness {
  state: BrowserContextSourceFreshnessState;
  observedAt?: string;
  ageMs?: number;
}

export interface BrowserContextSourcePreviewCounts {
  forms?: number;
  interactiveElements?: number;
  fillableForms?: number;
  sensitiveForms?: number;
}

export interface BrowserContextSourcePreview {
  categories: BrowserContextPreviewCategory[];
  counts: BrowserContextSourcePreviewCounts;
  visibleTextChars: number;
}

export interface BrowserContextSourceScreenshot {
  state: "available" | "blocked" | "unknown";
  code?: string;
  reason?: string;
  nextAction?: string;
}

export interface BrowserContextSourceTabSnapshot {
  tabId?: number;
  windowId?: number;
  title?: string;
  host?: string;
  state: "eligible" | "blocked";
  code?: string;
  reason?: string;
  nextAction?: string;
  screenshot?: BrowserContextSourceScreenshot;
}

export interface BrowserContextSourceSnapshot {
  state: BrowserContextSourceState;
  code?: string;
  tabs: BrowserContextSourceTabSnapshot[];
  selectedTabId?: number;
  selectedWindowId?: number;
  title?: string;
  host?: string;
  reason?: string;
  nextAction?: string;
  freshness: BrowserContextSourceFreshness;
  preview?: BrowserContextSourcePreview;
}
