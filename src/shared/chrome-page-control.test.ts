import { describe, expect, it } from "vitest";
import {
  isChromePageControlUnsupportedPage,
  readChromePageControlOperatorNextAction,
  readChromePageControlBlockerCodes
} from "./chrome-page-control";
import { createBlockedMewPageControl } from "../test/browser-context-test-helpers";

describe("chrome page-control shared helpers", () => {
  it("normalizes blocker codes and unsupported current pages", () => {
    expect(readChromePageControlBlockerCodes({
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
      expect(isChromePageControlUnsupportedPage(pageControl)).toBe(expected);
    }

    expect(readChromePageControlOperatorNextAction({
      nextAction: "send_page_action"
    }, { state: "needs-action", fallbackAction: "Retry pageControl." })).toBe("Retry pageControl.");
  });

  it("expands page-control machine recovery actions for operators", () => {
    const nextAction = readChromePageControlOperatorNextAction(
      createBlockedMewPageControl(),
      { state: "blocked_by_host_policy" }
    );

    expect(nextAction).toContain(
      "skfiy chrome policy set --host mew.bytedance.net --action allow-current-turn"
    );
    expect(nextAction).toContain(
      "Open Dashboard > Browser and click Open access page"
    );
    expect(nextAction).not.toContain("Open the skfiy extension popup");
  });
});
