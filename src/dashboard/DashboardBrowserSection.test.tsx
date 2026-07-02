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
      onLoadChromeHostPolicy={vi.fn()}
      onRefresh={onRefresh}
      onRunChromeAccessRecovery={onRunChromeAccessRecovery}
      onSaveChromeHostPolicyAction={vi.fn()}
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

  it("updates Chrome host policy through local dashboard controls", async () => {
    const policyRequests: unknown[] = [];
    const onLoadChromeHostPolicy = vi.fn(async () => ({ hostPolicy: { state: "configured" } }));
    const onRefresh = vi.fn(async () => undefined);
    const onSaveChromeHostPolicyAction = vi.fn(async (request) => {
      policyRequests.push(request);
      return {
        result: request.action === "reset" ? "reset" : "configured",
        hostPolicy: { state: "configured" }
      };
    });

    render(<DashboardBrowserSection
      chromeControl={createChromeControl({ browserContextAccessSteps: [] })}
      onLoadChromeHostPolicy={onLoadChromeHostPolicy}
      onRefresh={onRefresh}
      onRunChromeAccessRecovery={vi.fn()}
      onSaveChromeHostPolicyAction={onSaveChromeHostPolicyAction}
    />);

    const form = screen.getByRole("form", { name: "Chrome host policy controls" });
    fireEvent.click(within(form).getByRole("button", { name: "Refresh policy" }));
    await waitFor(() => expect(onLoadChromeHostPolicy).toHaveBeenCalledTimes(1));
    expect(within(form).getByText("Policy refreshed.")).toBeInTheDocument();

    fireEvent.click(within(form).getByRole("button", { name: "Always allow" }));
    expect(within(form).getByText("Enter a host before setting policy.")).toBeInTheDocument();
    expect(policyRequests).toEqual([]);

    fireEvent.change(within(form).getByLabelText("Chrome host policy host"), {
      target: { value: "https://example.test/path" }
    });
    fireEvent.click(within(form).getByRole("button", { name: "Always allow" }));
    await waitFor(() => expect(policyRequests).toEqual([{
      action: "always-allow",
      host: "https://example.test/path"
    }]));
    expect(within(form).getByText("Policy configured.")).toBeInTheDocument();

    fireEvent.click(within(form).getByRole("button", { name: "Reset policy" }));
    await waitFor(() => expect(policyRequests.at(-1)).toEqual({ action: "reset" }));
    expect(onRefresh).toHaveBeenCalledTimes(3);
  });
});

function createChromeControl(
  overrides: Partial<DashboardChromeControlState> = {}
): DashboardChromeControlState {
  return {
    label: "blocked_by_chrome_host_permission",
    host: "mew-test.bytedance.net",
    activeTabLabel: "mew-test.bytedance.net tab 1782098572",
    tabId: 1782098572,
    windowId: 1782098107,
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
    tabDiscoveryLabel: "ready",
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
      entries: ["allow:current-turn:mew-test.bytedance.net"],
      tone: "success"
    },
    ...overrides
  };
}
