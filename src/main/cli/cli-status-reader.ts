import { existsSync } from "node:fs";
import { DesktopHelperClient } from "../computer-use/desktop-helper.js";
import {
  createChromeExtensionConnectionStatePath,
  readChromeExtensionConnectionStatus,
  readChromeNativeHostStatus,
  type ChromeExtensionConnectionStatus,
  type ChromeNativeHostIo,
  type ChromeNativeHostStatus
} from "../chrome/chrome-native-host.js";
import {
  createChromeHostPolicyStatePath,
  readChromeHostPolicyState,
  type ChromeHostPolicyState
} from "../chrome/chrome-host-policy.js";
import { createChromeExtensionAdapterStatus } from "./cli-chrome-capabilities.js";
import { readDashboardStatus } from "./cli-dashboard-status-reader.js";
import {
  createUnknownPermissionStates,
  readDesktopSessionForStatus,
  readPermissionStatesForStatus
} from "./cli-desktop-status.js";
import { readMoneyRunStatusForStatus } from "./cli-money-run-status.js";
import { readErrorMessage } from "./cli-record-utils.js";
import {
  createStatusReaderInputWithInferredChromeExtensionIds,
  type StatusReaderInput
} from "./cli-status-reader-input.js";
import { readInitialAssistantAgentSettings } from "../assistant-agent.js";
import { createAssistantAgentSettingsStore } from "../assistant-agent-settings.js";
import {
  createEmptyFirstRunReadinessProgress,
  createFirstRunReadinessProgressStore
} from "../first-run-readiness-progress.js";
import { createFirstRunPersistedStatusEvidence } from "../first-run-readiness-status.js";
import { createSkfiyApplicationSupportPath } from "../memory/personal-memory.js";

export type CliStatusCommandRunner = (
  command: string,
  args: string[],
  options?: { timeoutMs?: number }
) => Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
}>;

export type CliStatusReader = (input: StatusReaderInput) => Promise<Record<string, unknown>>;

export interface CreateCliStatusReaderOptions {
  commandRunner: CliStatusCommandRunner;
}

export function createCliStatusReader({
  commandRunner
}: CreateCliStatusReaderOptions): CliStatusReader {
  return (input) => readCliStatus(input, { commandRunner });
}

export async function readCliStatus(
  input: StatusReaderInput,
  {
    commandRunner
  }: {
    commandRunner: CliStatusCommandRunner;
  }
): Promise<Record<string, unknown>> {
  const appExists = existsSync(input.appPath);
  const helperExists = existsSync(input.helperPath);
  const app = {
    state: appExists ? "installed" : "missing",
    path: input.appPath
  };
  const cli = {
    state: existsSync(input.cliShimPath) ? "installed" : "missing",
    path: input.cliShimPath
  };
  const helper = {
    state: helperExists ? "installed" : "missing",
    path: input.helperPath
  };
  const localFirstRunEvidence = readCliLocalFirstRunEvidence({
    rootDir: input.rootDir,
    homeDir: input.homeDir
  });
  const backgroundAgent = localFirstRunEvidence.backgroundAgent;

  const extensionConnection = await readChromeExtensionConnectionForStatus(input);
  const effectiveInput = createStatusReaderInputWithInferredChromeExtensionIds(input, extensionConnection);
  const nativeHost = await readNativeHostStatusForStatus(effectiveInput);
  const hostPolicy = await readChromeHostPolicyForStatus(effectiveInput);
  const [dashboard, moneyRun] = await Promise.all([
    readDashboardStatus(input.dashboardUrl, input.homeDir, input.rootDir),
    readMoneyRunStatusForStatus(commandRunner)
  ]);

  if (!helperExists) {
    return {
      app,
      cli,
      helper,
      backgroundAgent,
      finder: localFirstRunEvidence.finder,
      firstRunProgress: localFirstRunEvidence.firstRunProgress,
      permissions: createUnknownPermissionStates(),
      desktopSession: {
        state: "unknown",
        reason: `skfiy helper is missing at ${input.helperPath}.`
      },
      extension: createChromeExtensionAdapterStatus(nativeHost, extensionConnection, hostPolicy),
      nativeHost,
      dashboard,
      moneyRun
    };
  }

  const desktopHelper = new DesktopHelperClient({
    helperPath: input.helperPath
  });
  const [permissions, desktopSession] = await Promise.all([
    readPermissionStatesForStatus(desktopHelper),
    readDesktopSessionForStatus(desktopHelper)
  ]);

  return {
    app,
    cli,
    helper,
    backgroundAgent,
    finder: localFirstRunEvidence.finder,
    firstRunProgress: localFirstRunEvidence.firstRunProgress,
    permissions,
    desktopSession,
    extension: createChromeExtensionAdapterStatus(nativeHost, extensionConnection, hostPolicy),
    nativeHost,
    dashboard,
    moneyRun
  };
}

export function createCliBackgroundAgentStatus(
  rootDir: string,
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
  homeDir = ""
): Record<string, unknown> {
  return readCliLocalFirstRunEvidence({ rootDir, homeDir, env }).backgroundAgent;
}

function readCliLocalFirstRunEvidence({
  rootDir,
  homeDir,
  env = process.env,
  now = new Date()
}: {
  rootDir: string;
  homeDir: string;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  now?: Date;
}) {
  const initialSettings = readInitialAssistantAgentSettings(env, { cwd: rootDir });
  if (!homeDir) {
    return createFirstRunPersistedStatusEvidence({
      settings: initialSettings,
      progress: createEmptyFirstRunReadinessProgress(),
      now
    });
  }

  const baseDir = createSkfiyApplicationSupportPath(homeDir);
  const settings = createAssistantAgentSettingsStore(initialSettings, { baseDir }).get();
  const progress = createFirstRunReadinessProgressStore({ baseDir }).read();
  return createFirstRunPersistedStatusEvidence({ settings, progress, now });
}

export async function readNativeHostStatusForStatus(
  input: StatusReaderInput
): Promise<Record<string, unknown>> {
  if (!input.homeDir) {
    return {
      state: "unknown",
      cliShimPath: input.cliShimPath,
      extensionIds: input.extensionIds,
      reason: input.extensionIds.length === 0
        ? "Pass --extension-id <id> to include Chrome Native Messaging host status."
        : "Home directory is required to locate the Chrome Native Messaging host manifest."
    };
  }

  try {
    const status = await readChromeNativeHostStatus({
      homeDir: input.homeDir,
      cliShimPath: input.cliShimPath,
      extensionIds: input.extensionIds
    });
    if (input.extensionIds.length > 0) {
      return { ...status };
    }

    const inferredExtensionIds = readInstalledNativeHostExtensionIds(status);
    if (inferredExtensionIds.length === 0) {
      return { ...status };
    }

    return {
      ...await readChromeNativeHostStatus({
        homeDir: input.homeDir,
        cliShimPath: input.cliShimPath,
        extensionIds: inferredExtensionIds
      })
    };
  } catch (error) {
    return {
      state: "unknown",
      cliShimPath: input.cliShimPath,
      extensionIds: input.extensionIds,
      reason: readErrorMessage(error)
    };
  }
}

function readInstalledNativeHostExtensionIds(
  status: ChromeNativeHostStatus
): string[] {
  const extensionIds = (status.installedAllowedOrigins ?? []).flatMap((origin) => {
    const match = /^chrome-extension:\/\/([a-p]{32})\/$/u.exec(origin);
    return match ? [match[1]] : [];
  });

  return [...new Set(extensionIds)];
}

export async function readChromeExtensionConnectionForStatus(
  input: Pick<StatusReaderInput, "homeDir">
): Promise<ChromeExtensionConnectionStatus | undefined> {
  if (!input.homeDir) {
    return undefined;
  }

  try {
    return await readChromeExtensionConnectionStatus({
      homeDir: input.homeDir
    });
  } catch (error) {
    return {
      state: "unknown",
      liveConnection: "unknown",
      path: createChromeExtensionConnectionStatePath(input.homeDir),
      reason: readErrorMessage(error)
    };
  }
}

export async function readChromeHostPolicyForStatus(
  input: Pick<StatusReaderInput, "homeDir">,
  io?: ChromeNativeHostIo
): Promise<ChromeHostPolicyState | undefined> {
  if (!input.homeDir) {
    return undefined;
  }

  try {
    return await readChromeHostPolicyState({
      homeDir: input.homeDir,
      io
    });
  } catch (error) {
    return {
      schemaVersion: 1,
      state: "invalid",
      path: createChromeHostPolicyStatePath(input.homeDir),
      policy: {
        defaultMode: "ask",
        allowedHosts: [],
        currentTurnAllowedHosts: [],
        blockedHosts: []
      },
      reason: readErrorMessage(error)
    };
  }
}
