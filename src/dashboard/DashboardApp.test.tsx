import { act, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardApp } from "./DashboardApp";
import type {
  DashboardProviderSettingsResponse,
  DashboardSnapshot
} from "./contracts";

const EXTENSION_ID = "plcpkkhlcacihjfohlojdknnkademlno";
const snapshot = createDashboardSnapshotFixture();

describe("DashboardApp", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders snapshot-backed dashboard content before provider health finishes loading", async () => {
    let resolveProviderSettings: (value: DashboardProviderSettingsResponse) => void = () => {};
    const providerSettingsPromise = new Promise<DashboardProviderSettingsResponse>((resolve) => {
      resolveProviderSettings = resolve;
    });
    const loadProviderSettings = vi.fn(() => providerSettingsPromise);

    render(<DashboardApp
      loadProviderSettings={loadProviderSettings}
      loadSnapshot={vi.fn(async () => snapshot)}
    />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1, name: "skfiy" })).toBeInTheDocument();
    });
    expect(screen.getByText("Loading assistant provider health.")).toBeInTheDocument();

    await act(async () => {
      resolveProviderSettings(createProviderSettingsPayload());
      await providerSettingsPromise;
    });

    await waitFor(() => {
      expect(screen.getByText("Computer Use Planner")).toBeInTheDocument();
    });
  });

  it("keeps the default dashboard scan path focused on chat, browser context, and user action", async () => {
    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload())}
      loadSnapshot={vi.fn(async () => snapshot)}
    />);

    const overview = await screen.findByRole("region", { name: "Operator workspace" });
    expect(within(overview).getByRole("heading", { name: "Chat readiness" })).toBeInTheDocument();
    expect(within(overview).getByRole("heading", { name: "Browser Context" })).toBeInTheDocument();
    expect(within(overview).getByRole("heading", { name: "Waiting on you" })).toBeInTheDocument();
  });

  it("shows planner status without a fake dashboard write form", async () => {
    const currentProviderSettings = createProviderSettingsPayload({
      mode: "local-deterministic",
      externalApiKeyConfigured: false
    });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/snapshot.json") {
        return createJsonResponse(snapshot);
      }
      if (url === "/api/provider-settings") {
        return createJsonResponse(currentProviderSettings);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<DashboardApp />);

    const planner = await screen.findByRole("region", { name: "Computer Use Planner" });
    await waitFor(() => {
      expect(within(planner).getByText("local-deterministic")).toBeInTheDocument();
    });
    expect(within(planner).getByText("api key missing")).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Computer Use Planner settings" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save planner settings" })).not.toBeInTheDocument();

    const providerSettingsCalls = fetchMock.mock.calls.filter(([input]) => (
      String(input) === "/api/provider-settings"
    ));
    expect(providerSettingsCalls.every(([, init]) => init?.method !== "POST")).toBe(true);
  });

});

function createDashboardSnapshotFixture({
  currentTurn = {},
  extension = {}
}: {
  currentTurn?: Record<string, unknown>;
  extension?: Record<string, unknown>;
} = {}): DashboardSnapshot {
  return {
    schemaVersion: 1,
    generatedAt: "2026-06-22T08:00:00.000Z",
    descriptor: {
      schemaVersion: 1,
      bind: { host: "127.0.0.1", port: 52363 },
      url: "http://127.0.0.1:52363/",
      auth: { mode: "optional-token", tokenPrinted: false }
    },
    runtimeHealth: {
      app: { state: "installed" },
      helper: { state: "installed" },
      dashboard: { state: "running", url: "http://127.0.0.1:52363/" },
      extension: {
        state: "connected",
        liveConnection: "connected",
        extensionIds: [EXTENSION_ID],
        pageControl: {
          state: "ready",
          activeTab: { host: "127.0.0.1:52363", tabId: 42, scheme: "http" },
          contentScript: { state: "loaded" },
          capabilities: {
            domActions: true,
            observe: true,
            click: true,
            fill: true,
            submit: true,
            scroll: true,
            screenshot: "background_required"
          }
        },
        browserContext: {
          state: "ready",
          source: "runtime-health",
          url: "http://127.0.0.1:52363/dashboard",
          title: "skfiy Dashboard",
          reason: "Current Chrome page context is ready."
        },
        ...extension
      },
      nativeHost: { state: "installed" },
      desktopSession: { state: "controllable" },
      cli: { state: "installed" }
    },
    permissions: {
      screenRecording: "granted",
      accessibility: "granted",
      finderAutomation: "granted"
    },
    currentTurn: {
      state: "idle",
      latestMessage: "你好，我在。",
      ...currentTurn
    },
    replay: {
      state: "empty",
      actionCount: 0
    },
    longHorizon: {
      state: "observing",
      session: "money-run"
    },
    alerts: [],
    providers: {
      assistant: {
        provider: "assistant",
        mode: "codex",
        label: "Codex",
        health: "available",
        detail: "Codex assistant is selected."
      }
    }
  };
}

function createProviderSettingsPayload(planner: {
  mode?: "local-deterministic" | "external-cua" | "disabled";
  externalProviderLabel?: string;
  externalEndpoint?: string;
  externalApiKeyConfigured?: boolean;
} = {}): DashboardProviderSettingsResponse {
  const mode = planner.mode ?? "external-cua";
  const plannerSettings = {
    mode,
    externalProviderLabel: planner.externalProviderLabel ?? (
      mode === "external-cua" ? "OpenAI CUA" : "External CUA"
    ),
    externalEndpoint: planner.externalEndpoint ?? (
      mode === "external-cua" ? "https://cua.example.test/plan" : undefined
    ),
    externalApiKeyConfigured: planner.externalApiKeyConfigured ?? false
  };

  return {
    schemaVersion: 1,
    command: "dashboard provider settings",
    generatedAt: "2026-06-22T08:00:01.000Z",
    source: "dashboard",
    plannedMutation: false,
    executesSystemMutation: false,
    result: "ok",
    providers: {
      assistant: {
        provider: "assistant",
        mode: "codex",
        label: "Codex",
        health: "available",
        configured: true,
        readiness: "chat-ready",
        selectedProvider: "codex",
        timeoutMs: 45_000,
        lastHealthAt: "2026-06-22T08:00:01.000Z",
        providers: []
      },
      planner: {
        provider: "planner",
        mode: plannerSettings.mode,
        label: plannerSettings.externalProviderLabel,
        health: plannerSettings.mode === "disabled" ? "unavailable" : "available",
        endpoint: plannerSettings.externalEndpoint,
        externalProviderLabel: plannerSettings.externalProviderLabel,
        externalEndpoint: plannerSettings.externalEndpoint,
        externalApiKeyConfigured: plannerSettings.externalApiKeyConfigured
      }
    }
  };
}

function createJsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8"
    }
  });
}
