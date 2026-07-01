import type {
  DashboardChromeAccessRecoveryRequest,
  DashboardChromeHostPolicyActionRequest,
  DashboardChromeHostPolicyResponse,
  DashboardProviderSettingsResponse,
  DashboardSnapshot
} from "./contracts";

export async function fetchDashboardSnapshot(): Promise<DashboardSnapshot> {
  return fetchDashboardJson<DashboardSnapshot>(
    "/snapshot.json",
    "Snapshot request failed",
    { cache: "no-store" }
  );
}

export async function postChromeAccessRecovery(
  request: DashboardChromeAccessRecoveryRequest
): Promise<Record<string, unknown>> {
  return fetchDashboardJson<Record<string, unknown>>(
    "/api/chrome-control-action",
    "Chrome access recovery failed",
    {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(request)
    }
  );
}

export async function fetchChromeHostPolicy(): Promise<DashboardChromeHostPolicyResponse> {
  return fetchDashboardJson<DashboardChromeHostPolicyResponse>(
    "/api/chrome-host-policy",
    "Chrome host policy request failed",
    { cache: "no-store" }
  );
}

export async function postChromeHostPolicyAction(
  request: DashboardChromeHostPolicyActionRequest
): Promise<DashboardChromeHostPolicyResponse> {
  return fetchDashboardJson<DashboardChromeHostPolicyResponse>(
    "/api/chrome-host-policy",
    "Chrome host policy request failed",
    {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(request)
    }
  );
}

export async function fetchProviderSettings(): Promise<DashboardProviderSettingsResponse> {
  return fetchDashboardJson<DashboardProviderSettingsResponse>(
    "/api/provider-settings",
    "Provider settings request failed",
    { cache: "no-store" }
  );
}

async function fetchDashboardJson<T>(
  url: string,
  fallbackMessage: string,
  init: RequestInit
): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json() as Record<string, unknown>;

  if (!response.ok) {
    throw new Error(readDashboardApiError(payload) ?? `${fallbackMessage} with HTTP ${response.status}.`);
  }

  return payload as T;
}

function readDashboardApiError(payload: Record<string, unknown>): string | undefined {
  const error = payload.error;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" ? message : undefined;
  }

  return undefined;
}
