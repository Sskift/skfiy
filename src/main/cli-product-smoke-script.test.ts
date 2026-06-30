import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("CLI product smoke script", () => {
  it("classifies CLI smoke evidence by product gates instead of artifact permutations", async () => {
    const modulePath = path.join(process.cwd(), "scripts/smoke-cli-plan.mjs");
    const {
      CLI_COMMAND_MATRIX,
      classifyCliSmokeEvidence,
      createCliSmokeCommandRuns,
      createCliSmokeHelpText,
      createDefaultCliSmokeOptions,
      parseCliSmokeArgs
    } = await import(pathToFileURL(modulePath).href) as {
      CLI_COMMAND_MATRIX: Array<{ id: string; args: string[] }>;
      classifyCliSmokeEvidence: (input: Record<string, unknown>) => string;
      createCliSmokeCommandRuns: (options: Record<string, unknown>) => Array<{ id: string }>;
      createCliSmokeHelpText: (defaults: Record<string, unknown>) => string;
      createDefaultCliSmokeOptions: (rootDir: string) => Record<string, unknown>;
      parseCliSmokeArgs: (argv: string[], defaults: Record<string, unknown>) => Record<string, unknown>;
    };
    const defaults = createDefaultCliSmokeOptions("/repo");
    const matrixIds = CLI_COMMAND_MATRIX.map((command) => command.id);

    expect(matrixIds).not.toContain("smoke-dashboard-json");
    expect(CLI_COMMAND_MATRIX.some((command) => "nestedProductSmoke" in command)).toBe(false);
    expect(createCliSmokeCommandRuns(defaults).map((run) => run.id)).toEqual(matrixIds);
    expect(createCliSmokeHelpText(defaults)).not.toContain("--profile");
    expect(() => parseCliSmokeArgs(["--profile", "basic"], defaults)).toThrow(
      "Unknown CLI smoke option: --profile"
    );

    const createPassedEvidence = () => ({
      cliPath: "/repo/dist/skfiy",
      isolatedHomeDir: "/repo/.skfiy-cli-smoke/home",
      runnerHasTmux: false,
      commands: CLI_COMMAND_MATRIX.map((command) => createPassingCommandEvidence(command)),
      result: "passed"
    });
    const passedEvidence = createPassedEvidence();

    expect(classifyCliSmokeEvidence(passedEvidence)).toBe("passed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: [...passedEvidence.commands, createPassingCommandEvidence(CLI_COMMAND_MATRIX[0])]
    })).toBe("failed");

    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      runnerHasTmux: true
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      cliPath: "/repo/scripts/skfiy-cli.mjs"
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      isolatedHomeDir: "/Users/tester"
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: passedEvidence.commands.map((command) => command.id === "chrome-status"
        ? {
            ...command,
            stdoutJson: {
              ...command.stdoutJson,
              extension: {
                state: "connected",
                bridge: "native-messaging",
                liveConnection: "connected",
                nativeHostState: "installed",
                manifestPath: "/repo/.skfiy-cli-smoke/home/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json",
                allowedOrigins: ["chrome-extension://abcdefghijklmnopabcdefghijklmnop/"],
                connection: {
                  state: "connected",
                  liveConnection: "connected",
                  path: "/repo/.skfiy-cli-smoke/home/Library/Application Support/skfiy/chrome-extension-connection.json",
                  ageSeconds: 42,
                  observedAt: "2026-06-19T23:59:18.000Z",
                  launchOrigin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop/",
                  messageType: "skfiy.page.observe",
                  requestId: "request-smoke"
                }
              }
            }
          }
        : command)
    })).toBe("passed");

    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: passedEvidence.commands.slice(0, -1)
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: passedEvidence.commands.map((command, index) => index === 0
        ? { ...command, exitCode: 1 }
        : command)
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: passedEvidence.commands.map((command, index) => index === 0
        ? { ...command, tokenLeakDetected: true }
        : command)
    })).toBe("failed");
    expect(classifyCliSmokeEvidence({
      ...passedEvidence,
      commands: passedEvidence.commands.map((command) => command.id === "chrome-status"
        ? {
            ...command,
            stdoutJson: {
              ...command.stdoutJson,
              extension: undefined
            }
          }
        : command)
    })).toBe("failed");
  });
});

function createPassingCommandEvidence(command: { id: string; args: string[] }) {
  const base = {
    id: command.id,
    command: ["/repo/dist/skfiy", ...command.args],
    exitCode: 0,
    stdoutJson: {
      schemaVersion: 1,
      command: command.args.slice(0, 2).join(" "),
      result: "not-run"
    },
    stderr: "",
    tokenLeakDetected: false
  };

  if (command.id === "dashboard-json") {
    return {
      ...base,
      stdoutJson: {
        schemaVersion: 1,
        command: "dashboard",
        result: "running",
        tokenPrinted: false,
        bind: { host: "127.0.0.1", port: 51234 }
      },
      cleanup: { exited: true }
    };
  }

  if (command.id === "commands-json") {
    return {
      ...base,
      stdoutJson: {
        schemaVersion: 1,
        command: "commands",
        result: "available",
        commandCount: 4,
        surface: {
          schemaVersion: 1,
          commands: [
            { path: "commands" },
            { path: "status" },
            { path: "mcp serve" },
            { path: "smoke codex-plugin" }
          ]
        }
      }
    };
  }

  if (command.id === "status-json") {
    return {
      ...base,
      stdoutJson: {
        schemaVersion: 1,
        command: "status",
        readiness: {
          state: "needs-action",
          ready: false,
          blockers: [
            {
              area: "dashboard",
              code: "dashboard-not-running",
              state: "not-running"
            }
          ],
          checks: {
            runtime: {
              state: "ready",
              ready: true,
              blockers: []
            },
            dashboard: {
              state: "needs-action",
              ready: false,
              blockers: [
                {
                  code: "dashboard-not-running",
                  state: "not-running"
                }
              ]
            },
            extension: {
              state: "unknown",
              ready: false,
              blockers: []
            },
            moneyRun: {
              state: "needs-action",
              ready: false,
              session: "money-run",
              moneyRunState: "blocked",
              mutatesSession: false,
              blockers: [
                {
                  code: "money-run-not-observing",
                  state: "blocked"
                }
              ]
            }
          }
        },
        moneyRun: {
          state: "blocked",
          session: "money-run",
          source: "tmux-read-only-probe",
          mutatesSession: false,
          summary: {
            windowCount: 0,
            paneCount: 0,
            activePaneIds: [],
            deadPaneIds: []
          },
          recommendation: {
            action: "inspect_state",
            reason: "tmux session money-run was not found.",
            mutatesSession: false
          }
        }
      }
    };
  }

  if (command.id === "chrome-status") {
    return {
      ...base,
      stdoutJson: {
        schemaVersion: 1,
        command: "chrome status",
        executesSystemMutation: false,
        nativeHost: {
          state: "missing",
          hostName: "com.sskift.skfiy",
          manifestPath: "/repo/.skfiy-cli-smoke/home/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json",
          cliShimPath: "/repo/dist/skfiy",
          allowedOrigins: [],
          reason: "Chrome Native Messaging host manifest is not installed."
        },
        extension: {
          state: "native-host-missing",
          bridge: "native-messaging",
          liveConnection: "unknown",
          nativeHostState: "missing",
          manifestPath: "/repo/.skfiy-cli-smoke/home/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.sskift.skfiy.json",
          reason: "Chrome Native Messaging host manifest is not installed."
        }
      }
    };
  }

  return base;
}
