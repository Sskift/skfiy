#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeSmokeOutput } from "./smoke-field-blocker.mjs";
import { acquireSmokeLock } from "./smoke-lock.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");
const DASHBOARD_ARGS = ["dashboard", "--no-open", "--port", "0", "--json"];
const DEFAULT_TIMEOUT_MS = 20_000;
const REQUIRED_PROVIDER_IDS = ["codex", "claude-code", "hermes"];
const TYPED_BLOCKER_READINESS = new Set([
  "auth-or-permission-blocked",
  "unconfigured",
  "unavailable",
  "version-check-failed"
]);

function createDefaultProviderReadinessSmokeOptions(rootDir) {
  return {
    cliPath: path.join(rootDir, "dist", "skfiy"),
    timeoutMs: DEFAULT_TIMEOUT_MS,
    outputPath: undefined,
    requireCollected: false,
    help: false
  };
}

function parseProviderReadinessSmokeArgs(argv, defaults) {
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
      case "--output":
        options.outputPath = path.resolve(readRequiredValue(argv, index, arg));
        index += 1;
        break;
      case "--require-collected":
        options.requireCollected = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown provider readiness smoke option: ${arg}`);
    }
  }

  return options;
}

function createProviderReadinessHelpText(defaults) {
  return [
    "Usage: npm run smoke:provider-readiness -- [options]",
    "",
    "Options:",
    `  --cli <path>          Built skfiy CLI path (default: ${defaults.cliPath})`,
    `  --timeout-ms <ms>     Timeout for dashboard launch and API calls (default: ${defaults.timeoutMs})`,
    "  --output <path>       Write provider readiness smoke output JSON",
    "  --require-collected   Exit 2 unless provider readiness was collected",
    "  -h, --help            Show this help",
    ""
  ].join("\n");
}

function classifyProviderReadinessEvidence(evidence) {
  if (
    !evidence
    || evidence.cliOutput?.command !== "dashboard"
    || evidence.cliOutput?.result !== "running"
    || evidence.cliOutput?.shouldOpen !== false
    || evidence.cliOutput?.tokenPrinted !== false
    || typeof evidence.cliOutput?.url !== "string"
    || evidence.providerSettingsResponse?.status !== 200
    || evidence.providerReadiness?.result !== "collected"
  ) {
    return "failed";
  }

  const providerIds = new Set(
    Array.isArray(evidence.providerReadiness?.providers)
      ? evidence.providerReadiness.providers.map((provider) => provider?.id)
      : []
  );

  return REQUIRED_PROVIDER_IDS.every((id) => providerIds.has(id))
    ? "collected"
    : "failed";
}

function createProviderReadinessSummary(body) {
  const providers = Array.isArray(body?.providers?.assistant?.providers)
    ? body.providers.assistant.providers
    : [];
  const normalizedProviders = providers
    .map(normalizeProviderReadiness)
    .filter(Boolean);
  const missingProviderIds = REQUIRED_PROVIDER_IDS.filter(
    (id) => !normalizedProviders.some((provider) => provider.id === id)
  );
  const typedBlockers = normalizedProviders.filter((provider) => provider.typedBlocker);

  return {
    result: missingProviderIds.length === 0 ? "collected" : "missing-provider",
    providerCount: normalizedProviders.length,
    requiredProviderIds: REQUIRED_PROVIDER_IDS,
    missingProviderIds,
    chatReadyCount: normalizedProviders.filter((provider) => provider.chatReady).length,
    typedBlockerCount: typedBlockers.length,
    typedBlockers: typedBlockers.map((provider) => ({
      id: provider.id,
      readiness: provider.readiness,
      typedBlocker: provider.typedBlocker,
      lastError: provider.lastError
    })),
    providers: normalizedProviders
  };
}

function normalizeProviderReadiness(provider) {
  const id = readString(provider?.id);
  const readiness = readString(provider?.readiness) ?? "unknown";

  if (!id) {
    return undefined;
  }

  const version = readString(provider?.version);
  const resolvedBinaryPath = readString(provider?.resolvedBinaryPath);
  const binaryPath = readString(provider?.binaryPath);
  const typedBlocker = TYPED_BLOCKER_READINESS.has(readiness)
    ? readiness
    : undefined;

  return compactRecord({
    id,
    label: readString(provider?.label) ?? id,
    configured: provider?.configured === true,
    binaryPath,
    resolvedBinaryPath,
    binaryVerified: Boolean(binaryPath || resolvedBinaryPath),
    version,
    versionVerified: Boolean(version) && readiness !== "version-check-failed",
    readiness,
    readinessDetail: readString(provider?.readinessDetail),
    lastError: sanitizeProviderLastError(provider?.lastError),
    chatReady: readiness === "chat-ready",
    typedBlocker
  });
}

function sanitizeProviderLastError(value) {
  const text = readString(value);
  if (!text) {
    return undefined;
  }

  const markerIndexes = [
    "You are skfiy",
    "Reply exactly with skfiy-ready"
  ].map((marker) => text.indexOf(marker)).filter((index) => index >= 0);
  if (markerIndexes.length > 0) {
    const promptIndex = Math.min(...markerIndexes);
    const prefix = text.slice(0, promptIndex).trimEnd();
    return `${prefix} [dry-run prompt omitted]`.trim();
  }

  return text.length > 500
    ? `${text.slice(0, 497)}...`
    : text;
}

async function main() {
  const defaults = createDefaultProviderReadinessSmokeOptions(ROOT_DIR);
  const options = parseProviderReadinessSmokeArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createProviderReadinessHelpText(defaults));
    return;
  }

  const evidence = {
    timestamp: new Date().toISOString(),
    cliStdout: "",
    cliStderr: "",
    result: "not-run"
  };
  let smokeLock;
  let dashboardProcess;

  try {
    assertProviderReadinessSmokeReady(options);
    smokeLock = await acquireSmokeLock({
      rootDir: ROOT_DIR,
      scriptName: "smoke:provider-readiness"
    });

    const launched = await launchDashboardCli(options);
    dashboardProcess = launched.child;
    evidence.pid = dashboardProcess.pid;
    evidence.cliOutput = launched.cliOutput;
    evidence.cliStdout = launched.stdout;
    evidence.cliStderr = launched.stderr;
    const providerSettingsResponse = await readJsonResponse(
      new URL("/api/provider-settings", launched.cliOutput.url).toString(),
      options.timeoutMs
    );
    evidence.providerSettingsResponse = summarizeProviderSettingsResponse(providerSettingsResponse);
    evidence.providerReadiness = createProviderReadinessSummary(providerSettingsResponse?.body);
    evidence.result = classifyProviderReadinessEvidence(evidence);

    if (options.requireCollected && evidence.result !== "collected") {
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
    await smokeLock?.release();
    trimProviderReadinessSmokeEvidence(evidence);

    if (options.outputPath) {
      try {
        await writeSmokeOutput(options.outputPath, evidence);
      } catch (error) {
        evidence.outputError = error instanceof Error ? error.message : String(error);
        process.exitCode = process.exitCode ?? 1;
      }
    }

    process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
  }
}

function assertProviderReadinessSmokeReady(options) {
  if (!existsSync(options.cliPath)) {
    throw new Error(`Built skfiy CLI not found at ${options.cliPath}. Run npm run build first.`);
  }
}

function launchDashboardCli(options) {
  return new Promise((resolve, reject) => {
    const child = spawn(options.cliPath, DASHBOARD_ARGS, {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        SKFIY_DASHBOARD_HOST: "127.0.0.1",
        SKFIY_DASHBOARD_OPEN: "0"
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
        reject(new Error(`Timed out waiting for dashboard CLI JSON after ${options.timeoutMs}ms.`));
      }
    }, options.timeoutMs);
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
        // Pretty-printed JSON can arrive in multiple chunks while the dashboard stays running.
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
  let body;

  try {
    body = JSON.parse(textResponse.body);
  } catch (error) {
    return {
      ...textResponse,
      jsonParseError: error instanceof Error ? error.message : String(error)
    };
  }

  return {
    status: textResponse.status,
    headers: textResponse.headers,
    body
  };
}

async function readTextResponse(url, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal
    });
    const body = await response.text();
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      body
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function terminateDashboardProcess(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return {
      signal: "none",
      exited: true,
      code: child.exitCode,
      signalCode: child.signalCode
    };
  }

  child.kill("SIGTERM");

  return Promise.race([
    waitForExit(child).then(({ code, signal }) => ({
      signal: "SIGTERM",
      exited: true,
      code,
      signalCode: signal
    })),
    sleep(1_000).then(async () => {
      child.kill("SIGKILL");
      const { code, signal } = await waitForExit(child);

      return {
        signal: "SIGKILL",
        exited: true,
        code,
        signalCode: signal
      };
    })
  ]);
}

function trimProviderReadinessSmokeEvidence(evidence) {
  delete evidence.cliStdout;
  delete evidence.cliStderr;
  evidence.cliOutput = summarizeDashboardCliOutput(evidence.cliOutput);
  evidence.providerSettingsResponse = summarizeProviderSettingsResponse(evidence.providerSettingsResponse);
}

function summarizeDashboardCliOutput(cliOutput) {
  if (!cliOutput || typeof cliOutput !== "object") {
    return cliOutput;
  }

  return compactRecord({
    command: cliOutput.command,
    result: cliOutput.result,
    url: cliOutput.url,
    shouldOpen: cliOutput.shouldOpen,
    tokenPrinted: cliOutput.tokenPrinted,
    serverPid: cliOutput.serverPid
  });
}

function summarizeProviderSettingsResponse(response) {
  return compactRecord({
    status: response?.status,
    jsonParseError: response?.jsonParseError
  });
}

function readRequiredValue(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`Missing value for ${flag}`);
  }
  return value;
}

function readPositiveInteger(value, flag) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive integer.`);
  }
  return parsed;
}

function readString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function compactRecord(record) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined)
  );
}

function waitForExit(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve({ code: child.exitCode, signal: child.signalCode });
      return;
    }

    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

await main();
