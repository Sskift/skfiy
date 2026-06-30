import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

type MutableRecord = Record<string, any>;

type DashboardSmokePlanModule = {
  classifyDashboardSmokeEvidence: (input: Record<string, unknown>) => string;
  createDashboardHelpText: (defaults: Record<string, unknown>) => string;
  createDefaultDashboardSmokeOptions: (rootDir: string) => Record<string, unknown>;
  parseDashboardSmokeArgs: (
    argv: string[],
    defaults: Record<string, unknown>
  ) => Record<string, unknown>;
  REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS: string[];
};

const modulePath = path.join(process.cwd(), "scripts/smoke-dashboard-plan.mjs");

describe("dashboard product smoke script", () => {
  it("is exposed as an npm script and launches the built CLI dashboard path", () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    ) as { scripts?: Record<string, string> };
    const sourcePath = path.join(process.cwd(), "scripts/smoke-dashboard-product.mjs");

    expect(existsSync(sourcePath)).toBe(true);
    expect(existsSync(modulePath)).toBe(true);
    expect(packageJson.scripts).toMatchObject({
      "smoke:dashboard": "node scripts/smoke-dashboard-product.mjs"
    });
  });

  it("parses dashboard smoke options for a repeatable loopback product run", async () => {
    const {
      createDashboardHelpText,
      createDefaultDashboardSmokeOptions,
      parseDashboardSmokeArgs
    } = await loadDashboardSmokePlan();
    const defaults = createDefaultDashboardSmokeOptions("/repo");

    expect(defaults).toMatchObject({
      cliPath: path.join("/repo", "dist", "skfiy"),
      timeoutMs: 8_000,
      requirePassed: false,
      help: false
    });
    expect(parseDashboardSmokeArgs([
      "--cli",
      "dist/skfiy",
      "--output",
      ".skfiy-smoke/dashboard.json",
      "--timeout-ms",
      "1200",
      "--require-passed"
    ], defaults)).toMatchObject({
      cliPath: path.resolve("dist/skfiy"),
      outputPath: path.resolve(".skfiy-smoke/dashboard.json"),
      timeoutMs: 1200,
      requirePassed: true
    });
    expect(createDashboardHelpText(defaults)).toContain("smoke:dashboard");
    expect(createDashboardHelpText(defaults)).toContain("--require-passed");
  });

  it("classifies only the dashboard product gate contract", async () => {
    const {
      REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS,
      classifyDashboardSmokeEvidence
    } = await loadDashboardSmokePlan();
    const passedEvidence = createPassedEvidence(REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS);

    expect(classifyDashboardSmokeEvidence(passedEvidence)).toBe("passed");

    for (const [name, evidence] of [
      ["non-built cli", mutate(passedEvidence, (copy) => {
        copy.cliPath = "/repo/scripts/skfiy-cli.mjs";
      })],
      ["opens browser", mutate(passedEvidence, (copy) => {
        copy.cliOutput.shouldOpen = true;
      })],
      ["stale dashboard build", mutate(passedEvidence, (copy) => {
        copy.descriptorResponse.body.runtime.buildIdentity.fingerprint = "old-dashboard-build";
        copy.snapshotResponse.body.runtimeHealth.dashboard.runtimeIdentity = {
          state: "mismatch",
          code: "stale-dashboard-build-mismatch"
        };
      })],
      ["missing react content marker", mutate(passedEvidence, (copy) => {
        copy.reactContentEvidence.foundMarkers = ["Assistant Provider"];
        copy.reactContentEvidence.missingMarkers = ["Browser Context"];
      })],
      ["token leak", mutate(passedEvidence, (copy) => {
        copy.tokenLeakDetected = true;
      })]
    ] as const) {
      expect(classifyDashboardSmokeEvidence(evidence), name).toBe("failed");
    }

    expect(classifyDashboardSmokeEvidence(mutate(passedEvidence, (copy) => {
      copy.snapshotResponse.body.operatorReadiness.state = "blocked";
      copy.snapshotResponse.body.operatorReadiness.extensionReadiness.state = "blocked";
    }))).toBe("blocked");

  });
});

async function loadDashboardSmokePlan(): Promise<DashboardSmokePlanModule> {
  expect(existsSync(modulePath)).toBe(true);
  return await import(pathToFileURL(modulePath).href) as DashboardSmokePlanModule;
}

function createPassedEvidence(requiredMarkers: string[]): MutableRecord {
  const bind = { host: "127.0.0.1", port: 51234 };
  const url = "http://127.0.0.1:51234/";
  const statePath = "/Users/tester/Library/Application Support/skfiy/dashboard-server.json";
  const buildIdentity = {
    schemaVersion: 1,
    rootDir: "/repo",
    packageVersion: "0.1.0",
    gitCommit: "abcdef1234567890",
    fingerprint: "dashboard-build-current"
  };
  const descriptor = {
    bind,
    url,
    auth: { mode: "optional-token", tokenPrinted: false },
    updates: { transport: "sse", scope: "local-http" },
    eventStore: { mode: "append-only", requiredForExecution: false },
    runtime: { buildIdentity }
  };

  return {
    cliPath: "/repo/dist/skfiy",
    runnerHasTmux: false,
    command: ["/repo/dist/skfiy", "dashboard", "--no-open", "--port", "0", "--json"],
    cliOutput: {
      command: "dashboard",
      result: "running",
      serverPid: 4242,
      statePath,
      shouldOpen: false,
      tokenPrinted: false,
      ...descriptor,
      descriptor
    },
    descriptorResponse: {
      status: 200,
      body: {
        bind,
        url,
        auth: { tokenPrinted: false },
        runtime: { buildIdentity }
      }
    },
    snapshotResponse: {
      status: 200,
      body: createSnapshot({ url, buildIdentity })
    },
    eventsResponse: {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store, no-transform"
      },
      body: `event: snapshot\ndata: ${JSON.stringify({
        schemaVersion: 1,
        generatedAt: "2026-06-20T00:00:00.000Z",
        currentTurn: { state: "observing" },
        replay: { state: "available" }
      })}\n\n`
    },
    shellResponse: {
      status: 200,
      body: '<!doctype html><html><head><title>skfiy dashboard</title><script type="module" src="/assets/dashboard-test.js"></script></head><body><div id="dashboard-root"></div></body></html>'
    },
    reactContentEvidence: {
      assetUrl: "http://127.0.0.1:51234/assets/dashboard-test.js",
      status: 200,
      requiredMarkers,
      foundMarkers: requiredMarkers,
      missingMarkers: []
    },
    tokenLeakDetected: false
  };
}

function createSnapshot({
  url,
  buildIdentity
}: {
  url: string;
  buildIdentity: MutableRecord;
}): MutableRecord {
  return {
    schemaVersion: 1,
    runtimeHealth: {
      package: { name: "skfiy", version: "0.1.0" },
      cli: { state: "installed", path: "/repo/dist/skfiy" },
      app: { state: "installed", signing: { state: "valid" } },
      nativeHost: {
        state: "installed",
        hostName: "com.sskift.skfiy",
        manifestPath: "/Users/tester/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json",
        cliShimPath: "/repo/dist/skfiy",
        allowedOrigins: ["chrome-extension://abcdefghijklmnopabcdefghijklmnop/"],
        reason: "Chrome Native Messaging host manifest is installed."
      },
      extension: {
        state: "connected",
        bridge: "native-messaging",
        liveConnection: "connected",
        nativeHostState: "installed",
        hostPolicy: createHostPolicy(),
        reason: "Chrome extension native messaging path is connected."
      },
      dashboard: {
        state: "running",
        url,
        pid: 4242,
        uptimeSeconds: 17,
        buildIdentity,
        runtimeIdentity: { state: "matched" }
      },
      runtimeSnapshot: {
        state: "available",
        path: "/Users/tester/Library/Application Support/skfiy/runtime-snapshot.json",
        observedAt: "2026-06-20T00:00:00.000Z"
      },
      desktopSession: { state: "controllable" }
    },
    permissions: {
      screenRecording: "granted",
      accessibility: "granted",
      finderAutomation: "unknown"
    },
    currentTurn: {
      state: "approval_required",
      source: "runtime-snapshot",
      command: "dashboard smoke runtime snapshot fixture",
      targetApp: "Ghostty",
      targetBundleId: "com.mitchellh.ghostty",
      risk: "low",
      plannerProvider: "Dashboard Smoke Fixture",
      approvalRequired: true,
      latestMessage: "Dashboard smoke runtime snapshot fixture is visible."
    },
    replay: {
      state: "available",
      source: "runtime-snapshot",
      outcome: "running",
      screenshotCount: 1,
      actionCount: 3,
      verificationCount: 1,
      timelineCount: 2,
      latestMessage: "Dashboard smoke runtime snapshot fixture is visible."
    },
    longHorizon: {
      state: "observing",
      session: "money-run",
      source: "tmux-read-only-probe",
      mutatesSession: false,
      summary: {
        windowCount: 2,
        paneCount: 3,
        activePaneIds: ["%1"],
        deadPaneIds: []
      },
      signals: [],
      recommendation: {
        action: "continue_observing",
        reason: "money-run has no obvious block markers.",
        mutatesSession: false
      },
      probeCommands: ["tmux has-session -t money-run"]
    },
    operatorReadiness: {
      state: "ready",
      commandSurface: { state: "ready", path: "/repo/dist/skfiy" },
      extensionReadiness: { state: "ready", nativeHostState: "installed" },
      packagedBinary: {
        state: "ready",
        checks: { app: true, helper: true, cli: true, signing: true },
        signingState: "valid"
      }
    },
    alerts: []
  };
}

function createHostPolicy(grants: MutableRecord[] = []): MutableRecord {
  return {
    schemaVersion: 1,
    state: grants.length > 0 ? "configured" : "default",
    path: "/Users/tester/Library/Application Support/skfiy/chrome-host-policy.json",
    policy: {
      defaultMode: "ask",
      allowedHosts: [],
      currentTurnGrants: grants,
      currentTurnAllowedHosts: [],
      blockedHosts: []
    }
  };
}

function mutate(
  evidence: MutableRecord,
  update: (copy: MutableRecord) => void
): MutableRecord {
  const copy = structuredClone(evidence);
  update(copy);
  return copy;
}
