export const BUNDLE_IDENTIFIER = "com.sskift.skfiy";
export const FIXTURE_EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";
export const STRICT_APPROVAL_ENV = "SKFIY_BYPASS_APPROVAL=strict";
export const SMOKE_ASSISTANT_ENV = "SKFIY_SMOKE_ASSISTANT_COMPUTER_USE=1";
export const SMOKE_RUNTIME_ENV = "SKFIY_SMOKE_RUNTIME=1";
export const SMOKE_APP_ENVS = [STRICT_APPROVAL_ENV, SMOKE_ASSISTANT_ENV, SMOKE_RUNTIME_ENV];
export const FORM_FIELDS = [
  { selector: "#name", value: "skfiy" },
  { selector: "#email", value: "agent@skfiy.test" },
  { selector: "#role", value: "operator" }
];
export const SENSITIVE_FORM_FIELDS = [
  { selector: "#password", value: "skfiy-test-secret" }
];
export const EXPECTED_CURRENT_PAGE_COMMAND = "观察 Chrome 当前页面并提取正文";
export const INSTALLED_EXTENSION_ACTION_SMOKE_ARTIFACT = ".skfiy-smoke/chrome-extension-actions.json";
export const INSTALLED_EXTENSION_ACTION_SCREENSHOT_BLOCKERS = [
  "chrome-capture-permission-missing",
  "chrome-capture-blocked"
];
