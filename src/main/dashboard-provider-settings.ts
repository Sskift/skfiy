import {
  readAssistantAgentProviderStates,
  readInitialAssistantAgentSettings,
  type AssistantAgentExecutableResolver,
  type AssistantAgentProviderState,
  type AssistantAgentReadinessProbeRunner,
  type AssistantAgentSettings
} from "./assistant-agent.js";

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

export interface DashboardProviderSettingsResponseOptions {
  rootDir?: string;
  assistantAgentSettings?: AssistantAgentSettings;
  assistantExecutableResolver?: AssistantAgentExecutableResolver;
  assistantReadinessProbeRunner?: AssistantAgentReadinessProbeRunner;
}

export async function createDashboardProviderSettingsResponse(
  request: DashboardProviderSettingsHttpRequest,
  options: DashboardProviderSettingsResponseOptions = {}
): Promise<DashboardProviderSettingsHttpResponse> {
  const method = (request.method ?? "GET").toUpperCase();

  if (method !== "GET" && method !== "HEAD") {
    return textResponse(405, "Method Not Allowed\n", {
      allow: "GET, HEAD"
    });
  }

  const assistantSettings = options.assistantAgentSettings
    ?? readInitialAssistantAgentSettings(process.env, { cwd: options.rootDir });
  const assistantProviderStates = await readAssistantAgentProviderStates(assistantSettings, {
    resolveExecutable: options.assistantExecutableResolver,
    runReadinessProbe: options.assistantReadinessProbeRunner,
    proveChatReadiness: true
  });

  return jsonResponse({
    providers: {
      assistant: summarizeAssistantAgentSettings({
        settings: assistantSettings,
        states: assistantProviderStates
      })
    }
  }, method === "HEAD" ? "" : undefined);
}

function summarizeAssistantAgentSettings({
  settings,
  states
}: {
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
    providers: states.map(summarizeAssistantProviderState),
    ...(selectedProvider?.readinessDetail ? { detail: selectedProvider.readinessDetail } : {}),
    ...(selectedProvider?.lastError ? { lastError: summarizeAssistantProviderError(selectedProvider) } : {})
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
    ...(state.readinessDetail ? { readinessDetail: state.readinessDetail } : {}),
    ...(state.lastError ? { lastError: summarizeAssistantProviderError(state) } : {})
  };
}

function summarizeAssistantProviderError(state: AssistantAgentProviderState): string {
  let message = state.lastError ?? "";
  const redactionCandidates = [state.resolvedExecutablePath, state.executablePath]
    .map((executable) => executable?.trim() ?? "")
    .filter(shouldRedactAssistantExecutableReference)
    .sort((left, right) => right.length - left.length);

  for (const executable of redactionCandidates) {
    message = message.split(executable).join(`${state.label} executable`);
  }

  return message;
}

function shouldRedactAssistantExecutableReference(value: string): boolean {
  return value.includes("/")
    || value.includes("\\")
    || /secret|token=|apikey|api_key|password/i.test(value);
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
