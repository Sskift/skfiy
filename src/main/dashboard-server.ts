import http from "node:http";
import { execFile } from "node:child_process";
import {
  existsSync as fsExistsSync,
  mkdirSync as fsMkdirSync,
  readFileSync as fsReadFileSync,
  renameSync as fsRenameSync,
  writeFileSync as fsWriteFileSync
} from "node:fs";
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
  applyChromeHostPolicyAction,
  createDefaultChromeHostPolicy,
  decideChromeHostPolicy,
  readChromeHostPolicyState,
  resetChromeHostPolicyState,
  writeChromeHostPolicyState,
  type ChromeHostPolicyAction,
  type ChromeHostPolicyResetIo
} from "./chrome-host-policy.js";
import { DASHBOARD_RUNTIME_SNAPSHOT_STALE_SECONDS } from "../shared/dashboard-runtime.js";
import {
  createDashboardBuildIdentity
} from "./dashboard-runtime-identity.js";
import {
  readInitialAssistantAgentSettings,
  type AssistantAgentExecutableResolver,
  type AssistantAgentReadinessProbeRunner,
  type AssistantAgentSettings
} from "./assistant-agent.js";
import {
  createPersonalMemoryStore,
  createSkfiyApplicationSupportPath,
  type PersonalMemoryIo,
  type PersonalMemoryTarget
} from "./personal-memory.js";
import {
  createPendingPersonalMemoryStore
} from "./personal-memory-pending.js";
import {
  createPersonalSkillSettingsStore,
  isPersonalSkillId,
  type PersonalSkillSettingsIo
} from "./personal-skills.js";
import {
  createPlannerProviderSettingsStore,
  readInitialPlannerProviderSettings,
  type PlannerProviderSettings,
  type PlannerProviderSettingsUpdate
} from "./planner-provider-settings.js";
import { createChromeExtensionWakeUrl } from "./chrome-extension-reloader.js";
import {
  createAutomationMonitorManager,
  createAutomationMonitorStatePath,
  createAutomationMonitorStore,
  type AutomationMonitorStoreIo
} from "./automation-monitor.js";
import {
  createTmuxSupervisionClient,
  type TmuxSupervisionClient
} from "./tmux-supervision-client.js";
import {
  readRecord
} from "./dashboard-record-utils.js";
import {
  parseJsonObject,
  readRequestBody
} from "./dashboard-server-utils.js";
import {
  createDashboardProviderSettingsResponse,
  type DashboardProviderSettingsStore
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
  chromeHostPolicyIo?: ChromeHostPolicyResetIo;
  chromeAccessRecoveryOpener?: DashboardChromeAccessRecoveryOpener;
  assistantAgentSettings?: AssistantAgentSettings;
  assistantExecutableResolver?: AssistantAgentExecutableResolver;
  assistantReadinessProbeRunner?: AssistantAgentReadinessProbeRunner;
  plannerProviderSettingsStore?: DashboardProviderSettingsStore;
  automationMonitorIo?: AutomationMonitorStoreIo;
  automationTmuxClient?: TmuxSupervisionClient;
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

const DASHBOARD_EVENT_REFRESH_MS = 2_000;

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

  if (url.pathname === "/events") {
    const descriptor = createDescriptorFromOptions(options);
    const snapshot = createSnapshotFromOptions(options, descriptor);

    return eventStreamResponse(formatServerSentEvent("snapshot", snapshot), body);
  }

  if (url.pathname === "/" || url.pathname === "/index.html") {
    const descriptor = createDescriptorFromOptions(options);

    return htmlResponse(renderDashboardHtml(descriptor), body);
  }

  return textResponse(404, "Not Found\n", {}, body);
}

export async function startDashboardServer(
  options: DashboardHttpResponseOptions = {}
): Promise<DashboardServer> {
  const requestedPort = options.port ?? 0;
  const eventStreams = new Set<http.ServerResponse>();
  const serverOptions: DashboardHttpResponseOptions = {
    ...options,
    assistantAgentSettings: options.assistantAgentSettings
      ?? readInitialAssistantAgentSettings(process.env, { cwd: options.rootDir }),
    plannerProviderSettingsStore: options.plannerProviderSettingsStore
      ?? createPlannerProviderSettingsStore(readInitialPlannerProviderSettings(process.env))
  };
  const server = http.createServer((request, response) => {
    void handleDashboardServerRequest({
      request,
      response,
      server,
      options: serverOptions,
      eventStreams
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
      for (const eventStream of eventStreams) {
        eventStream.end();
      }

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
  options,
  eventStreams
}: {
  request: http.IncomingMessage;
  response: http.ServerResponse;
  server: http.Server;
  options: DashboardHttpResponseOptions;
  eventStreams: Set<http.ServerResponse>;
}): Promise<void> {
  const requestUrl = request.url ?? "/";
  const requestMethod = (request.method ?? "GET").toUpperCase();
  const url = parseDashboardRequestUrl(requestUrl);

  if (requestMethod === "GET" && url.pathname === "/events") {
    streamDashboardEvents(response, {
      ...options,
      port: readServerPort(server)
    }, eventStreams);
    return;
  }

  if (url.pathname === "/api/chrome-host-policy") {
    const body = requestMethod === "POST" ? await readRequestBody(request) : "";
    const dashboardResponse = await createDashboardChromeHostPolicyResponse({
      method: request.method,
      url: requestUrl,
      body
    }, {
      ...options,
      port: readServerPort(server)
    });

    response.writeHead(dashboardResponse.status, dashboardResponse.headers);
    response.end(dashboardResponse.body);
    return;
  }

  if (url.pathname === "/api/chrome-control-action") {
    const body = requestMethod === "POST" ? await readRequestBody(request) : "";
    const dashboardResponse = await createDashboardChromeAccessRecoveryResponse({
      method: request.method,
      url: requestUrl,
      body
    }, {
      ...options,
      port: readServerPort(server)
    });

    response.writeHead(dashboardResponse.status, dashboardResponse.headers);
    response.end(dashboardResponse.body);
    return;
  }

  if (url.pathname === "/api/provider-settings") {
    const body = requestMethod === "POST" ? await readRequestBody(request) : "";
    const dashboardResponse = await createDashboardProviderSettingsResponse({
      method: request.method,
      url: requestUrl,
      body
    }, options);

    response.writeHead(dashboardResponse.status, dashboardResponse.headers);
    response.end(dashboardResponse.body);
    return;
  }

  if (url.pathname === "/api/personal-memory") {
    const body = requestMethod === "POST" ? await readRequestBody(request) : "";
    const dashboardResponse = await createDashboardPersonalMemoryResponse({
      method: request.method,
      url: requestUrl,
      body
    }, {
      ...options,
      port: readServerPort(server)
    });

    response.writeHead(dashboardResponse.status, dashboardResponse.headers);
    response.end(dashboardResponse.body);
    return;
  }

  if (url.pathname === "/api/personal-skills") {
    const body = requestMethod === "POST" ? await readRequestBody(request) : "";
    const dashboardResponse = await createDashboardPersonalSkillsResponse({
      method: request.method,
      url: requestUrl,
      body
    }, {
      ...options,
      port: readServerPort(server)
    });

    response.writeHead(dashboardResponse.status, dashboardResponse.headers);
    response.end(dashboardResponse.body);
    return;
  }

  if (url.pathname === "/api/automation-monitor") {
    const body = requestMethod === "POST" ? await readRequestBody(request) : "";
    const dashboardResponse = await createDashboardAutomationMonitorResponse({
      method: request.method,
      url: requestUrl,
      body
    }, {
      ...options,
      port: readServerPort(server)
    });

    response.writeHead(dashboardResponse.status, dashboardResponse.headers);
    response.end(dashboardResponse.body);
    return;
  }

  const builtDashboardResponse = await createBuiltDashboardHttpResponse({
    method: requestMethod,
    url,
    rootDir: options.rootDir
  });
  if (builtDashboardResponse) {
    response.writeHead(builtDashboardResponse.status, builtDashboardResponse.headers);
    response.end(builtDashboardResponse.body);
    return;
  }

  const dashboardResponse = createDashboardHttpResponse({
    method: request.method,
    url: requestUrl
  }, {
    ...options,
    port: readServerPort(server)
  });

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
    chromeHostPolicyIo: _chromeHostPolicyIo,
    chromeAccessRecoveryOpener: _chromeAccessRecoveryOpener,
    assistantAgentSettings: _assistantAgentSettings,
    assistantExecutableResolver: _assistantExecutableResolver,
    assistantReadinessProbeRunner: _assistantReadinessProbeRunner,
    plannerProviderSettingsStore: _plannerProviderSettingsStore,
    automationMonitorIo: _automationMonitorIo,
    automationTmuxClient: _automationTmuxClient,
    workspaceIo: _workspaceIo,
    ...descriptorInput
  } = options;

  return createDescriptor({
    ...descriptorInput,
    buildIdentity: createDashboardBuildIdentity({ rootDir: options.rootDir })
  });
}

export async function createDashboardPersonalMemoryResponse(
  request: DashboardHttpRequest,
  options: DashboardHttpResponseOptions = {}
): Promise<DashboardHttpResponse> {
  const method = (request.method ?? "GET").toUpperCase();
  const generatedAt = new Date().toISOString();

  if (method !== "POST") {
    return textResponse(405, "Method Not Allowed\n", {
      allow: "POST"
    });
  }

  const homeDir = options.homeDir ?? options.workspaceIo?.homeDir?.() ?? process.env.HOME ?? "";
  if (!homeDir) {
    return createDashboardPersonalMemoryErrorResponse({
      generatedAt,
      code: "home-dir-required",
      message: "Home directory is required to locate personal memory."
    }, 503);
  }

  const body = parseJsonObject(request.body ?? "");
  if (!body.ok) {
    return createDashboardPersonalMemoryErrorResponse({
      generatedAt,
      code: "invalid-json",
      message: body.error
    });
  }

  const action = normalizeDashboardPersonalMemoryAction(body.value.action);
  if (!action) {
    return createDashboardPersonalMemoryErrorResponse({
      generatedAt,
      code: "unknown-action",
      message: "Personal memory action must be forget, approve-pending, or reject-pending."
    });
  }

  const memoryIo = createDashboardPersonalMemoryIo(options.workspaceIo);
  if (memoryIo === "readonly") {
    return createDashboardPersonalMemoryErrorResponse({
      generatedAt,
      code: "memory-store-readonly",
      message: "Personal memory store is not writable from this dashboard server."
    }, 503);
  }

  const baseDir = createSkfiyApplicationSupportPath(homeDir);
  const store = createPersonalMemoryStore({
    baseDir,
    ...(memoryIo ? { io: memoryIo } : {})
  });
  const pendingStore = createPendingPersonalMemoryStore({
    baseDir,
    ...(memoryIo ? { io: memoryIo } : {})
  });

  if (action === "approve-pending" || action === "reject-pending") {
    const pendingId = normalizeOptionalNonEmptyString(body.value.pendingId);
    if (!pendingId) {
      return createDashboardPersonalMemoryErrorResponse({
        generatedAt,
        code: "pending-id-required",
        message: "Personal memory pending action requires a pendingId."
      });
    }

    const actionResult = action === "approve-pending"
      ? pendingStore.approve(pendingId, store)
      : pendingStore.reject(pendingId);
    const snapshot = store.read();
    const pendingWriteCount = pendingStore.read().length;

    return jsonResponse({
      schemaVersion: 1,
      command: "dashboard personal memory",
      generatedAt,
      source: "dashboard",
      plannedMutation: true,
      executesSystemMutation: true,
      result: actionResult.result,
      ...(actionResult.result === "approved"
        ? {
          applied: actionResult.applied,
          ignored: actionResult.ignored,
          blocked: actionResult.blocked
        }
        : {}),
      pendingWriteCount,
      personalMemory: {
        userEntryCount: snapshot.userEntries.length,
        agentEntryCount: snapshot.agentEntries.length,
        ...(snapshot.usage ? { usage: snapshot.usage } : {}),
        ...(snapshot.latestUpdatedAt ? { latestUpdatedAt: snapshot.latestUpdatedAt } : {})
      }
    });
  }

  const target = normalizeDashboardPersonalMemoryTarget(body.value.target);
  if (!target) {
    return createDashboardPersonalMemoryErrorResponse({
      generatedAt,
      code: "target-required",
      message: "Personal memory forget requires target user or agent."
    });
  }

  const content = normalizeOptionalNonEmptyString(body.value.content);
  if (!content) {
    return createDashboardPersonalMemoryErrorResponse({
      generatedAt,
      code: "content-required",
      message: "Personal memory forget requires exact memory content."
    });
  }

  const result = store.applyOperations([
    {
      action: "remove",
      target,
      content
    }
  ]);
  const snapshot = store.read();

  return jsonResponse({
    schemaVersion: 1,
    command: "dashboard personal memory",
    generatedAt,
    source: "dashboard",
    plannedMutation: true,
    executesSystemMutation: true,
    result: result.applied > 0 ? "forgotten" : "not-found",
    applied: result.applied,
    ignored: result.ignored,
    blocked: result.blocked.length,
    pendingWriteCount: pendingStore.read().length,
    personalMemory: {
      userEntryCount: snapshot.userEntries.length,
      agentEntryCount: snapshot.agentEntries.length,
      ...(snapshot.usage ? { usage: snapshot.usage } : {}),
      ...(snapshot.latestUpdatedAt ? { latestUpdatedAt: snapshot.latestUpdatedAt } : {})
    }
  });
}

export async function createDashboardPersonalSkillsResponse(
  request: DashboardHttpRequest,
  options: DashboardHttpResponseOptions = {}
): Promise<DashboardHttpResponse> {
  const method = (request.method ?? "GET").toUpperCase();
  const generatedAt = new Date().toISOString();

  if (method !== "POST") {
    return textResponse(405, "Method Not Allowed\n", {
      allow: "POST"
    });
  }

  const homeDir = options.homeDir ?? options.workspaceIo?.homeDir?.() ?? process.env.HOME ?? "";
  if (!homeDir) {
    return createDashboardPersonalSkillsErrorResponse({
      generatedAt,
      code: "home-dir-required",
      message: "Home directory is required to locate personal skill settings."
    }, 503);
  }

  const body = parseJsonObject(request.body ?? "");
  if (!body.ok) {
    return createDashboardPersonalSkillsErrorResponse({
      generatedAt,
      code: "invalid-json",
      message: body.error
    });
  }

  const action = normalizeDashboardPersonalSkillAction(body.value.action);
  if (!action) {
    return createDashboardPersonalSkillsErrorResponse({
      generatedAt,
      code: "unknown-action",
      message: "Personal skill action must be mute or unmute."
    });
  }

  const skillId = normalizeDashboardPersonalSkillId(body.value.skillId);
  if (!skillId) {
    return createDashboardPersonalSkillsErrorResponse({
      generatedAt,
      code: "unknown-skill",
      message: "Personal skill action requires a known skill id."
    });
  }

  const settingsIo = createDashboardPersonalSkillSettingsIo(options.workspaceIo);
  if (settingsIo === "readonly") {
    return createDashboardPersonalSkillsErrorResponse({
      generatedAt,
      code: "personal-skill-store-readonly",
      message: "Personal skill settings are not writable from this dashboard server."
    }, 503);
  }

  const store = createPersonalSkillSettingsStore({
    baseDir: createSkfiyApplicationSupportPath(homeDir),
    ...(settingsIo ? { io: settingsIo } : {})
  });
  const mutation = store.setMuted(skillId, action === "mute");

  return jsonResponse({
    schemaVersion: 1,
    command: "dashboard personal skills",
    generatedAt,
    source: "dashboard",
    plannedMutation: true,
    executesSystemMutation: true,
    result: mutation.result,
    personalSkills: {
      disabledSkillIds: mutation.settings.disabledSkillIds,
      mutedSkillCount: mutation.settings.disabledSkillIds.length,
      ...(mutation.settings.updatedAt ? { updatedAt: mutation.settings.updatedAt } : {})
    }
  });
}

function normalizeDashboardPersonalSkillAction(value: unknown): "mute" | "unmute" | undefined {
  return value === "mute" || value === "unmute" ? value : undefined;
}

function normalizeDashboardPersonalSkillId(value: unknown): string | undefined {
  return isPersonalSkillId(value) ? value : undefined;
}

function createDashboardPersonalSkillSettingsIo(
  workspaceIo: DashboardWorkspaceIo | undefined
): PersonalSkillSettingsIo | "readonly" | undefined {
  if (!workspaceIo) {
    return undefined;
  }
  if (!workspaceIo.writeFile) {
    return "readonly";
  }

  return {
    exists: workspaceIo.exists,
    mkdir: () => undefined,
    readFile: workspaceIo.readFile,
    writeFile: workspaceIo.writeFile
  };
}

function createDashboardPersonalSkillsErrorResponse({
  generatedAt,
  code,
  message
}: {
  generatedAt: string;
  code: string;
  message: string;
}, status = 400): DashboardHttpResponse {
  return jsonResponse({
    schemaVersion: 1,
    command: "dashboard personal skills",
    generatedAt,
    source: "dashboard",
    plannedMutation: false,
    executesSystemMutation: false,
    result: "error",
    error: {
      code,
      message
    }
  }, undefined, status);
}

export async function createDashboardAutomationMonitorResponse(
  request: DashboardHttpRequest,
  options: DashboardHttpResponseOptions = {}
): Promise<DashboardHttpResponse> {
  const method = (request.method ?? "GET").toUpperCase();
  const generatedAt = new Date().toISOString();

  if (method !== "POST") {
    return textResponse(405, "Method Not Allowed\n", {
      allow: "POST"
    });
  }

  const homeDir = options.homeDir ?? options.workspaceIo?.homeDir?.() ?? process.env.HOME ?? "";
  if (!homeDir) {
    return createDashboardAutomationMonitorErrorResponse({
      generatedAt,
      code: "home-dir-required",
      message: "Home directory is required to locate automation monitors."
    }, 503);
  }

  const body = parseJsonObject(request.body ?? "");
  if (!body.ok) {
    return createDashboardAutomationMonitorErrorResponse({
      generatedAt,
      code: "invalid-json",
      message: body.error
    });
  }

  const action = normalizeDashboardAutomationMonitorAction(body.value.action);
  if (!action) {
    return createDashboardAutomationMonitorErrorResponse({
      generatedAt,
      code: "unknown-action",
      message: "Automation monitor action must be upsert-tmux or run-now."
    });
  }

  const store = createAutomationMonitorStore({
    filePath: createAutomationMonitorStatePath(homeDir),
    io: options.automationMonitorIo ?? createDefaultDashboardAutomationMonitorIo()
  });
  const manager = createAutomationMonitorManager({
    store,
    tmuxClient: options.automationTmuxClient ?? createTmuxSupervisionClient()
  });

  if (action === "upsert-tmux") {
    const sessionName = normalizeDashboardTmuxSessionName(body.value.sessionName);
    if (!sessionName) {
      return createDashboardAutomationMonitorErrorResponse({
        generatedAt,
        code: "session-required",
        message: "Automation monitor requires a valid tmux session name."
      });
    }

    const definition = manager.upsertTmuxSessionMonitor({
      sessionName,
      label: normalizeOptionalNonEmptyString(body.value.label) ?? sessionName,
      intervalMs: normalizeDashboardAutomationMonitorIntervalMs(body.value.intervalMs),
      enabled: typeof body.value.enabled === "boolean" ? body.value.enabled : true
    });
    const monitor = await manager.runMonitorNow(definition.id);

    return jsonResponse({
      schemaVersion: 1,
      command: "dashboard automation monitor",
      generatedAt,
      source: "dashboard",
      plannedMutation: true,
      executesSystemMutation: false,
      mutatesSession: false,
      result: "configured",
      monitorId: definition.id,
      monitor,
      automation: manager.readSnapshot()
    });
  }

  const monitorId = normalizeDashboardAutomationMonitorId(body.value.monitorId);
  if (!monitorId) {
    return createDashboardAutomationMonitorErrorResponse({
      generatedAt,
      code: "monitor-id-required",
      message: "Automation run-now requires a known monitor id."
    });
  }

  try {
    const monitor = await manager.runMonitorNow(monitorId);

    return jsonResponse({
      schemaVersion: 1,
      command: "dashboard automation monitor",
      generatedAt,
      source: "dashboard",
      plannedMutation: true,
      executesSystemMutation: false,
      mutatesSession: false,
      result: "checked",
      monitorId,
      monitor,
      automation: manager.readSnapshot()
    });
  } catch (error) {
    return createDashboardAutomationMonitorErrorResponse({
      generatedAt,
      code: "monitor-not-found",
      message: readErrorMessage(error)
    }, 404);
  }
}

function normalizeDashboardAutomationMonitorAction(value: unknown): "upsert-tmux" | "run-now" | undefined {
  return value === "upsert-tmux" || value === "run-now" ? value : undefined;
}

function normalizeDashboardTmuxSessionName(value: unknown): string | undefined {
  const sessionName = normalizeOptionalNonEmptyString(value);
  if (!sessionName || !/^[A-Za-z0-9_.:-]+$/u.test(sessionName)) {
    return undefined;
  }

  return sessionName;
}

function normalizeDashboardAutomationMonitorId(value: unknown): string | undefined {
  const id = normalizeOptionalNonEmptyString(value);
  if (!id || !/^tmux-session:[A-Za-z0-9_.:-]+$/u.test(id)) {
    return undefined;
  }

  return id;
}

function normalizeDashboardAutomationMonitorIntervalMs(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 300_000;
  }

  return Math.max(30_000, Math.round(value));
}

function createDefaultDashboardAutomationMonitorIo(): AutomationMonitorStoreIo {
  return {
    exists: fsExistsSync,
    mkdir: (targetPath) => fsMkdirSync(targetPath, { recursive: true }),
    readFile: (targetPath) => fsReadFileSync(targetPath, "utf8"),
    rename: fsRenameSync,
    writeFile: (targetPath, content) => fsWriteFileSync(targetPath, content, "utf8")
  };
}

function createDashboardAutomationMonitorErrorResponse({
  generatedAt,
  code,
  message
}: {
  generatedAt: string;
  code: string;
  message: string;
}, status = 400): DashboardHttpResponse {
  return jsonResponse({
    schemaVersion: 1,
    command: "dashboard automation monitor",
    generatedAt,
    source: "dashboard",
    plannedMutation: false,
    executesSystemMutation: false,
    mutatesSession: false,
    result: "error",
    error: {
      code,
      message
    }
  }, undefined, status);
}

function normalizeDashboardPersonalMemoryAction(
  value: unknown
): "forget" | "approve-pending" | "reject-pending" | undefined {
  return value === "forget" || value === "approve-pending" || value === "reject-pending"
    ? value
    : undefined;
}

function normalizeDashboardPersonalMemoryTarget(value: unknown): PersonalMemoryTarget | undefined {
  return value === "user" || value === "agent" ? value : undefined;
}

function createDashboardPersonalMemoryIo(
  workspaceIo: DashboardWorkspaceIo | undefined
): PersonalMemoryIo | "readonly" | undefined {
  if (!workspaceIo) {
    return undefined;
  }
  if (!workspaceIo.writeFile) {
    return "readonly";
  }

  return {
    exists: workspaceIo.exists,
    mkdir: () => undefined,
    readFile: workspaceIo.readFile,
    stat: workspaceIo.stat,
    writeFile: workspaceIo.writeFile
  };
}

function createDashboardPersonalMemoryErrorResponse({
  generatedAt,
  code,
  message
}: {
  generatedAt: string;
  code: string;
  message: string;
}, status = 400): DashboardHttpResponse {
  return jsonResponse({
    schemaVersion: 1,
    command: "dashboard personal memory",
    generatedAt,
    source: "dashboard",
    plannedMutation: false,
    executesSystemMutation: false,
    result: "error",
    error: {
      code,
      message
    }
  }, undefined, status);
}

export async function createDashboardChromeHostPolicyResponse(
  request: DashboardHttpRequest,
  options: DashboardHttpResponseOptions = {}
): Promise<DashboardHttpResponse> {
  const method = (request.method ?? "GET").toUpperCase();
  const generatedAt = new Date().toISOString();

  if (method !== "GET" && method !== "HEAD" && method !== "POST") {
    return textResponse(405, "Method Not Allowed\n", {
      allow: "GET, HEAD, POST"
    });
  }

  const homeDir = options.homeDir ?? process.env.HOME ?? "";
  if (!homeDir) {
    return jsonResponse({
      schemaVersion: 1,
      command: "dashboard chrome policy",
      generatedAt,
      executesSystemMutation: false,
      result: "error",
      error: {
        code: "home-dir-required",
        message: "Home directory is required to locate the Chrome host policy state."
      }
    }, method === "HEAD" ? "" : undefined, 503);
  }

  if (method === "GET" || method === "HEAD") {
    const hostPolicy = await readChromeHostPolicyState({
      homeDir,
      io: options.chromeHostPolicyIo
    });

    return jsonResponse({
      schemaVersion: 1,
      command: "dashboard chrome policy show",
      generatedAt,
      executesSystemMutation: false,
      hostPolicy
    }, method === "HEAD" ? "" : undefined);
  }

  const body = parseJsonObject(request.body ?? "");
  if (!body.ok) {
    return createDashboardChromePolicyErrorResponse({
      generatedAt,
      code: "invalid-json",
      message: body.error
    });
  }

  const action = normalizeDashboardChromePolicyAction(body.value.action);
  if (!action) {
    return createDashboardChromePolicyErrorResponse({
      generatedAt,
      code: "unknown-action",
      message: "Chrome host policy action must be always-allow, allow-current-turn, block, ask, or reset."
    });
  }

  if (action === "reset") {
    const hostPolicy = await resetChromeHostPolicyState({
      homeDir,
      io: options.chromeHostPolicyIo
    });

    return jsonResponse({
      schemaVersion: 1,
      command: "dashboard chrome policy reset",
      generatedAt,
      source: "dashboard",
      plannedMutation: true,
      executesSystemMutation: true,
      result: "reset",
      hostPolicy
    });
  }

  const host = normalizeDashboardChromePolicyHost(body.value.host);
  if (!host) {
    return createDashboardChromePolicyErrorResponse({
      generatedAt,
      code: "host-required",
      message: "Chrome host policy set requires a valid host."
    });
  }

  const current = await readChromeHostPolicyState({
    homeDir,
    io: options.chromeHostPolicyIo
  });
  const policy = applyChromeHostPolicyAction(current.policy, {
    action,
    host,
    ...createChromeHostPolicyActionGrantMetadata(action, generatedAt, "dashboard")
  });
  const hostPolicy = await writeChromeHostPolicyState({
    homeDir,
    policy,
    io: options.chromeHostPolicyIo
  });

  return jsonResponse({
    schemaVersion: 1,
    command: "dashboard chrome policy set",
    generatedAt,
    source: "dashboard",
    plannedMutation: true,
    executesSystemMutation: true,
    result: "configured",
    action,
    host,
    hostPolicy
  });
}

export async function createDashboardChromeAccessRecoveryResponse(
  request: DashboardHttpRequest,
  options: DashboardHttpResponseOptions = {}
): Promise<DashboardHttpResponse> {
  const method = (request.method ?? "GET").toUpperCase();
  const generatedAt = new Date().toISOString();

  if (method !== "POST") {
    return textResponse(405, "Method Not Allowed\n", {
      allow: "POST"
    });
  }

  const body = parseJsonObject(request.body ?? "");
  if (!body.ok) {
    return createDashboardChromeAccessRecoveryErrorResponse({
      generatedAt,
      code: "invalid-json",
      message: body.error
    });
  }

  const action = normalizeDashboardChromeAccessRecoveryAction(body.value.action);
  if (!action) {
    return createDashboardChromeAccessRecoveryErrorResponse({
      generatedAt,
      code: "unknown-action",
      message: "Dashboard Chrome recovery only supports open-popup."
    });
  }

  const extensionId = normalizeDashboardChromeExtensionId(body.value.extensionId);
  if (!extensionId) {
    return createDashboardChromeAccessRecoveryErrorResponse({
      generatedAt,
      code: "extension-id-required",
      message: "Chrome access recovery requires a valid extension id."
    });
  }

  const targetTabId = normalizeDashboardChromeTargetTabId(body.value.targetTabId);
  if (targetTabId === undefined) {
    return createDashboardChromeAccessRecoveryErrorResponse({
      generatedAt,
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
      generatedAt,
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
    schemaVersion: 1,
    command: "dashboard chrome access recovery",
    generatedAt,
    source: "dashboard",
    plannedMutation: true,
    executesSystemMutation: true,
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
  const providerSettings = createDashboardSnapshotProviderSettings(options);
  let snapshot: DashboardSnapshot;

  if (createSnapshot) {
    snapshot = createSnapshot({ descriptor, providerSettings });
  } else if (rootDir) {
    snapshot = createDashboardWorkspaceSnapshot({
      rootDir,
      descriptor,
      io: workspaceIo,
      providerSettings
    });
  } else {
    snapshot = createDashboardSnapshot({ descriptor, providerSettings });
  }

  return snapshot;
}

function createDashboardSnapshotProviderSettings(
  options: DashboardHttpResponseOptions
): DashboardSnapshotInput["providerSettings"] {
  return {
    assistant: options.assistantAgentSettings
      ?? readInitialAssistantAgentSettings(process.env, { cwd: options.rootDir }),
    planner: options.plannerProviderSettingsStore?.get()
      ?? readInitialPlannerProviderSettings(process.env)
  };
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

function eventStreamResponse(body: string, bodyOverride?: string): DashboardHttpResponse {
  return {
    status: 200,
    headers: createEventStreamHeaders(),
    body: bodyOverride ?? body
  };
}

function createEventStreamHeaders(): Record<string, string> {
  return {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store, no-transform",
    "connection": "keep-alive"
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

function textResponse(
  status: number,
  text: string,
  headers: Record<string, string> = {},
  bodyOverride?: string
): DashboardHttpResponse {
  return {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      ...headers
    },
    body: bodyOverride ?? text
  };
}

function streamDashboardEvents(
  response: http.ServerResponse,
  options: DashboardHttpResponseOptions,
  eventStreams: Set<http.ServerResponse>
): void {
  eventStreams.add(response);
  response.writeHead(200, createEventStreamHeaders());

  const writeSnapshot = () => {
    const descriptor = createDescriptorFromOptions(options);
    const snapshot = createSnapshotFromOptions(options, descriptor);

    response.write(formatServerSentEvent("snapshot", snapshot));
  };
  const refresh = setInterval(writeSnapshot, DASHBOARD_EVENT_REFRESH_MS);

  refresh.unref();
  response.on("close", () => {
    clearInterval(refresh);
    eventStreams.delete(response);
  });
  writeSnapshot();
}

function formatServerSentEvent(eventName: string, value: unknown): string {
  return `event: ${eventName}\ndata: ${JSON.stringify(value)}\n\n`;
}

function renderDashboardHtml(descriptor: DashboardDescriptor): string {
  const dashboardUrl = escapeHtml(descriptor.url);

  return [
    "<!doctype html>",
    "<html lang=\"en\">",
    "<head>",
    "<meta charset=\"utf-8\" />",
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\" />",
    "<title>skfiy Dashboard</title>",
    "<style>",
    "body{margin:0;font-family:system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;background:#0f172a;color:#f8fafc;min-height:100vh;display:grid;place-items:center}",
    "main{max-width:680px;padding:32px}",
    "p{color:#cbd5e1;line-height:1.6}",
    "code{background:#1e293b;border:1px solid #334155;border-radius:6px;padding:2px 6px;color:#e2e8f0}",
    "</style>",
    "</head>",
    "<body>",
    "<main data-dashboard-root>",
    "<h1>skfiy Dashboard</h1>",
    "<p>The built React dashboard was not found. Run <code>npm run build</code> and reopen the dashboard.</p>",
    `<p>Descriptor: <code>${dashboardUrl}</code></p>`,
    "</main>",
    "</body>",
    "</html>"
  ].join("\n");
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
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

  const blockers = Array.isArray(pageControl.blockers) ? pageControl.blockers : [];
  const blockerCodes = blockers
    .map((blocker) => readRecord(blocker)?.code)
    .filter((code): code is string => typeof code === "string");
  const scheme = normalizeDashboardChromeScheme(activeTab.scheme);
  const host = typeof activeTab.host === "string" ? activeTab.host : "";
  if (
    scheme === "chrome"
    || scheme === "chrome-extension"
    || scheme === "file"
    || (scheme !== "" && scheme !== "http" && scheme !== "https")
    || host.startsWith("chrome://")
    || host.startsWith("chrome-extension://")
    || blockerCodes.includes("internal_chrome_page")
    || blockerCodes.includes("chrome_extension_page")
    || blockerCodes.includes("unsupported_scheme")
  ) {
    return {
      ok: false,
      code: "unsupported-page",
      message: "Open an ordinary HTTP or HTTPS page before opening Chrome access recovery."
    };
  }

  return { ok: true };
}

function normalizeDashboardChromeScheme(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim().replace(/:$/, "").toLowerCase();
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

function createDashboardChromePolicyErrorResponse({
  generatedAt,
  code,
  message
}: {
  generatedAt: string;
  code: string;
  message: string;
}): DashboardHttpResponse {
  return jsonResponse({
    schemaVersion: 1,
    command: "dashboard chrome policy",
    generatedAt,
    source: "dashboard",
    plannedMutation: false,
    executesSystemMutation: false,
    result: "error",
    error: {
      code,
      message
    }
  }, undefined, 400);
}

function createDashboardChromeAccessRecoveryErrorResponse({
  generatedAt,
  code,
  message
}: {
  generatedAt: string;
  code: string;
  message: string;
}): DashboardHttpResponse {
  return jsonResponse({
    schemaVersion: 1,
    command: "dashboard chrome access recovery",
    generatedAt,
    source: "dashboard",
    plannedMutation: false,
    executesSystemMutation: false,
    result: "blocked",
    error: {
      code,
      message
    }
  }, undefined, 400);
}

function normalizeDashboardChromePolicyAction(
  value: unknown
): ChromeHostPolicyAction | "reset" | undefined {
  if (value === "always-allow" || value === "always_allow") {
    return "always_allow";
  }
  if (
    value === "allow-current-turn"
    || value === "allow_current_turn"
    || value === "current-turn"
  ) {
    return "allow_current_turn";
  }
  if (value === "block" || value === "block-host" || value === "block_host") {
    return "block_host";
  }
  if (value === "ask" || value === "ask-host" || value === "ask_host") {
    return "ask_host";
  }
  if (value === "reset") {
    return "reset";
  }

  return undefined;
}

function createChromeHostPolicyActionGrantMetadata(
  action: ChromeHostPolicyAction,
  createdAt: string,
  source: string
): Record<string, string> {
  if (action !== "allow_current_turn") {
    return {};
  }

  const createdAtMs = Date.parse(createdAt);
  const safeCreatedAt = Number.isFinite(createdAtMs) ? createdAt : new Date().toISOString();
  const safeCreatedAtMs = Date.parse(safeCreatedAt);

  return {
    turnId: `${source}:${safeCreatedAt}`,
    createdAt: safeCreatedAt,
    expiresAt: new Date(safeCreatedAtMs + 5 * 60 * 1000).toISOString()
  };
}

function normalizeDashboardChromePolicyHost(value: unknown): string | undefined {
  const decision = decideChromeHostPolicy(createDefaultChromeHostPolicy(), value);

  return decision.host || undefined;
}
