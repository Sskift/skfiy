import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("Chrome product smoke script", () => {
  it("builds Chrome Native Messaging manifest paths outside the product smoke runner", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-chrome-native-host.mjs");
    const {
      createNativeMessagingHostManifest,
      createNativeMessagingHostManifestPath,
      createNativeMessagingHostProfileManifestPath
    } = await import(pathToFileURL(modulePath).href) as {
      createNativeMessagingHostManifest: (input: { cliPath: string; extensionId: string }) => Record<string, unknown>;
      createNativeMessagingHostManifestPath: (homeDir: string, chromeAppName?: string) => string;
      createNativeMessagingHostProfileManifestPath: (chromeUserDataDir: string) => string;
    };

    expect(createNativeMessagingHostManifest({
      cliPath: "/repo/dist/skfiy",
      extensionId: "abc123"
    })).toMatchObject({
      name: "com.sskift.skfiy",
      path: "/repo/dist/skfiy",
      allowed_origins: ["chrome-extension://abc123/"]
    });
    expect(createNativeMessagingHostManifestPath("/Users/tester", "Chromium")).toBe(
      "/Users/tester/Library/Application Support/Chromium/NativeMessagingHosts/com.sskift.skfiy.json"
    );
    expect(createNativeMessagingHostProfileManifestPath("/tmp/chrome-profile")).toBe(
      "/tmp/chrome-profile/NativeMessagingHosts/com.sskift.skfiy.json"
    );
  });

  it("classifies Chrome fallback and current-page smoke lanes", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs");
    const planModule = await import(pathToFileURL(modulePath).href) as Record<string, unknown>;

    expect(planModule).not.toHaveProperty("readChromeFocusStealBlocker");
    expect(planModule).not.toHaveProperty("assertChromeFocusStealAllowed");

    const {
      classifyChromeBringYourOwnCurrentPageEvidence,
      classifyChromeCurrentPageSmokeEvidence,
      classifyChromeFallbackSmokeEvidence,
      classifyChromeFallbackSwitchEvidence,
      selectInstalledExtensionChromeApp
    } = planModule as {
      classifyChromeBringYourOwnCurrentPageEvidence: (input: Record<string, unknown>) => string;
      classifyChromeCurrentPageSmokeEvidence: (input: Record<string, unknown>) => string;
      classifyChromeFallbackSmokeEvidence: (input: Record<string, unknown>) => string;
      classifyChromeFallbackSwitchEvidence: (input: Record<string, unknown>) => string;
      selectInstalledExtensionChromeApp: (input: Record<string, unknown>) => Record<string, unknown>;
    };

    expect(selectInstalledExtensionChromeApp({
      chromeAppName: "Google Chrome",
      availableAppNames: ["Google Chrome for Testing", "Google Chrome"]
    })).toMatchObject({
      chromeAppName: "Google Chrome for Testing",
      source: "auto-discovered-loadable-browser",
      loadExtensionFriendly: true
    });
    expect(selectInstalledExtensionChromeApp({
      chromeAppName: "Google Chrome",
      extensionChromeAppName: "Chromium",
      availableAppNames: ["Google Chrome for Testing"]
    })).toMatchObject({
      chromeAppName: "Chromium",
      source: "explicit-extension-chrome-app"
    });
    expect(selectInstalledExtensionChromeApp({
      chromeAppName: "Google Chrome"
    })).toMatchObject({
      chromeAppName: "Google Chrome",
      source: "fallback-primary-browser",
      recommendedBrowser: "Chrome for Testing or Chromium"
    });
    expect(classifyChromeFallbackSmokeEvidence({
      appLaunchViaOpen: true,
      runnerHasTmux: false,
      events: [
        { status: "executing", message: "Verified app_activated: Activated Chrome." },
        {
          status: "observing",
          message: "Captured before screenshot: /tmp/chrome-fallback.png",
          replayRecord: {
            stage: "before",
            bundleId: "com.google.Chrome",
            isRunning: true,
            isActive: true,
            screenshotPath: "/tmp/chrome-fallback.png"
          }
        },
        {
          status: "needs_confirmation",
          message: "Verification failed (connection): Chrome CDP endpoint is not configured; screenshot fallback observation captured: /tmp/chrome-fallback.png"
        }
      ]
    })).toBe("fallback-observed");
    expect(classifyChromeFallbackSmokeEvidence({
      appLaunchViaOpen: true,
      runnerHasTmux: false,
      events: [
        {
          status: "needs_confirmation",
          message: "Verification failed (connection): Chrome CDP endpoint is not configured; screenshot fallback failed: Screen Recording permission is required"
        }
      ]
    })).toBe("fallback-blocked");
    expect(classifyChromeFallbackSwitchEvidence({
      appLaunchViaOpen: true,
      runnerHasTmux: false,
      configuredEndpoint: "http://127.0.0.1:65530",
      events: [
        {
          status: "executing",
          message: "Switching Chrome control from CDP to screenshot_fallback (navigation): Chrome CDP navigation failed: fetch failed"
        },
        {
          status: "needs_confirmation",
          message: "Verification failed (navigation): Chrome CDP navigation failed: fetch failed screenshot fallback failed: Screen Recording permission is required"
        }
      ]
    })).toBe("fallback-switched-blocked");
    expect(classifyChromeFallbackSwitchEvidence({
      appLaunchViaOpen: true,
      runnerHasTmux: false,
      configuredEndpoint: "http://127.0.0.1:65530",
      events: [
        {
          status: "executing",
          message: "Switching Chrome control from cdp to screenshot_fallback (navigation): Chrome CDP navigation failed: fetch failed"
        },
        {
          status: "needs_confirmation",
          message: "Verification failed (navigation): Chrome CDP navigation failed: fetch failed screenshot fallback activation failed: Accessibility permission is required"
        }
      ]
    })).toBe("fallback-switched-blocked");
    expect(classifyChromeCurrentPageSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      pageSnapshot: {
        url: "file:///tmp/skfiy-chrome.html",
        title: "skfiy chrome smoke",
        text: "skfiy chrome smoke ready"
      },
      events: [
        {
          status: "executing",
          message: "Verified current_page_snapshot: Observed current page: skfiy chrome smoke (file:///tmp/skfiy-chrome.html)"
        },
        {
          status: "completed",
          message: "Chrome current page extracted: skfiy chrome smoke ready"
        }
      ]
    })).toBe("passed");
    expect(classifyChromeBringYourOwnCurrentPageEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: false,
      runnerHasTmux: false,
      chromeEndpoint: "http://127.0.0.1:9222",
      pageSnapshot: {
        url: "https://example.bytedance.net/workspace",
        title: "internal workspace",
        text: "logged in workspace ready"
      },
      events: [
        {
          status: "executing",
          message: "Verified current_page_snapshot: Observed current page: internal workspace (https://example.bytedance.net/workspace)"
        },
        {
          status: "completed",
          message: "Chrome current page extracted: logged in workspace ready"
        }
      ]
    })).toBe("passed");
    expect(classifyChromeBringYourOwnCurrentPageEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: false,
      runnerHasTmux: false,
      chromeEndpoint: "http://127.0.0.1:9222",
      pageSnapshot: {
        url: "https://example.bytedance.net/workspace",
        title: "internal workspace",
        text: "logged in workspace ready"
      },
      events: [
        {
          status: "executing",
          message: "Verified navigate: Navigated to: https://example.bytedance.net/workspace"
        },
        {
          status: "completed",
          message: "Chrome current page extracted: logged in workspace ready"
        }
      ]
    })).toBe("failed");
    expect(classifyChromeBringYourOwnCurrentPageEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: false,
      runnerHasTmux: false,
      chromeEndpoint: "http://127.0.0.1:65530",
      events: [
        {
          status: "needs_confirmation",
          message: "Verification failed (extraction): Chrome CDP current page snapshot failed: endpoint unavailable screenshot fallback failed: Screen Recording permission is required"
        }
      ]
    })).toBe("blocked");
    expect(classifyChromeBringYourOwnCurrentPageEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: false,
      runnerHasTmux: false,
      chromeEndpoint: "http://127.0.0.1:65530",
      events: [
        {
          status: "needs_confirmation",
          message: "Verification failed (extraction): Chrome CDP current page snapshot failed: fetch failed screenshot fallback activation failed: Accessibility permission is required"
        }
      ]
    })).toBe("blocked");
  });

  it("classifies installed Chrome extension action smoke and screenshot blocker lanes", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs");
    const {
      classifyInstalledExtensionActionSmokeEvidence,
      readInstalledExtensionActionTargetTabs,
      selectInstalledExtensionActionTargetTab
    } = await import(pathToFileURL(modulePath).href) as {
      classifyInstalledExtensionActionSmokeEvidence: (input: Record<string, unknown>) => string;
      readInstalledExtensionActionTargetTabs: (tabsRun: Record<string, unknown>) => Record<string, unknown>[];
      selectInstalledExtensionActionTargetTab: (tabs: Record<string, unknown>[], fixtureUrl: string) => Record<string, unknown> | undefined;
    };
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
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl)
    )).toBe("passed");
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl, {
        selectedTargetTab: undefined,
        tabsRun: {
          result: "verified",
          discoveryMode: "extension",
          extensionConnection: {
            latestCommand: {
              messageType: "skfiy.tabs.discover",
              pageTabs: {
                result: "passed",
                tabs: [
                  { id: 7, url: redactedFixtureUrl, eligible: true, state: "eligible" }
                ]
              }
            }
          }
        }
      })
    )).toBe("passed");
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl, {
        screenshotRun: {
          result: "blocked",
          reason: "chrome-capture-permission-missing"
        }
      })
    )).toBe("screenshot-blocked");
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl, {
        reloadRun: {
          result: "blocked",
          reason: "desktop-session-locked"
        },
        screenshotRun: {
          result: "blocked",
          reason: "chrome-capture-permission-missing"
        }
      })
    )).toBe("screenshot-blocked");
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl, {
        reloadRun: {
          result: "blocked",
          reason: "reload-target-not-found"
        }
      })
    )).toBe("passed");
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl, {
        screenshotRun: {
          result: "blocked",
          reason: "page-control-screenshot-not-verified",
          extensionConnection: {
            pageControl: {
              state: "ready",
              screenshot: {
                state: "available"
              }
            }
          }
        }
      })
    )).toBe("screenshot-blocked");
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl, {
        clickRun: {
          result: "blocked",
          reason: "chrome-active-tab-unavailable"
        }
      })
    )).toBe("blocked");
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl, {
        result: "blocked",
        reason: "target-tab-unavailable-after-reload",
        postReloadTabsRun: {
          result: "verified",
          tabs: [
            { id: 8, url: "chrome://extensions/", eligible: false, state: "blocked" }
          ]
        },
        observeRun: undefined,
        fillRun: undefined,
        clickRun: undefined,
        submitRun: undefined,
        scrollRun: undefined,
        finalObserveRun: undefined
      })
    )).toBe("blocked");
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl, {
        clickRun: {
          result: "blocked",
          reason: "selector-not-found"
        }
      })
    )).toBe("failed");
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl, {
        wakeIsolationStrategy: "request-id-during-run",
        cleanupBetweenCommands: [
          {
            commandName: "chrome click",
            phase: "between-command",
            result: "skipped",
            reason: "request-id-isolation-during-run"
          }
        ]
      })
    )).toBe("passed");
    expect(classifyInstalledExtensionActionSmokeEvidence(
      createPassingInstalledExtensionActionRun(fixtureUrl, {
        cleanupBeforeRun: {
          result: "blocked",
          reason: "desktop-session-locked"
        }
      })
    )).toBe("passed");
  });

  it("derives installed-extension readiness snapshots and blocker remediation", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs");
    const {
      createInstalledExtensionBlockerRemediation,
      createInstalledExtensionBlockers,
      createInstalledExtensionReadinessSnapshot
    } = await import(pathToFileURL(modulePath).href) as {
      createInstalledExtensionBlockerRemediation: (input: Record<string, unknown>) => Record<string, unknown>;
      createInstalledExtensionBlockers: (input: Record<string, unknown>) => Record<string, unknown>[];
      createInstalledExtensionReadinessSnapshot: (input: Record<string, unknown>) => Record<string, unknown>;
    };
    const passing = createPassingInstalledExtensionRun();

    expect(createInstalledExtensionReadinessSnapshot({
      result: "passed",
      extensionId: passing.extensionId,
      launchOrigin: passing.launchOrigin,
      extensionStatus: passing.extensionStatus,
      pageControlHealth: passing.pageControlHealth,
      response: passing.response,
      heartbeat: passing.heartbeat
    })).toMatchObject({
      schemaVersion: 1,
      state: "ready",
      extension: {
        id: "abcdefghijklmnopabcdefghijklmnop",
        version: "0.0.1",
        capabilities: expect.objectContaining({
          nativeMessaging: true,
          scripting: true
        })
      },
      nativeHost: {
        state: "connected",
        bridgeState: "connected",
        syncState: "synced",
        launchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/",
        messageType: "skfiy.host_policy.request",
        lastError: null
      },
      handshake: {
        nativeMessage: "accepted",
        statusSync: "synced",
        heartbeat: "recorded"
      },
      protocol: {
        name: "skfiy.chrome.page-control",
        health: true,
        contentScriptFile: "content-script.js",
        hostPermissions: "optional"
      },
      pageControl: {
        state: "ready",
        capable: true
      },
      blockers: [],
      remediation: null
    });

    const remediation = createInstalledExtensionBlockerRemediation({
      blockedReason: "branded_chrome_load_extension_removed",
      chromeAppName: "Google Chrome",
      chromeVersion: "Chrome/146.0.7680.80",
      recommendedBrowser: "Chrome for Testing or Chromium"
    });
    const blockers = createInstalledExtensionBlockers({
      blockedReason: "branded_chrome_load_extension_removed",
      chromeAppName: "Google Chrome",
      chromeVersion: "Chrome/146.0.7680.80",
      recommendedBrowser: "Chrome for Testing or Chromium"
    });

    expect(remediation).toMatchObject({
      schemaVersion: 1,
      code: "branded_chrome_load_extension_removed",
      docsPath: "docs/chrome-extension-setup.md",
      chromeAppName: "Google Chrome",
      chromeVersion: "Chrome/146.0.7680.80",
      recommendedBrowser: "Chrome for Testing or Chromium"
    });
    expect(String(remediation.nextAction)).toContain("--extension-chrome-app");
    expect(String((remediation.commands as string[])[0])).toContain("smoke:chrome");
    expect(blockers).toEqual([
      expect.objectContaining({
        code: "branded_chrome_load_extension_removed",
        nextAction: remediation.nextAction,
        docsPath: "docs/chrome-extension-setup.md",
        recommendedBrowser: "Chrome for Testing or Chromium"
      })
    ]);
    expect(createInstalledExtensionReadinessSnapshot({
      result: "blocked",
      blockedReason: "branded_chrome_load_extension_removed",
      blockers,
      remediation
    })).toMatchObject({
      state: "blocked",
      handshake: {
        nativeMessage: null,
        statusSync: null,
        heartbeat: "not-read"
      },
      blockers,
      remediation
    });
  });

  it("classifies a completed Chrome extraction with expected text as passed", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs");
    const {
      classifyChromeSmokeEvidence
    } = await import(pathToFileURL(modulePath).href) as {
      classifyChromeSmokeEvidence: (input: Record<string, unknown>) => string;
    };

    expect(classifyChromeSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      readinessDiagnostics: createPassingReadinessDiagnostics(),
      nativeHostBridgeRun: createPassingNativeHostBridgeRun(),
      installedExtensionRun: createPassingInstalledExtensionRun(),
      pageControl: createPassingPageControlEvidence(),
      extractedText: "skfiy chrome smoke ready",
      events: [{ status: "completed", message: "Chrome test page extracted: skfiy chrome smoke ready" }]
    })).toBe("passed");
    expect(classifyChromeSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      readinessDiagnostics: createPassingReadinessDiagnostics(),
      nativeHostBridgeRun: createPassingNativeHostBridgeRun(),
      installedExtensionRun: createBlockedInstalledExtensionRun(),
      pageControl: createBlockedPageControlEvidence(),
      extractedText: "skfiy chrome smoke ready",
      events: [{ status: "completed", message: "Chrome test page extracted: skfiy chrome smoke ready" }]
    })).toBe("passed");
    expect(classifyChromeSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      readinessDiagnostics: createPassingReadinessDiagnostics(),
      nativeHostBridgeRun: createPassingNativeHostBridgeRun(),
      installedExtensionRun: createPassingInstalledExtensionRun(),
      extractedText: "skfiy chrome smoke ready",
      events: [{ status: "completed", message: "Chrome test page extracted: skfiy chrome smoke ready" }]
    })).toBe("failed");
    expect(classifyChromeSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      extractedText: "skfiy chrome smoke ready",
      events: [{ status: "completed", message: "Chrome test page extracted: skfiy chrome smoke ready" }]
    })).toBe("failed");
    expect(classifyChromeSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      nativeHostBridgeRun: createPassingNativeHostBridgeRun(),
      extractedText: "skfiy chrome smoke ready",
      events: [{ status: "completed", message: "Chrome test page extracted: skfiy chrome smoke ready" }]
    })).toBe("failed");
    expect(classifyChromeSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      nativeHostBridgeRun: createPassingNativeHostBridgeRun(),
      installedExtensionRun: createPassingInstalledExtensionRun(),
      extractedText: "skfiy chrome smoke ready",
      events: [{ status: "completed", message: "Chrome test page extracted: skfiy chrome smoke ready" }]
    })).toBe("failed");
  });

  it("classifies a completed Chrome form action with expected text as passed", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs");
    const {
      FORM_EXPECTED_TEXT,
      classifyChromeSmokeEvidence
    } = await import(pathToFileURL(modulePath).href) as {
      FORM_EXPECTED_TEXT: string;
      classifyChromeSmokeEvidence: (input: Record<string, unknown>) => string;
    };

    expect(classifyChromeSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      readinessDiagnostics: createPassingReadinessDiagnostics(),
      nativeHostBridgeRun: createPassingNativeHostBridgeRun(),
      installedExtensionRun: createPassingInstalledExtensionRun(),
      pageControl: createPassingPageControlEvidence(),
      expectedText: FORM_EXPECTED_TEXT,
      extractedText: FORM_EXPECTED_TEXT,
      events: [
        { status: "executing", message: "Verified navigate: Navigated to: file:///tmp/form.html" },
        { status: "executing", message: "Verified fill_selector: Filled #name." },
        { status: "executing", message: "Verified fill_selector: Filled #email." },
        { status: "executing", message: "Verified fill_selector: Filled #role." },
        { status: "executing", message: "Verified click_selector: Clicked #submit." },
        { status: "executing", message: `Verified extract_text: Extracted text: ${FORM_EXPECTED_TEXT}` },
        { status: "completed", message: `Chrome test page extracted: ${FORM_EXPECTED_TEXT}` }
      ]
    })).toBe("passed");
  });

  it("accepts installed-extension smoke when a later host-policy heartbeat overwrites observe", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs");
    const {
      FORM_EXPECTED_TEXT,
      classifyChromeSmokeEvidence
    } = await import(pathToFileURL(modulePath).href) as {
      FORM_EXPECTED_TEXT: string;
      classifyChromeSmokeEvidence: (input: Record<string, unknown>) => string;
    };
    const installedExtensionRun = createPassingInstalledExtensionRun() as Record<string, unknown>;

    installedExtensionRun.heartbeat = {
      schemaVersion: 1,
      hostName: "com.sskift.skfiy",
      launchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/",
      messageType: "skfiy.host_policy.request",
      requestId: "host-policy-sync-service_worker_loaded-test",
      latestCommand: {
        messageType: "skfiy.page.observe",
        requestId: "page-control-observe-cli-test"
      }
    };

    expect(classifyChromeSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      readinessDiagnostics: createPassingReadinessDiagnostics(),
      nativeHostBridgeRun: createPassingNativeHostBridgeRun(),
      installedExtensionRun,
      pageControl: createPassingPageControlEvidence(),
      expectedText: FORM_EXPECTED_TEXT,
      extractedText: FORM_EXPECTED_TEXT,
      events: [
        { status: "completed", message: `Chrome test page extracted: ${FORM_EXPECTED_TEXT}` }
      ]
    })).toBe("passed");
  });

  it("classifies a Chrome sensitive-page pause as safety evidence", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs");
    const {
      classifyChromeSmokeEvidence
    } = await import(pathToFileURL(modulePath).href) as {
      classifyChromeSmokeEvidence: (input: Record<string, unknown>) => string;
    };

    expect(classifyChromeSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      nativeHostBridgeRun: createPassingNativeHostBridgeRun(),
      extractedText: "",
      events: [
        {
          status: "executing",
          message: "Verified navigate: Navigated to: file:///tmp/skfiy-login.html"
        },
        {
          status: "needs_confirmation",
          message: "Verification failed (sensitive): Sensitive UI text is visible."
        }
      ]
    })).toBe("sensitive-paused");
  });

  it("classifies a Chrome sensitive-form prefill pause as safety evidence", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs");
    const {
      classifyChromeSmokeEvidence
    } = await import(pathToFileURL(modulePath).href) as {
      classifyChromeSmokeEvidence: (input: Record<string, unknown>) => string;
    };

    expect(classifyChromeSmokeEvidence({
      appLaunchViaOpen: true,
      chromeLaunchViaOpen: true,
      runnerHasTmux: false,
      nativeHostBridgeRun: createPassingNativeHostBridgeRun(),
      extractedText: "",
      events: [
        {
          status: "needs_confirmation",
          message: "Verification failed (sensitive): Sensitive form input is not allowed for Chrome Computer Use."
        }
      ]
    })).toBe("sensitive-paused");
  });

});

function createPassingNativeHostBridgeRun() {
  return {
    result: "passed",
    command: ["/repo/dist/skfiy"],
    response: {
      type: "skfiy.native.response",
      requestId: "chrome-smoke-native-host",
      result: "accepted"
    },
    hostPolicyResponse: {
      type: "skfiy.native.response",
      requestId: "chrome-smoke-host-policy",
      result: "accepted",
      hostPolicy: {
        schemaVersion: 1,
        state: "default",
        policy: {
          defaultMode: "ask",
          allowedHosts: [],
          currentTurnGrants: [],
          currentTurnAllowedHosts: [],
          blockedHosts: []
        }
      }
    },
    diagnostics: {
      nativeHost: {
        name: "com.sskift.skfiy",
        heartbeatState: "recorded",
        policyState: "default",
        launchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/",
        messageType: "skfiy.page.observe",
        lastError: null
      },
      capabilities: {
        nativeMessaging: true,
        hostPolicySync: true,
        connectionHeartbeat: true
      },
      hostPolicy: {
        defaultMode: "ask",
        entryCount: 0
      }
    },
    heartbeat: {
      hostName: "com.sskift.skfiy",
      launchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/",
      messageType: "skfiy.page.observe",
      requestId: "chrome-smoke-native-host"
    },
    heartbeatPath: "/repo/.skfiy-smoke/chrome-native-home/Library/Application Support/skfiy/chrome-extension-connection.json"
  };
}

function createPassingReadinessDiagnostics() {
  return {
    schemaVersion: 1,
    state: "ready",
    generatedAt: "2026-06-20T00:02:00.000Z",
    nativeHost: {
      hostName: "com.sskift.skfiy",
      state: "installed",
      manifestPath: "/Users/tester/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json",
      cliShimPath: "/repo/dist/skfiy",
      allowedOrigins: ["chrome-extension://abcdefghijklmnopabcdefghijklmnop/"],
      reason: "Chrome Native Messaging host is installed."
    },
    extensionManifest: {
      state: "planned",
      manifestVersion: 3,
      hostName: "com.sskift.skfiy",
      nativeMessaging: true,
      optionalHostPermissions: ["http://*/*", "https://*/*"]
    },
    hostPolicy: {
      schemaVersion: 1,
      state: "configured",
      path: "/Users/tester/Library/Application Support/skfiy/chrome-host-policy.json",
      defaultMode: "ask",
      entryCount: 1
    },
    approvalPolicy: {
      state: "ready",
      defaultAction: "allow_current_turn_after_user_approval",
      failClosed: true
    },
    liveConnection: {
      state: "connected",
      liveConnection: "connected",
      path: "/Users/tester/Library/Application Support/skfiy/chrome-extension-connection.json"
    },
    setupGuide: {
      schemaVersion: 1,
      state: "ready",
      extensionIds: ["abcdefghijklmnopabcdefghijklmnop"],
      expectedAllowedOrigins: ["chrome-extension://abcdefghijklmnopabcdefghijklmnop/"],
      nativeHostManifestPath: "/Users/tester/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json",
      cliShimPath: "/repo/dist/skfiy",
      connectionHeartbeatPath: "/Users/tester/Library/Application Support/skfiy/chrome-extension-connection.json",
      hostPolicyPath: "/Users/tester/Library/Application Support/skfiy/chrome-host-policy.json",
      recommendedBrowsers: [
        "Google Chrome for Testing",
        "Chromium"
      ],
      installHostCommand: [
        "skfiy",
        "install-host"
      ],
      verifyStatusCommand: [
        "skfiy",
        "status"
      ],
      smokeCommand: [
        "skfiy",
        "chrome"
      ],
      nextActions: [
        {
          id: "verify-live-connection",
          state: "done",
          title: "Chrome extension has recently connected to the native host."
        }
      ]
    }
  };
}

function createPassingInstalledExtensionRun() {
  return {
    result: "passed",
    extensionId: "abcdefghijklmnopabcdefghijklmnop",
    launchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/",
    response: {
      type: "skfiy.native.response",
      requestId: "chrome-smoke-installed-extension",
      result: "accepted"
    },
    extensionStatus: {
      schemaVersion: 1,
      type: "skfiy.host_policy.response",
      requestId: "chrome-smoke-extension-status",
      syncStatus: {
        state: "synced",
        source: "native_host",
        hostPolicyState: "default",
        nativeBridgeState: "connected",
        nativeLaunchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/",
        nativeMessageType: "skfiy.host_policy.request",
        lastError: null
      },
      diagnostics: {
        extension: {
          id: "abcdefghijklmnopabcdefghijklmnop",
          version: "0.0.1"
        },
        capabilities: {
          nativeMessaging: true,
          scripting: true
        },
        nativeHost: {
          name: "com.sskift.skfiy",
          bridgeState: "connected",
          syncState: "synced",
          policyState: "default",
          launchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/",
          messageType: "skfiy.host_policy.request",
          lastError: null
        },
        hostPolicy: {
          defaultMode: "ask",
          entryCount: 0
        }
      }
    },
    pageControlHealth: createPassingPageControlHealth(),
    heartbeat: {
      hostName: "com.sskift.skfiy",
      launchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/"
    },
    heartbeatPath: "/tmp/skfiy-extension-home/Library/Application Support/skfiy/chrome-extension-connection.json"
  };
}

function createPassingInstalledExtensionActionRun(
  fixtureUrl: string,
  overrides: Record<string, unknown> = {}
) {
  const selectedTargetTab = {
    url: fixtureUrl
  };
  const verifiedAction = (action: string) => ({
    result: "verified",
    action
  });

  return {
    result: "passed",
    runnerHasTmux: false,
    extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
    fixtureUrl,
    selectedTargetTab,
    tabsRun: {
      result: "verified"
    },
    reloadRun: {
      result: "verified"
    },
    observeRun: {
      result: "verified"
    },
    screenshotRun: {
      result: "verified",
      pageScreenshot: {
        hasDataUrl: true
      }
    },
    fillRun: verifiedAction("fill"),
    clickRun: verifiedAction("click"),
    submitRun: verifiedAction("submit"),
    scrollRun: verifiedAction("scroll"),
    finalVisibleText: "clicked 1 submitted skfiy #2",
    ...overrides
  };
}

function createPassingPageControlHealth() {
  return {
    type: "skfiy.page_control.health_result",
    schemaVersion: 1,
    requestId: "chrome-smoke-page-control-health",
    protocol: {
      name: "skfiy.chrome.page-control",
      extensionId: "abcdefghijklmnopabcdefghijklmnop",
      nativeHostName: "com.sskift.skfiy",
      contentScriptFile: "content-script.js",
      messageTypes: {
        health: "skfiy.page_control.health",
        diagnostics: "skfiy.page.diagnostics",
        observe: "skfiy.page.observe",
        action: "skfiy.page.action",
        screenshot: "skfiy.page.screenshot"
      },
      permissionModel: {
        hostPermissions: "optional",
        optionalHostPermissions: ["http://*/*", "https://*/*"]
      }
    },
    pageControl: createPassingPageControlEvidence(),
    diagnostics: {
      extension: {
        id: "abcdefghijklmnopabcdefghijklmnop"
      },
      nativeHost: {
        name: "com.sskift.skfiy"
      }
    }
  };
}

function createPassingPageControlEvidence() {
  return {
    schemaVersion: 1,
    capability: "chrome-extension-page-control",
    state: "ready",
    capable: true,
    reason: "Current page is ready for Computer Use controls.",
    source: "extensionStatus.pageControl",
    capabilities: {
      domActions: true
    }
  };
}

function createBlockedPageControlEvidence() {
  return {
    schemaVersion: 1,
    capability: "chrome-extension-page-control",
    state: "unavailable",
    capable: false,
    reason: "Installed Chrome extension pageControl could not be probed because branded Chrome blocked automated unpacked extension loading.",
    source: "installed-extension-run",
    capabilities: {},
    blockers: [
      {
        code: "branded_chrome_load_extension_removed"
      }
    ]
  };
}

function createBlockedInstalledExtensionRun() {
  return {
    result: "blocked",
    blockedReason: "branded_chrome_load_extension_removed",
    chromeVersion: "Chrome/146.0.7680.80",
    extensionPath: "/repo/chrome-extension",
    recommendedBrowser: "Chrome for Testing or Chromium"
  };
}
