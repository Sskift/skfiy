import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("first-run readiness progress main wiring", () => {
  it("uses the isolated app-support root for provider settings and readiness evidence", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");

    expect(source).toContain("createAssistantAgentSettingsStore(");
    expect(source).toContain("{ baseDir: skfiyAppSupportDir }");
    expect(source).toContain("createFirstRunReadinessProgressStore({");
    expect(source).toContain("progressStore: firstRunReadinessProgressStore");
    expect(source).toContain("createAssistantAgentSettingsFingerprint(settings)");
  });

  it("changes persisted provider settings before clearing incompatible test evidence", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const handlerStart = source.indexOf(
      'ipcMain.handle("skfiy:set-assistant-agent-settings"'
    );
    const handlerEnd = source.indexOf("\n});", handlerStart);
    const handler = source.slice(handlerStart, handlerEnd);

    expect(handlerStart).toBeGreaterThanOrEqual(0);
    expect(handler).toContain("previousProviderFingerprint");
    expect(handler).toContain("nextProviderFingerprint !== previousProviderFingerprint");
    expect(handler.indexOf("await updateAssistantAgentSettingsResponse"))
      .toBeLessThan(handler.indexOf("resetBackgroundAgentTest"));
  });
});
