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
      recentUserEntries: [
        "User prefers concise Chinese updates.",
        "[redacted sensitive memory]"
      ],
      recentAgentEntries: ["Use short progress summaries."]
    });
    expect(JSON.stringify(result)).not.toContain("token=secret");
  });

  it("returns no projection when the home directory is unavailable", () => {
    expect(readDashboardPersonalMemory({
      exists: () => false,
      readFile: () => ""
    })).toBeUndefined();
  });
});
