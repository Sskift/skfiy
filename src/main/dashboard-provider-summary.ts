import {
  type AssistantAgentProviderId,
  type AssistantAgentSettings
} from "./assistant-agent.js";
import { decidePlannerProviderRuntime } from "./planner-provider-runtime.js";
import {
  summarizePlannerProviderSettings,
  type PlannerProviderSettings
} from "./planner-provider-settings.js";

export interface DashboardProviderSettingsInput {
  assistant?: AssistantAgentSettings; planner?: PlannerProviderSettings;
}

export function createDashboardProviderSummaries(
  providerSettings: DashboardProviderSettingsInput,
  generatedAt: string
): {
  assistant?: Record<string, unknown>;
  planner?: Record<string, unknown>;
} {
  return {
    ...(providerSettings.assistant
      ? { assistant: summarizeDashboardAssistantProvider(providerSettings.assistant, generatedAt) }
      : {}),
    ...(providerSettings.planner
      ? { planner: summarizeDashboardPlannerProvider(providerSettings.planner) }
      : {})
  };
}

function summarizeDashboardAssistantProvider(
  settings: AssistantAgentSettings,
  generatedAt: string
): Record<string, unknown> {
  const label = readAssistantProviderLabel(settings.mode);
  const providers = createDashboardAssistantProviderStates(settings);
  const selectedProvider = providers.find((provider) => provider.selected);
  const configured = selectedProvider?.configured === true;
  const readiness = selectedProvider?.readiness ?? "unknown";
  const chatReady = readiness === "chat-ready";

  return {
    provider: "assistant",
    mode: settings.mode,
    label,
    health: chatReady ? "available" : configured ? "unknown" : "unavailable",
    configured,
    readiness,
    selectedProvider: settings.mode,
    timeoutMs: settings.timeoutMs,
    lastHealthAt: generatedAt,
    detail: configured
      ? `${label} assistant binary is configured; chat readiness has not been proven by a dry-run.`
      : `${label} assistant executable is not configured.`,
    providers,
    ...(selectedProvider?.lastError ? { lastError: selectedProvider.lastError } : {})
  };
}

function createDashboardAssistantProviderStates(
  settings: AssistantAgentSettings
): Array<Record<string, unknown>> {
  return [
    createDashboardAssistantCliProviderState({
      settings,
      id: "codex",
      label: "Codex",
      binaryPath: settings.codexBinary,
      binarySource: settings.codexBinarySource,
      envName: "SKFIY_CODEX_BIN"
    }),
    createDashboardAssistantCliProviderState({
      settings,
      id: "claude-code",
      label: "Claude Code",
      binaryPath: settings.claudeCodeBinary,
      binarySource: settings.claudeCodeBinarySource,
      envName: "SKFIY_CLAUDE_CODE_BIN"
    }),
    createDashboardAssistantCliProviderState({
      settings,
      id: "hermes",
      label: "Hermes",
      binaryPath: settings.hermesBinary,
      binarySource: settings.hermesBinarySource,
      envName: "SKFIY_HERMES_BIN"
    })
  ];
}

function createDashboardAssistantCliProviderState({
  binaryPath,
  binarySource,
  envName,
  id,
  label,
  settings
}: {
  settings: AssistantAgentSettings;
  id: AssistantAgentProviderId;
  label: string;
  binaryPath: string;
  binarySource: string;
  envName: string;
}): Record<string, unknown> {
  const configured = binaryPath.trim().length > 0;

  return {
    provider: "assistant",
    id,
    label,
    selected: settings.mode === id,
    configured,
    readiness: configured ? "binary-configured" : "unconfigured",
    binaryPath: configured ? summarizeAssistantBinaryPath(binaryPath, binarySource, envName) : undefined,
    binarySource,
    ...(configured ? {} : { lastError: `${label} executable is not configured.` })
  };
}

function summarizeAssistantBinaryPath(
  binaryPath: string,
  binarySource: string,
  envName: string
): string {
  const trimmed = binaryPath.trim();
  return binarySource === "env" && shouldRedactAssistantBinaryPath(trimmed) ? `configured via ${envName}` : trimmed;
}

function shouldRedactAssistantBinaryPath(value: string): boolean {
  return /secret|token=|apikey|api_key|password/i.test(value);
}

function readAssistantProviderLabel(mode: AssistantAgentSettings["mode"]): string {
  return mode === "claude-code" ? "Claude Code" : mode === "hermes" ? "Hermes" : "Codex";
}

function summarizeDashboardPlannerProvider(
  settings: PlannerProviderSettings
): Record<string, unknown> {
  const summary = summarizePlannerProviderSettings(settings);
  const runtime = decidePlannerProviderRuntime(settings);
  const available = runtime.decision !== "unavailable";

  return {
    provider: "planner",
    mode: summary.mode,
    label: readPlannerProviderLabel(summary.mode, summary.externalProviderLabel),
    health: available ? "available" : "unavailable",
    detail: readPlannerProviderDetail(runtime),
    endpointConfigured: Boolean(summary.externalEndpoint),
    externalApiKeyConfigured: summary.externalApiKeyConfigured
  };
}

function readPlannerProviderLabel(
  mode: PlannerProviderSettings["mode"],
  externalProviderLabel: string
): string {
  return mode === "local-deterministic" ? "Local deterministic" : mode === "disabled" ? "Disabled" : externalProviderLabel;
}

function readPlannerProviderDetail(
  runtime: ReturnType<typeof decidePlannerProviderRuntime>
): string {
  if (runtime.decision === "run-local-deterministic") {
    return "Local deterministic planner is selected.";
  }
  if (runtime.decision === "run-external-cua") {
    return "External CUA endpoint and API key are configured.";
  }

  return runtime.message;
}
