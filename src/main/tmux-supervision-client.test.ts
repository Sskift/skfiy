import { describe, expect, it } from "vitest";
import { createTmuxSupervisionClient } from "./tmux-supervision-client";

describe("createTmuxSupervisionClient", () => {
  it("proves a target session is observable with read-only metadata probes", async () => {
    const calls: Array<{ args: string[]; allowFailure: boolean }> = [];
    const client = createTmuxSupervisionClient({
      runTmux: async (args, options) => {
        calls.push({ args, allowFailure: options?.allowFailure === true });

        if (args[0] === "has-session") {
          return { exitCode: 0, stdout: "", stderr: "" };
        }
        if (args[0] === "list-panes") {
          return { exitCode: 0, stdout: "%11\n%12\n", stderr: "" };
        }

        throw new Error(`unexpected tmux args: ${args.join(" ")}`);
      }
    });

    await expect(client.probeSession("money-run")).resolves.toEqual({
      state: "observable",
      sessionName: "money-run",
      reason: "tmux session money-run is observable through read-only probes.",
      mutatesSession: false
    });
    expect(calls).toEqual([
      {
        args: ["has-session", "-t", "money-run"],
        allowFailure: true
      },
      {
        args: ["list-panes", "-t", "money-run", "-s", "-F", "#{pane_id}"],
        allowFailure: true
      }
    ]);
    expect(calls.flatMap(({ args }) => args)).not.toContain("attach-session");
    expect(calls.flatMap(({ args }) => args)).not.toContain("new-window");
    expect(calls.flatMap(({ args }) => args)).not.toContain("capture-pane");
  });

  it("distinguishes a missing target from an unknown tmux probe failure", async () => {
    const missing = createTmuxSupervisionClient({
      runTmux: async () => ({
        exitCode: 1,
        stdout: "",
        stderr: "can't find session: money-run"
      })
    });
    const unknown = createTmuxSupervisionClient({
      runTmux: async () => ({
        exitCode: 1,
        stdout: "",
        stderr: "tmux socket permission denied at /private/tmp/private-socket"
      })
    });

    await expect(missing.probeSession("money-run")).resolves.toEqual({
      state: "missing",
      sessionName: "money-run",
      reason: "tmux session money-run was not found. Start it, then retry.",
      mutatesSession: false
    });
    await expect(unknown.probeSession("money-run")).resolves.toEqual({
      state: "unknown",
      sessionName: "money-run",
      reason: "tmux session money-run readiness could not be confirmed with read-only probes. Check tmux readiness, then retry.",
      mutatesSession: false
    });
    expect(JSON.stringify(await unknown.probeSession("money-run"))).not.toContain("private-socket");
  });

  it("fails the probe closed when pane metadata cannot be observed", async () => {
    const calls: string[][] = [];
    const client = createTmuxSupervisionClient({
      runTmux: async (args) => {
        calls.push(args);
        if (args[0] === "has-session") {
          return { exitCode: 0, stdout: "", stderr: "" };
        }
        return { exitCode: 1, stdout: "", stderr: "server changed during probe" };
      }
    });

    await expect(client.probeSession("money-run")).resolves.toMatchObject({
      state: "unknown",
      sessionName: "money-run",
      mutatesSession: false
    });
    expect(calls).toEqual([
      ["has-session", "-t", "money-run"],
      ["list-panes", "-t", "money-run", "-s", "-F", "#{pane_id}"]
    ]);
  });

  it("observes a tmux session through read-only tmux commands", async () => {
    const calls: string[][] = [];
    const client = createTmuxSupervisionClient({
      tailLines: 80,
      runTmux: async (args) => {
        calls.push(args);

        if (args[0] === "has-session") {
          return { exitCode: 0, stdout: "", stderr: "" };
        }

        if (args[0] === "list-windows") {
          return { exitCode: 0, stdout: "@11\t1\tnode\t1\t1", stderr: "" };
        }

        if (args[0] === "list-panes") {
          return {
            exitCode: 0,
            stdout: "money-run\t@11\t1\tnode\t%11\t1\t1\t0\tnode\tmoney-run-d1246",
            stderr: ""
          };
        }

        if (args[0] === "capture-pane") {
          return { exitCode: 0, stdout: "latest account equity +0.9%", stderr: "" };
        }

        throw new Error(`unexpected tmux args: ${args.join(" ")}`);
      }
    });

    await expect(client.observeSession("money-run")).resolves.toMatchObject({
      sessionName: "money-run",
      status: "observing",
      summary: {
        windowCount: 1,
        paneCount: 1,
        activePaneIds: ["%11"],
        deadPaneIds: []
      },
      panes: [
        {
          id: "%11",
          recentTail: "latest account equity +0.9%"
        }
      ],
      recommendation: {
        mutatesSession: false
      }
    });
    expect(calls).toEqual([
      ["has-session", "-t", "money-run"],
      [
        "list-windows",
        "-t",
        "money-run",
        "-F",
        "#{window_id}\t#{window_index}\t#{window_name}\t#{window_active}\t#{window_panes}"
      ],
      [
        "list-panes",
        "-t",
        "money-run",
        "-s",
        "-F",
        "#{session_name}\t#{window_id}\t#{window_index}\t#{window_name}\t#{pane_id}\t#{pane_index}\t#{pane_active}\t#{pane_dead}\t#{pane_current_command}\t#{pane_title}"
      ],
      ["capture-pane", "-p", "-t", "%11", "-S", "-80"]
    ]);
  });
});
