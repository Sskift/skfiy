export const CHROME_NATIVE_HOST_ADAPTER_STATES: Record<string, { state: string; reason: string }> = {
  installed: {
    state: "native-host-installed",
    reason: "Chrome Native Messaging host is installed; no live Chrome extension connection has been observed yet."
  },
  missing: {
    state: "native-host-missing",
    reason: "Chrome Native Messaging host manifest is not installed."
  },
  "cli-missing": {
    state: "native-host-cli-missing",
    reason: "The Chrome Native Messaging host cannot run because the packaged skfiy CLI is missing."
  },
  mismatched: {
    state: "native-host-mismatched",
    reason: "Chrome Native Messaging host manifest points at a different skfiy CLI."
  },
  invalid: {
    state: "native-host-invalid",
    reason: "Chrome Native Messaging host manifest is invalid."
  }
};
