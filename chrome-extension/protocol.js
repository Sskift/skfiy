export const NATIVE_MESSAGING_HOST_NAME = "com.sskift.skfiy";
export const CONTENT_SCRIPT_FILE = "content-script.js";
export const MESSAGE_SCHEMA_VERSION = 1;

export const HOST_POLICY_SHAPE = Object.freeze({
  defaultMode: "ask",
  allowedHosts: [],
  currentTurnGrants: [],
  blockedHosts: []
});

export function hasActiveCurrentTurnGrant(policy, host) {
  if (!Array.isArray(policy?.currentTurnGrants)) {
    return false;
  }

  const now = Date.now();
  return policy.currentTurnGrants.some((grant) =>
    grant
    && grant.host === host
    && typeof grant.expiresAt === "string"
    && Date.parse(grant.expiresAt) > now
  );
}

export function readRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : undefined;
}

export function readString(value) {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function readNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function readErrorMessage(error, fallback) {
  return error instanceof Error ? error.message : fallback ?? String(error);
}

export const MESSAGE_TYPES = Object.freeze({
  PAGE_OBSERVE: "skfiy.page.observe",
  PAGE_OBSERVE_RESULT: "skfiy.page.observe_result",
  PAGE_DIAGNOSTICS: "skfiy.page.diagnostics",
  PAGE_DIAGNOSTICS_RESULT: "skfiy.page.diagnostics_result",
  PAGE_ACTION: "skfiy.page.action",
  PAGE_ACTION_RESULT: "skfiy.page.action_result",
  PAGE_SCREENSHOT: "skfiy.page.screenshot",
  PAGE_SCREENSHOT_RESULT: "skfiy.page.screenshot_result",
  PAGE_CONTROL_WAKE: "skfiy.page_control.wake",
  TABS_DISCOVER: "skfiy.tabs.discover",
  TABS_DISCOVER_RESULT: "skfiy.tabs.discover_result",
  PAGE_CONTROL_HEALTH: "skfiy.page_control.health",
  PAGE_CONTROL_HEALTH_RESULT: "skfiy.page_control.health_result",
  PAGE_SENSITIVE_PAUSE: "skfiy.page.sensitive_pause",
  HOST_POLICY_REQUEST: "skfiy.host_policy.request",
  HOST_POLICY_RESPONSE: "skfiy.host_policy.response",
  HOST_POLICY_SYNC_STATUS: "skfiy.host_policy.sync_status",
  HOST_POLICY_SYNC_REFRESH: "skfiy.host_policy.sync_refresh",
  NATIVE_HEARTBEAT: "skfiy.native.heartbeat",
  NATIVE_HEARTBEAT_RESULT: "skfiy.native.heartbeat_result",
  NATIVE_MESSAGE: "skfiy.native.message"
});

export const HOST_POLICY_STORAGE_KEY = "skfiyHostPolicy";
export const HOST_POLICY_SYNC_STORAGE_KEY = "skfiyHostPolicySync";
export const LAST_SENSITIVE_PAUSE_KEY = "lastSensitivePause";
