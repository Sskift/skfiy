import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export type ChromeHostPolicyDefaultMode = "ask";
export type ChromeHostPolicyAction =
  | "allow_current_turn"
  | "always_allow"
  | "block_host"
  | "ask_host";
export type ChromeBrowserDataExposure = "browser_history" | "download_filename";

export interface ChromeHostPolicy {
  defaultMode: ChromeHostPolicyDefaultMode;
  allowedHosts: string[];
  currentTurnGrants: ChromeHostPolicyCurrentTurnGrant[];
  currentTurnAllowedHosts: string[];
  blockedHosts: string[];
}

export interface ChromeHostPolicyCurrentTurnGrant {
  host: string;
  turnId: string;
  expiresAt: string;
  createdAt?: string;
}

export interface ChromeHostPolicyIo {
  exists: (targetPath: string) => boolean | Promise<boolean>;
  mkdir: (targetPath: string) => Promise<void>;
  readFile: (targetPath: string) => Promise<string>;
  writeFile: (targetPath: string, content: string) => Promise<void>;
}

export interface ChromeHostPolicyResetIo extends ChromeHostPolicyIo {
  rm: (targetPath: string) => Promise<void>;
}

export interface ChromeHostPolicyState {
  schemaVersion: 1;
  state: "default" | "configured" | "invalid";
  path: string;
  policy: ChromeHostPolicy;
  reason?: string;
}

export interface ChromeHostPolicyActionInput {
  action: ChromeHostPolicyAction;
  host: unknown;
  turnId?: unknown;
  expiresAt?: unknown;
  createdAt?: unknown;
}

export interface ChromeHostPolicyDecisionContext {
  turnId?: unknown;
  now?: unknown;
}

export type ChromeHostPolicyDecision =
  | {
      decision: "allow";
      host: string;
      reason: "always_allowed_host" | "current_turn_allowed_host";
      scope: "always" | "current_turn";
      grant?: {
        turnId: string;
        expiresAt: string;
      };
    }
  | {
      decision: "ask";
      host: string;
      reason: "default_ask";
    }
  | {
      decision: "block";
      host: string;
      reason: "blocked_host" | "missing_host";
    };

export type ChromeBrowserDataExposureDecision =
  | {
      decision: "allow";
      reason: "explicitly_confirmed";
    }
  | {
      decision: "block";
      reason:
        | "browser_history_exposure_requires_confirmation"
        | "download_filename_exposure_requires_confirmation";
    };

export function createDefaultChromeHostPolicy(): ChromeHostPolicy {
  return {
    defaultMode: "ask",
    allowedHosts: [],
    currentTurnGrants: [],
    currentTurnAllowedHosts: [],
    blockedHosts: []
  };
}

export function createChromeHostPolicyStatePath(homeDir: string): string {
  return path.join(
    homeDir,
    "Library",
    "Application Support",
    "skfiy",
    "chrome-host-policy.json"
  );
}

export function normalizeChromeHostPolicyAction(value: unknown): ChromeHostPolicyAction | undefined {
  if (value === "always-allow" || value === "always_allow") {
    return "always_allow";
  }
  if (
    value === "allow-current-turn"
    || value === "allow_current_turn"
    || value === "current-turn"
  ) {
    return "allow_current_turn";
  }
  if (value === "block" || value === "block-host" || value === "block_host") {
    return "block_host";
  }
  if (value === "ask" || value === "ask-host" || value === "ask_host") {
    return "ask_host";
  }

  return undefined;
}

export async function readChromeHostPolicyState({
  homeDir,
  io = createDefaultChromeHostPolicyIo()
}: {
  homeDir: string;
  io?: ChromeHostPolicyIo;
}): Promise<ChromeHostPolicyState> {
  const statePath = createChromeHostPolicyStatePath(homeDir);

  if (!(await io.exists(statePath))) {
    return {
      schemaVersion: 1,
      state: "default",
      path: statePath,
      policy: createDefaultChromeHostPolicy(),
      reason: "Chrome host policy has not been configured yet."
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(await io.readFile(statePath)) as unknown;
  } catch {
    return {
      schemaVersion: 1,
      state: "invalid",
      path: statePath,
      policy: createDefaultChromeHostPolicy(),
      reason: "Chrome host policy file is not valid JSON."
    };
  }

  const record = readRecord(parsed);
  if (!record) {
    return {
      schemaVersion: 1,
      state: "invalid",
      path: statePath,
      policy: createDefaultChromeHostPolicy(),
      reason: "Chrome host policy file is not an object."
    };
  }

  return {
    schemaVersion: 1,
    state: "configured",
    path: statePath,
    policy: normalizeChromeHostPolicy(record.policy)
  };
}

export async function writeChromeHostPolicyState({
  homeDir,
  policy,
  io = createDefaultChromeHostPolicyIo()
}: {
  homeDir: string;
  policy: ChromeHostPolicy;
  io?: ChromeHostPolicyIo;
}): Promise<ChromeHostPolicyState> {
  const statePath = createChromeHostPolicyStatePath(homeDir);
  const state: ChromeHostPolicyState = {
    schemaVersion: 1,
    state: "configured",
    path: statePath,
    policy: normalizeChromeHostPolicy(policy)
  };

  await io.mkdir(path.dirname(statePath));
  await io.writeFile(statePath, `${JSON.stringify({
    schemaVersion: state.schemaVersion,
    policy: state.policy
  }, null, 2)}\n`);

  return state;
}

export async function resetChromeHostPolicyState({
  homeDir,
  io = createDefaultChromeHostPolicyIo()
}: {
  homeDir: string;
  io?: ChromeHostPolicyResetIo;
}): Promise<ChromeHostPolicyState> {
  const statePath = createChromeHostPolicyStatePath(homeDir);

  if (await io.exists(statePath)) {
    await io.rm(statePath);
  }

  return {
    schemaVersion: 1,
    state: "default",
    path: statePath,
    policy: createDefaultChromeHostPolicy(),
    reason: "Chrome host policy has been reset to the default ask mode."
  };
}

export function normalizeChromeHostPolicy(value: unknown): ChromeHostPolicy {
  const record = readRecord(value);
  const defaultPolicy = createDefaultChromeHostPolicy();

  if (!record) {
    return defaultPolicy;
  }

  const blockedHosts = normalizeHostList(record.blockedHosts);
  const blockedSet = new Set(blockedHosts);
  const allowedHosts = normalizeHostList(record.allowedHosts)
    .filter((host) => !blockedSet.has(host));
  const allowedSet = new Set(allowedHosts);
  const currentTurnAllowedHosts = normalizeHostList(record.currentTurnAllowedHosts)
    .filter((host) => !blockedSet.has(host) && !allowedSet.has(host));
  const currentTurnGrants = normalizeCurrentTurnGrants(record.currentTurnGrants)
    .filter((grant) => !blockedSet.has(grant.host) && !allowedSet.has(grant.host));

  return {
    defaultMode: "ask",
    allowedHosts,
    currentTurnGrants,
    currentTurnAllowedHosts,
    blockedHosts
  };
}

export function decideChromeHostPolicy(
  policy: ChromeHostPolicy,
  hostOrUrl: unknown,
  context: ChromeHostPolicyDecisionContext = {}
): ChromeHostPolicyDecision {
  const host = normalizeChromeHost(hostOrUrl);
  if (!host) {
    return {
      decision: "block",
      host: "",
      reason: "missing_host"
    };
  }

  const normalizedPolicy = normalizeChromeHostPolicy(policy);
  if (normalizedPolicy.blockedHosts.includes(host)) {
    return {
      decision: "block",
      host,
      reason: "blocked_host"
    };
  }

  if (normalizedPolicy.allowedHosts.includes(host)) {
    return {
      decision: "allow",
      host,
      reason: "always_allowed_host",
      scope: "always"
    };
  }

  const turnId = readNonEmptyString(context.turnId);
  const nowMs = readPolicyDecisionNowMs(context.now);
  const grant = normalizedPolicy.currentTurnGrants.find((candidate) =>
    candidate.host === host
    && candidate.turnId === turnId
    && Date.parse(candidate.expiresAt) > nowMs
  );

  if (grant) {
    return {
      decision: "allow",
      host,
      reason: "current_turn_allowed_host",
      scope: "current_turn",
      grant: {
        turnId: grant.turnId,
        expiresAt: grant.expiresAt
      }
    };
  }

  if (normalizedPolicy.currentTurnAllowedHosts.includes(host)) {
    return {
      decision: "allow",
      host,
      reason: "current_turn_allowed_host",
      scope: "current_turn"
    };
  }

  return {
    decision: "ask",
    host,
    reason: "default_ask"
  };
}

export function applyChromeHostPolicyAction(
  policy: ChromeHostPolicy,
  input: ChromeHostPolicyActionInput
): ChromeHostPolicy {
  const host = normalizeChromeHost(input.host);
  const nextPolicy = normalizeChromeHostPolicy(policy);

  if (!host) {
    return nextPolicy;
  }

  const allowedHosts = removeHost(nextPolicy.allowedHosts, host);
  const currentTurnAllowedHosts = removeHost(nextPolicy.currentTurnAllowedHosts, host);
  const currentTurnGrants = removeHostGrants(nextPolicy.currentTurnGrants, host);
  const blockedHosts = removeHost(nextPolicy.blockedHosts, host);

  if (input.action === "always_allow") {
    return {
      ...nextPolicy,
      allowedHosts: [...allowedHosts, host],
      currentTurnGrants,
      currentTurnAllowedHosts,
      blockedHosts
    };
  }

  if (input.action === "allow_current_turn") {
    const grant = createChromeHostPolicyCurrentTurnGrant(host, input);
    return {
      ...nextPolicy,
      allowedHosts,
      currentTurnGrants: [...currentTurnGrants, grant],
      currentTurnAllowedHosts,
      blockedHosts
    };
  }

  if (input.action === "block_host") {
    return {
      ...nextPolicy,
      allowedHosts,
      currentTurnGrants,
      currentTurnAllowedHosts,
      blockedHosts: [...blockedHosts, host]
    };
  }

  return {
    ...nextPolicy,
    allowedHosts,
    currentTurnGrants,
    currentTurnAllowedHosts,
    blockedHosts
  };
}

export function createChromeHostPolicyActionGrantMetadata(
  action: ChromeHostPolicyAction,
  createdAt: string,
  source: string
): Pick<ChromeHostPolicyActionInput, "turnId" | "createdAt" | "expiresAt"> {
  if (action !== "allow_current_turn") {
    return {};
  }

  const createdAtMs = Date.parse(createdAt);
  const safeCreatedAt = Number.isFinite(createdAtMs) ? createdAt : new Date().toISOString();
  const safeCreatedAtMs = Date.parse(safeCreatedAt);

  return {
    turnId: `${source}:${safeCreatedAt}`,
    createdAt: safeCreatedAt,
    expiresAt: new Date(safeCreatedAtMs + 5 * 60 * 1000).toISOString()
  };
}

export function decideChromeBrowserDataExposure({
  exposure,
  confirmed
}: {
  exposure: ChromeBrowserDataExposure;
  confirmed?: unknown;
}): ChromeBrowserDataExposureDecision {
  if (confirmed === true) {
    return {
      decision: "allow",
      reason: "explicitly_confirmed"
    };
  }

  return {
    decision: "block",
    reason: exposure === "browser_history"
      ? "browser_history_exposure_requires_confirmation"
      : "download_filename_exposure_requires_confirmation"
  };
}

function normalizeHostList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const hosts: string[] = [];
  for (const entry of value) {
    const host = normalizeChromeHost(entry);
    if (host && !hosts.includes(host)) {
      hosts.push(host);
    }
  }
  return hosts;
}

function normalizeCurrentTurnGrants(value: unknown): ChromeHostPolicyCurrentTurnGrant[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const grants: ChromeHostPolicyCurrentTurnGrant[] = [];
  const seen = new Set<string>();

  for (const entry of value) {
    const record = readRecord(entry);
    if (!record) {
      continue;
    }

    const host = normalizeChromeHost(record.host);
    const turnId = readNonEmptyString(record.turnId);
    const expiresAt = readIsoTimestamp(record.expiresAt);
    const createdAt = readIsoTimestamp(record.createdAt);

    if (!host || !turnId || !expiresAt) {
      continue;
    }

    const key = `${host}\0${turnId}\0${expiresAt}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    grants.push({
      host,
      turnId,
      expiresAt,
      ...(createdAt ? { createdAt } : {})
    });
  }

  return grants;
}

function createChromeHostPolicyCurrentTurnGrant(
  host: string,
  input: ChromeHostPolicyActionInput
): ChromeHostPolicyCurrentTurnGrant {
  const createdAt = readIsoTimestamp(input.createdAt) ?? new Date().toISOString();
  const createdAtMs = Date.parse(createdAt);
  const expiresAt = readIsoTimestamp(input.expiresAt)
    ?? new Date(createdAtMs + 5 * 60 * 1000).toISOString();
  const turnId = readNonEmptyString(input.turnId) ?? `manual:${createdAt}`;

  return {
    host,
    turnId,
    expiresAt,
    createdAt
  };
}

function readPolicyDecisionNowMs(value: unknown): number {
  if (value instanceof Date) {
    const timestamp = value.getTime();
    return Number.isFinite(timestamp) ? timestamp : Date.now();
  }

  if (typeof value === "string") {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? timestamp : Date.now();
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  return Date.now();
}

function readIsoTimestamp(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const input = value.trim();
  const timestamp = Date.parse(input);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}

function readNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function normalizeChromeHost(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }

  const input = value.trim();
  if (!input) {
    return "";
  }

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
    try {
      return new URL(input).host.toLowerCase();
    } catch {
      return "";
    }
  }

  if (/[/?#\s]/.test(input)) {
    return "";
  }

  try {
    return new URL(`https://${input}`).host.toLowerCase();
  } catch {
    return "";
  }
}

function removeHost(hosts: string[], host: string): string[] {
  return hosts.filter((candidate) => candidate !== host);
}

function removeHostGrants(
  grants: ChromeHostPolicyCurrentTurnGrant[],
  host: string
): ChromeHostPolicyCurrentTurnGrant[] {
  return grants.filter((candidate) => candidate.host !== host);
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function createDefaultChromeHostPolicyIo(): ChromeHostPolicyResetIo {
  return {
    exists: (targetPath) => existsSync(targetPath),
    mkdir: async (targetPath) => {
      await mkdir(targetPath, { recursive: true });
    },
    readFile: async (targetPath) => readFile(targetPath, "utf8"),
    writeFile,
    rm: async (targetPath) => {
      await rm(targetPath, { force: true });
    }
  };
}
