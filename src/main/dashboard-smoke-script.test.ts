import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

type MutableRecord = Record<string, any>;

type DashboardSmokePlanModule = {
  classifyDashboardSmokeEvidence: (input: Record<string, unknown>) => string;
  REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS: string[];
};

const modulePath = path.join(process.cwd(), "scripts/smoke-dashboard-plan.mjs");

describe("dashboard product smoke script", () => {
  it("classifies only the dashboard product gate contract", async () => {
    const {
      REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS,
      classifyDashboardSmokeEvidence
    } = await loadDashboardSmokePlan();
    const passedEvidence = createPassedEvidence(REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS);

    expect(REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS).toEqual([
      "Chat readiness",
      "Browser Context",
      "Waiting on you"
    ]);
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
        copy.reactContentEvidence.foundMarkers = ["Chat readiness"];
        copy.reactContentEvidence.missingMarkers = ["Browser Context"];
      })],
      ["legacy inline dashboard shell", mutate(passedEvidence, (copy) => {
        copy.shellResponse.body = "<!doctype html><html><body>legacy inline dashboard shell</body></html>";
        delete copy.reactContentEvidence;
      })],
      ["token leak", mutate(passedEvidence, (copy) => {
        copy.tokenLeakDetected = true;
      })]
    ] as const) {
      expect(classifyDashboardSmokeEvidence(evidence), name).toBe("failed");
    }
  });
});

async function loadDashboardSmokePlan(): Promise<DashboardSmokePlanModule> {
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
      dashboard: {
        state: "running",
        url,
        pid: 4242,
        uptimeSeconds: 17,
        buildIdentity,
        runtimeIdentity: { state: "matched" }
      }
    },
    alerts: []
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
