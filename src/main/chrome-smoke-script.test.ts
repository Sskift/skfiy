import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

async function loadChromeSmokePlan() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts/smoke-chrome-plan.mjs")).href);
}

describe("Chrome product smoke script", () => {
  it("keeps Chrome smoke in the quiet launch lane", async () => {
    const {
      createHelpText,
      createDefaultChromeSmokeOptions,
    } = await loadChromeSmokePlan();
    const defaults = createDefaultChromeSmokeOptions("/repo");

    expect(defaults).toMatchObject({
      launchMode: "quiet-background"
    });
    expect(Object.keys(defaults).some((key) => /focus/i.test(key))).toBe(false);
    expect(createHelpText(defaults)).not.toMatch(/focus|foreground/i);
  });

});
