import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export async function writeNativeMessagingHostManifest({
  homeDir,
  cliPath,
  extensionId,
  chromeAppName
}) {
  const manifestPath = createNativeMessagingHostManifestPath(homeDir, chromeAppName);
  const manifest = createNativeMessagingHostManifest({
    cliPath,
    extensionId
  });

  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  return manifestPath;
}

export async function writeNativeMessagingHostProfileManifest({
  chromeUserDataDir,
  cliPath,
  extensionId
}) {
  const manifestPath = createNativeMessagingHostProfileManifestPath(chromeUserDataDir);
  const manifest = createNativeMessagingHostManifest({
    cliPath,
    extensionId
  });

  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  return manifestPath;
}

export function createNativeMessagingHostManifest({
  cliPath,
  extensionId
}) {
  return {
    name: "com.sskift.skfiy",
    description: "skfiy desktop Computer Use bridge",
    path: cliPath,
    type: "stdio",
    allowed_origins: [`chrome-extension://${extensionId}/`]
  };
}

export function createNativeMessagingHostManifestPath(homeDir, chromeAppName = "") {
  const supportRoot = readChromeNativeMessagingSupportRoot(chromeAppName);
  return path.join(
    homeDir,
    "Library",
    "Application Support",
    ...supportRoot,
    "NativeMessagingHosts",
    "com.sskift.skfiy.json"
  );
}

export function createNativeMessagingHostProfileManifestPath(chromeUserDataDir) {
  return path.join(
    chromeUserDataDir,
    "NativeMessagingHosts",
    "com.sskift.skfiy.json"
  );
}

export function readChromeNativeMessagingSupportRoot(chromeAppName) {
  if (/Chrome for Testing/i.test(chromeAppName)) {
    return ["Google", "ChromeForTesting"];
  }

  if (/Chromium/i.test(chromeAppName)) {
    return ["Chromium"];
  }

  return ["Google", "Chrome"];
}
