import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function sliceSource(source: string, startNeedle: string, endNeedle: string): string {
  const start = source.indexOf(startNeedle);
  const end = source.indexOf(endNeedle, start + startNeedle.length);
  return start >= 0 && end > start ? source.slice(start, end) : "";
}

describe("turn-scoped Browser Context main wiring", () => {
  it("owns source actions in narrow IPC handlers and emits sanitized snapshot changes", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");

    expect(source).toContain("createBrowserContextTurnController({");
    for (const channel of [
      "get-browser-context-source",
      "refresh-browser-context-source",
      "select-browser-context-tab",
      "pause-browser-context-source",
      "resume-browser-context-source",
      "clear-browser-context-source",
      "disconnect-browser-context-source",
      "browser-context-source-changed"
    ]) {
      expect(source).toContain(`skfiy:${channel}`);
    }
    expect(source).toContain("emitBrowserContextSourceChanged(");
    expect(source).toContain("browserContextTurnController.read()");
  });

  it("atomically consumes context after the durable turn begins and before provider generation", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const runCommand = sliceSource(source, "async function runCommandTask(", "async function createWindow()");
    const beginIndex = runCommand.indexOf("conversationStore.beginTurn({");
    const consumeIndex = runCommand.indexOf("browserContextTurnController.consumeForTurn()");
    const providerIndex = runCommand.indexOf("await createAssistantAgentTaskTurn(command, {");

    expect(beginIndex).toBeGreaterThan(-1);
    expect(consumeIndex).toBeGreaterThan(beginIndex);
    expect(providerIndex).toBeGreaterThan(consumeIndex);
    expect(runCommand).toContain("browserPageContext,");
    expect(runCommand).toContain("emitBrowserContextSourceChanged(window);");

    const providerHelper = sliceSource(
      source,
      "async function createAssistantAgentTaskTurn(",
      "function schedulePersonalMemoryPostTurnReview("
    );
    expect(providerHelper).toContain("browserPageContext?: BrowserPageContext;");
    expect(providerHelper).not.toContain("readLatestBrowserPageContext(");
    expect(providerHelper).toContain("const attachedBrowserPageContext = isRetry ? undefined : browserPageContext;");
    expect(providerHelper).toContain(
      "...(attachedBrowserPageContext ? { browserPageContext: attachedBrowserPageContext } : {})"
    );
  });

  it("keeps provider-only retry detached from Browser Context", () => {
    const source = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const retryHandler = sliceSource(
      source,
      "ipcMain.handle(\"skfiy:retry-conversation-turn\"",
      "ipcMain.handle(\"skfiy:get-turn-replay\""
    );

    expect(retryHandler).toContain("isRetry: true");
    expect(retryHandler).not.toContain("consumeForTurn");
    expect(retryHandler).not.toContain("browserPageContext");
  });
});
