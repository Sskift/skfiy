import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

interface FinderSmokePlanModule {
  createDefaultFinderSmokeOptions: (rootDir: string) => Record<string, unknown>;
  createHelpText: (defaults: Record<string, unknown>) => string;
  parseFinderSmokeArgs: (
    argv: string[],
    defaults: Record<string, unknown>
  ) => Record<string, unknown>;
  readFinderFieldLaneBlocker: () => string;
}

async function loadFinderSmokePlan(): Promise<FinderSmokePlanModule> {
  const modulePath = path.join(process.cwd(), "scripts/smoke-finder-plan.mjs");
  return import(pathToFileURL(modulePath).href) as Promise<FinderSmokePlanModule>;
}

describe("Finder product smoke script", () => {
  it("reports a quiet typed blocker", async () => {
    const {
      createDefaultFinderSmokeOptions,
      createHelpText,
      parseFinderSmokeArgs,
      readFinderFieldLaneBlocker
    } = await loadFinderSmokePlan();
    const defaults = createDefaultFinderSmokeOptions("/repo");

    expect(parseFinderSmokeArgs(["--require-passed"], defaults)).toMatchObject({
      requirePassed: true
    });
    expect(Object.keys(defaults).some((key) => /focus|target|port|timeout|settle/i.test(key))).toBe(false);
    expect(createHelpText(defaults)).not.toMatch(/focus|foreground|drag|target|folder/i);
    expect(readFinderFieldLaneBlocker()).toMatch(/quiet Repair Gate/i);
  });
});
