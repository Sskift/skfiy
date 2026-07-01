#!/usr/bin/env node
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { acquireSmokeLock } from "./smoke-lock.mjs";
import {
  compactRecord,
  launchDashboardCli,
  readJsonResponse,
  readPositiveInteger,
  readRequiredValue,
  terminateDashboardProcess
} from "./smoke-dashboard-runtime.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");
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

    const launched = await launchDashboardCli({
      cliPath: options.cliPath,
      rootDir: ROOT_DIR,
      timeoutMs: options.timeoutMs,
      extraEnv: {
        SKFIY_DASHBOARD_HOST: "127.0.0.1",
        SKFIY_DASHBOARD_OPEN: "0"
      }
    });
    dashboardProcess = launched.child;
    evidence.pid = dashboardProcess.pid;
    evidence.cliOutput = launched.cliOutput;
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

    process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
  }
}

function assertProviderReadinessSmokeReady(options) {
  if (!existsSync(options.cliPath)) {
    throw new Error(`Built skfiy CLI not found at ${options.cliPath}. Run npm run build first.`);
  }
}

function trimProviderReadinessSmokeEvidence(evidence) {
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

function readString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

await main();
