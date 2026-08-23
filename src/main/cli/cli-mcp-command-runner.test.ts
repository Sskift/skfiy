import { describe, expect, it, vi } from "vitest";
import { createMcpProviders, runMcpServeCli } from "./cli-mcp-command-runner";

describe("MCP automation command provider", () => {
  it("maps MCP lifecycle actions onto the shared automation command service", async () => {
    const execute = vi.fn(async () => ({
      schemaVersion: 1 as const,
      command: "automation monitor" as const,
      generatedAt: "2026-07-13T11:00:00.000Z",
      source: "mcp" as const,
      action: "set-enabled" as const,
      result: "paused" as const,
      plannedMutation: true,
      executesSystemMutation: false as const,
      mutatesSession: false as const,
      automation: {
        schemaVersion: 1 as const,
        generatedAt: "2026-07-13T11:00:00.000Z",
        activeCount: 0,
        attentionCount: 0,
        schedulerInactiveCount: 0,
        scheduler: {
          state: "inactive" as const,
          scope: "app-process" as const,
          owner: "skfiy" as const,
          activeTimerCount: 0,
          mutatesSession: false as const
        },
        monitors: []
      }
    }));
    const providers = createMcpProviders({
      rootDir: "/repo",
      homeDir: "/Users/tester",
      generatedAt: "2026-07-13T11:00:00.000Z",
      statusReader: vi.fn(async () => ({})),
      signatureReader: vi.fn(async () => ({ state: "unknown" as const })),
      automationMonitorCommandService: { execute }
    });

    await expect(providers.runAutomation?.({
      action: "pause",
      monitorId: "tmux-session:money-run-goal"
    })).resolves.toMatchObject({
      source: "mcp",
      result: "paused",
      mutatesSession: false
    });
    expect(execute).toHaveBeenCalledWith({
      action: "set-enabled",
      monitorId: "tmux-session:money-run-goal",
      enabled: false
    }, "mcp");

    await providers.runAutomation?.({
      action: "duplicate",
      monitorId: "tmux-session:money-run-goal"
    });
    expect(execute).toHaveBeenLastCalledWith({
      action: "duplicate",
      monitorId: "tmux-session:money-run-goal"
    }, "mcp");

    await providers.runAutomation?.({
      action: "stop",
      monitorId: "tmux-session:money-run-goal"
    });
    expect(execute).toHaveBeenLastCalledWith({
      action: "stop",
      monitorId: "tmux-session:money-run-goal"
    }, "mcp");
  });

  it("serves validated automation controls over the real MCP stdio path", async () => {
    const stdout: string[] = [];
    const stderr: string[] = [];
    const execute = vi.fn(async () => ({
      schemaVersion: 1 as const,
      command: "automation monitor" as const,
      generatedAt: "2026-07-13T11:00:00.000Z",
      source: "mcp" as const,
      action: "set-enabled" as const,
      result: "resumed" as const,
      plannedMutation: true,
      executesSystemMutation: false as const,
      mutatesSession: false as const,
      automation: createAutomationSnapshot()
    }));

    await expect(runMcpServeCli({
      invocation: {
        kind: "mcp-serve",
        path: "mcp serve",
        json: false,
        options: { transport: "stdio" }
      },
      rootDir: "/repo",
      homeDir: "/Users/tester",
      generatedAt: "2026-07-13T11:00:00.000Z",
      mcpServerStarter: vi.fn(),
      mcpStdin: [`${JSON.stringify({
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: {
          name: "skfiy.automation.control",
          arguments: {
            action: "resume",
            monitorId: "tmux-session:money-run-goal"
          }
        }
      })}\n`],
      statusReader: vi.fn(async () => ({})),
      signatureReader: vi.fn(async () => ({ state: "unknown" as const })),
      automationMonitorCommandService: { execute },
      keepMcpServerAlive: false,
      stdout: { write: (chunk) => stdout.push(chunk) },
      stderr: { write: (chunk) => stderr.push(chunk) }
    })).resolves.toBe(0);

    expect(execute).toHaveBeenCalledWith({
      action: "set-enabled",
      monitorId: "tmux-session:money-run-goal",
      enabled: true
    }, "mcp");
    expect(JSON.parse(stdout.join(""))).toMatchObject({
      id: 7,
      result: {
        isError: false,
        structuredContent: {
          source: "mcp",
          result: "resumed",
          mutatesSession: false
        }
      }
    });
    expect(stderr).toEqual([]);
  });
});

function createAutomationSnapshot() {
  return {
    schemaVersion: 1 as const,
    generatedAt: "2026-07-13T11:00:00.000Z",
    activeCount: 0,
    attentionCount: 0,
    schedulerInactiveCount: 0,
    scheduler: {
      state: "inactive" as const,
      scope: "app-process" as const,
      owner: "skfiy" as const,
      activeTimerCount: 0,
      mutatesSession: false as const
    },
    monitors: []
  };
}
