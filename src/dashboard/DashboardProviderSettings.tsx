import { Bot, TriangleAlert } from "lucide-react";
import type {
  DashboardAssistantProviderStatus,
  DashboardProviderSettingsAssistant,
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
  const lastHealthDate = new Date(assistant?.lastHealthAt ?? "");
  const lastHealthAt = Number.isNaN(lastHealthDate.getTime()) ? "unknown" : lastHealthDate.toLocaleString();

  return (
    <div
      aria-label="Assistant provider health"
      className="skfiy-dashboard-card skfiy-dashboard-assistant-provider-card card"
      data-variant="secondary"
      role="region"
    >
      <div className="skfiy-dashboard-card-header">
        <div>
          <p className="card__description">Assistant settings</p>
          <h3 className="card__title">Assistant providers</h3>
        </div>
        <Bot size={18} aria-hidden="true" />
      </div>
      <div className="skfiy-dashboard-card-content">
        <div className="skfiy-dashboard-inline-list" aria-label="Assistant provider settings status">
          <StatusChip tone={readHealthTone(assistant?.health ?? "unknown")}>
            {assistant?.health ?? (isLoading ? "loading settings" : "unknown")}
          </StatusChip>
          <StatusChip tone={assistant?.selectedProvider ? "success" : "warning"}>
            selected {assistant?.selectedProvider ?? "unknown"}
          </StatusChip>
          <StatusChip tone="neutral">timeout {assistant?.timeoutMs ?? 0}ms</StatusChip>
          <StatusChip tone="neutral">last health {lastHealthAt}</StatusChip>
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
          <div className="skfiy-dashboard-error skfiy-dashboard-provider-message" role="alert">
            <TriangleAlert size={16} aria-hidden="true" />
            {error}
          </div>
        ) : null}
      </div>
    </div>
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
