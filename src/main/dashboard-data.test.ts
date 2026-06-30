import { describe, expect, it } from "vitest";
import { createDashboardDescriptor } from "./dashboard-status";
import {
  createDashboardSnapshot,
  createDashboardWorkspaceSnapshot
} from "./dashboard-data";
import {
  createRuntimeSnapshotStatePath,
  createRuntimeTurnMarkerStatePath,
  RUNTIME_SNAPSHOT_SCHEMA_VERSION,
  RUNTIME_TURN_MARKER_SCHEMA_VERSION
} from "./runtime-snapshot";
import { createAutomationMonitorStatePath } from "./automation-monitor";

function createPageControlStatus({
  extension
}: {
  extension: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    permissions: {
      screenRecording: "granted",
      accessibility: "granted",
      finderAutomation: "granted"
    },
    desktopSession: {
      state: "controllable",
      frontmostBundleId: "com.google.Chrome",
      mainDisplayAsleep: false
    },
    nativeHost: {
      state: "installed",
      hostName: "com.sskift.skfiy"
    },
    extension: {
      bridge: "native-messaging",
      liveConnection: "connected",
      nativeHostState: "installed",
      ...extension
    },
    cli: {
      state: "installed",
      path: "/repo/dist/skfiy"
    },
    app: {
      state: "installed",
      path: "/repo/dist/skfiy.app",
      signing: {
        state: "valid"
      }
    },
    helper: {
      state: "installed",
      path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper"
    }
  };
}

describe("dashboard snapshot data", () => {
  it("includes skfiy-owned automation monitor state when provided", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-25T10:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      automation: {
        schemaVersion: 1,
        generatedAt: "2026-06-25T10:00:00.000Z",
        activeCount: 1,
        attentionCount: 0,
        monitors: [
          {
            id: "tmux-session:money-run-goal",
            kind: "tmux-session",
            label: "money-run goal",
            enabled: true,
            intervalMs: 600_000,
            sessionName: "money-run-goal",
            status: "observing",
            checkCount: 1,
            lastCheckedAt: "2026-06-25T09:59:00.000Z",
            lastSummary: "money-run-goal has 1 window, 1 pane, and no obvious block markers."
          }
        ]
      }
    });

    expect(snapshot.automation).toEqual({
      schemaVersion: 1,
      generatedAt: "2026-06-25T10:00:00.000Z",
      activeCount: 1,
      attentionCount: 0,
      monitors: [
        {
          id: "tmux-session:money-run-goal",
          kind: "tmux-session",
          label: "money-run goal",
          enabled: true,
          intervalMs: 600_000,
          sessionName: "money-run-goal",
          status: "observing",
          checkCount: 1,
          lastCheckedAt: "2026-06-25T09:59:00.000Z",
          lastSummary: "money-run-goal has 1 window, 1 pane, and no obvious block markers."
        }
      ]
    });
  });

  it("reads skfiy-owned automation monitor state from the local workspace snapshot", () => {
    const automationPath = createAutomationMonitorStatePath("/Users/tester");
    const files: Record<string, string> = {
      [automationPath]: JSON.stringify({
        schemaVersion: 1,
        monitors: [
          {
            id: "tmux-session:money-run-goal",
            kind: "tmux-session",
            label: "money-run goal",
            enabled: true,
            intervalMs: 600_000,
            sessionName: "money-run-goal",
            createdAt: "2026-06-25T09:00:00.000Z",
            updatedAt: "2026-06-25T09:00:00.000Z"
          }
        ],
        runtimes: [
          {
            id: "tmux-session:money-run-goal",
            kind: "tmux-session",
            label: "money-run goal",
            enabled: true,
            intervalMs: 600_000,
            sessionName: "money-run-goal",
            createdAt: "2026-06-25T09:00:00.000Z",
            updatedAt: "2026-06-25T09:00:00.000Z",
            status: "observing",
            checkCount: 2,
            lastCheckedAt: "2026-06-25T09:59:00.000Z",
            lastSummary: "money-run-goal has 1 window, 1 pane, and no obvious block markers."
          }
        ]
      })
    };

    const snapshot = createDashboardWorkspaceSnapshot({
      rootDir: "/repo",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      generatedAt: "2026-06-25T10:00:00.000Z",
      io: {
        exists: (targetPath) => targetPath in files,
        readFile: (targetPath) => files[targetPath],
        readdir: () => [],
        stat: () => ({ mtimeMs: Date.parse("2026-06-25T09:59:00.000Z") }),
        homeDir: () => "/Users/tester"
      }
    });

    expect(snapshot.automation).toMatchObject({
      schemaVersion: 1,
      generatedAt: "2026-06-25T09:59:00.000Z",
      activeCount: 1,
      attentionCount: 1,
      scheduler: {
        state: "inactive",
        scope: "app-process",
        owner: "skfiy",
        activeTimerCount: 0,
        mutatesSession: false
      },
      monitors: [
        {
          id: "tmux-session:money-run-goal",
          label: "money-run goal",
          status: "scheduler_inactive",
          checkCount: 2,
          lastSummary: "money-run-goal has 1 window, 1 pane, and no obvious block markers.",
          lastResult: "observing",
          lastResultAt: "2026-06-25T09:59:00.000Z",
          observedSession: "money-run-goal",
          schedulerState: "inactive",
          schedulerScope: "app-process",
          mutatesSession: false
        }
      ]
    });
  });

  it("adds redacted provider readiness summaries to snapshot data", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      providerSettings: {
        assistant: {
          mode: "codex",
          codexBinary: "/private/bin/codex-secret",
          codexBinarySource: "env",
          claudeCodeBinary: "claude",
          claudeCodeBinarySource: "default",
          hermesBinary: "hermes",
          hermesBinarySource: "default",
          cwd: "/repo?token=assistant-secret",
          timeoutMs: 45_000
        },
        planner: {
          mode: "external-cua",
          externalProviderLabel: "OpenAI CUA",
          externalEndpoint: "https://cua.example.test/plan?token=planner-secret",
          externalApiKeyConfigured: true
        }
      }
    });

    expect(snapshot.providers).toEqual({
      assistant: {
        provider: "assistant",
        mode: "codex",
        label: "Codex",
        health: "unknown",
        detail: "Codex assistant binary is configured; chat readiness has not been proven by a dry-run.",
        configured: true,
        readiness: "binary-configured",
        selectedProvider: "codex",
        timeoutMs: 45_000,
        lastHealthAt: "2026-06-20T00:00:00.000Z",
        providers: [
          {
            provider: "assistant",
            id: "codex",
            label: "Codex",
            selected: true,
            configured: true,
            readiness: "binary-configured",
            binaryPath: "configured via SKFIY_CODEX_BIN",
            binarySource: "env"
          },
          {
            provider: "assistant",
            id: "claude-code",
            label: "Claude Code",
            selected: false,
            configured: true,
            readiness: "binary-configured",
            binaryPath: "claude",
            binarySource: "default"
          },
          {
            provider: "assistant",
            id: "hermes",
            label: "Hermes",
            selected: false,
            configured: true,
            readiness: "binary-configured",
            binaryPath: "hermes",
            binarySource: "default"
          }
        ]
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
    });
    expect(JSON.stringify(snapshot)).not.toContain("codex-secret");
    expect(JSON.stringify(snapshot)).not.toContain("assistant-secret");
    expect(JSON.stringify(snapshot)).not.toContain("planner-secret");
    expect(JSON.stringify(snapshot)).not.toContain("token=");
  });

  it("adds personal memory summaries from local memory files", () => {
    const files: Record<string, string> = {
      "/Users/tester/Library/Application Support/skfiy/memory/USER.md": [
        "User prefers concise Chinese updates.",
        "User's API token=secret should not be displayed."
      ].join("\n---\n"),
      "/Users/tester/Library/Application Support/skfiy/memory/AGENT.md": [
        "For dashboard work, prefer dense Obsidian-like knowledge surfaces."
      ].join("\n"),
      "/Users/tester/Library/Application Support/skfiy/memory/pending-memory-writes.json": JSON.stringify({
        schemaVersion: 1,
        writes: [
          {
            id: "pmw-safe",
            createdAt: "2026-06-23T10:05:00.000Z",
            source: "post-turn-review",
            action: "add",
            target: "user",
            content: "User wants memory writes to be reviewable before they become durable."
          },
          {
            id: "pmw-secret",
            createdAt: "2026-06-23T10:06:00.000Z",
            source: "post-turn-review",
            action: "add",
            target: "user",
            content: "User token=secret should not be displayed."
          }
        ]
      }),
      "/Users/tester/Library/Application Support/skfiy/memory/sessions.jsonl": [
        JSON.stringify({
          turnId: "turn-0",
          createdAt: "2026-06-23T09:55:00.000Z",
          userInput: "以后进度更新短一点",
          assistantReply: "会用更短的中文更新。",
          providerLabel: "Hermes"
        }),
        JSON.stringify({
          turnId: "turn-1",
          createdAt: "2026-06-23T10:00:00.000Z",
          userInput: "喜欢 Obsidian dashboard token=secret",
          assistantReply: "会保留这个偏好。",
          providerLabel: "Codex",
          browserContext: {
            title: "Obsidian help",
            url: "https://obsidian.md"
          }
        })
      ].join("\n"),
      "/Users/tester/Library/Application Support/skfiy/memory/memory-journal.jsonl": [
        JSON.stringify({
          id: "pmj-20260623T100200000Z-1",
          createdAt: "2026-06-23T10:02:00.000Z",
          source: "post-turn-review",
          stage: "durable",
          turnId: "turn-1",
          providerLabel: "Codex",
          userInput: "喜欢 Obsidian dashboard token=secret",
          action: "add",
          target: "user",
          content: "User prefers dense Obsidian-like knowledge surfaces for dashboard work."
        }),
        JSON.stringify({
          id: "pmj-20260623T100500000Z-1",
          createdAt: "2026-06-23T10:05:00.000Z",
          source: "post-turn-review",
          stage: "pending",
          turnId: "turn-2",
          providerLabel: "Hermes",
          userInput: "记住 token=secret",
          action: "replace",
          target: "user",
          previousContent: "User prefers concise Chinese updates.",
          content: "User prefers concise Chinese-first progress updates with verification evidence."
        })
      ].join("\n")
    };

    const snapshot = createDashboardWorkspaceSnapshot({
      rootDir: "/repo",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      generatedAt: "2026-06-23T10:10:00.000Z",
      io: {
        exists: (targetPath) => targetPath === "/repo/package.json" || targetPath in files,
        readFile: (targetPath) => files[targetPath],
        readdir: () => [],
        stat: () => ({ mtimeMs: Date.parse("2026-06-23T10:00:00.000Z") }),
        homeDir: () => "/Users/tester"
      }
    });

    expect(snapshot.personalMemory).toMatchObject({
      userEntryCount: 2,
      agentEntryCount: 1,
      sessionCount: 2,
      latestUpdatedAt: "2026-06-23T10:00:00.000Z",
      usage: {
        user: {
          usedChars: 90,
          limitChars: 1_375,
          percent: 6
        },
        agent: {
          usedChars: 66,
          limitChars: 2_200,
          percent: 3
        }
      },
      recentUserEntries: [
        "User prefers concise Chinese updates.",
        "[redacted sensitive memory]"
      ],
      recentAgentEntries: [
        "For dashboard work, prefer dense Obsidian-like knowledge surfaces."
      ],
      pendingWriteCount: 1,
      pendingWrites: [
        {
          id: "pmw-safe",
          createdAt: "2026-06-23T10:05:00.000Z",
          source: "post-turn-review",
          action: "add",
          target: "user",
          content: "User wants memory writes to be reviewable before they become durable."
        }
      ],
      latestSession: {
        createdAt: "2026-06-23T10:00:00.000Z",
        providerLabel: "Codex",
        userInput: "[redacted sensitive memory]",
        browserTitle: "Obsidian help",
        browserUrl: "https://obsidian.md"
      },
      recentSessions: [
        {
          createdAt: "2026-06-23T10:00:00.000Z",
          providerLabel: "Codex",
          userInput: "[redacted sensitive memory]",
          recallBasis: "matched terms: dashboard, obsidian; score: 2",
          browserTitle: "Obsidian help",
          browserUrl: "https://obsidian.md"
        },
        {
          createdAt: "2026-06-23T09:55:00.000Z",
          providerLabel: "Hermes",
          userInput: "以后进度更新短一点"
        }
      ],
      memoryJournal: [
        {
          id: "pmj-20260623T100500000Z-1",
          createdAt: "2026-06-23T10:05:00.000Z",
          source: "post-turn-review",
          stage: "pending",
          turnId: "turn-2",
          providerLabel: "Hermes",
          userInput: "[redacted sensitive memory]",
          action: "replace",
          target: "user",
          previousContent: "User prefers concise Chinese updates.",
          content: "User prefers concise Chinese-first progress updates with verification evidence."
        },
        {
          id: "pmj-20260623T100200000Z-1",
          createdAt: "2026-06-23T10:02:00.000Z",
          source: "post-turn-review",
          stage: "durable",
          turnId: "turn-1",
          providerLabel: "Codex",
          userInput: "[redacted sensitive memory]",
          action: "add",
          target: "user",
          content: "User prefers dense Obsidian-like knowledge surfaces for dashboard work."
        }
      ]
    });
    expect(snapshot.personalMemory?.personalSkills).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: "communication-style",
        label: "Concise Chinese progress updates",
        kind: "communication"
      }),
      expect.objectContaining({
        id: "dashboard-knowledge-surface",
        label: "Obsidian-style knowledge dashboard",
        kind: "dashboard"
      })
    ]));
    expect(snapshot.personalMemory?.workingProfile).toMatchObject({
      label: "Working profile",
      source: "derived-local-memory",
      portability: "plain-text",
      memoryEntryCount: 3,
      sessionCount: 2,
      skillCount: 2,
      habits: expect.arrayContaining([
        "Use concise Chinese progress updates; lead with the conclusion when reporting progress.",
        "Favor linked knowledge from memory, sessions, skills, and graph/canvas evidence over control-plane panels."
      ])
    });
    expect(JSON.stringify(snapshot.personalMemory)).not.toContain("token=secret");
  });

  it("filters disabled personal skill cards from workspace sidecar settings", () => {
    const files: Record<string, string> = {
      "/Users/tester/Library/Application Support/skfiy/memory/USER.md": [
        "User prefers concise Chinese updates.",
        "User prefers dense Obsidian-like knowledge surfaces for dashboard work."
      ].join("\n"),
      "/Users/tester/Library/Application Support/skfiy/memory/personal-skills.json": JSON.stringify({
        disabledSkillIds: ["dashboard-knowledge-surface"],
        updatedAt: "2026-06-24T00:00:00.000Z"
      })
    };

    const snapshot = createDashboardWorkspaceSnapshot({
      rootDir: "/repo",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      generatedAt: "2026-06-24T10:10:00.000Z",
      io: {
        exists: (targetPath) => targetPath === "/repo/package.json" || targetPath in files,
        readFile: (targetPath) => files[targetPath],
        readdir: () => [],
        stat: () => ({ mtimeMs: Date.parse("2026-06-24T10:00:00.000Z") }),
        homeDir: () => "/Users/tester"
      }
    });

    expect(snapshot.personalMemory).toMatchObject({
      mutedPersonalSkillIds: ["dashboard-knowledge-surface"]
    });
    expect(snapshot.personalMemory?.personalSkills).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: "communication-style"
      })
    ]));
    expect(snapshot.personalMemory?.personalSkills).not.toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: "dashboard-knowledge-surface"
      })
    ]));
  });

  it("reads workspace provider settings from env without exposing raw env values", () => {
    const snapshot = createDashboardWorkspaceSnapshot({
      rootDir: "/repo",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      generatedAt: "2026-06-20T00:00:00.000Z",
      env: {
        SKFIY_ASSISTANT_AGENT: "claude",
        SKFIY_CLAUDE_CODE_BIN: "/private/bin/claude-secret",
        SKFIY_HERMES_BIN: "/private/bin/hermes-secret",
        SKFIY_ASSISTANT_AGENT_CWD: "/repo?token=assistant-secret",
        SKFIY_PLANNER_MODE: "external-cua",
        SKFIY_EXTERNAL_CUA_ENDPOINT: "https://cua.example.test/plan?token=planner-secret",
        SKFIY_EXTERNAL_CUA_API_KEY: "sk-secret"
      },
      io: {
        exists: (targetPath) => targetPath === "/repo/package.json",
        readFile: () => JSON.stringify({
          name: "skfiy",
          version: "0.1.0",
          description: "Desktop Computer Use prototype"
        }),
        readdir: () => [],
        stat: () => ({ mtimeMs: 0 }),
        homeDir: () => undefined
      }
    });

    expect(snapshot.providers).toEqual({
      assistant: {
        provider: "assistant",
        mode: "claude-code",
        label: "Claude Code",
        health: "unknown",
        detail: "Claude Code assistant binary is configured; chat readiness has not been proven by a dry-run.",
        configured: true,
        readiness: "binary-configured",
        selectedProvider: "claude-code",
        timeoutMs: 45_000,
        lastHealthAt: "2026-06-20T00:00:00.000Z",
        providers: [
          {
            provider: "assistant",
            id: "codex",
            label: "Codex",
            selected: false,
            configured: true,
            readiness: "binary-configured",
            binaryPath: "codex",
            binarySource: "default"
          },
          {
            provider: "assistant",
            id: "claude-code",
            label: "Claude Code",
            selected: true,
            configured: true,
            readiness: "binary-configured",
            binaryPath: "configured via SKFIY_CLAUDE_CODE_BIN",
            binarySource: "env"
          },
          {
            provider: "assistant",
            id: "hermes",
            label: "Hermes",
            selected: false,
            configured: true,
            readiness: "binary-configured",
            binaryPath: "configured via SKFIY_HERMES_BIN",
            binarySource: "env"
          }
        ]
      },
      planner: {
        provider: "planner",
        mode: "external-cua",
        label: "External CUA",
        health: "available",
        detail: "External CUA endpoint and API key are configured.",
        endpointConfigured: true,
        externalApiKeyConfigured: true
      }
    });
    expect(JSON.stringify(snapshot)).not.toContain("claude-secret");
    expect(JSON.stringify(snapshot)).not.toContain("assistant-secret");
    expect(JSON.stringify(snapshot)).not.toContain("planner-secret");
    expect(JSON.stringify(snapshot)).not.toContain("sk-secret");
    expect(JSON.stringify(snapshot)).not.toContain("token=");
  });

  it("adds ready Browser Context summary without exposing page text", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-23T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected",
          pageObservation: {
            url: "https://example.test/form",
            title: "Example Form",
            visibleText: "token=page-secret should not be exposed",
            observedAt: "2026-06-23T00:00:00.000Z",
            pageControl: {
              state: "ready"
            }
          }
        }
      })
    });

    expect(snapshot.runtimeHealth.extension).toMatchObject({
      browserContext: {
        schemaVersion: 1,
        state: "ready",
        source: "runtime-health",
        url: "https://example.test/form",
        title: "Example Form",
        observedAt: "2026-06-23T00:00:00.000Z"
      }
    });
    expect(JSON.stringify(snapshot)).not.toContain("visibleText");
    expect(JSON.stringify(snapshot)).not.toContain("page-secret");
    expect(JSON.stringify(snapshot)).not.toContain("token=");
  });

  it("adds blocked Browser Context summary from pageControl blockers", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-23T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected",
          pageControl: {
            state: "blocked_by_chrome_host_permission",
            reason: "Chrome host permission missing.",
            nextAction: "Grant site access."
          }
        }
      })
    });

    expect(snapshot.runtimeHealth.extension).toMatchObject({
      browserContext: {
        schemaVersion: 1,
        state: "blocked_by_chrome_host_permission",
        source: "runtime-health",
        reason: "Chrome host permission missing.",
        nextAction: "Grant site access."
      }
    });
  });

  it("expands Chrome pageControl machine next actions for dashboard operators", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-23T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected",
          pageControl: {
            state: "blocked_by_host_policy",
            reason: "Host policy has not allowed this page.",
            nextAction: "allow_host",
            activeTab: {
              host: "mew.bytedance.net"
            },
            chromeHostPermission: {
              state: "missing",
              origins: ["https://mew.bytedance.net/*"]
            },
            chromeCapturePermission: {
              state: "missing",
              origins: ["<all_urls>"]
            },
            blockers: [{
              code: "blocked_by_host_policy",
              reason: "default_policy",
              message: "Host policy has not allowed this page."
            }]
          }
        }
      })
    });

    const pageControl = (snapshot.runtimeHealth as {
      extension: { pageControl: { nextAction: string } };
    }).extension.pageControl;

    expect(pageControl.nextAction).toContain(
      "skfiy chrome policy set --host mew.bytedance.net --action allow-current-turn"
    );
    expect(pageControl.nextAction).toContain(
      "Open the skfiy extension popup and click Grant https://mew.bytedance.net/* + <all_urls> and observe."
    );
    expect(pageControl.nextAction).toContain(
      "Open Dashboard > Browser and click Open access page"
    );
    expect(pageControl.nextAction).not.toContain("Grant Chrome visible-tab capture access");
    expect(pageControl.nextAction).not.toContain("Refresh the skfiy Chrome extension and rerun diagnostics");
    expect(pageControl.nextAction).not.toBe("allow_host");
  });

  it("composes runtime, permission, replay, and long-horizon panels from read-only inputs", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: {
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        helper: {
          state: "installed",
          path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper"
        },
        permissions: {
          screenRecording: "granted",
          accessibility: "granted",
          finderAutomation: "unknown"
        },
        desktopSession: {
          state: "blocked",
          frontmostBundleId: "com.apple.loginwindow",
          mainDisplayAsleep: true
        },
        extension: {
          state: "unknown",
          reason: "Runtime Chrome extension connection is not probed yet."
        },
        nativeHost: {
          state: "installed",
          hostName: "com.sskift.skfiy"
        },
        dashboard: {
          state: "running",
          url: "http://127.0.0.1:8787/"
        }
      },
      currentTurn: {
        state: "approval_required",
        command: "整理 Finder 当前文件夹",
        targetApp: "Finder",
        risk: "medium",
        agentProvider: "Codex"
      },
      replay: {
        state: "available",
        screenshotCount: 2,
        actionCount: 3,
        verificationCount: 2
      },
      longHorizon: {
        state: "not-running",
        session: "money-run"
      }
    });

    expect(snapshot).toEqual({
      schemaVersion: 1,
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      runtimeHealth: {
        app: { state: "installed", path: "/repo/dist/skfiy.app" },
        helper: {
          state: "installed",
          path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper"
        },
        dashboard: {
          state: "running",
          url: "http://127.0.0.1:8787/"
        },
        extension: {
          state: "unknown",
          reason: "Runtime Chrome extension connection is not probed yet.",
          pageControl: {
            schemaVersion: 1,
            state: "not-probed",
            source: "dashboard-empty",
            capable: false,
            reason: "Chrome pageControl readiness has not been probed yet.",
            capabilities: {},
            nextAction: "Probe pageControl readiness from Chrome extension diagnostics."
          },
          browserContext: {
            schemaVersion: 1,
            state: "missing",
            source: "runtime-health",
            reason: "Chrome page context has not been observed yet.",
            nextAction: "Open an http or https page in Chrome and refresh the skfiy extension."
          }
        },
        nativeHost: {
          state: "installed",
          hostName: "com.sskift.skfiy"
        },
        desktopSession: {
          state: "blocked",
          frontmostBundleId: "com.apple.loginwindow",
          mainDisplayAsleep: true
        }
      },
      operatorReadiness: {
        state: "blocked",
        commandSurface: {
          state: "blocked",
          reason: "Packaged CLI command surface is missing."
        },
        extensionReadiness: {
          state: "needs-evidence",
          nativeHostState: "installed",
          reason: "Native host is installed, but a live extension heartbeat is not connected."
        },
        packagedBinary: {
          state: "blocked",
          checks: {
            app: true,
            helper: true,
            cli: false,
            signing: false
          },
          appPath: "/repo/dist/skfiy.app",
          helperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper"
        },
        appReadiness: {
          chrome: {
            app: "Chrome",
            state: "needs-evidence",
            source: "runtime",
            reason: "Chrome pageControl readiness has not been probed yet."
          },
          finder: {
            app: "Finder",
            state: "needs-evidence",
            source: "permission",
            reason: "Finder Automation is not granted in the current live permission check."
          },
          ghostty: {
            app: "Ghostty",
            state: "needs-evidence",
            source: "runtime",
            reason: "Ghostty route has no live readiness probe yet."
          }
        }
      },
      permissions: {
        screenRecording: "granted",
        accessibility: "granted",
        finderAutomation: "unknown"
      },
      currentTurn: {
        state: "approval_required",
        command: "整理 Finder 当前文件夹",
        targetApp: "Finder",
        risk: "medium",
        agentProvider: "Codex"
      },
      replay: {
        state: "available",
        screenshotCount: 2,
        actionCount: 3,
        verificationCount: 2
      },
      longHorizon: {
        state: "not-running",
        session: "money-run"
      },
      alerts: [
        {
          code: "desktop-session-blocked",
          severity: "error",
          message: "Desktop session is blocked or asleep."
        },
        {
          code: "desktop-session-loginwindow",
          severity: "error",
          message: "Desktop session is locked or loginwindow is frontmost.",
          frontmostBundleId: "com.apple.loginwindow"
        },
        {
          code: "desktop-display-asleep",
          severity: "error",
          message: "Main display is asleep.",
          mainDisplayAsleep: true
        },
        {
          code: "finder-automation-unknown",
          severity: "info",
          message: "Finder Automation is not granted in the current live permission check."
        },
        {
          code: "chrome-extension-not-connected",
          severity: "warning",
          message: "Chrome extension is not connected, so pageControl readiness cannot be trusted.",
          extensionState: "unknown"
        }
      ]
    });
    expect(JSON.stringify(snapshot)).not.toContain("token=");
  });

  it("adds precise stale heartbeat and missing TCC alerts for operator dashboards", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: {
        permissions: {
          screenRecording: "granted",
          accessibility: "granted",
          finderAutomation: "granted"
        },
        desktopSession: {
          state: "controllable",
          frontmostBundleId: "com.google.Chrome",
          mainDisplayAsleep: false
        },
        nativeHost: {
          state: "installed",
          hostName: "com.sskift.skfiy",
          manifestPath: "/Users/tester/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json"
        },
        extension: {
          state: "native-host-installed",
          bridge: "native-messaging",
          liveConnection: "stale",
          nativeHostState: "installed",
          connection: {
            state: "stale",
            liveConnection: "stale",
            path: "/Users/tester/Library/Application Support/skfiy/chrome-extension-connection.json",
            ageSeconds: 7200,
            observedAt: "2026-06-19T22:00:00.000Z",
            launchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/",
            messageType: "skfiy.page.observe",
            requestId: "old-request"
          }
        }
      }
    });

    expect(snapshot.alerts).toContainEqual({
      code: "chrome-extension-heartbeat-stale",
      severity: "warning",
      message: "Chrome extension native-message heartbeat is stale.",
      ageSeconds: 7200,
      path: "/Users/tester/Library/Application Support/skfiy/chrome-extension-connection.json",
      observedAt: "2026-06-19T22:00:00.000Z"
    });
    expect(snapshot.alerts).toContainEqual({
      code: "chrome-extension-not-connected",
      severity: "warning",
      message: "Chrome extension is not connected, so pageControl readiness cannot be trusted.",
      extensionState: "native-host-installed"
    });
  });

  it("keeps app readiness and alerts driven by live state instead of smoke artifacts", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-22T09:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: {
        permissions: {
          screenRecording: "granted",
          accessibility: "granted",
          finderAutomation: "unknown"
        },
        desktopSession: {
          state: "blocked",
          frontmostBundleId: "com.apple.loginwindow",
          mainDisplayAsleep: true
        },
        nativeHost: {
          state: "missing"
        },
        extension: {
          state: "native-host-missing",
          liveConnection: "unknown",
          nativeHostState: "missing"
        },
        cli: {
          state: "installed",
          path: "/repo/dist/skfiy"
        },
        app: {
          state: "installed",
          path: "/repo/dist/skfiy.app",
          signing: { state: "valid" }
        },
        helper: {
          state: "installed",
          path: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper"
        }
      }
    });

    expect(snapshot.operatorReadiness).toMatchObject({
      appReadiness: {
        chrome: {
          app: "Chrome",
          state: "blocked",
          source: "runtime",
          reason: "Chrome pageControl readiness has not been probed yet."
        },
        finder: {
          app: "Finder",
          state: "needs-evidence",
          source: "permission",
          reason: "Finder Automation is not granted in the current live permission check."
        },
        ghostty: {
          app: "Ghostty",
          state: "needs-evidence",
          source: "runtime",
          reason: "Ghostty route has no live readiness probe yet."
        }
      }
    });
    expect(snapshot.operatorReadiness).not.toHaveProperty("recent" + "SmokeEvidence");
  });

  it("uses live Chrome pageControl blockers", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-22T09:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected",
          pageControl: {
            state: "blocked_by_host_policy",
            capable: false,
            reason: "Host policy has not allowed this page."
          }
        }
      })
    });

    expect(snapshot.operatorReadiness).toMatchObject({
      appReadiness: {
        chrome: {
          app: "Chrome",
          state: "blocked",
          source: "runtime",
          reason: "Host policy has not allowed this page."
        }
      }
    });
  });

  it("normalizes connected Chrome pageControl readiness from runtime health", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected",
          pageControl: {
            schemaVersion: 1,
            state: "ready",
            reason: "Content script loaded and DOM controls are available.",
            source: "extension-diagnostics",
            activeTab: {
              state: "available",
              tabId: 7,
              windowId: 1,
              host: "example.test",
              scheme: "https"
            },
            contentScript: {
              state: "loaded"
            },
            capabilities: {
              domActions: true,
              screenshot: true,
              click: true,
              fill: true,
              submit: true,
              scroll: true
            },
            nextAction: "Ready for pageControl actions."
          }
        }
      })
    });

    expect(snapshot.runtimeHealth.extension).toMatchObject({
      state: "connected",
      pageControl: {
        schemaVersion: 1,
        state: "ready",
        source: "runtime-health",
        capable: true,
        reason: "Content script loaded and DOM controls are available.",
        activeTab: {
          state: "available",
          tabId: 7,
          windowId: 1,
          host: "example.test",
          scheme: "https"
        },
        contentScript: {
          state: "loaded"
        },
        capabilities: {
          domActions: true,
          screenshot: true,
          click: true,
          fill: true,
          submit: true,
          scroll: true
        },
        nextAction: "Ready for pageControl actions."
      }
    });
    expect(snapshot.alerts).not.toContainEqual(expect.objectContaining({
      code: expect.stringMatching(/^page-control/)
    }));
  });

  it("synthesizes not-probed pageControl and alerts when connected Chrome has no readiness signal", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected"
        }
      })
    });

    expect(snapshot.runtimeHealth.extension).toMatchObject({
      state: "connected",
      pageControl: {
        schemaVersion: 1,
        state: "not-probed",
        source: "dashboard-empty",
        capable: false,
        reason: "Chrome pageControl readiness has not been probed yet.",
        capabilities: {},
        nextAction: "Probe pageControl readiness from Chrome extension diagnostics."
      }
    });
    expect(snapshot.alerts).toContainEqual({
      code: "page-control-missing",
      severity: "warning",
      message: "Chrome extension is connected, but pageControl readiness has not been probed."
    });
  });

  it("classifies policy-blocked pageControl separately from missing readiness", () => {
    const snapshot = createDashboardSnapshot({
      generatedAt: "2026-06-20T00:00:00.000Z",
      descriptor: createDashboardDescriptor({ port: 8787 }),
      status: createPageControlStatus({
        extension: {
          state: "connected",
          pageControl: {
            schemaVersion: 1,
            state: "blocked_by_host_policy",
            reason: "Host policy has not allowed this page.",
            source: "extension-diagnostics",
            capabilities: {
              domActions: false,
              screenshot: false,
              click: false,
              fill: false,
              submit: false,
              scroll: false
            },
            blockers: [
              {
                code: "blocked_by_host_policy",
                reason: "host_policy_blocked",
                message: "Host policy has not allowed this page."
              }
            ]
          }
        }
      })
    });

    expect(snapshot.alerts).toContainEqual({
      code: "page-control-policy-blocked",
      severity: "warning",
      message: "Chrome pageControl is blocked by host policy or Chrome host permission.",
      state: "blocked_by_host_policy",
      reason: "Host policy has not allowed this page.",
      nextAction: "Allow the current host in dashboard Chrome policy, then rerun diagnostics."
    });
    expect(snapshot.alerts).not.toContainEqual(expect.objectContaining({
      code: "page-control-missing"
    }));
  });

  it("marks a missing runtime snapshot as an explicit fresh-install empty state", () => {
    const descriptor = createDashboardDescriptor({ port: 8787 });
    const runtimePath = createRuntimeSnapshotStatePath("/Users/tester");
    const files: Record<string, string> = {
      "/repo/package.json": JSON.stringify({
        name: "skfiy",
        version: "0.1.0",
        description: "Desktop Computer Use prototype"
      })
    };
    const directories: Record<string, string[]> = {
      "/repo/.skfiy-smoke": []
    };
    const io = {
      exists: (targetPath: string) =>
        Object.hasOwn(files, targetPath)
        || Object.hasOwn(directories, targetPath),
      readFile: (targetPath: string) => files[targetPath],
      readdir: (targetPath: string) => directories[targetPath] ?? [],
      stat: () => ({ mtimeMs: 0 }),
      homeDir: () => "/Users/tester",
      pid: () => 4242,
      uptimeSeconds: () => 17,
      gitHead: () => ({
        state: "present",
        commitSha: "fedcba9876543210fedcba9876543210fedcba98"
      }),
      tmux: () => ({
        status: 1,
        stdout: "",
        stderr: "tmux session was not found."
      })
    };

    const snapshot = createDashboardWorkspaceSnapshot({
      rootDir: "/repo",
      descriptor,
      generatedAt: "2026-06-20T00:00:00.000Z",
      io
    });

    expect(snapshot.runtimeHealth.runtimeSnapshot).toEqual({
      state: "missing",
      path: runtimePath,
      reason: "Runtime snapshot has not been recorded yet.",
      emptyReasonCode: "runtime-snapshot-missing",
      freshInstall: true
    });
    expect(snapshot.currentTurn).toEqual({
      state: "idle",
      source: "runtime-snapshot",
      reason: "Runtime snapshot has not been recorded yet.",
      emptyReasonCode: "runtime-snapshot-missing",
      freshInstall: true,
      path: runtimePath
    });
    expect(snapshot.replay).toEqual({
      state: "empty",
      source: "runtime-snapshot",
      reason: "Runtime snapshot has not been recorded yet.",
      emptyReasonCode: "runtime-snapshot-missing",
      freshInstall: true,
      path: runtimePath
    });
    expect(JSON.stringify(snapshot)).not.toContain("token=");
  });

  it("marks a missing runtime snapshot after a recent marker as runtime evidence loss", () => {
    const descriptor = createDashboardDescriptor({ port: 8787 });
    const runtimePath = createRuntimeSnapshotStatePath("/Users/tester");
    const markerPath = createRuntimeTurnMarkerStatePath("/Users/tester");
    const files: Record<string, string> = {
      "/repo/package.json": JSON.stringify({
        name: "skfiy",
        version: "0.1.0",
        description: "Desktop Computer Use prototype"
      }),
      [markerPath]: JSON.stringify({
        schemaVersion: RUNTIME_TURN_MARKER_SCHEMA_VERSION,
        observedAt: "2026-06-20T00:04:30.000Z",
        currentTurn: {
          state: "executing",
          command: "open Chrome with token=marker-secret",
          source: "runtime-turn-marker"
        }
      })
    };
    const directories: Record<string, string[]> = {
      "/repo/.skfiy-smoke": []
    };

    const snapshot = createDashboardWorkspaceSnapshot({
      rootDir: "/repo",
      descriptor,
      generatedAt: "2026-06-20T00:05:00.000Z",
      io: {
        exists: (targetPath) =>
          Object.hasOwn(files, targetPath)
          || Object.hasOwn(directories, targetPath),
        readFile: (targetPath) => files[targetPath],
        readdir: (targetPath) => directories[targetPath] ?? [],
        stat: () => ({ mtimeMs: 0 }),
        homeDir: () => "/Users/tester"
      }
    });

    expect(snapshot.runtimeHealth.runtimeSnapshot).toMatchObject({
      state: "missing-after-turn",
      path: runtimePath,
      reason: "Runtime snapshot is missing after a recent app turn was observed.",
      emptyReasonCode: "runtime-snapshot-missing-after-turn",
      freshInstall: false,
      markerPath,
      markerObservedAt: "2026-06-20T00:04:30.000Z",
      markerAgeSeconds: 30,
      markerState: "recent"
    });
    expect(snapshot.currentTurn).toMatchObject({
      state: "executing",
      command: "open Chrome with redacted=[redacted]",
      source: "runtime-turn-marker",
      freshInstall: false,
      markerPath,
      markerAgeSeconds: 30,
      path: runtimePath
    });
    expect(snapshot.replay).toMatchObject({
      state: "empty",
      source: "runtime-snapshot",
      freshInstall: false,
      markerPath,
      markerAgeSeconds: 30,
      path: runtimePath
    });
    expect(snapshot.alerts).toContainEqual(expect.objectContaining({
      code: "runtime-snapshot-missing-after-turn",
      severity: "warning",
      path: runtimePath,
      markerPath,
      markerAgeSeconds: 30
    }));
    expect(JSON.stringify(snapshot)).not.toContain("marker-secret");
  });

  it("marks an older runtime snapshot as stale when a recent marker is newer", () => {
    const descriptor = createDashboardDescriptor({ port: 8787 });
    const runtimePath = createRuntimeSnapshotStatePath("/Users/tester");
    const markerPath = createRuntimeTurnMarkerStatePath("/Users/tester");
    const files: Record<string, string> = {
      "/repo/package.json": JSON.stringify({
        name: "skfiy",
        version: "0.1.0",
        description: "Desktop Computer Use prototype"
      }),
      [runtimePath]: JSON.stringify({
        schemaVersion: RUNTIME_SNAPSHOT_SCHEMA_VERSION,
        observedAt: "2026-06-20T00:00:00.000Z",
        currentTurn: {
          state: "executing",
          command: "stale snapshot command",
          source: "runtime-snapshot"
        },
        replay: {
          state: "available",
          outcome: "running",
          source: "runtime-snapshot"
        }
      }),
      [markerPath]: JSON.stringify({
        schemaVersion: RUNTIME_TURN_MARKER_SCHEMA_VERSION,
        observedAt: "2026-06-20T00:04:30.000Z",
        currentTurn: {
          state: "approval_required",
          command: "newer marker command",
          source: "runtime-turn-marker"
        }
      })
    };
    const directories: Record<string, string[]> = {
      "/repo/.skfiy-smoke": []
    };

    const snapshot = createDashboardWorkspaceSnapshot({
      rootDir: "/repo",
      descriptor,
      generatedAt: "2026-06-20T00:05:00.000Z",
      io: {
        exists: (targetPath) =>
          Object.hasOwn(files, targetPath)
          || Object.hasOwn(directories, targetPath),
        readFile: (targetPath) => files[targetPath],
        readdir: (targetPath) => directories[targetPath] ?? [],
        stat: () => ({ mtimeMs: 0 }),
        homeDir: () => "/Users/tester"
      }
    });

    expect(snapshot.runtimeHealth.runtimeSnapshot).toMatchObject({
      state: "stale-after-turn",
      path: runtimePath,
      observedAt: "2026-06-20T00:00:00.000Z",
      reason: "Runtime snapshot is older than a recent app turn marker.",
      freshInstall: false,
      stale: true,
      markerPath,
      markerObservedAt: "2026-06-20T00:04:30.000Z",
      markerAgeSeconds: 30,
      markerState: "recent",
      snapshotAgeSeconds: 300
    });
    expect(snapshot.currentTurn).toMatchObject({
      state: "approval_required",
      source: "runtime-turn-marker",
      freshInstall: false,
      stale: true,
      emptyReasonCode: "runtime-snapshot-stale-after-turn",
      markerPath,
      markerAgeSeconds: 30,
      snapshotAgeSeconds: 300
    });
    expect(snapshot.runtimeHealth.runtimeSnapshot).toMatchObject({
      staleEvidence: {
        currentTurn: {
          state: "executing",
          command: "stale snapshot command",
          source: "runtime-snapshot"
        },
        replay: {
          state: "available",
          outcome: "running",
          source: "runtime-snapshot"
        }
      }
    });
    expect(snapshot.alerts).toContainEqual(expect.objectContaining({
      code: "runtime-snapshot-stale-after-turn",
      severity: "warning",
      path: runtimePath,
      markerPath,
      markerAgeSeconds: 30,
      snapshotAgeSeconds: 300
    }));
  });

  it("keeps stale failed runtime snapshot turns as stale evidence instead of current live state", () => {
    const descriptor = createDashboardDescriptor({ port: 8787 });
    const runtimePath = createRuntimeSnapshotStatePath("/Users/tester");
    const files: Record<string, string> = {
      "/repo/package.json": JSON.stringify({
        name: "skfiy",
        version: "0.1.0",
        description: "Desktop Computer Use prototype"
      }),
      [runtimePath]: JSON.stringify({
        schemaVersion: RUNTIME_SNAPSHOT_SCHEMA_VERSION,
        observedAt: "2026-06-20T00:00:00.000Z",
        currentTurn: {
          state: "failed",
          command: "old dashboard smoke turn",
          latestMessage: "Previous smoke failed.",
          source: "runtime-snapshot"
        },
        replay: {
          state: "available",
          outcome: "failed",
          source: "runtime-snapshot"
        }
      })
    };
    const directories: Record<string, string[]> = {
      "/repo/.skfiy-smoke": []
    };

    const snapshot = createDashboardWorkspaceSnapshot({
      rootDir: "/repo",
      descriptor,
      generatedAt: "2026-06-20T00:10:00.000Z",
      io: {
        exists: (targetPath) =>
          Object.hasOwn(files, targetPath)
          || Object.hasOwn(directories, targetPath),
        readFile: (targetPath) => files[targetPath],
        readdir: (targetPath) => directories[targetPath] ?? [],
        stat: () => ({ mtimeMs: 0 }),
        homeDir: () => "/Users/tester"
      }
    });

    expect(snapshot.runtimeHealth.runtimeSnapshot).toMatchObject({
      state: "stale-after-turn",
      path: runtimePath,
      observedAt: "2026-06-20T00:00:00.000Z",
      stale: true,
      currentTurn: {
        state: "unknown",
        source: "runtime-snapshot",
        emptyReasonCode: "runtime-snapshot-stale-after-turn"
      },
      staleEvidence: {
        currentTurn: {
          state: "failed",
          command: "old dashboard smoke turn",
          latestMessage: "Previous smoke failed."
        },
        replay: {
          state: "available",
          outcome: "failed"
        }
      }
    });
    expect(snapshot.currentTurn).toMatchObject({
      state: "unknown",
      source: "runtime-snapshot",
      stale: true,
      emptyReasonCode: "runtime-snapshot-stale-after-turn"
    });
  });

  it("keeps recent smoke runtime snapshot turns as stale evidence instead of current live state", () => {
    const descriptor = createDashboardDescriptor({ port: 8787 });
    const runtimePath = createRuntimeSnapshotStatePath("/Users/tester");
    const files: Record<string, string> = {
      "/repo/package.json": JSON.stringify({
        name: "skfiy",
        version: "0.1.0",
        description: "Desktop Computer Use prototype"
      }),
      [runtimePath]: `${JSON.stringify({
        schemaVersion: RUNTIME_SNAPSHOT_SCHEMA_VERSION,
        observedAt: "2026-06-20T00:09:40.000Z",
        sourceKind: "smoke",
        currentTurn: {
          state: "needs_confirmation",
          command: "recent smoke turn",
          latestMessage: "Previous smoke failed.",
          source: "runtime-snapshot",
          sourceKind: "smoke"
        },
        replay: {
          state: "available",
          outcome: "failed",
          source: "runtime-snapshot",
          sourceKind: "smoke",
          latestToolCall: {
            turnId: "assistant-smoke-turn-abc",
            status: "failed"
          }
        }
      })}\ntrailing stale write residue\n`
    };
    const directories: Record<string, string[]> = {
      "/repo/.skfiy-smoke": []
    };

    const snapshot = createDashboardWorkspaceSnapshot({
      rootDir: "/repo",
      descriptor,
      generatedAt: "2026-06-20T00:10:00.000Z",
      io: {
        exists: (targetPath) =>
          Object.hasOwn(files, targetPath)
          || Object.hasOwn(directories, targetPath),
        readFile: (targetPath) => files[targetPath],
        readdir: (targetPath) => directories[targetPath] ?? [],
        stat: () => ({ mtimeMs: 0 }),
        homeDir: () => "/Users/tester"
      }
    });

    expect(snapshot.runtimeHealth.runtimeSnapshot).toMatchObject({
      state: "stale-after-turn",
      path: runtimePath,
      sourceKind: "smoke",
      stale: true,
      emptyReasonCode: "runtime-snapshot-smoke-evidence",
      parseRecovery: "trailing-data-ignored",
      currentTurn: {
        state: "unknown",
        source: "runtime-snapshot",
        sourceKind: "smoke",
        emptyReasonCode: "runtime-snapshot-smoke-evidence",
        parseRecovery: "trailing-data-ignored"
      },
      staleEvidence: {
        currentTurn: {
          state: "needs_confirmation",
          command: "recent smoke turn",
          sourceKind: "smoke"
        },
        replay: {
          state: "available",
          outcome: "failed",
          sourceKind: "smoke"
        }
      }
    });
    expect(snapshot.currentTurn).toMatchObject({
      state: "unknown",
      source: "runtime-snapshot",
      sourceKind: "smoke",
      stale: true,
      emptyReasonCode: "runtime-snapshot-smoke-evidence"
    });
  });

  it("reports a damaged runtime snapshot without mutating files during dashboard reads", () => {
    const descriptor = createDashboardDescriptor({ port: 8787 });
    const runtimePath = createRuntimeSnapshotStatePath("/Users/tester");
    const files: Record<string, string> = {
      "/repo/package.json": JSON.stringify({
        name: "skfiy",
        version: "0.1.0",
        description: "Desktop Computer Use prototype"
      }),
      [runtimePath]: "{ damaged runtime snapshot"
    };
    const directories: Record<string, string[]> = {
      "/repo/.skfiy-smoke": []
    };
    const renamed: Array<{ fromPath: string; toPath: string }> = [];
    const writes: Array<{ targetPath: string; content: string }> = [];
    const io = {
      exists: (targetPath: string) =>
        Object.hasOwn(files, targetPath)
        || Object.hasOwn(directories, targetPath),
      readFile: (targetPath: string) => files[targetPath],
      writeFile: (targetPath: string, content: string) => {
        writes.push({ targetPath, content });
        files[targetPath] = content;
      },
      rename: (fromPath: string, toPath: string) => {
        renamed.push({ fromPath, toPath });
        files[toPath] = files[fromPath];
        delete files[fromPath];
      },
      readdir: (targetPath: string) => directories[targetPath] ?? [],
      stat: () => ({ mtimeMs: 0 }),
      homeDir: () => "/Users/tester",
      pid: () => 4242,
      uptimeSeconds: () => 17,
      gitHead: () => ({
        state: "present",
        commitSha: "fedcba9876543210fedcba9876543210fedcba98"
      }),
      tmux: () => ({
        status: 1,
        stdout: "",
        stderr: "tmux session was not found."
      })
    };

    const snapshot = createDashboardWorkspaceSnapshot({
      rootDir: "/repo",
      descriptor,
      generatedAt: "2026-06-20T00:00:00.000Z",
      io
    });

    expect(renamed).toEqual([]);
    expect(writes).toEqual([]);
    expect(files[runtimePath]).toBe("{ damaged runtime snapshot");
    expect(snapshot.runtimeHealth.runtimeSnapshot).toMatchObject({
      state: "invalid",
      path: runtimePath,
      sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      emptyReasonCode: "runtime-snapshot-invalid",
      reason: expect.stringContaining("JSON"),
      repairAvailable: true,
      mutatesOnRead: false
    });
    expect(snapshot.currentTurn).toMatchObject({
      state: "unknown",
      source: "runtime-snapshot",
      emptyReasonCode: "runtime-snapshot-invalid",
      path: runtimePath,
      recovery: {
        state: "repair-available",
        replacementPath: runtimePath,
        mutatesOnRead: false
      }
    });
    expect(snapshot.replay).toMatchObject({
      state: "empty",
      source: "runtime-snapshot",
      recovery: {
        state: "repair-available",
        mutatesOnRead: false
      }
    });
    expect(snapshot.alerts).toContainEqual({
      code: "runtime-snapshot-invalid",
      severity: "warning",
      message: "Runtime snapshot is invalid; run explicit runtime repair before trusting live turn evidence.",
      path: runtimePath,
      reason: expect.stringContaining("JSON")
    });
    expect(JSON.stringify(snapshot)).not.toContain("token=");
  });
});
