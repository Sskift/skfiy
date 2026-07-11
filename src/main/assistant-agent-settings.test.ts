import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  AssistantAgentSettingsStorageError,
  createAssistantAgentSettingsFingerprint,
  createAssistantAgentSettingsStore,
  createAssistantAgentSettingsStorePath,
  type AssistantAgentSettingsStoreIo,
  readInitialAssistantAgentSettingsFromConfig
} from "./assistant-agent-settings";

describe("assistant agent settings store", () => {
  it("defaults to codex and accepts Codex, Claude Code, or Hermes", () => {
    const store = createAssistantAgentSettingsStore(
      readInitialAssistantAgentSettingsFromConfig({}, { cwd: "/repo" })
    );

    expect(store.get().mode).toBe("codex");
    expect(store.set({ mode: "codex" }).mode).toBe("codex");
    expect(store.set({ mode: "claude-code" }).mode).toBe("claude-code");
    expect(store.set({ mode: "hermes" }).mode).toBe("hermes");
  });

  it("ignores invalid modes", () => {
    const store = createAssistantAgentSettingsStore(
      readInitialAssistantAgentSettingsFromConfig({}, { cwd: "/repo" })
    );

    expect(store.set({ mode: "remote-agent" }).mode).toBe("codex");
    expect(store.set({ mode: "local" }).mode).toBe("codex");
  });

  it("keeps env-provided binary paths, cwd, and timeout while switching modes", () => {
    const store = createAssistantAgentSettingsStore(
      readInitialAssistantAgentSettingsFromConfig({
        SKFIY_CODEX_BIN: "/opt/bin/codex",
        SKFIY_CLAUDE_CODE_BIN: "/opt/bin/claude",
        SKFIY_HERMES_BIN: "/opt/bin/hermes",
        SKFIY_ASSISTANT_AGENT_CWD: "/workspace",
        SKFIY_ASSISTANT_AGENT_TIMEOUT_MS: "120000"
      }, { cwd: "/repo" })
    );

    expect(store.set({ mode: "codex" })).toMatchObject({
      mode: "codex",
      codexBinary: "/opt/bin/codex",
      codexBinarySource: "env",
      claudeCodeBinary: "/opt/bin/claude",
      claudeCodeBinarySource: "env",
      hermesBinary: "/opt/bin/hermes",
      hermesBinarySource: "env",
      cwd: "/workspace",
      timeoutMs: 120_000
    });
  });

  it("keeps the initial settings when the optional persisted file is missing", () => {
    const files = new Map<string, string>();
    const initial = readInitialAssistantAgentSettingsFromConfig({
      SKFIY_ASSISTANT_AGENT: "hermes",
      SKFIY_HERMES_BIN: "/opt/bin/hermes"
    }, { cwd: "/repo" });
    const io = createIo(files);

    const store = createAssistantAgentSettingsStore(initial, {
      baseDir: "/tmp/skfiy",
      io
    });

    expect(store.get()).toBe(initial);
    expect(io.readFile).not.toHaveBeenCalled();
    expect(io.writeFile).not.toHaveBeenCalled();
  });

  it("overlays only a valid persisted mode onto the current initial settings", () => {
    const filePath = createAssistantAgentSettingsStorePath("/tmp/skfiy");
    const files = new Map([[filePath, JSON.stringify({
      schemaVersion: 1,
      mode: "claude-code"
    })]]);
    const initial = readInitialAssistantAgentSettingsFromConfig({
      SKFIY_CODEX_BIN: "/opt/current/codex",
      SKFIY_CLAUDE_CODE_BIN: "/opt/current/claude",
      SKFIY_ASSISTANT_AGENT_CWD: "/current/workspace",
      SKFIY_ASSISTANT_AGENT_TIMEOUT_MS: "90000"
    }, { cwd: "/repo" });

    const store = createAssistantAgentSettingsStore(initial, {
      baseDir: "/tmp/skfiy",
      io: createIo(files)
    });

    expect(store.get()).toEqual({
      ...initial,
      mode: "claude-code"
    });
  });

  it.each([
    ["corrupt JSON", "{broken"],
    ["future schema", JSON.stringify({ schemaVersion: 2, mode: "hermes" })],
    ["missing schema", JSON.stringify({ mode: "hermes" })],
    ["invalid mode", JSON.stringify({ schemaVersion: 1, mode: "remote-agent" })],
    ["unexpected secret field", JSON.stringify({
      schemaVersion: 1,
      mode: "hermes",
      token: "must-not-be-consumed"
    })],
    ["oversized JSON", JSON.stringify({
      schemaVersion: 1,
      mode: "hermes",
      padding: "x".repeat(5_000)
    })]
  ])("fails closed to the initial settings for %s", (_label, content) => {
    const filePath = createAssistantAgentSettingsStorePath("/tmp/skfiy");
    const files = new Map([[filePath, content]]);
    const initial = readInitialAssistantAgentSettingsFromConfig({}, { cwd: "/repo" });
    const io = createIo(files);

    const store = createAssistantAgentSettingsStore(initial, {
      baseDir: "/tmp/skfiy",
      io
    });

    expect(store.get()).toBe(initial);
    expect(files.get(filePath)).toBe(content);
    expect(io.writeFile).not.toHaveBeenCalled();
  });

  it("fails closed to the initial settings when reading persisted state fails", () => {
    const initial = readInitialAssistantAgentSettingsFromConfig({}, { cwd: "/repo" });
    const io = createIo(new Map());
    vi.mocked(io.exists).mockReturnValue(true);
    vi.mocked(io.readFile).mockImplementation(() => {
      throw new Error("read failed");
    });

    const store = createAssistantAgentSettingsStore(initial, {
      baseDir: "/tmp/skfiy",
      io
    });

    expect(store.get()).toBe(initial);
  });

  it("atomically persists only the versioned mode when rename is available", () => {
    const baseDir = "/tmp/skfiy";
    const filePath = createAssistantAgentSettingsStorePath(baseDir);
    const files = new Map<string, string>();
    const io = createIo(files);
    const store = createAssistantAgentSettingsStore(
      readInitialAssistantAgentSettingsFromConfig({
        SKFIY_CODEX_BIN: "/secret/provider/codex",
        SKFIY_ASSISTANT_AGENT_CWD: "/secret/workspace"
      }, { cwd: "/repo" }),
      { baseDir, io }
    );

    expect(store.set({ mode: "hermes" }).mode).toBe("hermes");

    expect(io.mkdir).toHaveBeenCalledWith(path.dirname(filePath));
    expect(io.writeFile).toHaveBeenCalledTimes(1);
    const [tempPath, tempContent] = vi.mocked(io.writeFile).mock.calls[0];
    expect(tempPath).toMatch(new RegExp(`^${escapeRegExp(filePath)}\\.tmp-`));
    expect(io.rename).toHaveBeenCalledWith(tempPath, filePath);
    expect(files.get(filePath)).toBe(tempContent);
    expect(JSON.parse(tempContent)).toEqual({
      schemaVersion: 1,
      mode: "hermes"
    });
    expect(tempContent).not.toContain("/secret/provider/codex");
    expect(tempContent).not.toContain("/secret/workspace");

    const restarted = createAssistantAgentSettingsStore(
      readInitialAssistantAgentSettingsFromConfig({}, { cwd: "/repo" }),
      { baseDir, io }
    );
    expect(restarted.get().mode).toBe("hermes");
  });

  it("uses a direct bounded write when atomic rename is unavailable", () => {
    const baseDir = "/tmp/skfiy";
    const filePath = createAssistantAgentSettingsStorePath(baseDir);
    const files = new Map<string, string>();
    const io = createIo(files);
    io.rename = undefined;
    const store = createAssistantAgentSettingsStore(
      readInitialAssistantAgentSettingsFromConfig({}, { cwd: "/repo" }),
      { baseDir, io }
    );

    store.set({ mode: "claude-code" });

    expect(io.writeFile).toHaveBeenCalledWith(filePath, expect.any(String));
    expect(files.get(filePath)).toContain('"mode": "claude-code"');
  });

  it("does not write for an invalid mode", () => {
    const files = new Map<string, string>();
    const io = createIo(files);
    const store = createAssistantAgentSettingsStore(
      readInitialAssistantAgentSettingsFromConfig({}, { cwd: "/repo" }),
      { baseDir: "/tmp/skfiy", io }
    );

    expect(store.set({ mode: "remote-agent" }).mode).toBe("codex");
    expect(io.writeFile).not.toHaveBeenCalled();
    expect(io.rename).not.toHaveBeenCalled();
  });

  it.each(["write", "rename"] as const)(
    "keeps memory unchanged and throws a typed error when atomic %s fails",
    (failureStage) => {
      const filePath = createAssistantAgentSettingsStorePath("/tmp/skfiy");
      const files = new Map([[filePath, JSON.stringify({ schemaVersion: 1, mode: "codex" })]]);
      const io = createIo(files);
      if (failureStage === "write") {
        vi.mocked(io.writeFile).mockImplementation(() => {
          throw new Error("disk full");
        });
      } else {
        vi.mocked(io.rename!).mockImplementation(() => {
          throw new Error("rename failed");
        });
      }
      const store = createAssistantAgentSettingsStore(
        readInitialAssistantAgentSettingsFromConfig({}, { cwd: "/repo" }),
        { baseDir: "/tmp/skfiy", io }
      );

      let thrown: unknown;
      try {
        store.set({ mode: "hermes" });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(AssistantAgentSettingsStorageError);
      expect(thrown).toMatchObject({
        name: "AssistantAgentSettingsStorageError",
        code: "write-failed",
        message: "Unable to persist Background Agent settings."
      });
      expect(store.get().mode).toBe("codex");
      expect(files.get(filePath)).toBe(JSON.stringify({ schemaVersion: 1, mode: "codex" }));
    }
  );

  it("creates a stable non-sensitive fingerprint for the selected provider identity", () => {
    const settings = readInitialAssistantAgentSettingsFromConfig({
      SKFIY_ASSISTANT_AGENT: "codex",
      SKFIY_CODEX_BIN: "/private/provider/codex-secret-name",
      SKFIY_CLAUDE_CODE_BIN: "/private/provider/claude-unused",
      SKFIY_ASSISTANT_AGENT_CWD: "/private/workspace/customer-project",
      SKFIY_ASSISTANT_AGENT_TIMEOUT_MS: "90000"
    }, { cwd: "/repo" });

    const first = createAssistantAgentSettingsFingerprint(settings);
    const second = createAssistantAgentSettingsFingerprint({ ...settings });

    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{64}$/u);
    expect(first).not.toContain("codex-secret-name");
    expect(first).not.toContain("customer-project");
  });

  it("changes the fingerprint for selected-provider identity changes only", () => {
    const settings = readInitialAssistantAgentSettingsFromConfig({
      SKFIY_ASSISTANT_AGENT: "codex",
      SKFIY_CODEX_BIN: "/opt/bin/codex-a",
      SKFIY_CLAUDE_CODE_BIN: "/opt/bin/claude-a",
      SKFIY_ASSISTANT_AGENT_CWD: "/workspace/a",
      SKFIY_ASSISTANT_AGENT_TIMEOUT_MS: "90000"
    }, { cwd: "/repo" });
    const baseline = createAssistantAgentSettingsFingerprint(settings);

    expect(createAssistantAgentSettingsFingerprint({
      ...settings,
      codexBinary: "/opt/bin/codex-b"
    })).not.toBe(baseline);
    expect(createAssistantAgentSettingsFingerprint({
      ...settings,
      codexBinarySource: "default"
    })).not.toBe(baseline);
    expect(createAssistantAgentSettingsFingerprint({
      ...settings,
      cwd: "/workspace/b"
    })).toBe(baseline);
    expect(createAssistantAgentSettingsFingerprint({
      ...settings,
      timeoutMs: 45_000
    })).not.toBe(baseline);
    expect(createAssistantAgentSettingsFingerprint({
      ...settings,
      mode: "claude-code"
    })).not.toBe(baseline);
    expect(createAssistantAgentSettingsFingerprint({
      ...settings,
      claudeCodeBinary: "/opt/bin/claude-unused-change"
    })).toBe(baseline);
  });
});

function createIo(files: Map<string, string>): AssistantAgentSettingsStoreIo {
  return {
    exists: vi.fn((targetPath) => files.has(targetPath)),
    mkdir: vi.fn(() => undefined),
    readFile: vi.fn((targetPath) => files.get(targetPath) ?? ""),
    rename: vi.fn((fromPath, toPath) => {
      const content = files.get(fromPath);
      if (content === undefined) throw new Error(`missing temp file ${fromPath}`);
      files.set(toPath, content);
      files.delete(fromPath);
    }),
    writeFile: vi.fn((targetPath, content) => {
      files.set(targetPath, content);
    })
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}
