import { describe, expect, it, vi } from "vitest";
import { createTmuxSupervisionReport } from "./computer-use/tmux-supervisor";
import { createAutomationMonitorCommandService } from "./automation-monitor-command";
import { createAutomationMonitorManager, createAutomationMonitorStore } from "./automation-monitor";

describe("automation monitor command service", () => {
  it("shares one bounded lifecycle outcome model across list and local definition controls", async () => {
    const io = createMemoryIo();
    const service = createAutomationMonitorCommandService({
      filePath: "/state/automation-monitors.json",
      generatedAt: () => "2026-07-13T11:00:00.000Z",
      io,
      tmuxClient: { observeSession: vi.fn() }
    });

    await expect(service.execute({
      action: "upsert-tmux",
      sessionName: "money-run-goal",
      label: "money-run goal",
      intervalMs: 600_000,
      timeoutMs: 12_000,
      maxAttempts: 2,
      retryBackoffMs: 4_000,
      localStateTrigger: "app-resume"
    }, "cli")).resolves.toMatchObject({
      schemaVersion: 1,
      command: "automation monitor",
      source: "cli",
      action: "upsert-tmux",
      result: "configured",
      plannedMutation: true,
      executesSystemMutation: false,
      mutatesSession: false,
      monitorId: "tmux-session:money-run-goal",
      monitor: {
        enabled: true,
        intervalMs: 600_000,
        timeoutMs: 12_000,
        maxAttempts: 2,
        retryBackoffMs: 4_000,
        localStateTrigger: "app-resume",
        preview: {
          readWriteBehavior: "read-only",
          maxAttempts: 2,
          retryBackoffMs: 4_000,
          localStateTrigger: "app-resume",
          mutatesSession: false
        }
      }
    });

    await expect(service.execute({ action: "list" }, "mcp")).resolves.toMatchObject({
      source: "mcp",
      action: "list",
      result: "listed",
      plannedMutation: false,
      executesSystemMutation: false,
      mutatesSession: false,
      automation: {
        activeCount: 1,
        monitors: [{ id: "tmux-session:money-run-goal" }]
      }
    });

    await expect(service.execute({
      action: "duplicate",
      monitorId: "tmux-session:money-run-goal"
    }, "mcp")).resolves.toMatchObject({
      source: "mcp",
      action: "duplicate",
      result: "duplicated",
      monitorId: "tmux-session:money-run-goal:copy",
      monitor: {
        id: "tmux-session:money-run-goal:copy",
        label: "money-run goal copy",
        enabled: false,
        checkCount: 0,
        runs: []
      },
      automation: {
        activeCount: 1,
        monitors: [
          { id: "tmux-session:money-run-goal" },
          { id: "tmux-session:money-run-goal:copy" }
        ]
      }
    });
    await expect(service.execute({
      action: "upsert-tmux",
      monitorId: "tmux-session:money-run-goal:copy",
      sessionName: "money-run-goal",
      label: "weekday goal observer",
      intervalMs: 900_000,
      timeoutMs: 20_000,
      enabled: false
    }, "cli")).resolves.toMatchObject({
      result: "configured",
      monitorId: "tmux-session:money-run-goal:copy",
      monitor: {
        id: "tmux-session:money-run-goal:copy",
        label: "weekday goal observer",
        intervalMs: 900_000,
        enabled: false
      }
    });
    await expect(service.execute({
      action: "delete",
      monitorId: "tmux-session:money-run-goal:copy"
    }, "mcp")).resolves.toMatchObject({
      result: "deleted",
      automation: { monitors: [{ id: "tmux-session:money-run-goal" }] }
    });

    await expect(service.execute({
      action: "set-enabled",
      monitorId: "tmux-session:money-run-goal",
      enabled: false
    }, "cli")).resolves.toMatchObject({
      result: "paused",
      monitor: { enabled: false, status: "disabled" }
    });
    await expect(service.execute({
      action: "set-enabled",
      monitorId: "tmux-session:money-run-goal",
      enabled: true
    }, "cli")).resolves.toMatchObject({
      result: "resumed",
      monitor: { enabled: true, status: "idle" }
    });
    await expect(service.execute({
      action: "delete",
      monitorId: "tmux-session:money-run-goal"
    }, "cli")).resolves.toMatchObject({
      result: "deleted",
      automation: { monitors: [] }
    });
  });

  it("runs the supported read-only adapter and returns the same durable run timeline", async () => {
    const observeSession = vi.fn(async (sessionName: string) => createTmuxSupervisionReport({
      sessionName,
      hasSession: true,
      windowsOutput: "@4\t1\tzsh\t1\t1",
      panesOutput: `${sessionName}\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tworker`,
      paneTails: { "%4": "Working" }
    }));
    const service = createAutomationMonitorCommandService({
      filePath: "/state/automation-monitors.json",
      generatedAt: () => "2026-07-13T11:00:00.000Z",
      io: createMemoryIo(),
      tmuxClient: { observeSession }
    });
    const configured = await service.execute({
      action: "upsert-tmux",
      sessionName: "money-run-goal",
      intervalMs: 600_000,
      timeoutMs: 12_000
    }, "cli");

    await expect(service.execute({
      action: "run-now",
      monitorId: configured.monitorId ?? ""
    }, "cli")).resolves.toMatchObject({
      action: "run-now",
      result: "checked",
      plannedMutation: true,
      executesSystemMutation: false,
      mutatesSession: false,
      monitor: {
        checkCount: 1,
        runs: [
          {
            trigger: "manual",
            status: "completed",
            latestVerification: "money-run-goal has 1 window, 1 pane, and no obvious block markers."
          }
        ]
      }
    });
    expect(observeSession).toHaveBeenCalledWith("money-run-goal");
  });

  it("stops a live owner run through the cross-process command service", async () => {
    const io = createMemoryIo();
    let resolveObservation: ((report: ReturnType<typeof createTmuxSupervisionReport>) => void) | undefined;
    const owner = createAutomationMonitorManager({
      now: () => "2026-07-13T11:00:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io
      }),
      tmuxClient: {
        observeSession: vi.fn(() => new Promise<ReturnType<typeof createTmuxSupervisionReport>>((resolve) => {
          resolveObservation = resolve;
        }))
      }
    });
    const definition = owner.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 600_000
    });
    const pending = owner.runMonitorNow(definition.id);
    const service = createAutomationMonitorCommandService({
      filePath: "/state/automation-monitors.json",
      generatedAt: () => "2026-07-13T11:00:01.000Z",
      io,
      tmuxClient: { observeSession: vi.fn() }
    });

    await expect(service.execute({
      action: "stop",
      monitorId: definition.id
    }, "cli")).resolves.toMatchObject({
      action: "stop",
      result: "stopped",
      executesSystemMutation: false,
      mutatesSession: false,
      monitor: {
        activeRunId: undefined,
        checkCount: 0,
        runs: [{ status: "cancelled" }]
      }
    });

    resolveObservation?.(createTmuxSupervisionReport({
      sessionName: "money-run-goal",
      hasSession: true,
      windowsOutput: "@4\t1\tzsh\t1\t1",
      panesOutput: "money-run-goal\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tworker",
      paneTails: { "%4": "Late completion" }
    }));
    await expect(pending).resolves.toMatchObject({
      checkCount: 0,
      runs: [{ status: "cancelled" }]
    });
  });
});

function createMemoryIo() {
  const files: Record<string, string> = {};
  return {
    files,
    exists: (filePath: string) => Object.hasOwn(files, filePath),
    mkdir: vi.fn(),
    readFile: (filePath: string) => files[filePath] ?? "",
    rename: (fromPath: string, toPath: string) => {
      files[toPath] = files[fromPath] ?? "";
      delete files[fromPath];
    },
    writeFile: (filePath: string, content: string) => {
      files[filePath] = content;
    }
  };
}
