import { describe, expect, it, vi } from "vitest";
import { runAutomationMonitorCli } from "./cli-automation-command-runner";
import { runSkfiyCli } from "./cli-command-runner";
import type { CliCommandInvocation } from "./cli-command-normalization";

describe("automation monitor CLI runner", () => {
  it("maps CLI pause onto the shared lifecycle command result", async () => {
    const stdout: string[] = [];
    const stderr: string[] = [];
    const execute = vi.fn(async () => ({
      schemaVersion: 1 as const,
      command: "automation monitor" as const,
      generatedAt: "2026-07-13T11:00:00.000Z",
      source: "cli" as const,
      action: "set-enabled" as const,
      result: "paused" as const,
      plannedMutation: true,
      executesSystemMutation: false as const,
      mutatesSession: false as const,
      monitorId: "tmux-session:money-run-goal",
      automation: createEmptySnapshot()
    }));

    await expect(runAutomationMonitorCli({
      invocation: createInvocation("pause"),
      service: { execute },
      stdout: { write: (chunk) => stdout.push(chunk) },
      stderr: { write: (chunk) => stderr.push(chunk) }
    })).resolves.toBe(0);

    expect(execute).toHaveBeenCalledWith({
      action: "set-enabled",
      monitorId: "tmux-session:money-run-goal",
      enabled: false
    }, "cli");
    expect(JSON.parse(stdout.join(""))).toMatchObject({
      source: "cli",
      result: "paused",
      executesSystemMutation: false,
      mutatesSession: false
    });
    expect(stderr).toEqual([]);
  });

  it("maps CLI duplicate onto a paused shared definition copy", async () => {
    const stdout: string[] = [];
    const execute = vi.fn(async () => ({
      schemaVersion: 1 as const,
      command: "automation monitor" as const,
      generatedAt: "2026-07-13T11:00:00.000Z",
      source: "cli" as const,
      action: "duplicate" as const,
      result: "duplicated" as const,
      plannedMutation: true,
      executesSystemMutation: false as const,
      mutatesSession: false as const,
      monitorId: "tmux-session:money-run-goal:copy",
      automation: createEmptySnapshot()
    }));

    await expect(runAutomationMonitorCli({
      invocation: createInvocation("duplicate"),
      service: { execute },
      stdout: { write: (chunk) => stdout.push(chunk) },
      stderr: { write: vi.fn() }
    })).resolves.toBe(0);

    expect(execute).toHaveBeenCalledWith({
      action: "duplicate",
      monitorId: "tmux-session:money-run-goal"
    }, "cli");
    expect(JSON.parse(stdout.join(""))).toMatchObject({
      action: "duplicate",
      result: "duplicated",
      monitorId: "tmux-session:money-run-goal:copy",
      executesSystemMutation: false,
      mutatesSession: false
    });
  });

  it("maps CLI stop onto the shared active-run outcome", async () => {
    const stdout: string[] = [];
    const execute = vi.fn(async () => ({
      schemaVersion: 1 as const,
      command: "automation monitor" as const,
      generatedAt: "2026-07-13T11:00:00.000Z",
      source: "cli" as const,
      action: "stop" as const,
      result: "stopped" as const,
      plannedMutation: true,
      executesSystemMutation: false as const,
      mutatesSession: false as const,
      monitorId: "tmux-session:money-run-goal",
      automation: createEmptySnapshot()
    }));

    await expect(runAutomationMonitorCli({
      invocation: createInvocation("stop"),
      service: { execute },
      stdout: { write: (chunk) => stdout.push(chunk) },
      stderr: { write: vi.fn() }
    })).resolves.toBe(0);

    expect(execute).toHaveBeenCalledWith({
      action: "stop",
      monitorId: "tmux-session:money-run-goal"
    }, "cli");
    expect(JSON.parse(stdout.join(""))).toMatchObject({
      action: "stop",
      result: "stopped",
      mutatesSession: false
    });
  });

  it("returns a typed CLI failure without leaking a stack", async () => {
    const stdout: string[] = [];
    const stderr: string[] = [];

    await expect(runAutomationMonitorCli({
      invocation: createInvocation("delete"),
      service: {
        execute: vi.fn(async () => {
          throw new Error("Unknown automation monitor: tmux-session:money-run-goal");
        })
      },
      stdout: { write: (chunk) => stdout.push(chunk) },
      stderr: { write: (chunk) => stderr.push(chunk) }
    })).resolves.toBe(1);

    expect(stdout).toEqual([]);
    expect(stderr.join("")).toBe(
      "Unknown automation monitor: tmux-session:money-run-goal\n"
    );
  });

  it("dispatches the packaged CLI automation surface through the shared service", async () => {
    const stdout: string[] = [];
    const stderr: string[] = [];
    const execute = vi.fn(async () => ({
      schemaVersion: 1 as const,
      command: "automation monitor" as const,
      generatedAt: "2026-07-13T11:00:00.000Z",
      source: "cli" as const,
      action: "list" as const,
      result: "listed" as const,
      plannedMutation: false,
      executesSystemMutation: false as const,
      mutatesSession: false as const,
      automation: createEmptySnapshot()
    }));

    await expect(runSkfiyCli({
      argv: ["automation", "list", "--json"],
      automationMonitorCommandService: { execute },
      stdout: { write: (chunk) => stdout.push(chunk) },
      stderr: { write: (chunk) => stderr.push(chunk) }
    })).resolves.toBe(0);

    expect(execute).toHaveBeenCalledWith({ action: "list" }, "cli");
    expect(JSON.parse(stdout.join(""))).toMatchObject({
      action: "list",
      result: "listed"
    });
    expect(stderr).toEqual([]);
  });
});

function createInvocation(
  subcommand: "pause" | "stop" | "duplicate" | "delete"
): Extract<CliCommandInvocation, { kind: "automation" }> {
  return {
    kind: "automation",
    path: `automation ${subcommand}`,
    subcommand,
    json: true,
    options: { monitorId: "tmux-session:money-run-goal" }
  };
}

function createEmptySnapshot() {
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
