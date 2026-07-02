import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DashboardApp } from "./DashboardApp";
import type {
  DashboardProviderSettingsResponse,
  DashboardSnapshot
} from "./contracts";

const EXTENSION_ID = "plcpkkhlcacihjfohlojdknnkademlno";
const snapshot = createDashboardSnapshotFixture();

describe("DashboardApp", () => {
  it("keeps the default dashboard scan path focused on chat, browser context, and user action", async () => {
    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload())}
      loadSnapshot={vi.fn(async () => snapshot)}
    />);

    const overview = await screen.findByRole("region", { name: "Operator workspace" });
    expect(within(overview).getByRole("heading", { name: "Chat readiness" })).toBeInTheDocument();
    expect(within(overview).getByRole("heading", { name: "Browser Context" })).toBeInTheDocument();
    expect(within(overview).getByRole("heading", { name: "Waiting on you" })).toBeInTheDocument();
    expect(within(overview).getByText("Codex")).toBeInTheDocument();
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
    alerts: []
  };
}

function createProviderSettingsPayload(): DashboardProviderSettingsResponse {
  return {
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
        mode: "external-cua",
        label: "OpenAI CUA",
        health: "available",
        endpoint: "https://cua.example.test/plan",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: false
      }
    }
  };
}
