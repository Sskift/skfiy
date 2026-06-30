#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  classifyProviderReadinessEvidence,
  createDefaultProviderReadinessSmokeOptions,
  createProviderReadinessHelpText,
  createProviderReadinessSummary,
  createProviderSettingsResponseEvidence,
  parseProviderReadinessSmokeArgs,
  writeProviderReadinessSmokeEvidence
} from "./smoke-provider-readiness-plan.mjs";
import { acquireSmokeLock } from "./smoke-lock.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");
const DASHBOARD_ARGS = ["dashboard", "--no-open", "--port", "0", "--json"];

async function main() {
  const defaults = createDefaultProviderReadinessSmokeOptions(ROOT_DIR);
  const options = parseProviderReadinessSmokeArgs(process.argv.slice(2), defaults);

  if (options.help) {
    process.stdout.write(createProviderReadinessHelpText(defaults));
    return;
  }

  const evidence = {
    timestamp: new Date().toISOString(),
    cliPath: options.cliPath,
    command: [options.cliPath, ...DASHBOARD_ARGS],
    runnerHasTmux: Boolean(process.env.TMUX),
    artifactPath: options.outputPath,
    realHomeDir: os.homedir(),
    stealsFocus: false,
    requiresFocusSteal: false,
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
    evidence.providerSettingsResponse = createProviderSettingsResponseEvidence(providerSettingsResponse);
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
        await writeProviderReadinessSmokeEvidence(options.outputPath, evidence);
      } catch (error) {
        evidence.artifactError = error instanceof Error ? error.message : String(error);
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
