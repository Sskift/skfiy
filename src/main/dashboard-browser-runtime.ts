import path from "node:path";
import { createBrowserPageContextFromConnection } from "./browser-page-context.js";
import {
  CHROME_EXTENSION_CONNECTION_TTL_SECONDS,
  CHROME_NATIVE_HOST_NAME,
  createChromeExtensionConnectionStatePath
} from "./chrome-native-host.js";
import {
  createChromeHostPolicyStatePath,
  createDefaultChromeHostPolicy,
  normalizeChromeHostPolicy,
  type ChromeHostPolicy,
  type ChromeHostPolicyState
} from "./chrome-host-policy.js";
import {
  createDashboardBrowserContextSummary
} from "./dashboard-browser-context-evidence.js";
import { readRecord } from "./dashboard-record-utils.js";
import type { DashboardWorkspaceIo } from "./dashboard-data.js";

type DashboardChromeHostPolicySource =
  | "default-policy"
  | "chrome-host-policy-file"
  | "invalid-chrome-host-policy-file";

type DashboardChromeHostPolicyState = ChromeHostPolicyState & {
  source: DashboardChromeHostPolicySource;
  updatedAt?: string;
  entries: Array<Record<string, unknown>>;
};

export function readWorkspaceChromeNativeHost({
  cliPath,
  cliInstalled,
  io
}: {
  cliPath: string;
  cliInstalled: boolean;
  io: DashboardWorkspaceIo;
}): Record<string, unknown> {
  const homeDir = io.homeDir?.();
  if (!homeDir) {
    return {
      state: "unknown",
      hostName: CHROME_NATIVE_HOST_NAME,
      cliShimPath: cliPath,
      reason: "Home directory is required to locate the Chrome Native Messaging host manifest."
    };
  }

  const manifestPath = path.join(
    homeDir,
    "Library",
    "Application Support",
    "Google",
    "Chrome",
    "NativeMessagingHosts",
    `${CHROME_NATIVE_HOST_NAME}.json`
  );

  if (!cliInstalled) {
    return {
      state: "cli-missing",
      hostName: CHROME_NATIVE_HOST_NAME,
      manifestPath,
      cliShimPath: cliPath,
      allowedOrigins: [],
      reason: `skfiy CLI shim is missing at ${cliPath}.`
    };
  }

  if (!io.exists(manifestPath)) {
    return {
      state: "missing",
      hostName: CHROME_NATIVE_HOST_NAME,
      manifestPath,
      cliShimPath: cliPath,
      allowedOrigins: [],
      reason: "Chrome Native Messaging host manifest is not installed."
    };
  }

  let manifest: Record<string, unknown>;
  try {
    const parsed = JSON.parse(io.readFile(manifestPath)) as unknown;
    const record = readRecord(parsed);
    if (!record) {
      return {
        state: "invalid",
        hostName: CHROME_NATIVE_HOST_NAME,
        manifestPath,
        cliShimPath: cliPath,
        allowedOrigins: [],
        reason: "Chrome Native Messaging host manifest is not an object."
      };
    }
    manifest = record;
  } catch {
    return {
      state: "invalid",
      hostName: CHROME_NATIVE_HOST_NAME,
      manifestPath,
      cliShimPath: cliPath,
      allowedOrigins: [],
      reason: "Chrome Native Messaging host manifest is not valid JSON."
    };
  }

  const allowedOrigins = Array.isArray(manifest.allowed_origins)
    ? manifest.allowed_origins.filter((origin): origin is string => typeof origin === "string")
    : [];
  const status = {
    hostName: CHROME_NATIVE_HOST_NAME,
    manifestPath,
    cliShimPath: cliPath,
    allowedOrigins
  };

  if (
    manifest.name !== CHROME_NATIVE_HOST_NAME
    || manifest.type !== "stdio"
    || manifest.path !== cliPath
  ) {
    return {
      state: "mismatched",
      ...status,
      installedPath: manifest.path,
      reason: "Chrome Native Messaging host manifest does not match the current skfiy CLI."
    };
  }

  return {
    state: "installed",
    ...status,
    reason: "Chrome Native Messaging host is installed."
  };
}

export function createWorkspaceChromeExtensionStatus(
  nativeHost: Record<string, unknown>,
  connection?: Record<string, unknown>,
  hostPolicy?: DashboardChromeHostPolicyState
): Record<string, unknown> {
  const allowedOrigins = Array.isArray(nativeHost.allowedOrigins)
    ? nativeHost.allowedOrigins.filter((origin): origin is string => typeof origin === "string")
    : [];
  const common = {
    bridge: "native-messaging",
    liveConnection: readWorkspaceConnectionState(connection),
    nativeHostState: nativeHost.state,
    ...(typeof nativeHost.manifestPath === "string" ? { manifestPath: nativeHost.manifestPath } : {}),
    ...(allowedOrigins.length > 0 ? { allowedOrigins } : {}),
    ...(readRecord(connection?.pageControl) ? { pageControl: readRecord(connection?.pageControl) } : {}),
    ...(readRecord(connection?.browserContext) ? { browserContext: readRecord(connection?.browserContext) } : {}),
    ...(connection && connection.state !== "unknown" ? { connection } : {}),
    ...(hostPolicy ? { hostPolicy } : {})
  };

  if (connection?.state === "connected") {
    return {
      state: "connected",
      ...common
    };
  }

  if (connection?.state === "stale" && nativeHost.state === "installed") {
    return {
      state: "native-host-installed",
      ...common,
      reason: "Chrome extension native-message heartbeat is stale."
    };
  }

  if (nativeHost.state === "installed") {
    return {
      state: "native-host-installed",
      ...common,
      reason: "Chrome Native Messaging host is installed; no live Chrome extension connection has been observed yet."
    };
  }

  if (nativeHost.state === "missing") {
    return {
      state: "native-host-missing",
      ...common,
      reason: "Chrome Native Messaging host manifest is not installed."
    };
  }

  if (nativeHost.state === "cli-missing") {
    return {
      state: "native-host-cli-missing",
      ...common,
      reason: "The Chrome Native Messaging host cannot run because the packaged skfiy CLI is missing."
    };
  }

  if (nativeHost.state === "mismatched") {
    return {
      state: "native-host-mismatched",
      ...common,
      reason: "Chrome Native Messaging host manifest points at a different skfiy CLI."
    };
  }

  if (nativeHost.state === "invalid") {
    return {
      state: "native-host-invalid",
      ...common,
      reason: "Chrome Native Messaging host manifest is invalid."
    };
  }

  return {
    state: "unknown",
    ...common,
    reason: "Runtime Chrome extension connection is not probed yet."
  };
}

export function readWorkspaceChromeExtensionConnection({
  generatedAt,
  io
}: {
  generatedAt: string;
  io: DashboardWorkspaceIo;
}): Record<string, unknown> | undefined {
  const homeDir = io.homeDir?.();
  if (!homeDir) {
    return undefined;
  }

  const statePath = createChromeExtensionConnectionStatePath(homeDir);
  if (!io.exists(statePath)) {
    return {
      state: "unknown",
      liveConnection: "unknown",
      path: statePath,
      reason: "No Chrome extension connection heartbeat has been recorded."
    };
  }

  let heartbeat: Record<string, unknown>;
  try {
    const parsed = JSON.parse(io.readFile(statePath)) as unknown;
    const record = readRecord(parsed);
    if (!record) {
      return {
        state: "invalid",
        liveConnection: "unknown",
        path: statePath,
        reason: "Chrome extension connection heartbeat is not an object."
      };
    }
    heartbeat = record;
  } catch {
    return {
      state: "invalid",
      liveConnection: "unknown",
      path: statePath,
      reason: "Chrome extension connection heartbeat is not valid JSON."
    };
  }

  const observedAt = typeof heartbeat.observedAt === "string" ? heartbeat.observedAt : undefined;
  const observedAtMs = observedAt ? Date.parse(observedAt) : NaN;
  const generatedAtMs = Date.parse(generatedAt);
  if (!Number.isFinite(observedAtMs) || !Number.isFinite(generatedAtMs)) {
    return {
      state: "invalid",
      liveConnection: "unknown",
      path: statePath,
      reason: "Chrome extension connection heartbeat has invalid timestamps."
    };
  }

  const ageSeconds = Math.max(0, Math.floor((generatedAtMs - observedAtMs) / 1000));
  const connected = ageSeconds <= CHROME_EXTENSION_CONNECTION_TTL_SECONDS;
  const browserContext = createDashboardBrowserContextSummary(
    createBrowserPageContextFromConnection({
      ...heartbeat,
      state: connected ? "connected" : "stale",
      observedAt
    }),
    "runtime-heartbeat"
  );

  return {
    state: connected ? "connected" : "stale",
    liveConnection: connected ? "connected" : "stale",
    path: statePath,
    ageSeconds,
    observedAt,
    ...(typeof heartbeat.launchOrigin === "string" ? { launchOrigin: heartbeat.launchOrigin } : {}),
    ...(typeof heartbeat.messageType === "string" ? { messageType: heartbeat.messageType } : {}),
    ...(typeof heartbeat.requestId === "string" ? { requestId: heartbeat.requestId } : {}),
    ...(readRecord(heartbeat.pageControl) ? { pageControl: readRecord(heartbeat.pageControl) } : {}),
    ...(browserContext ? { browserContext } : {})
  };
}

export function readWorkspaceChromeHostPolicy(
  io: DashboardWorkspaceIo
): DashboardChromeHostPolicyState | undefined {
  const homeDir = io.homeDir?.();
  if (!homeDir) {
    return undefined;
  }

  const statePath = createChromeHostPolicyStatePath(homeDir);
  if (!io.exists(statePath)) {
    return createDashboardChromeHostPolicyState({
      schemaVersion: 1,
      state: "default",
      path: statePath,
      policy: createDefaultChromeHostPolicy(),
      reason: "Chrome host policy has not been configured yet."
    }, "default-policy");
  }
  const updatedAt = readWorkspaceFileUpdatedAt(statePath, io);

  try {
    const parsed = JSON.parse(io.readFile(statePath)) as unknown;
    const record = readRecord(parsed);
    if (!record) {
      return createDashboardChromeHostPolicyState({
        schemaVersion: 1,
        state: "invalid",
        path: statePath,
        policy: createDefaultChromeHostPolicy(),
        reason: "Chrome host policy file is not an object."
      }, "invalid-chrome-host-policy-file", updatedAt);
    }

    return createDashboardChromeHostPolicyState({
      schemaVersion: 1,
      state: "configured",
      path: statePath,
      policy: normalizeChromeHostPolicy(record.policy)
    }, "chrome-host-policy-file", updatedAt);
  } catch {
    return createDashboardChromeHostPolicyState({
      schemaVersion: 1,
      state: "invalid",
      path: statePath,
      policy: createDefaultChromeHostPolicy(),
      reason: "Chrome host policy file is not valid JSON."
    }, "invalid-chrome-host-policy-file", updatedAt);
  }
}

function createDashboardChromeHostPolicyState(
  state: ChromeHostPolicyState,
  source: DashboardChromeHostPolicySource,
  updatedAt?: string
): DashboardChromeHostPolicyState {
  return {
    ...state,
    source,
    ...(updatedAt ? { updatedAt } : {}),
    entries: createChromeHostPolicyEntries(state.policy)
  };
}

function createChromeHostPolicyEntries(policy: ChromeHostPolicy): Array<Record<string, unknown>> {
  return [
    ...policy.allowedHosts.map((host) => ({
      host,
      scope: "always",
      decision: "allow"
    })),
    ...policy.currentTurnAllowedHosts.map((host) => ({
      host,
      scope: "current-turn",
      legacy: true,
      decision: "allow"
    })),
    ...policy.currentTurnGrants.map((grant) => ({
      host: grant.host,
      scope: "current-turn",
      decision: "allow",
      turnId: grant.turnId,
      expiresAt: grant.expiresAt,
      ...(grant.createdAt ? { createdAt: grant.createdAt } : {})
    })),
    ...policy.blockedHosts.map((host) => ({
      host,
      scope: "host",
      decision: "block"
    }))
  ];
}

function readWorkspaceFileUpdatedAt(
  targetPath: string,
  io: DashboardWorkspaceIo
): string | undefined {
  try {
    const mtimeMs = io.stat(targetPath).mtimeMs;
    if (Number.isFinite(mtimeMs)) {
      return new Date(mtimeMs).toISOString();
    }
  } catch {
    return undefined;
  }

  return undefined;
}

function readWorkspaceConnectionState(connection: Record<string, unknown> | undefined): string {
  return connection?.liveConnection === "connected" || connection?.liveConnection === "stale"
    ? connection.liveConnection
    : "unknown";
}
