import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readDashboardPersonalMemory } from "./dashboard-personal-memory";

describe("Dashboard personal memory projection", () => {
  it("keeps memory projection outside dashboard-data and redacts sensitive entries", () => {
    const dashboardDataSource = readFileSync(
      path.join(process.cwd(), "src/main/dashboard/dashboard-data.ts"),
      "utf8"
    );
    const projectionSource = readFileSync(
      path.join(process.cwd(), "src/main/dashboard/dashboard-personal-memory.ts"),
      "utf8"
    );

    expect(dashboardDataSource).toContain('from "./dashboard-personal-memory.js"');
    expect(dashboardDataSource).not.toContain("function readWorkspacePersonalMemory");
    expect(projectionSource).toContain("function readDashboardPersonalMemory");
    expect(projectionSource).toContain("function sanitizeDashboardMemoryEntry");
  });

  it("returns a bounded renderer-safe summary", () => {
    const homeDir = "/Users/tester";
    const baseDir = `${homeDir}/Library/Application Support/skfiy`;
    const files: Record<string, string> = {
      [`${baseDir}/memory/USER.md`]: [
        "User prefers concise Chinese updates.",
        "---",
        "User token=secret must remain private."
      ].join("\n"),
      [`${baseDir}/memory/AGENT.md`]: "Use short progress summaries."
    };

    const result = readDashboardPersonalMemory({
      homeDir: () => homeDir,
      exists: (targetPath) => Object.hasOwn(files, targetPath),
      readFile: (targetPath) => files[targetPath],
      stat: () => ({ mtimeMs: Date.parse("2026-07-13T06:00:00.000Z") })
    });

    expect(result).toMatchObject({
      userEntryCount: 2,
      agentEntryCount: 1,
      sessionCount: 0,
      learning: {
        postTurnLearningEnabled: true,
        source: "default"
      },
      recentUserEntries: [
        "User prefers concise Chinese updates.",
        "[redacted sensitive memory]"
      ],
      recentAgentEntries: ["Use short progress summaries."]
    });
    expect(JSON.stringify(result)).not.toContain("token=secret");
  });

  it("projects every durable entry with stable identity and its latest learning provenance", () => {
    const homeDir = "/Users/tester";
    const baseDir = `${homeDir}/Library/Application Support/skfiy`;
    const files: Record<string, string> = {
      [`${baseDir}/memory/USER.md`]: [
        "User prefers concise Chinese updates.",
        "---",
        "User prefers verification evidence."
      ].join("\n"),
      [`${baseDir}/memory/AGENT.md`]: "Keep completion summaries short.\n",
      [`${baseDir}/memory/pending-memory-writes.json`]: JSON.stringify({
        schemaVersion: 1,
        writes: [{
          id: "pmw-1",
          createdAt: "2026-07-13T07:05:00.000Z",
          source: "post-turn-review",
          action: "add",
          target: "agent",
          content: "Verify completion before reporting success."
        }]
      }),
      [`${baseDir}/memory/memory-journal.jsonl`]: [
        JSON.stringify({
          id: "pmj-1",
          createdAt: "2026-07-13T07:00:00.000Z",
          source: "post-turn-review",
          stage: "durable",
          turnId: "turn-7",
          providerLabel: "Codex",
          reason: "Post-turn review identified a durable preference.",
          action: "add",
          target: "user",
          content: "User prefers verification evidence."
        }),
        JSON.stringify({
          id: "pmj-2",
          createdAt: "2026-07-13T07:05:00.000Z",
          source: "post-turn-review",
          stage: "pending",
          turnId: "turn-8",
          providerLabel: "Hermes",
          reason: "Post-turn review proposed a durable operating fact.",
          action: "add",
          target: "agent",
          content: "Verify completion before reporting success."
        })
      ].join("\n")
    };

    const result = readDashboardPersonalMemory({
      homeDir: () => homeDir,
      exists: (targetPath) => Object.hasOwn(files, targetPath),
      readFile: (targetPath) => files[targetPath],
      stat: () => ({ mtimeMs: Date.parse("2026-07-13T07:00:00.000Z") })
    });

    expect(result).toMatchObject({
      durableEntries: [
        {
          id: expect.stringMatching(/^pm-user-/u),
          target: "user",
          content: "User prefers concise Chinese updates."
        },
        {
          id: expect.stringMatching(/^pm-user-/u),
          target: "user",
          content: "User prefers verification evidence.",
          provenance: {
            learnedAt: "2026-07-13T07:00:00.000Z",
            source: "post-turn-review",
            turnId: "turn-7",
            providerLabel: "Codex"
          }
        },
        {
          id: expect.stringMatching(/^pm-agent-/u),
          target: "agent",
          content: "Keep completion summaries short."
        }
      ]
    });
    expect((result?.durableEntries as unknown[])).toHaveLength(3);
    expect(result).toMatchObject({
      pendingWrites: [{
        id: "pmw-1",
        provenance: {
          turnId: "turn-8",
          providerLabel: "Hermes",
          reason: "Post-turn review proposed a durable operating fact."
        }
      }]
    });
  });

  it("returns no projection when the home directory is unavailable", () => {
    expect(readDashboardPersonalMemory({
      exists: () => false,
      readFile: () => ""
    })).toBeUndefined();
  });
});
