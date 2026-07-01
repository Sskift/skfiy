#!/usr/bin/env node
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { acquireSmokeLock } from "./smoke-lock.mjs";
import {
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

function classifyProviderReadinessResult(result) {
  if (
    !result
    || result.cliOutput?.command !== "dashboard"
    || result.cliOutput?.result !== "running"
    || result.cliOutput?.shouldOpen !== false
    || result.cliOutput?.tokenPrinted !== false
    || typeof result.cliOutput?.url !== "string"
    || result.providerSettingsStatus !== 200
    || !hasRequiredProviderReadiness(result.providerSettingsBody)
  ) {
    return "failed";
  }

  return "collected";
}

function hasRequiredProviderReadiness(body) {
  const providers = Array.isArray(body?.providers?.assistant?.providers)
    ? body.providers.assistant.providers
    : [];

  return REQUIRED_PROVIDER_IDS.every((id) =>
    providers.some((provider) =>
      provider?.id === id
      && typeof provider?.readiness === "string"
      && provider.readiness.trim().length > 0
    )
  );
}

async function main() {
  const defaults = createDefaultProviderReadinessSmokeOptions(ROOT_DIR);
  const options = parseProviderReadinessSmokeArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createProviderReadinessHelpText(defaults));
    return;
  }

  const evidence = {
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
    const cliOutput = launched.cliOutput;
    const providerSettingsResponse = await readJsonResponse(
      new URL("/api/provider-settings", launched.cliOutput.url).toString(),
      options.timeoutMs
    );
    evidence.result = classifyProviderReadinessResult({
      cliOutput,
      providerSettingsStatus: providerSettingsResponse?.status,
      providerSettingsBody: providerSettingsResponse?.body
    });

    if (options.requireCollected && evidence.result !== "collected") {
      process.exitCode = 2;
    }
  } catch (error) {
    evidence.result = "error";
    evidence.error = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  } finally {
    if (dashboardProcess) {
      await terminateDashboardProcess(dashboardProcess);
    }
    await smokeLock?.release();

    process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
  }
}

function assertProviderReadinessSmokeReady(options) {
  if (!existsSync(options.cliPath)) {
    throw new Error(`Built skfiy CLI not found at ${options.cliPath}. Run npm run build first.`);
  }
}

await main();
