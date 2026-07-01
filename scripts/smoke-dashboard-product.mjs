#!/usr/bin/env node
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { acquireSmokeLock } from "./smoke-lock.mjs";
import {
  compactRecord,
  launchDashboardCli,
  readJsonResponse,
  readPositiveInteger,
  readTextResponse,
  readRequiredValue,
  sleep,
  terminateDashboardProcess
} from "./smoke-dashboard-runtime.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");
const DEFAULT_TIMEOUT_MS = 8_000;
const REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS = [
  "Chat readiness",
  "Browser Context",
  "Waiting on you"
];

function createDefaultDashboardSmokeOptions(rootDir) {
  return {
    cliPath: path.join(rootDir, "dist", "skfiy"),
    timeoutMs: DEFAULT_TIMEOUT_MS,
    requirePassed: false,
    help: false
  };
}

function parseDashboardSmokeArgs(argv, defaults) {
  const options = { ...defaults };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    switch (arg) {
      case "--cli":
        options.cliPath = path.resolve(readRequiredValue(argv, index, arg));
        index += 1;
        break;
      case "--timeout-ms":
        options.timeoutMs = readPositiveInteger(readRequiredValue(argv, index, arg), arg);
        index += 1;
        break;
      case "--require-passed":
        options.requirePassed = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown dashboard smoke option: ${arg}`);
    }
  }

  return options;
}

function createDashboardHelpText(defaults) {
  return `Usage: npm run smoke:dashboard -- [options]

Runs the built skfiy CLI through the dashboard smoke lane:
dist/skfiy -> skfiy dashboard --no-open --port 0 --json -> loopback dashboard server.

Options:
  --cli <path>          Built CLI path. Default: ${defaults.cliPath}
  --timeout-ms <ms>     Wait time for CLI output and dashboard fetches. Default: ${defaults.timeoutMs}
  --require-passed      Exit 2 unless the dashboard smoke result is passed.
  -h, --help            Show this help.
`;
}

function classifyDashboardSmokeEvidence(evidence) {
  const cliOutput = evidence?.cliOutput;
  const descriptor = evidence?.descriptorResponse?.body;
  const snapshot = evidence?.snapshotResponse?.body;
  const shellBody = String(evidence?.shellResponse?.body ?? "");
  const outputBind = cliOutput?.bind;
  const descriptorBind = descriptor?.bind;

  if (
    !evidence
    || evidence.tokenLeakDetected
  ) {
    return "failed";
  }

  if (
    cliOutput?.command !== "dashboard"
    || cliOutput?.result !== "running"
    || cliOutput?.shouldOpen !== false
    || cliOutput?.tokenPrinted !== false
    || !hasDashboardLauncherContract(cliOutput)
    || !hasDashboardServerStatePath(cliOutput?.statePath)
    || !isLoopbackBind(outputBind)
    || !isMatchingDashboardUrl(cliOutput?.url, outputBind)
  ) {
    return "failed";
  }

  if (
    evidence.descriptorResponse?.status !== 200
    || descriptor?.auth?.tokenPrinted !== false
    || !hasDashboardBuildIdentity(descriptor?.runtime?.buildIdentity)
    || !isLoopbackBind(descriptorBind)
    || !sameBind(outputBind, descriptorBind)
    || descriptor?.url !== cliOutput.url
  ) {
    return "failed";
  }

  if (
    evidence.snapshotResponse?.status !== 200
    || snapshot?.schemaVersion !== 1
    || snapshot?.runtimeHealth?.package?.name !== "skfiy"
    || typeof snapshot?.runtimeHealth?.package?.version !== "string"
    || snapshot?.runtimeHealth?.app?.state !== "installed"
    || snapshot?.runtimeHealth?.app?.signing?.state !== "valid"
    || snapshot?.runtimeHealth?.cli?.state !== "installed"
    || snapshot?.runtimeHealth?.dashboard?.state !== "running"
    || snapshot?.runtimeHealth?.dashboard?.url !== cliOutput.url
    || !hasDashboardBuildIdentity(snapshot?.runtimeHealth?.dashboard?.buildIdentity)
    || snapshot?.runtimeHealth?.dashboard?.runtimeIdentity?.state !== "matched"
    || snapshot.runtimeHealth.dashboard.buildIdentity.fingerprint !== descriptor.runtime.buildIdentity.fingerprint
    || !Number.isInteger(snapshot?.runtimeHealth?.dashboard?.pid)
    || snapshot.runtimeHealth.dashboard.pid <= 0
    || !Number.isFinite(snapshot?.runtimeHealth?.dashboard?.uptimeSeconds)
    || snapshot.runtimeHealth.dashboard.uptimeSeconds < 0
    || !Array.isArray(snapshot?.alerts)
  ) {
    return "failed";
  }

  if (
    evidence.shellResponse?.status !== 200
    || !hasDashboardShellEvidence(shellBody, evidence.reactContentEvidence)
  ) {
    return "failed";
  }

  return "passed";
}

function hasDashboardBuildIdentity(value) {
  return value?.schemaVersion === 1
    && typeof value?.fingerprint === "string"
    && value.fingerprint.length > 0
    && value.fingerprint !== "unknown";
}

function hasDashboardLauncherContract(cliOutput) {
  const descriptor = cliOutput?.descriptor;

  return Number.isInteger(cliOutput?.serverPid)
    && cliOutput.serverPid > 0
    && cliOutput?.auth?.mode === "optional-token"
    && cliOutput.auth.tokenPrinted === false
    && descriptor?.auth?.mode === "optional-token"
    && descriptor.auth.tokenPrinted === false
    && isLoopbackBind(descriptor?.bind)
    && sameBind(cliOutput.bind, descriptor.bind)
    && descriptor.url === cliOutput.url
    && isMatchingDashboardUrl(descriptor.url, descriptor.bind);
}

function hasDashboardServerStatePath(statePath) {
  return typeof statePath === "string"
    && statePath.includes("Application Support/skfiy/dashboard-server.json");
}

async function main() {
  const defaults = createDefaultDashboardSmokeOptions(ROOT_DIR);
  const options = parseDashboardSmokeArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createDashboardHelpText(defaults));
    return;
  }

  const evidence = {
    timestamp: new Date().toISOString(),
    tokenLeakDetected: false,
    result: "not-run"
  };
  let smokeLock;
  let dashboardProcess;
  let isolatedHomeDir;

  try {
    assertDashboardSmokeReady(options);
    smokeLock = await acquireSmokeLock({
      rootDir: ROOT_DIR,
      scriptName: "smoke:dashboard"
    });
    isolatedHomeDir = await mkdtemp(path.join(tmpdir(), "skfiy-dashboard-smoke-home-"));

    const launched = await launchDashboardCli({
      cliPath: options.cliPath,
      rootDir: ROOT_DIR,
      timeoutMs: options.timeoutMs,
      homeDir: isolatedHomeDir,
      includeOutput: true
    });
    dashboardProcess = launched.child;
    evidence.pid = dashboardProcess.pid;
    evidence.cliOutput = launched.cliOutput;
    evidence.descriptorResponse = await readJsonResponse(
      new URL("/descriptor.json", launched.cliOutput.url).toString(),
      options.timeoutMs
    );
    evidence.snapshotResponse = await readJsonResponse(
      new URL("/snapshot.json", launched.cliOutput.url).toString(),
      options.timeoutMs
    );
    evidence.shellResponse = await readTextResponse(launched.cliOutput.url, options.timeoutMs);
    evidence.reactContentEvidence = await collectReactDashboardContentEvidence({
      dashboardUrl: launched.cliOutput.url,
      shellBody: evidence.shellResponse?.body,
      timeoutMs: options.timeoutMs
    });
    evidence.tokenLeakDetected = hasTokenLeak([
      launched.stdout,
      launched.stderr,
      JSON.stringify(evidence.descriptorResponse),
      JSON.stringify(evidence.snapshotResponse),
      JSON.stringify(evidence.reactContentEvidence),
      evidence.shellResponse?.body ?? ""
    ]);
    evidence.result = classifyDashboardSmokeEvidence(evidence);

    if (options.requirePassed && evidence.result !== "passed") {
      process.exitCode = 2;
    }
  } catch (error) {
    evidence.result = "error";
    evidence.error = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  } finally {
    if (dashboardProcess) {
      evidence.cleanup = await terminateDashboardProcess(dashboardProcess);
    }
    if (isolatedHomeDir) {
      evidence.isolatedHomeCleanup = await removeIsolatedHomeWithRetry(isolatedHomeDir);
      if (evidence.isolatedHomeCleanup.result !== "passed") {
        evidence.isolatedHomeCleanupError = evidence.isolatedHomeCleanup.error;
        process.exitCode = process.exitCode ?? 1;
      }
    }
    await smokeLock?.release();
    trimDashboardSmokeEvidence(evidence);

    process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
  }
}

async function collectReactDashboardContentEvidence({
  dashboardUrl,
  shellBody,
  timeoutMs
}) {
  const assetPath = readReactDashboardAssetPath(shellBody);
  if (!assetPath) {
    return {
      status: "skipped",
      foundMarkers: [],
      reason: "Dashboard shell did not reference a React module asset."
    };
  }

  const assetUrl = new URL(assetPath, dashboardUrl).toString();
  const response = await readTextResponse(assetUrl, timeoutMs);
  const body = response.body ?? "";
  const foundMarkers = REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS.filter((marker) =>
    body.includes(marker)
  );

  return {
    status: response.status,
    foundMarkers
  };
}

function readReactDashboardAssetPath(shellBody) {
  if (typeof shellBody !== "string" || !shellBody.includes('id="dashboard-root"')) {
    return undefined;
  }

  return shellBody.match(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+\.js)["']/i)?.[1]
    ?? shellBody.match(/<script[^>]+src=["']([^"']+\.js)["'][^>]+type=["']module["']/i)?.[1];
}

function assertDashboardSmokeReady(options) {
  if (!existsSync(options.cliPath)) {
    throw new Error(`Built CLI is missing at ${options.cliPath}. Run npm run build first.`);
  }

  if (typeof fetch !== "function") {
    throw new Error("This smoke script requires a Node runtime with global fetch support.");
  }
}

function hasTokenLeak(parts) {
  return parts
    .filter((part) => typeof part === "string")
    .some((part) =>
      /token=/i.test(part)
      || /"tokenPrinted"\s*:\s*true/i.test(part)
      || /"token"\s*:\s*"[^"]+"/i.test(part)
    );
}

function trimDashboardSmokeEvidence(evidence) {
  evidence.cliOutput = summarizeDashboardCliOutput(evidence.cliOutput);
  evidence.descriptorResponse = summarizeDescriptorResponse(evidence.descriptorResponse);
  evidence.snapshotResponse = summarizeSnapshotResponse(evidence.snapshotResponse);
  evidence.shellResponse = summarizeShellResponse(evidence.shellResponse);
}

function summarizeDashboardCliOutput(cliOutput) {
  if (!cliOutput || typeof cliOutput !== "object") {
    return cliOutput;
  }

  return compactRecord({
    command: cliOutput.command,
    result: cliOutput.result,
    url: cliOutput.url,
    bind: cliOutput.bind,
    shouldOpen: cliOutput.shouldOpen,
    tokenPrinted: cliOutput.tokenPrinted,
    serverPid: cliOutput.serverPid,
    statePath: cliOutput.statePath,
    descriptor: cliOutput.descriptor ? {
      bind: cliOutput.descriptor.bind,
      url: cliOutput.descriptor.url,
      auth: cliOutput.descriptor.auth,
      runtime: cliOutput.descriptor.runtime
    } : undefined
  });
}

function summarizeDescriptorResponse(response) {
  const body = response?.body;

  return compactRecord({
    status: response?.status,
    jsonParseError: response?.jsonParseError,
    body: body ? {
      bind: body.bind,
      url: body.url,
      auth: body.auth,
      runtime: body.runtime
    } : undefined
  });
}

function summarizeSnapshotResponse(response) {
  const snapshot = response?.body;
  const dashboard = snapshot?.runtimeHealth?.dashboard;

  return compactRecord({
    status: response?.status,
    jsonParseError: response?.jsonParseError,
    body: snapshot ? {
      schemaVersion: snapshot.schemaVersion,
      generatedAt: snapshot.generatedAt,
      runtimeHealth: {
        package: snapshot.runtimeHealth?.package,
        app: {
          state: snapshot.runtimeHealth?.app?.state,
          signing: {
            state: snapshot.runtimeHealth?.app?.signing?.state
          }
        },
        cli: {
          state: snapshot.runtimeHealth?.cli?.state
        },
        dashboard: dashboard ? {
          state: dashboard.state,
          url: dashboard.url,
          pid: dashboard.pid,
          uptimeSeconds: dashboard.uptimeSeconds,
          buildIdentity: dashboard.buildIdentity,
          runtimeIdentity: dashboard.runtimeIdentity
        } : undefined
      },
      alertCount: Array.isArray(snapshot.alerts) ? snapshot.alerts.length : undefined
    } : undefined
  });
}

function summarizeShellResponse(response) {
  return compactRecord({
    status: response?.status,
    bodyBytes: typeof response?.body === "string" ? Buffer.byteLength(response.body) : undefined
  });
}

function isLoopbackBind(bind) {
  return bind?.host === "127.0.0.1"
    && Number.isInteger(bind.port)
    && bind.port > 0
    && bind.port <= 65535;
}

function isMatchingDashboardUrl(url, bind) {
  return typeof url === "string"
    && isLoopbackBind(bind)
    && url === `http://127.0.0.1:${bind.port}/`;
}

function sameBind(left, right) {
  return left?.host === right?.host && left?.port === right?.port;
}

function hasDashboardShellEvidence(shellBody, reactContentEvidence) {
  return hasReactDashboardShellEvidence(shellBody)
    && hasReactDashboardContentEvidence(reactContentEvidence);
}

function hasReactDashboardShellEvidence(shellBody) {
  return shellBody.includes("<!doctype html>")
    && shellBody.includes("<title>skfiy dashboard</title>")
    && shellBody.includes('id="dashboard-root"')
    && shellBody.includes('type="module"')
    && shellBody.includes("/assets/")
    && shellBody.includes(".js");
}

function hasReactDashboardContentEvidence(reactContentEvidence) {
  return reactContentEvidence?.status === 200
    && Array.isArray(reactContentEvidence?.foundMarkers)
    && REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS.every((marker) =>
      reactContentEvidence.foundMarkers.includes(marker)
    );
}

async function removeIsolatedHomeWithRetry(targetPath) {
  const attempts = 5;
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await rm(targetPath, { recursive: true, force: true });
      return {
        result: "passed",
        path: targetPath,
        attempts: attempt
      };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await sleep(100 * attempt);
      }
    }
  }

  return {
    result: "failed",
    path: targetPath,
    attempts,
    error: lastError instanceof Error ? lastError.message : String(lastError)
  };
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exitCode = 1;
});
