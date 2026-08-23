import type {
  BrowserContextPreviewCategory,
  BrowserContextSourceFreshness,
  BrowserContextSourcePreview,
  BrowserContextSourcePreviewCounts,
  BrowserContextSourceScreenshot,
  BrowserContextSourceSnapshot,
  BrowserContextSourceState,
  BrowserContextSourceTabSnapshot
} from "../../shared/browser-context-source.js";
import {
  BROWSER_CONTEXT_SOURCE_FRESHNESS_MS,
  MAX_BROWSER_CONTEXT_PREVIEW_COUNT,
  MAX_BROWSER_CONTEXT_PREVIEW_VISIBLE_TEXT_CHARS,
  MAX_BROWSER_CONTEXT_SOURCE_TABS,
  MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS,
  MAX_BROWSER_CONTEXT_SOURCE_TITLE_CHARS
} from "../../shared/browser-context-source.js";
import type { BrowserPageContext } from "./browser-page-context.js";
import type { ChromeExtensionTabSummary } from "./chrome-extension-page-control.js";

const DEFAULT_CONTEXT_FRESHNESS_MS = BROWSER_CONTEXT_SOURCE_FRESHNESS_MS;
const DEFAULT_FUTURE_CLOCK_SKEW_MS = 30_000;
const MAX_CHROME_SOURCE_ID = 2_147_483_647;

type InternalTab = {
  active: boolean;
  eligible: boolean;
  snapshot: BrowserContextSourceTabSnapshot;
};

export interface BrowserContextTurnControllerDependencies {
  discoverTabs: () => Promise<readonly ChromeExtensionTabSummary[]>;
  observeTab: (tabId: number) => Promise<BrowserPageContext>;
  now?: () => number | Date | string;
  freshnessMs?: number;
  futureClockSkewMs?: number;
}

export interface BrowserContextTurnController {
  read(): BrowserContextSourceSnapshot;
  refresh(): Promise<BrowserContextSourceSnapshot>;
  selectTab(tabId: number): Promise<BrowserContextSourceSnapshot>;
  pause(): BrowserContextSourceSnapshot;
  resume(): BrowserContextSourceSnapshot;
  clear(): BrowserContextSourceSnapshot;
  disconnect(): BrowserContextSourceSnapshot;
  consumeForTurn(): BrowserPageContext | undefined;
}

export function createBrowserContextTurnController(
  dependencies: BrowserContextTurnControllerDependencies
): BrowserContextTurnController {
  return new LocalBrowserContextTurnController(dependencies);
}

class LocalBrowserContextTurnController implements BrowserContextTurnController {
  private readonly discoverTabs: BrowserContextTurnControllerDependencies["discoverTabs"];
  private readonly observeTab: BrowserContextTurnControllerDependencies["observeTab"];
  private readonly now: NonNullable<BrowserContextTurnControllerDependencies["now"]>;
  private readonly freshnessMs: number;
  private readonly futureClockSkewMs: number;

  private revision = 0;
  private connected = false;
  private paused = false;
  private state: BrowserContextSourceState = "disconnected";
  private code: string | undefined;
  private reason: string | undefined;
  private nextAction: string | undefined;
  private tabs: InternalTab[] = [];
  private selectedTabId: number | undefined;
  private context: BrowserPageContext | undefined;

  constructor({
    discoverTabs,
    observeTab,
    now = Date.now,
    freshnessMs = DEFAULT_CONTEXT_FRESHNESS_MS,
    futureClockSkewMs = DEFAULT_FUTURE_CLOCK_SKEW_MS
  }: BrowserContextTurnControllerDependencies) {
    this.discoverTabs = discoverTabs;
    this.observeTab = observeTab;
    this.now = now;
    this.freshnessMs = readPositiveDuration(freshnessMs, DEFAULT_CONTEXT_FRESHNESS_MS);
    this.futureClockSkewMs = readPositiveDuration(futureClockSkewMs, DEFAULT_FUTURE_CLOCK_SKEW_MS);
  }

  read(): BrowserContextSourceSnapshot {
    const source = this.context;
    const freshness = readContextFreshness(
      source?.observedAt,
      readNowMs(this.now),
      this.freshnessMs,
      this.futureClockSkewMs
    );
    const effective = this.readEffectiveState(freshness);
    const selectedTab = this.tabs.find((tab) => tab.snapshot.tabId === this.selectedTabId)?.snapshot;
    const contextHost = readHostFromUrl(source?.url)
      ?? sanitizeHost(source?.host);
    const contextTitle = sanitizePublicText(source?.title, MAX_BROWSER_CONTEXT_SOURCE_TITLE_CHARS);
    const selectedWindowId = readSafeId(source?.windowId) ?? selectedTab?.windowId;
    const pausedReason = this.paused && this.connected
      ? "Browser Context is paused and will not be attached to this turn."
      : undefined;
    const pausedNextAction = this.paused && this.connected
      ? "Resume Browser Context before sending a turn that should use this page."
      : undefined;
    const preview = source && (source.state === "ready" || source.state === "partial")
      ? createPublicPreview(source)
      : undefined;

    return {
      state: effective.state,
      ...(effective.code ? { code: effective.code } : {}),
      tabs: this.tabs.map((tab) => ({ ...tab.snapshot })),
      ...(this.selectedTabId !== undefined ? { selectedTabId: this.selectedTabId } : {}),
      ...(selectedWindowId !== undefined ? { selectedWindowId } : {}),
      ...(contextTitle ?? selectedTab?.title ? { title: contextTitle ?? selectedTab?.title } : {}),
      ...(contextHost ?? selectedTab?.host ? { host: contextHost ?? selectedTab?.host } : {}),
      ...(pausedReason ?? effective.reason ? { reason: pausedReason ?? effective.reason } : {}),
      ...(pausedNextAction ?? effective.nextAction
        ? { nextAction: pausedNextAction ?? effective.nextAction }
        : {}),
      freshness,
      ...(preview ? { preview } : {})
    };
  }

  async refresh(): Promise<BrowserContextSourceSnapshot> {
    const previousSelectedTabId = this.selectedTabId;
    const revision = this.beginAsyncOperation("discovering");

    try {
      const discoveredTabs = await this.discoverTabs();
      if (!this.isCurrent(revision)) {
        return this.read();
      }

      this.connected = true;
      this.tabs = discoveredTabs
        .slice(0, MAX_BROWSER_CONTEXT_SOURCE_TABS)
        .map(createInternalTab);

      const selectedTab = this.tabs.find((tab) => (
        tab.eligible && tab.snapshot.tabId === previousSelectedTabId
      )) ?? this.tabs.find((tab) => tab.eligible && tab.active);

      if (selectedTab?.snapshot.tabId === undefined) {
        this.selectedTabId = undefined;
        this.setStatus("empty");
        return this.read();
      }

      this.selectedTabId = selectedTab.snapshot.tabId;
      this.setStatus("selecting");
      return await this.observeSelectedTab(selectedTab.snapshot.tabId, revision);
    } catch (error) {
      if (!this.isCurrent(revision)) {
        return this.read();
      }

      const errorCode = readDiscoveryErrorCode(error);
      this.connected = false;
      this.tabs = [];
      this.selectedTabId = undefined;
      this.context = undefined;
      this.setStatus(
        errorCode === "extension_disconnected" ? "disconnected" : "unavailable",
        errorCode,
        readErrorMessage(error),
        errorCode === "extension_disconnected"
          ? "Reconnect the skfiy Chrome extension before refreshing Browser Context."
          : "Retry Chrome tab discovery before selecting Browser Context."
      );
      return this.read();
    }
  }

  async selectTab(tabId: number): Promise<BrowserContextSourceSnapshot> {
    const revision = this.beginAsyncOperation("selecting");
    const normalizedTabId = readSafeId(tabId);
    const selectedTab = normalizedTabId === undefined
      ? undefined
      : this.tabs.find((tab) => tab.snapshot.tabId === normalizedTabId);

    if (!selectedTab) {
      this.selectedTabId = undefined;
      this.setStatus(
        "blocked",
        "tab_not_discovered",
        "The requested Chrome tab is not in the current Browser Context discovery list.",
        "Refresh Browser Context and choose one of the discovered eligible tabs."
      );
      return this.read();
    }

    if (!selectedTab.eligible || selectedTab.snapshot.tabId === undefined) {
      this.selectedTabId = undefined;
      this.setStatus(
        "blocked",
        selectedTab.snapshot.code ?? "tab_not_eligible",
        selectedTab.snapshot.reason ?? "The requested Chrome tab is not eligible for Browser Context.",
        selectedTab.snapshot.nextAction ?? "Choose an eligible HTTP(S) Chrome tab."
      );
      return this.read();
    }

    this.selectedTabId = selectedTab.snapshot.tabId;
    return await this.observeSelectedTab(selectedTab.snapshot.tabId, revision);
  }

  pause(): BrowserContextSourceSnapshot {
    if (this.connected) {
      this.paused = true;
    }
    return this.read();
  }

  resume(): BrowserContextSourceSnapshot {
    if (this.connected) {
      this.paused = false;
    }
    return this.read();
  }

  clear(): BrowserContextSourceSnapshot {
    this.revision += 1;
    this.paused = false;
    this.context = undefined;
    this.selectedTabId = undefined;
    this.setStatus(this.connected ? "empty" : "disconnected");
    return this.read();
  }

  disconnect(): BrowserContextSourceSnapshot {
    this.revision += 1;
    this.connected = false;
    this.paused = false;
    this.context = undefined;
    this.selectedTabId = undefined;
    this.tabs = [];
    this.setStatus("disconnected");
    return this.read();
  }

  consumeForTurn(): BrowserPageContext | undefined {
    // Invalidate any pending discovery/observation and remove the private context
    // before deciding whether it is eligible to return. Even a paused, stale, or
    // blocked send attempt must not leave page text available to a later turn.
    this.revision += 1;
    const candidate = this.context;
    this.context = undefined;

    if (this.paused) {
      this.setStatus(this.connected ? "empty" : "disconnected");
      return undefined;
    }
    if (!candidate) {
      if (this.state === "discovering" || this.state === "selecting") {
        this.setStatus(this.connected ? "empty" : "disconnected");
      }
      return undefined;
    }

    const freshness = readContextFreshness(
      candidate.observedAt,
      readNowMs(this.now),
      this.freshnessMs,
      this.futureClockSkewMs
    );
    if (candidate.state === "ready" && freshness.state !== "fresh") {
      this.setStatus(
        "stale",
        "context_stale",
        freshness.state === "unknown"
          ? "Browser Context does not have a valid observation timestamp."
          : "Browser Context is older than the current-turn freshness window.",
        "Refresh the selected Chrome tab before sending another turn."
      );
      return undefined;
    }
    if (candidate.state !== "ready") {
      return undefined;
    }

    this.setStatus("empty");
    return candidate;
  }

  private beginAsyncOperation(state: "discovering" | "selecting"): number {
    this.revision += 1;
    this.context = undefined;
    this.setStatus(state);
    return this.revision;
  }

  private async observeSelectedTab(
    tabId: number,
    revision: number
  ): Promise<BrowserContextSourceSnapshot> {
    try {
      const context = await this.observeTab(tabId);
      if (!this.isCurrent(revision)) {
        return this.read();
      }

      const source = context;
      const observedTabId = readSafeId(source.tabId);
      const observedWindowId = readSafeId(source.windowId);
      const observedRequestId = readSafeRequestId(source.requestId);
      const selectedTab = this.tabs.find((tab) => tab.snapshot.tabId === tabId)?.snapshot;
      const requiresMatchingIdentity = source.state === "ready" || source.state === "partial";
      if (requiresMatchingIdentity && (
        observedTabId === undefined
        || observedWindowId === undefined
        || observedRequestId === undefined
        || selectedTab?.windowId === undefined
      )) {
        this.context = undefined;
        this.setStatus(
          "blocked",
          "observation_identity_incomplete",
          "The Browser Context observation does not contain complete tab, window, and request identity.",
          "Refresh the tab list and observe the intended Chrome tab again."
        );
        return this.read();
      }
      if ((requiresMatchingIdentity && observedTabId !== tabId)
        || (observedTabId !== undefined && observedTabId !== tabId)) {
        this.context = undefined;
        this.setStatus(
          "target-mismatch",
          "target-mismatch",
          "Chrome returned Browser Context for a different tab than the selected target.",
          "Refresh the tab list and select the intended Chrome tab again."
        );
        return this.read();
      }
      if (
        requiresMatchingIdentity
        && observedWindowId !== selectedTab?.windowId
      ) {
        this.context = undefined;
        this.setStatus(
          "target-mismatch",
          "target-mismatch",
          "Chrome returned Browser Context for a different window than the selected tab.",
          "Refresh the tab list and select the intended Chrome tab again."
        );
        return this.read();
      }

      if (source.state === "ready" || source.state === "partial") {
        const observedHost = sanitizeHost(source.host);
        const observedUrlHost = readHostFromUrl(source.url);
        if (!observedHost || !observedUrlHost) {
          this.context = undefined;
          this.setStatus(
            "blocked",
            "observation_host_missing",
            "The selected observation does not identify an eligible HTTP(S) host.",
            "Refresh Browser Context on a normal HTTP(S) Chrome page."
          );
          return this.read();
        }
        if (observedHost !== observedUrlHost) {
          this.context = undefined;
          this.setStatus(
            "target-mismatch",
            "target-mismatch",
            "The Browser Context observation host does not match its page URL.",
            "Refresh the tab list and select the intended Chrome tab again."
          );
          return this.read();
        }
      }

      this.context = context;
      this.setStatus(
        readContextState(source.state),
        readContextCode(source),
        sanitizePublicText(source.reason, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS),
        sanitizePublicText(source.nextAction, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
      );
      return this.read();
    } catch (error) {
      if (!this.isCurrent(revision)) {
        return this.read();
      }
      this.context = undefined;
      const errorCode = readObservationErrorCode(error);
      if (errorCode === "extension_disconnected") {
        this.connected = false;
      }
      this.setStatus(
        readObservationErrorState(errorCode),
        errorCode,
        readErrorMessage(error),
        "Retry observing the selected Chrome tab."
      );
      return this.read();
    }
  }

  private isCurrent(revision: number): boolean {
    return revision === this.revision;
  }

  private setStatus(
    state: BrowserContextSourceState,
    code?: string,
    reason?: string,
    nextAction?: string
  ): void {
    this.state = state;
    this.code = sanitizeCode(code);
    this.reason = sanitizePublicText(reason, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS);
    this.nextAction = sanitizePublicText(nextAction, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS);
  }

  private readEffectiveState(freshness: BrowserContextSourceFreshness): {
    state: BrowserContextSourceState;
    code?: string;
    reason?: string;
    nextAction?: string;
  } {
    if (this.paused && this.connected) {
      return { state: "paused", code: "browser_context_paused" };
    }
    if ((this.context?.state === "ready") && freshness.state !== "fresh") {
      return {
        state: "stale",
        code: "context_stale",
        reason: freshness.state === "unknown"
          ? "Browser Context does not have a valid observation timestamp."
          : "Browser Context is older than the current-turn freshness window.",
        nextAction: "Refresh the selected Chrome tab before sending this turn."
      };
    }
    return {
      state: this.state,
      ...(this.code ? { code: this.code } : {}),
      ...(this.reason ? { reason: this.reason } : {}),
      ...(this.nextAction ? { nextAction: this.nextAction } : {})
    };
  }
}

function createInternalTab(tab: ChromeExtensionTabSummary): InternalTab {
  const tabId = readSafeId(tab.id);
  const windowId = readSafeId(tab.windowId);
  const eligible = tab.state === "eligible"
    && tab.eligible === true
    && tabId !== undefined
    && windowId !== undefined;
  const code = eligible
    ? undefined
    : sanitizeCode(tab.blocker)
      ?? (tabId === undefined || windowId === undefined ? "missing_tab_identity" : "tab_not_eligible");
  const reason = eligible ? undefined : readTabBlockerReason(code);
  const host = sanitizeHost(tab.host) ?? readHostFromUrl(tab.url);
  const screenshot = createPublicScreenshot(tab.screenshot);

  return {
    active: tab.active === true,
    eligible,
    snapshot: {
      ...(tabId !== undefined ? { tabId } : {}),
      ...(windowId !== undefined ? { windowId } : {}),
      ...(sanitizePublicText(tab.title, MAX_BROWSER_CONTEXT_SOURCE_TITLE_CHARS)
        ? { title: sanitizePublicText(tab.title, MAX_BROWSER_CONTEXT_SOURCE_TITLE_CHARS) }
        : {}),
      ...(host ? { host } : {}),
      state: eligible ? "eligible" : "blocked",
      ...(code ? { code } : {}),
      ...(reason ? { reason } : {}),
      ...(sanitizePublicText(tab.nextAction, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
        ? { nextAction: sanitizePublicText(tab.nextAction, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS) }
        : {}),
      ...(screenshot ? { screenshot } : {})
    }
  };
}

function createPublicScreenshot(
  value: ChromeExtensionTabSummary["screenshot"]
): BrowserContextSourceScreenshot | undefined {
  if (
    !value
    || (value.state !== "available" && value.state !== "blocked" && value.state !== "unknown")
  ) {
    return undefined;
  }
  return {
    state: value.state,
    ...(sanitizeCode(value.code) ? { code: sanitizeCode(value.code) } : {}),
    ...(sanitizePublicText(value.reason, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
      ? { reason: sanitizePublicText(value.reason, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS) }
      : {}),
    ...(sanitizePublicText(value.nextAction, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
      ? { nextAction: sanitizePublicText(value.nextAction, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS) }
      : {})
  };
}

function createPublicPreview(context: BrowserPageContext): BrowserContextSourcePreview {
  const metadata = readRecord(context.metadata);
  const categories = readPreviewCategories(metadata?.categories);
  const counts = readPreviewCounts(metadata?.counts);
  const visibleTextChars = typeof context.visibleText === "string"
    ? Math.min(context.visibleText.length, MAX_BROWSER_CONTEXT_PREVIEW_VISIBLE_TEXT_CHARS)
    : 0;

  return { categories, counts, visibleTextChars };
}

function readPreviewCategories(value: unknown): BrowserContextPreviewCategory[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const categories: BrowserContextPreviewCategory[] = [];
  for (const entry of value) {
    const category = normalizePreviewCategory(entry);
    if (category && !categories.includes(category)) {
      categories.push(category);
    }
  }
  return categories;
}

function normalizePreviewCategory(value: unknown): BrowserContextPreviewCategory | undefined {
  switch (value) {
    case "title":
    case "url":
    case "forms":
      return value;
    case "visible_text":
    case "visibleText":
      return "visible_text";
    case "interactive_elements":
    case "interactiveElements":
      return "interactive_elements";
    default:
      return undefined;
  }
}

function readPreviewCounts(value: unknown): BrowserContextSourcePreviewCounts {
  const counts = readRecord(value);
  if (!counts) {
    return {};
  }
  return {
    ...(readBoundedCount(counts.forms) !== undefined
      ? { forms: readBoundedCount(counts.forms) }
      : {}),
    ...(readBoundedCount(counts.interactiveElements) !== undefined
      ? { interactiveElements: readBoundedCount(counts.interactiveElements) }
      : {}),
    ...(readBoundedCount(counts.fillableForms) !== undefined
      ? { fillableForms: readBoundedCount(counts.fillableForms) }
      : {}),
    ...(readBoundedCount(counts.sensitiveForms) !== undefined
      ? { sensitiveForms: readBoundedCount(counts.sensitiveForms) }
      : {})
  };
}

function readContextFreshness(
  observedAt: unknown,
  nowMs: number,
  freshnessMs: number,
  futureClockSkewMs: number
): BrowserContextSourceFreshness {
  if (typeof observedAt !== "string") {
    return { state: "unknown" };
  }
  const observedAtMs = Date.parse(observedAt);
  if (!Number.isFinite(observedAtMs)) {
    return { state: "unknown" };
  }

  const ageMs = nowMs - observedAtMs;
  const normalizedObservedAt = new Date(observedAtMs).toISOString();
  if (ageMs < -futureClockSkewMs || ageMs > freshnessMs) {
    return {
      state: "stale",
      observedAt: normalizedObservedAt,
      ageMs: Math.max(0, ageMs)
    };
  }
  return {
    state: "fresh",
    observedAt: normalizedObservedAt,
    ageMs: Math.max(0, ageMs)
  };
}

function readContextState(value: unknown): BrowserContextSourceState {
  switch (value) {
    case "ready":
    case "partial":
    case "blocked":
    case "blocked_by_chrome_host_permission":
    case "blocked_by_host_policy":
    case "active_tab_unavailable":
    case "content_script_not_loaded":
    case "not_loaded":
    case "sensitive-paused":
    case "not-probed":
    case "missing":
    case "target-mismatch":
    case "stale":
    case "unavailable":
      return value;
    default:
      return "unavailable";
  }
}

function readContextCode(context: BrowserPageContext): string | undefined {
  const state = readContextState(context.state);
  if (state === "ready" || state === "partial") {
    return undefined;
  }
  return sanitizeCode(context.code) ?? state;
}

function readDiscoveryErrorCode(error: unknown): string {
  const code = readErrorCode(error);
  if (
    code === "extension_disconnected"
    || code === "native_host_unavailable"
    || code === "tab_discovery_failed"
  ) {
    return code;
  }
  return "discovery_failed";
}

function readObservationErrorCode(error: unknown): string {
  const code = readErrorCode(error);
  if (
    code === "extension_disconnected"
    || code === "native_host_unavailable"
    || code === "content_script_not_loaded"
    || code === "blocked_by_host_policy"
    || code === "blocked_by_chrome_host_permission"
  ) {
    return code;
  }
  return "observation_failed";
}

function readObservationErrorState(code: string): BrowserContextSourceState {
  switch (code) {
    case "extension_disconnected":
      return "disconnected";
    case "content_script_not_loaded":
      return "content_script_not_loaded";
    case "blocked_by_host_policy":
      return "blocked_by_host_policy";
    case "blocked_by_chrome_host_permission":
      return "blocked_by_chrome_host_permission";
    default:
      return "unavailable";
  }
}

function readErrorCode(error: unknown): string | undefined {
  return sanitizeCode(readRecord(error)?.code);
}

function readErrorMessage(error: unknown): string {
  const message = error instanceof Error
    ? error.message
    : typeof error === "string"
      ? error
      : undefined;
  return sanitizePublicText(message, MAX_BROWSER_CONTEXT_SOURCE_TEXT_CHARS)
    ?? "Chrome Browser Context could not be refreshed.";
}

function readTabBlockerReason(code: string | undefined): string {
  switch (code) {
    case "internal_chrome_page":
      return "Chrome internal pages are not eligible for Browser Context.";
    case "chrome_extension_page":
      return "Chrome extension pages are not eligible for Browser Context.";
    case "file_url":
    case "file_url_not_supported":
    case "unsupported_scheme":
    case "unsupported_url_scheme":
      return "Only HTTP(S) pages are eligible for Browser Context.";
    case "missing_url":
      return "This Chrome tab does not expose an eligible page URL.";
    case "blocked_by_host_policy":
      return "This host is blocked by skfiy Browser Context policy.";
    case "blocked_by_chrome_host_permission":
      return "Chrome site access is missing for this host.";
    case "content_script_not_loaded":
      return "The skfiy content script is not loaded in this Chrome tab.";
    case "missing_tab_id":
    case "missing_tab_identity":
      return "This Chrome tab does not expose a stable tab identity.";
    default:
      return "This Chrome tab is not eligible for Browser Context.";
  }
}

function sanitizePublicText(value: unknown, limit: number): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const sanitized = value
    .replace(/\bhttps?:\/\/[^\s<>"']+/giu, sanitizePublicUrl)
    .replace(
      /\b(password|passcode|otp|token|secret|api[_-]?(?:key|token)|access[_-]?token|(?:form[_-]?)?value)=([^\s,;]+)/giu,
      "$1=<redacted>"
    )
    .replace(/[\u0000-\u001f\u007f]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  return sanitized ? sanitized.slice(0, limit) : undefined;
}

function sanitizePublicUrl(value: string): string {
  try {
    const url = new URL(value);
    return url.origin;
  } catch {
    return "<redacted-url>";
  }
}

function sanitizeHost(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const candidate = value
    .replace(/[\u0000-\u001f\u007f]/gu, "")
    .trim();
  if (!candidate) {
    return undefined;
  }
  try {
    const url = new URL(candidate.includes("://") ? candidate : `https://${candidate}`);
    return url.host ? url.host.slice(0, 255) : undefined;
  } catch {
    return undefined;
  }
}

function readHostFromUrl(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return undefined;
    }
    return sanitizeHost(url.host);
  } catch {
    return undefined;
  }
}

function sanitizeCode(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const code = value.trim();
  return /^[a-z0-9_-]{1,64}$/u.test(code) ? code : undefined;
}

function readSafeId(value: unknown): number | undefined {
  return typeof value === "number"
    && Number.isSafeInteger(value)
    && value > 0
    && value <= MAX_CHROME_SOURCE_ID
    ? value
    : undefined;
}

function readSafeRequestId(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const requestId = value.trim();
  return requestId
    && requestId.length <= 160
    && !/[\u0000-\u001f\u007f]/u.test(requestId)
    ? requestId
    : undefined;
}

function readBoundedCount(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return Math.min(Math.floor(value), MAX_BROWSER_CONTEXT_PREVIEW_COUNT);
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function readPositiveDuration(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function readNowMs(now: () => number | Date | string): number {
  const value = now();
  const parsed = value instanceof Date
    ? value.getTime()
    : typeof value === "string"
      ? Date.parse(value)
      : value;
  return Number.isFinite(parsed) ? parsed : Date.now();
}
