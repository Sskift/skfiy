import { describe, expect, it } from "vitest";
import { runTmuxSupervisionTask, type TmuxSupervisionTaskClient } from "./tmux-supervision-task";

describe("runTmuxSupervisionTask", () => {
  it("requests approval before reading money-run pane output", async () => {
    const client: TmuxSupervisionTaskClient = {
      observeSession: async () => {
        throw new Error("should not read tmux before approval");
      }
    };

    const events = await collect(runTmuxSupervisionTask("money-run", client));

    expect(events.map((event) => event.type)).toEqual(["started", "approval_required"]);
    expect(events.at(-1)).toMatchObject({
      sessionName: "money-run",
      risk: {
        level: "medium",
        requiresApproval: true
      }
    });
  });

  it("emits a non-mutating report after approval", async () => {
    const client: TmuxSupervisionTaskClient = {
      observeSession: async (sessionName) => ({
        sessionName,
        status: "observing",
        summary: {
          windowCount: 1,
          paneCount: 1,
          activePaneIds: ["%11"],
          deadPaneIds: []
        },
        windows: [
          {
            id: "@11",
            index: 1,
            name: "node",
            active: true,
            paneCount: 1
          }
        ],
        panes: [
          {
            id: "%11",
            index: 1,
            active: true,
            dead: false,
            currentCommand: "node",
            title: "money-run-d1246",
            sessionName,
            windowId: "@11",
            windowIndex: 1,
            windowName: "node",
            recentTail: "account equity +0.9%"
          }
        ],
        signals: [],
        recommendation: {
          action: "continue_observing",
          reason: "money-run has 1 window, 1 pane, and no obvious block markers.",
          mutatesSession: false
        }
      })
    };

    const events = await collect(runTmuxSupervisionTask("money-run", client, {
      approved: true
    }));

    expect(events.map((event) => event.type)).toEqual(["started", "observing", "completed"]);
    expect(events[1]).toMatchObject({
      sessionName: "money-run",
      message: "Reading tmux session money-run with read-only probes."
    });
    expect(events.at(-1)).toMatchObject({
      sessionName: "money-run",
      report: expect.objectContaining({
        status: "observing",
        recommendation: {
          action: "continue_observing",
          reason: "money-run has 1 window, 1 pane, and no obvious block markers.",
          mutatesSession: false
        }
      }),
      summary: "money-run supervision: observing. money-run has 1 window, 1 pane, and no obvious block markers."
    });
  });
});

async function collect<T>(events: AsyncGenerator<T>): Promise<T[]> {
  const result: T[] = [];

  for await (const event of events) {
    result.push(event);
  }

  return result;
}
