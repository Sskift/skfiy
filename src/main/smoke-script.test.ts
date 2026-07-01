import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

async function loadFieldBlockerSmoke() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-field-blocker.mjs")).href);
}

describe("field blocker smoke script", () => {
  it("reports quiet typed blockers for field lanes", async () => {
    const {
      createDefaultFieldBlockerOptions,
      createFieldBlockerHelpText,
      createFieldBlockerOutput,
      parseFieldBlockerArgs,
      readFieldLaneBlocker
    } = await loadFieldBlockerSmoke();
    const defaults = createDefaultFieldBlockerOptions("/repo");
    const ghostty = parseFieldBlockerArgs(["--lane", "ghostty", "--command", "pwd"], defaults);
    const finder = parseFieldBlockerArgs(["--lane", "finder", "--require-passed"], defaults);

    expect(ghostty).toMatchObject({
      lane: "ghostty",
      command: "pwd"
    });
    expect(finder).toMatchObject({
      lane: "finder",
      requirePassed: true
    });
    expect(Object.keys(defaults).some((key) => /focus|matrix|planner|target|settle/i.test(key))).toBe(false);
    expect(createFieldBlockerHelpText(defaults)).not.toMatch(/focus|foreground|matrix|planner|drag|folder/i);
    expect(readFieldLaneBlocker("ghostty")).toMatch(/quiet Repair Gate/i);
    expect(readFieldLaneBlocker("finder")).toMatch(/quiet Repair Gate/i);
    expect(createFieldBlockerOutput(ghostty, "2026-07-01T00:00:00.000Z")).toMatchObject({
      lane: "ghostty",
      command: "pwd",
      launchSkipped: true,
      result: "blocked"
    });
    expect(createFieldBlockerOutput(finder, "2026-07-01T00:00:00.000Z")).not.toHaveProperty("command");
  });
});
