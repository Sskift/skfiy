import { randomUUID } from "node:crypto";
import {
  createBrowserPageContextFromConnection,
  normalizeBrowserPageContext,
  type BrowserPageContext
} from "./browser-page-context.js";
import {
  invokeChromeExtensionPageControl,
  invokeChromeExtensionTabDiscovery,
  type ChromeExtensionPageControlInvoker,
  type ChromeExtensionTabDiscoveryInvoker,
  type ChromeExtensionTabSummary
} from "./chrome-extension-page-control.js";
import {
  readChromeExtensionConnectionStatus,
  readChromeNativeHostStatus,
  type ChromeExtensionConnectionStatus
} from "./chrome-native-host.js";
import { readChromeExtensionIdsFromConnection } from "../cli/cli-status-reader-input.js";

export type BrowserContextSourceRuntimeErrorCode =
  | "extension_disconnected"
  | "native_host_unavailable"
  | "tab_discovery_failed";

export class BrowserContextSourceRuntimeError extends Error {
  readonly code: BrowserContextSourceRuntimeErrorCode;

  constructor(code: BrowserContextSourceRuntimeErrorCode, _privateDetail?: string) {
    super(readRuntimeErrorMessage(code));
    this.name = "BrowserContextSourceRuntimeError";
    this.code = code;
  }
}

type ReadConnectionStatus = (input: {
  homeDir: string;
  generatedAt?: string;
}) => Promise<ChromeExtensionConnectionStatus>;

type ReadNativeHostStatus = (input: {
  homeDir: string;
  cliShimPath: string;
  extensionIds: string[];
}) => Promise<{
  state: "installed" | "missing" | "mismatched" | "cli-missing" | "invalid";
  installedAllowedOrigins?: string[];
  manifestDiagnostics?: {
    installedAllowedOrigins?: string[];
  };
}>;

export interface BrowserContextSourceRuntime {
  discoverTabs: () => Promise<ChromeExtensionTabSummary[]>;
  observeTab: (tabId: number) => Promise<BrowserPageContext>;
}

export function createBrowserContextSourceRuntime({
  homeDir,
  cliShimPath,
  now = Date.now,
  createRequestId = () => `browser-context-${randomUUID()}`,
  readConnectionStatus = readChromeExtensionConnectionStatus,
  readNativeHostStatus: readNativeHost = readChromeNativeHostStatus,
  discoverTabs = invokeChromeExtensionTabDiscovery,
  observePage = invokeChromeExtensionPageControl
}: {
  homeDir: string;
  cliShimPath: string;
  now?: () => number;
  createRequestId?: () => string;
  readConnectionStatus?: ReadConnectionStatus;
  readNativeHostStatus?: ReadNativeHostStatus;
  discoverTabs?: ChromeExtensionTabDiscoveryInvoker;
  observePage?: ChromeExtensionPageControlInvoker;
}): BrowserContextSourceRuntime {
  const readGeneratedAt = () => new Date(now()).toISOString();

  const readExtensionId = async (generatedAt: string): Promise<string> => {
    let connection: ChromeExtensionConnectionStatus | undefined;
    try {
      connection = await readConnectionStatus({ homeDir, generatedAt });
    } catch {
      // Native-host manifest evidence can still identify an installed extension.
    }

    const liveId = readChromeExtensionIdsFromConnection(connection)[0];
    if (liveId) {
      return liveId;
    }

    let nativeHost: Awaited<ReturnType<ReadNativeHostStatus>>;
    try {
      nativeHost = await readNativeHost({
        homeDir,
        cliShimPath,
        extensionIds: []
      });
    } catch (error) {
      throw new BrowserContextSourceRuntimeError(
        "native_host_unavailable",
        readPrivateErrorMessage(error)
      );
    }
    if (nativeHost.state !== "installed") {
      throw new BrowserContextSourceRuntimeError(
        "native_host_unavailable",
        nativeHost.state
      );
    }

    const installedId = readExtensionIdsFromAllowedOrigins(
      nativeHost.manifestDiagnostics?.installedAllowedOrigins
        ?? nativeHost.installedAllowedOrigins
    )[0];
    if (!installedId) {
      throw new BrowserContextSourceRuntimeError("extension_disconnected");
    }
    return installedId;
  };

  return {
    async discoverTabs() {
      const generatedAt = readGeneratedAt();
      const extensionId = await readExtensionId(generatedAt);
      let result: Awaited<ReturnType<ChromeExtensionTabDiscoveryInvoker>>;
      try {
        result = await discoverTabs({
          extensionId,
          homeDir,
          requestId: createRequestId(),
          generatedAt
        });
      } catch (error) {
        throw new BrowserContextSourceRuntimeError(
          "tab_discovery_failed",
          readPrivateErrorMessage(error)
        );
      }
      if (result.result !== "verified" && result.tabs.length === 0) {
        throw new BrowserContextSourceRuntimeError(
          "tab_discovery_failed",
          result.reason
        );
      }
      return result.tabs;
    },

    async observeTab(tabId) {
      const generatedAt = readGeneratedAt();
      const extensionId = await readExtensionId(generatedAt);
      const requestId = createRequestId();
      let result: Awaited<ReturnType<ChromeExtensionPageControlInvoker>>;
      try {
        result = await observePage({
          action: "observe",
          extensionId,
          homeDir,
          targetTabId: tabId,
          requestId,
          generatedAt
        });
      } catch (error) {
        return normalizeBrowserPageContext({
          state: "unavailable",
          reason: readPrivateErrorMessage(error),
          nextAction: "Refresh Browser Context and select the tab again."
        });
      }

      const context = createBrowserPageContextFromConnection(
        result.extensionConnection,
        { generatedAt, targetTabId: tabId }
      );
      if (result.result === "verified" || context.state !== "missing") {
        return context;
      }
      return normalizeBrowserPageContext({
        state: "unavailable",
        reason: result.reason ?? "Chrome did not return a current page observation.",
        nextAction: result.nextAction ?? "Refresh Browser Context and select the tab again."
      });
    }
  };
}

function readExtensionIdsFromAllowedOrigins(origins: string[] | undefined): string[] {
  return [...new Set((origins ?? []).flatMap((origin) => {
    const match = origin.match(/^chrome-extension:\/\/([a-p]{32})\/$/);
    return match?.[1] ? [match[1]] : [];
  }))];
}

function readRuntimeErrorMessage(code: BrowserContextSourceRuntimeErrorCode): string {
  switch (code) {
    case "native_host_unavailable":
      return "Chrome Native Messaging host is unavailable.";
    case "extension_disconnected":
      return "The skfiy Chrome extension is disconnected.";
    case "tab_discovery_failed":
      return "Chrome tab discovery did not return current bounded evidence.";
  }
}

function readPrivateErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message.slice(0, 500)
    : "Chrome Browser Context operation failed.";
}
