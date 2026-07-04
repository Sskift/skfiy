import http from "node:http";
import { execFile } from "node:child_process";
import type {
  DashboardDescriptor,
  DashboardDescriptorInput
} from "./dashboard-status.js";
import { createDashboardDescriptor } from "./dashboard-status.js";
import {
  createDashboardSnapshot,
  createDashboardWorkspaceSnapshot,
  type DashboardSnapshot,
  type DashboardWorkspaceIo,
  type DashboardSnapshotInput
} from "./dashboard-data.js";
import {
  createDashboardBuildIdentity
} from "./dashboard-runtime-identity.js";
import {
  readInitialAssistantAgentSettings,
  type AssistantAgentExecutableResolver,
  type AssistantAgentReadinessProbeRunner,
  type AssistantAgentSettings
} from "./assistant-agent.js";
import { createChromeExtensionWakeUrl } from "./chrome-extension-wake.js";
import {
  readRecord
} from "./record-utils.js";
import {
  isDashboardPageControlUnsupportedPage
} from "./dashboard-browser-context-status.js";
import {
  parseJsonObject,
  readRequestBody,
  textResponse
} from "./dashboard-server-utils.js";
import {
  createDashboardProviderSettingsResponse
} from "./dashboard-provider-settings.js";
import { createBuiltDashboardHttpResponse } from "./dashboard-static-assets.js";

export interface DashboardHttpRequest {
  method?: string;
  url: string | URL;
  body?: string;
}

export interface DashboardHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface DashboardHttpResponseOptions extends DashboardDescriptorInput {
  rootDir?: string;
  homeDir?: string;
  chromeAccessRecoveryOpener?: DashboardChromeAccessRecoveryOpener;
  assistantAgentSettings?: AssistantAgentSettings;
  assistantExecutableResolver?: AssistantAgentExecutableResolver;
  assistantReadinessProbeRunner?: AssistantAgentReadinessProbeRunner;
  workspaceIo?: DashboardWorkspaceIo;
  createDescriptor?: (input: DashboardDescriptorInput) => DashboardDescriptor;
  createSnapshot?: (input: DashboardSnapshotInput) => DashboardSnapshot;
}

export interface DashboardChromeAccessRecoveryOpenInput {
  url: string;
  chromeAppName: string;
}

export type DashboardChromeAccessRecoveryOpener = (
  input: DashboardChromeAccessRecoveryOpenInput
) => Promise<void>;

export interface DashboardServer {
  bind: {
    host: "127.0.0.1";
    port: number;
  };
  url: string;
  close: () => Promise<void>;
}

type DashboardApiHandler = (
  request: DashboardHttpRequest,
  options: DashboardHttpResponseOptions
) => Promise<DashboardHttpResponse>;

const DASHBOARD_API_HANDLERS: Record<string, DashboardApiHandler> = {
  "/api/chrome-control-action": createDashboardChromeAccessRecoveryResponse,
  "/api/provider-settings": createDashboardProviderSettingsResponse
};

export function createDashboardHttpResponse(
  request: DashboardHttpRequest,
  options: DashboardHttpResponseOptions = {}
): DashboardHttpResponse {
  const method = (request.method ?? "GET").toUpperCase();

  if (method !== "GET" && method !== "HEAD") {
    return textResponse(405, "Method Not Allowed\n", {
      allow: "GET, HEAD"
    });
  }

  const url = parseDashboardRequestUrl(request.url);
  const body = method === "HEAD" ? "" : undefined;

  if (url.pathname === "/descriptor.json") {
    const descriptor = createDescriptorFromOptions(options);

    return jsonResponse(descriptor, body);
  }

  if (url.pathname === "/snapshot.json") {
    const descriptor = createDescriptorFromOptions(options);
    const snapshot = createSnapshotFromOptions(options, descriptor);

    return jsonResponse(snapshot, body);
  }

  if (url.pathname === "/" || url.pathname === "/index.html") {
    return htmlResponse(renderDashboardHtml(), body);
  }

  return textResponse(404, "Not Found\n", {}, body);
}

export async function startDashboardServer(
  options: DashboardHttpResponseOptions = {}
): Promise<DashboardServer> {
  const requestedPort = options.port ?? 0;
  const serverOptions: DashboardHttpResponseOptions = {
    ...options,
    assistantAgentSettings: options.assistantAgentSettings
      ?? readInitialAssistantAgentSettings(process.env, { cwd: options.rootDir })
  };
  const server = http.createServer((request, response) => {
    void handleDashboardServerRequest({
      request,
      response,
      server,
      options: serverOptions
    }).catch((error) => {
      const dashboardResponse = jsonResponse({
        schemaVersion: 1,
        result: "error",
        error: error instanceof Error ? error.message : String(error)
      }, undefined, 500);

      response.writeHead(dashboardResponse.status, dashboardResponse.headers);
      response.end(dashboardResponse.body);
    });
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };

    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(requestedPort, "127.0.0.1");
  });

  const port = readServerPort(server);

  return {
    bind: {
      host: "127.0.0.1",
      port
    },
    url: `http://127.0.0.1:${port}/`,
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    })
  };
}

async function handleDashboardServerRequest({
  request,
  response,
  server,
  options
}: {
  request: http.IncomingMessage;
  response: http.ServerResponse;
  server: http.Server;
  options: DashboardHttpResponseOptions;
}): Promise<void> {
  const requestUrl = request.url ?? "/";
  const requestMethod = (request.method ?? "GET").toUpperCase();
  const url = parseDashboardRequestUrl(requestUrl);
  const liveOptions = createLiveDashboardOptions(options, server);

  const apiHandler = DASHBOARD_API_HANDLERS[url.pathname];
  if (apiHandler) {
    const dashboardResponse = await apiHandler(
      await createDashboardApiRequest(request, requestUrl, requestMethod),
      liveOptions
    );

    sendDashboardResponse(response, dashboardResponse);
    return;
  }

  const builtDashboardResponse = await createBuiltDashboardHttpResponse({
    method: requestMethod,
    url,
    rootDir: options.rootDir
  });
  if (builtDashboardResponse) {
    sendDashboardResponse(response, builtDashboardResponse);
    return;
  }

  const dashboardResponse = createDashboardHttpResponse({
    method: request.method,
    url: requestUrl
  }, liveOptions);

  sendDashboardResponse(response, dashboardResponse);
}

async function createDashboardApiRequest(
  request: http.IncomingMessage,
  requestUrl: string,
  requestMethod: string
): Promise<DashboardHttpRequest> {
  return {
    method: request.method,
    url: requestUrl,
    body: requestMethod === "POST" ? await readRequestBody(request) : ""
  };
}

function createLiveDashboardOptions(
  options: DashboardHttpResponseOptions,
  server: http.Server
): DashboardHttpResponseOptions {
  return {
    ...options,
    port: readServerPort(server)
  };
}

function sendDashboardResponse(
  response: http.ServerResponse,
  dashboardResponse: DashboardHttpResponse
): void {
  response.writeHead(dashboardResponse.status, dashboardResponse.headers);
  response.end(dashboardResponse.body);
}

function createDescriptorFromOptions(
  options: DashboardHttpResponseOptions
): DashboardDescriptor {
  const {
    createDescriptor = createDashboardDescriptor,
    createSnapshot: _createSnapshot,
    rootDir: _rootDir,
    homeDir: _homeDir,
    chromeAccessRecoveryOpener: _chromeAccessRecoveryOpener,
    assistantAgentSettings: _assistantAgentSettings,
    assistantExecutableResolver: _assistantExecutableResolver,
    assistantReadinessProbeRunner: _assistantReadinessProbeRunner,
    workspaceIo: _workspaceIo,
    ...descriptorInput
  } = options;

  return createDescriptor({
    ...descriptorInput,
    buildIdentity: createDashboardBuildIdentity({ rootDir: options.rootDir })
  });
}

async function createDashboardChromeAccessRecoveryResponse(
  request: DashboardHttpRequest,
  options: DashboardHttpResponseOptions = {}
): Promise<DashboardHttpResponse> {
  const method = (request.method ?? "GET").toUpperCase();

  if (method !== "POST") {
    return textResponse(405, "Method Not Allowed\n", {
      allow: "POST"
    });
  }

  const body = parseJsonObject(request.body ?? "");
  if (!body.ok) {
    return createDashboardChromeAccessRecoveryErrorResponse({
      code: "invalid-json",
      message: body.error
    });
  }

  const action = normalizeDashboardChromeAccessRecoveryAction(body.value.action);
  if (!action) {
    return createDashboardChromeAccessRecoveryErrorResponse({
      code: "unknown-action",
      message: "Dashboard Chrome recovery only supports open-popup."
    });
  }

  const extensionId = normalizeDashboardChromeExtensionId(body.value.extensionId);
  if (!extensionId) {
    return createDashboardChromeAccessRecoveryErrorResponse({
      code: "extension-id-required",
      message: "Chrome access recovery requires a valid extension id."
    });
  }

  const targetTabId = normalizeDashboardChromeTargetTabId(body.value.targetTabId);
  if (targetTabId === undefined) {
    return createDashboardChromeAccessRecoveryErrorResponse({
      code: "target-tab-id-required",
      message: "Chrome access recovery requires a numeric target tab id."
    });
  }

  const chromeAppName = normalizeDashboardChromeAppName(body.value.chromeAppName)
    ?? readDashboardChromeAppNameFromEnv(process.env);
  const descriptor = createDescriptorFromOptions(options);
  const snapshot = createSnapshotFromOptions(options, descriptor);
  const pageControl = readDashboardChromePageControl(snapshot);
  const eligibility = validateDashboardChromeAccessRecoveryEligibility({
    pageControl,
    targetTabId
  });
  if (!eligibility.ok) {
    return createDashboardChromeAccessRecoveryErrorResponse({
      code: eligibility.code,
      message: eligibility.message
    });
  }

  const wakeUrl = createChromeExtensionWakeUrl(extensionId, { targetTabId });
  const opener = options.chromeAccessRecoveryOpener ?? openDashboardChromeAccessRecoveryPopup;
  let result: "verified" | "failed" = "verified";
  let blockerReason: string | null = null;
  try {
    await opener({ url: wakeUrl, chromeAppName });
  } catch (error) {
    result = "failed";
    blockerReason = readErrorMessage(error);
  }

  return jsonResponse({
    result,
    action,
    chromeAppName,
    targetTabId,
    wakeUrl,
    blockerReason
  }, undefined, result === "failed" ? 502 : 200);
}

function createSnapshotFromOptions(
  options: DashboardHttpResponseOptions,
  descriptor: DashboardDescriptor
): DashboardSnapshot {
  const { createSnapshot, rootDir, workspaceIo } = options;
  let snapshot: DashboardSnapshot;

  if (createSnapshot) {
    snapshot = createSnapshot({ descriptor });
  } else if (rootDir) {
    snapshot = createDashboardWorkspaceSnapshot({
      rootDir,
      descriptor,
      io: workspaceIo
    });
  } else {
    snapshot = createDashboardSnapshot({ descriptor });
  }

  return snapshot;
}

function parseDashboardRequestUrl(url: string | URL): URL {
  if (url instanceof URL) {
    return url;
  }

  return new URL(url, "http://127.0.0.1");
}

function readServerPort(server: http.Server): number {
  const address = server.address();

  if (!address || typeof address === "string") {
    return 0;
  }

  return address.port;
}

function jsonResponse(
  value: unknown,
  bodyOverride?: string,
  status = 200
): DashboardHttpResponse {
  return {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    },
    body: bodyOverride ?? `${JSON.stringify(value)}\n`
  };
}

function htmlResponse(html: string, bodyOverride?: string): DashboardHttpResponse {
  return {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store"
    },
    body: bodyOverride ?? html
  };
}

function renderDashboardHtml(): string {
  return [
    "<!doctype html>",
    "<html lang=\"en\">",
    "<head>",
    "<meta charset=\"utf-8\" />",
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\" />",
    "<title>skfiy Dashboard</title>",
    "</head>",
    "<body>",
    "<main data-dashboard-root></main>",
    "</body>",
    "</html>"
  ].join("\n");
}

function normalizeDashboardChromeAccessRecoveryAction(value: unknown): "open-popup" | undefined {
  return value === "open-popup" ? value : undefined;
}

function normalizeDashboardChromeExtensionId(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return /^[a-z]{32}$/.test(trimmed) ? trimmed : undefined;
}

function normalizeDashboardChromeTargetTabId(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^[0-9]+$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
  }

  return undefined;
}

function normalizeOptionalNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeDashboardChromeAppName(value: unknown): string | undefined {
  const trimmed = normalizeOptionalNonEmptyString(value);
  if (!trimmed || trimmed.startsWith("-") || /[\0\r\n]/.test(trimmed)) {
    return undefined;
  }

  return trimmed;
}

function readDashboardChromeAppNameFromEnv(env: NodeJS.ProcessEnv): string {
  return normalizeDashboardChromeAppName(env.SKFIY_CHROME_APP_NAME) ?? "Google Chrome";
}

function readDashboardChromePageControl(snapshot: DashboardSnapshot): Record<string, unknown> {
  const runtime = readRecord(snapshot.runtimeHealth) ?? {};
  const extension = readRecord(runtime.extension) ?? {};

  return readRecord(extension.pageControl) ?? {};
}

function validateDashboardChromeAccessRecoveryEligibility({
  pageControl,
  targetTabId
}: {
  pageControl: Record<string, unknown>;
  targetTabId: number;
}): { ok: true } | { ok: false; code: string; message: string } {
  const activeTab = readRecord(pageControl.activeTab) ?? {};
  const activeTabId = normalizeDashboardChromeTargetTabId(activeTab.tabId);
  if (activeTabId !== undefined && activeTabId !== targetTabId) {
    return {
      ok: false,
      code: "target-tab-mismatch",
      message: "Chrome access recovery target does not match the current dashboard page."
    };
  }

  if (isDashboardPageControlUnsupportedPage(pageControl)) {
    return {
      ok: false,
      code: "unsupported-page",
      message: "Open an ordinary HTTP or HTTPS page before opening Chrome access recovery."
    };
  }

  return { ok: true };
}

function openDashboardChromeAccessRecoveryPopup({
  url,
  chromeAppName
}: DashboardChromeAccessRecoveryOpenInput): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("open", ["-a", chromeAppName, url], (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function createDashboardChromeAccessRecoveryErrorResponse({
  code,
  message
}: {
  code: string;
  message: string;
}): DashboardHttpResponse {
  return createDashboardErrorResponse("blocked", { code, message });
}

function createDashboardErrorResponse(
  result: "error" | "blocked",
  {
    code,
    message
  }: {
    code: string;
    message: string;
  },
  status = 400
): DashboardHttpResponse {
  return jsonResponse({
    result,
    error: {
      code,
      message
    }
  }, undefined, status);
}
