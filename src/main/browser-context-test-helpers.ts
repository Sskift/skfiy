export function createBlockedMewPageControl(): Record<string, unknown> {
  return {
    state: "blocked_by_host_policy",
    reason: "Host policy has not allowed this page.",
    nextAction: "allow_host",
    activeTab: {
      host: "mew.bytedance.net"
    },
    chromeHostPermission: {
      state: "missing",
      origins: ["https://mew.bytedance.net/*"]
    },
    chromeCapturePermission: {
      state: "missing",
      origins: ["<all_urls>"]
    },
    blockers: [{
      code: "blocked_by_host_policy"
    }]
  };
}
