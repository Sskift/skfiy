import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DashboardBrowserSection } from "./DashboardBrowserSection";
import type { DashboardChromeControlState } from "./chrome-control-model";

describe("DashboardBrowserSection", () => {
  it("opens target-tab Chrome access recovery from Browser Context blockers", async () => {
    const onRunChromeAccessRecovery = vi.fn(async () => ({
      result: "verified",
      wakeUrl: "chrome-extension://plcpkkhlcacihjfohlojdknnkademlno/popup.html?skfiyTargetTabId=1782098572"
    }));
    const onRefresh = vi.fn(async () => undefined);

    render(<DashboardBrowserSection
      chromeControl={createChromeControl()}
      onRefresh={onRefresh}
      onRunChromeAccessRecovery={onRunChromeAccessRecovery}
    />);

    const browser = screen.getByRole("region", { name: "Browser" });
    fireEvent.click(within(browser).getByRole("button", { name: "Open access page" }));

    await waitFor(() => expect(onRunChromeAccessRecovery).toHaveBeenCalledWith({
      action: "open-popup",
      extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
      targetTabId: 1782098572
    }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(within(browser).getByText("Open access page: verified")).toBeInTheDocument();
  });
});

function createChromeControl(
  overrides: Partial<DashboardChromeControlState> = {}
): DashboardChromeControlState {
  return {
    label: "blocked_by_chrome_host_permission",
    host: "mew-test.bytedance.net",
    tabId: 1782098572,
    extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
    liveConnection: "connected",
    nativeHostState: "installed",
    tone: "danger",
    actionable: false,
    reason: "Chrome host permission missing",
    contentScript: "loaded",
    siteAccessLane: "missing",
    capturePermissionLane: "missing",
    screenshotLane: "screenshot needs permission",
    browserContext: {
      state: "blocked",
      label: "blocked",
      tone: "danger",
      reason: "Chrome host permission missing",
      nextAction: "Open access page."
    },
    browserContextAccessSteps: [
      {
        id: "open-skfiy-chrome-popup",
        label: "Open access page",
        detail: "Click Grant https://mew-test.bytedance.net/* + <all_urls> and observe.",
        tone: "warning"
      }
    ],
    hostPolicy: {
      state: "configured",
      defaultMode: "ask",
      tone: "success"
    },
    ...overrides
  };
}
