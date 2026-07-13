import { describe, expect, it, vi } from "vitest";
import { createTmuxSupervisionReport } from "./computer-use/tmux-supervisor";
import {
  createAutomationMonitorManager,
  createAutomationMonitorStore
} from "./automation-monitor";

describe("automation monitor manager", () => {
  it("persists a skfiy-owned tmux session monitor and runs it through read-only supervision", async () => {
    const io = createMemoryIo();
    const client = {
      observeSession: vi.fn(async (sessionName: string) => createTmuxSupervisionReport({
        sessionName,
        hasSession: true,
        windowsOutput: "@4\t1\tzsh\t1\t1",
        panesOutput: `${sessionName}\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tmoney-run-goal`,
        paneTails: {
          "%4": "Working (2m) · 1 background terminal running"
        }
      }))
    };
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io
      }),
      tmuxClient: client
    });

    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      label: "money-run goal",
      intervalMs: 600_000
    });
    await manager.runMonitorNow(definition.id);

    expect(client.observeSession).toHaveBeenCalledWith("money-run-goal");
    expect(manager.readSnapshot()).toMatchObject({
      schemaVersion: 1,
      generatedAt: "2026-06-25T10:00:00.000Z",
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
          kind: "tmux-session",
          label: "money-run goal",
          enabled: true,
          intervalMs: 600_000,
          sessionName: "money-run-goal",
          status: "scheduler_inactive",
          checkCount: 1,
          lastCheckedAt: "2026-06-25T10:00:00.000Z",
          lastSummary: "money-run-goal has 1 window, 1 pane, and no obvious block markers.",
          lastResult: "observing",
          lastResultAt: "2026-06-25T10:00:00.000Z",
          observedSession: "money-run-goal",
          schedulerState: "inactive",
          schedulerScope: "app-process",
          mutatesSession: false
        }
      ]
    });
    expect(JSON.parse(io.files["/state/automation-monitors.json"])).toMatchObject({
      monitors: [
        {
          id: "tmux-session:money-run-goal",
          kind: "tmux-session",
          sessionName: "money-run-goal",
          intervalMs: 600_000,
          enabled: true
        }
      ],
      runtimes: [
        {
          id: "tmux-session:money-run-goal",
          status: "observing",
          checkCount: 1,
          lastCheckedAt: "2026-06-25T10:00:00.000Z",
          lastSummary: "money-run-goal has 1 window, 1 pane, and no obvious block markers.",
          lastResult: "observing",
          lastResultAt: "2026-06-25T10:00:00.000Z",
          runs: [
            {
              id: "tmux-session:money-run-goal:run:1",
              monitorId: "tmux-session:money-run-goal",
              trigger: "manual",
              status: "completed",
              startedAt: "2026-06-25T10:00:00.000Z",
              completedAt: "2026-06-25T10:00:00.000Z",
              currentStep: "complete",
              latestVerification: "money-run-goal has 1 window, 1 pane, and no obvious block markers.",
              nextAction: "Wait for the next scheduled check.",
              timeline: [
                {
                  id: "tmux-session:money-run-goal:run:1:event:1",
                  status: "running",
                  step: "observe_session"
                },
                {
                  id: "tmux-session:money-run-goal:run:1:event:2",
                  status: "completed",
                  step: "complete"
                }
              ]
            }
          ]
        }
      ]
    });
  });

  it("emits one bounded terminal event without observation output", async () => {
    const terminalEvents: unknown[] = [];
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:00.000Z",
      onRunTerminal: (event) => terminalEvents.push(event),
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: {
        observeSession: async (sessionName) => createTmuxSupervisionReport({
          sessionName,
          hasSession: true,
          windowsOutput: "@4\t1\tzsh\t1\t1",
          panesOutput: `${sessionName}\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tworker`,
          paneTails: { "%4": "private pane output" }
        })
      }
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      label: "Goal observer",
      intervalMs: 600_000
    });

    await manager.runMonitorNow(definition.id);

    expect(terminalEvents).toEqual([{
      runId: "tmux-session:money-run-goal:run:1",
      label: "Goal observer",
      outcome: "completed"
    }]);
    expect(JSON.stringify(terminalEvents)).not.toContain("private pane output");
  });

  it("notifies scheduled runs only when their compact outcome changes", async () => {
    const onRunTerminal = vi.fn();
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:00.000Z",
      onRunTerminal,
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: {
        observeSession: async (sessionName) => createTmuxSupervisionReport({
          sessionName,
          hasSession: true,
          windowsOutput: "@4\t1\tzsh\t1\t1",
          panesOutput: `${sessionName}\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tworker`,
          paneTails: { "%4": "Working" }
        })
      }
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 600_000
    });

    await manager.runMonitorNow(definition.id, "scheduled");
    await manager.runMonitorNow(definition.id, "scheduled");
    expect(onRunTerminal).toHaveBeenCalledTimes(1);

    await manager.runMonitorNow(definition.id, "manual");
    expect(onRunTerminal).toHaveBeenCalledTimes(2);
  });

  it("deduplicates concurrent triggers and exposes one durable run timeline", async () => {
    let resolveObservation: ((report: ReturnType<typeof createTmuxSupervisionReport>) => void) | undefined;
    const observeSession = vi.fn((sessionName: string) => new Promise<ReturnType<typeof createTmuxSupervisionReport>>((resolve) => {
      resolveObservation = resolve;
    }));
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: { observeSession }
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 600_000
    });

    const first = manager.runMonitorNow(definition.id);
    const duplicate = manager.runMonitorNow(definition.id);

    expect(observeSession).toHaveBeenCalledTimes(1);
    expect(manager.readSnapshot().monitors[0]).toMatchObject({
      checkCount: 0,
      status: "observing",
      activeRunId: "tmux-session:money-run-goal:run:1",
      runs: [
        {
          id: "tmux-session:money-run-goal:run:1",
          trigger: "manual",
          status: "running",
          currentStep: "observe_session",
          timeline: [
            {
              status: "running",
              step: "observe_session"
            }
          ]
        }
      ]
    });

    resolveObservation?.(createTmuxSupervisionReport({
      sessionName: "money-run-goal",
      hasSession: true,
      windowsOutput: "@4\t1\tzsh\t1\t1",
      panesOutput: "money-run-goal\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tworker",
      paneTails: { "%4": "Working" }
    }));

    const [firstResult, duplicateResult] = await Promise.all([first, duplicate]);
    expect(firstResult.runs[0]?.id).toBe("tmux-session:money-run-goal:run:1");
    expect(duplicateResult.runs[0]?.id).toBe("tmux-session:money-run-goal:run:1");
    expect(observeSession).toHaveBeenCalledTimes(1);
    expect(firstResult).toMatchObject({
      checkCount: 1,
      activeRunId: undefined,
      runs: [
        {
          status: "completed",
          currentStep: "complete",
          latestVerification: "money-run-goal has 1 window, 1 pane, and no obvious block markers.",
          nextAction: "Wait for the next scheduled check."
        }
      ]
    });
  });

  it("stops an active run and ignores a late read-only observation result", async () => {
    const io = createMemoryIo();
    let resolveObservation: ((report: ReturnType<typeof createTmuxSupervisionReport>) => void) | undefined;
    const observeSession = vi.fn((sessionName: string) => new Promise<ReturnType<typeof createTmuxSupervisionReport>>((resolve) => {
      resolveObservation = resolve;
    }));
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io
      }),
      tmuxClient: { observeSession }
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 600_000
    });

    const pending = manager.runMonitorNow(definition.id);
    const stopped = manager.stopMonitorRun(definition.id);

    expect(stopped).toMatchObject({
      id: definition.id,
      status: "idle",
      checkCount: 0,
      activeRunId: undefined,
      runs: [
        {
          id: "tmux-session:money-run-goal:run:1",
          status: "cancelled",
          currentStep: "complete",
          latestVerification: "The bounded tmux observation was stopped before completion.",
          nextAction: "Run the monitor again when ready.",
          timeline: [
            { status: "running", step: "observe_session" },
            { status: "cancelled", step: "complete" }
          ]
        }
      ]
    });

    resolveObservation?.(createTmuxSupervisionReport({
      sessionName: "money-run-goal",
      hasSession: true,
      windowsOutput: "@4\t1\tzsh\t1\t1",
      panesOutput: "money-run-goal\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tworker",
      paneTails: { "%4": "Completed after cancellation" }
    }));

    await expect(pending).resolves.toMatchObject({
      status: "idle",
      checkCount: 0,
      activeRunId: undefined,
      runs: [{ status: "cancelled" }]
    });
    expect(JSON.parse(io.files["/state/automation-monitors.json"])).toMatchObject({
      runtimes: [{ checkCount: 0, runs: [{ status: "cancelled" }] }]
    });
  });

  it("retries a failed read-only observation within bounded attempt and backoff controls", async () => {
    const waitForRetry = vi.fn(async () => undefined);
    const observeSession = vi.fn()
      .mockRejectedValueOnce(new Error("tmux temporarily unavailable"))
      .mockResolvedValueOnce(createTmuxSupervisionReport({
        sessionName: "money-run-goal",
        hasSession: true,
        windowsOutput: "@4\t1\tzsh\t1\t1",
        panesOutput: "money-run-goal\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tworker",
        paneTails: { "%4": "Recovered" }
      }));
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: { observeSession },
      waitForRetry
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 600_000,
      maxAttempts: 2,
      retryBackoffMs: 4_000
    });

    await expect(manager.runMonitorNow(definition.id)).resolves.toMatchObject({
      checkCount: 1,
      lastResult: "observing",
      maxAttempts: 2,
      retryBackoffMs: 4_000,
      runs: [{
        status: "completed",
        timeline: [
          { status: "running", detail: expect.stringContaining("Started bounded") },
          { status: "waiting", detail: "Attempt 1 failed. Retrying attempt 2 of 2 after 4s." },
          { status: "running", detail: "Started retry attempt 2 of 2." },
          { status: "completed" }
        ]
      }]
    });
    expect(observeSession).toHaveBeenCalledTimes(2);
    expect(waitForRetry).toHaveBeenCalledWith(4_000);
  });

  it("stops an active run while it is waiting for a retry backoff", async () => {
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: {
        observeSession: vi.fn().mockRejectedValue(new Error("tmux unavailable"))
      },
      waitForRetry: vi.fn(() => new Promise<void>(() => undefined))
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 600_000,
      maxAttempts: 3,
      retryBackoffMs: 4_000
    });

    const pending = manager.runMonitorNow(definition.id);
    await vi.waitFor(() => expect(manager.readSnapshot().monitors[0]?.runs[0]).toMatchObject({
      status: "waiting",
      nextAction: "Wait for retry attempt 2 of 3."
    }));
    manager.stopMonitorRun(definition.id);

    await expect(pending).resolves.toMatchObject({
      checkCount: 0,
      runs: [{ status: "cancelled" }]
    });
  });

  it("fails after the bounded attempt budget without starting a hidden extra retry", async () => {
    const observeSession = vi.fn().mockRejectedValue(new Error("tmux unavailable"));
    const waitForRetry = vi.fn(async () => undefined);
    const onRunTerminal = vi.fn();
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:00.000Z",
      onRunTerminal,
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: { observeSession },
      waitForRetry
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 600_000,
      maxAttempts: 3,
      retryBackoffMs: 4_000
    });

    await expect(manager.runMonitorNow(definition.id)).resolves.toMatchObject({
      checkCount: 1,
      lastResult: "error",
      runs: [{
        status: "failed",
        timeline: [
          { status: "running" },
          { status: "waiting" },
          { status: "running" },
          { status: "waiting" },
          { status: "running" },
          { status: "failed" }
        ]
      }]
    });
    expect(observeSession).toHaveBeenCalledTimes(3);
    expect(waitForRetry).toHaveBeenCalledTimes(2);
    expect(onRunTerminal).toHaveBeenCalledWith({
      runId: "tmux-session:money-run-goal:run:1",
      label: "money-run-goal",
      outcome: "failure"
    });
  });

  it("honors a stop written by another manager without expiring or reviving the run", async () => {
    const io = createMemoryIo();
    let resolveObservation: ((report: ReturnType<typeof createTmuxSupervisionReport>) => void) | undefined;
    const owner = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:00.000Z",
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

    const controller = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:01.000Z",
      recoverInterruptedRuns: false,
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io
      }),
      tmuxClient: { observeSession: vi.fn() }
    });
    expect(controller.readSnapshot().monitors[0]).toMatchObject({
      activeRunId: "tmux-session:money-run-goal:run:1",
      runs: [{ status: "running" }]
    });
    controller.stopMonitorRun(definition.id);

    resolveObservation?.(createTmuxSupervisionReport({
      sessionName: "money-run-goal",
      hasSession: true,
      windowsOutput: "@4\t1\tzsh\t1\t1",
      panesOutput: "money-run-goal\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tworker",
      paneTails: { "%4": "Late completion" }
    }));

    const ownerResult = await pending;
    expect(ownerResult).toMatchObject({
      checkCount: 0,
      runs: [{ status: "cancelled" }]
    });
    expect(ownerResult.activeRunId).toBeUndefined();
    const persisted = JSON.parse(io.files["/state/automation-monitors.json"]);
    expect(persisted.runtimes[0]).toMatchObject({
      checkCount: 0,
      runs: [{ status: "cancelled" }]
    });
    expect(persisted.runtimes[0].activeRunId).toBeUndefined();
  });

  it("marks restored observing monitors inactive until the app scheduler starts", async () => {
    const io = createMemoryIo();
    io.files["/state/automation-monitors.json"] = JSON.stringify({
      schemaVersion: 1,
      monitors: [
        {
          id: "tmux-session:money-run-goal",
          kind: "tmux-session",
          label: "money-run goal",
          enabled: true,
          intervalMs: 123_000,
          sessionName: "money-run-goal",
          createdAt: "2026-06-25T09:00:00.000Z",
          updatedAt: "2026-06-25T09:00:00.000Z"
        }
      ],
      runtimes: [
        {
          id: "tmux-session:money-run-goal",
          status: "observing",
          checkCount: 2,
          lastCheckedAt: "2026-06-25T09:55:00.000Z",
          nextCheckAt: "2026-06-25T09:57:03.000Z",
          lastSummary: "money-run-goal has 1 window, 1 pane, and no obvious block markers."
        }
      ]
    });
    const scheduled: Array<{ intervalMs: number; callback: () => Promise<void> }> = [];
    const client = {
      observeSession: vi.fn(async (sessionName: string) => createTmuxSupervisionReport({
        sessionName,
        hasSession: true,
        windowsOutput: "@4\t1\tzsh\t1\t1",
        panesOutput: `${sessionName}\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\t`,
        paneTails: {
          "%4": "Working"
        }
      }))
    };
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:05:00.000Z",
      setInterval: (callback, intervalMs) => {
        scheduled.push({ callback, intervalMs });
        return `timer-${scheduled.length}`;
      },
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io
      }),
      tmuxClient: client
    });

    expect(manager.readSnapshot()).toMatchObject({
      activeCount: 1,
      attentionCount: 1,
      scheduler: {
        state: "inactive",
        scope: "app-process",
        activeTimerCount: 0
      },
      monitors: [
        {
          status: "scheduler_inactive",
          lastResult: "observing",
          schedulerState: "inactive",
          mutatesSession: false
        }
      ]
    });

    manager.start();

    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.intervalMs).toBe(123_000);
    expect(manager.readSnapshot()).toMatchObject({
      attentionCount: 0,
      scheduler: {
        state: "active",
        scope: "app-process",
        activeTimerCount: 1,
        startedAt: "2026-06-25T10:05:00.000Z"
      },
      monitors: [
        {
          status: "observing",
          lastResult: "observing",
          schedulerState: "active"
        }
      ]
    });

    await scheduled[0]?.callback();

    expect(client.observeSession).toHaveBeenCalledWith("money-run-goal");
    expect(manager.readSnapshot().monitors[0]).toMatchObject({
      status: "observing",
      checkCount: 3,
      lastResult: "observing"
    });
  });

  it("schedules enabled monitors on skfiy-owned intervals", async () => {
    const scheduled: Array<{ intervalMs: number; callback: () => Promise<void> }> = [];
    const client = {
      observeSession: vi.fn(async (sessionName: string) => createTmuxSupervisionReport({
        sessionName,
        hasSession: true,
        windowsOutput: "@4\t1\tzsh\t1\t1",
        panesOutput: `${sessionName}\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\t`,
        paneTails: {
          "%4": "Working"
        }
      }))
    };
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:05:00.000Z",
      setInterval: (callback, intervalMs) => {
        scheduled.push({ callback, intervalMs });
        return `timer-${scheduled.length}`;
      },
      clearInterval: vi.fn(),
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: client
    });

    manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 123_000
    });
    manager.start();

    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.intervalMs).toBe(123_000);

    await scheduled[0]?.callback();

    expect(client.observeSession).toHaveBeenCalledWith("money-run-goal");
    expect(manager.readSnapshot().monitors[0]).toMatchObject({
      status: "observing",
      checkCount: 1,
      runs: [
        {
          trigger: "scheduled",
          status: "completed"
        }
      ]
    });
  });

  it("runs only opted-in enabled monitors after the supported app-resume state change", async () => {
    const observeSession = vi.fn(async (sessionName: string) => createTmuxSupervisionReport({
      sessionName,
      hasSession: true,
      windowsOutput: "@4\t1\tzsh\t1\t1",
      panesOutput: `${sessionName}\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tworker`,
      paneTails: { "%4": "Working" }
    }));
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:05:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: { observeSession }
    });
    const optedIn = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 600_000,
      localStateTrigger: "app-resume"
    });
    manager.upsertTmuxSessionMonitor({
      sessionName: "manual-only",
      intervalMs: 600_000
    });
    manager.upsertTmuxSessionMonitor({
      sessionName: "paused-on-resume",
      intervalMs: 600_000,
      localStateTrigger: "app-resume",
      enabled: false
    });

    await expect(manager.handleLocalStateChange("app-resume")).resolves.toHaveLength(1);
    expect(observeSession).toHaveBeenCalledTimes(1);
    expect(observeSession).toHaveBeenCalledWith("money-run-goal");
    expect(manager.readSnapshot().monitors.find((monitor) => monitor.id === optedIn.id)).toMatchObject({
      localStateTrigger: "app-resume",
      preview: {
        triggerModes: ["manual", "scheduled", "local-state"],
        localStateTrigger: "app-resume"
      },
      runs: [{ trigger: "local-state", status: "completed" }]
    });

    manager.upsertTmuxSessionMonitor({
      monitorId: optedIn.id,
      sessionName: "money-run-goal",
      intervalMs: 600_000,
      localStateTrigger: null
    });
    await expect(manager.handleLocalStateChange("app-resume")).resolves.toEqual([]);
    expect(observeSession).toHaveBeenCalledTimes(1);
    expect(manager.readSnapshot().monitors.find((monitor) => monitor.id === optedIn.id)).toMatchObject({
      preview: { triggerModes: ["manual", "scheduled"] }
    });
    expect(manager.readSnapshot().monitors.find((monitor) => monitor.id === optedIn.id))
      .not.toHaveProperty("localStateTrigger");
  });

  it("persists pause and resume while keeping paused monitors inert after restart", () => {
    const io = createMemoryIo();
    const cleared: unknown[] = [];
    const firstScheduled: unknown[] = [];
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:05:00.000Z",
      setInterval: (_callback, intervalMs) => {
        const timer = `first-${intervalMs}`;
        firstScheduled.push(timer);
        return timer;
      },
      clearInterval: (timer) => cleared.push(timer),
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io
      }),
      tmuxClient: {
        observeSession: vi.fn()
      }
    });

    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 123_000
    });
    manager.start();
    const paused = manager.setMonitorEnabled(definition.id, false);

    expect(firstScheduled).toEqual(["first-123000"]);
    expect(cleared).toEqual(["first-123000"]);
    expect(paused).toMatchObject({
      id: definition.id,
      enabled: false,
      status: "disabled"
    });
    expect(manager.readSnapshot()).toMatchObject({
      activeCount: 0,
      scheduler: {
        activeTimerCount: 0
      },
      monitors: [
        {
          enabled: false,
          status: "disabled"
        }
      ]
    });

    const restoredScheduled: unknown[] = [];
    const restored = createAutomationMonitorManager({
      now: () => "2026-06-25T10:06:00.000Z",
      setInterval: (_callback, intervalMs) => {
        const timer = `restored-${intervalMs}`;
        restoredScheduled.push(timer);
        return timer;
      },
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io
      }),
      tmuxClient: {
        observeSession: vi.fn()
      }
    });

    restored.start();
    expect(restoredScheduled).toEqual([]);

    const resumed = restored.setMonitorEnabled(definition.id, true);
    expect(restoredScheduled).toEqual(["restored-123000"]);
    expect(resumed).toMatchObject({
      id: definition.id,
      enabled: true,
      status: "idle"
    });
    expect(restored.readSnapshot()).toMatchObject({
      activeCount: 1,
      scheduler: {
        activeTimerCount: 1
      }
    });
  });

  it("deletes a monitor definition and its persisted runtime", () => {
    const io = createMemoryIo();
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:05:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io
      }),
      tmuxClient: {
        observeSession: vi.fn()
      }
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 123_000
    });

    expect(manager.deleteMonitor(definition.id)).toBe(true);
    expect(manager.deleteMonitor(definition.id)).toBe(false);
    expect(manager.readSnapshot()).toMatchObject({
      activeCount: 0,
      monitors: []
    });
    expect(JSON.parse(io.files["/state/automation-monitors.json"])).toEqual({
      schemaVersion: 1,
      monitors: [],
      runtimes: []
    });
  });

  it("duplicates a monitor as an independent paused definition and edits it by id", () => {
    const io = createMemoryIo();
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:05:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io
      }),
      tmuxClient: {
        observeSession: vi.fn()
      }
    });
    const original = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      label: "money-run goal",
      intervalMs: 600_000,
      timeoutMs: 30_000,
      enabled: true
    });

    const firstCopy = manager.duplicateMonitor(original.id);
    const secondCopy = manager.duplicateMonitor(original.id);

    expect(firstCopy).toMatchObject({
      id: "tmux-session:money-run-goal:copy",
      sessionName: "money-run-goal",
      label: "money-run goal copy",
      intervalMs: 600_000,
      timeoutMs: 30_000,
      enabled: false
    });
    expect(secondCopy).toMatchObject({
      id: "tmux-session:money-run-goal:copy-2",
      label: "money-run goal copy 2",
      enabled: false
    });
    expect(manager.readSnapshot()).toMatchObject({
      activeCount: 1,
      monitors: [
        { id: original.id, enabled: true },
        { id: firstCopy.id, enabled: false, status: "disabled", checkCount: 0, runs: [] },
        { id: secondCopy.id, enabled: false, status: "disabled", checkCount: 0, runs: [] }
      ]
    });

    manager.upsertTmuxSessionMonitor({
      monitorId: firstCopy.id,
      sessionName: "money-run-goal",
      label: "weekday goal observer",
      intervalMs: 900_000,
      timeoutMs: 12_000,
      enabled: true
    });

    expect(manager.readSnapshot().monitors).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: original.id,
        label: "money-run goal",
        intervalMs: 600_000
      }),
      expect.objectContaining({
        id: firstCopy.id,
        label: "weekday goal observer",
        intervalMs: 900_000,
        timeoutMs: 12_000,
        enabled: true
      })
    ]));
    expect(() => manager.upsertTmuxSessionMonitor({
      monitorId: firstCopy.id,
      sessionName: "another-session",
      intervalMs: 900_000
    })).toThrow("cannot change its tmux session target");
    expect(JSON.parse(io.files["/state/automation-monitors.json"])).toMatchObject({
      monitors: [
        { id: original.id },
        { id: firstCopy.id, label: "weekday goal observer" },
        { id: secondCopy.id }
      ],
      runtimes: [
        { id: original.id },
        { id: firstCopy.id, checkCount: 0, runs: [] },
        { id: secondCopy.id, checkCount: 0, runs: [] }
      ]
    });
  });

  it("publishes a bounded read-only definition preview and fails a timed-out check", async () => {
    let timeoutCallback: (() => void) | undefined;
    const clearTimeout = vi.fn();
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:05:00.000Z",
      setTimeout: (callback, timeoutMs) => {
        expect(timeoutMs).toBe(12_000);
        timeoutCallback = callback;
        return "monitor-timeout";
      },
      clearTimeout,
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: {
        observeSession: vi.fn(() => new Promise<never>(() => undefined))
      }
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 123_000,
      timeoutMs: 12_000
    });

    expect(definition).toMatchObject({
      timeoutMs: 12_000,
      preview: {
        adapter: "tmux-supervision",
        triggerModes: ["manual", "scheduled"],
        target: {
          kind: "tmux-session",
          sessionName: "money-run-goal"
        },
        requiredPermissions: [],
        readWriteBehavior: "read-only",
        approvalMode: "not-required",
        timeoutMs: 12_000,
        verification: "tmux session, window, pane, and bounded recent pane-output observation",
        mutatesSession: false
      }
    });

    const pending = manager.runMonitorNow(definition.id);
    timeoutCallback?.();
    await expect(pending).resolves.toMatchObject({
      status: "error",
      lastError: "Automation monitor timed out after 12000ms.",
      activeRunId: undefined,
      runs: [
        {
          status: "expired",
          currentStep: "complete",
          latestVerification: "The bounded tmux observation exceeded its 12s timeout.",
          nextAction: "Run again or increase the monitor timeout.",
          timeline: [
            { status: "running", step: "observe_session" },
            { status: "expired", step: "complete" }
          ]
        }
      ]
    });
    expect(clearTimeout).toHaveBeenCalledWith("monitor-timeout");
  });

  it("expires a persisted running check after app restart instead of resuming it", () => {
    const io = createMemoryIo();
    io.files["/state/automation-monitors.json"] = JSON.stringify({
      schemaVersion: 1,
      monitors: [
        {
          id: "tmux-session:money-run-goal",
          kind: "tmux-session",
          label: "money-run goal",
          enabled: true,
          intervalMs: 600_000,
          timeoutMs: 30_000,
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
          timeoutMs: 30_000,
          sessionName: "money-run-goal",
          status: "observing",
          checkCount: 0,
          activeRunId: "tmux-session:money-run-goal:run:1",
          runs: [
            {
              id: "tmux-session:money-run-goal:run:1",
              monitorId: "tmux-session:money-run-goal",
              trigger: "scheduled",
              status: "running",
              startedAt: "2026-06-25T09:59:00.000Z",
              currentStep: "observe_session",
              nextAction: "Wait for the bounded tmux observation.",
              timeline: [
                {
                  id: "tmux-session:money-run-goal:run:1:event:1",
                  at: "2026-06-25T09:59:00.000Z",
                  status: "running",
                  step: "observe_session",
                  detail: "Started bounded read-only tmux observation."
                }
              ]
            }
          ]
        }
      ]
    });

    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:05:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io
      }),
      tmuxClient: { observeSession: vi.fn() }
    });

    expect(manager.readSnapshot().monitors[0]).toMatchObject({
      activeRunId: undefined,
      runs: [
        {
          id: "tmux-session:money-run-goal:run:1",
          status: "expired",
          completedAt: "2026-06-25T10:05:00.000Z",
          latestVerification: "skfiy restarted before this observation completed.",
          nextAction: "Run the monitor again.",
          timeline: [
            { status: "running" },
            { status: "expired", step: "complete" }
          ]
        }
      ]
    });
    expect(JSON.parse(io.files["/state/automation-monitors.json"])).toMatchObject({
      runtimes: [
        {
          runs: [{ status: "expired" }]
        }
      ]
    });
  });

  it("retains only the latest twenty completed runs", async () => {
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:00:00.000Z",
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: {
        observeSession: vi.fn(async (sessionName: string) => createTmuxSupervisionReport({
          sessionName,
          hasSession: true,
          windowsOutput: "@4\t1\tzsh\t1\t1",
          panesOutput: `${sessionName}\t@4\t1\tzsh\t%4\t0\t1\t0\tzsh\tworker`,
          paneTails: { "%4": "Working" }
        }))
      }
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 600_000
    });

    for (let index = 0; index < 22; index += 1) {
      await manager.runMonitorNow(definition.id);
    }

    const runtime = manager.readSnapshot().monitors[0];
    expect(runtime?.checkCount).toBe(22);
    expect(runtime?.runs).toHaveLength(20);
    expect(runtime?.runs[0]?.id).toBe("tmux-session:money-run-goal:run:22");
    expect(runtime?.runs[19]?.id).toBe("tmux-session:money-run-goal:run:3");
  });

  it("keeps attention state when a tmux monitor detects an approval or error signal", async () => {
    const onRunTerminal = vi.fn();
    const client = {
      observeSession: vi.fn(async (sessionName: string) => createTmuxSupervisionReport({
        sessionName,
        hasSession: true,
        windowsOutput: "@4\t1\tnode\t1\t1",
        panesOutput: `${sessionName}\t@4\t1\tnode\t%4\t0\t1\t0\tnode\tworker`,
        paneTails: {
          "%4": "Traceback (most recent call last):\nAttributeError: 'NoneType' object has no attribute 'result'"
        }
      }))
    };
    const manager = createAutomationMonitorManager({
      now: () => "2026-06-25T10:10:00.000Z",
      onRunTerminal,
      store: createAutomationMonitorStore({
        filePath: "/state/automation-monitors.json",
        io: createMemoryIo()
      }),
      tmuxClient: client
    });
    const definition = manager.upsertTmuxSessionMonitor({
      sessionName: "money-run-goal",
      intervalMs: 600_000
    });

    await manager.runMonitorNow(definition.id);

    expect(manager.readSnapshot()).toMatchObject({
      attentionCount: 1,
      monitors: [
        {
          status: "needs_attention",
          lastSummary: "money-run-goal recent output contains an obvious error marker in pane %4.",
          lastReport: {
            status: "needs_attention",
            signals: [
              {
                paneId: "%4",
                type: "error-marker"
              }
            ],
            recommendation: {
              action: "inspect_output",
              mutatesSession: false
            }
          },
          lastResult: "needs_attention",
          mutatesSession: false
        }
      ]
    });
    expect(onRunTerminal).toHaveBeenCalledWith({
      runId: "tmux-session:money-run-goal:run:1",
      label: "money-run-goal",
      outcome: "attention"
    });
  });
});

function createMemoryIo() {
  const files: Record<string, string> = {};

  return {
    files,
    exists: (filePath: string) => Object.prototype.hasOwnProperty.call(files, filePath),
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
