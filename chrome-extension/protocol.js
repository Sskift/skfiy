export const NATIVE_MESSAGING_HOST_NAME = "com.sskift.skfiy";
export const CONTENT_SCRIPT_FILE = "content-script.js";
export const MESSAGE_SCHEMA_VERSION = 1;

export const HOST_POLICY_SHAPE = Object.freeze({
  defaultMode: "ask",
  allowedHosts: [],
  currentTurnGrants: [],
  currentTurnAllowedHosts: [],
  blockedHosts: []
});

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
  DOWNLOADS_STATUS: "skfiy.downloads.status",
  DOWNLOADS_STATUS_RESULT: "skfiy.downloads.status_result",
  PAGE_SENSITIVE_PAUSE: "skfiy.page.sensitive_pause",
  HOST_POLICY_REQUEST: "skfiy.host_policy.request",
  HOST_POLICY_RESPONSE: "skfiy.host_policy.response",
  HOST_POLICY_SYNC_STATUS: "skfiy.host_policy.sync_status",
  HOST_POLICY_SYNC_REFRESH: "skfiy.host_policy.sync_refresh",
  NATIVE_HEARTBEAT: "skfiy.native.heartbeat",
  NATIVE_HEARTBEAT_RESULT: "skfiy.native.heartbeat_result",
  DEV_RELOAD_STATUS: "skfiy.dev.reload_status",
  DEV_RELOAD_REQUEST: "skfiy.dev.reload",
  DEV_RELOAD_RESULT: "skfiy.dev.reload_result",
  NATIVE_MESSAGE: "skfiy.native.message"
});

export const HOST_POLICY_STORAGE_KEY = "skfiyHostPolicy";
export const HOST_POLICY_SYNC_STORAGE_KEY = "skfiyHostPolicySync";
export const DEV_RELOAD_STORAGE_KEY = "skfiyDevReload";
export const LAST_SENSITIVE_PAUSE_KEY = "lastSensitivePause";
