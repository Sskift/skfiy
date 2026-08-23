import {
  createBrowserPageContextFromConnection,
  type BrowserPageContext
} from "./browser-page-context.js";
import type { ChromeExtensionConnectionStatus } from "./chrome-native-host.js";

export type ReadChromeExtensionConnectionStatus = (input: {
  homeDir: string;
  generatedAt?: string;
}) => Promise<ChromeExtensionConnectionStatus>;

export async function readLatestBrowserPageContext({
  homeDir,
  readConnectionStatus,
  generatedAt,
  now = () => new Date(),
  targetTabId
}: {
  homeDir: string;
  readConnectionStatus: ReadChromeExtensionConnectionStatus;
  generatedAt?: string;
  now?: () => Date;
  targetTabId?: number;
}): Promise<BrowserPageContext> {
  try {
    const contextGeneratedAt = generatedAt ?? now().toISOString();
    const connection = await readConnectionStatus({
      homeDir,
      generatedAt: contextGeneratedAt
    });
    return createBrowserPageContextFromConnection(connection, {
      generatedAt: contextGeneratedAt,
      ...(targetTabId !== undefined ? { targetTabId } : {})
    });
  } catch (error) {
    return createBrowserPageContextReadFailure(error);
  }
}

export function createBrowserPageContextReadFailure(error: unknown): BrowserPageContext {
  return createBrowserPageContextFromConnection({
    state: "unavailable",
    reason: error instanceof Error
      ? error.message
      : "Chrome extension diagnostics could not be read."
  });
}
