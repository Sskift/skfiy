#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { acquireSmokeLock } from "./smoke-lock.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");
const DEFAULT_TIMEOUT_MS = 8_000;
const DASHBOARD_ARGS = ["dashboard", "--no-open", "--port", "0", "--json"];
const REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS = [
  "Chat readiness",
  "Browser Context",
  "Waiting on you"
];

function createDefaultDashboardSmokeOptions(rootDir) {
  return {
    cliPath: path.join(rootDir, "dist", "skfiy"),
    timeoutMs: DEFAULT_TIMEOUT_MS,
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

Runs the built skfiy CLI through the quiet dashboard smoke lane:
dist/skfiy -> skfiy dashboard --no-open --port 0 --json -> loopback dashboard server.

Options:
  --cli <path>          Built CLI path. Default: ${defaults.cliPath}
  --timeout-ms <ms>     Wait time for CLI output and dashboard fetches. Default: ${defaults.timeoutMs}
  -h, --help            Show this help.
`;
}

function classifyDashboardSmokeState(state) {
  const cliOutput = state?.cliOutput;
  const descriptor = state?.descriptorResponse?.body;
  const snapshot = state?.snapshotResponse?.body;
  const shellBody = String(state?.shellResponse?.body ?? "");

  if (
    !state
    || state.tokenLeakDetected
  ) {
    return "failed";
  }

  if (
    cliOutput?.command !== "dashboard"
    || cliOutput?.result !== "running"
    || cliOutput?.shouldOpen !== false
    || cliOutput?.tokenPrinted !== false
    || !Number.isInteger(cliOutput?.serverPid)
    || cliOutput.serverPid <= 0
    || cliOutput?.auth?.mode !== "optional-token"
    || cliOutput.auth.tokenPrinted !== false
    || !isLoopbackBind(cliOutput?.bind)
    || !isMatchingDashboardUrl(cliOutput?.url, cliOutput?.bind)
  ) {
    return "failed";
  }

  if (
    state.descriptorResponse?.status !== 200
    || descriptor?.url !== cliOutput.url
    || descriptor?.auth?.mode !== "optional-token"
    || descriptor.auth.tokenPrinted !== false
    || !hasDashboardBuildIdentity(descriptor?.runtime?.buildIdentity)
    || !isLoopbackBind(descriptor?.bind)
    || descriptor.bind.port !== cliOutput.bind.port
  ) {
    return "failed";
  }

  if (
    state.snapshotResponse?.status !== 200
    || snapshot?.schemaVersion !== 1
    || snapshot?.runtimeHealth?.package?.name !== "skfiy"
    || snapshot?.runtimeHealth?.dashboard?.state !== "running"
    || snapshot?.runtimeHealth?.dashboard?.url !== cliOutput.url
    || snapshot?.runtimeHealth?.dashboard?.runtimeIdentity?.state !== "matched"
  ) {
    return "failed";
  }

  if (
    state.shellResponse?.status !== 200
    || state.reactContentReady !== true
    || !hasReactDashboardShell(shellBody)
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

function launchDashboardCli({
  cliPath,
  rootDir,
  timeoutMs,
  homeDir
}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cliPath, DASHBOARD_ARGS, {
      cwd: rootDir,
      env: {
        ...process.env,
        ...(homeDir ? { HOME: homeDir } : {})
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill("SIGTERM");
        reject(new Error(`Timed out waiting for dashboard CLI JSON after ${timeoutMs}ms.`));
      }
    }, timeoutMs);
    const settle = (callback) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        callback();
      }
    };

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;

      try {
        const cliOutput = JSON.parse(stdout);
        settle(() => resolve({
          child,
          cliOutput,
          stdout,
          stderr
        }));
      } catch {
        // Pretty-printed JSON can arrive over multiple chunks while the server keeps running.
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("error", (error) => {
      settle(() => reject(error));
    });
    child.once("exit", (code, signal) => {
      settle(() => reject(new Error(
        `Dashboard CLI exited before printing JSON: code=${code ?? "null"} signal=${signal ?? "null"} stderr=${stderr.trim()}`
      )));
    });
  });
}

async function readJsonResponse(url, timeoutMs) {
  const textResponse = await readTextResponse(url, timeoutMs);

  try {
    return {
      status: textResponse.status,
      body: JSON.parse(textResponse.body)
    };
  } catch (error) {
    return {
      ...textResponse,
      jsonParseError: error instanceof Error ? error.message : String(error)
    };
  }
}

async function readTextResponse(url, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { signal: controller.signal });
    return {
      status: response.status,
      body: await response.text()
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function terminateDashboardProcess(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  child.kill("SIGTERM");

  await Promise.race([
    waitForExit(child),
    sleep(1_000).then(async () => {
      child.kill("SIGKILL");
      await waitForExit(child);
    })
  ]);
}

function readRequiredValue(argv, index, name) {
  const value = argv[index + 1];

  if (!value || value.startsWith("--")) {
    throw new Error(`${name} requires a value.`);
  }

  return value;
}

function readPositiveInteger(value, name) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return parsed;
}

async function main() {
  const defaults = createDefaultDashboardSmokeOptions(ROOT_DIR);
  const options = parseDashboardSmokeArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createDashboardHelpText(defaults));
    return;
  }

  const output = {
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
      homeDir: isolatedHomeDir
    });
    dashboardProcess = launched.child;
    const cliOutput = launched.cliOutput;
    const descriptorResponse = await readJsonResponse(
      new URL("/descriptor.json", launched.cliOutput.url).toString(),
      options.timeoutMs
    );
    const snapshotResponse = await readJsonResponse(
      new URL("/snapshot.json", launched.cliOutput.url).toString(),
      options.timeoutMs
    );
    const shellResponse = await readTextResponse(launched.cliOutput.url, options.timeoutMs);
    const reactContentReady = await readReactDashboardContentReady({
      dashboardUrl: launched.cliOutput.url,
      shellBody: shellResponse?.body,
      timeoutMs: options.timeoutMs
    });
    const tokenLeakDetected = hasTokenLeak([
      launched.stdout,
      launched.stderr,
      JSON.stringify(descriptorResponse),
      JSON.stringify(snapshotResponse),
      shellResponse?.body ?? ""
    ]);
    output.result = classifyDashboardSmokeState({
      cliOutput,
      descriptorResponse,
      snapshotResponse,
      shellResponse,
      reactContentReady,
      tokenLeakDetected
    });

    if (output.result !== "passed") {
      process.exitCode = 2;
    }
  } catch (error) {
    output.result = "error";
    output.error = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  } finally {
    if (dashboardProcess) {
      await terminateDashboardProcess(dashboardProcess);
    }
    if (isolatedHomeDir) {
      const cleanupError = await removeIsolatedHomeWithRetry(isolatedHomeDir);
      if (cleanupError) {
        output.result = "error";
        output.error = cleanupError;
        process.exitCode = 1;
      }
    }
    await smokeLock?.release();

    process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
  }
}

async function readReactDashboardContentReady({
  dashboardUrl,
  shellBody,
  timeoutMs
}) {
  const assetPath = readReactDashboardAssetPath(shellBody);
  if (!assetPath) {
    return false;
  }

  const assetUrl = new URL(assetPath, dashboardUrl).toString();
  const response = await readTextResponse(assetUrl, timeoutMs);
  const body = response.body ?? "";

  return response.status === 200
    && REQUIRED_REACT_DASHBOARD_CONTENT_MARKERS.every((marker) => body.includes(marker));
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

function hasReactDashboardShell(shellBody) {
  return shellBody.includes("<!doctype html>")
    && shellBody.includes("<title>skfiy dashboard</title>")
    && shellBody.includes('id="dashboard-root"')
    && shellBody.includes('type="module"')
    && shellBody.includes("/assets/")
    && shellBody.includes(".js");
}

async function removeIsolatedHomeWithRetry(targetPath) {
  const attempts = 5;
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await rm(targetPath, { recursive: true, force: true });
      return undefined;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await sleep(100 * attempt);
      }
    }
  }

  return `Unable to remove isolated dashboard smoke home after ${attempts} attempts: ${
    lastError instanceof Error ? lastError.message : String(lastError)
  }`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForExit(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }

    child.once("exit", () => resolve());
  });
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exitCode = 1;
});
