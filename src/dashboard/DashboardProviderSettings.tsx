import { Card } from "@heroui/react";
import { Bot, Save, TriangleAlert } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type {
  DashboardAssistantProviderStatus,
  DashboardPlannerProviderMode,
  DashboardPlannerProviderSettingsUpdate,
  DashboardProviderSettingsAssistant,
  DashboardProviderSettingsPlanner,
  DashboardProviderSettingsResponse,
  DashboardProviderSummary
} from "./contracts";
import type { Tone } from "./model";
import { StatusChip } from "./DashboardStatusChip";

export function AssistantProviderSettingsPanel({
  assistant,
  error,
  isLoading
}: {
  assistant: DashboardProviderSettingsAssistant | undefined;
  error: string | null;
  isLoading: boolean;
}) {
  const providers = assistant?.providers ?? [];

  return (
    <Card.Root
      aria-label="Assistant provider health"
      className="skfiy-dashboard-card skfiy-dashboard-assistant-provider-card"
      role="region"
      variant="secondary"
    >
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>Assistant settings</Card.Description>
          <Card.Title>Assistant providers</Card.Title>
        </div>
        <Bot size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-inline-list" aria-label="Assistant provider settings status">
          <StatusChip tone={readHealthTone(assistant?.health ?? "unknown")}>
            {assistant?.health ?? (isLoading ? "loading settings" : "unknown")}
          </StatusChip>
          <StatusChip tone={assistant?.selectedProvider ? "success" : "warning"}>
            selected {assistant?.selectedProvider ?? "unknown"}
          </StatusChip>
          <StatusChip tone="neutral">timeout {assistant?.timeoutMs ?? 0}ms</StatusChip>
          <StatusChip tone="neutral">last health {formatGeneratedAt(assistant?.lastHealthAt ?? "")}</StatusChip>
        </div>
        {providers.length > 0 ? (
          <div className="skfiy-dashboard-assistant-provider-list">
            {providers.map((provider) => (
              <AssistantProviderStateItem key={provider.id} provider={provider} />
            ))}
          </div>
        ) : (
          <div className="skfiy-dashboard-empty">
            {isLoading ? "Loading assistant provider health." : "Assistant provider health has not been reported."}
          </div>
        )}
        {error && !assistant ? (
          <div className="skfiy-dashboard-error skfiy-dashboard-provider-form-message" role="alert">
            <TriangleAlert size={16} aria-hidden="true" />
            {error}
          </div>
        ) : null}
      </Card.Content>
    </Card.Root>
  );
}

export function PlannerProviderSettingsForm({
  error,
  isLoading,
  isSaving,
  notice,
  onSubmit,
  settings
}: {
  error: string | null;
  isLoading: boolean;
  isSaving: boolean;
  notice: string | null;
  onSubmit: (update: DashboardPlannerProviderSettingsUpdate) => Promise<void>;
  settings: DashboardProviderSettingsResponse | null;
}) {
  const planner = settings?.providers.planner;
  const [mode, setMode] = useState<DashboardPlannerProviderMode>("local-deterministic");
  const [externalProviderLabel, setExternalProviderLabel] = useState("External CUA");
  const [externalEndpoint, setExternalEndpoint] = useState("");
  const [externalApiKey, setExternalApiKey] = useState("");

  useEffect(() => {
    if (!planner) {
      return;
    }

    setMode(readPlannerProviderMode(planner.mode));
    setExternalProviderLabel(planner.externalProviderLabel || planner.label || "External CUA");
    setExternalEndpoint(readPlannerProviderEndpoint(planner));
    setExternalApiKey("");
  }, [planner]);

  const controlsDisabled = isLoading || isSaving || !planner;
  const apiKeyConfigured = planner?.externalApiKeyConfigured;
  const plannerDetail = planner ? readPlannerProviderSettingsDetail(planner) : undefined;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const apiKey = externalApiKey.trim();
    setExternalApiKey("");

    void onSubmit({
      mode,
      externalProviderLabel: externalProviderLabel.trim(),
      externalEndpoint: externalEndpoint.trim(),
      ...(apiKey.length > 0 ? { externalApiKey: apiKey } : {})
    });
  };

  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-provider-settings-card" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>Computer Use advanced</Card.Description>
          <Card.Title>Computer Use Planner settings</Card.Title>
        </div>
        <Bot size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <p className="skfiy-dashboard-muted-message">
          Advanced Computer Use tool-layer planner. Not a Background Agent chat provider.
        </p>
        {plannerDetail ? (
          <p className="skfiy-dashboard-muted-message">{plannerDetail}</p>
        ) : null}
        <form
          aria-label="Computer Use Planner settings"
          className="skfiy-dashboard-provider-form"
          onSubmit={handleSubmit}
        >
          <div className="skfiy-dashboard-inline-list" aria-label="Computer Use Planner settings status">
            <StatusChip tone={readHealthTone(planner?.health ?? "unknown")}>
              {planner?.health ?? (isLoading ? "loading settings" : "unknown")}
            </StatusChip>
            <StatusChip tone={apiKeyConfigured ? "success" : apiKeyConfigured === false ? "warning" : "neutral"}>
              {apiKeyConfigured ? "api key configured" : apiKeyConfigured === false ? "api key missing" : "api key unknown"}
            </StatusChip>
          </div>
          <div className="skfiy-dashboard-provider-form-grid">
            <div className="skfiy-dashboard-field">
              <label htmlFor="planner-provider-mode">Mode</label>
              <select
                id="planner-provider-mode"
                disabled={controlsDisabled}
                onChange={(event) => setMode(readPlannerProviderMode(event.target.value))}
                value={mode}
              >
                <option value="local-deterministic">local-deterministic</option>
                <option value="external-cua">external-cua</option>
                <option value="disabled">disabled</option>
              </select>
            </div>
            <div className="skfiy-dashboard-field">
              <label htmlFor="planner-provider-label">External provider label</label>
              <input
                id="planner-provider-label"
                disabled={controlsDisabled}
                onChange={(event) => setExternalProviderLabel(event.target.value)}
                required
                type="text"
                value={externalProviderLabel}
              />
            </div>
            <div className="skfiy-dashboard-field skfiy-dashboard-field--wide">
              <label htmlFor="planner-provider-endpoint">Endpoint</label>
              <input
                id="planner-provider-endpoint"
                disabled={controlsDisabled}
                onChange={(event) => setExternalEndpoint(event.target.value)}
                placeholder="https://"
                type="url"
                value={externalEndpoint}
              />
            </div>
            <div className="skfiy-dashboard-field skfiy-dashboard-field--wide">
              <label htmlFor="planner-provider-api-key">API key</label>
              <input
                id="planner-provider-api-key"
                autoComplete="off"
                disabled={controlsDisabled}
                onChange={(event) => setExternalApiKey(event.target.value)}
                placeholder={apiKeyConfigured ? "Configured" : "Missing"}
                type="password"
                value={externalApiKey}
              />
            </div>
          </div>
          {error ? (
            <div className="skfiy-dashboard-error skfiy-dashboard-provider-form-message" role="alert">
              <TriangleAlert size={16} aria-hidden="true" />
              {error}
            </div>
          ) : null}
          {notice ? (
            <div className="skfiy-dashboard-empty skfiy-dashboard-provider-form-message" aria-live="polite">
              {notice}
            </div>
          ) : null}
          <div className="skfiy-dashboard-provider-form-actions">
            <button
              className="skfiy-dashboard-button button"
              disabled={controlsDisabled}
              type="submit"
            >
              <Save size={15} aria-hidden="true" />
              {isSaving ? "Saving planner settings" : "Save planner settings"}
            </button>
          </div>
        </form>
      </Card.Content>
    </Card.Root>
  );
}

export function ProviderCard({
  provider
}: {
  provider: DashboardProviderSummary;
}) {
  const description = provider.provider
    ? `${provider.provider} · ${provider.mode}`
    : provider.mode;
  const detail = readProviderDetail(provider);

  return (
    <Card.Root className="skfiy-dashboard-card skfiy-dashboard-provider-card" variant="secondary">
      <Card.Header className="skfiy-dashboard-card-header">
        <div>
          <Card.Description>{description}</Card.Description>
          <Card.Title>{provider.label}</Card.Title>
        </div>
        <Bot size={18} aria-hidden="true" />
      </Card.Header>
      <Card.Content className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-provider-summary">
          <span>{detail}</span>
          <StatusChip tone={readHealthTone(provider.health)}>{provider.health}</StatusChip>
        </div>
        {typeof provider.externalApiKeyConfigured === "boolean" ? (
          <div className="skfiy-dashboard-inline-list">
            <StatusChip tone={provider.externalApiKeyConfigured ? "success" : "warning"}>
              {provider.externalApiKeyConfigured ? "api key configured" : "api key missing"}
            </StatusChip>
            {typeof provider.endpointConfigured === "boolean" ? (
              <StatusChip tone={provider.endpointConfigured ? "success" : "warning"}>
                {provider.endpointConfigured ? "endpoint configured" : "endpoint missing"}
              </StatusChip>
            ) : null}
          </div>
        ) : null}
      </Card.Content>
    </Card.Root>
  );
}

function AssistantProviderStateItem({
  provider
}: {
  provider: DashboardAssistantProviderStatus;
}) {
  const resolvedBinaryPath = provider.resolvedBinaryPath && provider.resolvedBinaryPath !== provider.binaryPath
    ? provider.resolvedBinaryPath
    : undefined;

  return (
    <div className="skfiy-dashboard-assistant-provider-item">
      <div className="skfiy-dashboard-assistant-provider-heading">
        <div>
          <h3>{provider.label}</h3>
          <span>{provider.id}</span>
        </div>
        <StatusChip tone={provider.selected ? "success" : "neutral"}>
          {provider.selected ? "selected" : "standby"}
        </StatusChip>
      </div>
      <div className="skfiy-dashboard-inline-list">
        <StatusChip tone={readAssistantReadinessTone(provider.readiness)}>
          readiness {provider.readiness}
        </StatusChip>
        <StatusChip tone={provider.configured ? "success" : "warning"}>
          {provider.configured ? "configured" : "unconfigured"}
        </StatusChip>
        <StatusChip tone="neutral">source {provider.binarySource}</StatusChip>
      </div>
      <div className="skfiy-dashboard-key-value">
        <span>Binary</span>
        <strong>{provider.binaryPath ?? "not configured"}</strong>
        {resolvedBinaryPath ? (
          <>
            <span>Resolved</span>
            <strong>{resolvedBinaryPath}</strong>
          </>
        ) : null}
      </div>
      {provider.lastError ? (
        <p className="skfiy-dashboard-muted-message">{provider.lastError}</p>
      ) : null}
    </div>
  );
}

function readProviderDetail(provider: DashboardProviderSummary): string {
  if (provider.detail) {
    return provider.detail;
  }
  if (typeof provider.endpointConfigured === "boolean") {
    return provider.endpointConfigured ? "endpoint configured" : "endpoint missing";
  }

  return provider.endpoint ?? provider.binaryPath ?? provider.mode;
}

function readPlannerProviderSettingsDetail(planner: DashboardProviderSettingsPlanner): string {
  if (planner.mode === "disabled") {
    return "Computer Use Planner is disabled.";
  }

  if (planner.mode === "external-cua") {
    if (planner.externalEndpoint && planner.externalApiKeyConfigured) {
      return "External CUA endpoint and API key are configured.";
    }
    if (planner.externalEndpoint) {
      return "External CUA endpoint is configured; API key is missing.";
    }
    return "External CUA endpoint is missing.";
  }

  return "Local deterministic planner is selected for Computer Use.";
}

function readHealthTone(health: string): Tone {
  if (health === "available") {
    return "success";
  }
  if (health === "unavailable") {
    return "danger";
  }

  return "warning";
}

function readAssistantReadinessTone(readiness: string): Tone {
  if (readiness === "chat-ready") {
    return "success";
  }
  if (
    readiness === "unavailable"
    || readiness === "unconfigured"
    || readiness === "version-check-failed"
    || readiness === "auth-or-permission-blocked"
  ) {
    return "danger";
  }

  return "warning";
}

function readPlannerProviderMode(value: unknown): DashboardPlannerProviderMode {
  return value === "external-cua" || value === "disabled"
    ? value
    : "local-deterministic";
}

function readPlannerProviderEndpoint(planner: DashboardProviderSettingsPlanner): string {
  return planner.externalEndpoint ?? planner.endpoint ?? "";
}

function formatGeneratedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "unknown";
  }
  return date.toLocaleString();
}
