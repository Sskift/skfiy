import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DashboardSnapshotEventHandlers } from "./api";
import { DashboardApp } from "./DashboardApp";
import { createFirstRunReadinessSnapshot } from "../shared/first-run-readiness";
import type {
  DashboardEvidenceSummary,
  DashboardOperatorEvidencePayload,
  DashboardPersonalMemoryActionRequest,
  DashboardPersonalMemoryActionResponse,
  DashboardPersonalSkillActionResponse,
  DashboardProviderSettingsResponse,
  DashboardSnapshot
} from "./contracts";

const snapshot: DashboardSnapshot = {
  schemaVersion: 1,
  generatedAt: "2026-06-22T08:00:00.000Z",
  descriptor: {
    schemaVersion: 1,
    bind: { host: "127.0.0.1", port: 52363 },
    url: "http://127.0.0.1:52363/",
    auth: { mode: "optional-token", tokenPrinted: false },
    updates: { transport: "sse", scope: "local-http" },
    eventStore: { mode: "append-only", requiredForExecution: false },
    panels: [
      {
        id: "runtime-health",
        title: "Runtime health",
        signals: ["app", "helper", "dashboard"],
        actions: []
      },
      {
        id: "app-policy",
        title: "App policy",
        signals: ["app-allow-ask-deny", "chrome-host-allow-ask-deny"],
        actions: ["show-chrome-host-policy", "set-chrome-host-policy", "reset-chrome-host-policy"]
      }
    ]
  },
  runtimeHealth: {
    package: { version: "0.1.0" },
    app: { state: "installed" },
    helper: { state: "installed" },
    dashboard: { state: "running", url: "http://127.0.0.1:52363/", pid: 4242, uptimeSeconds: 37 },
    extension: {
      state: "connected",
      liveConnection: "connected",
      extensionIds: ["plcpkkhlcacihjfohlojdknnkademlno"],
      tabDiscovery: {
        result: "verified",
        discoveryMode: "chrome-apple-events",
        tabs: [{ id: 42, host: "127.0.0.1:52363" }]
      },
      hostPolicy: {
        schemaVersion: 1,
        state: "configured",
        source: "/Users/tester/Library/Application Support/skfiy/chrome-host-policy.json",
        path: "/Users/tester/Library/Application Support/skfiy/chrome-host-policy.json",
        updatedAt: "2026-07-08T10:00:00.000Z",
        reason: "Chrome host policy loaded from disk.",
        policy: {
          defaultMode: "ask",
          allowedHosts: ["127.0.0.1"],
          currentTurnAllowedHosts: ["turn.example"],
          blockedHosts: ["blocked.example"]
        },
        entries: [
          { decision: "allow", scope: "always", host: "127.0.0.1" },
          { decision: "allow", scope: "current-turn", host: "turn.example" },
          { decision: "block", scope: "host", host: "blocked.example" }
        ]
      },
      pageControl: {
        state: "ready",
        capable: true,
        nextAction: "Use pageControl actions.",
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
        observedAt: "2026-06-22T07:59:58.000Z",
        reason: "Current Chrome page context is ready."
      }
    },
    nativeHost: { state: "installed" },
    desktopSession: { state: "controllable" },
    cli: { state: "installed" }
  },
  operatorReadiness: {
    state: "blocked",
    commandSurface: {
      state: "ready"
    },
    extensionReadiness: {
      state: "blocked"
    },
    packagedBinary: {
      state: "ready",
      signingState: "unsigned"
    },
    appReadiness: {
      chrome: {
        app: "Chrome",
        state: "blocked",
        source: "runtime",
        reason: "Chrome Native Messaging host manifest is not installed."
      },
      finder: {
        app: "Finder",
        state: "blocked",
        source: "finder-smoke",
        reason: "Finder Automation has not been proven because desktop preflight is blocked."
      },
      ghostty: {
        app: "Ghostty",
        state: "needs-evidence",
        source: "smoke-missing",
        reason: "No fresh Ghostty smoke artifact has been recorded."
      }
    },
    recentSmokeEvidence: {
      state: "needs-evidence",
      requiredTargets: ["chrome", "cli"],
      recentPassedTargets: ["dashboard"],
      missingTargets: ["chrome", "cli"],
      unsupportedTargets: ["voice"],
      unsupportedPassedTargets: ["voice"]
    }
  },
  firstRunReadiness: createFirstRunReadinessSnapshot({
    providerReadiness: "chat-ready",
    permissions: {
      screenRecording: "granted",
      accessibility: "granted"
    },
    desktopSession: { state: "controllable" },
    finderAutomation: { state: "proven-by-test" },
    chrome: {
      nativeHostState: "installed",
      liveConnectionState: "connected",
      browserContext: { state: "ready" }
    }
  }),
  permissions: {
    screenRecording: "granted",
    accessibility: "granted",
    finderAutomation: "granted"
  },
  currentTurn: {
    state: "idle",
    latestMessage: "你好，我在。"
  },
  replay: {
    state: "empty",
    actionCount: 0
  },
  smokeEvidence: {
    artifacts: [
      { target: "chrome", result: "passed" },
      { target: "dashboard", result: "passed" }
    ]
  },
  dogfoodRelease: {
    state: "waiting-for-dogfood",
    releaseDrift: {
      state: "behind-head",
      releaseCommitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      currentHeadCommitSha: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    },
    cohort: {
      state: "present",
      acceptedReportCount: 1,
      distinctRealTesterCount: 1,
      ready: false,
      passedReady: false
    }
  },
  longHorizon: {
    state: "observing",
    session: "money-run"
  },
  automation: {
    schemaVersion: 1,
    generatedAt: "2026-06-25T10:00:00.000Z",
    activeCount: 1,
    attentionCount: 0,
    schedulerInactiveCount: 0,
    scheduler: {
      state: "active",
      scope: "app-process",
      owner: "skfiy",
      activeTimerCount: 1,
      startedAt: "2026-06-25T09:50:00.000Z",
      mutatesSession: false
    },
    monitors: [
      {
        id: "tmux-session:money-run-goal",
        kind: "tmux-session",
        label: "money-run goal",
        enabled: true,
        intervalMs: 600_000,
        sessionName: "money-run-goal",
        status: "observing",
        checkCount: 3,
        lastCheckedAt: "2026-06-25T09:59:00.000Z",
        nextCheckAt: "2026-06-25T10:09:00.000Z",
        lastResult: "observing",
        lastResultAt: "2026-06-25T09:59:00.000Z",
        observedSession: "money-run-goal",
        schedulerState: "active",
        schedulerScope: "app-process",
        mutatesSession: false,
        lastSummary: "money-run-goal has 1 window, 1 pane, and no obvious block markers.",
        runs: [
          {
            id: "tmux-session:money-run-goal:run:3",
            monitorId: "tmux-session:money-run-goal",
            trigger: "scheduled",
            status: "completed",
            startedAt: "2026-06-25T09:58:59.000Z",
            completedAt: "2026-06-25T09:59:00.000Z",
            currentStep: "complete",
            latestVerification: "Bounded tmux observation passed.",
            nextAction: "Wait for the next scheduled check.",
            timeline: [
              {
                id: "tmux-session:money-run-goal:run:3:event:1",
                at: "2026-06-25T09:58:59.000Z",
                status: "running",
                step: "observe_session",
                detail: "Started bounded read-only observation."
              },
              {
                id: "tmux-session:money-run-goal:run:3:event:2",
                at: "2026-06-25T09:59:00.000Z",
                status: "completed",
                step: "complete",
                detail: "Bounded tmux observation passed."
              }
            ]
          }
        ]
      }
    ]
  },
  alerts: [
    {
      code: "screen-recording-missing",
      severity: "warning",
      message: "Screen Recording is not granted."
    }
  ],
  providers: {
    assistant: {
      provider: "assistant",
      mode: "codex",
      label: "Codex",
      health: "available",
      detail: "Codex assistant is selected."
    },
    planner: {
      provider: "planner",
      mode: "external-cua",
      label: "OpenAI CUA",
      health: "available",
      detail: "External CUA endpoint and API key are configured.",
      endpointConfigured: true,
      externalApiKeyConfigured: true
    }
  },
  personalMemory: {
    userEntryCount: 1,
    agentEntryCount: 1,
    sessionCount: 2,
    latestUpdatedAt: "2026-07-07T10:00:00.000Z",
    usage: {
      user: {
        usedChars: 37,
        limitChars: 1_375,
        percent: 2
      },
      agent: {
        usedChars: 66,
        limitChars: 2_200,
        percent: 3
      }
    },
    recentUserEntries: ["User prefers concise Chinese updates."],
    recentAgentEntries: ["For dashboard work, prefer dense Obsidian-like knowledge surfaces."],
    pendingWriteCount: 2,
    pendingWrites: [
      {
        id: "pmw-approve",
        createdAt: "2026-06-24T05:00:00.000Z",
        source: "post-turn-review",
        action: "add",
        target: "user",
        content: "User wants memory writes reviewed before becoming durable."
      },
      {
        id: "pmw-reject",
        createdAt: "2026-06-24T05:01:00.000Z",
        source: "post-turn-review",
        action: "add",
        target: "agent",
        content: "Use pending review before changing durable operating notes."
      }
    ],
    personalSkills: [
      {
        id: "communication-style",
        kind: "communication",
        label: "Concise Chinese progress updates",
        description: "User prefers short Chinese progress updates.",
        promptHint: "Use concise Chinese progress updates.",
        evidenceCount: 2,
        evidence: ["User prefers concise Chinese updates."]
      },
      {
        id: "dashboard-knowledge-surface",
        kind: "dashboard",
        label: "Obsidian-style knowledge dashboard",
        description: "User wants dashboard work to feel like a linked local knowledge surface.",
        promptHint: "Favor linked memory, sessions, skills, and graph/canvas evidence over control-plane panels.",
        evidenceCount: 2,
        evidence: ["For dashboard work, prefer dense Obsidian-like knowledge surfaces."]
      }
    ],
    workingProfile: {
      label: "Working profile",
      source: "derived-local-memory",
      portability: "plain-text",
      summary: "Portable skfiy working profile: Concise Chinese progress updates; Obsidian-style knowledge dashboard.",
      habits: [
        "Use concise Chinese progress updates.",
        "Favor linked memory, sessions, skills, and graph/canvas evidence over control-plane panels."
      ],
      evidence: [
        "User prefers concise Chinese updates.",
        "For dashboard work, prefer dense Obsidian-like knowledge surfaces."
      ],
      memoryEntryCount: 2,
      sessionCount: 2,
      skillCount: 2
    },
    recentSessions: [
      {
        createdAt: "2026-07-07T10:00:00.000Z",
        providerLabel: "Codex",
        userInput: "Summarize current dashboard state.",
        recallBasis: "matched terms: dashboard; score: 1",
        browserTitle: "skfiy Dashboard"
      },
      {
        createdAt: "2026-07-07T09:55:00.000Z",
        providerLabel: "Hermes",
        userInput: "以后进度更新短一点",
        recallBasis: "matched terms: concise, updates; score: 2"
      }
    ],
    memoryJournal: [
      {
        id: "pmj-20260707T100000000Z-1",
        createdAt: "2026-07-07T10:00:00.000Z",
        source: "post-turn-review",
        stage: "durable",
        turnId: "turn-1",
        providerLabel: "Codex",
        userInput: "Summarize current dashboard state.",
        action: "add",
        target: "user",
        content: "User prefers concise Chinese updates."
      },
      {
        id: "pmj-20260707T100500000Z-1",
        createdAt: "2026-07-07T10:05:00.000Z",
        source: "post-turn-review",
        stage: "pending",
        turnId: "turn-2",
        providerLabel: "Hermes",
        userInput: "以后带验证证据",
        action: "replace",
        target: "user",
        previousContent: "User prefers concise Chinese updates.",
        content: "User prefers concise Chinese-first progress updates with verification evidence."
      }
    ]
  }
};

describe("DashboardApp", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a user-control dashboard from the skfiy snapshot contract", async () => {
    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => snapshot)}
    />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1, name: "skfiy" })).toBeInTheDocument();
    });

    const navigation = screen.getByRole("navigation", { name: "skfiy dashboard navigation" });
    expect(within(navigation).getByRole("link", { name: "Overview" })).toBeInTheDocument();
    expect(within(navigation).getByRole("link", { name: "Agent" })).toBeInTheDocument();
    expect(within(navigation).getByRole("link", { name: "Memory" })).toBeInTheDocument();
    expect(within(navigation).getByRole("link", { name: "Graph" })).toBeInTheDocument();
    expect(within(navigation).getByRole("link", { name: "Tools" })).toBeInTheDocument();
    expect(within(navigation).getByRole("link", { name: "Browser Context" })).toBeInTheDocument();
    expect(within(navigation).getByRole("link", { name: "Activity" })).toBeInTheDocument();
    expect(within(navigation).getByRole("link", { name: "Next action" })).toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "skfiy agent workspace" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Operator workspace" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Background Agent" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Memory" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Knowledge graph" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Agent tools" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Browser" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Activity" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Next action" })).toBeInTheDocument();

    const overview = screen.getByRole("region", { name: "Operator workspace" });
    expect(within(overview).getByRole("heading", { name: "Chat readiness" })).toBeInTheDocument();
    expect(within(overview).getByRole("heading", { name: "Browser Context" })).toBeInTheDocument();
    expect(within(overview).getByRole("heading", { name: "Waiting on you" })).toBeInTheDocument();
    const firstRunReadiness = within(overview).getByRole("region", {
      name: "First-run readiness"
    });
    expect(within(firstRunReadiness).getByText("chat ready")).toBeInTheDocument();
    expect(within(firstRunReadiness).getByText("Computer Use ready")).toBeInTheDocument();
    expect(within(firstRunReadiness).getByRole("list", {
      name: "First-run readiness steps"
    })).toBeInTheDocument();
    expect(within(overview).getByText("Codex")).toBeInTheDocument();
    expect(within(overview).getByText("skfiy Dashboard")).toBeInTheDocument();
    expect(within(overview).getByText("Grant Screen Recording")).toBeInTheDocument();
    expect(within(overview).queryByRole("img", { name: "Readiness radar chart" })).not.toBeInTheDocument();
    expect(within(overview).queryByRole("img", { name: "Agent runtime flow chart" })).not.toBeInTheDocument();
    expect(within(overview).queryByText("release behind-head")).not.toBeInTheDocument();
    const commandCenter = screen.getByRole("region", { name: "Agent workspace" });
    expect(within(commandCenter).getByText("Background Agent workspace")).toBeInTheDocument();
    expect(within(commandCenter).getByRole("img", { name: "Readiness radar chart" })).toBeInTheDocument();
    expect(within(commandCenter).getByRole("img", { name: "Agent runtime flow chart" })).toBeInTheDocument();
    expect(within(commandCenter).getByRole("img", { name: "Activity bar chart" })).toBeInTheDocument();
    expect(within(commandCenter).getByRole("progressbar", { name: "Operational confidence" })).toBeInTheDocument();
    expect(within(commandCenter).getByRole("progressbar", { name: "Browser context" })).toBeInTheDocument();
    expect(within(commandCenter).getByRole("progressbar", { name: "Route outcome" })).toBeInTheDocument();
    const graph = screen.getByRole("region", { name: "Knowledge graph" });
    expect(overview.compareDocumentPosition(commandCenter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(commandCenter.compareDocumentPosition(graph) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const provider = screen.getByRole("region", { name: "Background Agent" });
    expect(within(provider).getByText("assistant · codex")).toBeInTheDocument();
    expect(within(provider).queryByText("planner · external-cua")).not.toBeInTheDocument();
    expect(within(provider).queryByRole("form", { name: "Computer Use Planner settings" })).not.toBeInTheDocument();
    expect(within(provider).getByRole("heading", { name: "Prompt stack" })).toBeInTheDocument();

    const assistantHealth = within(provider).getByRole("region", { name: "Assistant provider health" });
    expect(within(assistantHealth).getByText("selected codex")).toBeInTheDocument();
    expect(within(assistantHealth).getByText("timeout 45000ms")).toBeInTheDocument();
    expect(within(assistantHealth).getByRole("heading", { name: "Codex" })).toBeInTheDocument();
    expect(within(assistantHealth).getByRole("heading", { name: "Claude Code" })).toBeInTheDocument();
    expect(within(assistantHealth).getByRole("heading", { name: "Hermes" })).toBeInTheDocument();
    expect(within(assistantHealth).getAllByText("readiness chat-ready").length).toBeGreaterThanOrEqual(1);
    expect(within(assistantHealth).getByText("/opt/homebrew/bin/codex")).toBeInTheDocument();
    expect(within(assistantHealth).getByText("source env")).toBeInTheDocument();
    expect(within(assistantHealth).getByText("readiness unavailable")).toBeInTheDocument();
    expect(within(assistantHealth).getByText("missing-claude not found")).toBeInTheDocument();

    const memory = screen.getByRole("region", { name: "Memory" });
    expect(within(memory).getByRole("heading", { name: "Personal memory" })).toBeInTheDocument();
    const userPreferenceList = within(memory).getByRole("list", { name: "User preferences" });
    expect(within(userPreferenceList).getByText("User prefers concise Chinese updates.")).toBeInTheDocument();
    const agentNoteList = within(memory).getByRole("list", { name: "Agent operating notes" });
    expect(within(agentNoteList).getByText(
      "For dashboard work, prefer dense Obsidian-like knowledge surfaces."
    )).toBeInTheDocument();
    expect(within(memory).getByText("user budget 2% - 37/1,375 chars")).toBeInTheDocument();
    expect(within(memory).getByText("agent budget 3% - 66/2,200 chars")).toBeInTheDocument();
    expect(within(memory).getByText("sessions 2")).toBeInTheDocument();
    expect(within(memory).getByText("pending writes 2")).toBeInTheDocument();
    const memoryLayers = within(memory).getByRole("list", { name: "Memory layers" });
    expect(within(memoryLayers).getByText("Durable profile")).toBeInTheDocument();
    expect(within(memoryLayers).getByText("Session recall")).toBeInTheDocument();
    expect(within(memoryLayers).getByText("Current-turn context")).toBeInTheDocument();
    expect(within(memoryLayers).getByText("Not persisted as durable memory")).toBeInTheDocument();
    expect(within(memory).getByRole("heading", { name: "Pending memory writes" })).toBeInTheDocument();
    expect(within(memory).getByText("User wants memory writes reviewed before becoming durable.")).toBeInTheDocument();
    expect(within(memory).getByRole("heading", { name: "Personal skill cards" })).toBeInTheDocument();
    expect(within(memory).getByText("Concise Chinese progress updates")).toBeInTheDocument();
    expect(within(memory).getByText("Obsidian-style knowledge dashboard")).toBeInTheDocument();
    expect(within(memory).getByRole("heading", { name: "Working profile" })).toBeInTheDocument();
    expect(within(memory).getByText(
      "Portable skfiy working profile: Concise Chinese progress updates; Obsidian-style knowledge dashboard."
    )).toBeInTheDocument();
    expect(within(memory).getByText("plain-text")).toBeInTheDocument();
    const communicationEvidence = within(memory).getByRole("list", {
      name: "Evidence for Concise Chinese progress updates"
    });
    expect(within(communicationEvidence).getByText("User prefers concise Chinese updates.")).toBeInTheDocument();
    const dashboardEvidence = within(memory).getByRole("list", {
      name: "Evidence for Obsidian-style knowledge dashboard"
    });
    expect(within(dashboardEvidence).getByText(
      "For dashboard work, prefer dense Obsidian-like knowledge surfaces."
    )).toBeInTheDocument();
    expect(within(memory).getByRole("heading", { name: "Memory evolution" })).toBeInTheDocument();
    const memoryEvolution = within(memory).getByRole("list", { name: "Memory evolution trail" });
    expect(within(memoryEvolution).getByText("Turn turn-2 · Hermes · pending")).toBeInTheDocument();
    expect(within(memoryEvolution).getByText("replace user memory")).toBeInTheDocument();
    expect(within(memoryEvolution).getByText("from User prefers concise Chinese updates.")).toBeInTheDocument();
    expect(within(memoryEvolution).getByText(
      "to User prefers concise Chinese-first progress updates with verification evidence."
    )).toBeInTheDocument();
    expect(within(memoryEvolution).getAllByText(
      "reason: Legacy learning receipt recorded after a user-visible turn."
    )).toHaveLength(2);
    expect(within(memory).getByRole("heading", { name: "Recent session recall" })).toBeInTheDocument();
    expect(within(memory).getByText("Codex · skfiy Dashboard")).toBeInTheDocument();
    expect(within(memory).getByText("Summarize current dashboard state.")).toBeInTheDocument();
    expect(within(memory).getByText("Hermes")).toBeInTheDocument();
    expect(within(memory).getByText("以后进度更新短一点")).toBeInTheDocument();
    const sessionRecall = within(memory).getByRole("list", { name: "Recent session recall" });
    expect(within(sessionRecall).getAllByText("recalls context -> Codex")).toHaveLength(2);
    expect(within(sessionRecall).getAllByText("volatile session recall")).toHaveLength(2);
    expect(within(sessionRecall).getByText("Recall basis: matched terms: dashboard; score: 1")).toBeInTheDocument();
    expect(within(sessionRecall).getByText("Recall basis: matched terms: concise, updates; score: 2")).toBeInTheDocument();

    expect(within(graph).getAllByText("User preferences").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText(/2% - 37\/1,375 chars/u).length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("Latest session").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("Recent session 2").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("Codex").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("Browser Context").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("Computer Use").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("Concise Chinese progress updates").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("Obsidian-style knowledge dashboard").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("Working profile").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("Pending user memory").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("injects prompt").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("guides prompt").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("stages").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("awaits approval").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("travels with prompt").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("recalls context").length).toBeGreaterThan(0);
    expect(within(graph).getByRole("list", { name: "Vault notes" })).toBeInTheDocument();
    expect(within(graph).getByText("User preferences.md")).toBeInTheDocument();
    expect(within(graph).getByText("Recent session 2.md")).toBeInTheDocument();
    expect(within(graph).getAllByText(/Recall basis: matched terms:/u).length).toBeGreaterThan(0);
    fireEvent.click(within(graph).getByRole("button", { name: "Open note User preferences.md" }));
    const focusedNote = within(graph).getByRole("region", { name: "Focused note" });
    expect(within(focusedNote).getByRole("heading", { name: "User preferences.md" })).toBeInTheDocument();
    expect(within(focusedNote).getByText(/2% - 37\/1,375 chars/u)).toBeInTheDocument();
    expect(within(focusedNote).getByText("injects prompt -> Codex")).toBeInTheDocument();

    const computerUse = screen.getByRole("region", { name: "Agent tools" });
    expect(within(computerUse).getByRole("heading", { name: "Computer Use tool" })).toBeInTheDocument();
    expect(within(computerUse).getByRole("heading", { name: "Computer Use Planner settings" })).toBeInTheDocument();
    expect(within(computerUse).getByText("Advanced Computer Use tool-layer planner. Not a Background Agent chat provider.")).toBeInTheDocument();
    expect(within(computerUse).getByText("External CUA endpoint and API key are configured.")).toBeInTheDocument();
    expect(within(computerUse).getAllByText("api key configured").length).toBeGreaterThan(0);
    expect(within(computerUse).getByRole("heading", { name: "Automation monitors" })).toBeInTheDocument();
    expect(within(computerUse).getByText("scheduler active")).toBeInTheDocument();
    expect(within(computerUse).getByText("0 scheduler inactive")).toBeInTheDocument();
    expect(within(computerUse).getByText("app-process scheduler · 1 timer · started 2026-06-25T09:50:00.000Z")).toBeInTheDocument();
    expect(within(computerUse).getByText("money-run goal")).toBeInTheDocument();
    expect(within(computerUse).getByText("observing · every 10m")).toBeInTheDocument();
    expect(within(computerUse).getByText("money-run-goal has 1 window, 1 pane, and no obvious block markers.")).toBeInTheDocument();
    expect(within(computerUse).getByText("session money-run-goal · last result observing · mutates session no")).toBeInTheDocument();
    expect(within(computerUse).getByText("last check 2026-06-25T09:59:00.000Z · next check 2026-06-25T10:09:00.000Z")).toBeInTheDocument();
    expect(within(computerUse).getByText("Definition preview")).toBeInTheDocument();
    expect(within(computerUse).getByText("Read-only tmux supervision; no session mutation.")).toBeInTheDocument();
    expect(within(computerUse).getByText("No macOS permissions requested · approval not required")).toBeInTheDocument();
    expect(within(computerUse).getByRole("heading", { name: "Chrome readiness" })).toBeInTheDocument();
    expect(within(computerUse).getByRole("heading", { name: "Finder readiness" })).toBeInTheDocument();
    expect(within(computerUse).getByRole("heading", { name: "Ghostty readiness" })).toBeInTheDocument();
    expect(within(computerUse).getByText("Chrome Native Messaging host manifest is not installed.")).toBeInTheDocument();
    expect(within(computerUse).getByText("Finder Automation has not been proven because desktop preflight is blocked.")).toBeInTheDocument();
    expect(within(computerUse).getByText("No fresh Ghostty smoke artifact has been recorded.")).toBeInTheDocument();
    expect(within(computerUse).getByText("ignored unsupported smoke: voice")).toBeInTheDocument();
    expect(within(computerUse).getByText("Screen Recording")).toBeInTheDocument();
    expect(provider.compareDocumentPosition(computerUse) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(computerUse.compareDocumentPosition(graph) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const browser = screen.getByRole("region", { name: "Browser" });
    expect(within(browser).getByRole("heading", { name: "Browser control" })).toBeInTheDocument();
    expect(within(browser).getAllByText("127.0.0.1:52363 tab 42").length).toBeGreaterThan(0);
    expect(within(browser).getAllByText("Browser Context").length).toBeGreaterThan(0);
    expect(within(browser).getByText("skfiy Dashboard")).toBeInTheDocument();
    expect(within(browser).getByText("http://127.0.0.1:52363/dashboard")).toBeInTheDocument();
    expect(within(browser).getByText("Current Chrome page context is ready.")).toBeInTheDocument();
    expect(within(browser).getByText("plcpkkhlcacihjfohlojdknnkademlno")).toBeInTheDocument();
    expect(within(browser).getByText("screenshot: background_required")).toBeInTheDocument();
    expect(within(browser).getAllByText("Using Chrome tab fallback").length).toBeGreaterThan(0);
    expect(within(browser).getByText("allow:always:127.0.0.1")).toBeInTheDocument();
    const hostPolicyDetails = within(browser).getByRole("list", { name: "Chrome host policy details" });
    expect(within(hostPolicyDetails).getByText("chrome policy")).toBeInTheDocument();
    expect(within(hostPolicyDetails).getByText("chrome-host-policy.json")).toBeInTheDocument();
    expect(within(hostPolicyDetails).getByText("2026-07-08T10:00:00.000Z")).toBeInTheDocument();
    expect(within(hostPolicyDetails).getByText("always allow")).toBeInTheDocument();
    expect(within(hostPolicyDetails).getByText("127.0.0.1")).toBeInTheDocument();
    expect(within(hostPolicyDetails).getByText("current turn")).toBeInTheDocument();
    expect(within(hostPolicyDetails).getByText("turn.example")).toBeInTheDocument();
    expect(within(hostPolicyDetails).getByText("blocked")).toBeInTheDocument();
    expect(within(hostPolicyDetails).getByText("blocked.example")).toBeInTheDocument();
    expect(within(hostPolicyDetails).getByText("/api/chrome-host-policy")).toBeInTheDocument();
    expect(within(browser).queryByText("/Users/tester/Library/Application Support/skfiy/chrome-host-policy.json"))
      .not.toBeInTheDocument();
    const setupGuide = within(browser).getByRole("region", { name: "Chrome setup guide" });
    expect(within(setupGuide).getByText("derived")).toBeInTheDocument();
    const setupCommands = within(setupGuide).getByRole("list", { name: "Chrome setup command hints" });
    expect(within(setupCommands).getByText("Install host")).toBeInTheDocument();
    expect(within(setupCommands).getByText(
      "skfiy chrome install-host --extension-id plcpkkhlcacihjfohlojdknnkademlno"
    )).toBeInTheDocument();
    expect(within(setupCommands).getByText("npm run smoke:chrome")).toBeInTheDocument();
    expect(within(setupGuide).queryByText(/--output/u)).not.toBeInTheDocument();
    expect(within(setupGuide).queryByText(/\.skfiy-smoke/u)).not.toBeInTheDocument();

    const activity = screen.getByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Activity" })).toBeInTheDocument();
    expect(within(activity).getByRole("heading", { name: "Alerts" })).toBeInTheDocument();
    const alertGroups = within(activity).getByRole("list", { name: "Alert groups" });
    expect(within(alertGroups).getByText("Permissions")).toBeInTheDocument();
    expect(within(alertGroups).getByText("screen-recording-missing")).toBeInTheDocument();
    expect(within(alertGroups).getByText("Screen Recording is not granted.")).toBeInTheDocument();
    expect(within(activity).getByRole("link", { name: "Evidence summary JSON" }))
      .toHaveAttribute("href", "/api/evidence-summary");
    expect(within(activity).getByRole("heading", { name: "Latest blocker" })).toBeInTheDocument();
    expect(within(activity).getByRole("heading", { name: "Runtime evidence" })).toBeInTheDocument();
    expect(within(activity).getByRole("heading", { name: "Operator evidence" })).toBeInTheDocument();
    const operatorEvidenceDetails = within(activity).getByRole("list", { name: "Operator evidence details" });
    expect(within(operatorEvidenceDetails).getByText("endpoint")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("/api/operator-evidence")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("dashboard")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("http://127.0.0.1:52363/")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("bind")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("127.0.0.1:52363")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("token free")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("yes")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("source")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("allowlisted-dashboard-summary")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("readiness")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("blocked")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("route")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("unknown")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("route outcome")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getAllByText("idle").length).toBeGreaterThanOrEqual(2);
    expect(within(operatorEvidenceDetails).getByText("smoke artifacts")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("2")).toBeInTheDocument();
    expect(within(activity).getByRole("link", { name: "Operator evidence JSON" }))
      .toHaveAttribute("href", "/api/operator-evidence");
    expect(within(activity).getByText("release behind-head")).toBeInTheDocument();
    expect(within(activity).getByText("cohort 1/1")).toBeInTheDocument();
    const releaseDetails = within(activity).getByRole("list", { name: "Release gate details" });
    expect(within(releaseDetails).getByText("reports")).toBeInTheDocument();
    expect(within(releaseDetails).getByText("1 accepted / 1 testers")).toBeInTheDocument();
    expect(within(releaseDetails).getByText("drift")).toBeInTheDocument();
    expect(within(releaseDetails).getByText("behind-head aaaaaaa -> bbbbbbb")).toBeInTheDocument();

    const nextAction = screen.getByRole("region", { name: "Next action" });
    expect(within(nextAction).getByRole("heading", { name: "Grant Screen Recording" })).toBeInTheDocument();
    expect(within(nextAction).getByText("Screen Recording is not granted.")).toBeInTheDocument();

    expect(screen.getByLabelText("Dashboard connection: connected")).toBeInTheDocument();
  }, 20_000);

  it("keeps the default dashboard scan path focused on chat, browser context, and user action", async () => {
    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => snapshot)}
    />);

    const overview = await screen.findByRole("region", { name: "Operator workspace" });
    expect(within(overview).getByRole("heading", { name: "Chat readiness" })).toBeInTheDocument();
    expect(within(overview).getByRole("heading", { name: "Browser Context" })).toBeInTheDocument();
    expect(within(overview).getByRole("heading", { name: "Waiting on you" })).toBeInTheDocument();
    expect(within(overview).queryByRole("img", { name: /readiness radar chart/i })).not.toBeInTheDocument();
    expect(within(overview).queryByRole("img", { name: /agent runtime flow chart/i })).not.toBeInTheDocument();
    expect(within(overview).queryByText(/release behind-head/i)).not.toBeInTheDocument();

    expect(screen.getByRole("region", { name: "Activity" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Knowledge graph" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Release gate" })).toBeInTheDocument();
  });

  it("keeps dashboard descriptor tokens out of the React overview", async () => {
    const tokenizedSnapshot: DashboardSnapshot = {
      ...snapshot,
      descriptor: {
        ...snapshot.descriptor,
        url: "http://127.0.0.1:52363/?token=secret-dashboard-token#hidden"
      }
    };

    render(<DashboardApp loadSnapshot={vi.fn(async () => tokenizedSnapshot)} />);

    const overview = await screen.findByRole("region", { name: "Operator workspace" });
    expect(within(overview).getByTitle("127.0.0.1:52363")).toHaveTextContent("127.0.0.1:52363");
    expect(document.body.innerHTML).not.toContain("secret-dashboard-token");
  });

  it("frames Computer Use as an agent tool layer instead of a primary chat surface", async () => {
    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => snapshot)}
    />);

    await screen.findByRole("heading", { level: 1, name: "skfiy" });

    expect(screen.getAllByText("Background Agent workspace").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("heading", { name: "skfiy agent workspace" })).toBeInTheDocument();

    const navigation = screen.getByRole("navigation", { name: "skfiy dashboard navigation" });
    expect(within(navigation).getByRole("link", { name: "Agent" })).toBeInTheDocument();
    expect(within(navigation).getByRole("link", { name: "Tools" })).toBeInTheDocument();
    expect(within(navigation).queryByRole("link", { name: "Computer Use" })).not.toBeInTheDocument();

    const commandCenter = screen.getByRole("region", { name: "Agent workspace" });
    expect(within(commandCenter).getByText("Background Agent workspace")).toBeInTheDocument();
    expect(within(commandCenter).getByText("Tool layer")).toBeInTheDocument();
    expect(within(commandCenter).queryByText("Computer Use")).not.toBeInTheDocument();

    const tools = screen.getByRole("region", { name: "Agent tools" });
    expect(within(tools).getByRole("heading", { name: "Agent tools" })).toBeInTheDocument();
    expect(within(tools).getByRole("heading", { name: "Computer Use tool" })).toBeInTheDocument();
    expect(within(tools).getByRole("heading", { name: "Computer Use Planner settings" })).toBeInTheDocument();
    expect(within(tools).getByText(
      "Permissioned desktop/app-control tool invoked by the selected Background Agent."
    )).toBeInTheDocument();
    expect(within(tools).getByText(
      "Advanced Computer Use tool-layer planner. Not a Background Agent chat provider."
    )).toBeInTheDocument();
    const provider = screen.getByRole("region", { name: "Background Agent" });
    expect(within(provider).queryByRole("heading", { name: "Computer Use Planner settings" })).not.toBeInTheDocument();
  });

  it("applies local snapshot events without a manual refresh", async () => {
    let eventHandlers: DashboardSnapshotEventHandlers | undefined;
    const close = vi.fn();
    const subscribeToSnapshotEvents = vi.fn((handlers: DashboardSnapshotEventHandlers) => {
      eventHandlers = handlers;
      return { close };
    });
    const loadSnapshot = vi.fn(async () => snapshot);

    const { unmount } = render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={loadSnapshot}
      subscribeToSnapshotEvents={subscribeToSnapshotEvents}
    />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getAllByText("你好，我在。").length).toBeGreaterThan(0);
    expect(subscribeToSnapshotEvents).toHaveBeenCalledTimes(1);

    act(() => {
      eventHandlers?.onSnapshot({
        ...snapshot,
        generatedAt: "2026-06-22T08:01:00.000Z",
        currentTurn: {
          state: "running",
          latestMessage: "Live snapshot event applied.",
          command: "stream dashboard snapshot"
        },
        alerts: []
      });
    });

    await waitFor(() => {
      const updatedActivity = screen.getByRole("region", { name: "Activity" });
      expect(within(updatedActivity).getAllByText("Live snapshot event applied.").length).toBeGreaterThan(0);
      expect(within(updatedActivity).getAllByText("stream dashboard snapshot").length).toBeGreaterThan(0);
    });
    expect(loadSnapshot).toHaveBeenCalledTimes(1);

    unmount();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("keeps the dashboard usable when live snapshot events are unavailable", async () => {
    const subscribeToSnapshotEvents = vi.fn(() => {
      throw new Error("EventSource unavailable");
    });

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => snapshot)}
      subscribeToSnapshotEvents={subscribeToSnapshotEvents}
    />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getAllByText("你好，我在。").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Dashboard connection: connected")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(subscribeToSnapshotEvents).toHaveBeenCalledTimes(1);
  });

  it("shows assistant provider, current turn, browser context, and latest blocker", async () => {
    const extension = snapshot.runtimeHealth.extension as Record<string, unknown>;
    const blockedSnapshot: DashboardSnapshot = {
      ...snapshot,
      runtimeHealth: {
        ...snapshot.runtimeHealth,
        extension: {
          ...extension,
          browserContext: {
            state: "blocked_by_chrome_host_permission",
            source: "runtime-health",
            reason: "Chrome host permission missing",
            nextAction: "Grant site access"
          }
        }
      },
      currentTurn: {
        state: "failed",
        latestMessage: "Chrome host permission missing",
        command: "summarize current page"
      }
    };

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => blockedSnapshot)}
    />);

    const overview = await screen.findByRole("region", { name: "Operator workspace" });
    expect(within(overview).getByRole("heading", { name: "Chat readiness" })).toBeInTheDocument();
    expect(within(overview).getAllByText("Codex").length).toBeGreaterThan(0);
    expect(within(overview).getByRole("heading", { name: "Browser Context" })).toBeInTheDocument();
    expect(within(overview).getAllByText("blocked_by_chrome_host_permission").length).toBeGreaterThan(0);
    expect(within(overview).getByRole("heading", { name: "Waiting on you" })).toBeInTheDocument();

    const activity = screen.getByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Latest blocker" })).toBeInTheDocument();
    expect(within(activity).getAllByText("Chrome host permission missing").length).toBeGreaterThan(0);
  });

  it("shows distinct route outcome semantics in Activity", async () => {
    const routeBlockedSnapshot: DashboardSnapshot = {
      ...snapshot,
      currentTurn: {
        state: "blocked",
        route: "ghostty",
        reason: "Ghostty is denied by app policy.",
        denialKind: "app_policy",
        policyKind: "app-policy",
        latestMessage: "Ghostty is denied by app policy.",
        command: "run pwd in Ghostty"
      },
      alerts: []
    };

    render(<DashboardApp loadSnapshot={vi.fn(async () => routeBlockedSnapshot)} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Route outcome" })).toBeInTheDocument();
    expect(within(activity).getAllByText("App policy denied route").length).toBeGreaterThan(0);
    expect(within(activity).getAllByText("app_policy_denied").length).toBeGreaterThan(0);
    expect(within(activity).getByText("state blocked")).toBeInTheDocument();
    expect(within(activity).getByText("route ghostty")).toBeInTheDocument();
    expect(within(activity).getByText("denial app_policy")).toBeInTheDocument();
    expect(within(activity).getByText("policy app-policy")).toBeInTheDocument();
    const operatorEvidenceDetails = within(activity).getByRole("list", { name: "Operator evidence details" });
    expect(within(operatorEvidenceDetails).getByText("route")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("ghostty")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("route outcome")).toBeInTheDocument();
    expect(within(operatorEvidenceDetails).getByText("app_policy_denied")).toBeInTheDocument();

    const graph = screen.getByRole("region", { name: "Knowledge graph" });
    expect(within(graph).getAllByText("App policy denied route").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("denied by app policy").length).toBeGreaterThan(0);

    const commandCenter = screen.getByRole("region", { name: "Agent workspace" });
    expect(within(commandCenter).getByRole("progressbar", { name: "Route outcome" })).toHaveTextContent("app_policy_denied");
    expect(within(commandCenter).getAllByText("app_policy_denied").length).toBeGreaterThan(0);

    const homeDetails = within(activity).getByRole("list", { name: "Home summary details" });
    expect(within(homeDetails).getByText("Review app policy denial")).toBeInTheDocument();

    const nextAction = screen.getByRole("region", { name: "Next action" });
    expect(within(nextAction).getByRole("heading", { name: "Review app policy denial" })).toBeInTheDocument();
    expect(within(nextAction).getByText("Ghostty is denied by app policy.")).toBeInTheDocument();
  });

  it("shows user denial as a distinct route outcome", async () => {
    const deniedSnapshot: DashboardSnapshot = {
      ...snapshot,
      currentTurn: {
        state: "denied",
        route: "chrome",
        routeReason: "User denied this desktop control request.",
        denialKind: "user",
        latestMessage: "User denied this desktop control request.",
        command: "do not open Chrome"
      },
      alerts: []
    };

    render(<DashboardApp loadSnapshot={vi.fn(async () => deniedSnapshot)} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Route outcome" })).toBeInTheDocument();
    expect(within(activity).getByRole("heading", { name: "Latest outcome" })).toBeInTheDocument();
    expect(within(activity).getAllByText("User denied route").length).toBeGreaterThan(0);
    expect(within(activity).getAllByText("user_denied").length).toBeGreaterThan(0);
    expect(within(activity).getByText("state denied")).toBeInTheDocument();
    expect(within(activity).getByText("route chrome")).toBeInTheDocument();
    expect(within(activity).getByText("denial user")).toBeInTheDocument();

    const graph = screen.getByRole("region", { name: "Knowledge graph" });
    expect(within(graph).getAllByText("User denied route").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("denied by user").length).toBeGreaterThan(0);

    const commandCenter = screen.getByRole("region", { name: "Agent workspace" });
    expect(within(commandCenter).getByRole("progressbar", { name: "Route outcome" })).toHaveTextContent("user_denied");
    expect(within(commandCenter).getAllByText("user_denied").length).toBeGreaterThan(0);

    const homeDetails = within(activity).getByRole("list", { name: "Home summary details" });
    expect(within(homeDetails).getByText("Route denied by user")).toBeInTheDocument();

    const nextAction = screen.getByRole("region", { name: "Next action" });
    expect(within(nextAction).getByRole("heading", { name: "Route denied by user" })).toBeInTheDocument();
    expect(within(nextAction).getByText("User denied this desktop control request.")).toBeInTheDocument();
  });

  it("shows Chrome host policy denial as a distinct route outcome", async () => {
    const hostPolicyBlockedSnapshot: DashboardSnapshot = {
      ...snapshot,
      currentTurn: {
        state: "blocked",
        route: "chrome",
        routeReason: "Chrome host policy blocked this approved task: blocked.example",
        policyKind: "chrome-host-policy",
        latestMessage: "Chrome host policy blocked this approved task: blocked.example",
        command: "summarize current Chrome page"
      },
      alerts: []
    };

    render(<DashboardApp loadSnapshot={vi.fn(async () => hostPolicyBlockedSnapshot)} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getAllByText("Chrome host policy denied route").length).toBeGreaterThan(0);
    expect(within(activity).getAllByText("chrome_host_policy_denied").length).toBeGreaterThan(0);
    expect(within(activity).getByText("state blocked")).toBeInTheDocument();
    expect(within(activity).getByText("route chrome")).toBeInTheDocument();
    expect(within(activity).getByText("policy chrome-host-policy")).toBeInTheDocument();

    const graph = screen.getByRole("region", { name: "Knowledge graph" });
    expect(within(graph).getAllByText("denied by Chrome host policy").length).toBeGreaterThan(0);

    const nextAction = screen.getByRole("region", { name: "Next action" });
    expect(within(nextAction).getByRole("heading", { name: "Review Chrome host policy denial" })).toBeInTheDocument();
    expect(within(nextAction).getByText("Chrome host policy blocked this approved task: blocked.example")).toBeInTheDocument();
  });

  it("shows stop-turn route outcome semantics in Activity", async () => {
    const stoppedSnapshot: DashboardSnapshot = {
      ...snapshot,
      currentTurn: {
        state: "cancelled",
        route: "chrome",
        latestMessage: "Task stopped.",
        stopTurnBehavior: {
          afterStatus: "cancelled",
          afterMessage: "Task stopped."
        }
      },
      alerts: []
    };

    render(<DashboardApp loadSnapshot={vi.fn(async () => stoppedSnapshot)} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Route outcome" })).toBeInTheDocument();
    expect(within(activity).getByRole("heading", { name: "Latest outcome" })).toBeInTheDocument();
    expect(within(activity).getAllByText("Route stopped").length).toBeGreaterThan(0);
    expect(within(activity).getAllByText("Task stopped.").length).toBeGreaterThan(0);
    expect(within(activity).getAllByText("stopped").length).toBeGreaterThan(0);
    expect(within(activity).getByText("state cancelled")).toBeInTheDocument();
    expect(within(activity).getByText("route chrome")).toBeInTheDocument();

    const graph = screen.getByRole("region", { name: "Knowledge graph" });
    expect(within(graph).getAllByText("Route stopped").length).toBeGreaterThan(0);
    expect(within(graph).getAllByText("stopped route").length).toBeGreaterThan(0);

    const commandCenter = screen.getByRole("region", { name: "Agent workspace" });
    expect(within(commandCenter).getByRole("progressbar", { name: "Route outcome" })).toHaveTextContent("stopped");
    expect(within(commandCenter).getAllByText("stopped").length).toBeGreaterThan(0);

    const homeDetails = within(activity).getByRole("list", { name: "Home summary details" });
    expect(within(homeDetails).getByText("Task stopped")).toBeInTheDocument();

    const nextAction = screen.getByRole("region", { name: "Next action" });
    expect(within(nextAction).getByRole("heading", { name: "Task stopped" })).toBeInTheDocument();
    expect(within(nextAction).getByText("Task stopped.")).toBeInTheDocument();
  });

  it("shows route-level replay action summaries in Activity without leaking sensitive detail", async () => {
    const replayActionSnapshot: DashboardSnapshot = {
      ...snapshot,
      currentTurn: {
        state: "idle",
        latestMessage: "Replay is available."
      },
      replay: {
        state: "available",
        actionCount: 2,
        actions: [
          {
            type: "tool_call",
            route: "chrome",
            status: "approval_required",
            command: "open https://example.test/?token=secret-token"
          },
          {
            type: "tool_result",
            route: "chrome",
            status: "blocked",
            summary: "Chrome host policy blocked token=secret-token at /Users/tester/Profile.",
            artifactCount: 1
          }
        ]
      },
      alerts: []
    };

    render(<DashboardApp loadSnapshot={vi.fn(async () => replayActionSnapshot)} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getAllByText("tool_result: chrome blocked Chrome host policy blocked token=[redacted] at [path] 1 artifacts").length).toBeGreaterThan(0);
    expect(within(activity).queryByText(/secret-token/)).not.toBeInTheDocument();
    expect(within(activity).queryByText(/\/Users\/tester/)).not.toBeInTheDocument();
  });

  it.each([
    {
      label: "environment blocker",
      currentTurn: {
        state: "blocked",
        route: "finder",
        latestMessage: "Screen Recording permission is denied."
      },
      latestHeading: "Latest blocker",
      outcomeTitle: "Route blocked",
      outcomeValue: "blocked",
      outcomeState: "state blocked",
      graphEdge: "blocked route",
      nextActionTitle: "Resolve route blocker",
      progressValue: "blocked"
    },
    {
      label: "route failure",
      currentTurn: {
        state: "failed",
        route: "ghostty",
        latestMessage: "Ghostty command failed."
      },
      latestHeading: "Latest blocker",
      outcomeTitle: "Route failed",
      outcomeValue: "failed",
      outcomeState: "state failed",
      graphEdge: "failed route",
      nextActionTitle: "Review route failure",
      progressValue: "failed"
    },
    {
      label: "route cancellation",
      currentTurn: {
        state: "cancelled",
        route: "chrome",
        latestMessage: "Browser task cancelled before execution."
      },
      latestHeading: "Latest outcome",
      outcomeTitle: "Route cancelled",
      outcomeValue: "cancelled",
      outcomeState: "state cancelled",
      graphEdge: "cancelled route",
      nextActionTitle: "Route cancelled",
      progressValue: "cancelled"
    },
    {
      label: "route completion",
      currentTurn: {
        state: "completed",
        route: "tmux_supervision",
        latestMessage: "money-run supervision completed."
      },
      latestHeading: "Latest outcome",
      outcomeTitle: "Route completed",
      outcomeValue: "completed",
      outcomeState: "state completed",
      graphEdge: "completed route",
      nextActionTitle: "Route completed",
      progressValue: "completed"
    }
  ])("shows $label as a distinct terminal route outcome", async ({
    currentTurn,
    graphEdge,
    latestHeading,
    nextActionTitle,
    outcomeState,
    outcomeTitle,
    outcomeValue,
    progressValue
  }) => {
    render(<DashboardApp loadSnapshot={vi.fn(async () => ({
      ...snapshot,
      alerts: [],
      currentTurn
    }))} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Route outcome" })).toBeInTheDocument();
    expect(within(activity).getByRole("heading", { name: latestHeading })).toBeInTheDocument();
    expect(within(activity).getAllByText(outcomeTitle).length).toBeGreaterThan(0);
    expect(within(activity).getAllByText(outcomeValue).length).toBeGreaterThan(0);
    expect(within(activity).getByText(outcomeState)).toBeInTheDocument();
    expect(within(activity).getAllByText(currentTurn.latestMessage).length).toBeGreaterThan(0);

    const graph = screen.getByRole("region", { name: "Knowledge graph" });
    expect(within(graph).getAllByText(outcomeTitle).length).toBeGreaterThan(0);
    expect(within(graph).getAllByText(graphEdge).length).toBeGreaterThan(0);

    const commandCenter = screen.getByRole("region", { name: "Agent workspace" });
    expect(within(commandCenter).getByRole("progressbar", { name: "Route outcome" })).toHaveTextContent(progressValue);

    const nextAction = screen.getByRole("region", { name: "Next action" });
    expect(within(nextAction).getByRole("heading", { name: nextActionTitle })).toBeInTheDocument();
    expect(within(nextAction).getByText(currentTurn.latestMessage)).toBeInTheDocument();
  });

  it("shows the fallback Home summary in Overview without provider secrets", async () => {
    render(<DashboardApp loadSnapshot={vi.fn(async () => createHomeSummaryDashboardSnapshot())} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Home" })).toBeInTheDocument();
    expect(within(activity).getAllByText("Route needs confirmation").length).toBeGreaterThan(0);
    expect(within(activity).getByText("Confirm")).toBeInTheDocument();
    const details = within(activity).getByRole("list", { name: "Home summary details" });
    expect(within(details).getByText("current task")).toBeInTheDocument();
    expect(within(details).getByText("organize Downloads")).toBeInTheDocument();
    expect(within(details).getByText("Finder")).toBeInTheDocument();
    expect(within(details).getByText("high")).toBeInTheDocument();
    expect(within(details).getByText("Confirm route")).toBeInTheDocument();
    expect(within(details).getByText("armed")).toBeInTheDocument();
    expect(within(activity).queryByText("planner-secret")).not.toBeInTheDocument();
  });

  it("shows the fallback approvals queue in Activity without provider secrets", async () => {
    render(<DashboardApp loadSnapshot={vi.fn(async () => createApprovalQueueDashboardSnapshot())} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Approvals" })).toBeInTheDocument();
    expect(within(activity).getByText("Review pending local approval and browser access requests.")).toBeInTheDocument();
    expect(within(activity).getByText("3 pending")).toBeInTheDocument();
    const details = within(activity).getByRole("list", { name: "Approval queue details" });
    expect(within(details).getByText("Computer Use approval")).toBeInTheDocument();
    expect(within(details).getByText("high: Approval required before moving files.")).toBeInTheDocument();
    expect(within(details).getByText("Chrome extension")).toBeInTheDocument();
    expect(within(details).getByText(
      "heartbeat not connected; refresh the extension before trusting page control"
    )).toBeInTheDocument();
    expect(within(details).getByText("Chrome host policy")).toBeInTheDocument();
    expect(within(details).getByText("ask-by-default; new sites will request approval")).toBeInTheDocument();
    expect(within(activity).queryByText("planner-secret")).not.toBeInTheDocument();
  });

  it("shows route confirmation as recovery attention without a pending approval", async () => {
    render(<DashboardApp loadSnapshot={vi.fn(async () => ({
      ...snapshot,
      currentTurn: {
        state: "needs_confirmation",
        approvalRequired: false,
        approvalWasRequired: true,
        approvalState: "required",
        targetRoute: { kind: "finder", bundleId: "com.apple.finder" },
        latestMessage: "Confirm before organizing Finder."
      }
    }))} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Approvals" })).toBeInTheDocument();
    expect(within(activity).getByText("No pending local approvals.")).toBeInTheDocument();
    expect(within(activity).queryByRole("list", { name: "Approval queue details" })).not.toBeInTheDocument();
    expect(within(activity).getByRole("heading", { name: "Confirm route" })).toBeInTheDocument();
    expect(within(activity).getAllByText("Confirm before organizing Finder.").length).toBeGreaterThan(0);
    expect(within(activity).queryByText("Computer Use approval")).not.toBeInTheDocument();
  });

  it("shows runtime snapshot freshness and latest replay details in Activity without screenshot paths", async () => {
    render(<DashboardApp loadSnapshot={vi.fn(async () => createRuntimeSnapshotDashboardSnapshot())} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Runtime snapshots" })).toBeInTheDocument();
    expect(within(activity).getByText("Current turn snapshot")).toBeInTheDocument();
    expect(within(activity).getByText("Replay snapshot")).toBeInTheDocument();

    const currentTurnDetails = within(activity).getByRole("list", {
      name: "Current turn snapshot details"
    });
    expect(within(currentTurnDetails).getByText("40s old (2026-06-20T00:00:20.000Z)")).toBeInTheDocument();
    expect(within(currentTurnDetails).getByText("route outcome")).toBeInTheDocument();
    expect(within(currentTurnDetails).getAllByText("executing").length).toBeGreaterThanOrEqual(2);
    expect(within(currentTurnDetails).getByText("type_text: 3 chars")).toBeInTheDocument();
    expect(within(currentTurnDetails).getByText("press_key: passed - enter accepted")).toBeInTheDocument();
    expect(within(currentTurnDetails).getByText("after (structured_first 2 sources)")).toBeInTheDocument();
    expect(within(currentTurnDetails).getByText("task control phase")).toBeInTheDocument();
    expect(within(currentTurnDetails).getAllByText("verifying")).toHaveLength(2);
    expect(within(currentTurnDetails).getByText("task control outcome")).toBeInTheDocument();
    expect(within(currentTurnDetails).getByText("retry observation, open readiness")).toBeInTheDocument();

    const replayDetails = within(activity).getByRole("list", {
      name: "Replay snapshot details"
    });
    expect(within(replayDetails).getByText("executing: Typing command. | completed: pwd")).toBeInTheDocument();
    expect(within(replayDetails).getByText("2")).toBeInTheDocument();
    expect(within(replayDetails).getByText("completed")).toBeInTheDocument();
    expect(within(replayDetails).getByText("occurred")).toBeInTheDocument();
    expect(within(activity).queryByText("/tmp/after.png")).not.toBeInTheDocument();
  });

  it("shows the fallback activity feed in Activity without Chrome commands or screenshot paths", async () => {
    render(<DashboardApp loadSnapshot={vi.fn(async () => createActivityFeedDashboardSnapshot())} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Activity feed" })).toBeInTheDocument();
    expect(within(activity).getByText("Recent local activity from the current turn and replay snapshots.")).toBeInTheDocument();
    const details = within(activity).getByRole("list", { name: "Activity feed details" });
    expect(within(details).getByText("Chrome fill: Verified - example.test tab 42")).toBeInTheDocument();
    expect(within(details).getByText("type_text: 3 chars")).toBeInTheDocument();
    expect(within(details).getByText("press_key: passed - enter accepted")).toBeInTheDocument();
    expect(within(details).getByText("after (structured_first 2 sources)")).toBeInTheDocument();
    expect(within(details).getByText("available")).toBeInTheDocument();
    expect(within(activity).queryByText("/repo/dist/skfiy")).not.toBeInTheDocument();
    expect(within(activity).queryByText("typed-secret")).not.toBeInTheDocument();
    expect(within(activity).queryByText("/tmp/after.png")).not.toBeInTheDocument();
  });

  it("shows long-horizon supervision details in Activity without pane tails or probe commands", async () => {
    render(<DashboardApp loadSnapshot={vi.fn(async () => createLongHorizonDashboardSnapshot())} />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByRole("heading", { name: "Long-horizon supervision" })).toBeInTheDocument();
    expect(within(activity).getAllByText(
      "money-run has 2 windows, 3 panes, and no obvious block markers."
    )).toHaveLength(2);
    const details = within(activity).getByRole("list", { name: "Long-horizon supervision details" });
    expect(within(details).getByText("money-run")).toBeInTheDocument();
    expect(within(details).getByText("%1")).toBeInTheDocument();
    expect(within(details).getByText("zsh")).toBeInTheDocument();
    expect(within(details).getByText("continue_observing")).toBeInTheDocument();
    expect(within(details).getByText("no")).toBeInTheDocument();
    expect(within(details).getByText("2")).toBeInTheDocument();
    expect(within(activity).queryByText("building...")).not.toBeInTheDocument();
    expect(within(activity).queryByText("tmux capture-pane -p -t %1 -S -120")).not.toBeInTheDocument();
  });

  it("shows fallback Agent supervision in Agent tools without pane tails, probes, or provider secrets", async () => {
    render(<DashboardApp loadSnapshot={vi.fn(async () => ({
      ...createLongHorizonDashboardSnapshot(),
      providers: {
        ...snapshot.providers,
        planner: {
          provider: "planner",
          mode: "external-cua",
          label: "External CUA",
          health: "available",
          endpoint: "https://cua.example.test/plan?token=planner-secret"
        }
      }
    }))} />);

    const tools = await screen.findByRole("region", { name: "Agent tools" });
    expect(within(tools).getByRole("heading", { name: "Agent supervision" })).toBeInTheDocument();
    expect(within(tools).getAllByText("Ready").length).toBeGreaterThan(0);
    expect(within(tools).getAllByText(
      "money-run has 2 windows, 3 panes, and no obvious block markers."
    )).toHaveLength(2);
    const details = within(tools).getByRole("list", { name: "Agent supervision details" });
    expect(within(details).getByText("observing")).toBeInTheDocument();
    expect(within(details).getByText("%1")).toBeInTheDocument();
    expect(within(details).getByText("continue_observing")).toBeInTheDocument();
    expect(within(details).getByText("no")).toBeInTheDocument();
    expect(within(tools).queryByText("building...")).not.toBeInTheDocument();
    expect(within(tools).queryByText("tmux capture-pane -p -t %1 -S -120")).not.toBeInTheDocument();
    expect(within(tools).queryByText("planner-secret")).not.toBeInTheDocument();
  });

  it("shows a browser context access checklist for the current tab permission chain", async () => {
    const extension = snapshot.runtimeHealth.extension as Record<string, unknown>;
    const blockedSnapshot: DashboardSnapshot = {
      ...snapshot,
      runtimeHealth: {
        ...snapshot.runtimeHealth,
        extension: {
          ...extension,
          pageControl: {
            state: "blocked_by_host_policy",
            reason: "Host policy has not allowed this page.",
            activeTab: {
              host: "bytedance.larkoffice.com",
              tabId: 1782098572,
              windowId: 1782098107
            },
            hostPolicy: {
              decision: "ask",
              reason: "default_policy"
            },
            chromeHostPermission: {
              state: "missing",
              origins: ["https://bytedance.larkoffice.com/*"]
            },
            chromeCapturePermission: {
              state: "missing",
              origins: ["<all_urls>"]
            },
            capabilities: {
              observe: false,
              screenshot: false
            }
          },
          browserContext: {
            state: "blocked_by_host_policy",
            source: "extension.connection.pageControl",
            reason: "Host policy has not allowed this page.",
            nextAction: "Grant page access"
          }
        }
      }
    };

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => blockedSnapshot)}
    />);

    const browser = await screen.findByRole("region", { name: "Browser" });
    const checklist = within(browser).getByRole("list", { name: "Browser Context access checklist" });
    expect(within(checklist).getByText("Allow current host")).toBeInTheDocument();
    expect(within(checklist).getByText("bytedance.larkoffice.com")).toBeInTheDocument();
    expect(within(checklist).getByText("Grant Chrome site access")).toBeInTheDocument();
    expect(within(checklist).getByText("https://bytedance.larkoffice.com/*")).toBeInTheDocument();
    expect(within(checklist).getByText("Grant visible-tab capture")).toBeInTheDocument();
    expect(within(checklist).getByText("<all_urls>")).toBeInTheDocument();
    expect(within(checklist).getByText("Open skfiy Chrome popup")).toBeInTheDocument();
    expect(within(checklist).getByText("Click Grant https://bytedance.larkoffice.com/* + <all_urls> and observe.")).toBeInTheDocument();
    expect(within(checklist).getByText("Observe current page")).toBeInTheDocument();
    expect(within(checklist).getByText("The popup observes the page automatically after access is granted.")).toBeInTheDocument();
  });

  it("shows Chrome pageControl and tab discovery from smoke artifact fallback without artifact paths", async () => {
    const extension = snapshot.runtimeHealth.extension as Record<string, unknown>;
    const artifactSnapshot: DashboardSnapshot = {
      ...snapshot,
      runtimeHealth: {
        ...snapshot.runtimeHealth,
        extension: {
          ...extension,
          pageControl: undefined,
          tabDiscovery: undefined,
          pageTabs: undefined
        }
      },
      smokeEvidence: {
        artifacts: [
          {
            target: "chrome",
            result: "passed",
            path: "/repo/.skfiy-smoke/chrome-current.json",
            pageControl: {
              state: "ready",
              capable: true,
              activeTab: {
                host: "artifact.example",
                tabId: 77,
                scheme: "https"
              },
              contentScript: {
                state: "loaded"
              },
              capabilities: {
                domActions: true,
                observe: true,
                screenshot: "background_required"
              },
              reason: "pageControl from smoke artifact.",
              nextAction: "Use artifact pageControl."
            },
            tabDiscovery: {
              state: "artifact",
              tabs: [
                { id: 77, host: "artifact.example" },
                { id: 78, host: "docs.example" }
              ],
              fallbackReason: "Apple Events fallback discovered the tabs."
            }
          }
        ]
      }
    };

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => artifactSnapshot)}
    />);

    const browser = await screen.findByRole("region", { name: "Browser" });
    expect(within(browser).getAllByText("artifact.example tab 77").length).toBeGreaterThan(0);
    expect(within(browser).getAllByText("screenshot needs permission").length).toBeGreaterThan(0);
    expect(within(browser).getAllByText("artifact · 2 tabs").length).toBeGreaterThan(0);
    expect(within(browser).getByText("Apple Events fallback discovered the tabs.")).toBeInTheDocument();
    expect(within(browser).getByText("pageControl from smoke artifact.")).toBeInTheDocument();
    expect(within(browser).getByText("Use artifact pageControl.")).toBeInTheDocument();
    expect(within(browser).queryByText(/\.skfiy-smoke/u)).not.toBeInTheDocument();

    expect(within(browser).getByRole("heading", { name: "Apps and sites" })).toBeInTheDocument();
    const appsSitesDetails = within(browser).getByRole("list", { name: "Apps and sites details" });
    expect(within(appsSitesDetails).getByText("artifact.example tab 77")).toBeInTheDocument();
    expect(within(appsSitesDetails).getByText("screenshot needs permission")).toBeInTheDocument();
    expect(within(appsSitesDetails).getByText("artifact · 2 tabs")).toBeInTheDocument();
    expect(within(browser).queryByText(/\.skfiy-smoke/u)).not.toBeInTheDocument();
  });

  it("opens the target-tab Chrome extension access page from blocked Browser Context recovery", async () => {
    const extension = snapshot.runtimeHealth.extension as Record<string, unknown>;
    const blockedSnapshot: DashboardSnapshot = {
      ...snapshot,
      runtimeHealth: {
        ...snapshot.runtimeHealth,
        extension: {
          ...extension,
          pageControl: {
            state: "blocked_by_chrome_host_permission",
            reason: "Chrome host permission missing",
            activeTab: {
              host: "mew-test.bytedance.net",
              tabId: 1782098572,
              windowId: 1782098107
            },
            hostPolicy: {
              decision: "allowed",
              reason: "host_allowed"
            },
            chromeHostPermission: {
              state: "missing",
              origins: ["https://mew-test.bytedance.net/*"]
            },
            chromeCapturePermission: {
              state: "missing",
              origins: ["<all_urls>"]
            },
            capabilities: {
              observe: false,
              screenshot: false
            }
          },
          browserContext: {
            state: "blocked_by_chrome_host_permission",
            source: "extension.connection.pageControl",
            reason: "Chrome host permission missing",
            nextAction: "Open the skfiy extension popup and click Grant https://mew-test.bytedance.net/* + <all_urls> and observe."
          }
        }
      }
    };
    const runChromeControlAction = vi.fn(async () => ({
      result: "verified",
      action: "open-popup",
      wakeUrl: "chrome-extension://plcpkkhlcacihjfohlojdknnkademlno/popup.html?skfiyTargetTabId=1782098572",
      activityEntry: {
        title: "Chrome open-popup",
        result: "verified"
      }
    }));

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => blockedSnapshot)}
      runChromeControlAction={runChromeControlAction}
    />);

    const browser = await screen.findByRole("region", { name: "Browser" });
    const commandHints = within(browser).getByRole("list", { name: "Chrome control command hints" });
    expect(within(commandHints).getByText("Open access page")).toBeInTheDocument();
    expect(within(commandHints).getByText(
      "POST /api/chrome-control-action {\"action\":\"open-popup\",\"extensionId\":\"plcpkkhlcacihjfohlojdknnkademlno\",\"targetTabId\":1782098572}"
    )).toBeInTheDocument();
    expect(within(commandHints).getByText("mutates")).toBeInTheDocument();
    fireEvent.click(within(browser).getByRole("button", { name: "Open access page" }));

    await waitFor(() => expect(runChromeControlAction).toHaveBeenCalledTimes(1));
    expect(runChromeControlAction).toHaveBeenCalledWith({
      action: "open-popup",
      extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
      targetTabId: 1782098572
    });
    expect(within(browser).getByText("Chrome open-popup: verified")).toBeInTheDocument();
  });

  it("shows the fallback Permissions summary in Agent tools without provider secrets", async () => {
    const permissionSnapshot: DashboardSnapshot = {
      ...snapshot,
      permissions: {
        screenRecording: "missing",
        accessibility: "granted",
        finderAutomation: "unknown"
      },
      providers: {
        ...snapshot.providers,
        planner: {
          provider: "planner",
          mode: "external-cua",
          label: "External CUA",
          health: "available",
          endpoint: "https://cua.example.test/plan?token=planner-secret"
        }
      }
    };

    render(<DashboardApp loadSnapshot={vi.fn(async () => permissionSnapshot)} />);

    const computerUse = await screen.findByRole("region", { name: "Agent tools" });
    expect(within(computerUse).getByText("2 needed")).toBeInTheDocument();
    expect(within(computerUse).getByText("Screen Recording and Finder Automation need attention.")).toBeInTheDocument();
    expect(within(computerUse).queryByText("planner-secret")).not.toBeInTheDocument();
  });

  it("shows a Finder Automation access checklist when Finder smoke exposes the macOS permission blocker", async () => {
    const blockedSnapshot: DashboardSnapshot = {
      ...snapshot,
      permissions: {
        ...snapshot.permissions,
        finderAutomation: "unknown"
      },
      smokeEvidence: {
        artifacts: [
          ...snapshot.smokeEvidence.artifacts,
          {
            target: "finder",
            result: "blocked",
            finderSemanticObservation: {
              result: "blocked",
              reason: "Verification failed (selection): Automation permission is required to read Finder selection. Grant skfiy permission to control Finder, then try again."
            }
          }
        ]
      },
      alerts: [
        ...snapshot.alerts,
        {
          code: "finder-automation-permission",
          severity: "warning",
          message: "Finder Automation appears blocked by macOS Automation permission.",
          reason: "Automation permission is required to read Finder selection."
        }
      ]
    };

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => blockedSnapshot)}
    />);

    const computerUse = await screen.findByRole("region", { name: "Agent tools" });
    const checklist = within(computerUse).getByRole("list", { name: "Finder Automation access checklist" });
    expect(within(checklist).getByText("Open Automation settings")).toBeInTheDocument();
    expect(within(checklist).getByText("System Settings > Privacy & Security > Automation")).toBeInTheDocument();
    expect(within(checklist).getByText("Allow skfiy to control Finder")).toBeInTheDocument();
    expect(within(checklist).getByText("Enable Finder under skfiy, then keep Finder available.")).toBeInTheDocument();
    expect(within(checklist).getByText("Rerun Finder smoke")).toBeInTheDocument();
  });

  it("runs an existing skfiy automation monitor from the dashboard", async () => {
    let currentSnapshot = snapshot;
    const existingMonitor = Array.isArray(snapshot.automation?.monitors)
      ? snapshot.automation.monitors[0]
      : {};
    const loadSnapshot = vi.fn(async () => currentSnapshot);
    const runAutomationMonitorAction = vi.fn(async (request) => {
      expect(request).toEqual({
        action: "run-now",
        monitorId: "tmux-session:money-run-goal"
      });
      currentSnapshot = {
        ...snapshot,
        automation: {
          ...snapshot.automation,
          monitors: [
            {
              ...existingMonitor,
              status: "observing",
              checkCount: 4,
              lastSummary: "money-run-goal checked from Dashboard."
            }
          ]
        }
      };
      return {
        schemaVersion: 1,
        result: "checked",
        monitorId: "tmux-session:money-run-goal"
      };
    });
    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={loadSnapshot}
      runAutomationMonitorAction={runAutomationMonitorAction}
    />);

    const tools = await screen.findByRole("region", { name: "Agent tools" });
    const monitors = within(tools).getByRole("list", { name: "Automation monitors" });
    expect(within(monitors).getByText("run completed · scheduled · 2 timeline events")).toBeInTheDocument();
    expect(within(monitors).getByText("verification Bounded tmux observation passed.")).toBeInTheDocument();
    expect(within(monitors).getByText("next Wait for the next scheduled check.")).toBeInTheDocument();
    fireEvent.click(within(monitors).getByRole("button", {
      name: "Run automation monitor: money-run goal"
    }));

    await waitFor(() => expect(runAutomationMonitorAction).toHaveBeenCalledTimes(1));
    expect(loadSnapshot).toHaveBeenCalledTimes(2);
    expect(await within(tools).findByText("Automation monitor checked")).toBeInTheDocument();
    expect(within(tools).getByText("money-run-goal checked from Dashboard.")).toBeInTheDocument();
  });

  it("duplicates an automation monitor as a paused independent definition", async () => {
    let currentSnapshot = snapshot;
    const existingMonitor = Array.isArray(snapshot.automation?.monitors)
      ? snapshot.automation.monitors[0]
      : undefined;
    const runAutomationMonitorAction = vi.fn(async (request) => {
      expect(request).toEqual({
        action: "duplicate",
        monitorId: "tmux-session:money-run-goal"
      });
      currentSnapshot = {
        ...snapshot,
        automation: {
          ...snapshot.automation,
          monitors: existingMonitor ? [
            existingMonitor,
            {
              ...existingMonitor,
              id: "tmux-session:money-run-goal:copy",
              label: "money-run goal copy",
              enabled: false,
              status: "disabled",
              checkCount: 0,
              runs: []
            }
          ] : []
        }
      };
      return {
        schemaVersion: 1,
        result: "duplicated",
        monitorId: "tmux-session:money-run-goal:copy"
      };
    });

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => currentSnapshot)}
      runAutomationMonitorAction={runAutomationMonitorAction}
    />);

    const tools = await screen.findByRole("region", { name: "Agent tools" });
    const monitors = within(tools).getByRole("list", { name: "Automation monitors" });
    fireEvent.click(within(monitors).getByRole("button", {
      name: "Duplicate automation monitor: money-run goal"
    }));

    await waitFor(() => expect(runAutomationMonitorAction).toHaveBeenCalledTimes(1));
    expect(await within(tools).findByText("money-run goal copy")).toBeInTheDocument();
    expect(within(tools).getByText("Automation monitor duplicated and paused")).toBeInTheDocument();
  });

  it("stops an active automation monitor run from the dashboard", async () => {
    const existingMonitor = Array.isArray(snapshot.automation?.monitors)
      ? snapshot.automation.monitors[0]
      : undefined;
    const runningMonitor = existingMonitor ? {
      ...existingMonitor,
      activeRunId: "tmux-session:money-run-goal:run:4",
      runs: [{
        id: "tmux-session:money-run-goal:run:4",
        monitorId: "tmux-session:money-run-goal",
        trigger: "scheduled",
        status: "running",
        startedAt: "2026-07-13T10:01:00.000Z",
        currentStep: "observe_session",
        nextAction: "Wait for the bounded tmux observation.",
        timeline: [{
          id: "tmux-session:money-run-goal:run:4:event:1",
          at: "2026-07-13T10:01:00.000Z",
          status: "running",
          step: "observe_session",
          detail: "Started bounded read-only observation."
        }]
      }]
    } : undefined;
    let currentSnapshot = {
      ...snapshot,
      automation: {
        ...snapshot.automation,
        monitors: runningMonitor ? [runningMonitor] : []
      }
    };
    const runAutomationMonitorAction = vi.fn(async (request) => {
      expect(request).toEqual({
        action: "stop",
        monitorId: "tmux-session:money-run-goal"
      });
      currentSnapshot = {
        ...currentSnapshot,
        automation: {
          ...currentSnapshot.automation,
          monitors: runningMonitor ? [{
            ...runningMonitor,
            activeRunId: undefined,
            status: "idle",
            runs: [{
              ...runningMonitor.runs[0],
              status: "cancelled",
              completedAt: "2026-07-13T10:02:00.000Z",
              currentStep: "complete",
              latestVerification: "The bounded tmux observation was stopped before completion.",
              nextAction: "Run the monitor again when ready."
            }]
          }] : []
        }
      };
      return {
        schemaVersion: 1,
        result: "stopped",
        monitorId: "tmux-session:money-run-goal"
      };
    });

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => currentSnapshot)}
      runAutomationMonitorAction={runAutomationMonitorAction}
    />);

    const tools = await screen.findByRole("region", { name: "Agent tools" });
    fireEvent.click(within(tools).getByRole("button", {
      name: "Stop automation monitor run: money-run goal"
    }));

    await waitFor(() => expect(runAutomationMonitorAction).toHaveBeenCalledTimes(1));
    expect(await within(tools).findByText("Automation monitor run stopped")).toBeInTheDocument();
    expect(within(tools).getByText("run cancelled · scheduled · 1 timeline event")).toBeInTheDocument();
    expect(within(tools).queryByRole("button", {
      name: "Stop automation monitor run: money-run goal"
    })).not.toBeInTheDocument();
  });

  it("edits, pauses, resumes, and deletes an automation monitor from the dashboard", async () => {
    let currentSnapshot = snapshot;
    const runAutomationMonitorAction = vi.fn(async (request) => {
      const monitor = Array.isArray(currentSnapshot.automation?.monitors)
        ? currentSnapshot.automation.monitors[0]
        : undefined;
      if (request.action === "upsert-tmux") {
        currentSnapshot = {
          ...currentSnapshot,
          automation: {
            ...currentSnapshot.automation,
            monitors: monitor ? [{
              ...monitor,
              label: request.label,
              intervalMs: request.intervalMs
            }] : []
          }
        };
        return { schemaVersion: 1, result: "configured", monitorId: monitor?.id };
      }
      if (request.action === "set-enabled") {
        currentSnapshot = {
          ...currentSnapshot,
          automation: {
            ...currentSnapshot.automation,
            activeCount: request.enabled ? 1 : 0,
            monitors: monitor ? [{
              ...monitor,
              enabled: request.enabled,
              status: request.enabled ? "idle" : "disabled"
            }] : []
          }
        };
        return {
          schemaVersion: 1,
          result: request.enabled ? "resumed" : "paused",
          monitorId: request.monitorId
        };
      }

      currentSnapshot = {
        ...currentSnapshot,
        automation: {
          ...currentSnapshot.automation,
          activeCount: 0,
          monitors: []
        }
      };
      return { schemaVersion: 1, result: "deleted", monitorId: request.monitorId };
    });
    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => currentSnapshot)}
      runAutomationMonitorAction={runAutomationMonitorAction}
    />);

    const tools = await screen.findByRole("region", { name: "Agent tools" });
    let monitors = within(tools).getByRole("list", { name: "Automation monitors" });
    fireEvent.click(within(monitors).getByRole("button", {
      name: "Edit automation monitor: money-run goal"
    }));

    const form = within(tools).getByRole("form", { name: "Automation monitor settings" });
    expect(within(form).getByLabelText("Automation tmux session")).toBeDisabled();
    expect(within(form).getByLabelText("Automation monitor label")).toHaveValue("money-run goal");
    expect(within(form).getByLabelText("Automation interval minutes")).toHaveValue(10);
    fireEvent.change(within(form).getByLabelText("Automation monitor label"), {
      target: { value: "goal observer" }
    });
    fireEvent.change(within(form).getByLabelText("Automation interval minutes"), {
      target: { value: "15" }
    });
    fireEvent.click(within(form).getByRole("checkbox", {
      name: "Run automation after Mac resumes from sleep"
    }));
    fireEvent.click(within(form).getByRole("button", { name: "Save monitor" }));

    await waitFor(() => expect(runAutomationMonitorAction).toHaveBeenNthCalledWith(1, {
      action: "upsert-tmux",
      monitorId: "tmux-session:money-run-goal",
      sessionName: "money-run-goal",
      label: "goal observer",
      intervalMs: 900_000,
      timeoutMs: 30_000,
      maxAttempts: 1,
      retryBackoffMs: 5_000,
      localStateTrigger: "app-resume",
      enabled: true
    }));
    monitors = within(tools).getByRole("list", { name: "Automation monitors" });
    fireEvent.click(within(monitors).getByRole("button", {
      name: "Pause automation monitor: goal observer"
    }));

    await waitFor(() => expect(runAutomationMonitorAction).toHaveBeenNthCalledWith(2, {
      action: "set-enabled",
      monitorId: "tmux-session:money-run-goal",
      enabled: false
    }));
    fireEvent.click(await within(tools).findByRole("button", {
      name: "Resume automation monitor: goal observer"
    }));

    await waitFor(() => expect(runAutomationMonitorAction).toHaveBeenNthCalledWith(3, {
      action: "set-enabled",
      monitorId: "tmux-session:money-run-goal",
      enabled: true
    }));
    fireEvent.click(await within(tools).findByRole("button", {
      name: "Delete automation monitor: goal observer"
    }));

    await waitFor(() => expect(runAutomationMonitorAction).toHaveBeenNthCalledWith(4, {
      action: "delete",
      monitorId: "tmux-session:money-run-goal"
    }));
    expect(await within(tools).findByText("No skfiy-owned monitors are configured yet.")).toBeInTheDocument();
    expect(within(tools).getByText("Automation monitor deleted")).toBeInTheDocument();
  });

  it("configures a tmux session monitor from the dashboard without exposing arbitrary commands", async () => {
    let currentSnapshot: DashboardSnapshot = {
      ...snapshot,
      automation: {
        schemaVersion: 1,
        generatedAt: "2026-06-25T10:00:00.000Z",
        activeCount: 0,
        attentionCount: 0,
        monitors: []
      }
    };
    const loadSnapshot = vi.fn(async () => currentSnapshot);
    const runAutomationMonitorAction = vi.fn(async (request) => {
      expect(request).toEqual({
        action: "upsert-tmux",
        sessionName: "money-run-goal",
        label: "money-run-goal",
        intervalMs: 300_000,
        timeoutMs: 30_000,
        maxAttempts: 1,
        retryBackoffMs: 5_000,
        localStateTrigger: "app-resume",
        enabled: true
      });
      currentSnapshot = snapshot;
      return {
        schemaVersion: 1,
        result: "configured",
        monitorId: "tmux-session:money-run-goal"
      };
    });

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={loadSnapshot}
      runAutomationMonitorAction={runAutomationMonitorAction}
    />);

    const tools = await screen.findByRole("region", { name: "Agent tools" });
    const form = within(tools).getByRole("form", { name: "Automation monitor settings" });
    fireEvent.change(within(form).getByLabelText("Automation tmux session"), {
      target: { value: "money-run-goal" }
    });
    fireEvent.click(within(form).getByRole("checkbox", {
      name: "Run automation after Mac resumes from sleep"
    }));
    fireEvent.click(within(form).getByRole("button", { name: "Monitor tmux session" }));

    await waitFor(() => expect(runAutomationMonitorAction).toHaveBeenCalledTimes(1));
    expect(await within(tools).findByText("Automation monitor configured")).toBeInTheDocument();
    expect(screen.queryByLabelText("Automation shell command")).not.toBeInTheDocument();
  });

  it("renders Chrome and Finder smoke artifact probe details in the React tool surface", async () => {
    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => createSmokeArtifactDashboardSnapshot())}
    />);

    const computerUse = await screen.findByRole("region", { name: "Agent tools" });
    expect(within(computerUse).getByText("Artifact inventory")).toBeInTheDocument();
    expect(within(computerUse).getByText("3 artifacts: 1 passed, 2 attention, 1 stale.")).toBeInTheDocument();
    const smokeInventory = within(computerUse).getByRole("list", { name: "Smoke artifact inventory" });
    expect(within(smokeInventory).getByText("chrome")).toBeInTheDocument();
    expect(within(smokeInventory).getByText("passed")).toBeInTheDocument();
    expect(within(smokeInventory).getByText("finder")).toBeInTheDocument();
    expect(within(smokeInventory).getByText("blocked")).toBeInTheDocument();
    expect(within(smokeInventory).getByText("dashboard")).toBeInTheDocument();
    expect(within(smokeInventory).getByText("failed (stale)")).toBeInTheDocument();
    expect(within(computerUse).getByText("Artifact probes")).toBeInTheDocument();

    const chromeSafety = within(computerUse).getByRole("list", { name: "Chrome page safety artifact details" });
    expect(within(chromeSafety).getByText("sensitive pause")).toBeInTheDocument();
    expect(within(chromeSafety).getByText("credential")).toBeInTheDocument();
    expect(within(chromeSafety).getByText("sensitive-paused (paused) - Sensitive UI text is visible.")).toBeInTheDocument();

    const chromeControl = within(computerUse).getByRole("list", { name: "Chrome pageControl artifact details" });
    expect(within(chromeControl).getByText("eligible 127.0.0.1:60329 tab 123")).toBeInTheDocument();
    expect(within(chromeControl).getByText("click:ready, fill:ready, submit:ready, scroll:ready")).toBeInTheDocument();

    const finderSmoke = within(computerUse).getByRole("list", { name: "Finder smoke artifact details" });
    expect(within(finderSmoke).getByText("com.apple.loginwindow")).toBeInTheDocument();
    expect(within(finderSmoke).getByText("blocked - Desktop session is not controllable before target app launch.")).toBeInTheDocument();
    expect(within(finderSmoke).getAllByText("skipped - Desktop preflight blocked.")).toHaveLength(2);
    expect(within(computerUse).queryByText("/repo/.skfiy-smoke/dashboard-current.json")).not.toBeInTheDocument();
    expect(within(computerUse).queryByText("/repo/.skfiy-smoke/finder-current.json")).not.toBeInTheDocument();
  });

  it("loads redacted planner settings from the provider settings endpoint", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/snapshot.json") {
        return createJsonResponse(snapshot);
      }
      if (url === "/api/provider-settings") {
        expect(init?.method).toBeUndefined();
        return createJsonResponse(createProviderSettingsPayload({
          mode: "external-cua",
          externalProviderLabel: "OpenAI CUA",
          externalEndpoint: "https://cua.example.test/plan",
          externalApiKeyConfigured: false
        }));
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<DashboardApp />);

    const form = await screen.findByRole("form", { name: "Computer Use Planner settings" });
    await waitFor(() => {
      expect(within(form).getByLabelText("Mode")).toHaveValue("external-cua");
      expect(within(form).getByLabelText("External provider label")).toHaveValue("OpenAI CUA");
      expect(within(form).getByLabelText("Endpoint")).toHaveValue("https://cua.example.test/plan");
    });
    expect(within(form).getByText("api key missing")).toBeInTheDocument();
    expect(within(form).getByLabelText("API key")).toHaveValue("");
    expect(screen.queryByDisplayValue("sk-secret")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/provider-settings", { cache: "no-store" });
  });

  it("loads the compact evidence summary from React dashboard controls", async () => {
    const evidenceSummary: DashboardEvidenceSummary = {
      schemaVersion: 1,
      generatedAt: "2026-06-22T08:01:00.000Z",
      dashboard: {
        url: "http://127.0.0.1:52363/?token=secret-evidence-token",
        endpoint: "/api/evidence-summary"
      },
      status: {
        state: "needs-evidence",
        laneCount: 3,
        readyLaneCount: 1,
        blockedLaneCount: 1,
        attentionLaneCount: 1
      },
      lanes: [
        {
          id: "computer-use-operator",
          title: "Computer Use operator",
          state: "blocked",
          summary: "Operator runtime still needs fresh controllability evidence.",
          checks: [
            {
              id: "operator-readiness",
              label: "Operator readiness",
              state: "blocked",
              value: "blocked"
            },
            {
              id: "route-outcome",
              label: "Route outcome",
              state: "blocked",
              value: "app_policy_denied"
            }
          ],
          nextActions: ["Clear dashboard alerts before starting a real Computer Use task."]
        },
        {
          id: "codex-plugin",
          title: "Codex plugin",
          state: "ready",
          summary: "Latest artifact is passed.",
          checks: [
            {
              id: "codex-plugin-smoke",
              label: "Latest Codex plugin smoke",
              state: "ready",
              value: "passed"
            }
          ],
          nextActions: []
        },
        {
          id: "chrome-extension",
          title: "Chrome extension",
          state: "needs-evidence",
          summary: "Chrome bridge still needs installed-extension evidence.",
          checks: [
            {
              id: "native-host",
              label: "Native host install status",
              state: "ready",
              value: "installed"
            }
          ],
          nextActions: ["Refresh the installed extension heartbeat, then rerun Chrome status."],
          setupGuide: {
            source: "runtime",
            nativeHostState: "installed",
            liveConnectionState: "stale",
            nextActions: ["Refresh the installed extension heartbeat, then rerun Chrome status."],
            commands: []
          },
          commands: [
            {
              id: "install-host",
              label: "Install host",
              command: "skfiy chrome install-host --extension-id plcpkkhlcacihjfohlojdknnkademlno",
              mutates: true
            },
            {
              id: "status",
              label: "Status",
              command: "skfiy chrome status --json --extension-id plcpkkhlcacihjfohlojdknnkademlno"
            }
          ]
        }
      ],
      outputPolicy: {
        tokenFree: true,
        source: "dashboard-evidence-summary"
      }
    };
    const loadEvidenceSummary = vi.fn(async () => evidenceSummary);

    render(<DashboardApp
      loadEvidenceSummary={loadEvidenceSummary}
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => snapshot)}
    />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    const summaryButton = within(activity).getByRole("button", { name: "Load evidence summary" });
    expect(within(activity).getByRole("link", { name: "Evidence summary JSON" }))
      .toHaveAttribute("href", "/api/evidence-summary");
    expect(within(activity).getByText("summary not loaded")).toBeInTheDocument();

    fireEvent.click(summaryButton);

    await waitFor(() => expect(loadEvidenceSummary).toHaveBeenCalledTimes(1));
    expect(within(activity).getByText("summary needs-evidence")).toBeInTheDocument();
    expect(within(activity).getByText("lanes 3")).toBeInTheDocument();
    expect(within(activity).getByText("ready 1")).toBeInTheDocument();
    expect(within(activity).getByText("attention 1")).toBeInTheDocument();
    expect(within(activity).getByText("blocked 1")).toBeInTheDocument();
    const contract = within(activity).getByRole("list", { name: "Evidence summary contract" });
    expect(within(contract).getByText("endpoint")).toBeInTheDocument();
    expect(within(contract).getByText("/api/evidence-summary")).toBeInTheDocument();
    expect(within(contract).getByText("token free")).toBeInTheDocument();
    expect(within(contract).getByText("yes")).toBeInTheDocument();
    expect(within(contract).getByText("source")).toBeInTheDocument();
    expect(within(contract).getByText("dashboard-evidence-summary")).toBeInTheDocument();
    expect(within(activity).queryByText(/secret-evidence-token/u)).not.toBeInTheDocument();

    const lanes = within(activity).getByRole("list", { name: "Evidence summary lanes" });
    expect(within(lanes).getByText("Computer Use operator")).toBeInTheDocument();
    expect(within(lanes).getByText("Operator runtime still needs fresh controllability evidence.")).toBeInTheDocument();
    expect(within(lanes).getByText("Codex plugin")).toBeInTheDocument();
    expect(within(lanes).getByText("Chrome extension")).toBeInTheDocument();
    const operatorChecks = within(activity).getByRole("list", { name: "Checks for Computer Use operator" });
    expect(within(operatorChecks).getByText("Operator readiness")).toBeInTheDocument();
    expect(within(operatorChecks).getByText("Route outcome")).toBeInTheDocument();
    expect(within(operatorChecks).getByText("app_policy_denied")).toBeInTheDocument();
    const chromeActions = within(activity).getByRole("list", { name: "Next actions for Chrome extension" });
    expect(within(chromeActions).getByText("Refresh the installed extension heartbeat, then rerun Chrome status.")).toBeInTheDocument();
    const chromeSetupGuide = within(activity).getByRole("list", { name: "Setup guide for Chrome extension" });
    expect(within(chromeSetupGuide).getByText("source")).toBeInTheDocument();
    expect(within(chromeSetupGuide).getByText("runtime")).toBeInTheDocument();
    expect(within(chromeSetupGuide).getByText("native host")).toBeInTheDocument();
    expect(within(chromeSetupGuide).getByText("installed")).toBeInTheDocument();
    expect(within(chromeSetupGuide).getByText("live connection")).toBeInTheDocument();
    expect(within(chromeSetupGuide).getByText("stale")).toBeInTheDocument();
    const chromeCommands = within(activity).getByRole("list", { name: "Commands for Chrome extension" });
    expect(within(chromeCommands).getByText("Install host")).toBeInTheDocument();
    expect(within(chromeCommands).getByText("skfiy chrome install-host --extension-id plcpkkhlcacihjfohlojdknnkademlno")).toBeInTheDocument();
    expect(within(chromeCommands).getByText("mutates")).toBeInTheDocument();
    expect(within(chromeCommands).getByText("Status")).toBeInTheDocument();
    expect(within(chromeCommands).getByText("read-only")).toBeInTheDocument();
  });

  it("loads token-free operator evidence from React dashboard controls", async () => {
    const operatorEvidence: DashboardOperatorEvidencePayload = {
      schemaVersion: 1,
      generatedAt: "2026-06-22T08:02:00.000Z",
      descriptor: {
        url: "http://127.0.0.1:52363/?token=secret-evidence-token",
        bind: { host: "127.0.0.1", port: 52363 }
      },
      snapshot: {
        currentTurn: {
          command: "open https://example.test/?token=secret-evidence-token"
        }
      },
      status: {
        state: "blocked",
        currentTurnState: "executing",
        routeOutcomeKind: "app_policy_denied",
        routeOutcomeState: "blocked",
        routeOutcomeRouteLabel: "ghostty",
        routeOutcomeDenialKind: "app_policy",
        routeOutcomePolicyKind: "app-policy",
        readinessState: "blocked",
        alertCount: 2,
        smokeArtifactCount: 3
      },
      outputPolicy: {
        tokenFree: true,
        source: "allowlisted-dashboard-summary"
      }
    };
    const loadOperatorEvidence = vi.fn(async () => operatorEvidence);

    render(<DashboardApp
      loadOperatorEvidence={loadOperatorEvidence}
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => snapshot)}
    />);

    const activity = await screen.findByRole("region", { name: "Activity" });
    expect(within(activity).getByText("loaded not loaded")).toBeInTheDocument();
    const loadButton = within(activity).getByRole("button", { name: "Load operator evidence" });
    expect(within(activity).getByRole("link", { name: "Operator evidence JSON" }))
      .toHaveAttribute("href", "/api/operator-evidence");

    fireEvent.click(loadButton);

    await waitFor(() => expect(loadOperatorEvidence).toHaveBeenCalledTimes(1));
    expect(within(activity).getByText("loaded blocked")).toBeInTheDocument();
    const status = within(activity).getByRole("list", { name: "Loaded operator evidence status" });
    expect(within(status).getByText("endpoint")).toBeInTheDocument();
    expect(within(status).getByText("/api/operator-evidence")).toBeInTheDocument();
    expect(within(status).getByText("generated")).toBeInTheDocument();
    expect(within(status).getByText("2026-06-22T08:02:00.000Z")).toBeInTheDocument();
    expect(within(status).getByText("token free")).toBeInTheDocument();
    expect(within(status).getByText("yes")).toBeInTheDocument();
    expect(within(status).getByText("source")).toBeInTheDocument();
    expect(within(status).getByText("allowlisted-dashboard-summary")).toBeInTheDocument();
    expect(within(status).getByText("state")).toBeInTheDocument();
    expect(within(status).getAllByText("blocked").length).toBeGreaterThanOrEqual(2);
    expect(within(status).getByText("current turn")).toBeInTheDocument();
    expect(within(status).getByText("executing")).toBeInTheDocument();
    expect(within(status).getByText("route outcome")).toBeInTheDocument();
    expect(within(status).getByText("app_policy_denied")).toBeInTheDocument();
    expect(within(status).getByText("route state")).toBeInTheDocument();
    expect(within(status).getByText("route")).toBeInTheDocument();
    expect(within(status).getByText("ghostty")).toBeInTheDocument();
    expect(within(status).getByText("denial")).toBeInTheDocument();
    expect(within(status).getByText("app_policy")).toBeInTheDocument();
    expect(within(status).getByText("policy")).toBeInTheDocument();
    expect(within(status).getByText("app-policy")).toBeInTheDocument();
    expect(within(status).getByText("readiness")).toBeInTheDocument();
    expect(within(status).getByText("alerts")).toBeInTheDocument();
    expect(within(status).getByText("2")).toBeInTheDocument();
    expect(within(status).getByText("smoke artifacts")).toBeInTheDocument();
    expect(within(status).getByText("3")).toBeInTheDocument();
    expect(within(activity).queryByText(/secret-evidence-token/u)).not.toBeInTheDocument();
    expect(within(activity).queryByText(/open https:\/\/example\.test/u)).not.toBeInTheDocument();
  });

  it("submits planner settings, refreshes status, and never echoes the API key", async () => {
    const submittedBodies: unknown[] = [];
    let currentProviderSettings = createProviderSettingsPayload({
      mode: "local-deterministic",
      externalProviderLabel: "External CUA",
      externalEndpoint: undefined,
      externalApiKeyConfigured: false
    });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/snapshot.json") {
        return createJsonResponse(snapshot);
      }
      if (url === "/api/provider-settings" && init?.method === "POST") {
        submittedBodies.push(JSON.parse(String(init.body)));
        currentProviderSettings = createProviderSettingsPayload({
          mode: "external-cua",
          externalProviderLabel: "OpenAI CUA",
          externalEndpoint: "https://cua.example.test/plan",
          externalApiKeyConfigured: true
        });
        return createJsonResponse({
          ...currentProviderSettings,
          result: "configured"
        });
      }
      if (url === "/api/provider-settings") {
        return createJsonResponse(currentProviderSettings);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<DashboardApp />);

    const form = await screen.findByRole("form", { name: "Computer Use Planner settings" });
    await waitFor(() => {
      expect(within(form).getByLabelText("Mode")).toHaveValue("local-deterministic");
      expect(within(form).getByRole("button", { name: "Save planner settings" })).toBeEnabled();
    });
    const modeInput = within(form).getByLabelText("Mode");
    fireEvent.change(modeInput, {
      target: { value: "external-cua" }
    });
    expect(modeInput).toHaveValue("external-cua");
    fireEvent.change(within(form).getByLabelText("External provider label"), {
      target: { value: "OpenAI CUA" }
    });
    fireEvent.change(within(form).getByLabelText("Endpoint"), {
      target: { value: "https://cua.example.test/plan" }
    });
    fireEvent.change(within(form).getByLabelText("API key"), {
      target: { value: "sk-secret" }
    });
    fireEvent.click(within(form).getByRole("button", { name: "Save planner settings" }));

    await waitFor(() => {
      expect(submittedBodies).toEqual([
        {
          planner: {
            mode: "external-cua",
            externalProviderLabel: "OpenAI CUA",
            externalEndpoint: "https://cua.example.test/plan",
            externalApiKey: "sk-secret"
          }
        }
      ]);
    });

    await waitFor(() => {
      expect(within(form).getByText("api key configured")).toBeInTheDocument();
    });
    expect(within(form).getByLabelText("API key")).toHaveValue("");
    expect(screen.getByText("Planner settings saved")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("sk-secret")).not.toBeInTheDocument();
    expect(screen.queryByText("sk-secret")).not.toBeInTheDocument();

    const providerSettingsReads = fetchMock.mock.calls.filter(([input, init]) => (
      String(input) === "/api/provider-settings" && init?.method !== "POST"
    ));
    expect(providerSettingsReads).toHaveLength(2);
  });

  it("forgets a personal memory entry from dashboard controls and refreshes the snapshot", async () => {
    let currentSnapshot = snapshot;
    const loadSnapshot = vi.fn(async () => currentSnapshot);
    const loadProviderSettings = vi.fn(async () => createProviderSettingsPayload({
      mode: "external-cua",
      externalProviderLabel: "OpenAI CUA",
      externalEndpoint: "https://cua.example.test/plan",
      externalApiKeyConfigured: true
    }));
    const runPersonalMemoryAction = vi.fn(async (request: unknown) => {
      expect(request).toEqual({
        action: "forget",
        target: "user",
        content: "User prefers concise Chinese updates."
      });
      currentSnapshot = {
        ...snapshot,
        personalMemory: {
          ...snapshot.personalMemory!,
          userEntryCount: 0,
          recentUserEntries: []
        }
      };
      return {
        command: "dashboard personal memory",
        source: "dashboard",
        plannedMutation: true,
        executesSystemMutation: true,
        result: "forgotten",
        applied: 1,
        ignored: 0,
        blocked: 0,
        pendingWriteCount: 2,
        personalMemory: {
          userEntryCount: 0,
          agentEntryCount: 1
        }
      };
    });

    render(<DashboardApp
      loadProviderSettings={loadProviderSettings}
      loadSnapshot={loadSnapshot}
      runPersonalMemoryAction={runPersonalMemoryAction}
    />);

    const memory = await screen.findByRole("region", { name: "Memory" });
    fireEvent.click(within(memory).getByRole("button", {
      name: "Forget memory: User prefers concise Chinese updates."
    }));

    await waitFor(() => {
      expect(runPersonalMemoryAction).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(within(memory).queryByRole("button", {
        name: "Forget memory: User prefers concise Chinese updates."
      })).not.toBeInTheDocument();
    });
    expect(within(memory).getByText("Memory forgotten")).toBeInTheDocument();
    const receipt = within(memory).getByRole("region", { name: "Personal memory mutation receipt" });
    expect(within(receipt).getByRole("heading", { name: "Personal memory mutation receipt" })).toBeInTheDocument();
    expect(within(receipt).getByText("result forgotten")).toBeInTheDocument();
    expect(within(receipt).getByText("planned mutation yes")).toBeInTheDocument();
    expect(within(receipt).getByText("system mutation yes")).toBeInTheDocument();
    expect(within(receipt).getByText("applied 1")).toBeInTheDocument();
    expect(within(receipt).getByText("blocked 0")).toBeInTheDocument();
    expect(within(receipt).queryByText("User prefers concise Chinese updates.")).not.toBeInTheDocument();
    expect(loadSnapshot).toHaveBeenCalledTimes(2);
  });

  it("adds and edits durable memory from the control center with provenance visible", async () => {
    let currentSnapshot: DashboardSnapshot = {
      ...snapshot,
      personalMemory: {
        ...snapshot.personalMemory!,
        durableEntries: [{
          id: "pm-user-existing",
          target: "user",
          content: "User prefers concise Chinese updates.",
          provenance: {
            learnedAt: "2026-07-07T10:00:00.000Z",
            source: "post-turn-review",
            turnId: "turn-1",
            providerLabel: "Codex"
          }
        }]
      }
    };
    const loadSnapshot = vi.fn(async () => currentSnapshot);
    const runPersonalMemoryAction = vi.fn(async (
      request: DashboardPersonalMemoryActionRequest
    ): Promise<DashboardPersonalMemoryActionResponse> => {
      if (request.action === "add") {
        expect(request).toEqual({
          action: "add",
          target: "agent",
          content: "Keep completion summaries outcome-first."
        });
        currentSnapshot = {
          ...currentSnapshot,
          personalMemory: {
            ...currentSnapshot.personalMemory!,
            agentEntryCount: 2,
            durableEntries: [
              ...currentSnapshot.personalMemory!.durableEntries!,
              {
                id: "pm-agent-added",
                target: "agent",
                content: "Keep completion summaries outcome-first."
              }
            ]
          }
        };
        return { result: "added", applied: 1 };
      }

      expect(request).toEqual({
        action: "edit",
        memoryId: "pm-user-existing",
        content: "User prefers concise Chinese updates with verification."
      });
      currentSnapshot = {
        ...currentSnapshot,
        personalMemory: {
          ...currentSnapshot.personalMemory!,
          durableEntries: currentSnapshot.personalMemory!.durableEntries!.map((entry) => (
            entry.id === "pm-user-existing"
              ? { ...entry, content: "User prefers concise Chinese updates with verification." }
              : entry
          ))
        }
      };
      return { result: "edited", applied: 1 };
    });

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={loadSnapshot}
      runPersonalMemoryAction={runPersonalMemoryAction}
    />);

    const memory = await screen.findByRole("region", { name: "Memory" });
    expect(within(memory).getByText("Codex · turn turn-1 · post-turn-review")).toBeInTheDocument();

    fireEvent.change(within(memory).getByRole("combobox", { name: "Memory target" }), {
      target: { value: "agent" }
    });
    fireEvent.change(within(memory).getByRole("textbox", { name: "Memory content" }), {
      target: { value: "Keep completion summaries outcome-first." }
    });
    fireEvent.click(within(memory).getByRole("button", { name: "Add memory" }));

    await waitFor(() => {
      expect(within(memory).getByText("Keep completion summaries outcome-first.")).toBeInTheDocument();
    });
    expect(within(memory).getByText("Memory added")).toBeInTheDocument();

    fireEvent.click(within(memory).getByRole("button", {
      name: "Edit memory: User prefers concise Chinese updates."
    }));
    fireEvent.change(within(memory).getByRole("textbox", {
      name: "Edit memory content: User prefers concise Chinese updates."
    }), {
      target: { value: "User prefers concise Chinese updates with verification." }
    });
    fireEvent.click(within(memory).getByRole("button", {
      name: "Save memory: User prefers concise Chinese updates."
    }));

    await waitFor(() => {
      expect(within(memory).getByText("User prefers concise Chinese updates with verification.")).toBeInTheDocument();
    });
    expect(within(memory).getByText("Memory edited")).toBeInTheDocument();
  });

  it("exports memory, toggles post-turn learning, and confirms a scoped durable reset", async () => {
    let currentSnapshot: DashboardSnapshot = {
      ...snapshot,
      personalMemory: {
        ...snapshot.personalMemory!,
        learning: {
          postTurnLearningEnabled: true,
          source: "default"
        }
      }
    };
    const loadSnapshot = vi.fn(async () => currentSnapshot);
    const runPersonalMemoryAction = vi.fn(async (
      request: DashboardPersonalMemoryActionRequest
    ): Promise<DashboardPersonalMemoryActionResponse> => {
      if (request.action === "set-learning") {
        expect(request).toEqual({ action: "set-learning", enabled: false });
        currentSnapshot = {
          ...currentSnapshot,
          personalMemory: {
            ...currentSnapshot.personalMemory!,
            learning: {
              postTurnLearningEnabled: false,
              source: "local-settings"
            }
          }
        };
        return {
          result: "learning-disabled",
          learning: { postTurnLearningEnabled: false }
        };
      }

      expect(request).toEqual({ action: "reset-durable", confirmed: true });
      currentSnapshot = {
        ...currentSnapshot,
        personalMemory: {
          ...currentSnapshot.personalMemory!,
          userEntryCount: 0,
          agentEntryCount: 0,
          pendingWriteCount: 0,
          recentUserEntries: [],
          recentAgentEntries: [],
          durableEntries: [],
          pendingWrites: []
        }
      };
      return { result: "reset", applied: 2, clearedPending: 2 };
    });

    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={loadSnapshot}
      runPersonalMemoryAction={runPersonalMemoryAction}
    />);

    const memory = await screen.findByRole("region", { name: "Memory" });
    const exportLink = within(memory).getByRole("link", { name: "Export memory" });
    expect(exportLink).toHaveAttribute("href", "/api/personal-memory?action=export");
    expect(exportLink).toHaveAttribute("download");

    fireEvent.click(within(memory).getByRole("button", { name: "Disable post-turn learning" }));
    await waitFor(() => {
      expect(within(memory).getByText("Post-turn learning disabled")).toBeInTheDocument();
    });
    expect(within(memory).getByRole("button", { name: "Enable post-turn learning" })).toBeInTheDocument();

    fireEvent.click(within(memory).getByRole("button", { name: "Reset durable memory" }));
    const confirmation = within(memory).getByRole("region", { name: "Confirm durable memory reset" });
    expect(within(confirmation).getByText(
      "This removes durable user preferences, agent notes, and pending proposals. Session recall stays available."
    )).toBeInTheDocument();
    fireEvent.click(within(confirmation).getByRole("button", { name: "Confirm durable memory reset" }));

    await waitFor(() => {
      expect(within(memory).getByText("Durable memory reset")).toBeInTheDocument();
    });
    expect(within(memory).queryByRole("region", { name: "Confirm durable memory reset" })).not.toBeInTheDocument();
  });

  it("approves and rejects staged personal memory writes from dashboard controls", async () => {
    let currentSnapshot = snapshot;
    const loadSnapshot = vi.fn(async () => currentSnapshot);
    const loadProviderSettings = vi.fn(async () => createProviderSettingsPayload({
      mode: "external-cua",
      externalProviderLabel: "OpenAI CUA",
      externalEndpoint: "https://cua.example.test/plan",
      externalApiKeyConfigured: true
    }));
    const runPersonalMemoryAction = vi.fn(async (request: unknown) => {
      if ((request as { action?: string }).action === "approve-pending") {
        expect(request).toEqual({
          action: "approve-pending",
          pendingId: "pmw-approve"
        });
        currentSnapshot = {
          ...snapshot,
          personalMemory: {
            ...snapshot.personalMemory!,
            pendingWriteCount: 1,
            pendingWrites: snapshot.personalMemory!.pendingWrites!.filter((write) => (
              write.id === "pmw-reject"
            ))
          }
        };
      }
      if ((request as { action?: string }).action === "reject-pending") {
        expect(request).toEqual({
          action: "reject-pending",
          pendingId: "pmw-reject"
        });
        currentSnapshot = {
          ...snapshot,
          personalMemory: {
            ...snapshot.personalMemory!,
            pendingWriteCount: 0,
            pendingWrites: []
          }
        };
      }
      return {
        command: "dashboard personal memory",
        source: "dashboard",
        plannedMutation: true,
        executesSystemMutation: true,
        result: (request as { action?: string }).action === "approve-pending" ? "approved" : "rejected",
        applied: (request as { action?: string }).action === "approve-pending" ? 1 : 0,
        ignored: 0,
        blocked: 0,
        pendingWriteCount: currentSnapshot.personalMemory?.pendingWriteCount ?? 0,
        personalMemory: {
          userEntryCount: currentSnapshot.personalMemory?.userEntryCount ?? 0,
          agentEntryCount: currentSnapshot.personalMemory?.agentEntryCount ?? 0
        }
      };
    });

    render(<DashboardApp
      loadProviderSettings={loadProviderSettings}
      loadSnapshot={loadSnapshot}
      runPersonalMemoryAction={runPersonalMemoryAction}
    />);

    const memory = await screen.findByRole("region", { name: "Memory" });
    fireEvent.click(within(memory).getByRole("button", {
      name: "Approve pending memory: User wants memory writes reviewed before becoming durable."
    }));
    await waitFor(() => {
      expect(runPersonalMemoryAction).toHaveBeenCalledWith({
        action: "approve-pending",
        pendingId: "pmw-approve"
      });
    });
    expect(within(memory).getByText("Pending memory approved")).toBeInTheDocument();
    expect(within(memory).getByText("result approved")).toBeInTheDocument();

    fireEvent.click(within(memory).getByRole("button", {
      name: "Reject pending memory: Use pending review before changing durable operating notes."
    }));
    await waitFor(() => {
      expect(runPersonalMemoryAction).toHaveBeenCalledWith({
        action: "reject-pending",
        pendingId: "pmw-reject"
      });
    });
    expect(within(memory).getByText("Pending memory rejected")).toBeInTheDocument();
    expect(within(memory).getByText("result rejected")).toBeInTheDocument();
  });

  it("renders pending replace memory writes as explicit revisions", async () => {
    const replaceSnapshot: DashboardSnapshot = {
      ...snapshot,
      personalMemory: {
        ...snapshot.personalMemory!,
        pendingWriteCount: 1,
        pendingWrites: [
          {
            id: "pmw-revise-progress",
            createdAt: "2026-06-24T05:00:00.000Z",
            source: "post-turn-review",
            action: "replace",
            target: "user",
            previousContent: "User prefers concise Chinese progress updates.",
            content: "User prefers concise Chinese-first progress updates with verification evidence."
          }
        ]
      }
    };
    const loadSnapshot = vi.fn(async () => replaceSnapshot);
    const loadProviderSettings = vi.fn(async () => createProviderSettingsPayload({
      mode: "external-cua",
      externalProviderLabel: "OpenAI CUA",
      externalEndpoint: "https://cua.example.test/plan",
      externalApiKeyConfigured: true
    }));

    render(<DashboardApp
      loadProviderSettings={loadProviderSettings}
      loadSnapshot={loadSnapshot}
      runPersonalMemoryAction={vi.fn()}
    />);

    const memory = await screen.findByRole("region", { name: "Memory" });
    const pendingWrites = within(memory).getByRole("list", { name: "Pending memory writes" });
    const revision = within(pendingWrites).getByRole("listitem", {
      name: "Pending memory revision: replace user memory"
    });

    expect(within(revision).getByText("replace user memory")).toBeInTheDocument();
    expect(within(revision).getByText("Previous")).toBeInTheDocument();
    expect(within(revision).getByText("User prefers concise Chinese progress updates.")).toBeInTheDocument();
    expect(within(revision).getByText("Proposed")).toBeInTheDocument();
    expect(within(revision).getByText(
      "User prefers concise Chinese-first progress updates with verification evidence."
    )).toBeInTheDocument();
  });

  it("renders memory journal learning receipts with provider and stage", async () => {
    render(<DashboardApp
      loadProviderSettings={vi.fn(async () => createProviderSettingsPayload({
        mode: "external-cua",
        externalProviderLabel: "OpenAI CUA",
        externalEndpoint: "https://cua.example.test/plan",
        externalApiKeyConfigured: true
      }))}
      loadSnapshot={vi.fn(async () => snapshot)}
    />);

    const memory = await screen.findByRole("region", { name: "Memory" });
    const journal = within(memory).getByRole("list", { name: "Memory journal" });

    expect(within(journal).getByText("Codex · durable · add user")).toBeInTheDocument();
    expect(within(journal).getByText("Hermes · pending · replace user")).toBeInTheDocument();
    expect(within(journal).getByText("User prefers concise Chinese-first progress updates with verification evidence.")).toBeInTheDocument();
    expect(within(journal).getAllByText(
      "reason: Legacy learning receipt recorded after a user-visible turn."
    )).toHaveLength(2);
  });

  it("mutes a personal skill card from dashboard controls and refreshes the snapshot", async () => {
    let currentSnapshot = snapshot;
    const loadSnapshot = vi.fn(async () => currentSnapshot);
    const loadProviderSettings = vi.fn(async () => createProviderSettingsPayload({
      mode: "external-cua",
      externalProviderLabel: "OpenAI CUA",
      externalEndpoint: "https://cua.example.test/plan",
      externalApiKeyConfigured: true
    }));
    const runPersonalSkillAction = vi.fn(async (request: unknown): Promise<DashboardPersonalSkillActionResponse> => {
      expect(request).toEqual({
        action: "mute",
        skillId: "dashboard-knowledge-surface"
      });
      currentSnapshot = {
        ...snapshot,
        personalMemory: {
          ...snapshot.personalMemory!,
          mutedPersonalSkillIds: ["dashboard-knowledge-surface"],
          personalSkills: snapshot.personalMemory!.personalSkills!.filter((skill) => (
            skill.id !== "dashboard-knowledge-surface"
          ))
        }
      };
      return {
        command: "dashboard personal skills",
        source: "dashboard",
        plannedMutation: true,
        executesSystemMutation: true,
        result: "muted",
        personalSkills: {
          disabledSkillIds: ["dashboard-knowledge-surface"],
          mutedSkillCount: 1
        }
      };
    });

    render(<DashboardApp
      loadProviderSettings={loadProviderSettings}
      loadSnapshot={loadSnapshot}
      runPersonalSkillAction={runPersonalSkillAction}
    />);

    const memory = await screen.findByRole("region", { name: "Memory" });
    expect(within(memory).getByText("Obsidian-style knowledge dashboard")).toBeInTheDocument();

    fireEvent.click(within(memory).getByRole("button", {
      name: "Mute personal skill: Obsidian-style knowledge dashboard"
    }));

    await waitFor(() => {
      expect(runPersonalSkillAction).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(within(memory).queryByText("Obsidian-style knowledge dashboard")).not.toBeInTheDocument();
    });
    expect(within(memory).getByText("Personal skill muted")).toBeInTheDocument();
    const receipt = within(memory).getByRole("region", { name: "Personal memory mutation receipt" });
    expect(within(receipt).getByRole("heading", { name: "Personal skill mutation receipt" })).toBeInTheDocument();
    expect(within(receipt).getByText("result muted")).toBeInTheDocument();
    expect(within(receipt).getByText("muted skills 1")).toBeInTheDocument();
    expect(loadSnapshot).toHaveBeenCalledTimes(2);
  });

  it("unmutes a personal skill card from dashboard controls and refreshes the snapshot", async () => {
    const mutedSnapshot: DashboardSnapshot = {
      ...snapshot,
      personalMemory: {
        ...snapshot.personalMemory!,
        mutedPersonalSkillIds: ["dashboard-knowledge-surface"],
        personalSkills: snapshot.personalMemory!.personalSkills!.filter((skill) => (
          skill.id !== "dashboard-knowledge-surface"
        ))
      }
    };
    let currentSnapshot = mutedSnapshot;
    const loadSnapshot = vi.fn(async () => currentSnapshot);
    const loadProviderSettings = vi.fn(async () => createProviderSettingsPayload({
      mode: "external-cua",
      externalProviderLabel: "OpenAI CUA",
      externalEndpoint: "https://cua.example.test/plan",
      externalApiKeyConfigured: true
    }));
    const runPersonalSkillAction = vi.fn(async (request: unknown): Promise<DashboardPersonalSkillActionResponse> => {
      expect(request).toEqual({
        action: "unmute",
        skillId: "dashboard-knowledge-surface"
      });
      currentSnapshot = {
        ...snapshot,
        personalMemory: {
          ...snapshot.personalMemory!,
          mutedPersonalSkillIds: [],
          personalSkills: snapshot.personalMemory!.personalSkills
        }
      };
      return {
        command: "dashboard personal skills",
        source: "dashboard",
        plannedMutation: true,
        executesSystemMutation: true,
        result: "unmuted",
        personalSkills: {
          disabledSkillIds: [],
          mutedSkillCount: 0
        }
      };
    });

    render(<DashboardApp
      loadProviderSettings={loadProviderSettings}
      loadSnapshot={loadSnapshot}
      runPersonalSkillAction={runPersonalSkillAction}
    />);

    const memory = await screen.findByRole("region", { name: "Memory" });
    expect(within(memory).getByRole("heading", { name: "Muted personal skills" })).toBeInTheDocument();
    expect(within(memory).getByText("dashboard knowledge surface")).toBeInTheDocument();
    expect(within(memory).queryByText("Obsidian-style knowledge dashboard")).not.toBeInTheDocument();

    fireEvent.click(within(memory).getByRole("button", {
      name: "Unmute personal skill: dashboard-knowledge-surface"
    }));

    await waitFor(() => {
      expect(runPersonalSkillAction).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(within(memory).getByText("Obsidian-style knowledge dashboard")).toBeInTheDocument();
    });
    expect(within(memory).getByText("Personal skill unmuted")).toBeInTheDocument();
    expect(within(memory).getByText("result unmuted")).toBeInTheDocument();
    expect(within(memory).getByText("muted skills 0")).toBeInTheDocument();
    expect(loadSnapshot).toHaveBeenCalledTimes(2);
  });

  it("launches Chrome control actions from the React browser section and refreshes the snapshot", async () => {
    const actionRequests: unknown[] = [];
    const loadSnapshot = vi.fn(async () => snapshot);
    const loadProviderSettings = vi.fn(async () => createProviderSettingsPayload({
      mode: "external-cua",
      externalProviderLabel: "OpenAI CUA",
      externalEndpoint: "https://cua.example.test/plan",
      externalApiKeyConfigured: true
    }));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      expect(String(input)).toBe("/api/chrome-control-action");
      actionRequests.push(JSON.parse(String(init?.body)));
      const action = (actionRequests.at(-1) as { action: string }).action;
      return createJsonResponse({
        result: "verified",
        action,
        activityEntry: {
          title: `Chrome ${action}`,
          result: "verified"
        }
      });
    });

    render(<DashboardApp loadSnapshot={loadSnapshot} loadProviderSettings={loadProviderSettings} />);

    const form = await screen.findByRole("form", { name: "Chrome control actions" });
    const commandHints = within(form).getByRole("list", { name: "Chrome control command hints" });
    expect(within(commandHints).getByText("Observe current page")).toBeInTheDocument();
    expect(within(commandHints).getByText(
      "./dist/skfiy chrome observe --extension-id plcpkkhlcacihjfohlojdknnkademlno --target-tab-id 42 --json"
    )).toBeInTheDocument();
    expect(within(commandHints).getByText("Click confirmed selector")).toBeInTheDocument();
    expect(within(commandHints).getByText(
      "./dist/skfiy chrome click --extension-id plcpkkhlcacihjfohlojdknnkademlno --target-tab-id 42 --selector <selector> --json"
    )).toBeInTheDocument();
    expect(within(commandHints).getAllByText("read-only")).toHaveLength(2);
    expect(within(commandHints).getAllByText("mutates")).toHaveLength(4);
    const selectorInput = within(form).getByLabelText("Chrome action selector");
    const textInput = within(form).getByLabelText("Chrome fill text");
    const scrollInput = within(form).getByLabelText("Chrome scroll delta");
    const expectChromeActionFeedback = async (action: string) => {
      await waitFor(() => {
        expect(within(form).getByText(`Chrome ${action}: verified`)).toBeInTheDocument();
      });
    };

    fireEvent.click(within(form).getByRole("button", { name: "Click selector" }));
    expect(within(form).getByText("Enter a selector before launching this action.")).toBeInTheDocument();
    expect(actionRequests).toEqual([]);

    fireEvent.change(selectorInput, { target: { value: "#name" } });
    fireEvent.click(within(form).getByRole("button", { name: "Fill selector" }));
    expect(within(form).getByText("Enter fill text before launching this action.")).toBeInTheDocument();
    expect(actionRequests).toEqual([]);

    fireEvent.change(textInput, { target: { value: "skfiy dashboard" } });
    fireEvent.click(within(form).getByRole("button", { name: "Fill selector" }));
    await waitFor(() => expect(actionRequests).toHaveLength(1));
    expect(actionRequests[0]).toEqual({
      action: "fill",
      extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
      targetTabId: 42,
      selector: "#name",
      text: "skfiy dashboard"
    });
    await expectChromeActionFeedback("fill");

    fireEvent.click(within(form).getByRole("button", { name: "Observe current tab" }));
    await waitFor(() => expect(actionRequests).toHaveLength(2));
    expect(actionRequests[1]).toEqual({
      action: "observe",
      extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
      targetTabId: 42
    });
    await expectChromeActionFeedback("observe");

    fireEvent.click(within(form).getByRole("button", { name: "Screenshot current tab" }));
    await waitFor(() => expect(actionRequests).toHaveLength(3));
    expect(actionRequests[2]).toEqual({
      action: "screenshot",
      extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
      targetTabId: 42
    });
    await expectChromeActionFeedback("screenshot");

    fireEvent.click(within(form).getByRole("button", { name: "Click selector" }));
    await waitFor(() => expect(actionRequests).toHaveLength(4));
    expect(actionRequests[3]).toEqual({
      action: "click",
      extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
      targetTabId: 42,
      selector: "#name"
    });
    await expectChromeActionFeedback("click");

    fireEvent.change(selectorInput, { target: { value: "" } });
    fireEvent.click(within(form).getByRole("button", { name: "Submit form" }));
    await waitFor(() => expect(actionRequests).toHaveLength(5));
    expect(actionRequests[4]).toEqual({
      action: "submit",
      extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
      targetTabId: 42,
      selector: "form"
    });
    await expectChromeActionFeedback("submit");

    fireEvent.change(scrollInput, { target: { value: "" } });
    fireEvent.click(within(form).getByRole("button", { name: "Scroll page" }));
    await waitFor(() => expect(actionRequests).toHaveLength(6));
    expect(actionRequests[5]).toEqual({
      action: "scroll",
      extensionId: "plcpkkhlcacihjfohlojdknnkademlno",
      targetTabId: 42,
      dy: 600
    });
    await expectChromeActionFeedback("scroll");
    expect(loadSnapshot).toHaveBeenCalledTimes(7);
  });

  it("updates Chrome host policy from React controls and refreshes policy state", async () => {
    const policyRequests: unknown[] = [];
    const policyMethods: Array<string | undefined> = [];
    const loadSnapshot = vi.fn(async () => snapshot);
    const loadProviderSettings = vi.fn(async () => createProviderSettingsPayload({
      mode: "external-cua",
      externalProviderLabel: "OpenAI CUA",
      externalEndpoint: "https://cua.example.test/plan",
      externalApiKeyConfigured: true
    }));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      expect(String(input)).toBe("/api/chrome-host-policy");
      policyMethods.push(init?.method);
      if (init?.method === "POST") {
        policyRequests.push(JSON.parse(String(init.body)));
        return createJsonResponse({
          result: (policyRequests.at(-1) as { action: string }).action === "reset" ? "reset" : "configured",
          hostPolicy: { state: "configured" }
        });
      }
      return createJsonResponse({
        hostPolicy: { state: "configured" }
      });
    });

    render(<DashboardApp loadSnapshot={loadSnapshot} loadProviderSettings={loadProviderSettings} />);

    const form = await screen.findByRole("form", { name: "Chrome host policy controls" });
    const hostInput = within(form).getByLabelText("Chrome host policy host");
    expect(within(form).queryByRole("button", { name: "Allow current turn" })).not.toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "Always allow" })).toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "Block" })).toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "Ask" })).toBeInTheDocument();

    fireEvent.click(within(form).getByRole("button", { name: "Refresh policy" }));
    await waitFor(() => expect(policyMethods).toEqual([undefined]));
    expect(within(form).getByText("Policy refreshed.")).toBeInTheDocument();

    fireEvent.click(within(form).getByRole("button", { name: "Always allow" }));
    expect(within(form).getByText("Enter a host before setting policy.")).toBeInTheDocument();
    expect(policyRequests).toEqual([]);

    fireEvent.click(within(form).getByRole("button", { name: "Use current host" }));
    expect(hostInput).toHaveValue("127.0.0.1:52363");
    expect(within(form).getByText("Current host selected: 127.0.0.1:52363")).toBeInTheDocument();
    fireEvent.click(within(form).getByRole("button", { name: "Always allow" }));
    await waitFor(() => expect(policyRequests).toHaveLength(1));
    expect(policyRequests[0]).toEqual({
      action: "always-allow",
      host: "127.0.0.1:52363"
    });
    expect(within(form).getByText("Policy configured.")).toBeInTheDocument();

    fireEvent.change(hostInput, { target: { value: "https://example.test/path" } });
    fireEvent.click(within(form).getByRole("button", { name: "Block" }));
    await waitFor(() => expect(policyRequests).toHaveLength(2));
    expect(policyRequests[1]).toEqual({
      action: "block",
      host: "https://example.test/path"
    });

    fireEvent.change(hostInput, { target: { value: "" } });
    fireEvent.click(within(form).getByRole("button", { name: "Reset policy" }));
    await waitFor(() => expect(policyRequests).toHaveLength(3));
    expect(policyRequests[2]).toEqual({ action: "reset" });
    expect(loadSnapshot).toHaveBeenCalledTimes(5);
  });
});

function createSmokeArtifactDashboardSnapshot(): DashboardSnapshot {
  const extension = snapshot.runtimeHealth.extension as Record<string, unknown>;
  return {
    ...snapshot,
    runtimeHealth: {
      ...snapshot.runtimeHealth,
      extension: {
        ...extension,
        pageControl: undefined
      }
    },
    smokeEvidence: {
      artifacts: [
        {
          target: "chrome",
          result: "passed",
          path: "/repo/.skfiy-smoke/chrome-current.json",
          pageSafety: {
            state: "sensitive-paused",
            source: "chrome-smoke",
            sensitivePause: true,
            pauseCount: 2,
            checkedRuns: 2,
            runs: [
              {
                kind: "sensitive-page",
                result: "sensitive-paused",
                sensitivePause: true,
                reason: "Sensitive UI text is visible.",
                pageSafety: {
                  findings: [
                    {
                      kind: "credential",
                      severity: "sensitive"
                    }
                  ]
                }
              },
              {
                kind: "sensitive-form-prefill",
                result: "passed",
                sensitivePause: false
              }
            ]
          },
          pageControl: {
            source: "chrome-smoke-action",
            state: "ready",
            capable: true,
            activeTab: {
              state: "eligible",
              tabId: 123,
              host: "127.0.0.1:60329"
            },
            contentScript: {
              state: "loaded"
            },
            capabilities: {
              domActions: true,
              screenshot: "background_required",
              click: true,
              fill: true,
              submit: true,
              scroll: true
            },
            reason: "pageControl is ready.",
            nextAction: "Use pageControl actions."
          }
        },
        {
          target: "finder",
          result: "blocked",
          path: "/repo/.skfiy-smoke/finder-current.json",
          finder: {
            result: "blocked",
            source: "finder-smoke",
            desktopPreflight: {
              result: "blocked",
              reason: "Desktop session is not controllable before target app launch.",
              frontmostBundleId: "com.apple.loginwindow",
              mainDisplayAsleep: false,
              controllable: false
            },
            finderObservation: {
              result: "blocked",
              reason: "Skipped because desktop preflight is blocked.",
              accessibilityTrusted: true
            },
            finderSemanticObservation: {
              result: "skipped",
              reason: "Desktop preflight blocked."
            },
            finderItemDragDrop: {
              result: "skipped",
              reason: "Desktop preflight blocked."
            },
            reason: "Desktop session is not controllable before target app launch."
          }
        },
        {
          target: "dashboard",
          result: "failed",
          stale: true,
          path: "/repo/.skfiy-smoke/dashboard-current.json"
        }
      ]
    }
  };
}

function createRuntimeSnapshotDashboardSnapshot(): DashboardSnapshot {
  return {
    ...snapshot,
    generatedAt: "2026-06-20T00:01:00.000Z",
    runtimeHealth: {
      ...snapshot.runtimeHealth,
      runtimeSnapshot: {
        state: "available",
        source: "runtime-snapshot",
        observedAt: "2026-06-20T00:00:20.000Z"
      }
    },
    currentTurn: {
      state: "executing",
      source: "runtime-snapshot",
      observedAt: "2026-06-20T00:00:20.000Z",
      command: "pwd",
      targetApp: "Ghostty",
      risk: "low",
      approvalState: "approved",
      stopState: "armed",
      agentProvider: "Codex",
      latestAction: { type: "type_text", textLength: 3 },
      latestVerification: {
        type: "verify",
        actionType: "press_key",
        status: "passed",
        message: "enter accepted"
      },
      latestScreenshot: {
        stage: "after",
        path: "/tmp/after.png",
        recommendation: "structured_first",
        sourceCount: 2
      },
      taskControl: {
        schemaVersion: 1,
        executionId: "execution-dashboard-task-control",
        phase: "verifying",
        status: "verifying",
        route: "ghostty",
        appName: "Ghostty",
        target: "skfiy-shell",
        risk: "low",
        approvalRequired: false,
        expectedVerification: "Confirm the command completion marker.",
        sideEffectState: "possible",
        replayAvailable: true,
        recoveryActions: ["retry_observation", "open_readiness"]
      },
      latestMessage: "Typing command."
    },
    replay: {
      state: "available",
      source: "runtime-snapshot",
      observedAt: "2026-06-20T00:00:20.000Z",
      screenshotCount: 2,
      actionCount: 3,
      verificationCount: 1,
      screenshots: [
        { stage: "before", path: "/tmp/before.png" },
        {
          stage: "after",
          path: "/tmp/after.png",
          recommendation: "structured_first",
          sourceCount: 2
        }
      ],
      actions: [
        { type: "plan", providerLabel: "External CUA", command: "pwd" },
        { type: "type_text", textLength: 3 }
      ],
      verifications: [
        {
          type: "verify",
          actionType: "press_key",
          status: "passed",
          message: "enter accepted"
        }
      ],
      timelineTail: [
        { status: "executing", message: "Typing command." },
        { status: "completed", command: "pwd" }
      ],
      latestTaskControl: {
        schemaVersion: 1,
        executionId: "execution-dashboard-task-control",
        phase: "terminal",
        status: "completed",
        outcome: "completed",
        route: "ghostty",
        appName: "Ghostty",
        target: "skfiy-shell",
        risk: "low",
        approvalRequired: false,
        expectedVerification: "Confirm the command completion marker.",
        sideEffectState: "occurred",
        replayAvailable: true,
        recoveryActions: []
      }
    }
  };
}

function createApprovalQueueDashboardSnapshot(): DashboardSnapshot {
  const extension = snapshot.runtimeHealth.extension as Record<string, unknown>;
  return {
    ...snapshot,
    currentTurn: {
      state: "approval_required",
      approvalState: "required",
      approvalRequired: true,
      risk: "high",
      command: "move files in Finder",
      latestMessage: "Approval required before moving files."
    },
    runtimeHealth: {
      ...snapshot.runtimeHealth,
      extension: {
        ...extension,
        state: "stale",
        liveConnection: "disconnected",
        hostPolicy: {
          state: "default",
          reason: "Chrome host policy has not been configured."
        }
      }
    },
    providers: {
      ...snapshot.providers,
      planner: {
        provider: "planner",
        mode: "external-cua",
        label: "External CUA",
        health: "available",
        endpoint: "https://cua.example.test/plan?token=planner-secret"
      }
    }
  };
}

function createHomeSummaryDashboardSnapshot(): DashboardSnapshot {
  return {
    ...snapshot,
    currentTurn: {
      state: "needs_confirmation",
      command: "organize Downloads",
      targetApp: "Finder",
      risk: "high",
      approvalState: "required",
      stopState: "armed",
      latestMessage: "Confirm the Finder plan."
    },
    runtimeHealth: {
      ...snapshot.runtimeHealth,
      desktopSession: {
        state: "controllable",
        frontmostLocalizedName: "Finder"
      }
    },
    providers: {
      ...snapshot.providers,
      planner: {
        provider: "planner",
        mode: "external-cua",
        label: "External CUA",
        health: "available",
        endpoint: "https://cua.example.test/plan?token=planner-secret"
      }
    },
    alerts: []
  };
}

function createActivityFeedDashboardSnapshot(): DashboardSnapshot {
  return {
    ...createRuntimeSnapshotDashboardSnapshot(),
    currentTurn: {
      ...createRuntimeSnapshotDashboardSnapshot().currentTurn,
      chromeControlActivity: {
        kind: "chrome-control-action",
        title: "Chrome fill",
        target: {
          app: "Google Chrome",
          host: "example.test",
          tabId: 42
        },
        result: "verified",
        command: "/repo/dist/skfiy chrome fill --selector #token --text typed-secret --json",
        timestamp: "2026-06-20T00:00:30.000Z"
      }
    }
  };
}

function createLongHorizonDashboardSnapshot(): DashboardSnapshot {
  return {
    ...snapshot,
    longHorizon: {
      state: "observing",
      session: "money-run",
      source: "tmux-read-only-probe",
      mutatesSession: false,
      summary: {
        windowCount: 2,
        paneCount: 3,
        activePaneIds: ["%1"],
        deadPaneIds: []
      },
      activePane: {
        id: "%1",
        windowName: "agent",
        currentCommand: "zsh",
        title: "main",
        recentTailPreview: "building...\nwaiting for next event"
      },
      signals: [],
      recommendation: {
        action: "continue_observing",
        reason: "money-run has 2 windows, 3 panes, and no obvious block markers.",
        mutatesSession: false
      },
      probeCommands: [
        "tmux has-session -t money-run",
        "tmux capture-pane -p -t %1 -S -120"
      ]
    }
  };
}

function createProviderSettingsPayload(planner: {
  mode: "local-deterministic" | "external-cua" | "disabled";
  externalProviderLabel: string;
  externalEndpoint?: string;
  externalApiKeyConfigured: boolean;
}): DashboardProviderSettingsResponse {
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
        providers: [
          {
            provider: "assistant",
            id: "codex",
            label: "Codex",
            selected: true,
            configured: true,
            readiness: "chat-ready",
            binaryPath: "/opt/homebrew/bin/codex",
            binarySource: "env",
            resolvedBinaryPath: "/opt/homebrew/bin/codex"
          },
          {
            provider: "assistant",
            id: "claude-code",
            label: "Claude Code",
            selected: false,
            configured: true,
            readiness: "unavailable",
            binaryPath: "missing-claude",
            binarySource: "default",
            lastError: "missing-claude not found"
          },
          {
            provider: "assistant",
            id: "hermes",
            label: "Hermes",
            selected: false,
            configured: true,
            readiness: "chat-ready",
            binaryPath: "/Users/tester/.local/bin/hermes",
            binarySource: "default"
          }
        ]
      },
      planner: {
        provider: "planner",
        mode: planner.mode,
        label: planner.externalProviderLabel,
        health: planner.mode === "disabled" ? "unavailable" : "available",
        endpoint: planner.externalEndpoint,
        externalProviderLabel: planner.externalProviderLabel,
        externalEndpoint: planner.externalEndpoint,
        externalApiKeyConfigured: planner.externalApiKeyConfigured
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
