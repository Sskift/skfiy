import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

async function loadGhosttySmokePlan() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-ghostty-plan.mjs")).href);
}

describe("Ghostty product smoke script", () => {
  it("reports a quiet typed blocker", async () => {
    const {
      createDefaultSmokeOptions,
      createHelpText,
      parseSmokeArgs,
      readGhosttyFieldLaneBlocker
    } = await loadGhosttySmokePlan();
    const defaults = createDefaultSmokeOptions("/repo");

    expect(parseSmokeArgs(["--command", "pwd"], defaults)).toMatchObject({
      command: "pwd"
    });
    expect(Object.keys(defaults).some((key) => /focus|matrix|planner/i.test(key))).toBe(false);
    expect(createHelpText(defaults)).not.toMatch(/focus|foreground|matrix|planner/i);
    expect(readGhosttyFieldLaneBlocker()).toMatch(/quiet Repair Gate/i);
  });
});
