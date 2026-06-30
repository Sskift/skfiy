import { describe, expect, it } from "vitest";
import {
  isDashboardPageControlUnsupportedPage,
  readDashboardPageControlOperatorNextAction,
  readDashboardPageControlBlockerCodes
} from "./dashboard-browser-context-evidence";

describe("dashboard browser context evidence", () => {
  it("normalizes blocker codes and unsupported current pages", () => {
    expect(readDashboardPageControlBlockerCodes({
      blockers: [
        { code: "blocked_by_host_policy" },
        { code: "" },
        { reason: "missing-code" },
        { code: "chrome_host_permission_missing" }
      ]
    })).toEqual(["blocked_by_host_policy", "chrome_host_permission_missing"]);

    for (const [pageControl, expected] of [
      [{ activeTab: { scheme: "chrome:", host: "extensions" }, blockers: [{ code: "internal_chrome_page" }] }, true],
      [{ activeTab: { scheme: "https:", host: "example.com" }, blockers: [{ code: "blocked_by_host_policy" }] }, false],
      [{ activeTab: { scheme: "file" }, chromeHostPermission: { state: "not_applicable", reason: "non_http_page" } }, true]
    ] as const) {
      expect(isDashboardPageControlUnsupportedPage(pageControl)).toBe(expected);
    }

    expect(readDashboardPageControlOperatorNextAction({
      nextAction: "send_page_action"
    }, { state: "needs-action", fallbackAction: "Retry pageControl." })).toBe("Retry pageControl.");
  });

  it("expands page-control machine recovery actions for operators", () => {
    const nextAction = readDashboardPageControlOperatorNextAction({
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
    }, { state: "blocked_by_host_policy" });

    expect(nextAction).toContain(
      "skfiy chrome policy set --host mew.bytedance.net --action allow-current-turn"
    );
    expect(nextAction).toContain(
      "Open Dashboard > Browser and click Open access page"
    );
    expect(nextAction).toContain(
      "Open the skfiy extension popup and click Grant https://mew.bytedance.net/* + <all_urls> and observe."
    );
  });
});
