import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

async function loadChromeSmokePlan() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs")).href);
}

describe("Chrome product smoke script", () => {
  it("keeps Chrome smoke in the quiet launch lane", async () => {
    const {
      createHelpText,
      createDefaultChromeSmokeOptions,
    } = await loadChromeSmokePlan();
    const defaults = createDefaultChromeSmokeOptions("/repo");

    expect(defaults).toMatchObject({
      launchMode: "quiet-background"
    });
    expect(Object.keys(defaults).some((key) => /focus/i.test(key))).toBe(false);
    expect(createHelpText(defaults)).not.toMatch(/focus|foreground/i);
  });

  it("classifies current-page smoke lanes", async () => {
    const {
      classifyChromeBringYourOwnCurrentPageEvidence,
      classifyChromeCurrentPageSmokeEvidence,
      selectInstalledExtensionChromeApp
    } = await loadChromeSmokePlan();

    const selectedApps = [
      selectInstalledExtensionChromeApp({
        chromeAppName: "Google Chrome",
        availableAppNames: ["Google Chrome for Testing", "Google Chrome"]
      }),
      selectInstalledExtensionChromeApp({
        chromeAppName: "Google Chrome",
        extensionChromeAppName: "Chromium",
        availableAppNames: ["Google Chrome for Testing"]
      }),
      selectInstalledExtensionChromeApp({ chromeAppName: "Google Chrome" })
    ];
    expect(selectedApps.map((item) => item.source)).toEqual([
      "auto-discovered-loadable-browser",
      "explicit-extension-chrome-app",
      "fallback-primary-browser"
    ]);
    expect(selectedApps.map((item) => item.chromeAppName)).toEqual([
      "Google Chrome for Testing",
      "Chromium",
      "Google Chrome"
    ]);

    const currentPage = {
      url: "file:///tmp/skfiy-chrome.html",
      title: "skfiy chrome smoke",
      text: "skfiy chrome smoke ready"
    };
    const currentPageEvents = [
      { status: "executing", message: "Verified current_page_snapshot:" },
      { status: "completed", message: "Chrome current page extracted:" }
    ];

    expect(classifyChromeCurrentPageSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      pageSnapshot: currentPage,
      events: currentPageEvents
    })).toBe("passed");
    expect(classifyChromeBringYourOwnCurrentPageEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: false,
      chromeEndpoint: "http://127.0.0.1:9222",
      pageSnapshot: currentPage,
      events: currentPageEvents
    })).toBe("passed");
    expect(classifyChromeBringYourOwnCurrentPageEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: false,
      chromeEndpoint: "http://127.0.0.1:9222",
      pageSnapshot: currentPage,
      events: [
        { status: "executing", message: "Verified navigate:" },
        { status: "completed", message: "Chrome current page extracted:" }
      ]
    })).toBe("failed");
    expect(classifyChromeBringYourOwnCurrentPageEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: false,
      chromeEndpoint: "http://127.0.0.1:65530",
      events: [
        {
          status: "needs_confirmation",
          message: "Verification failed (extraction): Chrome CDP current page snapshot failed: endpoint unavailable screenshot fallback failed: Screen Recording permission is required"
        }
      ]
    })).toBe("blocked");
  });

  it("selects installed-extension action target tabs", async () => {
    const {
      readInstalledExtensionActionTargetTabs,
      selectInstalledExtensionActionTargetTab
    } = await loadChromeSmokePlan();
    const fixtureUrl = "http://127.0.0.1:63852/?skfiy_action_live=20260621";
    const redactedFixtureUrl = "http://127.0.0.1:63852/?skfiy_action_live=<redacted>";

    expect(selectInstalledExtensionActionTargetTab([
      { id: 1, url: "chrome://extensions", eligible: false, blocker: "internal_chrome_page" },
      { id: 2, url: "file:///tmp/form.html", eligible: false, blocker: "unsupported_scheme" },
      { id: 3, url: fixtureUrl, eligible: true, state: "eligible" }
    ], fixtureUrl)).toMatchObject({
      id: 3,
      url: fixtureUrl
    });
    expect(selectInstalledExtensionActionTargetTab([
      { id: 4, url: "http://127.0.0.1:60329/?skfiy_action_live=<redacted>", eligible: true, state: "eligible" },
      { id: 5, url: redactedFixtureUrl, eligible: true, state: "eligible" }
    ], fixtureUrl)).toMatchObject({
      id: 5,
      url: redactedFixtureUrl
    });
    expect(readInstalledExtensionActionTargetTabs({
      result: "verified",
      discoveryMode: "extension",
      extensionConnection: {
        latestCommand: {
          messageType: "skfiy.tabs.discover",
          pageTabs: {
            result: "passed",
            tabs: [
              { id: 6, url: redactedFixtureUrl, eligible: true, state: "eligible" }
            ]
          }
        }
      }
    })).toEqual([
      { id: 6, url: redactedFixtureUrl, eligible: true, state: "eligible" }
    ]);
  });

});
