import {
  readAssistantAgentProviderStates,
  readInitialAssistantAgentSettings,
  type AssistantAgentExecutableResolver,
  type AssistantAgentProviderState,
  type AssistantAgentReadinessProbeRunner,
  type AssistantAgentSettings
} from "./assistant-agent.js";
import {
  createPlannerProviderSettingsStore,
  readInitialPlannerProviderSettings,
  summarizePlannerProviderSettings,
  type PlannerProviderSettings,
  type PlannerProviderSettingsUpdate
} from "./planner-provider-settings.js";
import { parseJsonObject } from "./dashboard-server-utils.js";

export interface DashboardProviderSettingsHttpRequest {
  method?: string;
  url?: string | URL;
  body?: string;
}

export interface DashboardProviderSettingsHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface DashboardProviderSettingsStore {
  get: () => PlannerProviderSettings;
  set: (update: PlannerProviderSettingsUpdate) => PlannerProviderSettings;
}

export interface DashboardProviderSettingsResponseOptions {
  rootDir?: string;
  assistantAgentSettings?: AssistantAgentSettings;
  assistantExecutableResolver?: AssistantAgentExecutableResolver;
  assistantReadinessProbeRunner?: AssistantAgentReadinessProbeRunner;
  plannerProviderSettingsStore?: DashboardProviderSettingsStore;
}

export async function createDashboardProviderSettingsResponse(
  request: DashboardProviderSettingsHttpRequest,
  options: DashboardProviderSettingsResponseOptions = {}
): Promise<DashboardProviderSettingsHttpResponse> {
  const method = (request.method ?? "GET").toUpperCase();
  const generatedAt = new Date().toISOString();

  if (method !== "GET" && method !== "HEAD" && method !== "POST") {
    return textResponse(405, "Method Not Allowed\n", {
      allow: "GET, HEAD, POST"
    });
  }

  const assistantSettings = options.assistantAgentSettings
    ?? readInitialAssistantAgentSettings(process.env, { cwd: options.rootDir });
  const assistantProviderStates = await readAssistantAgentProviderStates(assistantSettings, {
    resolveExecutable: options.assistantExecutableResolver,
    runReadinessProbe: options.assistantReadinessProbeRunner,
    proveChatReadiness: true
  });
  const plannerStore = options.plannerProviderSettingsStore
    ?? createPlannerProviderSettingsStore(readInitialPlannerProviderSettings(process.env));

  if (method === "POST") {
    const body = parseJsonObject(request.body ?? "");
    if (!body.ok) {
      return createDashboardProviderSettingsErrorResponse({
        generatedAt,
        code: "invalid-json",
        message: body.error
      });
    }

    const plannerUpdate = readDashboardPlannerProviderUpdate(body.value.planner);
    if (plannerUpdate) {
      plannerStore.set(plannerUpdate);
    }
  }

  return jsonResponse({
    schemaVersion: 1,
    command: "dashboard provider settings",
    generatedAt,
    source: "dashboard",
    plannedMutation: method === "POST",
    executesSystemMutation: false,
    result: method === "POST" ? "configured" : "ok",
    providers: {
      assistant: summarizeAssistantAgentSettings({
        generatedAt,
        settings: assistantSettings,
        states: assistantProviderStates
      }),
      planner: summarizeDashboardPlannerProviderSettings(plannerStore.get())
    }
  }, method === "HEAD" ? "" : undefined);
}

function readDashboardPlannerProviderUpdate(
  value: unknown
): PlannerProviderSettingsUpdate | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const update = value as Record<string, unknown>;
  return {
    mode: update.mode,
    externalProviderLabel: update.externalProviderLabel,
    externalEndpoint: update.externalEndpoint,
    externalApiKey: update.externalApiKey
  };
}

function summarizeAssistantAgentSettings({
  generatedAt,
  settings,
  states
}: {
  generatedAt: string;
  settings: AssistantAgentSettings;
  states: AssistantAgentProviderState[];
}): Record<string, unknown> {
  const selectedProvider = states.find((state) => state.selected);
  const configured = selectedProvider?.configured === true;
  const readiness = selectedProvider?.readiness ?? "unknown";
  const chatReady = readiness === "chat-ready";
  return {
    provider: "assistant",
    mode: settings.mode,
    label: settings.mode === "codex"
      ? "Codex"
      : settings.mode === "claude-code"
        ? "Claude Code"
        : "Hermes",
    health: chatReady ? "available" : configured ? "unknown" : "unavailable",
    configured,
    readiness,
    selectedProvider: settings.mode,
    timeoutMs: settings.timeoutMs,
    lastHealthAt: generatedAt,
    providers: states.map(summarizeAssistantProviderState),
    ...(selectedProvider?.readinessDetail ? { detail: selectedProvider.readinessDetail } : {}),
    ...(selectedProvider?.lastError ? { lastError: selectedProvider.lastError } : {})
  };
}

function summarizeAssistantProviderState(
  state: AssistantAgentProviderState
): Record<string, unknown> {
  return {
    provider: state.provider,
    id: state.id,
    label: state.label,
    selected: state.selected,
    configured: state.configured,
    readiness: state.readiness,
    binarySource: state.executableSource,
    ...(state.executablePath
      ? { binaryPath: summarizeAssistantExecutablePath(state.executablePath, state.executableSource, state.id) }
      : {}),
    ...(state.resolvedExecutablePath ? { resolvedBinaryPath: state.resolvedExecutablePath } : {}),
    ...(state.version ? { version: state.version } : {}),
    ...(state.readinessDetail ? { readinessDetail: state.readinessDetail } : {}),
    ...(state.lastError ? { lastError: state.lastError } : {})
  };
}

function summarizeAssistantExecutablePath(
  executablePath: string,
  executableSource: string,
  providerId: AssistantAgentProviderState["id"]
): string {
  const trimmed = executablePath.trim();
  if (executableSource === "env" && shouldRedactAssistantExecutablePath(trimmed)) {
    if (providerId === "claude-code") {
      return "configured via SKFIY_CLAUDE_CODE_BIN";
    }
    if (providerId === "hermes") {
      return "configured via SKFIY_HERMES_BIN";
    }
    return "configured via SKFIY_CODEX_BIN";
  }

  return trimmed;
}

function shouldRedactAssistantExecutablePath(value: string): boolean {
  return /secret|token=|apikey|api_key|password/i.test(value);
}

function summarizeDashboardPlannerProviderSettings(
  settings: PlannerProviderSettings
): Record<string, unknown> {
  const summary = summarizePlannerProviderSettings(settings);

  return {
    provider: summary.provider,
    mode: summary.mode,
    label: summary.externalProviderLabel,
    health: summary.mode === "disabled" ? "unavailable" : "available",
    endpoint: summary.externalEndpoint,
    externalProviderLabel: summary.externalProviderLabel,
    externalEndpoint: summary.externalEndpoint,
    externalApiKeyConfigured: summary.externalApiKeyConfigured
  };
}

function createDashboardProviderSettingsErrorResponse({
  generatedAt,
  code,
  message
}: {
  generatedAt: string;
  code: string;
  message: string;
}): DashboardProviderSettingsHttpResponse {
  return jsonResponse({
    schemaVersion: 1,
    command: "dashboard provider settings",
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

function jsonResponse(
  value: unknown,
  bodyOverride?: string,
  status = 200
): DashboardProviderSettingsHttpResponse {
  return {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    },
    body: bodyOverride ?? `${JSON.stringify(value)}\n`
  };
}

function textResponse(
  status: number,
  body: string,
  headers: Record<string, string> = {}
): DashboardProviderSettingsHttpResponse {
  return {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      ...headers
    },
    body
  };
}
