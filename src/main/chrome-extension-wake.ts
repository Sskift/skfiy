import { execFile } from "node:child_process";

export type ChromeExtensionPageOpener = (url: string) => Promise<void>;

export function createChromeExtensionWakeUrl(
  extensionId: string,
  options: {
    targetTabId?: number;
    wakeAction?: string;
    requestId?: string;
    selector?: string;
    text?: string;
    dy?: number;
  } = {}
): string {
  const params = new URLSearchParams({
    skfiyWake: String(Date.now())
  });

  if (Number.isInteger(options.targetTabId)) {
    params.set("skfiyTargetTabId", String(options.targetTabId));
  }
  if (options.wakeAction) {
    params.set("skfiyWakeAction", options.wakeAction);
  }
  if (options.requestId) {
    params.set("skfiyRequestId", options.requestId);
  }
  if (options.selector) {
    params.set("skfiySelector", options.selector);
  }
  if (options.text !== undefined) {
    params.set("skfiyText", options.text);
  }
  if (options.dy !== undefined) {
    params.set("skfiyDy", String(options.dy));
  }

  return `chrome-extension://${requireChromeExtensionId(extensionId)}/popup.html?${params.toString()}`;
}

export async function openChromeExtensionUrl(url: string): Promise<void> {
  const chromeAppName = readChromeExtensionOpenerAppName();

  await new Promise<void>((resolve, reject) => {
    execFile("open", ["-a", chromeAppName, url], (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

export function readChromeExtensionOpenerAppName(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.SKFIY_CHROME_APP_NAME?.trim();
  return configured && !configured.startsWith("-") ? configured : "Google Chrome";
}

function requireChromeExtensionId(value: string): string {
  const extensionId = value.trim();

  if (!/^[a-p]{32}$/.test(extensionId)) {
    throw new Error("Chrome extension id must be 32 characters in the range a-p.");
  }

  return extensionId;
}
