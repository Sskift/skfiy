import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  readInitialAssistantAgentSettings,
  type AssistantAgentMode,
  type AssistantAgentSettings
} from "./assistant-agent.js";

const ASSISTANT_AGENT_SETTINGS_SCHEMA_VERSION = 1;
const MAX_ASSISTANT_AGENT_SETTINGS_BYTES = 1_024;

export interface AssistantAgentSettingsUpdate {
  mode?: unknown;
}

export interface AssistantAgentSettingsStoreIo {
  exists: (targetPath: string) => boolean;
  mkdir: (targetPath: string) => void;
  readFile: (targetPath: string) => string;
  rename?: (fromPath: string, toPath: string) => void;
  writeFile: (targetPath: string, content: string) => void;
}

export interface AssistantAgentSettingsStoreOptions {
  baseDir: string;
  io?: AssistantAgentSettingsStoreIo;
}

export class AssistantAgentSettingsStorageError extends Error {
  readonly code = "write-failed" as const;

  constructor(message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "AssistantAgentSettingsStorageError";
  }
}

export function readInitialAssistantAgentSettingsFromConfig(
  env: {
    SKFIY_ASSISTANT_AGENT?: string;
    SKFIY_CODEX_BIN?: string;
    SKFIY_CLAUDE_CODE_BIN?: string;
    SKFIY_HERMES_BIN?: string;
    SKFIY_ASSISTANT_AGENT_CWD?: string;
    SKFIY_ASSISTANT_AGENT_TIMEOUT_MS?: string;
  },
  defaults: { cwd?: string } = {}
): AssistantAgentSettings {
  return readInitialAssistantAgentSettings(env, defaults);
}

export function createAssistantAgentSettingsStore(
  initialSettings: AssistantAgentSettings,
  options?: AssistantAgentSettingsStoreOptions
) {
  const persistence = options
    ? {
        filePath: createAssistantAgentSettingsStorePath(options.baseDir),
        io: options.io ?? createDefaultIo()
      }
    : undefined;
  const persistedMode = persistence
    ? readPersistedAssistantAgentMode(persistence.filePath, persistence.io)
    : undefined;
  let settings = persistedMode
    ? { ...initialSettings, mode: persistedMode }
    : initialSettings;

  return {
    get(): AssistantAgentSettings {
      return settings;
    },
    set(update: AssistantAgentSettingsUpdate): AssistantAgentSettings {
      if (!isAssistantAgentMode(update.mode)) {
        return settings;
      }

      const nextSettings = {
        ...settings,
        mode: update.mode
      };

      if (persistence) {
        writePersistedAssistantAgentMode(
          persistence.filePath,
          nextSettings.mode,
          persistence.io
        );
      }

      settings = nextSettings;
      return settings;
    }
  };
}

export function createAssistantAgentSettingsStorePath(baseDir: string): string {
  return path.join(baseDir, "settings", "background-agent.json");
}

export function createAssistantAgentSettingsFingerprint(
  settings: AssistantAgentSettings
): string {
  const executable = readSelectedAssistantAgentExecutable(settings);
  // The proof identifies the selected provider invocation, while cwd is owned by
  // the calling surface and can legitimately differ between the app and CLI.
  const identity = JSON.stringify({
    schemaVersion: 1,
    mode: settings.mode,
    executable,
    timeoutMs: settings.timeoutMs
  });

  return createHash("sha256").update(identity, "utf8").digest("hex");
}

export function isAssistantAgentMode(value: unknown): value is AssistantAgentMode {
  return value === "codex" || value === "claude-code" || value === "hermes";
}

function readPersistedAssistantAgentMode(
  filePath: string,
  io: AssistantAgentSettingsStoreIo
): AssistantAgentMode | undefined {
  try {
    if (!io.exists(filePath)) {
      return undefined;
    }

    const content = io.readFile(filePath);
    if (Buffer.byteLength(content, "utf8") > MAX_ASSISTANT_AGENT_SETTINGS_BYTES) {
      return undefined;
    }

    const value: unknown = JSON.parse(content);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return undefined;
    }

    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    if (
      keys.length !== 2
      || keys[0] !== "mode"
      || keys[1] !== "schemaVersion"
      || record.schemaVersion !== ASSISTANT_AGENT_SETTINGS_SCHEMA_VERSION
      || !isAssistantAgentMode(record.mode)
    ) {
      return undefined;
    }

    return record.mode;
  } catch {
    return undefined;
  }
}

function writePersistedAssistantAgentMode(
  filePath: string,
  mode: AssistantAgentMode,
  io: AssistantAgentSettingsStoreIo
): void {
  const content = `${JSON.stringify({
    schemaVersion: ASSISTANT_AGENT_SETTINGS_SCHEMA_VERSION,
    mode
  }, null, 2)}\n`;
  const tempPath = `${filePath}.tmp-${randomUUID()}`;

  try {
    io.mkdir(path.dirname(filePath));
    if (io.rename) {
      io.writeFile(tempPath, content);
      io.rename(tempPath, filePath);
    } else {
      io.writeFile(filePath, content);
    }
  } catch (error) {
    throw new AssistantAgentSettingsStorageError(
      "Unable to persist Background Agent settings.",
      error
    );
  }
}

function readSelectedAssistantAgentExecutable(settings: AssistantAgentSettings): {
  path: string;
  source: AssistantAgentSettings["codexBinarySource"];
} {
  if (settings.mode === "codex") {
    return {
      path: settings.codexBinary,
      source: settings.codexBinarySource
    };
  }

  if (settings.mode === "claude-code") {
    return {
      path: settings.claudeCodeBinary,
      source: settings.claudeCodeBinarySource
    };
  }

  return {
    path: settings.hermesBinary,
    source: settings.hermesBinarySource
  };
}

function createDefaultIo(): AssistantAgentSettingsStoreIo {
  return {
    exists: existsSync,
    mkdir: (targetPath) => mkdirSync(targetPath, { recursive: true }),
    readFile: (targetPath) => readFileSync(targetPath, "utf8"),
    rename: renameSync,
    writeFile: (targetPath, content) => writeFileSync(targetPath, content, "utf8")
  };
}
